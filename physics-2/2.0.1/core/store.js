// Stable external handles, dense per-medium records, recyclable proxy slots.
// Numeric columns are never shared across media. Only growing a bank copies data.
export const BOX=1,DISC=2,POLYGON=3;
export const CUBE=1,WOOD=2,SAND=3,WATER=4;
const F=Float64Array,U=Uint32Array,B=Uint8Array;
export class Columns {
  constructor(schema){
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
  constructor(rigid){
    super(rigid?{...common,halfY:F,angle:F,spin:F,geometry:U}:common);
    this.size=0;
  }
  erase(i){
    const j=--this.size;
    if(i!==j)for(const k of this.keys)this[k][i]=this[k][j];
  }
}

export class Store {
  constructor(){
    this.rigid=new Bank(true);this.sand=new Bank(false);this.water=new Bank(false);
    this.layers=[null,this.rigid,this.sand,this.water];
    this.slots=new Columns({id:F,layer:B,row:U,free:U,queued:B,edits:U});
    this.handles=new Map();this.serial=0;
    this.shapes=[null];this.reset();
  }
  reset(){
    this.handles.clear();this.shapes.length=1;
    this.rigid.size=this.sand.size=this.water.size=0;
    this.next=1;this.free=this.edits=this.geometryBytes=0;
    this.slots.queued.fill(0);this.slots.layer.fill(0);
    this.version=(this.version||0)+1;
  }
  get size(){return this.handles.size}
  get allocated(){return this.slots.bytes+this.rigid.bytes+this.sand.bytes+this.water.bytes+this.geometryBytes}
  // Local points belong to an immutable geometry, independent of material.
  polygon(points){
    if(points.length<6||points.length%2)throw Error('Неверный контур');
    const data=new Float64Array(points);
    let x=0,y=0;
    for(let i=0;i<data.length;i+=2){
      x=Math.max(x,Math.abs(data[i]));y=Math.max(y,Math.abs(data[i+1]));
    }
    this.geometryBytes+=data.byteLength;
    return this.shapes.push({points:data,x,y})-1;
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
      b.angle[i]=b.spin[i]=0;b.halfY[i]=shape===DISC?r:halfY;b.geometry[i]=geometry;
    }
    this.handles.set(id,k);this.touch(k);this.version++;
    return id;
  }
  remove(id){
    const k=this.handles.get(id);if(!k)return false;
    const p=this.slots,b=this.layers[p.layer[k]],i=p.row[k];
    b.erase(i);
    if(i<b.size)p.row[b.slot[i]]=i;
    this.handles.delete(id);p.layer[k]=0;p.free[k]=this.free;this.free=k;
    this.touch(k);this.version++;return true;
  }
}
