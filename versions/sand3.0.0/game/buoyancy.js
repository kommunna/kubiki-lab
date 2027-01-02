
'use strict';
// Archimedes' principle in 2D with unit thickness. Units are the same as
// Matter's mass/area and the sandbox's velocity in pixels per fixed tick.
(function(root,{Body}){
const {Sleeping}=typeof require==='function'?require('./contacts.js'):root.Contacts;
const WATER=.0011,dt2=(1000/60)**2;
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));

// Clip each convex part against z = level + slope*x in gravity coordinates.
// Integrate the area and first moments along the clipped edges. Using the
// individual parts avoids counting holes or the hull of a drawn shape.
function submerged(b,gx,gy,level,slope){
 let area2=0,mx=0,mz=0;
 const {x,y}=b.position;
 for(let k=b.parts.length>1?1:0;k<b.parts.length;k++){
  const points=b.parts[k].vertices,last=points[points.length-1];
  let ax=(last.x-x)*gy-(last.y-y)*gx,az=(last.x-x)*gx+(last.y-y)*gy;
  let da=az-level-slope*ax;
  let first=true,x0,z0,px,pz;
  function point(u,v){
   if(first){first=false;x0=u;z0=v}
   else{
    const cross=px*v-pz*u;
    area2+=cross;mx+=cross*(px+u);mz+=cross*(pz+v)
   }
   px=u;pz=v
  }
  for(const p of points){
   const bx=(p.x-x)*gy-(p.y-y)*gx,bz=(p.x-x)*gx+(p.y-y)*gy;
   const db=bz-level-slope*bx;
   if((da<0)!==(db<0)){
    const t=da/(da-db);
    point(ax+(bx-ax)*t,az+(bz-az)*t)
   }
   if(db>=0)point(bx,bz);
   ax=bx;az=bz;da=db
  }
  if(!first)point(x0,z0)
 }
 if(Math.abs(area2)<1e-5)return;
 const u=mx/(3*area2),v=mz/(3*area2);
 return {area:Math.abs(area2)*.5,x:x+gy*u+gx*v,y:y-gx*u+gy*v}
}

