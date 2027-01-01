
'use strict';
// Gameplay material state only. Positions are owned by Physics Granular.
(function(root,Grains){
const {Sleeping}=typeof require==='function'?require('./contacts.js'):root.Contacts;
const nodeContours162=typeof require==='function'?require('./contours.js'):null;
const {Body}=typeof require==='function'?require('./bodies.js'):root.RigidBodies;
const BED_DENSITY=.0016;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(v,hi));

// Read-only packing estimate. A full grain contributes pi*r², even if it
// overlaps its neighbours. Use an equal-area square to share this between
// adjacent cells without visiting neighbours or rasterising circles.
class PackingGrid {
 sample(sand,pitch,left,top,right,bottom,axes){
  const {items,revision}=sand,n=items.length;
  if(right<=left||bottom<=top)return null;
  if(!axes&&sand.idle&&this.version===revision&&this.count===n&&this.pitch===pitch&&
     this.left===left&&this.top===top&&this.right===right&&this.bottom===bottom)return this;
  const w=right-left,h=bottom-top;
  const cols=Math.max(1,Math.round(w/pitch)),rows=Math.max(1,Math.round(h/pitch));
  const dx=w/cols,dy=h/rows,len=cols*rows;
  if(this.cells?.length!==len)this.cells=new Float64Array(len);
  else this.cells.fill(0);
  const {cells}=this;
  let area=0;
  for(let i=0;i<n;i++){
   const p=items[i];
   // Select by centre, so the two sides of a thin wall stay separate.
   const u0=axes?axes.tx*p.x+axes.ty*p.y:p.x;
   const v0=axes?axes.nx*p.x+axes.ny*p.y:p.y;
   if(u0<left||u0>right||v0<top||v0>bottom)continue;
   const x=u0-left,y=v0-top,d=Math.sqrt(Math.PI)*p.r,a=d*d;
   const col=Math.max(0,Math.floor((x-d/2)/dx)),row=Math.max(0,Math.floor((y-d/2)/dy));
   const k=row*cols+col;
   // Cell pitch is several grain diameters. At the outer boundary the
   // entire contribution stays in the measured region.
   const u=col+1<cols?Math.max(0,x+d/2-(col+1)*dx):0;
   const v=row+1<rows?Math.max(0,y+d/2-(row+1)*dy):0;
   cells[k]+=(d-u)*(d-v);
   if(u)cells[k+1]+=u*(d-v);
   if(v)cells[k+cols]+=(d-u)*v;
   if(u&&v)cells[k+cols+1]+=u*v;
   area+=a
  }
  const scale=1/(dx*dy);
  let peak=0,index=-1;
  for(let i=0;i<len;i++){
   const value=cells[i]*=scale;
   if(value>peak){peak=value;index=i}
  }
  this.version=sand.idle?revision:-1;this.count=n;this.pitch=pitch;
  this.left=left;this.top=top;this.right=right;this.bottom=bottom;
  this.dx=dx;this.dy=dy;this.cols=cols;this.rows=rows;
  this.peak=peak;this.index=index;this.mean=area/(w*h);
  return this
 }
}
class SandDensity {
 constructor(){
  this.field=new PackingGrid();this.first=new PackingGrid();this.second=new PackingGrid()
 }
 sample(sand,sim){
  const {w,h,grab}=sim,pitch=sim.size*.5;
  this.field.sample(sand,pitch,0,0,w,h);
  this.peak=this.field.peak;this.face=null;
  // A 10px gap under a bar would look three times less dense in a
  // 30px cell. Supplement the field with strips along its long faces.
  // Only measure the straight, solid part of a beam. Line strokes have
  // rounded caps. The mesh stores contiguous spans in horizontal rows.
  if(grab?.parts.length!==1)return this;
  const {b}=grab.parts[0],m=b.art.mesh;
  if(b.isSensor||!m||m.primitive==='ellipse'||Math.abs(Math.sin(2*b.angle))>1e-5)return this;
  let {left,right,top,bottom}=m;
  if(right-left>=bottom-top){
   for(const row of m.rects){
    left=Math.max(left,row.x);right=Math.min(right,row.x+row.w)
   }
   if(right-left<(m.right-m.left)/2)return this
  }else{
   const span=m.rects.find(row=>row.w===right-left&&row.h>=(bottom-top)/2);
   if(!span)return this;
   top=span.y;bottom=top+span.h
  }
  const scale=b.art.s/sim.shapes.N,c=Math.round(Math.cos(b.angle)),s=Math.round(Math.sin(b.angle));
  const u=((left+right)/2-m.cx)*scale,v=((top+bottom)/2-m.cy)*scale;
  const x=b.position.x+c*u-s*v,y=b.position.y+s*u+c*v;
  const ex=(c?right-left:bottom-top)*scale/2,ey=(c?bottom-top:right-left)*scale/2;
  const l=Math.max(0,x-ex),r=Math.min(w,x+ex),t=Math.max(0,y-ey),d=Math.min(h,y+ey);
  let first,second;
  if(ex>=ey){
   first=this.first.sample(sand,pitch,l,Math.max(0,t-pitch),r,t);
   second=this.second.sample(sand,pitch,l,d,r,Math.min(h,d+pitch))
  }else{
   first=this.first.sample(sand,pitch,Math.max(0,l-pitch),t,l,d);
   second=this.second.sample(sand,pitch,r,t,Math.min(w,r+pitch),d)
  }
  this.face=(first?.peak||0)>(second?.peak||0)?first:second||first;
  if(this.face)this.peak=Math.max(this.peak,this.face.peak);
  return this
 }
}
class SandContact {
 frame(b){
  const o=b.art;
  this.c=Math.cos(b.angle);this.s=Math.sin(b.angle);
  this.hx=o.s*o.width/2;this.hy=o.s*o.height/2;
  this.round=o.kind==='bomb'?Math.min(this.hx,this.hy):
   Math.min(this.hy*.9,o.s*(o.kind==='brick'||o.kind==='glass'?.09:.196));
  this.base=o.kind==='bomb'?this.round*.89:this.round
 }
 resolve(sim,b,p,r,i){
  const {c,s,hx,hy,round}=this;
  const dx=p.x-b.position.x,dy=p.y-b.position.y;
  const u=c*dx+s*dy,v=c*dy-s*dx,target=this.base+r;
  let nx,ny,d;
  if(b.art.mesh){
   const stats=sim.profile?.sand;
   if(stats)stats.probes++;
   const hit=sim.shapes.probe(b,u,v,r,true,this.result??={});
   if(!hit)return false;
   nx=hit.nx;ny=hit.ny;d=target-hit.depth
  }else{
   if(sim.profile?.sand)sim.profile.sand.probes++;
   nx=u-clamp(u,round-hx,hx-round);ny=v-clamp(v,round-hy,hy-round);
   if(nx*nx+ny*ny>target*target*1.0000001)return false;
   d=Math.hypot(nx,ny);
   if(d>=target)return false;
   if(d>0){nx/=d;ny/=d}
   else if(hx-Math.abs(u)<hy-Math.abs(v)){nx=u<0?-1:1;d=round-hx+Math.abs(u)}
   else{ny=v<0?-1:1;d=round-hy+Math.abs(v)}
  }
  p.x+=(c*nx-s*ny)*(target-d);
  p.y+=(s*nx+c*ny)*(target-d);
  if(b.art.mesh&&(p.x<r||p.y<r||p.x>sim.w-r||p.y>sim.h-r))sim.barriers?.edge(sim,b,p,r);
  return true
 }
}

class PBDSand extends Grains {
 // Created only when requested. Consumers keeping history must copy scalars.
 measureDensity(sim){
  if(!this.density)this.density=new SandDensity();
  return this.density.sample(this,sim)
 }

 constructor(){
  super();this.moist=new Set();this.front=[];this.stamp=0;this.changes=[];this.fullPaint=true;
  this.revision=0;this.bedDensity=BED_DENSITY;
  this.sleepers=new Set();this.contact=new SandContact();
  this.mixed=this.wet=this.cooling=false;this.nextWick=0
 }
 mark(p){
  const a=p.physical;
  if(this.fullPaint||!a||a.stamp===this.stamp)return;
  a.stamp=this.stamp;this.changes.push(p)
 }
 invalidate(){this.fullPaint=true;this.stamp++;this.changes.length=0}
 painted(){this.stamp++;this.fullPaint=false;this.changes.length=0}
 clear(){
  this.moist.clear();this.front.length=0;this.invalidate();
  super.clear();this.sleepers.clear();this.revision++;this.nextWick=0;
  this.mixed=this.wet=this.cooling=false;this.chain=null
 }
 restState(){return null}
 restoreRest(){}
 setMoisture(p,value,t,refresh=true){
  if(p.kind!=='sand')return;
  const w=clamp(value,0,1),old=p.moisture||0;
  if(refresh&&w>old)p.wetUntil=t+120;
  if(!w)p.wetUntil=0;
  if(!w)p.seated=0;
  else if(!old&&p.rest)p.seated=10;
  p.moisture=w;
  p.loadFactor=w?1+.24*w:0;
  p.bond=Math.min(1,8*w)*Math.min(1,(1-w)*2.5);
  p.wetTime=t;
  if(w)this.moist.add(p);else this.moist.delete(p);
  const wake=((old>0)!==(w>0))||Math.abs(old-w)>.05||Math.floor(old*4)!==Math.floor(w*4);
  if(p.physical)p.physical.port.grains.material(p,wake);
  if(w)this.wet=true;
  if((old>0)!==(w>0)||Math.floor(old*12)!==Math.floor(w*12)){
   this.revision++;this.mark(p);
   // Only the affected bed can lose strength or acquire a new load.
   if(!w||Math.abs(old-w)>.05||Math.floor(old*4)!==Math.floor(w*4))p.rest=false
  }
 }
 put(sim,kind,x,y,vx=0,vy=0,moisture=0){
  if(kind==='sand2')kind='sand';
  const p=super.put(sim,kind,x,y,vx,vy);
  if(kind!=='sand'){
   this.mixed=true;
   p.loadFactor=kind==='ash'?.26:kind==='snow'?.44:.76
  }else if(moisture)this.setMoisture(p,moisture,sim.t);
  return p
 }
 restoreMaterials(sim){
  this.invalidate();this.moist.clear();
  this.wet=this.mixed=this.cooling=false;this.nextWick=sim.t+.25;
  for(const p of this.items){
   if(p.kind==='sand2')p.kind='sand';
   if(p.kind!=='sand')this.mixed=true;
   if(p.kind==='sand'&&p.wetUntil>sim.t)this.setMoisture(p,p.moisture??1,p.wetTime??sim.t,false);
   if(p.heat)this.cooling=true
  }
 }
 // Copy only the wet frontier. Newly reached grains enter the next
 // transport tick; each unordered wet pair exchanges water exactly once.
 wick(sim){
  const t=sim.t,front=this.front;
  this.nextWick=t+.25;front.length=0;
  const port=sim.p2.grains,e=sim.p2.world.sand;
  for(const p of this.moist){
   const time=p.wetUntil-p.wetTime;
   const w=time>0?p.moisture*Math.max(0,p.wetUntil-t)/time:0;
   this.setMoisture(p,w<.001?0:w,t,false);
   if(p.moisture&&p.physical){p.physical.wick=t;front.push(p)}
  }
  this.wet=!!this.moist.size;
  if(!front.length||!e)return;
  const q=e.q,margin=sim.size*.14*.055,z=port.port.scale;
  const visit=this.wickQuery??={test(_,i){
   const p=this.p,b=this.list[i-1];
   if(!b||b.kind!=='sand'||b===p||b.physical.wick===this.t&&b.physical.order<p.physical.order)return;
   const diff=p.moisture-(b.moisture||0);
   if(Math.abs(diff)<.025)return;
   const x=p.x-b.x,y=p.y-b.y;
   if(x*x+y*y>(p.r+b.r+this.margin)**2)return;
   const from=diff>0?p:b,to=diff>0?b:p,flow=Math.abs(diff)*.085;
   to.wetUntil=Math.max(to.wetUntil,from.wetUntil);
   this.system.setMoisture(from,from.moisture-flow,this.t,false);
   this.system.setMoisture(to,(to.moisture||0)+flow,this.t,false)
  }};
  visit.list=port.objects;visit.t=t;visit.system=this;visit.margin=margin;
  for(const p of front){
   const x=p.x*z,y=p.y*z,r=(p.r+margin)*z;
   q.l[0]=x-r;q.h[0]=x+r;q.t[0]=y-r;q.d[0]=y+r;
   visit.p=p;e.grid.query(0,q,visit)
  }
  visit.p=null;front.length=0
 }
 // No moisture, reaction or magnet scan for ordinary dry sand.
 environment(sim){
  this.transform=false;
  const {items}=this,{t,water,size:s,bodies}=sim;
  if(!items.length){this.mixed=this.wet=this.cooling=false;return}
  if(this.wet&&t>=this.nextWick)this.wick(sim);
  const drops=water.drops;
  if(!this.mixed&&!drops.length&&!this.cooling&&!sim.particles.length&&
     !bodies.some(b=>b.label==='iron'&&b.art.heat>.75))return;
  const magnets=this.magnets??=[],irons=this.hotIron??=[];
  for(const b of bodies){
   if(this.mixed&&b.art.active!==false&&b.art.targets?.has('powder'))magnets.push(b);
   if(b.label==='iron'&&b.art.heat>.75)irons.push(b)
  }
  let collect;
  let flameRadius;
  function heat(p,dx,dy,d2){if(d2<(flameRadius+p.r)**2)p.hot=true}
  for(const f of sim.particles)if(f.type==='flame'||f.lastHeat===t){
   collect??=this.neighbourhood(sim,this.env162??={});
   flameRadius=f.r;collect(f.x,f.y,flameRadius+s*.06,heat)
  }
  let spent=false,absorbed=false,changed=false;
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(const d of drops)if(!d.fluid||d.fluid==='acid'){
   left=Math.min(left,d.x);right=Math.max(right,d.x);top=Math.min(top,d.y);bottom=Math.max(bottom,d.y)
  }
  // Pure sand only needs environmental work near actual liquid. Retain
  // insertion order because two neighbouring grains can share one drop.
  let affected=items;
  const port=sim.p2,index=port.world.sand,margin=s*.2;
  if(!this.mixed&&!this.cooling&&!collect&&!irons.length&&index&&
     port.grains.list===items&&items.length===port.grains.objects.length){
   if(left>right)return;
   if((right-left+margin*2)*(bottom-top+margin*2)<sim.w*sim.h*.25){
    const scan=this.liquidQuery??={out:[],test(_,i){this.out.push(this.objects[i-1])}};
    const q=index.q,m=port.scale;
    q.l[0]=(left-margin)*m;q.h[0]=(right+margin)*m;
    q.t[0]=(top-margin)*m;q.d[0]=(bottom+margin)*m;
    scan.objects=port.grains.objects;scan.out.length=0;
    index.grid.query(0,q,scan);
    affected=scan.out;
    affected.sort((a,b)=>a.physical.order-b.physical.order)
   }
  }
  let grain;
  const touch=d=>{
   const p=grain,dx=p.x-d.x,dy=p.y-d.y,d2=dx*dx+dy*dy;
   if(d.fluid==='acid'){
    if(d2<(p.r+s*.08)**2&&p.etchedAt!==t){
     p.dose=t-p.etchedAt<.12?p.dose+1:1;p.etchedAt=t;
     water.spend(d,p.kind,t);if(d.absorbed)absorbed=true;
     if(p.dose>=(p.kind==='ash'?6:p.kind==='sand'?22:12)){
      p.spent=spent=true;water.stain(sim,d,p.kind,p.shade)
     }
     return true
    }
   }else if(!d.fluid&&d2<(s*.068+p.r)**2){
    if(p.kind==='sand'){
     const capacity=1-(p.moisture||0),available=d.remaining??1;
     const take=Math.min(capacity,available);
     if(take>0){
      this.setMoisture(p,(p.moisture||0)+take,t);
      d.remaining=available-take;
      if(d.remaining<1e-6)d.absorbed=absorbed=true
     }
     if(!d.absorbed&&d2>1e-6){
      const dist=Math.sqrt(d2),nx=dx/dist,ny=dy/dist;
      const push=Math.max(0,(d.vx-p.vx)*nx+(d.vy-p.vy)*ny);
      d.vx-=nx*push;d.vy-=ny*push;
      const adjust=Math.min(s*.035,p.r+s*.068-dist);
      d.x=clamp(d.x-nx*adjust,0,sim.w);d.y=clamp(d.y-ny*adjust,0,sim.h)
     }
    }else if(p.kind==='powder'){
     p.wetUntil=t+3;p.fuse=Infinity;p.houston=false;this.mark(p);changed=true
    }
   }
  };
  this.cooling=this.mixed=false;
  for(const p of affected){
   if(p.spent){spent=true;continue}
   if(p.kind!=='sand')this.mixed=true;
   if(p.kind==='powder')for(const m of magnets){
    const x=m.position.x-p.x,y=m.position.y-p.y,d=Math.hypot(x,y);
    if(d>s*.5&&d<s*m.art.radius){
     const pull=s*.022*(1-d/(s*m.art.radius))/d;
     p.vx+=x*pull;p.vy+=y*pull
    }
   }
   const r=p.r+s*.08;
   if(p.x>=left-r&&p.x<=right+r&&p.y>=top-r&&p.y<=bottom+r){
    grain=p;water.nearby(p.x,p.y,r,touch)
   }
   if(p.spent)continue;
   for(const b of irons){
    if(p.x<b.bounds.min.x-r||p.x>b.bounds.max.x+r||p.y<b.bounds.min.y-r||p.y>b.bounds.max.y+r)continue;
    const probe=this.heatPoint162??={};probe.x=p.x;probe.y=p.y;
    this.contact.frame(b);
    if(this.contact.resolve(sim,b,probe,p.r+s*.01))p.hot=true
   }
   if(p.hot||p.heat){
    this.mark(p);
    if(p.hot&&p.moisture)this.setMoisture(p,Math.max(0,p.moisture-.035),t,false);
    const wet=p.wetUntil>t;
    p.heat=clamp(p.heat+(p.hot ? (wet ? .008 : .016) : wet ? -.012 : -.0035),0,1);
    p.hot=false;changed=true;
    if(p.heat)this.cooling=true;
    if(p.kind==='sand'&&p.heat>=1)this.transform=true
   }
   if(p.kind==='snow')this.transform=true;
   if(p.kind!=='powder')continue;
   if(p.heat>=.10&&p.wetUntil<=t)p.fuse=Math.min(p.fuse,.115);
   if((p.fuse-=1/60)>0)continue;
   spent=true;
   let fromBomb=false;
   this.chain??=collect??this.neighbourhood(sim);
   this.chain(p.x,p.y,s*.74,q=>{
    if(q.kind!=='powder'||q.wetUntil>t)return;
    q.spent=true;fromBomb=fromBomb||q.houston
   });
   if(fromBomb)sim.awardHouston();
   sim.blast(p.x,p.y,true,false)
  }
  if(affected!==items)affected.length=0;
  magnets.length=irons.length=0;this.chain=null;
  if(changed||spent)this.revision++;
  if(spent)this.items=items.filter(p=>!p.spent);
  if(absorbed){water.drops=drops.filter(d=>!d.absorbed);water.revision++}
 }
 pour(sim,x,y,n=15,kind='sand',moisture=0){
  const start=this.items.length,first=super.pour(sim,x,y,n,kind);
  if(kind!=='sand'&&kind!=='sand2')return first;
  const g=sim.engine.gravity,k=sim.size*(n>=10?.108:.038)/Math.max(1,Math.hypot(g.x,g.y));
  for(let i=start;i<this.items.length;i++){
   const p=this.items[i];
   if(moisture){
    this.setMoisture(p,moisture===true?.5:moisture,sim.t);
    p.vx*=1-.96*p.bond
   }
   const speed=p.moisture?k*(1-.9*p.bond-.07*p.moisture):k;
   p.vx+=g.x*speed;p.vy+=g.y*speed
  }
  return first
 }
 blast(sim,x,y,reach,airborne){
  this.overload=true;
  let ignited=false;
  for(const p of this.items){
   const dx=p.x-x,dy=p.y-y,d2=dx*dx+dy*dy;
   if(d2>=reach*reach)continue;
   const d=Math.sqrt(d2);
   if(p.kind==='powder'&&p.wetUntil<=sim.t){
    const delay=.044+.049*d/sim.size;
    if(p.fuse>delay){p.fuse=delay;p.houston=airborne;ignited=true}
    continue
   }
   const kick=sim.size*.21*(1-d/reach)/(d||1)/(p.loadFactor||1);
   p.vx+=dx*kick;p.vy+=dy*kick;p.rest=false;this.idle=false;
   this.burst=this.batchImpulses&&this.items.length>=256
  }
  // Refresh glowing powder even when all other grains remain asleep.
  if(ignited){this.revision++;this.invalidate()}
 }
 // Sweeps move the centre outside the tool before prediction. Transfer
 // the missing take-off velocity along an upward stroke, without adding
 // the same kick repeatedly or turning positional pressure into speed.
 launch(sim,p,dx,dy){
  const g=sim.engine.gravity,s=sim.size;
  const up=-(dx*g.x+dy*g.y);
  if(up<=0)return;
  const len=Math.hypot(dx,dy),lift=up/Math.hypot(g.x,g.y);
  if(lift<s*.045||lift<len*.32)return;
  // The maximum matches the integrator's travel limit.
  const target=Math.min(len*.96,s*.13+len*.15,s*.18);
  const gain=(target-(p.vx*dx+p.vy*dy)/len)/len;
  if(gain>0){
   p.vx+=dx*gain;p.vy+=dy*gain;p.launched=true;
   this.burst=this.batchImpulses&&this.items.length>=256
  }
 }
}
root.PBDSand=PBDSand;
})(globalThis,globalThis.Grains);
