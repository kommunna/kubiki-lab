import {compile,mass,poses} from '../rigid/geometry.js';
// Stable external handles, dense per-medium records, recyclable proxy slots.
// Numeric columns are never shared across media. Only growing a bank copies data.
export const BOX=1,DISC=2,POLYGON=3;
export const CUBE=1,WOOD=2,SAND=3,WATER=4;
const F=Float64Array,U=Uint32Array,B=Uint8Array;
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
    let bytes=0;
    for(const k of this.keys){
      const a=new this.schema[k](capacity);
      if(this.capacity)a.set(this[k]);
      next[k]=a;bytes+=a.byteLength;
    }
    Object.assign(this,next,{capacity,bytes});
    this.growths++;
  }
}
const common={slot:U,shape:B,material:B,x:F,y:F,vx:F,vy:F,r:F};
class Bank extends Columns {
  poses=[];live;pos;cached;active=0;
  slot;shape;material;x;y;vx;vy;r;
  halfY;angle;spin;geometry;im;ii;radius;revision;sleep;quiet;parentA;parentB;restX;restY;restA;cos;sin;px;py;pa;
  constructor(rigid){
    super();
    this.init(rigid?{...common,cached:F,pos:U,halfY:F,angle:F,spin:F,geometry:U,im:F,ii:F,radius:F,revision:F,sleep:B,quiet:U,parentA:U,parentB:U,watch:B,restX:F,restY:F,restA:F,cos:F,sin:F,px:F,py:F,pa:F}:common);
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
    this.shapes=[null];this.reset();
  }
  reset(){
    this.woken=0;this.grainVersion++;this.handles.clear();this.shapes.length=1;
    this.rigid.poses.length=0;this.rigid.active=0;
    this.rigid.size=this.sand.size=this.water.size=0;
    this.next=1;this.free=this.edits=this.geometryBytes=0;
    this.slots.queued.fill(0);this.slots.layer.fill(0);
    this.version=(this.version||0)+1;
  }
  get size(){return this.handles.size}
  get allocated(){return this.slots.bytes+this.rigid.bytes+this.sand.bytes+this.water.bytes+this.geometryBytes}
  // Local points belong to an immutable geometry, independent of material.
  polygon(points,holes=[]){
    if(points.length<6||points.length%2)throw Error('Неверный контур');
    const g=compile(points,holes);
    this.geometryBytes+=g.bytes;
    return this.shapes.push(g)-1;
  }
  bindGeometry(k,g){
    const bank=this.rigid.poses;
    if(bank[k])this.geometryBytes-=bank[k].bytes;
    const cache=bank[k]=g?poses(g):null;
    if(cache)this.geometryBytes+=cache.bytes;
  }
  reshape(id,shape,r,halfY=r,geometry=0){
    const k=this.handles.get(id),i=this.slots.row[k],b=this.rigid;
    if(this.slots.layer[k]!==1||!(r>0&&halfY>0))throw Error('Неверное тело');
    const g=shape===POLYGON?this.shapes[geometry]:null;
    if(shape===POLYGON&&!g)throw Error('Нет контура');
    this.beforeEdit?.(k);
    b.shape[i]=shape;b.geometry[i]=g?geometry:0;b.r[i]=g?g.x:r;
    b.halfY[i]=g?g.y:shape===DISC?r:halfY;
    this.bindGeometry(k,g);mass(this,i);this.touch(k);this.version++;
  }
  touch(k){
    const p=this.slots;
    if(!p.queued[k]){p.queued[k]=1;p.edits[this.edits++]=k}
  }
  add(shape,material,x,y,r,halfY=r,geometry=0){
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
      if(shape===POLYGON)this.bindGeometry(k,this.shapes[geometry]);
      b.pos[i]=b.active;b.live[b.active++]=i;
      b.angle[i]=b.spin[i]=0;b.halfY[i]=shape===DISC?r:halfY;b.geometry[i]=shape===POLYGON?geometry:0;
      b.watch[i]=b.sleep[i]=b.quiet[i]=b.parentA[i]=b.parentB[i]=0;
      b.px[i]=x;b.py[i]=y;b.pa[i]=0;b.cached[i]=0;b.cos[i]=1;b.sin[i]=0;mass(this,i);
    }
    if(layer===2)this.grainVersion++;
    this.handles.set(id,k);this.touch(k);this.version++;
    return id;
  }
  remove(id){
    const k=this.handles.get(id);if(!k)return false;
    const p=this.slots,b=this.layers[p.layer[k]],i=p.row[k];
    if(b===this.sand)this.grainVersion++;
    this.beforeEdit?.(k);
    if(b===this.rigid&&b.geometry[i])this.bindGeometry(k,null);
    b.erase(i);
    if(i<b.size){
      p.row[b.slot[i]]=i;
      if(b===this.rigid)this.onCompact?.(b.size,i);
    }
    this.handles.delete(id);p.layer[k]=0;p.free[k]=this.free;this.free=k;
    this.touch(k);this.version++;return true;
  }
}
