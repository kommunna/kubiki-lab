'use strict';
// Dry sand experiment. Shares emission, swept solid geometry and load
// transfer with Grains, but grain motion never uses the column pile solver.
(function(root,Grains){
const {Body,Sleeping}=typeof require==='function'?require('./vendor/matter.min.js'):root.Matter;
// The two downhill sides are relative to the current gravity vector.
const LEFT=1,RIGHT=2,BASE=4,PASSES=4;
// Inactive tiles carry no work. The border supplies fixed contacts to
// active tiles but must never lose support at the edge of the work set.
const BORDER=1,ACTIVE=2,SOURCE=3;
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

// Sample in the frame of the pressing face. The long edge also identifies
// a straight line drawn on a slight slope, where the mask has stair steps.
class SandPress extends PackingGrid {
 // A pinned plate spanning the stroke is also a floor. Ignore the sand
 // on its far side. Do not treat the bounding box of a tilted wall as
 // a floor or bridge the opening in a compound body.
 floor(sim,g,left,right,front){
  const {tx,ty,nx,ny}=this;
  let edge=Math.max(0,nx*sim.w)+Math.max(0,ny*sim.h);
  if(nx&&ny)return edge;
  const axis=nx?'x':'y',side=nx?'y':'x',dir=nx||ny,across=tx||ty;
  for(const body of sim.bodies){
   if(g.members.has(body)||body.isSensor||body.pocket||!(body.isStatic||sim.lab.nails(body).length))continue;
   if(Math.abs(Math.sin(2*body.angle))>.0001)continue;
   for(let i=body.parts.length===1?0:1;i<body.parts.length;i++){
    const {min,max}=body.parts[i].bounds;
    if((across>0?min:max)[side]*across>left+.01||(across>0?max:min)[side]*across<right-.01)continue;
    const wall=(dir>0?min:max)[axis]*dir;
    if(wall>front&&wall<edge)edge=wall
   }
  }
  return edge
 }
 stroke(sand,sim,g,part){
  const {b}=part;
  const vertices=b.vertices;
  let length=0,tx=0,ty=0;
  let prev=vertices[vertices.length-1];
  for(const p of vertices){
   const x=p.x-prev.x,y=p.y-prev.y,d=x*x+y*y;
   if(d>length){length=d;tx=x;ty=y}
   prev=p
  }
  if(!length)return;
  length=Math.sqrt(length);tx/=length;ty/=length;
  if(Math.abs(tx)<1e-8)tx=0;
  if(Math.abs(ty)<1e-8)ty=0;
  const dx=g.x-g.fromX,dy=g.y-g.fromY,normal=ty*dx-tx*dy;
  if(Math.abs(normal)<1e-6)return;
  const sign=Math.sign(normal),nx=ty*sign,ny=-tx*sign;
  let left=Infinity,right=-Infinity,back=Infinity,front=-Infinity;
  for(const p of vertices){
   const x=p.x-b.position.x,y=p.y-b.position.y;
   const u=tx*x+ty*y,v=nx*x+ny*y;
   left=Math.min(left,u);right=Math.max(right,u);
   back=Math.min(back,v);front=Math.max(front,v)
  }
  // Leave the ordinary plow alone for tools under two cubes wide.
  // Reject mostly hollow shapes, but allow stair steps on thin strokes.
  const width=right-left,pitch=sim.size*.5;
  if(width<4*pitch||b.area<.62*width*(front-back))return;
  const travel=Math.abs(normal),lo=left,hi=right,face=front;
  // Measure from the last simulated pose, even for multiple pointer
  // events between ticks. Use the requested offset along the tangent.
  front+=(g.fromX+part.dx)*nx+(g.fromY+part.dy)*ny;
  const tangent=(g.x+part.dx)*tx+(g.y+part.dy)*ty;
  left+=tangent;right+=tangent;
  this.tx=tx;this.ty=ty;this.nx=nx;this.ny=ny;
  const edge=this.floor(sim,g,left,right,front);
  if(!this.sample(sand,pitch,left,front,right,edge,this)||!this.peak)return;
  // Sum equivalent solid depths across overlapping strips. Three cells
  // smooth out isolated grains without averaging over the entire blade.
  let allowed=travel;
  const span=3,layerCapacity=.93*pitch;
  for(let i=0;i<=this.cols-span;i++){
   let filled=0,near=Infinity;
   for(let j=0;j<this.rows;j++){
    const k=j*this.cols+i;
    const packing=(this.cells[k]+this.cells[k+1]+this.cells[k+2])/span;
    if(filled<layerCapacity&&filled+packing*this.dy>=layerCapacity){
     near=j*this.dy+(layerCapacity-filled)/packing
    }
    filled+=packing*this.dy
   }
   if(filled<sim.size*.1)continue; // Less than one layer can roll away.
   const u=left+(i+span/2)*this.dx;
   let stop=edge;
   if(nx&&ny){
    stop=Math.min(((nx>0?sim.w:0)-u*tx)/nx,((ny>0?sim.h:0)-u*ty)/ny)
   }
   // Reserve 10% void space in the column. In deep sand, keep the first
   // cell below 93% on average to leave room for local variation. These
   // are projection targets, not clamps on the readings or particle count.
   allowed=Math.min(allowed,stop-front-filled/.90);
   if(filled>2*pitch)allowed=Math.min(allowed,near-pitch)
  }
  if(allowed>=travel)return;
  const blocked=travel-Math.max(0,allowed);
  part.sandLoad={tx,ty,nx,ny,lo,hi,face,blocked};
  // Only shorten pointer components pushing into the pile. Never add
  // sideways motion or store the rejected distance as a throw impulse.
  const fraction=1-blocked/(Math.max(0,nx*dx)+Math.max(0,ny*dy));
  if(nx*dx>0){g.x=g.fromX+dx*fraction;if(nx*g.vx>0)g.vx=0}
  if(ny*dy>0){g.y=g.fromY+dy*fraction;if(ny*g.vy>0)g.vy=0}
 }
}

// Local pressure projection, only while a broad held face is blocked.
// Tangent and normal coordinates put the pressing edge on a row boundary.
// The patch has a closed rim: only reachable loose cells can accept sand.
class PressFlow {
 prepare(count){
  if(this.p?.length>=count)return;
  const n=count*2;
  this.p=new Float32Array(n);this.fill=new Float32Array(n);
  this.right=new Float32Array(n);this.down=new Float32Array(n);
  this.open=new Uint8Array(n);this.queue=new Int32Array(n)
 }
 move(sand,sim,part,solids){
  const {tx,ty,nx,ny,lo,hi,face,blocked}=part.sandLoad;
  part.sandLoad=null;
  const {w,h,size}=sim,tool=part.b;
  const across=Math.max(4,Math.min(56,Math.round((hi-lo)/(.5*size))));
  // Shear a shallow layer below the blade, but follow tall banks on
  // either side far enough to find a free surface during a long push.
  const pitch=(hi-lo)/across,margin=6,rise=10,depth=3;
  const W=2+across+2*margin,H=2+rise+depth,n=W*H;
  this.prepare(n);
  const {p,fill,right,down,open,queue}=this;
  p.fill(0,0,n);fill.fill(0,0,n);right.fill(0,0,n);down.fill(0,0,n);open.fill(0,0,n);
  const x=tool.position.x,y=tool.position.y;
  const left=tx*x+ty*y+lo-margin*pitch,top=nx*x+ny*y+face-rise*pitch;
  const begin=1+margin,end=begin+across,base=(1+rise)*W;
  const loose=.38,packed=.61,unit=Math.PI/(pitch*pitch);
  const items=sand.items;
  for(let i=0;i<items.length;i++){
   const q=items[i],u=(tx*q.x+ty*q.y-left)/pitch,v=(nx*q.x+ny*q.y-top)/pitch;
   if(u<0||u>=W-2||v<0||v>=H-2)continue;
   fill[1+Math.floor(u)+(1+Math.floor(v))*W]+=unit*q.r*q.r
  }
  // Cull distant bodies once, before testing cell links and grain paths.
  const halfU=(W-2)*pitch*.5,halfV=(H-2)*pitch*.5;
  const cx=tx*(left+halfU)+nx*(top+halfV),cy=ty*(left+halfU)+ny*(top+halfV);
  const rx=Math.abs(tx)*halfU+Math.abs(nx)*halfV+size*.2;
  const ry=Math.abs(ty)*halfU+Math.abs(ny)*halfV+size*.2;
  const nearby=solids.filter(({bounds:{min,max}})=>max.x>=cx-rx&&min.x<=cx+rx&&max.y>=cy-ry&&min.y<=cy+ry);
  const walls=nearby.filter(o=>o!==tool),probe={x:0,y:0,r:size*.04};
  // Check both ways: a sweep starting inside a solid can move out of it.
  function clear(x,y,dx,dy){
   if(!walls.length)return true;
   probe.x=x;probe.y=y;
   if(Grains.clearance(probe,dx,dy,walls)<1)return false;
   probe.x+=dx;probe.y+=dy;
   return Grains.clearance(probe,-dx,-dy,walls)===1
  }
  let tail=0;
  // 0 = solid, 1 = occupied, 2 = reachable from an outlet.
  for(let j=1;j<H-1;j++)for(let i=1;i<W-1;i++){
   if(j<=rise&&i>=begin&&i<end)continue;
   const u=left+(i-.5)*pitch,v=top+(j-.5)*pitch;
   const px=tx*u+nx*v,py=ty*u+ny*v,k=j*W+i;
   if(px<0||px>w||py<0||py>h)continue;
   if(open[k-1]&&clear(px,py,-pitch*tx,-pitch*ty))right[k-1]=1;
   if(open[k-W]&&clear(px,py,-pitch*nx,-pitch*ny))down[k-W]=1;
   if(fill[k]<loose){open[k]=2;queue[tail++]=k}
   else open[k]=1
  }
  for(let head=0;head<tail;head++){
   const k=queue[head];
   if(right[k-1]&&open[k-1]===1){open[k-1]=2;queue[tail++]=k-1}
   if(right[k]&&open[k+1]===1){open[k+1]=2;queue[tail++]=k+1}
   if(down[k-W]&&open[k-W]===1){open[k-W]=2;queue[tail++]=k-W}
   if(down[k]&&open[k+W]===1){open[k+W]=2;queue[tail++]=k+W}
  }
  // Apply a bounded inward flux to contacted cells. Solve pressure only
  // in sand connected to free space, never in a sealed pocket.
  const source=Math.min(blocked,size*.034),backPressure=.006;
  let live=false;
  for(let i=begin;i<end;i++)if(open[base+i]===2&&fill[base+i]>packed){live=true;break}
  if(!live)return;
  // Every shared face has one conductance for both adjacent cells.
  // Dense neighbours resist transfer. Under the blade it is easier
  // to shear sideways than to push into another layer of the bed.
  const resistance=(a,b)=>1+1.5*Math.max(0,(a+b)*.5-.72);
  let count=0;
  for(let k=W+1;k<n-W-1;k++){
   if(open[k]!==2)continue;
   if(fill[k]>=loose)queue[count++]=k;
   if(right[k]){
    const alongBlade=k>=base&&k%W>=begin-1&&k%W<end;
    right[k]=(alongBlade?1.75:1)/resistance(fill[k],fill[k+1])
   }
   if(down[k])down[k]=1/resistance(fill[k],fill[k+W])
  }
  // Relax only the occupied cells reachable from a free edge.
  // At the tool, input = source - backPressure * pressure. Include the
  // same term in the solve so a narrow outlet throttles its own input.
  for(let pass=0;pass<64;pass++){
   for(let a=0;a<count;a++){
    const k=queue[a],L=right[k-1],R=right[k],T=down[k-W],B=down[k];
    const flux=k>=base+begin&&k<base+end&&fill[k]>packed?source:0;
    const avg=(flux+L*p[k-1]+R*p[k+1]+T*p[k-W]+B*p[k+W])/(L+R+T+B+(flux?backPressure:0));
    p[k]=Math.max(0,p[k]+1.79*(avg-p[k]))
   }
  }
  const limit=size*.13;
  // Move grain centres, not velocities. The ordinary contact passes
  // resolve small residuals without storing compression as bounce.
  for(let i=0;i<items.length;i++){
   const q=items[i],u=(tx*q.x+ty*q.y-left)/pitch,v=(nx*q.x+ny*q.y-top)/pitch;
   if(u<0||u>=W-2||v<0||v>=H-2)continue;
   const l=Math.floor(u),j=Math.floor(v),k=1+l+(1+j)*W;
   if(open[k]!==2)continue;
   const fx=u-l,fy=v-j;
   const du=(1-fx)*right[k-1]*(p[k-1]-p[k])+fx*right[k]*(p[k]-p[k+1]);
   const input=k>=base+begin&&k<base+end&&fill[k]>packed
    ? Math.max(0,source-p[k]*backPressure) : down[k-W]*(p[k-W]-p[k]);
   const dv=(1-fy)*input+fy*down[k]*(p[k]-p[k+W]);
   const speed2=du*du+dv*dv;
   if(speed2<(size*.001)**2)continue;
   const m=Math.min(1,limit/Math.sqrt(speed2));
   const dx=(tx*du+nx*dv)*m,dy=(ty*du+ny*dv)*m;
   const safe=Grains.clearance(q,dx,dy,nearby);
   if(!safe)continue;
   q.x=clamp(q.x+dx*safe,q.r,w-q.r);q.y=clamp(q.y+dy*safe,q.r,h-q.r);
   q.rest=false;q.support=0
  }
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

// Cache support flags and contact counts only in regions of resting sand.
// The grid itself is rebuilt: body collision queries still need every
// grain, and no dynamic constraint is ever reused between predictions.
class SupportCache {
 constructor(capacity,cells){
  this.length=0;
  this.ids=new Uint32Array(capacity);
  this.cell=new Int32Array(capacity);
  this.x=new Float64Array(capacity);
  this.y=new Float64Array(capacity);
  this.contacts=new Uint32Array(capacity);
  this.dirty=new Uint8Array(cells)
 }
 mark(cell,cols){
  const flags=this.dirty;
  if(flags[cell]===SOURCE)return;
  // Changes affect the 3x3 neighbourhood. Include the next ring for
  // pairs where the later endpoint supplies an earlier grain's support.
  for(let dy=-2;dy<=2;dy++){
   const k=cell+dy*cols;
   for(let dx=-2;dx<=2;dx++){
    const level=Math.abs(dx)===2||Math.abs(dy)===2?BORDER:ACTIVE;
    if(flags[k+dx]<level)flags[k+dx]=level
   }
  }
  flags[cell]=SOURCE
 }
 begin(sand,n,pitch,full){
  const {work,cols,rows,locked,x,y,seat,degree}=sand;
  const {ids,cell,dirty,contacts}=this;
  const cold=!this.length;
  if(cold)cell.fill(0);
  else dirty.fill(0,0,cols*rows);
  for(let a=0;a<n;a++){
   const i=full?a:work[a],k=2+Math.floor(x[i]/pitch)+cols*(2+Math.floor(y[i]/pitch));
   const old=cell[i];
   if(cold)dirty[k]=SOURCE;
   else if(!old||!locked[i]||x[i]!==this.x[i]||y[i]!==this.y[i]){
    if(old&&old!==k)this.mark(old,cols);
    this.mark(k,cols)
   }
   // Negative entries belong to this scan. Positive ones left over
   // from the last scan are departures (including a shrinking work set).
   cell[i]=-k;
   // NaN forces a recheck on the transition from moving to locked.
   this.x[i]=locked[i]?x[i]:NaN;
   this.y[i]=y[i];
   contacts[i]=(degree[i]<<3)|seat[i]
  }
  for(let a=0;a<this.length;a++){
   const i=ids[a];
   if(cell[i]>0){this.mark(cell[i],cols);cell[i]=0}
  }
  this.length=n
 }
 finish(sand,n,full){
  const {seat,degree,work}=sand;
  const {ids,cell,dirty,contacts}=this;
  for(let a=0;a<n;a++){
   const i=full?a:work[a],k=-cell[i];
   ids[a]=i;cell[i]=k;
   // Border contributions are partial. Keep the last complete result.
   if(dirty[k]<ACTIVE){degree[i]=contacts[i]>>3;seat[i]=contacts[i]&7}
  }
 }
}
class PBDSand extends Grains {
 limitCompression(sim,g){
  for(const part of g.parts)part.sandLoad=null;
  if(g.x===g.fromX&&g.y===g.fromY)return;
  for(const part of g.parts){
   const {b,ex,ey}=part;
   const mesh=b.art.mesh;
   if(b.isSensor||!mesh||mesh.primitive==='ellipse'||mesh.primitive==='ring'||Math.hypot(ex,ey)<sim.size)continue;
   if(!this.pressGrid)this.pressGrid=new SandPress();
   this.pressGrid.stroke(this,sim,g,part)
  }
 }
 // Created only when requested. Consumers keeping history must copy scalars.
 measureDensity(sim){
  if(!this.density)this.density=new SandDensity();
  return this.density.sample(this,sim)
 }
 constructor(){
  super();
  this.revision=0;
  this.poses=new Map();
  this.sleepers=new Set();
  this.changedSupports=new Set();
  this.previous=[];
  this.workCount=0;
  this.cache=null;this.cacheSupports=false;
  this.pairs=new Uint32Array(0)
 }
 clear(){
  this.wakeAll();
  super.clear();this.poses.clear();this.cache=null;this.previous.length=this.workCount=0;this.revision++
 }
 // Capture the load tracks in the same graph as the bodies. A bed at
 // rest needs no per-grain snapshot beyond the positions already saved.
 restState(){
  if(!this.sleepers.size)return null;
  const loads=Array.from(this.sleepers,b=>[b,this.tracks.get(b)]);
  const stable=this.idle&&this.count===this.items.length&&this.list===this.items;
  return {loads,poses:stable?this.poses:null}
 }
 restoreRest(sim,state){
  if(!state)return;
  for(const [b,track] of state.loads){
   this.tracks.set(b,track);
   if(state.poses&&b.isSleeping)this.sleepers.add(b);
   else Sleeping.set(b,false)
  }
  if(!state.poses||!this.sleepers.size)return;
  const n=this.items.length;
  this.ensureCapacity(n,true);
  this.syncItems(true);
  for(let i=0;i<n;i++){
   const p=this.items[i];
   this.x[i]=p.x;this.y[i]=p.y;this.locked[i]=1
  }
  this.poses=state.poses;this.list=this.items;this.count=n;
  this.w=sim.w;this.h=sim.h;this.scale=sim.size;
  this.gx=sim.engine.gravity.x;this.gy=sim.engine.gravity.y;
  this.idle=true;this.sleepBounds=null;this.fast=this.calm=0
 }
 wakeAll(){
  for(const b of this.sleepers)Sleeping.set(b,false);
  this.sleepers.clear()
 }
 // Matter can discard an explicit velocity on a sleeping body before
 // integration. Respect external impulses, even on the first frame back.
 beforeStep(){
  for(const b of this.sleepers){
   if(b.isSleeping&&(b.velocity.x||b.velocity.y||b.angularVelocity||b.torque))Sleeping.set(b,false)
  }
 }
 activeUnder(b){
  const {tiles,stride,tileSize,wide,high}=this;
  const left=Math.max(0,Math.floor(b.bounds.min.x/tileSize));
  const right=Math.min(wide-1,Math.floor(b.bounds.max.x/tileSize));
  const top=Math.max(0,Math.floor(b.bounds.min.y/tileSize));
  const bottom=Math.min(high-1,Math.floor(b.bounds.max.y/tileSize));
  for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
   if(tiles[(y+1)*stride+x+1]===ACTIVE)return true
  }
  return false
 }
 // Use the same footprint and active tiles as the grains. A distant
 // stream should neither wake a resting load nor keep it from sleeping.
 syncRest(sim,solids){
  for(const b of solids){
   const track=this.tracks.get(b);
   if(!track)continue;
   if(track.time!==sim.t){track.quiet=0;continue}
   const active=this.changedSupports.has(b.id+1)||
    (!this.idle&&(this.workCount===this.items.length||this.activeUnder(b)));
   if(active||!track.balanced){
    track.quiet=0;
    if(this.sleepers.delete(b))Sleeping.set(b,false);
    continue
   }
   if(this.sleepers.has(b))continue;
   track.quiet=(track.quiet||0)+1;
   if(track.quiet<4)continue;
   Body.setVelocity(b,{x:0,y:0});Body.setAngularVelocity(b,0);
   Sleeping.set(b,true);this.sleepers.add(b)
  }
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
 // Tile width follows the grain diameter. Two pitches cover travel during
 // a tick plus the contact radius. One extra tile supplies the fixed rim.
 wakeBox(left,top,right=left,bottom=top){
  const {tiles,stride,tileSize,wide,high,pitch}=this,pad=2*pitch;
  const x0=Math.max(0,Math.floor((left-pad)/tileSize));
  const x1=Math.min(wide-1,Math.floor((right+pad)/tileSize));
  const y0=Math.max(0,Math.floor((top-pad)/tileSize));
  const y1=Math.min(high-1,Math.floor((bottom+pad)/tileSize));
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
   const k=(y+1)*stride+x+1;
   if(tiles[k]===ACTIVE)continue;
   tiles[k]=ACTIVE;
   for(let j=k-stride;j<=k+stride;j+=stride){
    for(let b=j-1;b<=j+1;b++)if(!tiles[b])tiles[b]=BORDER
   }
  }
 }
 // Trigger both ends of a move, including a removed body's old footprint.
 // A moving body only releases grains that actually rested on that body.
 trackSolids(solids){
  const {poses,changedSupports}=this;
  changedSupports.clear();
  for(const b of solids){
   const old=poses.get(b);
   if(old&&old.mesh===b.art.mesh&&old.width===b.art.width&&old.height===b.art.height&&
      Math.abs(b.angle-old.a)<=.001&&Math.abs(b.position.x-old.x)+Math.abs(b.position.y-old.y)<=.12)continue;
   if(old)this.wakeBox(old.left,old.top,old.right,old.bottom);
   const {min,max}=b.bounds;
   this.wakeBox(min.x,min.y,max.x,max.y);
   changedSupports.add(b.id+1);
   poses.set(b,{...b.position,a:b.angle,mesh:b.art.mesh,width:b.art.width,height:b.art.height,
    left:min.x,top:min.y,right:max.x,bottom:max.y})
  }
  if(poses.size!==solids.length)for(const [b,old] of poses){
   if(solids.includes(b))continue;
   this.wakeBox(old.left,old.top,old.right,old.bottom);
   changedSupports.add(b.id+1);poses.delete(b);
   if(this.sleepers.delete(b))Sleeping.set(b,false)
  }
 }
 ensureCapacity(n,reset){
  if(!this.x||this.x.length<n){
   const cap=Math.max(256,n*2);
   // Preserve the last solved positions for externally displaced grains.
   for(const [key,Type] of [['x',Float64Array],['y',Float64Array],['locked',Uint8Array],
                           ['quiet',Uint8Array],['degree',Uint16Array]]){
    const old=this[key];this[key]=new Type(cap);
    if(old&&!reset)this[key].set(old)
   }
   this.x0=new Float64Array(cap);this.y0=new Float64Array(cap);
   this.radii=new Float64Array(cap);this.seat=new Uint8Array(cap);
   this.tileOf=new Uint32Array(cap);this.work=new Uint32Array(cap);this.probe={}
  }
 }
 // The eraser compacts items in place. Slide the old per-grain state
 // along with surviving references and wake only the holes left behind.
 syncItems(reset){
  const {items,previous,locked,quiet,degree,x,y}=this;
  let end=previous.length;
  if(reset){this.cache=null;end=0}
  else if(end&&previous[end-1]!==items[end-1]){
   this.cache=null;let to=0;
   for(let from=0;from<end;from++){
    const p=previous[from];
    if(items[to]!==p){this.wakeBox(p.x,p.y);continue}
    previous[to]=p;
    locked[to]=locked[from];quiet[to]=quiet[from];degree[to]=degree[from];
    x[to]=x[from];y[to]=y[from];to++
   }
   end=to
  }
  previous.length=items.length;
  for(let i=end;i<items.length;i++){
   previous[i]=items[i];locked[i]=quiet[i]=degree[i]=0
  }
 }
 selectTiles(n,moving){
  const {items,work,locked,tiles,tileOf,tileSize,stride}=this;
  // Free fall and global changes already require every grain.
  if(moving===n)return n
  for(let i=0;i<n;i++)if(!locked[i])this.wakeBox(items[i].x,items[i].y);
  let count=0,touched=moving>0;
  for(let i=0;i<n;i++){
   const p=items[i],k=(1+Math.floor(p.y/tileSize))*stride+1+Math.floor(p.x/tileSize);
   tileOf[i]=k;
   if(tiles[k]===ACTIVE)touched=true;
   if(tiles[k]||!locked[i])work[count++]=i
  }
  return touched?count:0
 }
 // Build one list of unordered nearby pairs per prediction. Reserve
 // extra space for contacts created by other constraints on this step.
 neighbours(n,pitch,gx,gy){
  const {first,next,cols,rows,x,y,locked,seat,degree,radii,work}=this;
  first.fill(-1,0,cols*rows);
  let count=0,{pairs}=this;
  const limit=pitch*pitch,full=n===this.items.length;
  let cache=this.cache;
  if(this.cacheSupports){
   if(!cache||cache.ids.length<x.length||cache.dirty.length<cols*rows){
    this.cache=cache=new SupportCache(x.length,cols*rows)
   }
   cache.begin(this,n,pitch,full)
  }else if(cache){cache.length=0;cache=null}
  for(let a=0;a<n;a++){
   const i=full?a:work[a];
   const px=x[i],py=y[i],cell=cache?-cache.cell[i]:2+Math.floor(px/pitch)+cols*(2+Math.floor(py/pitch));
   if(cache&&!cache.dirty[cell]){
    next[i]=first[cell];first[cell]=i;
    continue
   }
   let local=0;
   const ri=radii[i],li=locked[i];
   let deg=0,bits=0;
   // Bound pathological heaps drawn at the same point during pause.
   nearby:for(let row=cell-cols;row<=cell+cols;row+=cols){
    // Load the three cell heads together. Keep the previous left-to-right
    // pair order: changing it would also change the friction solver.
    let left=first[row-1],middle=first[row],right=first[row+1];
    while(left>=0||middle>=0||right>=0){
     let j;
     if(left>=0){j=left;left=next[j]}
     else if(middle>=0){j=middle;middle=next[j]}
     else{j=right;right=next[j]}
     const dx=px-x[j],dy=py-y[j];
     const d2=dx*dx+dy*dy;
     if(d2>limit)continue;
     if(++local>24){
      // The safety cap makes membership depend on traversal order.
      // Rebuild this exceptional batch without cached support.
      if(cache){
       this.cacheSupports=false;
       return this.neighbours(n,pitch,gx,gy)
      }
      break nearby
     }
     // Keep the original contact tolerance for slightly separated grains.
     const span=ri+radii[j];
     if(d2<(span+pitch*.038)**2){
      const down=dx*gx+dy*gy,cross=dx*gy-dy*gx;
      const margin=span*.08;
      // Each side bit is LEFT (1) or RIGHT (2). The sign test is
      // reversed at the opposite endpoint, including aligned contacts.
      seat[j]|=BASE*(li & (down>span*.15)) | (down> -margin)*(1+(cross>=0));
      bits|=BASE*(locked[j] & (down< -span*.15)) | (down<margin)*(1+(cross<=0));
      deg++;degree[j]++
     }
     if(li&&locked[j])continue;
     if(count===pairs.length){
      const larger=new Uint32Array(Math.max(n*12,count*2));larger.set(pairs);this.pairs=pairs=larger
     }
     pairs[count++]=i;pairs[count++]=j;
    }
   }
   // Only earlier grains are in the grid, so this is i's first write.
   degree[i]=deg;seat[i]=bits;
   next[i]=first[cell];first[cell]=i
  }
  if(cache)cache.finish(this,n,full);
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
  const {items,x,y,x0,y0,radii,locked,work,workCount}=this,{w,h}=sim;
  const full=workCount===items.length;
  for(let a=0;a<workCount;a++){
   const i=full?a:work[a];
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
  if(sim.barriers?.list.length){
   const probe=this.probe;
   for(let a=0;a<workCount;a++){
    const i=full?a:work[a],r=radii[i];
    if(locked[i]||Math.abs(x[i]-x0[i])+Math.abs(y[i]-y0[i])<r*.7)continue;
    probe.x=x[i];probe.y=y[i];
    sim.barriers.clip(probe,x0[i],y0[i],r);
    x[i]=probe.x;y[i]=probe.y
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
  this.workCount=0;
  if(!n){this.wakeAll();this.poses.clear();this.previous.length=0;this.list=null;this.idle=false;return}
  const {size:s,w,h,engine}=sim,{x:gx,y:gy}=engine.gravity;
  const gravity=Math.hypot(gx,gy)||1,ux=gx/gravity,uy=gy/gravity;
  const solids=sim.bodies.filter(b=>!b.isSensor&&!b.pocket);
  const reset=this.list!==items||this.gx!==gx||this.gy!==gy||
   this.w!==w||this.h!==h||this.scale!==s;
  const asleep=this.idle&&!reset&&this.count===n;
  const area=this.sleepBounds;
  // Moving objects on the other side of the screen cannot disturb a pile
  // resting on the floor. Still check for wind, portals and brush impulses.
  if(asleep&&area&&!this.poses.size&&solids.every(b=>b.bounds.max.x<area.left||b.bounds.min.x>area.right||
     b.bounds.max.y<area.top||b.bounds.min.y>area.bottom)&&
     !items.some(p=>p.vx||p.vy||!p.rest||p.portalAt>sim.t))return;
  const pitch=this.pitch=s*.148;
  this.prepare(w,h,pitch);
  this.tileSize=pitch*3;
  this.wide=Math.ceil(w/this.tileSize);this.high=Math.ceil(h/this.tileSize);
  this.stride=this.wide+2;
  const tileCount=this.stride*(this.high+2);
  if(!this.tiles||this.tiles.length<tileCount)this.tiles=new Uint8Array(tileCount);
  else this.tiles.fill(0,0,tileCount);
  // Compare poses after load transfer. A block can move by a fraction of
  // a pixel under gravity each tick, then settle back on the same grains.
  if(reset)this.wakeAll();
  for(const b of this.sleepers){
   const track=this.tracks.get(b);
   if(!b.isSleeping){
    track.quiet=0;this.sleepers.delete(b)
   }else track.time=sim.t
  }
  if(solids.some(b=>!b.isStatic&&!this.sleepers.has(b)))this.support(sim,true);
  sim.barriers?.sweep(sim,items);
  if(sim.grab)for(const part of sim.grab.parts)if(part.sandLoad){
   if(!this.flow)this.flow=new PressFlow();
   this.flow.move(this,sim,part,solids)
  }
  this.trackSolids(solids);
  if(!this.changedSupports.size&&asleep&&!items.some(p=>p.vx||p.vy||!p.rest||p.portalAt>sim.t))return this.syncRest(sim,solids);
  this.ensureCapacity(n,reset);
  this.syncItems(reset);
  const {x,y,x0,y0,radii,locked,quiet,seat,degree,work,tiles,tileOf}=this;
  if(reset)this.fast=0;
  let peak=0,energy=0,moving=0;
  for(let i=0;i<n;i++){
   const p=items[i];radii[i]=p.r;
   if(locked[i]){
    // A portal or the drag sweep can move a support across many tiles
    // before this step. The grains it used to carry must also be visited.
    const displaced=p.x!==x[i]||p.y!==y[i];
    if(displaced)this.wakeBox(x[i],y[i]);
    if(!displaced&&!p.vx&&!p.vy&&p.rest&&!(p.portalAt>sim.t)&&
       !(p.support&&this.changedSupports.has(p.support)))continue;
    locked[i]=quiet[i]=0
   }
   p.support=0;moving++;
   peak=Math.max(peak,p.vx*p.vx+p.vy*p.vy)
  }
  const size=this.workCount=this.selectTiles(n,moving),full=size===n;
  if(asleep&&!size)return this.syncRest(sim,solids);
  // Sorting out stable contacts only pays off when most grains are at rest.
  this.cacheSupports=moving*2<size;
  if(reset||this.count!==n||asleep)this.calm=0;
  this.idle=false;this.revision++;this.list=items;this.count=n;
  this.gx=gx;this.gy=gy;this.w=w;this.h=h;this.scale=s;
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
   for(let a=0;a<size;a++){
    const i=full?a:work[a],p=items[i];
    const touching=degree[i]>0||p.support;
    x0[i]=p.x;y0[i]=p.y;
    if(locked[i]){x[i]=p.x;y[i]=p.y;continue}
    // A persistent contact already balances most of the load. Predict
    // only its residual so it does not have to spring back every step.
    const acc=(quiet[i]>=2 ? residual : touching ? contactGravity : .278)*dt;
    p.vx=clamp(p.vx*(1-.008*dt)+acc*gx,-s*.18,s*.18);
    p.vy=clamp(p.vy*(1-.008*dt)+acc*gy,-s*.18,s*.18);
    x[i]=p.x+dt*p.vx;y[i]=p.y+dt*p.vy
   }
   const count=this.neighbours(size,pitch,ux,uy);
   for(let pass=0;pass<PASSES;pass++){
    this.project(count,ux,uy,pass);
    this.bounds(sim,solids,gx,gy)
   }
   peak=0;energy=0;
   for(let a=0;a<size;a++){
    const i=full?a:work[a],p=items[i];
    const vx=(x[i]-x0[i])*steps,vy=(y[i]-y0[i])*steps;
    if(moving<n&&locked[i]&&tiles[tileOf[i]]===BORDER&&!vx&&!vy)continue;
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
  this.syncRest(sim,solids)
 }
}
if(typeof module!=='undefined')module.exports=PBDSand;else root.PBDSand=PBDSand
})(globalThis,typeof require==='function'?require('./grains.js'):globalThis.Grains);
