'use strict';
// Dry sand experiment. Shares emission, swept solid geometry and load
// transfer with Grains, but grain motion never uses the column pile solver.
(function(root,Grains){
// The two downhill sides are relative to the current gravity vector.
const LEFT=1,RIGHT=2,BASE=4,PASSES=4;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(v,hi));
class PBDSand extends Grains {
 constructor(){
  super();
  this.revision=0;
  this.poses=new Map();
  this.pairs=new Uint32Array(0)
 }
 clear(){
  super.clear();this.poses.clear();this.revision++
 }
 pour(sim,x,y,n=15){
  const start=this.items.length,first=super.pour(sim,x,y,n,'sand2');
  const g=sim.engine.gravity,k=sim.size*(n>=10?.108:.038)/Math.max(1,Math.hypot(g.x,g.y));
  for(let i=start;i<this.items.length;i++){
   const p=this.items[i];p.vx+=g.x*k;p.vy+=g.y*k
  }
  return first
 }
 blast(sim,x,y,reach){
  for(const p of this.items){
   const dx=p.x-x,dy=p.y-y,d2=dx*dx+dy*dy;
   if(d2>=reach*reach)continue;
   const d=Math.sqrt(d2),kick=sim.size*.21*(1-d/reach)/(d||1);
   p.vx+=dx*kick;p.vy+=dy*kick;p.rest=false;this.idle=false
  }
 }
 plow(sim,b,dx,dy){
  super.plow(sim,b,dx,dy,true)
 }
 // Build one list of unordered nearby pairs per prediction. Reserve
 // extra space for contacts created by other constraints on this step.
 neighbours(n,pitch,gx,gy){
  const {first,next,cols,rows,x,y,locked,seat,degree,radii}=this;
  first.fill(-1,0,cols*rows);
  let count=0,{pairs}=this;
  const limit=pitch*pitch;
  for(let i=0;i<n;i++){
   const px=x[i],py=y[i],cell=2+Math.floor(px/pitch)+cols*(2+Math.floor(py/pitch));
   let local=0;
   // Bound pathological heaps drawn at the same point during pause.
   nearby:for(let row=cell-cols;row<=cell+cols;row+=cols)for(let k=row-1;k<=row+1;k++){
    for(let j=first[k];j>=0;j=next[j]){
     const dx=px-x[j],dy=py-y[j];
     const d2=dx*dx+dy*dy;
     if(d2>limit)continue;
     if(++local>24)break nearby;
     // Recheck support even for sleeping pairs. The small skin absorbs
     // solver error. A gap after digging releases the layers above it.
     const span=radii[i]+radii[j];
     if(d2<(span+pitch*.038)**2){
      const down=dx*gx+dy*gy,cross=dx*gy-dy*gx;
      if(locked[i]&&down>span*.15)seat[j]|=BASE;
      if(locked[j]&&down< -span*.15)seat[i]|=BASE;
      if(down> -span*.08)seat[j]|=cross<0?LEFT:RIGHT;
      if(down<  span*.08)seat[i]|=cross>0?LEFT:RIGHT;
      degree[i]++;degree[j]++
     }
     if(locked[i]&&locked[j])continue;
     if(count===pairs.length){
      const larger=new Uint32Array(Math.max(n*12,count*2));larger.set(pairs);this.pairs=pairs=larger
     }
     pairs[count++]=i;pairs[count++]=j;
    }
   }
   next[i]=first[cell];first[cell]=i
  }
  return count
 }
 // Resolve each pair along its own normal. Tangential displacement is
 // limited by the contact pressure, so a supported slope can resist slip.
 project(count,gx,gy,pass){
  const reverse=pass&1;
  const {x,y,x0,y0,radii,pairs,locked,degree,quiet}=this;
  for(let a=reverse?count-2:0;a>=0&&a<count;a+=reverse?-2:2){
   const i=pairs[a],j=pairs[a+1],span=radii[i]+radii[j];
   let nx=x[i]-x[j],ny=y[i]-y[j];
   const d2=nx*nx+ny*ny;
   if(d2>=span*span)continue;
   const d=Math.sqrt(d2);
   if(d<1e-6){nx=(i&1)?1:-1;ny=0}else{nx/=d;ny/=d}
   const penetration=span-d;
   // A grain painted inside the bed needs room. Wake its immediate
   // support only if the previous passes could not relieve the overlap.
   if(pass===PASSES-1&&(locked[i]||locked[j])&&penetration>span*.10&&degree[i]>=3&&degree[j]>=3){
    locked[i]=locked[j]=quiet[i]=quiet[j]=0
   }
   const slide=ny*(x0[i]-x0[j])-nx*(y0[i]-y0[j]);
   // An exposed grain rolls off the slope more easily than a grain
   // wedged between several neighbours in the interior.
   const limit=penetration*(degree[i]<3||degree[j]<3 ? .145 : .29);
   const friction=clamp(slide,-limit,limit);
   const cx=nx*penetration+ny*friction,cy=ny*penetration-nx*friction;
   // A resting base carries the load without receiving a new impulse
   // from every grain in the column on every solver pass.
   const weight=locked[i]?0:locked[j]?1:.5-.18*(nx*gx+ny*gy);
   x[i]+=cx*weight;y[i]+=cy*weight;
   x[j]-=cx*(1-weight);y[j]-=cy*(1-weight)
  }
 }
 bounds(sim,solids,gx,gy){
  const {items,x,y,x0,y0,radii,locked}=this,{w,h}=sim;
  for(let i=0;i<items.length;i++){
   if(locked[i])continue;
   const r=radii[i];
   if(x[i]<r||x[i]>w-r){
    const edge=clamp(x[i],r,w-r),friction=Math.abs(edge-x[i])*.62;
    y[i]+=clamp(y0[i]-y[i],-friction,friction);x[i]=edge
   }
   if(y[i]<r||y[i]>h-r){
    const edge=clamp(y[i],r,h-r),friction=Math.abs(edge-y[i])*.62;
    x[i]+=clamp(x0[i]-x[i],-friction,friction);y[i]=edge
   }
  }
  // Body bounds cull most tests. For busy scenes query the local grain
  // grid instead of testing every grain against every body.
  const {pitch,cols,first,next}=this,probe=this.probe;
  for(const b of solids){
   const {min,max}=b.bounds,pad=pitch*1.6;
   const left=clamp(Math.floor((min.x-pad)/pitch)+2,0,cols-1),right=clamp(Math.floor((max.x+pad)/pitch)+2,0,cols-1);
   const top=Math.max(0,Math.floor((min.y-pad)/pitch)+2),bottom=Math.min(this.rows-1,Math.floor((max.y+pad)/pitch)+2);
   for(let j=top;j<=bottom;j++)for(let k=j*cols+left;k<=j*cols+right;k++){
    for(let i=first[k];i>=0;i=next[i]){
     const r=radii[i];
     if(x[i]<min.x-r||x[i]>max.x+r||y[i]<min.y-r||y[i]>max.y+r)continue;
     probe.x=x[i];probe.y=y[i];probe.vx=items[i].vx;probe.vy=items[i].vy;
     if(!sim.water.collide(probe,b,r,sim,true))continue;
     if((probe.x-x[i])*gx+(probe.y-y[i])*gy<0)items[i].support=b.id+1;
     x[i]=clamp(probe.x,r,w-r);y[i]=clamp(probe.y,r,h-r)
    }
   }
  }
 }
 step(sim){
  const {items}=this,n=items.length;
  if(!n){this.poses.clear();this.list=null;this.idle=false;return}
  const {size:s,w,h,engine}=sim,{x:gx,y:gy}=engine.gravity;
  const gravity=Math.hypot(gx,gy)||1,ux=gx/gravity,uy=gy/gravity;
  const solids=sim.bodies.filter(b=>!b.isSensor&&!b.pocket);
  const reset=this.list!==items||this.count>n||this.gx!==gx||this.gy!==gy||
   this.w!==w||this.h!==h||this.scale!==s;
  const asleep=this.idle&&!reset&&this.count===n;
  const area=this.sleepBounds;
  // Moving objects on the other side of the screen cannot disturb a pile
  // resting on the floor. Still check for wind, portals and brush impulses.
  if(asleep&&area&&solids.every(b=>b.bounds.max.x<area.left||b.bounds.min.x>area.right||
     b.bounds.max.y<area.top||b.bounds.min.y>area.bottom)&&
     !items.some(p=>p.vx||p.vy||!p.rest||p.portalAt>sim.t))return;
  const pitch=this.pitch=s*.148;
  this.prepare(w,h,pitch);
  // Compare poses after load transfer. A block can move by a fraction of
  // a pixel under gravity each tick, then settle back on the same grains.
  if(solids.length)this.support(sim,true);
  let fixed=solids.length===this.poses.size;
  if(fixed)for(const b of solids){
   const pose=this.poses.get(b);
   if(!pose||pose.mesh!==b.art.mesh||pose.width!==b.art.width||pose.height!==b.art.height||
    Math.abs(b.angle-pose.a)>.001||Math.abs(b.position.x-pose.x)+Math.abs(b.position.y-pose.y)>.12){fixed=false;break}
  }
  if(!fixed){
   this.poses.clear();
   for(const b of solids)this.poses.set(b,{...b.position,a:b.angle,mesh:b.art.mesh,width:b.art.width,height:b.art.height})
  }
  if(fixed&&asleep&&!items.some(p=>p.vx||p.vy||!p.rest||p.portalAt>sim.t))return;
  if(reset||this.count!==n||asleep)this.calm=0;
  this.idle=false;this.revision++;this.list=items;this.count=n;
  this.gx=gx;this.gy=gy;this.w=w;this.h=h;this.scale=s;
  if(!this.x||this.x.length<n){
   for(const k of ['x','y','x0','y0','radii'])this[k]=new Float64Array(Math.max(256,n*2));
   this.probe={};
   // Appending grains must not wake the bed at an allocation boundary.
   for(const key of ['locked','quiet']){
    const old=this[key];
    this[key]=new Uint8Array(this.x.length);
    if(old&&!reset)this[key].set(old)
   }
   this.seat=new Uint8Array(this.x.length);
   this.degree=new Uint16Array(this.x.length)
  }
  const {x,y,x0,y0,radii,locked,quiet,seat,degree}=this;
  if(reset){locked.fill(0);quiet.fill(0);degree.fill(0);this.fast=0}
  let peak=0,energy=0;
  for(let i=0;i<n;i++){
   const p=items[i];radii[i]=p.r;
   peak=Math.max(peak,p.vx*p.vx+p.vy*p.vy);
   if(locked[i]&&(p.vx||p.vy||!p.rest||p.portalAt>sim.t||p.support&&!fixed))locked[i]=quiet[i]=0;
   if(!locked[i])p.support=0
  }
  // Keep the smaller substep briefly after a fast impact. Rapid switching
  // at the threshold used to change the compression of the whole heap.
  this.fast=peak>(s*.068)**2?8:Math.max(0,(this.fast||0)-1);
  const steps=this.fast||gravity*.278>s*.022 ? 2 : 1,dt=1/steps;
  // Limit penetration on an existing contact even at the strongest
  // gravity presets. Grains in free flight get the full acceleration.
  const contactGravity=Math.min(.278,s*.022/gravity);
  const residual=Math.min(.08,s*.004/gravity);
  const restSpeed=Math.min(s*.0014,gravity*.11);
  for(let sub=0;sub<steps;sub++){
   for(let i=0;i<n;i++){
    const p=items[i];
    const touching=degree[i]>0||p.support;
    x0[i]=p.x;y0[i]=p.y;seat[i]=degree[i]=0;
    if(locked[i]){x[i]=p.x;y[i]=p.y;continue}
    // A persistent contact already balances most of the load. Predict
    // only its residual so it does not have to spring back every step.
    const acc=(quiet[i]>=2 ? residual : touching ? contactGravity : .278)*dt;
    p.vx=clamp(p.vx*(1-.008*dt)+acc*gx,-s*.18,s*.18);
    p.vy=clamp(p.vy*(1-.008*dt)+acc*gy,-s*.18,s*.18);
    x[i]=p.x+dt*p.vx;y[i]=p.y+dt*p.vy
   }
   const count=this.neighbours(n,pitch,ux,uy);
   for(let pass=0;pass<PASSES;pass++){
    this.project(count,ux,uy,pass);
    this.bounds(sim,solids,gx,gy)
   }
   peak=0;energy=0;
   for(let i=0;i<n;i++){
    const p=items[i];
    const vx=(x[i]-x0[i])*steps,vy=(y[i]-y0[i])*steps;
    const r=p.r+s*.001;
    const packed=degree[i]>=3;
    const edge=(ux<-.9&&x[i]<=r)||(ux>.9&&x[i]>=w-r)||
     (uy<-.9&&y[i]<=r)||(uy>.9&&y[i]>=h-r);
    const braced=packed||(seat[i]&(LEFT|RIGHT))===(LEFT|RIGHT);
    const supported=edge||p.support!==0||((seat[i]&BASE)!==0&&(locked[i]!==0||braced));
    if(locked[i]&&supported&&!vx&&!vy)continue;
    if(locked[i])locked[i]=quiet[i]=0;
    const speed2=p.vx*p.vx+p.vy*p.vy;
    const projected=vx*vx+vy*vy;
    const speedLimit=Math.max((s*.009)**2,speed2);
    const scale=projected>speedLimit?Math.sqrt(speedLimit/projected):1;
    // Dissipate only the extra upward speed created by separating
    // compressed neighbours. Preserve existing blast and brush impulses.
    const incoming=Math.min(0,p.vx*ux+p.vy*uy);
    const rise=packed ? .5*Math.min(0,(vx*ux+vy*uy)*scale-incoming) : 0;
    p.vx=vx*scale-rise*ux;p.vy=vy*scale-rise*uy;
    p.x=x[i];p.y=y[i];
    const v2=p.vx*p.vx+p.vy*p.vy;
    peak=Math.max(peak,v2);energy+=v2;
    const resisted=projected<speed2*.95;
    p.rest=v2<restSpeed*restSpeed&&(supported||resisted||degree[i]>0);
    if(p.rest)p.vx=p.vy=0;
    if(projected<(s*.0045)**2&&(supported||packed&&resisted)){
     if(quiet[i]<7)quiet[i]++;
     if(quiet[i]===7&&supported){locked[i]=1;p.rest=true;p.vx=p.vy=0}
    }else quiet[i]=0
   }
  }
  this.calm=peak<(s*.021)**2&&energy<n*(s*.0022)**2?(this.calm||0)+1:0;
  if(this.calm>=16&&this.calm%4===0&&this.connected(sim)){
   let left=w,right=0,top=h,bottom=0,onBody=false;
   for(const p of items){
    if(p.support){onBody=true;break}
    left=Math.min(left,p.x-s);right=Math.max(right,p.x+s);
    top=Math.min(top,p.y-s);bottom=Math.max(bottom,p.y+s)
   }
   this.sleepBounds=onBody?null:{left,right,top,bottom};
   this.idle=true;locked.fill(1,0,n)
  }
 }
}
if(typeof module!=='undefined')module.exports=PBDSand;else root.PBDSand=PBDSand
})(globalThis,typeof require==='function'?require('./grains.js'):globalThis.Grains);
