'use strict';
// Hydrostatic rest belongs to supported water, never to a ballistic parcel.
// Measure bulk movement over a window. An impact wakes the local halo first,
// and a moving pressure front reaches the next wet tiles each tick.
(function(root){
class WaterRegions{
 constructor(){this.walls=new Map();this.frame=0}
 prepare(sim,w,h,pitch){
  const g=sim.engine.gravity;
  if(this.w===w&&this.h===h&&this.pitch===pitch&&this.gx===g.x&&this.gy===g.y)return;
  this.w=w;this.h=h;this.pitch=pitch;this.gx=g.x;this.gy=g.y;
  this.cols=Math.ceil(w/pitch)+4;this.rows=Math.ceil(h/pitch)+4;
  const n=this.cols*this.rows;
  for(const key of ['count','before','queue'])this[key]=new Int32Array(n);
  for(const key of ['delay','support','wake','rest','state'])this[key]=new Uint8Array(n);
  for(const key of ['peak','energy','shift','flow'])this[key]=new Float32Array(n);
  this.walls.clear();this.reset=true
 }
 key(x,y){
  const c=Math.min(this.cols-2,Math.max(1,Math.floor(x/this.pitch)+2));
  const r=Math.min(this.rows-2,Math.max(1,Math.floor(y/this.pitch)+2));
  return r*this.cols+c
 }
 mark(k){
  const s=this.cols;
  for(let i=k-s;i<=k+s;i+=s)this.wake[i-1]=this.wake[i]=this.wake[i+1]=1
 }
 rect(l,t,r,b){
  const a=this.key(l,t),d=this.key(r,b),s=this.cols;
  for(let i=a-s;i<=d+s;i+=s)this.wake.fill(1,i-1,i+2+d%s-a%s)
 }
 begin(sim,water,h){
  const a=water.store;
  this.prepare(sim,sim.w,sim.h,h*6);
  this.frame++;this.wake.fill(0);this.support.fill(0);
  this.count.fill(0);this.peak.fill(0);this.energy.fill(0);this.shift.fill(0);
  const event=water.topology!==this.topology;
  this.topology=water.topology;
  // Include old bounds for removals and changed shapes, even on a paused edit.
  for(const b of sim.bodies){
   if(b.pocket||b.isSensor)continue;
   const {min,max}=b.bounds;
   let rec=this.walls.get(b);
   if(!rec)this.walls.set(b,rec={});
   if(!rec.frame||rec.x!==b.position.x||rec.y!==b.position.y||rec.angle!==b.angle||rec.mesh!==b.art.mesh||
      rec.l!==min.x||rec.b!==max.y||rec.t!==min.y||rec.r!==max.x||b.art.fire||b.art.heat>.02||b.label==='sponge'){
    if(rec.frame)this.rect(rec.l,rec.t,rec.r,rec.b);
    this.rect(min.x,min.y,max.x,max.y);
    rec.x=b.position.x;rec.y=b.position.y;rec.angle=b.angle;rec.mesh=b.art.mesh;
    rec.l=min.x;rec.t=min.y;rec.r=max.x;rec.b=max.y
   }
   rec.frame=this.frame
  }
  for(const [b,r] of this.walls)if(r.frame!==this.frame){
   this.rect(r.l,r.t,r.r,r.b);this.walls.delete(b)
  }
  const {count,before,support,wake,cols,rest,delay,peak,energy,shift,state}=this;
  const g=sim.engine.gravity;
  const scale=1/(Math.hypot(g.x,g.y)||1),ux=g.x*scale,uy=g.y*scale;
  const s=h*h,window=this.frame%16===0;
  // Once a wave crosses a tile, propagate into the next occupied
  // neighbours. Moving supports never rely on the calm-window counter.
  let seeds=0;
  for(let i=0;i<a.size;i++){
   const x=a.x[i],y=a.y[i],k=this.key(x,y);
   const v=a.vx[i]*a.vx[i]+a.vy[i]*a.vy[i];
   peak[k]=Math.max(peak[k],v);energy[k]+=v;
   const drift=(x-a.anchorX[i])**2+(y-a.anchorY[i])**2;
   shift[k]+=drift;
   if(window||this.reset){a.anchorX[i]=x;a.anchorY[i]=y}
   if(!a.tile[i]||a.type[i]||v>.12*s||rest[k]&&!a.sleep[i]&&v>.04*s)this.mark(k);

   a.tile[i]=k;count[k]++;
   if(!support[k]&&(x+ux*h<0||y+uy*h<0||x+ux*h>sim.w||y+uy*h>sim.h||
      sim.bodies.length&&water.bins[Math.floor(x/sim.size)+1+water.stride*(Math.floor(y/sim.size)+1)]?.length&&
      !water.open(sim,x+ux*h*.8,y+uy*h*.8,h*.41))){
    support[k]=1;this.queue[seeds++]=k
   }
  }
  // Connectivity to a real floor or immersed support. An unsupported
  // component wakes on the same step its last support disappears.
  for(let q=0;q<seeds;q++){
   const k=this.queue[q];
   for(let j=k-cols;j<=k+cols;j+=cols)for(let l=j-1;l<=j+1;l++){
    if(count[l]&&!support[l]){support[l]=1;this.queue[seeds++]=l}
   }
  }
  for(let k=0;k<count.length;k++){
   const n=count[k];
   if(before[k]!==n){
    if(event)this.mark(k);
    else if(Math.abs(n-before[k])>4)wake[k]=1
   }
   before[k]=n
  }
  let idle=0;
  for(let k=0;k<count.length;k++){
   const n=count[k];
   if(!n){state[k]=delay[k]=rest[k]=this.flow[k]=0;continue}
   if(window)this.flow[k]=shift[k]/n;
   if(this.reset||wake[k]||!support[k]||n<3||peak[k]>.085*s||
     energy[k]>.021*s*n||this.flow[k]>.86*s){
    rest[k]=delay[k]=0;state[k]=support[k]?2:1;
    continue
   }
   if(delay[k]<20)delay[k]++;
   if(delay[k]===20){
    state[k]=4;rest[k]=1;idle+=n
   }else state[k]=3
  }
  this.reset=false;water.sleeping=idle;
  for(let i=0;i<a.size;i++){
   const k=a.tile[i];
   if(rest[k]){
    if(!a.sleep[i])a.vx[i]=a.vy[i]=0;
    a.sleep[i]=1
   }else{
    a.sleep[i]=0;
    // Remove only residual circulation in already supported, quiet
    // patches. Splash, impacts and free fall never enter this branch.
    if(delay[k]>4){
     const loss=Math.min(.18,(delay[k]-4)*.018);
     a.vx[i]*=1-loss;a.vy[i]*=1-loss
    }
   }
  }
 }
}
root.WaterRegions=WaterRegions
})(globalThis);