class Buoyancy {
 constructor(){this.records=new WeakMap();this.forces=[];this.bounds=[];this.cover=[];this.capacity=0}
 // The free surface is measured outside each body: its own interior has
 // no particles. Bin once per frame, even when Matter substeps a drag.
 prepare(sim){
  this.forces.length=0;
  this.bounds.length=0;
  for(const bin of this.cover)if(bin)bin.length=0;
  const g=sim.engine.gravity,len=Math.hypot(g.x,g.y),drops=sim.water.drops;
  if(!len||drops.length<5||!sim.bodies.length)return;
  const gx=g.x/len,gy=g.y/len,s=sim.size*.135;
  const dx=this.dx=s*2.35,dz=this.dz=s*1.65;
  const x0=this.x0=Math.min(0,gy*sim.w)-Math.max(0,gx*sim.h);
  const z0=this.z0=Math.min(0,gx*sim.w)+Math.min(0,gy*sim.h);
  const cols=this.cols=Math.ceil((Math.abs(gy)*sim.w+Math.abs(gx)*sim.h)/dx)+1;
  const rows=this.rows=Math.ceil((Math.abs(gx)*sim.w+Math.abs(gy)*sim.h)/dz)+1;
  const n=cols*rows;
  if(n>this.capacity){
   this.capacity=Math.ceil(n*1.25);
   this.count=new Uint32Array(this.capacity);
   for(const name of ['top','bottom','vx','vy','mass','water'])this[name]=new Float32Array(this.capacity)
  }
  const {count,top,bottom,vx,vy,mass,water}=this;
  count.fill(0,0,n);
  // A single liquid needs no mixing grid, including the usual water pool.
  const only=drops[0].fluid,a=sim.water.store;
  let uniform=true;
  for(let i=1;i<drops.length;i++)if(a.type[drops[i].i]!==a.type[drops[0].i]){uniform=false;break}
  this.uniform=uniform;
  this.ratio=sim.water.density(only);this.fresh=only?0:1;
  for(const p of drops){
   const k=p.i,x=a.x[k],y=a.y[k];
   if(p.absorbed||x<0||y<0||x>sim.w||y>sim.h)continue;
   const u=x*gy-y*gx,v=x*gx+y*gy;
   const i=Math.floor((u-x0)/dx)*rows+Math.floor((v-z0)/dz);
   if(!uniform){
    if(!count[i])mass[i]=water[i]=0;
    mass[i]+=sim.water.density(p.fluid);
    if(!p.fluid)water[i]++
   }
   if(!count[i]++){
    top[i]=bottom[i]=v;vx[i]=a.vx[k];vy[i]=a.vy[k]
   }else{
    top[i]=Math.min(top[i],v);bottom[i]=Math.max(bottom[i],v);
    vx[i]+=a.vx[k];vy[i]+=a.vy[k]
   }
  }
  // A neighbour can hide the surface. Keep projected bounds by column
  // so its underside is not mistaken for the top of the water.
  for(const b of sim.bodies){
   if(b.isSensor||b.pocket)continue;
   let left=Infinity,right=-Infinity,low=Infinity,high=-Infinity;
   for(const p of b.vertices){
    const a=p.x*gy-p.y*gx,c=p.x*gx+p.y*gy;
    left=Math.min(left,a);right=Math.max(right,a);low=Math.min(low,c);high=Math.max(high,c)
   }
   let box=this.records.get(b);
   if(!box)this.records.set(b,box={b});
   box.left=left;box.right=right;box.low=low;box.high=high;
   if(!b.isStatic&&!sim.water.motion.has(b))this.bounds.push(box);
   const from=Math.max(0,Math.ceil((left-x0)/dx-.5));
   const to=Math.min(cols-1,Math.floor((right-x0)/dx-.5));
   for(let i=from;i<=to;i++)(this.cover[i]??=[]).push(box)
  }
  // Flank columns can span a dry pocket left by dissolving material.
  // Require a wetted surface on the last liquid step before supporting
  // a body in an acid bath. Mixed pools also count other liquid contacts.
  const liquid=sim.water;
  const check=liquid.acidFrame>=0&&sim.t-liquid.acidFrame<=1/60+1e-6;
  for(const box of this.bounds){
   if(check&&!liquid.contacts.has(box.b)){
    const film=liquid.exposure.get(box.b);
    if((uniform&&only==='acid')||(film&&sim.t-film.tick<.25))continue
   }
   this.sample(box,gx,gy,len*g.scale,s)
  }
 }
 // Pick a continuous stretch of water beside the body. Ignore isolated
 // spray and pools on other floors of the scene.
 column(col,low,high,s,keel=low){
  if(col<0||col>=this.cols)return;
  const {rows,count,top,bottom,vx,vy,mass,water,dz,z0}=this,base=col*rows;
  const start=Math.max(0,Math.floor((low-z0-2*s)/dz));
  let j=Math.min(rows-1,Math.floor((high-z0+s)/dz));
  while(j>=start){
   if(count[base+j]<2){j--;continue}
   const end=bottom[base+j];
   // Water resting on top of a dry platform does not support it.
   if(end<keel)break;
   let y,total=0,xSpeed=0,ySpeed=0,weight=0,fresh=0;
   while(j>=start&&(count[base+j]>=2||(j>start&&count[base+j]&&count[base+j-1]>=2))){
    const i=base+j--;
    if(!this.uniform){weight+=mass[i];fresh+=water[i]}
    total+=count[i];xSpeed+=vx[i];ySpeed+=vy[i];y=top[i]
   }
   if(total>=5&&y<high+s*.65){
    return {col,y:y-s*.42,density:this.uniform?this.ratio:weight/total,
     fresh:this.uniform?this.fresh:fresh/total,vx:xSpeed/total,vy:ySpeed/total}
   }
  }
 }
 sample({b,left,right,low,high},gx,gy,gravity,s){
  const u=b.position.x*gy-b.position.y*gx,z=b.position.x*gx+b.position.y*gy;
  const l=Math.floor((left-this.x0-.95*s)/this.dx),r=Math.floor((right-this.x0+.95*s)/this.dx);
  // Exact same support predicates as the final bath test. Read the
  // two nearest columns once, before traversing a potentially long raft.
  const nearL=this.column(l,low,high,s,high-s);
  const nearR=this.column(r,low,high,s,high-s);
  const contact=nearL||nearR;
  const flank=(col,sign)=>{
   let first;
   for(let k=0;k<this.cols;k++,col+=sign){
    if(col<0||col>=this.cols)break;
    const here=k?this.column(col,low,high,s,high-s):sign<0?nearL:nearR;
    const blocked=this.cover[col]?.find(box=>box.b!==b&&box.high>low&&box.low<high&&
     (!here||box.low<here.y+s&&box.high>here.y-s*1.6));
    if(blocked){
     if(blocked.b.isStatic)break;
     continue
    }
    if(!here){if(!first&&k===0)continue;break}
    if(!first){first=here;continue}
    const mix=first.y>here.y ? .75 : .25;
    return {col:first.col+(col-first.col)*mix,y:first.y+(here.y-first.y)*mix,
     fresh:first.fresh+(here.fresh-first.fresh)*mix,
     density:first.density+(here.density-first.density)*mix,
     vx:first.vx+(here.vx-first.vx)*mix,vy:first.vy+(here.vy-first.vy)*mix}
   }
   return first
  };

  // Columns through a raft contain two runs: liquid over the top and
  // liquid below the keel. The upper end of the lower run is not the
  // free surface. A layer covering the deck means complete immersion.
  let middle,covered=0,under=0,samples=0;
  const start=Math.max(0,Math.floor((left-this.x0)/this.dx));
  const stop=Math.min(this.cols-1,Math.floor((right-this.x0)/this.dx));
  for(let j=start;j<=stop;j++){
   const center=this.x0+(j+.5)*this.dx;
   if((center<left||center>right)&&start!==stop)continue;
   samples++;
   const above=this.column(j,low-3*s,low,s);
   if(above&&above.y<low-s*.6)covered++;
   // Include several rows below the keel. With just the first row
   // the five-drop spray filter can reject a real pool beneath a raft.
   const inside=this.column(j,low,high+3*s,s,high-s*.55);
   if(inside&&inside.y<=high+s){
    under++;
    if(!middle||inside.y<middle.y)middle=inside
   }
  }
  // A film or even a deep pool ON a deck cannot lift it. Require liquid
  // under the hull, or a connected bath on both sides for a grounded body.
  if(!under&&!contact)return;
  let a=flank(l,-1),c=flank(r,1);
  const bath=contact&&a&&c&&this.column(l-1,low,high,s,high-s)&&this.column(r+1,low,high,s,high-s);
  if(!under&&!bath)return;
  const flooded=covered&&covered*2>=samples&&(under*2>=samples||(bath&&a.y<=low+s&&c.y<=low+s));
  if(!a&&!c){
   a=middle
  }
  a??=c;c??=a;
  const span=(c.col-a.col)*this.dx;
  const slope=span?clamp((c.y-a.y)/span,-.85,.85):0;
  const level=(a.y+c.y)*.5-z+slope*(u-this.x0-(a.col+c.col+1)*this.dx*.5);
  const wet=flooded ? {area:b.area,x:b.position.x,y:b.position.y} : submerged(b,gx,gy,level,slope);
  if(!wet)return;
  // Approximate the displaced mixture using the two wetted flanks.
  const displaced=Math.min(b.area,wet.area)*WATER*((a.density+c.density)*.5);
  const lift=gravity*displaced;
  // Flow drag acts on the centre of mass. Unequal vertical flow on
  // opposite sides also turns a floating plank as a crest passes.
  const coupling=Math.min(1.5,displaced/b.mass);
  const fx=(a.vx+c.vx)*.32-b.velocity.x,fy=(a.vy+c.vy)*.32-b.velocity.y;
  const along=fx*gx+fy*gy;
  const drag=b.mass*coupling/dt2;
  // Limit quadratic resistance during fast entries to keep the explicit
  // force stable even for very light bodies.
  const resistance=Math.min(.33,Math.abs(along)*.64/s);
  const normal=resistance+.004;
  const spin=span?((c.vx-a.vx)*gx+(c.vy-a.vy)*gy)/span:0;
  this.forces.push({b,wet,inWater:a.fresh+c.fresh>=1,liftX:-gx*lift,liftY:-gy*lift,
   x:drag*(fx*.021+gx*along*normal),y:drag*(fy*.021+gy*along*normal),
   torque:Number.isFinite(b.inertia)?b.inertia*coupling*.085*(spin*.9-b.angularVelocity)/dt2:0})
 }
 apply(){
  for(const f of this.forces){
   const b=f.b;
   if(b.isSleeping)Sleeping.set(b,false);
   b.sleepCounter=0;
   Body.applyForce(b,f.wet,{x:f.liftX,y:f.liftY});
   b.force.x+=f.x;b.force.y+=f.y;b.torque+=f.torque
  }
 }
}
if(typeof module!=='undefined')module.exports=Buoyancy;else root.Buoyancy=Buoyancy
})(globalThis,typeof require==='function'?require('./bodies.js'):globalThis.RigidBodies);

