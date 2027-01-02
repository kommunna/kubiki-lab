import {hash} from '../materials/timber.js';
import {compile,mass,poses} from '../rigid/geometry.js';
// Stable external handles, dense per-medium records, recyclable proxy slots.
// Numeric columns are never shared across media. Only growing a bank copies data.
export const BOX=1,DISC=2,POLYGON=3;
export const CUBE=1,WOOD=2,SAND=3,WATER=4,IRON=5;
const F=Float64Array,U=Uint32Array,B=Uint8Array;
export let growths=0;
export class Columns {
  constructor(schema){
    if(schema)this.init(schema);
  }
  // Large hot banks can declare their field layout before the first
  // reserve. Growth replaces values without adding properties.
  init(schema){
    this.schema=schema;
    this.keys=Object.keys(schema);
    this.bytes=this.capacity=this.growths=0;
    this.reserve(32);
  }
  reserve(n){
    if(n<=this.capacity)return;
    const capacity=Math.max(n,this.capacity*2),next={};
    // A single backing store per bank keeps large bursts of growth
    // out of the allocator's per-column slow path.
    // Avoid placing every hot column on the same cache set when
    // capacity * elementSize is an exact multiple of a page.
    const gap=capacity>=512?64:0;
    let bytes=0;
    for(const k of this.keys){
      const size=this.schema[k].BYTES_PER_ELEMENT;
      bytes=Math.ceil(bytes/size)*size+capacity*size+gap;
    }
    const block=new ArrayBuffer(bytes);
    let offset=0;
    for(const k of this.keys){
      const Type=this.schema[k],size=Type.BYTES_PER_ELEMENT;
      offset=Math.ceil(offset/size)*size;
      const a=new Type(block,offset,capacity);
      if(this.capacity)a.set(this[k]);
      next[k]=a;offset+=a.byteLength+gap;
    }
    Object.assign(this,next,{capacity,bytes});
    this.growths++;growths++;
  }
}
const common={slot:U,shape:B,material:B,x:F,y:F,vx:F,vy:F,r:F};
class Bank extends Columns {
  poses=[];live;pos;cached;active=0;
  slot;shape;material;x;y;vx;vy;r;
  halfY;angle;spin;geometry;im;ii;radius;revision;sleep;quiet;parentA;parentB;restX;restY;restA;cos;sin;px;py;pa;
  constructor(rigid){
    super();
    this.init(rigid?{...common,fixed:B,drag:F,friction:F,elastic:F,category:U,mask:U,group:Int32Array,grain:F,wear:F,damageRevision:U,cached:F,pos:U,halfY:F,angle:F,spin:F,geometry:U,im:F,ii:F,radius:F,revision:F,sleep:B,quiet:U,parentA:U,parentB:U,watch:B,restX:F,restY:F,restA:F,cos:F,sin:F,px:F,py:F,pa:F}:{...common,weight:F,bond:F});
    this.size=0;
  }
  // live[] lists awake rows. Keep this permutation outside the columns
  // copied by erase(), since it is indexed by active rank, not body row.
  reserve(n){
    const old=this.capacity;
    super.reserve(n);
    if(this.capacity!==old&&this.schema.sleep){
      const live=new Uint32Array(this.capacity);
      if(this.live)live.set(this.live);
      this.live=live;this.bytes+=live.byteLength;
    }
  }
  erase(i){
    if(this.live){
      const rank=this.pos[i],last=this.live[--this.active];
      this.live[rank]=last;this.pos[last]=rank;
    }
    const j=--this.size;
    if(i!==j&&this.live&&!this.sleep[j])this.live[this.pos[j]]=i;
    if(i!==j)for(const k of this.keys)this[k][i]=this[k][j];
  }
}

