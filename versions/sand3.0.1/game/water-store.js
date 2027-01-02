'use strict';
// Stable game-facing handles. The only copy of each physical channel lives in
// the dense pool. Rare reaction state stays on the handle, never on a grid.
(function(root){
const names=[null,'acid','ferro','honey','melt'];
const columns=['x','y','vx','vy','visc','density','tension','drift','type','sleep','tile','anchorX','anchorY'];
class Parcel{
 constructor(a,i){
  this.a=a;this.i=i;
  this.absorbed=false;this.reactedAt=this.touched=this.heatedAt=-1;
  this.warm=this.portalAt=null;this.spike=this.dir=this.etchTicks=0;
  this.fromIce=false;this.remaining=undefined
 }
 get fluid(){return names[this.a.type[this.i]]}
 get x(){return this.a.x[this.i]}
 get y(){return this.a.y[this.i]}
 get vx(){return this.a.vx[this.i]}
 get vy(){return this.a.vy[this.i]}
 get density(){return this.a.density[this.i]}
 get visc(){return this.a.visc[this.i]}
 get tension(){return this.a.tension[this.i]}
 set visc(n){this.a.visc[this.i]=n}
 set x(n){const a=this.a,i=this.i;if(a.sleep[i]&&a.x[i]!==n)a.tile[i]=a.sleep[i]=0;a.x[i]=n}
 set y(n){const a=this.a,i=this.i;if(a.sleep[i]&&a.y[i]!==n)a.tile[i]=a.sleep[i]=0;a.y[i]=n}
 set vx(n){const a=this.a,i=this.i;if(a.sleep[i]&&a.vx[i]!==n)a.tile[i]=a.sleep[i]=0;a.vx[i]=n}
 set vy(n){const a=this.a,i=this.i;if(a.sleep[i]&&a.vy[i]!==n)a.tile[i]=a.sleep[i]=0;a.vy[i]=n}
}
class WaterStore{
 constructor(){this.size=this.capacity=0}
 reserve(n){
  if(n<=this.capacity)return;
  this.capacity=Math.max(256,2**Math.ceil(Math.log2(n)));
  for(const name of columns){
   const T=name==='type'||name==='sleep'?Uint8Array:name==='tile'?Int32Array:
     name==='visc'||name==='density'||name==='tension'?Float32Array:Float64Array;
   const buffer=new T(this.capacity);
   if(this[name])buffer.set(this[name]);
   this[name]=buffer
  }
  for(const name of ['freeX','freeY','wallX','wallY'])this[name]=new Float64Array(this.capacity)
 }
 add(x,y,vx,vy,type,m,activity){
  const i=this.size++;
  this.reserve(this.size);
  const p=new Parcel(this,i);
  this.anchorX[i]=this.x[i]=x;this.anchorY[i]=this.y[i]=y;
  this.vx[i]=vx;this.vy[i]=vy;
  this.type[i]=names.indexOf(type);this.visc[i]=m.viscosity;
  this.density[i]=m.density;this.tension[i]=m.tension;
  this.sleep[i]=this.tile[i]=this.drift[i]=0;p.activity=activity;
  return p
 }
 // Erasure, absorption and portals retain insertion order. Move only
 // surviving rows past the first hole, once per batch of removals.
 sync(drops){
  const n=drops.length;
  if(n===this.size)return;
  for(let i=0;i<n;i++){
   const p=drops[i],j=p.i;
   if(i===j)continue;
   for(const name of columns)this[name][i]=this[name][j];
   p.i=i
  }
  this.size=n
 }
}

// Stable counting sort. Each nonempty cell owns [start,end), with material
// bits for environmental queries. Empty cells don't need a prefix scan.
class ParcelGrid{
 constructor(){this.capacity=this.used=0}
 setup(w,h,r,n){
  this.pitch=r;this.width=Math.ceil(w/r)+6;this.height=Math.ceil(h/r)+6;
  const count=this.width*this.height;
  if(this.capacity<count){
   this.capacity=Math.ceil(count*1.25);this.used=0;
   for(const k of ['start','end','cells','mask'])this[k]=new Int32Array(this.capacity)
  }
  if(!this.index||this.index.length<n){
   this.index=new Int32Array(Math.max(256,n*2));this.keys=new Int32Array(this.index.length)
  }
 }
 build(a){
  const {start,end,cells,index,keys,mask,width,height,pitch:r}=this;
  for(let i=0;i<this.used;i++){
   const k=cells[i];start[k]=end[k]=mask[k]=0
  }
  let used=0,peak=0;
  for(let i=0;i<a.size;i++){
   const x=Math.min(width-2,Math.max(1,Math.floor(a.x[i]/r)+3));
   const y=Math.min(height-2,Math.max(1,Math.floor(a.y[i]/r)+3));
   const k=keys[i]=x+y*width;
   if(!end[k]++)cells[used++]=k;
   mask[k]|=1<<a.type[i]
  }
  for(let i=0,offset=0;i<used;i++){
   const k=cells[i],count=end[k];
   if(peak<count)peak=count;
   start[k]=end[k]=offset;offset+=count
  }
  for(let i=0;i<a.size;i++)index[end[keys[i]]++]=i;
  this.used=used;this.peak=peak
 }
 query(drops,l,t,r,b,visit,bits=-1){
  const {start,end,index,mask,width,height,pitch}=this;
  const left=Math.max(0,Math.floor(l/pitch)+3),right=Math.min(width-1,Math.floor(r/pitch)+3);
  const top=Math.max(0,Math.floor(t/pitch)+3),bottom=Math.min(height-1,Math.floor(b/pitch)+3);
  for(let y=top;y<=bottom;y++)for(let k=y*width+left;k<=y*width+right;k++){
   if(!(mask[k]&bits))continue;
   for(let j=start[k];j<end[k];j++){
    const p=drops[index[j]];
    if(!p||p.absorbed||p.x<l||p.x>r||p.y<t||p.y>b)continue;
    if(visit(p))return true
   }
  }
 }
}
root.WaterStorage={WaterStore,ParcelGrid};
})(globalThis);
