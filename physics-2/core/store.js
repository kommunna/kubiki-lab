// Initial state, in world units. Indices remain stable until a scene reset.
// No gameplay capacity, removal policy or precision heuristics.
export const CUBE=1, SAND=2, WATER=3, OUTLINE=4;
const columns={x:Float64Array,y:Float64Array,r:Float64Array,kind:Uint8Array};
export class Store {
  constructor(){
    this.size=this.capacity=this.version=this.bytes=0;
    this.contour=new Float64Array(0);
    this.dirty=null;
  }
  reserve(n){
    if(n<=this.capacity)return;
    const capacity=Math.max(64,n,this.capacity*2), buffers={};
    let bytes=0;
    for(const [key,Type] of Object.entries(columns)){
      const buffer=new Type(capacity);
      if(this.size)buffer.set(this[key].subarray(0,this.size));
      bytes+=buffer.byteLength;
      buffers[key]=buffer;
    }
    Object.assign(this,buffers,{capacity,bytes});
  }
  reset(n){
    this.size=0;
    this.reserve(n);
    this.contour=new Float64Array(0);
    this.invalidate();
  }
  add(kind,x,y,r){
    this.reserve(this.size+1);
    const i=this.size++;
    this.kind[i]=kind; this.x[i]=x; this.y[i]=y; this.r[i]=r;
    this.invalidate(x-r,y-r,x+r,y+r);
    return i;
  }
  // Old and new extents must both be registered when editing a region.
  invalidate(x0=-Infinity,y0=-Infinity,x1=Infinity,y1=Infinity){
    this.version++;
    const d=this.dirty;
    if(!d){this.dirty={x0,y0,x1,y1};return}
    d.x0=Math.min(d.x0,x0); d.y0=Math.min(d.y0,y0);
    d.x1=Math.max(d.x1,x1); d.y1=Math.max(d.y1,y1);
  }
  get allocated(){return this.bytes+this.contour.byteLength}
}