export class Store {
  traceWake=null;
  constructor(){
    this.rigid=new Bank(true);this.sand=new Bank(false);this.water=new Bank(false);
    this.layers=[null,this.rigid,this.sand,this.water];
    this.slots=new Columns({id:F,layer:B,row:U,free:U,queued:B,edits:U});
    this.handles=new Map();this.serial=this.stamp=this.grainVersion=0;
    this.stock=new Columns({x:F,y:F,born:F,chip:B});
    this.planks=[];this.seed=0;
    this.freeShapes=[];this.shapes=[null];this.reset();
  }
  reset(){
    this.grainIndex=null;this.origin=this.serial;this.planks.length=0;
    this.freeShapes.length=this.reactive=this.shapeCount=0;
    this.woken=0;this.grainVersion++;this.handles.clear();this.shapes.length=1;
    this.rigid.poses.length=0;this.rigid.active=0;
    this.rigid.size=this.sand.size=this.water.size=0;
    this.next=1;this.free=this.edits=this.geometryBytes=0;
    this.slots.queued.fill(0);this.slots.layer.fill(0);
    this.version=(this.version||0)+1;
  }
  get size(){return this.handles.size}
  get allocated(){return this.stock.bytes+this.slots.bytes+this.rigid.bytes+this.sand.bytes+this.water.bytes+this.geometryBytes}
  // Local points belong to an immutable geometry, independent of material.
  polygon(points,holes=[]){
    if(points.length<6||points.length%2)throw Error('Неверный контур');
    return this.register(compile(points,holes));
  }
  register(g){
    if(g.slot&&this.shapes[g.slot]===g)return g.slot;
    const slot=this.freeShapes.pop()||this.shapes.length;
    this.shapes[slot]=g;g.slot=slot;g.owners=0;
    this.geometryBytes+=g.bytes;this.shapeCount++;
    return slot;
  }
  release(slot){
    const g=this.shapes[slot];
    if(!g||--g.owners)return;
    this.geometryBytes-=g.bytes;this.shapeCount--;
    this.shapes[slot]=null;this.freeShapes.push(slot);g.slot=0;
    if(!this.shapeCount){this.shapes.length=1;this.freeShapes.length=0}
  }
  bindGeometry(k,g){
    const bank=this.rigid.poses;
    if(bank[k])this.geometryBytes-=bank[k].bytes;
    if(g)g.owners++;
    // Single triangles and quads use the detector's shared row bank.
    const cache=bank[k]=g&&!g.small?poses(g,bank[k]):null;
    if(cache)this.geometryBytes+=cache.bytes;
  }
  reshape(id,shape,r,halfY=r,geometry=0,keepDamage=false){
    const k=this.handles.get(id),i=this.slots.row[k],b=this.rigid;
    if(this.slots.layer[k]!==1||!(r>0&&halfY>0))throw Error('Неверное тело');
    const g=shape===POLYGON?this.shapes[geometry]:null;
    if(shape===POLYGON&&!g)throw Error('Нет контура');
    this.beforeEdit?.(k);
    if(!keepDamage)this.materials?.forget(k);
    const old=b.geometry[i];
    b.shape[i]=shape;b.geometry[i]=g?geometry:0;b.r[i]=g?g.x:r;
    b.halfY[i]=g?g.y:shape===DISC?r:halfY;
    if(old!==b.geometry[i]){
      this.bindGeometry(k,g);
      if(old)this.release(old);
    }
    b.quiet[i]=0;mass(this,i);this.touch(k);this.version++;
  }
  // A reaction can change a material while preserving the game handle.
  // Called immediately before reshape, which recomputes mass and wakes supports.
  rematerial(k,material){
    const b=this.rigid,i=this.slots.row[k],old=b.material[i];
    if(old===material)return;
    if(old===WOOD){
      if(this.stock.chip[k])this.materials.chips--;
      this.stock.chip[k]=0;this.planks[k]=null;
    }
    if(old===WOOD||old===IRON)this.reactive--;
    if(material===WOOD||material===IRON)this.reactive++;
    if(material===WOOD){
      const t=this.stock;
      t.reserve(k+1);t.x[k]=t.y[k]=t.chip[k]=0;t.born[k]=-1;
      this.planks[k]={w:b.r[i],h:b.halfY[i],seed:hash(this.seed^this.slots.id[k]),field:null};
    }
    b.material[i]=material;b.wear[i]=0;b.damageRevision[i]++;
  }
  touch(k){
    const p=this.slots;
    if(!p.queued[k]){p.queued[k]=1;p.edits[this.edits++]=k}
  }
  add(shape,material,x,y,r,halfY=r,geometry=0,plank=null){
    const layer=material===SAND?2:material===WATER?3:1;
    if(layer!==1&&shape!==DISC)throw Error('Форма частицы должна быть кругом');
    if(shape===POLYGON){
      const g=this.shapes[geometry];if(!g)throw Error('Нет контура');
      r=g.x;halfY=g.y;
    }
    if(!Number.isFinite(x+y+r+halfY)||r<=0||halfY<=0)throw Error('Неверные границы');
    const p=this.slots,b=this.layers[layer],k=this.free||this.next;
    p.reserve(k+1);b.reserve(b.size+1);
    if(this.free)this.free=p.free[k];else this.next++;
    const i=b.size++,id=++this.serial;
    p.id[k]=id;p.layer[k]=layer;p.row[k]=i;
    b.slot[i]=k;b.shape[i]=shape;b.material[i]=material;
    b.x[i]=x;b.y[i]=y;b.r[i]=r;b.vx[i]=b.vy[i]=0;
    if(layer===1){
      if(material===WOOD||material===IRON)this.reactive++;
      if(material===WOOD){
        const t=this.stock;
        t.reserve(k+1);
        t.x[k]=t.y[k]=t.chip[k]=0;t.born[k]=-1;
        // A fragment supplies its parent sheet. It never regenerates a knot.
        this.planks[k]=plank??{w:r,h:halfY,seed:hash(this.seed^Math.imul(id-this.origin,0x9e3779b1)),field:null};
      }
      b.fixed[i]=b.elastic[i]=b.group[i]=0;b.drag[i]=.99;b.friction[i]=.1;
      b.category[i]=1;b.mask[i]=0xffffffff;
      b.grain[i]=r>=halfY?0:Math.PI/2;b.damageRevision[i]=b.wear[i]=0;
      if(shape===POLYGON)this.bindGeometry(k,this.shapes[geometry]);
      b.pos[i]=b.active;b.live[b.active++]=i;
      b.angle[i]=b.spin[i]=0;b.halfY[i]=shape===DISC?r:halfY;b.geometry[i]=shape===POLYGON?geometry:0;
      b.watch[i]=b.sleep[i]=b.quiet[i]=b.parentA[i]=b.parentB[i]=0;
      b.px[i]=x;b.py[i]=y;b.pa[i]=0;b.cached[i]=0;b.cos[i]=1;b.sin[i]=0;mass(this,i);
    }
    if(layer===2){b.weight[i]=1;b.bond[i]=0;this.grainVersion++}
    this.handles.set(id,k);this.touch(k);this.version++;
    return id;
  }
  remove(id){
    const k=this.handles.get(id);if(!k)return false;
    const p=this.slots,b=this.layers[p.layer[k]],i=p.row[k];
    if(b===this.sand){
      this.grainVersion++;
      this.grainIndex?.erase(this,i+1);
    }
    this.beforeEdit?.(k);
    if(b===this.rigid){
      if(b.geometry[i]){this.bindGeometry(k,null);this.release(b.geometry[i])}
      if(b.material[i]===WOOD){
        if(this.stock.chip[k]&&this.materials)this.materials.chips--;
        this.stock.chip[k]=0;this.planks[k]=null;
      }
      if(b.material[i]===WOOD||b.material[i]===IRON){
        this.reactive--;this.materials?.forget(k);
      }
    }
    if(b===this.rigid)this.supportIndex?.retire(k);
    b.erase(i);
    if(i<b.size){
      p.row[b.slot[i]]=i;
      if(b===this.rigid)this.onCompact?.(b.size,i);
    }
    this.handles.delete(id);p.layer[k]=0;p.free[k]=this.free;this.free=k;
    this.touch(k);this.version++;return true;
  }
}
