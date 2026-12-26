'use strict';
// Dry sand experiment. Shares emission, swept solid geometry and load
// transfer with Grains, but grain motion never uses the column pile solver.
(function(root,Grains){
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
 neighbours(n,pitch){
  const {first,next,cols,rows,x,y}=this;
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
     if(dx*dx+dy*dy>limit)continue;
     if(count===pairs.length){
      const larger=new Uint32Array(Math.max(n*12,count*2));larger.set(pairs);this.pairs=pairs=larger
     }
     pairs[count++]=i;pairs[count++]=j;
     if(++local===24)break nearby
    }
   }
   next[i]=first[cell];first[cell]=i
  }
  return count
 }
 // Resolve each pair along its own normal. Tangential displacement is
 // limited by the contact pressure, so a supported slope can resist slip.
 project(count,gx,gy,reverse){
  const {x,y,x0,y0,radii,pairs}=this;
  for(let a=reverse?count-2:0;a>=0&&a<count;a+=reverse?-2:2){
   const i=pairs[a],j=pairs[a+1],span=radii[i]+radii[j];
   let nx=x[i]-x[j],ny=y[i]-y[j];
   const d2=nx*nx+ny*ny;
   if(d2>=span*span)continue;
   const d=Math.sqrt(d2);
   if(d<1e-6){nx=(i&1)?1:-1;ny=0}else{nx/=d;ny/=d}
   const penetration=span-d;
   const slide=ny*(x0[i]-x0[j])-nx*(y0[i]-y0[j]);
   const friction=clamp(slide,-.37*penetration,.37*penetration);
   const cx=nx*penetration+ny*friction,cy=ny*penetration-nx*friction;
   // Bias corrections towards the upper grain in a loaded contact.
   const weight=.5-.24*(nx*gx+ny*gy);
   x[i]+=cx*weight;y[i]+=cy*weight;
   x[j]-=cx*(1-weight);y[j]-=cy*(1-weight)
  }
 }
 bounds(sim,solids,gx,gy){
  const {items,x,y,x0,y0,radii}=this,{w,h}=sim;
  for(let i=0;i<items.length;i++){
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
  if(!n){this.poses.clear();return}
  const {size:s,w,h,engine}=sim,{x:gx,y:gy}=engine.gravity;
  const gravity=Math.hypot(gx,gy)||1,ux=gx/gravity,uy=gy/gravity;
  const solids=sim.bodies.filter(b=>!b.isSensor&&!b.pocket);
  let fixed=this.list===items&&this.count===n&&this.gx===gx&&this.gy===gy&&this.w===w&&this.h===h&&this.scale===s&&solids.length===this.poses.size;
  if(fixed)for(const b of solids){
   const pose=this.poses.get(b);
   if(!pose||pose.mesh!==b.art.mesh||pose.width!==b.art.width||pose.height!==b.art.height||
    Math.abs(b.angle-pose.a)>.001||Math.abs(b.position.x-pose.x)+Math.abs(b.position.y-pose.y)>.12){fixed=false;break}
  }
  if(!fixed){
   this.poses.clear();this.calm=0;
   for(const b of solids)this.poses.set(b,{...b.position,a:b.angle,mesh:b.art.mesh,width:b.art.width,height:b.art.height})
  }
  const pitch=this.pitch=s*.148;
  this.prepare(w,h,pitch);
  if(solids.length)this.support(sim,true);
  if(fixed&&this.idle&&!items.some(p=>p.vx||p.vy||!p.rest||p.portalAt>sim.t))return;
  this.idle=false;this.revision++;this.list=items;this.count=n;
  this.gx=gx;this.gy=gy;this.w=w;this.h=h;this.scale=s;
  if(!this.x||this.x.length<n){
   for(const k of ['x','y','x0','y0','radii'])this[k]=new Float64Array(Math.max(256,n*2));
   this.probe={}
  }
  const {x,y,x0,y0,radii}=this;
  let peak=0,energy=0;
  for(let i=0;i<n;i++){
   const p=items[i];radii[i]=p.r;
   peak=Math.max(peak,p.vx*p.vx+p.vy*p.vy);p.support=0
  }
  const steps=peak>(s*.068)**2?2:1,dt=1/steps;
  // Do not turn a large positional correction from a brush stroke
  // into an unbounded launch velocity.
  for(let sub=0;sub<steps;sub++){
   for(let i=0;i<n;i++){
    const p=items[i],r=p.r;
    x0[i]=p.x;y0[i]=p.y;
    p.vx=clamp(p.vx*(1-.008*dt)+.278*dt*gx,-s*.18,s*.18);
    p.vy=clamp(p.vy*(1-.008*dt)+.278*dt*gy,-s*.18,s*.18);
    x[i]=p.x+dt*p.vx;y[i]=p.y+dt*p.vy
   }
   const count=this.neighbours(n,pitch);
   for(let pass=0;pass<4;pass++){
    this.project(count,ux,uy,pass&1);
    this.bounds(sim,solids,gx,gy)
   }
   peak=0;energy=0;
   for(let i=0;i<n;i++){
    const p=items[i];
    const vx=(x[i]-x0[i])*steps,vy=(y[i]-y0[i])*steps;
    const speed2=p.vx*p.vx+p.vy*p.vy;
    const projected=vx*vx+vy*vy;
    const speedLimit=Math.max((s*.009)**2,speed2);
    const scale=projected>speedLimit?Math.sqrt(speedLimit/projected):1;
    p.vx=vx*scale;p.vy=vy*scale;
    p.x=x[i];p.y=y[i];
    const v2=p.vx*p.vx+p.vy*p.vy;
    peak=Math.max(peak,v2);energy+=v2;
    p.rest=v2<(s*.0014)**2;
    if(p.rest)p.vx=p.vy=0
   }
  }
  this.calm=peak<(s*.021)**2&&energy<n*(s*.0022)**2?(this.calm||0)+1:0;
  if(this.calm>=16&&this.calm%4===0&&this.connected(sim))this.idle=true
 }
}
if(typeof module!=='undefined')module.exports=PBDSand;else root.PBDSand=PBDSand
})(globalThis,typeof require==='function'?require('./grains.js'):globalThis.Grains);
