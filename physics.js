'use strict';
(function(root,Runtime,Water,Grains){
const Joints=typeof require==='function'?require('./joints.js'):root.Joints;
const {Sleeping}=typeof require==='function'?require('./contacts.js'):root.Contacts;
const Contours=typeof require==='function'?require('./contours.js'):root.Contours;
const Rigid=typeof require==='function'?require('./rigid.js'):root.Rigid;
const PBDSand=typeof require==='function'?require('./pbd.js'):root.PBDSand;
// Clone the small mutable graph, preserving cycles, aliasing and order.
// Other materials with complex plugin state retain the general serializer.
function captureWorld(scene){
 const options=root.__K144;
 if((options?.stages??7)<3||options?.no3||!scene.bodies.some(b=>b.label==='wood'||b.label==='coal'))
  return structuredClone(scene);
 const memo=new Map();
 for(const b of scene.bodies)if(b.label==='wood'||b.label==='coal')Shapes.holdFields(b.art,memo);
 function copy(v){
  if(v===null||typeof v!=='object')return v;
  const cached=memo.get(v);if(cached)return cached;
  if(ArrayBuffer.isView(v)){
   const buffer=copy(v.buffer);
   const item=new v.constructor(buffer,v.byteOffset,v.length??v.byteLength);memo.set(v,item);return item
  }
  if(v instanceof ArrayBuffer){const item=v.slice(0);memo.set(v,item);return item}
  if(v instanceof Map){const map=new Map();memo.set(v,map);for(const [a,b] of v)map.set(copy(a),copy(b));return map}
  if(v instanceof Set){const set=new Set();memo.set(v,set);for(const a of v)set.add(copy(a));return set}
  const keys=Object.keys(v);
  // Most graph nodes are vectors. Preserve aliasing, including x/y
  // objects shared between tools and bodies, and leave plugins alone.
  if(opt149_4&&keys.length===2&&keys[0]==='x'&&keys[1]==='y'&&typeof v.x==='number'&&typeof v.y==='number'){
   const point={x:v.x,y:v.y};memo.set(v,point);return point
  }
  const out=Array.isArray(v)?new Array(v.length):{};memo.set(v,out);
  for(const key of keys)out[key]=copy(v[key]);
  return out
 }
 return copy(scene)
}
const Shapes=typeof require==='function'?require('./shapes.js'):root.Shapes;
const Buoyancy=typeof require==='function'?require('./buoyancy.js'):root.Buoyancy;
const Lab=typeof require==='function'?require('./lab.js'):root.Lab;
const {Bodies,Body}=typeof require==='function'?require('./bodies.js'):root.RigidBodies;
const clamp=(v,l,h)=>Math.max(l,Math.min(v,h));
const rand=(a,b)=>a+(b-a)*Math.random();
const dt=1/60;
const opt149_6=true;
const opt149_4=true;
// Compare the normal impact energy with the pane's capacity. Area and
// the shorter side both matter: a long thin shard is still fragile.
// Use the reference glass density for a fixed pane (static mass = Infinity).
function glassBreaks(pane,other,speed,size){
 if(other.label==='balloon')return false;
 const area=pane.area/(size*size),o=pane.art;
 const section=Math.min(o.width,o.height);
 const scale=clamp(1+.17*(Math.sqrt(area)-1)+.09*(section-1),.90,1.35);
 const mass=pane.isStatic?pane.area*.00085:pane.mass;
 // An immovable surface takes the full hit. A much lighter free object
 // can yield before the pane reaches the breaking threshold.
 const transfer=other.isStatic?1:Math.min(1,2*other.mass/(mass+other.mass));
 const threshold=(other.label==='brick'?size*.053:Math.sqrt(size)*1.14)*scale;
 return speed*speed*transfer>=threshold*threshold
}
// Sweep a round fingertip over each real convex part, including corners.
// Return just the first contact, so a compound shape gets one impulse.
function fingerContact(body,start,ux,uy,length,r,left,top,right,bottom){
 let hit=null,best=length;
 const {parts}=body;
 const ids=parts.length>20?Contours.range(body,left,top,right,bottom):null;
 for(let k=ids?0:parts.length>1?1:0;k<(ids?ids.length:parts.length);k++){
  const part=parts[ids?ids[k]:k],{min,max}=part.bounds;
  if(max.x<left||min.x>right||max.y<top||min.y>bottom)continue;
  const vertices=part.vertices;
  if(Contours.insideConvex(vertices,start))return start;
  for(let j=0;j<vertices.length;j++){
   const a=vertices[j],b=vertices[(j+1)%vertices.length];
   const dx=a.x-start.x,dy=a.y-start.y;
   // An edge and its round end cap cover the expanded polygon.
   const cross=dx*uy-dy*ux,along=dx*ux+dy*uy;
   if(along>=0&&Math.abs(cross)<r){
    const t=Math.max(0,along-Math.sqrt(r*r-cross*cross));
    if(t<=best){best=t;hit=a}
   }
   const ex=b.x-a.x,ey=b.y-a.y,len=Math.sqrt(ex*ex+ey*ey);
   if(!len)continue;
   const tx=ex/len,ty=ey/len,normal=uy*tx-ux*ty;
   if(normal<=1e-8)continue;
   const dist=dy*tx-dx*ty;
   if(dist<0)continue;
   const t=Math.max(0,(dist-r)/normal);
   if(t>best)continue;
   const u=(ux*t-dx)*tx+(uy*t-dy)*ty;
   if(u>=0&&u<=len){best=t;hit={x:a.x+tx*u,y:a.y+ty*u}}
  }
 }
 return hit
}
// Tuning for the transient cursor constraint. Distances are multiples of
// the local contact span or the scene unit, never absolute pixel cutoffs.
const pointer={stiffness:.16,damping:.22,angularStiffness:1,length:.01,
 correction:24,catchUp:1.2,impact:.76,penetration:.98,slides:2,
 contactStep:.405,initialPush:1.5,maxPush:3.6};
function gripPart(b,p,target,settings){
 const dx=b.position.x-p.x,dy=b.position.y-p.y;
 const joint=Joints.create({...settings,label:'Pointer',pointA:target,bodyB:b,pointB:{x:-dx,y:-dy}});
 const part={b,dx,dy,angle:b.angle,joint,contacts:new Set(),cx:0,cy:0,ca:0};
 gripSize(part);
 Shapes.bindHandle(part);
 return part
}
function gripSize(part){
 const b=part.b;
 let l=0,r=0,t=0,d=0;
 for(const v of b.vertices){
  const x=v.x-b.position.x,y=v.y-b.position.y;
  l=Math.max(l,-x);r=Math.max(r,x);t=Math.max(t,-y);d=Math.max(d,y)
 }
 // A wedge can lie flat with its centre well below the midpoint of
 // its bounds. Mirroring the long side lifts it off the floor on grab.
 const chip=b.art.charPiece||b.art.mesh?.carbonCut;
 const ex=chip?(r+l)*.5:Math.max(l,r),ey=chip?(d+t)*.5:Math.max(t,d);
 part.offsetX=chip?(r-l)*.5:0;part.offsetY=chip?(d-t)*.5:0;
 part.ex=ex;part.ey=ey;part.mesh=b.art.mesh;part.scale=b.art.s
}
// Start wake grid
// Same breadth-first traversal as the original live scan. The grid only
// rejects disjoint bounds. Sorted source indices preserve sleepEnd order.
function wake150(sim,parts,defer=false,bridge=false){
 const list=sim.bodies,stack=new Set(parts.map(p=>p.b)),gap=sim.size*.067;
 const todo=defer?[]:null;
 function consider(a,other){
  if(other.isStatic||other.isSensor||!bridge&&!other.isSleeping||stack.has(other))return;
  const {min,max}=a.bounds,r=other.bounds;
  if(r.max.x<min.x-gap||r.min.x>max.x+gap||r.max.y<min.y-gap||r.min.y>max.y+gap)return;
  // Velocity padding and empty spaces in cut shapes are not supports.
  if(bridge&&a.parts&&!Contours.near(a,other,gap))return;
  if(other.isSleeping){if(todo)todo.push(other);else Sleeping.set(other,false)}
  stack.add(other)
 }
 // A listener can move another sleeper during the traversal.
 if(list.length<64||list.some(b=>b.events?.sleepEnd?.length)){
  for(const a of stack)for(const other of list)consider(a,other);
  return todo
 }
 const work=sim.wakeGrid??={buckets:new Map(),pool:[],candidates:[],marks:new Uint32Array(0),stamp:0};
 const {buckets,pool,candidates}=work;
 if(work.marks.length<list.length)work.marks=new Uint32Array(list.length*2);
 const marks=work.marks;
 const pitch=sim.size*.67,cols=Math.ceil(sim.w/pitch)+1,rows=Math.ceil(sim.h/pitch)+1;
 const ix=x=>Math.max(0,Math.min(cols-1,Math.floor(x/pitch)));
 const iy=y=>Math.max(0,Math.min(rows-1,Math.floor(y/pitch)));
 for(let i=0;i<list.length;i++){
  const b=list[i];if(!bridge&&!b.isSleeping||b.isStatic||b.isSensor||stack.has(b))continue;
  const {min,max}=b.bounds,l=ix(min.x),r=ix(max.x),d=iy(max.y);
  for(let y=iy(min.y);y<=d;y++)for(let x=l;x<=r;x++){
   const k=y*cols+x;let bin=buckets.get(k);
   if(!bin)buckets.set(k,bin=pool.pop()||[]);
   bin.push(i)
  }
 }
 if(!buckets.size)return todo;
 for(const a of stack){
  const {min,max}=a.bounds,l=ix(min.x-gap),r=ix(max.x+gap),d=iy(max.y+gap);
  if(work.stamp===4294967295){marks.fill(0);work.stamp=0}
  const stamp=++work.stamp;candidates.length=0;
  for(let y=iy(min.y-gap);y<=d;y++)for(let x=l;x<=r;x++){
   const bin=buckets.get(y*cols+x);if(!bin)continue;
   for(const i of bin)if(marks[i]!==stamp){
    marks[i]=stamp;
    if((bridge||list[i].isSleeping)&&!stack.has(list[i]))candidates.push(i)
   }
  }
  candidates.sort((i,j)=>i-j);
  for(const i of candidates)consider(a,list[i])
 }
 for(const bin of buckets.values()){bin.length=0;pool.push(bin)}
 buckets.clear();candidates.length=0;
 return todo
}
// End wake grid
// One transient Alt gesture. The press stores only references to selected
// bodies. No stack, world clone, replay or background job. Undoing a live
// drag on Alt must also undo its collisions, fire and time advancement.
const pose150=typeof require==='function'?require('./geometry.js'):root.Geometry;
const vectors150=['position','positionPrev','velocity','force','positionImpulse','constraintImpulse','collisionFilter'];
class Origin150{
 constructor(sim,selection){
  this.sim=sim;this.selection=[...selection];
  this.bodies=new Map();this.woken=new Map();this.memo=new Map();
  this.coords=new Map();this.refits=new Map()
 }
 waking(b){this.woken.set(b,b.sleepCounter)}
 // Only copy mutable side channels. Graph edges remain references to
 // original objects, even for cycles through pockets, portals or ropes.
 field(v){
  if(v===null||typeof v!=='object'||v.type==='body')return v;
  const memo=this.memo;
  if(memo.has(v))return memo.get(v);
  if(ArrayBuffer.isView(v)||v instanceof ArrayBuffer){
   const a=structuredClone(v);memo.set(v,a);return a
  }
  if(v instanceof Map){
   const r=new Map();memo.set(v,r);
   for(const [k,q] of v)r.set(k,this.field(q));return r
  }
  if(v instanceof Set){const r=new Set(v);memo.set(v,r);return r}
  const out=Array.isArray(v)?[]:{};memo.set(v,out);
  for(const k of Object.keys(v))out[k]=this.field(v[k]);
  return out
 }
 remember(b){
  if(this.bodies.has(b))return;
  const a=b.art;
  if(a){
   Shapes.holdFields(a,this.memo);
   if(a.mesh&&!a.flex)this.memo.set(a.mesh,a.mesh)
  }
  // The actual collider, hull and parts are shared until first write.
  // Preserve velocity before hold zeros it, not after the first tick.
  const row={...b};
  for(const k of vectors150)row[k]={...b[k]};
  if(a)row.art=this.field(a);
  if(b.pocket)row.pocket={...b.pocket};
  this.bodies.set(b,row);
  pose150.watch150(b,this)
 }
 beforeStep(){
  if(this.order)return;
  // A tick can mutate every thermal clock, including sleeping bodies.
  // These mutable channels must be recoverable independently of geometry.
  const s=this.sim;
  this.order=s.bodies.slice();
  for(const b of this.order)this.remember(b);
  for(const f of s.balloons)this.remember(f.orb);
  this.t=s.t;this.clock=s.engine.timing.timestamp;this.w=s.w;this.h=s.h;
  this.gravity={...s.engine.gravity};this.count=s.count;this.ashCarry=s.ashCarry;
  this.joints=this.field(s.lab.joints);this.queue=this.field(s.lab.queue);
  this.balloons=this.field(s.balloons);this.links=this.field(s.links);
  this.channels={};
  for(const k of ['particles','rings','gusts','ashFx'])if(s[k].length)this.channels[k]=this.field(s[k]);
  if(s.pbd.items.length){
   this.grains=this.field(s.pbd.items);this.rest=this.field(s.pbd.restState())
  }
  if(s.water.drops.length||s.water.tints.size)this.drops=s.water.snapshot();
  else this.drops={length:0,tints:[],spacing:s.water.spacing}
 }
 // The solver transforms corners in place. Keep their exact binary64
 // values on first write only, avoiding roundoff from an inverse rotation.
 moving(b){
  if(this.coords.has(b))return;
  let n=0;
  for(const p of b.parts)n+=7+2*(p.vertices.length+p.axes.length);
  const a=new Float64Array(n);let i=0;
  for(const p of b.parts){
   a[i++]=p.position.x;a[i++]=p.position.y;a[i++]=p.angle;
   a[i++]=p.bounds.min.x;a[i++]=p.bounds.min.y;a[i++]=p.bounds.max.x;a[i++]=p.bounds.max.y;
   for(const v of p.vertices){a[i++]=v.x;a[i++]=v.y}
   for(const h of p.axes){a[i++]=h.x;a[i++]=h.y}
  }
  this.coords.set(b,a);pose150.watch150(b,null)
 }
 // Passive part slots may be donated to another body by fracture.
 // Preserve topology only for bodies actually refitted during this drag.
 refit(b){
  if(!this.bodies.has(b)||this.refits.has(b))return;
  this.moving(b);
  const list=b.parts.slice();
  this.refits.set(b,list.map(p=>{
   const data=p===b?this.bodies.get(b):{...p};
   if(p!==b)for(const k of vectors150)data[k]={...p[k]};
   data.parts=p===b?list:[p];data.parent=b;
   data.vertices=p.vertices.map(v=>({...v,body:p}));
   data.axes=p.axes.map(v=>({...v}));
   return [p,data]
  }))
 }
 detach(){for(const b of this.bodies.keys())pose150.watch150(b,null)}
 rewind(){
  const s=this.sim;
  const restore=(b,row)=>{
   for(const k of Object.keys(b))if(!(k in row))delete b[k];
   Object.assign(b,row);pose150.invalidate(b)
  };
  if(this.order)s.clear();
  for(const [b,r] of this.bodies)restore(b,r);
  for(const entries of this.refits.values())for(const [p,data] of entries)restore(p,data);
  for(const [b,a] of this.coords){
   let i=0;
   for(const p of b.parts){
    if(p===b)i+=3;
    else{p.position.x=a[i++];p.position.y=a[i++];p.angle=a[i++]}
    p.bounds.min.x=a[i++];p.bounds.min.y=a[i++];p.bounds.max.x=a[i++];p.bounds.max.y=a[i++];
    for(const v of p.vertices){v.x=a[i++];v.y=a[i++]}
    for(const h of p.axes){h.x=a[i++];h.y=a[i++]}
   }
  }
  for(const [b,c] of this.woken){b.isSleeping=true;b.sleepCounter=c}
  if(this.order){
   const {w,h,t,clock,gravity,joints,queue,balloons,links,count,ashCarry,channels}=this;
   const items=this.grains||[];
   s.restore({w,h,t,clock,gravity,bodies:this.order,joints,queue,balloons,links,count,ashCarry,
    particles:[],rings:[],gusts:[],...channels,items,pbd:items,sandRest:this.rest,drops:this.drops})
  }
  return this.selection
 }
}
// Side tables only. A scene snapshot and the Alt gesture must never retain
// the spatial index or put it in the serialized physics graph.
class ActiveAreas {
 constructor(sim){
  this.sim=sim;this.rows=new Map();this.moving=[];this.solid=[];
  this.grid=[];this.empty=[];this.near=[];this.wave=[];this.serial=0;
  this.running=false;this.indexed=false
 }
 // The source is always the world list, never the destination. Sleep
 // transitions only rewrite changed slots, even during a mass wake.
 insert(list,i,b){if(list[i]!==b)list[i]=b}
 begin(){
  const s=this.sim,list=s.bodies,pitch=s.size*.67;
  if(this.pitch!==pitch||this.w!==s.w||this.h!==s.h){
   this.pitch=pitch;this.w=s.w;this.h=s.h;
   this.cols=Math.ceil(s.w/pitch)+1;this.lines=Math.ceil(s.h/pitch)+1;
   this.grid=[];this.rows.clear()
  }
  this.running=true;this.indexed=true;this.pad=s.size*.24;this.changed=false;
  this.jelly=this.magnet=this.slime=this.listeners=this.special=false;
  this.sweeps=false;this.sleepers=0;this.revision=Sleeping.revision;
  this.l=this.t=Infinity;this.r=this.d=-Infinity;
  let a=0,c=0;
  // One boundary check catches editor writes, static transforms and
  // externally applied forces even when a sleeper sent no transition.
  for(let i=0;i<list.length;i++){
   const b=list[i],o=b.art,p=b.position;
   let r=this.rows.get(b);
   if(!r){r={b,tag:0};this.rows.set(b,r)}
   r.order=i;
   const box=b.bounds;
   r.l=box.min.x;r.t=box.min.y;r.r=box.max.x;r.d=box.max.y;
   r.x=p.x;r.y=p.y;r.angle=b.angle;r.travel=false;
   if(b.pocket||b.label==='jelly')this.jelly=true;
   if(o.targets?.size)this.magnet=true;
   if(b.label==='slime')this.slime=true;
   if(b.events?.sleepEnd?.length||b.events?.sleepStart?.length)this.listeners=true;
   if(b.isSensor||o.jet||o.motor||o.bubble)this.special=true;
   if(b.isSleeping&&!b.isStatic&&!b.isSensor){
    this.refit(b);
    this.l=Math.min(this.l,r.l);this.r=Math.max(this.r,r.r);
    this.t=Math.min(this.t,r.t);this.d=Math.max(this.d,r.d)
   }
   if(!b.isSensor&&!b.pocket)this.insert(this.solid,c++,b);
   if(!b.isStatic&&!b.isSleeping)this.insert(this.moving,a++,b);
   else if(!b.isStatic&&!b.isSensor)this.sleepers++
  }
  this.moving.length=a;this.solid.length=c;
  const g=s.engine.gravity;
  this.full=this.gx!==g.x||this.gy!==g.y||this.scale!==g.scale||this.listeners||this.special||
   this.jelly||this.magnet||this.slime||s.water.drops.length||s.gusts.length||s.links.size||
   s.balloons.length||s.engine.world.constraints.length||s.engine.events.beforeSolve?.length;
  this.gx=g.x;this.gy=g.y;this.scale=g.scale;
  this.indexed=false;this.wave.length=0;
  if(this.full){this.moving.length=0;this.solid.length=0}
 }
 // Membership may have changed due to input, buoyancy or a callback.
 movers(){
  if(!this.running||this.full||this.changed)return this.sim.bodies;
  if(this.revision===Sleeping.revision)return this.moving;
  this.revision=Sleeping.revision;
  let n=0;
  for(const b of this.sim.bodies)if(!b.isStatic&&!b.isSleeping)this.insert(this.moving,n++,b);
  this.moving.length=n;return this.moving
 }
 edit(b,remove){
  this.changed=true;
  if(remove){
   const r=this.rows.get(b);
   if(r){this.unlink(r);this.rows.delete(b)}
   for(const a of [this.solid,this.moving]){
    const i=a.indexOf(b);if(i!==-1)a.splice(i,1)
   }
  }else if(this.running){
   if(b.label==='jelly')this.jelly=true;
   if(b.label==='magnet')this.magnet=true;
   if(b.label==='slime')this.slime=true
  }
  // Child geometry is initialized after add(). Until the next refit,
  // use the complete world for any remaining heat queries.
  if(this.indexed&&!remove)this.dirty=true
 }
 // Accumulate the swept hull over *each* solver slice, including motion
 // before and after projection. Every vertex moves at most R*|angle|
 // relative to the centre segment, never further than two radii.
 trace(b){
  const r=this.rows.get(b);
  if(!r)return;
  const {x,y}=b.position,angle=b.angle;
  if(x===r.x&&y===r.y&&angle===r.angle)return;
  const {min,max}=b.bounds;
  let arc=0;
  if(angle!==r.angle){
   const radius=Math.hypot(Math.max(x-min.x,max.x-x),Math.max(y-min.y,max.y-y));
   arc=radius*Math.min(2,Math.abs(angle-r.angle))
  }
  r.l=Math.min(r.l,min.x+Math.min(0,r.x-x)-arc);
  r.r=Math.max(r.r,max.x+Math.max(0,r.x-x)+arc);
  r.t=Math.min(r.t,min.y+Math.min(0,r.y-y)-arc);
  r.d=Math.max(r.d,max.y+Math.max(0,r.y-y)+arc);
  if(arc+Math.abs(r.x-x)+Math.abs(r.y-y)>.12)r.travel=this.sweeps=true;
  if(this.sleepers&&!this.listeners&&arc+Math.abs(r.x-x)+Math.abs(r.y-y)>this.sim.size*.012)this.touch(r);
  r.x=x;r.y=y;r.angle=angle
 }
 x(v){return Math.max(0,Math.min(this.cols-1,Math.floor(v/this.pitch)))}
 y(v){return Math.max(0,Math.min(this.lines-1,Math.floor(v/this.pitch)))}
 unlink(r){
  if(r.left==null)return;
  for(let j=r.top;j<=r.bottom;j++)for(let k=j*this.cols+r.left;k<=j*this.cols+r.right;k++){
   const bin=this.grid[k];
   if(!bin)continue;
   const i=bin.indexOf(r.b);if(i>=0)bin.splice(i,1)
  }
  r.left=null
 }
 refit(b){
  if(!this.indexed)return;
  const r=this.rows.get(b);
  if(!r){this.dirty=true;return}
  const {min,max}=b.bounds,p=b.position;
  // The uncut thermal test uses a circle, which can extend beyond
  // collision bounds. Pad the index for the widest ordinary flame.
  const pad=this.pad,z=b.art.mesh?0:b.art.s*.55;
  const l=this.x(Math.min(min.x,p.x-z)-pad),t=this.y(Math.min(min.y,p.y-z)-pad);
  const h=this.x(Math.max(max.x,p.x+z)+pad),d=this.y(Math.max(max.y,p.y+z)+pad);
  if(l===r.left&&t===r.top&&h===r.right&&d===r.bottom)return;
  this.unlink(r);r.left=l;r.right=h;r.top=t;r.bottom=d;
  for(let j=t;j<=d;j++)for(let k=j*this.cols+l;k<=j*this.cols+h;k++){
   const bin=this.grid[k]??=[];
   let at=bin.length;
   while(at&&this.rows.get(bin[at-1]).order>r.order)at--;
   if(at===bin.length)bin.push(b);else bin.splice(at,0,b)
  }
 }
 heat(){
  const s=this.sim;
  this.indexed=!!(this.running&&!this.listeners&&s.bodies.length>=12&&this.pitch>0&&
   (s.particles.length||s.burning));
  if(!this.indexed)return;
  this.pad=s.size*.24;this.dirty=false;
  let order=0;
  for(const b of s.bodies){
   let r=this.rows.get(b);
   if(!r){r={b,tag:0};this.rows.set(b,r)}
   r.order=order++;this.refit(b)
  }
 }
 at(x,y,r,all){
  if(!this.indexed||this.dirty||!(r<=this.pad)||!Number.isFinite(x+y))return all;
  return this.grid[this.y(y)*this.cols+this.x(x)]||this.empty
 }
 radiation(b,reach){
  const s=this.sim;
  if(!this.indexed||this.full||this.dirty||s.water.drops.length)return s.bodies;
  const {min,max}=b.bounds;
  const x0=this.x(min.x-reach),x1=this.x(max.x+reach),y0=this.y(min.y-reach),y1=this.y(max.y+reach);
  if((x1-x0+1)*(y1-y0+1)>s.bodies.length)return s.bodies;
  const tag=++this.serial,out=this.near;out.length=0;
  for(let j=y0;j<=y1;j++)for(let k=j*this.cols+x0;k<=j*this.cols+x1;k++){
   const bin=this.grid[k];if(!bin)continue;
   for(const other of bin){
    const row=this.rows.get(other);
    if(row.tag!==tag){row.tag=tag;out.push(other)}
   }
  }
  out.sort((a,b)=>this.rows.get(a).order-this.rows.get(b).order);
  return out
 }
 // A sleeping contact can bridge several tiles. Propagate without a
 // radius limit; a static wall does not connect unrelated piles.
 cascade(){
  if(!this.wave.length)return;
  if(this.sim.engine.local)this.sim.engine.local.wake=true;
  wake150(this.sim,this.wave,false,true);
  this.wave.length=0
 }
 impact(b){
  if(this.running&&this.sim.hasBody(b))this.wave.push({b})
 }
 sweep(bodies){
  if(!this.running||(!this.sim.pbd.items.length&&!this.sleepers))return;
  for(let i=0;i<bodies.length;i++){
   const b=bodies[i];
   if(!b.isStatic&&!b.isSleeping&&b.art)this.trace(b)
  }
  this.cascade()
 }
 // The swept AABB only selects candidates, never a reason to wake a pile.
 // Project both ends of each rotating vertex onto actual collision axes.
 // Between the ends, the error from a linear chord is bounded by
 // R * da^2 / 8 (maximum second derivative on the unit time interval).
 // Intersect the possible contact times on every axis. With zero spin
 // this is the ordinary continuous SAT for two translating convex parts.
 crosses(row,b){
  const a=row.b,da=row.angle-a.angle,c=Math.cos(da),s=Math.sin(da);
  const x=a.position.x,y=a.position.y,dx=row.x-x,dy=row.y-y;
  // The maximum displacement from rotation is bounded by the chord
  // (or the diameter). Add the same chord error as the exact wake SAT.
  const box=a.bounds,stride=b.parts.length;
  const radius=da?Math.hypot(Math.max(box.max.x-x,x-box.min.x),Math.max(box.max.y-y,y-box.min.y)):0;
  const pad=radius*(Math.min(2,Math.abs(da))+Math.min(2,da*da/8))+1e-7;
  const ids=Contours.candidates(a,b,0,0,dx,dy,pad,this.wakePairs??=[]);
  let prev=-1,R=0,error=0;
  pair:for(let k=0;k<ids.length;k++){
    const id=ids[k],i=Math.floor(id/stride);
    const p=a.parts[i],q=b.parts[id%stride];
    if(da&&prev!==i){
     let radius2=0;
     for(const v of p.vertices)radius2=Math.max(radius2,(v.x-x)**2+(v.y-y)**2);
     R=Math.sqrt(radius2);error=R*Math.min(2,da*da/8);prev=i
    }
    Contours.stats.checks++;
    let start=0,end=1;
    for(let side=0;side<2;side++)for(const axis of side?p.axes:q.axes){
     const u=axis.x,v=axis.y,pivot=u*x+v*y,travel=u*dx+v*dy;
     let lo0=Infinity,hi0=-Infinity,lo1=Infinity,hi1=-Infinity,left=Infinity,right=-Infinity;
     for(const z of p.vertices){
      const vx=z.x-x,vy=z.y-y;
      const prev=pivot+travel+vx*(c*u+s*v)+vy*(c*v-s*u);
      const now=z.x*u+z.y*v;
      lo0=Math.min(lo0,prev);hi0=Math.max(hi0,prev);
      lo1=Math.min(lo1,now);hi1=Math.max(hi1,now)
     }
     for(const z of q.vertices){
      const f=z.x*u+z.y*v;left=Math.min(left,f);right=Math.max(right,f)
     }
     // Intersect the chord envelope with the disk around the moving
     // centre. This stays conservative even for a turn over half a turn.
     if(da){
      lo0=Math.max(pivot+travel-R,lo0-error);lo1=Math.max(pivot-R,lo1-error);
      hi0=Math.min(pivot+travel+R,hi0+error);hi1=Math.min(pivot+R,hi1+error)
     }
     for(let k=0;k<2;k++){
      const d0=(k?lo0-right:left-hi0)-1e-8,d1=(k?lo1-right:left-hi1)-1e-8;
      if(d0>0&&d1>0)continue pair;
      if(d0>0)start=Math.max(start,d0/(d0-d1));
      if(d1>0)end=Math.min(end,d0/(d0-d1));
      if(start>end)continue pair
     }
    }
    return true
  }
  return false
 }
 touch(a){
  const gap=this.pitch*.1,stamp=++this.serial;
  if(a.l>this.r+gap||a.r<this.l-gap||a.t>this.d+gap||a.d<this.t-gap)return;
  const x0=this.x(a.l-gap),x1=this.x(a.r+gap),y0=this.y(a.t-gap),y1=this.y(a.d+gap);
  for(let j=y0;j<=y1;j++)for(let k=j*this.cols+x0;k<=j*this.cols+x1;k++){
   const bin=this.grid[k];if(!bin)continue;
   for(const b of bin){
    if(!b.isSleeping||b.isStatic||b.isSensor||b===a.b)continue;
    const {min,max}=b.bounds;
    if(min.x>a.r+gap||max.x<a.l-gap||min.y>a.d+gap||max.y<a.t-gap)continue;
    const row=this.rows.get(b);
    if(row&&!this.listeners){
     if(row.wakeStamp===stamp)continue;
     row.wakeStamp=stamp
    }
    if(!Runtime.canCollide(a.b.collisionFilter,b.collisionFilter)||!this.crosses(a,b))continue;
    Sleeping.set(b,false);this.impact(b)
   }
  }
 }
 // This guard is evaluated at the body's original turn, after sources
 // earlier in the same step. A material transition must never wait a tick.
 inert(b,o){
  if(!b.isSleeping||this.full||b.isSensor||b.pocket||b.speed||b.angularSpeed||
     b.velocity.x||b.velocity.y||b.angularVelocity)return false;
  const k=b.label;
  if(k!=='iron'&&k!=='stone'&&k!=='wood'&&k!=='brick')return false;
  if(o.fire||o.charring||o.carbon||o.brittle||o.focus||o.damp?.size||o.spots?.length||o.heat||
     o.input||o.coolant||o.sinks?.size||o.sources?.size||o.flux||o.temper||o.thrown||
     o.wallsHit||o.acidHits||o.rocketUntil||o.liftTest||o.flight||o.chipAge!=null||o.broken||
     o.impact||o.fracturing||o.flex||o.relax||o.inspectNeck||o.strikes||o.sticky||o.motor||
     o.jet||o.bubble||o.units||o.fade!=null)return false;
  const {min,max}=b.bounds;
  return min.x>=0&&min.y>=0&&max.x<=this.w&&max.y<=this.h
 }
 end(){
  this.near.length=this.wave.length=0;
  this.running=this.indexed=false
 }
}
class Sandbox{
 constructor(w,h,size,notify=()=>{}){
  this.pointer={...pointer};this.freeGrip=true;
  this.engine=Rigid.create({reuseContacts:true,enableSleeping:true,positionIterations:9,velocityIterations:7,constraintIterations:6});
  this.engine.gravity.y=.9;
  this.areas=this.engine.areas=new ActiveAreas(this);
  this.rebounds=new Map();
  this.fastBodies=new Set();
  this.rubberTotal=0;this.restless=this.oppenheimer=this.fifty=false;
  Runtime.Events.on(this.engine,'afterUpdate',()=>{
   // Compound shapes have several contacts per face. Resolve the requested
   // outgoing normal velocity once per impact, preserving tangential motion.
   for(const [b,{nx,ny,out,guard}] of this.rebounds){
    const v=b.velocity,d=out-v.x*nx-v.y*ny;
    if(guard){
     // A deep, high-speed contact can leave the centre moving into the
     // wall and spin the far tip through it on the next step.
     const maxSpin=.7*Math.min(b.art.width,b.art.height)/Math.max(b.art.width,b.art.height);
     if(Math.abs(b.angularVelocity)>maxSpin)Body.setAngularVelocity(b,Math.sign(b.angularVelocity)*maxSpin);
     if(v.x*nx+v.y*ny>=0)continue
    }
    Body.setVelocity(b,{x:v.x+nx*d,y:v.y+ny*d})
   }
   this.rebounds.clear()
  });
  this.ashFx=[];this.ashPool=[];this.ashCarry=this.ashVolume=0;
  this.blastTimes=[];this.bodies=[];this.liveBodies=opt149_6?new Set():null;this.walls=[];this.particles=[];this.rings=[];
  this.t=0;this.paused=false;this.grab=null;this.notify=notify;this.count=0;this.won=false;
  this.fusions=[];this.gusts=[];this.launches=new Map();this.vandal=false;this.motor=false;this.cooling=false;
  this.balloons=[];this.links=new Map();this.bonds=false;this.space=false;this.houston=false;this.omnom=false;
  this.buoyancy=new Buoyancy();
  Runtime.Events.on(this.engine,'beforeUpdate',()=>{this.lift();this.buoyancy.apply()});
  this.barriers=new Shapes.ParticleWalls();this.shapes=Shapes;this.lab=new Lab(this);this.grains=this.pbd=new PBDSand();this.water=new Water();this.crop=new WeakMap();
  Runtime.Events.on(this.engine,'collisionEnd',({pairs})=>{
   for(const {bodyA,bodyB} of pairs){
    // The pair store retires compound contacts when both parents are asleep.
    // Waking the stack here would restart it every sleep interval.
    if(bodyA.parent.isSleeping&&bodyB.parent.isSleeping&&
       this.pbd.inStack(bodyA.parent,bodyB.parent))continue;
    if(bodyA.isSleeping&&!this.pbd.sleepers.has(bodyA))Sleeping.set(bodyA,false);
    if(bodyB.isSleeping&&!this.pbd.sleepers.has(bodyB))Sleeping.set(bodyB,false)
   }
  });
  Runtime.Events.on(this.engine,'collisionStart',({pairs})=>{for(const pair of pairs)this.contact(pair)});
  this.resize(w,h,size);
 }
 add(kind,x,y,color=0,rotation=0,options={}){
  if(Lab.loose.includes(kind))return this.lab.pour(kind,x,y,15,options.moisture??0);
  if(Lab.liquids.includes(kind))return this.lab.pour(kind,x,y);
  if(!options.fragment&&kind==='coal'&&!this.space)return null;
  let s=this.size;
  const stage=options.stage||0;
  const half=stage&&(kind==='wood'||kind==='coal');
  const width=half?.5:kind==='brick'?(stage===0?1.25:.625):1;
  const height=kind==='brick'?(stage===2?.34:.68):1;
  x=clamp(x,s*width/2,this.w-s*width/2); y=clamp(y,s*height/2,this.h-s*height/2);
  const density=({sponge:.00042,slime:.00114,stone:.004,mud:.0015,coal:.0007,wood:.0007,iron:.0028,brick:.0032,glass:.00085,spring:.002,rubber:.0008,magnet:.006})[kind]||.001;
  const opt={label:kind,density,friction:kind==='ice'?.025:kind==='slime'?.98:.51,frictionStatic:kind==='ice'?.07:.8,
   restitution:kind==='bomb'?.36:kind==='slime'?.015:.18,frictionAir:kind==='rubber'?.002:.012};
  // A donated iron collision part gets its final hull and transform in
  // Shapes.replace, synchronously. Skip the disposable chamfered square.
  const shell=kind==='iron'&&options.fragment&&options.ironShell;
  let b;
  if(shell){
   b=shell;
   b.friction=opt.friction;b.frictionStatic=opt.frictionStatic;
   b.restitution=opt.restitution;b.frictionAir=opt.frictionAir;
   Body.appearance(b);
   b.render.sprite.xOffset=b.render.sprite.yOffset=.5
  }else b=kind==='bomb'?Bodies.circle(x,y,s*.445,opt):Bodies.rectangle(x,y,s*width,s*height,{...opt,chamfer:{radius:s*Math.min(height*.45,kind==='brick'||kind==='glass'?.09:.196),quality:4}});
  b.art={kind,s,color,width,height,life:4.7,fire:false,heat:0,smoke:0};
  if(kind==='sponge')Object.assign(b.art,{water:0,capacity:216,dryUntil:0,drip:0,evaporation:0,warming:0});
  if(kind==='slime'){b.art.squash=0;this.configure(b,{strength:options.strength??50})}
  if(kind==='wood')b.art.stage=stage;

  if(kind==='coal')b.art.life=9;
  if(kind==='brick')Object.assign(b.art,{stage,ready:this.t+(stage?.23:0)});
  if(kind==='bomb')this.configure(b,{seconds:options.seconds??3});
  if(kind==='magnet')this.configure(b,{targets:options.targets??['iron'],radius:options.radius??6.5});
  if(kind==='spring'){b.art.ready=0;Body.setInertia(b,Infinity)}
  if(!shell){Body.setAngle(b,rotation);this.contain(b)}
  this.engine.world.add(b);this.bodies.push(b);this.liveBodies?.add(b);this.areas.edit(b,false);
  this.lab.init(b,options);
  if((kind==='wood'||kind==='stone')&&!options.fragment&&!options.drawing)Shapes.initSurface(b,options.seed);
  if(kind==='rubber'&&!options.fragment)this.countRubber();
  if(kind==='rubber'||kind==='sponge')this.elasticity(b,kind==='rubber'?90:50);
  if(kind==='jelly')b.collisionFilter.category=2;
  if(b.isSensor)Body.setStatic(b,true);
  if(kind==='fan'){Body.setStatic(b,true);b.art.pin={x:0,y:0}}
  if(kind==='magnet'||kind==='spring')this.checkMotor();
  if(this.bodies.length===300)this.earn('overload');
  return b;
 }
 earn(id){
  if(this[id])return;
  this[id]=true;this.notify(id)
 }
 checkField(){
  if(this.bodies.length>=300)this.earn('overload');
  if(this.orderly||!this.materialsNeeded||this.bodies.length<12)return;
  const present=new Set(this.bodies.map(b=>b.label));
  for(const p of this.grains.items)present.add(p.kind);
  for(const p of this.water.drops)if(p.fluid)present.add(p.fluid);
  if(this.materialsNeeded().every(k=>present.has(k)))this.earn('orderly')
 }
 // An impact on one arm of a pivoted beam must actually lift a load
 // touching its opposite arm. Track velocities in gravity coordinates.
 leverHit(beam,weight,speed){
  if(this.archimedes||!beam.art||!weight.art||weight.isStatic||speed<this.size*.06||
     Math.max(beam.art.width,beam.art.height)<1.9||this.grab?.parts.some(p=>p.b===weight))return;
  const nails=this.lab.nails(beam);if(nails.length!==1)return;
  const g=this.engine.gravity,len=Math.hypot(g.x,g.y);
  if(!len)return;
  const gx=g.x/len,gy=g.y/len;
  if(weight.velocity.x*gx+weight.velocity.y*gy<this.size*.05)return;
  const pivot=nails[0].pointA;
  const arm=b=>(b.position.x-pivot.x)*gy-(b.position.y-pivot.y)*gx;
  const side=arm(weight);
  if(Math.abs(side)<this.size*.35)return;
  for(const pair of this.engine.pairs.list){
   const {parentA:a,parentB:b}=pair.collision;
   const load=a===beam?b:b===beam?a:null;
   if(!pair.isActive||!load?.art||load.isStatic||load===weight||load.mass<this.size**2*.001||
      arm(load)*side>=0||this.lab.nails(load).length||this.grab?.parts.some(p=>p.b===load))continue;
   load.art.liftTest={gx,gy,at:this.t,z:load.position.x*gx+load.position.y*gy}
  }
 }
 checkMotion(b){
  const o=b.art;
  if(o.liftTest){
   const {gx,gy,at,z}=o.liftTest;
   if(this.t-at>.8||o.rocketUntil)o.liftTest=null;
   else if(z-b.position.x*gx-b.position.y*gy>this.size*.55&&b.velocity.x*gx+b.velocity.y*gy<-this.size*.02){
    this.earn('archimedes');o.liftTest=null
   }
  }
  if(o.rocketUntil){
   if(this.t>o.rocketUntil||b.velocity.y>0)o.rocketUntil=0;
   else if(b.bounds.min.y<=2)this.earn('rocket')
  }
 }
 passPortal(b,gate){
  const o=b.art,pair=gate.id+'-'+gate.art.partner.id;
  o.laps=o.route===pair?(o.laps||0)+1:1;
  o.route=pair;o.orbitTrack=null;o.rocketUntil=0;
  if(o.laps>=10)this.earn('endless')
 }
 traceOrbit(b,hole,dx,dy){
  if(this.orbital)return;
  const o=b.art,angle=Math.atan2(dy,dx);
  if(this.grab?.parts.some(p=>p.b===b)){o.orbitTrack=null;return}
  const track=o.orbitTrack??={};
  const old=track[hole.id],d=old?angle-old.angle:0;
  const change=Math.atan2(Math.sin(d),Math.cos(d));
  const sum=old&&this.t-old.t<.05&&Math.abs(change)<1.4?old.sum+change:0;
  track[hole.id]={angle,sum,t:this.t};
  if(Math.abs(sum)>=2*Math.PI)this.earn('orbital')
 }
 onPause(){
  this.finalSweep=null;
  if(this.bodies.some(b=>b.label==='bomb'&&b.art.fuse>0&&b.art.fuse<.1))this.earn('control')
 }
 countRubber(){
  if(this.fifty)return;
  this.rubberTotal++;
  if(this.rubberTotal>=50){this.fifty=true;this.notify('fifty')}
  else this.onRubber?.(this.rubberTotal)
 }
 rebound(b,wall){
  if(this.restless||b.label!=='rubber'||wall<0||this.grab?.parts.some(p=>p.b===b))return;
  const o=b.art;
  o.wallsHit=(o.wallsHit||0)|(1<<wall);
  const two=o.wallsHit&(o.wallsHit-1);
  if(two&(two-1)){this.restless=true;this.notify('restless')}
 }
 elasticity(b,value){
  const o=b.art;
  (o.settings??={}).bounce=clamp(value,0,100);
  const wet=o.kind==='sponge'?clamp(o.water/o.capacity,0,1):0;
  const e=o.settings.bounce*.01*(1-.78*wet);
  for(const part of b.parts)part.restitution=e
 }
 nail(b,point=b.position){
  if(!this.hasBody(b))return;
  Sleeping.set(b,false);
  Body.setVelocity(b,{x:0,y:0});Body.setAngularVelocity(b,0);
  this.unpack(b);
  if(b.isStatic&&!b.isSensor){
   Body.setStatic(b,false);b.art.pin=null;
   if(Math.hypot(point.x-b.position.x,point.y-b.position.y)<this.size*.15)return
  }
  this.lab.pin(b,point);
  if(b.label==='sponge')this.spongeMass(b);
  b.art.flight=null;
  this.wakeStack()
 }
 scaleSolid(b,k){
  // Static bodies cache the original mass of pinned bodies. Refresh it for melting ice.
  const pinned=b.isStatic;
  if(pinned)Body.setStatic(b,false);
  Body.scale(b,k,k);b.art.s*=k;Shapes.inertia(b);
  for(const j of this.lab.nails(b)){j.pointB.x*=k;j.pointB.y*=k}
  if(pinned)Body.setStatic(b,true)
 }
 balloon(b){
  if(!this.hasBody(b))return;
  const s=this.size,g=this.engine.gravity;
  const count=this.balloons.reduce((n,f)=>n+Number(f.owner===b),0);
  const fan=count%2===1?-1:1;
  const tilt=fan*Math.min(1.37,.52*Math.ceil(count/2));
  const angle=(g.x||g.y?Math.atan2(-g.y,-g.x):-Math.PI/2)+tilt;
  const x=b.position.x+Math.cos(angle)*s*.86,y=b.position.y+Math.sin(angle)*s*.86;
  const orb=Bodies.circle(x,y,s*.11,{label:'balloon',frictionAir:.038,friction:.03,restitution:.32});
  Body.setVelocity(orb,{...b.velocity});
  this.contain(orb);
  const rope=Joints.create({bodyA:b,bodyB:orb,length:s*1.6,stiffness:.62,damping:.09});
  const f={owner:b,orb,rope,color:Math.floor(Math.random()*4),age:0,fan};
  this.balloons.push(f);
  this.engine.world.add([orb,rope]);
  Sleeping.set(b,false);
  return f
 }
 balloonAt(p){
  return this.balloons.findLast(f=>Math.hypot(p.x-f.orb.position.x,p.y-f.orb.position.y)<=f.orb.circleRadius*1.15)
 }
 pop(f){
  const i=this.balloons.indexOf(f);
  if(i<0)return;
  this.balloons.splice(i,1);
  this.engine.world.remove(f.rope);
  this.engine.world.remove(f.orb);
  Sleeping.set(f.owner,false)
 }
 inflate(){
  for(const f of this.balloons){
   const b=f.orb;
   f.age+=dt;
   if(f.age<.38){
    const t=Math.min(1,f.age/.35);
    const r=this.size*(.11+.224*t*t*(3-2*t)+.024*Math.sin(t*Math.PI));
    const k=r/b.circleRadius;
    Body.scale(b,k,k);
    this.contain(b)
   }
  }
 }
 lift(){
  const g=this.engine.gravity,s=this.size;
  for(const {owner,orb,rope,age,fan} of this.balloons){
   Sleeping.set(orb,false);
   if(!owner.isStatic)Sleeping.set(owner,false);
   const dx=orb.position.x-owner.position.x,dy=orb.position.y-owner.position.y;
   const d=Math.hypot(dx,dy);
   // A slack string must not push the payload. Only resist extension.
   const length=s*1.6;
   rope.length=length;
   rope.stiffness=d>=length?.62:0;
   rope.damping=d>=length?.09:0;
   const t=Math.min(1,age/.35),fill=t*t*(3-2*t);
   const buoyancy=(orb.mass+1.24*.001*s*s)*fill*g.scale;
   orb.force.x-=g.x*buoyancy;orb.force.y-=g.y*buoyancy;
   // Give a balloon directly under its load a way around when gravity reverses.
   if(dx*g.x+dy*g.y>0){
    orb.force.x+=fan*g.y*buoyancy*.42;orb.force.y-=fan*g.x*buoyancy*.42
   }
  }
 }
 configure(b,options){
  if(b.label==='slime'&&Number.isFinite(options.strength)){
   b.art.strength=clamp(Math.round(options.strength),0,100);
   for(const [key,{a,b:other}] of this.links){
    if((a===b||other===b)&&!this.strength(a,other))this.links.delete(key)
   }
  }
  if(b.label==='bomb'&&Number.isFinite(options.seconds)){
   b.art.started=this.t;
   b.art.duration=b.art.fuse=clamp(Math.round(options.seconds),1,60)
  }
  if(b.label==='magnet'){
   if(Number.isFinite(options.radius))b.art.radius=clamp(options.radius,1.5,12);
   if(options.targets){b.art.targets=new Set(options.targets);this.checkMotor()}
  }
 }
 pull(){
  const s=this.size;
  for(const m of this.bodies){
   if(!m.art.targets?.size||m.art.active===false)continue;
   for(const b of this.bodies){
    if(m===b||(m.isStatic&&b.isStatic)||!m.art.targets.has(b.label))continue;
    const dx=m.position.x-b.position.x,dy=m.position.y-b.position.y;
    const r=Math.hypot(dx,dy)/s;
    if(r>m.art.radius||r<1.005)continue;
    // Slow the approach near contact so the target cannot drive the magnet indefinitely.
    const ux=dx/(r*s),uy=dy/(r*s);
    const closing=(b.velocity.x-m.velocity.x)*ux+(b.velocity.y-m.velocity.y)*uy;
    const limit=Math.min(.14,(r-1)*.19)*s;
    const impulse=Math.max(-Math.max(0,closing)*.6,Math.min((.018*(1-r/(m.art.radius+.5))+.006)*s,limit-closing));
    const share=m.isStatic?1:b.isStatic?0:m.mass/(m.mass+b.mass);
    Sleeping.set(b,false);Sleeping.set(m,false);
    Body.setVelocity(b,{x:b.velocity.x+ux*impulse*share,y:b.velocity.y+uy*impulse*share});
    Body.setVelocity(m,{x:m.velocity.x-ux*impulse*(1-share),y:m.velocity.y-uy*impulse*(1-share)})
   }
  }
 }
 // A stroke supplies only the missing speed along the drag. No joints,
 // temporary bodies, teleports or impulses on a stationary press.
 pushFinger(from,to,r,ms){
  const dx=to.x-from.x,dy=to.y-from.y,len=Math.hypot(dx,dy);
  if(this.paused||!(r>0))return false;
  if(!len)return false;
  const ux=dx/len,uy=dy/len,s=this.size;
  const speed=Math.min(s*.27,len*1000/(60*Math.max(5,ms||16)));
  const left=Math.min(from.x,to.x)-r,right=Math.max(from.x,to.x)+r;
  const top=Math.min(from.y,to.y)-r,bottom=Math.max(from.y,to.y)+r;
  let changed=false;
  for(const b of this.bodies){
   const {min,max}=b.bounds;
   if(b.isSensor||b.pocket||max.x<left||max.y<top||min.x>right||min.y>bottom)continue;
   if(b.isStatic)continue;
   const hit=fingerContact(b,from,ux,uy,len,r,left,top,right,bottom);
   if(!hit)continue;
   const arm=(hit.x-b.position.x)*uy-(hit.y-b.position.y)*ux;
   const relative=speed-b.velocity.x*ux-b.velocity.y*uy-arm*b.angularVelocity;
   if(relative<=0)continue;
   const impulse=relative/(b.inverseMass+arm*arm*b.inverseInertia+1/(.00165*s*s));
   Sleeping.set(b,false);
   Body.setVelocity(b,{x:b.velocity.x+ux*impulse*b.inverseMass,y:b.velocity.y+uy*impulse*b.inverseMass});
   Body.setAngularVelocity(b,clamp(b.angularVelocity+impulse*arm*b.inverseInertia,-.42,.42));
   changed=true
  }
  for(const group of [this.pbd.items,this.water.drops]){
   const loose=group===this.pbd.items;
   for(let i=0;i<group.length;i++){
    const p=group[i],edge=loose?p.r:s*.062;
    if(p.x<left-edge||p.x>right+edge||p.y<top-edge||p.y>bottom+edge)continue;
    const px=p.x-from.x,py=p.y-from.y,along=clamp(px*ux+py*uy,0,len);
    const x=px-along*ux,y=py-along*uy;
    const f=1-(x*x+y*y)/((r+edge)*(r+edge));
    if(f<=0)continue;
    const target=Math.min(speed,s*(loose?.18:.245));
    const delta=target-p.vx*ux-p.vy*uy;
    if(delta<=0)continue;
    const weight=f*(2-f),load=loose?p.loadFactor:p.density;
    const gain=delta*weight*Math.min(1,.95/Math.sqrt(load||1));
    p.vx+=ux*gain;p.vy+=uy*gain;
    if(loose){p.rest=false;this.pbd.idle=false;if(p.cinder)Shapes.Ash.disturb(this,p,p.vx,p.vy)}
    changed=true
   }
  }
  return changed
 }
 wind(x,y,dx,dy,power=1,range=4.5,source=null){
  const d=Math.hypot(dx,dy)||1,s=this.size;
  dx/=d;dy/=d;
  for(let i=0;i<4;i++){
   const off=rand(-.48,.48)*s,v=rand(5,9)*s*power;
   this.particle(x-off*dy,y+off*dx,dx*v,dy*v,s*rand(.12,.38),rand(.18,.48),'air')
  }
  this.gusts.push({x,y,dx,dy,power,range,source});
  if(this.gusts.length>240)this.gusts.shift()
 }
 blow(){
  const s=this.size;
  for(const {x,y,dx,dy,power,range,source} of this.gusts){
   const strength=(px,py)=>{
    const u=(px-x)/s,v=(py-y)/s,along=u*dx+v*dy,across=Math.abs(u*dy-v*dx);
    if(along<-.6||along>range||across>.85+.2*along)return 0;
    return power*(1-along/(range+.5))*(1-across/(1.1+.2*along))
   };
   for(const b of this.bodies){
    if(b===source||b.isStatic)continue;
    const k=strength(b.position.x,b.position.y)*s*.035*Math.min(1.6,.001/b.density);
    if(k>0){
     Sleeping.set(b,false);
     Body.setVelocity(b,{x:b.velocity.x+k*dx,y:b.velocity.y+k*dy});
     if(!b.art.thrown&&b.speed>s*.38)Body.setSpeed(b,s*.38)
    }
   }
   for(const p of this.pbd.items){
    const k=strength(p.x,p.y)*s*(p.kind==='ash'?.034:.015)/(p.loadFactor||1);
    p.vx+=dx*k;p.vy+=dy*k
   }
   for(const p of this.water.drops){
    const k=strength(p.x,p.y)*s*.018;
    p.vx+=dx*k;p.vy+=dy*k
   }
   for(const p of this.ashFx){
    const k=strength(p.x,p.y)*s*(p.k===0?.011:.045);
    p.vx+=dx*k;p.vy+=dy*k
   }
   for(const p of this.particles){
    if(p.type==='air')continue;
    const k=strength(p.x,p.y)*s*.52;
    p.vx+=dx*k;p.vy+=dy*k
   }
  }
  this.gusts.length=0
 }
 ignite(b){
  const o=b.art;
  if(o.brittle||o.wetUntil>this.t||o.fire)return;
  if(o.kind==='wood'||o.kind==='coal'){
   o.fire=true;o.fireSource=b.id;
   if(o.kind==='wood')this.experiment?.('wood');
   // The outcome is decided at ignition. Changing gravity later is harmless.
   const g=this.engine.gravity;
   o.charring=o.kind==='wood'&&!o.charred?.size&&g.x===0&&g.y===0;
   if(o.charring)o.charTime=1.6;else Shapes.kindle(b)
  }
 }
 burnout(b){
  const o=b.art,{x,y}=b.position,s=o.s;
  if(o.charring){
   // Keep the original rigid body, pins, strings and momentum.
   o.skin=o.embers=o.front=o.focus=o.spots=null;o.heat=0;
   delete o.flex;delete o.strikes;
   delete o.sheet;
   b.label=o.kind='coal';o.life=9;o.fire=o.charring=false;
   o.wetUntil=this.t+1.15;
   if(!this.space){this.space=true;this.notify('space')}
   return
  }
  if(o.kind==='wood'||o.kind==='coal')Shapes.Ash.finish(this,b)
 }
 squeeze(b,speed){
  const o=b.art;
  if(!o.water||o.dryUntil>this.t)return;
  // Only a hard impact starts a short trickle. Never drain a sponge in one hit.
  const impact=speed/Math.sqrt(this.size);
  if(impact<1.46)return;
  o.drip=Math.ceil(o.water*clamp(.17+(impact-1.46)*.26,.17,.48));
  o.dryUntil=this.t+1.6;
  o.nextDrip=this.t
 }
 spongeStep(b){
  const o=b.art,s=this.size,{x,y}=b.position;
  if(o.water>=o.capacity&&!o.saturated)this.experiment?.('sponge');
  o.saturated=o.water>=o.capacity;
  if(o.water&&o.warming){
   o.evaporation+=Math.min(1,o.warming)*1.1;
   const amount=Math.min(o.water,Math.floor(o.evaporation));
   if(amount){
    o.water-=amount;o.evaporation-=amount;
    this.particle(x+rand(-.43,.43)*o.s,y-o.s*.47,rand(-.39,.39)*s,-s*rand(.55,1.3),s*rand(.09,.19),rand(.52,.92),'steam')
   }
  }
  o.warming=0;
  if(o.water&&o.drip&&this.t>=o.nextDrip){
   const g=this.engine.gravity,angle=(g.x||g.y?Math.atan2(g.y,g.x):Math.PI/2)+rand(-1.28,1.28);
   const u=Math.cos(angle),v=Math.sin(angle);
   const dist=o.s*.58/Math.max(Math.abs(u),Math.abs(v));
   this.water.pour(clamp(x+u*dist,0,this.w),clamp(y+v*dist,0,this.h),s,1);
   const p=this.water.drops.at(-1);
   p.vx=u*s*.024+b.velocity.x*.25;p.vy=v*s*.024+b.velocity.y*.25;
   o.drip--;o.water--;o.nextDrip=this.t+(o.drip>30?dt:dt*2);
   o.dryUntil=this.t+.95
  }
  if(!o.water)o.drip=0;
  // Scale the collider as well as the artwork, interpolating large bursts.
  const target=s*(1+.5*o.water/o.capacity);
  o.resizing=Math.abs(target-o.s)>.0001;
  if(o.resizing){
   const k=1+clamp(target-o.s,-s*.019,s*.019)/o.s;
   this.scaleSolid(b,k);
   this.spongeMass(b);Sleeping.set(b,false)
  }
 }
 spongeMass(b){
  if(!b.isStatic){
   this.elasticity(b,b.art.settings.bounce);
   // Water adds mass only once, independent of the enlarged area.
   Body.setDensity(b,(.00042+b.art.water*.000013)*(this.size/b.art.s)**2);
   Sleeping.set(b,false)
  }
 }
 strength(a,b){
  return Math.max(a.art.strength||0,b.art.strength||0)/100
 }
 checkBonds(){
  if(this.bonds)return;
  const counts=new Map();
  for(const {a,b} of this.links.values()){
   for(const block of [a,b]){
    if(block.label!=='slime')continue;
    const n=(counts.get(block)||0)+1;
    if(n>=5){this.bonds=true;this.notify('bonds');return}
    counts.set(block,n)
   }
  }
 }
 stick(){
  const s=this.size;
  // Catch near contacts between rounded corners too, including a row
  // painted while paused. Use shape projections to reject diagonal gaps.
  const gap=s*.075;
  for(const a of this.bodies){
   if(a.label!=='slime')continue;
   for(const b of this.bodies){
    if(a===b||b.label==='slime'&&a.id>b.id||!this.strength(a,b))continue;
    const dx=b.position.x-a.position.x,dy=b.position.y-a.position.y;
    if(a.art.mesh||b.art.mesh){
     if(a.bounds.max.x+gap<b.bounds.min.x||b.bounds.max.x+gap<a.bounds.min.x||a.bounds.max.y+gap<b.bounds.min.y||b.bounds.max.y+gap<a.bounds.min.y)continue
    }else if(Math.abs(dx)>1.65*s||Math.abs(dy)>1.65*s)continue;
    const key=a.id+':'+b.id;
    if(this.links.has(key))continue;
    if(!Contours.near(a,b,gap))continue;
    const dist=Math.hypot(dx,dy);
    this.links.set(key,{a,b,rest:a.art.mesh||b.art.mesh?dist:Math.max(s*.64,dist)})
   }
  }
  for(const [key,link] of this.links){
   const {a,b}=link,dx=b.position.x-a.position.x,dy=b.position.y-a.position.y;
   const d=Math.hypot(dx,dy),extension=d-link.rest;
   const strength=this.strength(a,b);
   if(d<.0001)continue;
   if(!strength||strength<1&&extension>s*(.08+strength*1.44)){this.links.delete(key);continue}
   if(extension<=.01||a.isStatic&&b.isStatic)continue;
   const u=dx/d,v=dy/d;
   const separation=(b.velocity.x-a.velocity.x)*u+(b.velocity.y-a.velocity.y)*v;
   const dv=clamp(extension*(.015+.23*strength)+separation*(.05+.34*strength),0,s*(.025+.23*strength));
   const share=a.inverseMass/(a.inverseMass+b.inverseMass);
   for(const [body,k] of [[a,share],[b,share-1]]){
    if(body.isStatic||k===0)continue;
    Sleeping.set(body,false);
    Body.setVelocity(body,{x:body.velocity.x+u*k*dv,y:body.velocity.y+v*k*dv})
   }
  }
  this.checkBonds()
 }
 awardHouston(){
  if(!this.houston){this.houston=true;this.notify('houston')}
 }
 contact(pair){
  const {parentA:a,parentB:b,normal:n}=pair.collision;
  if(a.isSensor||b.isSensor)return;
  if(a.label==='plastic'&&b.label==='plastic'){
   const {supports,supportCount}=pair.collision,p=supports[0],q=supportCount>1?supports[1]:p;
   this.fusions.push({a,b,p:{x:(p.x+q.x)/2,y:(p.y+q.y)/2,nx:n.x,ny:n.y}});
   pair.isSensor=true;return
  }
  const region=this.engine.local;
  const rate=region?.join&&(region.coarse.has(a)||region.coarse.has(b))
   ?this.flightRate/region.elapsed:this.flightRate||1;
  // On the boundary of the fast group each displacement may represent
  // a different elapsed time. Compare velocities in the same units.
  const mixed=region?.buffered&&region.join&&!a.isStatic&&!b.isStatic&&
   region.coarse.has(a)!==region.coarse.has(b);
  const ra=mixed&&!region.coarse.has(a)?this.flightRate:rate;
  const rb=mixed&&!region.coarse.has(b)?this.flightRate:rate;
  let speed=mixed?Math.abs((a.velocity.x*ra-b.velocity.x*rb)*n.x+(a.velocity.y*ra-b.velocity.y*rb)*n.y):
   Math.abs((a.velocity.x-b.velocity.x)*n.x+(a.velocity.y-b.velocity.y)*n.y)*rate;
  // A projection that only pays off target error is not a new blow.
  // Preserve the actual incoming speed of a free striking body.
  const g=this.grab||this.finalSweep;
  if(g&&(g.members.has(a)||g.members.has(b))){
   const other=g.members.has(a)?b:a;
   const incoming=Math.abs(other.velocity.x*n.x+other.velocity.y*n.y)*(other===a?ra:rb);
   const stroke=g.pending?Math.abs(g.vx*n.x+g.vy*n.y):0;
   speed=Math.min(speed,incoming+Math.min(stroke,this.size*.25))
  }
  for(let side=0;side<2;side++){
   const obj=side?b:a,other=side?a:b;
   if((obj.label==='sponge'||obj.label==='rubber')&&!obj.isStatic&&other.isStatic&&
      speed>Math.sqrt(this.size)*.24&&!this.lab.nails(obj).length&&!this.grab?.parts.some(p=>p.b===obj)){
    const dir=obj===a?1:-1,nx=dir*n.x,ny=dir*n.y;
    const incoming=-obj.velocity.x*nx-obj.velocity.y*ny;
    if(incoming>this.size*.024)this.rebound(obj,this.walls.indexOf(other));
    if(incoming>(this.rebounds.get(obj)?.incoming||0)){
     this.rebounds.set(obj,{nx,ny,incoming,out:incoming*(obj.art.thrown?rate:1)*obj.restitution})
    }
   }
   if(obj.art?.thrown&&other.isStatic&&obj.label!=='rubber'&&obj.label!=='sponge'){
    const sign=obj===a?1:-1,nx=sign*n.x,ny=sign*n.y;
    const incoming=-(obj.velocity.x*nx+obj.velocity.y*ny)*rate;
    if(incoming>(this.rebounds.get(obj)?.incoming||0))
     this.rebounds.set(obj,{nx,ny,incoming,out:incoming*obj.restitution,guard:true})
   }
   const shatters=obj.label==='glass'&&!obj.art.broken&&glassBreaks(obj,other,speed,this.size);
   const crumbled=obj.art?.brittle&&Shapes.Ash.hit(this,obj,other,pair,speed,side?rb:ra,side?ra:rb);
   // The normal points from B to A. Keep the two rates at a local
   // substep boundary, including the angular speed of each contact.
   const solidSpeed=obj.label==='wood'&&obj.art.fuelBase&&Shapes.Ash.coordinate?
    Shapes.Ash.incoming(this,pair,speed,ra,rb):speed;
   const deforming=crumbled||!shatters&&Shapes.impact(this,obj,other,solidSpeed,pair);
   if(!deforming&&obj.label==='coal'&&obj.art&&!['sponge','rubber','slime','balloon','jelly'].includes(other.label)){
    const factor=other.isStatic?1:Math.min(1,Math.sqrt(2*other.mass/(obj.mass+other.mass)));
    if(speed*factor>Math.sqrt(this.size)*.79)obj.art.fracturing=Shapes.strike(obj,pair)
   }
   if(obj.label==='stone'&&obj.art.dropped&&other===this.walls[0]){
    const rock=obj.art;rock.dropped=false;
    rock.drops=(rock.drops||0)+1;if(rock.drops>=10)this.earn('sisyphus')
   }
   if(this.lab.joints.length)this.leverHit(obj,other,speed);
   this.lab.contact(obj,other,speed);
   if(!deforming&&obj.label==='stone'&&speed>1.5*Math.sqrt(this.size))obj.art.fracturing=Shapes.strike(obj,pair);
   if(other===this.walls[1]&&obj.art?.tossUntil>this.t&&!this.grab?.parts.some(p=>p.b===obj)){
    obj.art.tossUntil=0;this.experiment?.('ceiling')
   }
   if(obj.label==='sponge'&&other.label!=='balloon')this.squeeze(obj,speed);
   if(obj.label==='slime')obj.art.squash=Math.min(.25,speed/this.size);
   if(obj.label==='spring'&&!other.isStatic&&other.art&&other.label!=='spring'){
    const ux=Math.sin(obj.angle),uy=-Math.cos(obj.angle);
    const top=(other.position.x-obj.position.x)*ux+(other.position.y-obj.position.y)*uy;
    if(top>this.size*.55&&this.t>=obj.art.ready){
     this.launches.set(obj,{other,ux,uy});obj.art.ready=this.t+.22
    }
   }
   // Normal impact only. Soft targets absorb the blow and loose light
   // objects yield more easily than a wall or a nailed-down slab.
   if(!deforming&&obj.label==='brick'&&this.t>=obj.art.ready&&
      !['glass','rubber','spring','balloon','sponge','slime','ash'].includes(other.label)){
    const factor=other.isStatic?1:obj.isStatic?Math.min(1,Math.sqrt(other.mass/(this.size**2*.001))):
     Math.min(1,Math.sqrt(1.65*other.mass/(obj.mass+other.mass)));
    if(speed*factor>1.53*Math.sqrt(this.size))obj.art.fracturing=Shapes.strike(obj,pair)
   }
   if(!shatters)continue;
   const brick=other.label==='brick';
   pair.isSensor=true;
   obj.art.broken=true;obj.art.hit=Shapes.strike(obj,pair);
   const flight=other.art?.flight;
   if(brick&&flight&&other.speed>=this.size*.04){
    flight.hits++;
    if(flight.hits>=3&&!this.vandal){this.vandal=true;this.notify('vandal')}
   }
  }
 }
 checkMotor(){
  if(this.motor)return;
  if(this.bodies.some(b=>b.label==='spring')&&this.bodies.some(b=>b.label==='magnet'&&b.art.targets.has('spring'))){
   this.motor=true;this.notify('motor')
  }
 }
 wakeStack(){
  // A removed body no longer participates in the collision solver.
  for(const b of this.bodies)if(b.isSleeping)Sleeping.set(b,false)
 }
 shatter(b){
  if(b.label==='glass')this.experiment?.('glass');
  if(b.art.fromSand)this.earn('cycle');
  const s=this.size;
  const hit=b.art.hit,origin=hit?Shapes.world(b,hit.x,hit.y):b.position;
  // Sample the actual cast instead of emitting a square cloud at its centre.
  const parts=b.parts.length>1?b.parts.slice(1):[b];
  for(let i=0;i<17;i++){
   const part=parts[i%parts.length],v=part.vertices[i%part.vertices.length],k=Math.random();
   const x=part.position.x+(v.x-part.position.x)*k,y=part.position.y+(v.y-part.position.y)*k;
   const a=Math.atan2(y-origin.y,x-origin.x),force=rand(1,4)*s;
   this.particle(x,y,Math.cos(a)*force,Math.sin(a)*force-s*1.5,rand(.05,.17)*s,rand(.35,.8),'shard')
  }
  this.remove(b)
 }
 hasBody(b){return this.liveBodies?this.liveBodies.has(b):this.bodies.includes(b)}
 wakeUnion(body,removed){
  if(!this.bodies.some(b=>b.isSleeping&&!b.isStatic))return;
  if(this.links.size||this.lab.joints.length||this.water.drops.length||this.pbd.sleepers.size||
     this.balloons.length||this.areas.full||removed.some(b=>b.isSensor))this.wakeStack();
  else{
   const seeds=removed.map(b=>({b}));
   seeds.push({b:body});
   wake150(this,seeds,false,true)
  }
 }
 remove(b,localWake=false){
  if(b.label==='jelly')for(const c of this.bodies)if(c.pocket?.host===b)this.unpack(c);
  this.lab.remove(b);
  if(b.art?.partner){b.art.partner.art.partner=null;b.art.partner=null}
  for(const [key,link] of this.links)if(link.a===b||link.b===b)this.links.delete(key);
  for(const f of [...this.balloons])if(f.owner===b)this.pop(f);
  for(const key of ['grab','finalSweep']){
   if(!this[key])continue;
   this[key].members.delete(b);
   this[key].parts=this[key].parts.filter(part=>part.b!==b);
   if(!this[key].parts.length)this[key]=null
  }
  Shapes.releaseHeat(b);this.engine.world.remove(b);
  const i=this.bodies.indexOf(b);
  if(i>=0){
   this.areas.edit(b,true);this.bodies.splice(i,1);this.liveBodies?.delete(b);
   if(!localWake){
    // A removed support has no future collisionEnd. Include old bounds
    // and transmit the wake through already moving intermediate bodies.
    if(this.links.size||this.lab.joints.length||this.water.drops.length||this.pbd.sleepers.size||
       this.balloons.length||b.isSensor||this.areas.full)this.wakeStack();
    else wake150(this,[{b}],false,true)
   }
  }
 }
 // Copy only the selected construction. A rope needs both endpoints, while
 // a nail, balloon or a piece inside jelly belongs to its owner.
 copySelection(selected){
  const include=new Set(selected);
  for(const b of this.bodies)if(b.pocket&&include.has(b.pocket.host))include.add(b);
  const bodies=this.bodies.filter(b=>include.has(b));
  if(!bodies.length)return null;
  const joints=this.lab.joints.filter(j=>include.has(j.bodyB)&&(!j.bodyA||include.has(j.bodyA)));
  const balloons=this.balloons.filter(f=>include.has(f.owner));
  const links=[...this.links.values()].filter(l=>include.has(l.a)&&include.has(l.b));
  const data=structuredClone({bodies,joints,balloons,links,t:this.t});
  const kept=new Set(data.bodies);
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(const b of data.bodies){
   if(b.art.partner&&!kept.has(b.art.partner))b.art.partner=null;
   if(b.pocket&&!kept.has(b.pocket.host))this.unpack(b);
   for(const v of b.vertices){
    left=Math.min(left,v.x);right=Math.max(right,v.x);
    top=Math.min(top,v.y);bottom=Math.max(bottom,v.y)
   }
  }
  data.box={left,top,right,bottom};
  return data
 }
 copyOffset(data,x,y){
  const {left,top,right,bottom}=data.box;
  return {x:clamp(x,-left,this.w-right),y:clamp(y,-top,this.h-bottom)}
 }
 moveCopy(batch,offset){
  const delta={x:offset.x-batch.offset.x,y:offset.y-batch.offset.y};
  if(!delta.x&&!delta.y)return;
  for(const b of batch.bodies)Body.translate(b,delta);
  for(const f of batch.balloons)Body.translate(f.orb,delta);
  for(const j of batch.joints)if(!j.bodyA){
   j.pointA.x+=delta.x;j.pointA.y+=delta.y
  }
  batch.offset=offset
 }
 pasteSelection(data,x,y){
  if(!data)return null;
  const batch=structuredClone(data);
  const {bodies,balloons,joints,links}=batch;
  const elapsed=this.t-data.t;
  // Contacts use part IDs as collision keys. Every paste needs a new set.
  function reset(b){
   for(const part of b.parts)part.id=Runtime.nextId();
   Sleeping.set(b,false);
   Body.setVelocity(b,{x:0,y:0});Body.setAngularVelocity(b,0);
   b.force.x=b.force.y=b.torque=0;
   b.positionImpulse.x=b.positionImpulse.y=0;
   b.constraintImpulse.x=b.constraintImpulse.y=b.constraintImpulse.angle=0;
   b.totalContacts=0
  }
  for(const b of bodies){
   reset(b);
   const o=b.art;
   o.flight=null;o.wallsHit=0;o.chain=null;
   o.laps=o.grabs=o.drops=o.rocketUntil=0;o.orbitTrack=o.liftTest=null;o.dropped=false;
   // A pasted fragment is an intentional part of a construction.
   if(o.chipAge!=null){delete o.chipAge;delete o.fade}
   if(b.label==='bomb')o.started=this.t;
   if(b.label==='rubber')this.countRubber();
   if(b.portalAt!=null)b.portalAt+=elapsed;
   for(const k of ['wetUntil','dryUntil','ready','nextDrip','dryAt','sticky','nextImpact','steamAt','biteAt','wakeUntil']){
    if(o[k]!=null)o[k]+=elapsed
   }
   if(o.charred)for(const [i,t] of o.charred)o.charred.set(i,t+elapsed);
   if(o.carbon)o.carbon.after+=elapsed;
   if(o.wicking)o.wicking+=elapsed;
   if(o.readyImpact)o.readyImpact+=elapsed;
   if(o.lastGlow!=null)o.lastGlow+=elapsed;
   for(let r=o.relax;r;r=r.next)r.at+=elapsed
  }
  for(const {orb,rope} of balloons){reset(orb);rope.id=Runtime.nextId()}
  for(const j of joints)j.id=Runtime.nextId();
  batch.offset={x:0,y:0};
  this.moveCopy(batch,this.copyOffset(data,x,y));
  for(const b of bodies)this.areas.edit(b,false);
  this.bodies.push(...bodies);if(this.liveBodies)for(const b of bodies)this.liveBodies.add(b);if(this.bodies.length===300)this.earn('overload');this.lab.joints.push(...joints);this.balloons.push(...balloons);
  for(const link of links){
   if(link.b.label==='slime'&&link.a.id>link.b.id)[link.a,link.b]=[link.b,link.a];
   this.links.set(link.a.id+':'+link.b.id,link)
  }
  this.engine.world.add([...bodies,...joints,...balloons.flatMap(f=>[f.orb,f.rope])]);
  return batch
 }
 // Store the graph as a unit so body references in ropes, portals and
 // compound parts still point at the same bodies after a test restore.
 snapshot(){
  const {t,w,h,bodies,balloons,particles,rings,gusts,links,count}=this;
  const {queue,joints}=this.lab;
  const snapshot=captureWorld({t,w,h,bodies,balloons,particles,rings,gusts,links,count,ashFx:this.ashFx,ashCarry:this.ashCarry,
   queue,joints,items:this.grains.items,pbd:this.pbd.items,sandRest:this.pbd.restState(),
   gravity:this.engine.gravity,clock:this.engine.timing.timestamp});
  snapshot.drops=this.water.snapshot();return snapshot
 }
 restore(state){
  this.clear();
  const {t,w,h,bodies,balloons,particles,rings,gusts,links,count}=state;
  if(this.w!==w||this.h!==h)this.setWalls(w,h);
  Object.assign(this,{t,w,h,bodies,balloons,particles,rings,gusts,links,count});
  if(this.liveBodies)for(const b of bodies)this.liveBodies.add(b);
  this.ashFx=state.ashFx||[];this.ashCarry=state.ashCarry||0;
  this.crop=new WeakMap();this.engine.timing.timestamp=state.clock;
  Object.assign(this.engine.gravity,state.gravity);
  this.lab.queue=state.queue;this.lab.joints=state.joints;
  this.water.restore(state.drops);this.pbd.items=state.pbd||state.items||[];
  if(state.pbd&&state.items&&state.items!==state.pbd)this.pbd.items.push(...state.items);
  this.pbd.restoreMaterials(this);
  this.pbd.restoreRest(this,state.sandRest);
  const items=[...bodies,...state.joints,...balloons.flatMap(f=>[f.orb,f.rope])];
  Runtime.reserveIds(items);this.engine.world.add(items)
 }
 // A jelly pocket stores real bodies, including live fuses and their settings.
 // Its contents travel with the jelly and can be pulled back out individually.
 unpack(b){
  if(!b.pocket)return;
  b.collisionFilter.mask=b.pocket.mask;
  delete b.pocket;Sleeping.set(b,false)
 }
 fits(j,b){
  const a=j.bounds,r=b.bounds;
  if(r.min.x>a.max.x||r.max.x<a.min.x||r.min.y>a.max.y||r.max.y<a.min.y)return false;
  const inside=p=>Contours.contains(j,p);
  if(!inside(b.position))return false;
  // Sample just inside the rim to allow a snug fit at a shared boundary.
  return b.vertices.every(v=>inside({x:v.x*.97+b.position.x*.03,y:v.y*.97+b.position.y*.03}))
 }
 carry(){
  if(this.areas.running&&!this.areas.jelly&&!this.areas.changed)return;
  for(const b of this.bodies){
   const f=b.pocket;if(!f)continue;
   const j=f.host;
   const pos=Shapes.world(j,f.x,f.y);
   Body.setAngle(b,j.angle+f.angle);Body.setPosition(b,pos);
   Body.setVelocity(b,j.velocity);Body.setAngularVelocity(b,j.angularVelocity);
   if(!this.fits(j,b))this.unpack(b)
  }
 }
 pack(){
  if(this.areas.running&&!this.areas.jelly&&!this.areas.changed)return;
  const hosts=this.bodies.filter(b=>b.label==='jelly');
  if(!hosts.length)return;
  for(const j of hosts){
   const contents=this.bodies.filter(b=>b.pocket?.host===j);
   for(const b of this.bodies){
    if(b.pocket||b.label==='jelly'||b.isStatic||b.isSensor||this.grab?.parts.some(p=>p.b===b))continue;
    if(!this.fits(j,b)||this.lab.joints.some(c=>c.bodyA===b||c.bodyB===b)||this.balloons.some(f=>f.owner===b))continue;
    if(contents.some(other=>Contours.firstDepth(b,other)))continue;
    b.pocket={host:j,...Shapes.local(j,b.position),angle:b.angle-j.angle,mask:b.collisionFilter.mask};
    b.collisionFilter.mask=0;contents.push(b);
    b.art.impact=null;j.art.impact=null;
    Body.setVelocity(b,j.velocity);Body.setAngularVelocity(b,j.angularVelocity)
   }
   if(!this.omnom&&new Set(contents.map(b=>b.label)).size>=3){
    this.omnom=true;this.notify('omnom')
   }
  }
 }
 remember150(selection){
  // The existing editor's paste rule already rejects this gesture.
  // Never apply it to simulation or to newly created fragments.
  if(this.grab)this.origin150=new Origin150(this,selection)
 }
 forget150(){
  if(this.origin150){this.origin150.detach();this.origin150=null}
 }
 rewind150(){
  const origin=this.origin150;if(!origin)return;
  this.forget150();this.grab=null;
  return origin.rewind()
 }
 clear(){
  this.forget150();
  for(const f of [...this.balloons])this.pop(f);
  this.blastTimes=[];this.fusions.length=0;this.lab.clear();this.links.clear();this.pbd.clear();this.water.clear();this.grab=this.finalSweep=null;
  for(const b of this.bodies){Shapes.releaseHeat(b);this.engine.world.remove(b)}
  Rigid.clear(this.engine);this.areas=this.engine.areas=new ActiveAreas(this);
  this.crop=new WeakMap();this.wakeGrid=null;this.barriers=new Shapes.ParticleWalls();this.buoyancy=new Buoyancy();
  this.rebounds.clear();this.fastBodies.clear();this.thermalOrder=this.burnSites=this.burnScratch=this.fireSources=null;
  this.ashFx.length=this.ashPool.length=this.ashCarry=this.ashVolume=0;
  this.liveBodies?.clear();this.bodies.length=this.particles.length=this.rings.length=this.gusts.length=0;this.launches.clear();this.count=0;
 }
 setWalls(w,h){
  for(const a of this.walls)this.engine.world.remove(a);
  const wall=(x,y,w,h)=>Bodies.rectangle(x,y,w,h,{isStatic:true,friction:.62});
  this.walls=[wall(w/2,h+100,w+400,200),wall(w/2,-100,w+400,200),wall(-100,h/2,200,h),wall(w+100,h/2,200,h)];
  this.engine.world.add(this.walls);
 }
 resize(w,h,size){
  this.setWalls(w,h);
  this.pbd.revision++;this.pbd.idle=false;
  for(const p of this.pbd.items){
   p.x*=w/this.w;p.y*=h/this.h;p.r*=size/this.size
  }
  for(const p of this.ashFx){p.x*=w/this.w;p.y*=h/this.h;p.r*=size/this.size;p.vx*=size/this.size;p.vy*=size/this.size}
  if(this.size)this.water.resize(w/this.w,h/this.h);
  for(const {orb} of this.balloons){
   const f=size/this.size;
   Body.scale(orb,f,f);
   Body.setPosition(orb,{x:orb.position.x*w/this.w,y:h-(this.h-orb.position.y)*f})
  }
  for(const b of this.bodies){
   const f=size/this.size,p=b.position;
   this.scaleSolid(b,f);
   Body.setPosition(b,{x:clamp(p.x*w/this.w,size/2,w-size/2),y:clamp(h-(this.h-p.y)*f,size/2,h-size/2)});
   Sleeping.set(b,false);
  }
  this.w=w;this.h=h;this.size=size;
 }
 pick(p){
  let top;
  for(let i=this.bodies.length-1;i>=0;i--){
   const b=this.bodies[i];
   if((!top||b.pocket)&&(b.label==='wood'&&b.art.mesh?.loops?
      Shapes.materialPick(b,p):Contours.contains(b,p))){
    if(b.pocket)return b;
    top=b
   }
  }
  return top
 }
 // Use the rotated shape, not the velocity-expanded broadphase bounds.
 contain(b,cull=false){
  let l=Infinity,r=-Infinity,t=Infinity,d=-Infinity;
  for(const v of b.vertices){
   l=Math.min(l,v.x);r=Math.max(r,v.x);t=Math.min(t,v.y);d=Math.max(d,v.y)
  }
  if(cull&&(l>=this.w||r<=0||t>=this.h||d<=0)){this.remove(b);return}
  const x=l<0?-l:r>this.w?this.w-r:0,y=t<0?-t:d>this.h?this.h-d:0;
  if(x||y){
   Body.translate(b,{x,y});
   const v=b.velocity;
   if(!cull&&b.label==='rubber'){
    if(v.x*x<0&&Math.abs(v.x)>this.size*.024)this.rebound(b,x>0?2:3);
    if(v.y*y<0&&Math.abs(v.y)>this.size*.024)this.rebound(b,y>0?1:0)
   }
   if(v.x*x<0||v.y*y<0)Body.setVelocity(b,{x:v.x*x<0?-v.x*b.restitution:v.x,y:v.y*y<0?-v.y*b.restitution:v.y})
  }
 }
 // Camera transforms change the walls too. Only intentional zoom can delete objects.
 expand(w,h,dx=(w-this.w)/2,dy=h-this.h,cull=false){
  if(w===this.w&&h===this.h&&!dx&&!dy)return;
  this.water.revision++;
  if(dx||dy){
   const marks=this.water.tints,span=(this.water.spacing||8)*1.7;
   this.water.tints=new Map();
   for(const m of marks.values()){
    m.x+=dx;m.y+=dy;
    if(m.x>=0&&m.x<=w&&m.y>=0&&m.y<=h)this.water.tints.set(Math.floor(m.x/span)+65536*Math.floor(m.y/span),m)
   }
  }
  this.lab.shift(dx,dy);this.setWalls(w,h);this.wakeStack();
  this.w=w;this.h=h;
  for(const b of [...this.bodies]){
   // Carry partial clipping through small trackpad/pinch events. Without
   // it a slow zoom would push every edge object along with the wall.
   const offset=cull&&this.crop.get(b);
   Body.translate(b,{x:dx+(offset?.x||0),y:dy+(offset?.y||0)});
   const {x,y}=b.position;
   this.contain(b,cull);
   if(cull)this.crop.set(b,{x:x-b.position.x,y:y-b.position.y})
  }
  for(const f of [...this.balloons]){
   const b=f.orb,r=b.circleRadius;
   Body.translate(b,{x:dx,y:dy});
   const {x,y}=b.position;
   if(cull&&(x+r<=0||x-r>=w||y+r<=0||y-r>=h))this.pop(f);
   else this.contain(b)
  }
  this.pbd.revision++;this.pbd.idle=false;
  for(const arr of [this.ashFx,this.particles,this.rings,this.gusts,this.water.drops,this.pbd.items]){
   let n=0;
   for(const p of arr){
    p.x+=dx;p.y+=dy;
    if(cull&&(p.x<0||p.x>w||p.y<0||p.y>h))continue;
    p.x=clamp(p.x,0,w);p.y=clamp(p.y,0,h);arr[n++]=p
   }
   arr.length=n
  }
  if(this.finalSweep){
   const g=this.finalSweep;g.x+=dx;g.fromX+=dx;g.lastX+=dx;g.y+=dy;g.fromY+=dy;g.lastY+=dy
  }
 }
 gravity(force,angle){
  const rad=angle*Math.PI/180,g=this.engine.gravity;
  const x=-Math.sin(rad)*force/10,y=Math.cos(rad)*force/10;
  // The UI reapplies the same gravity when restoring an undo snapshot.
  const changed=g.x!==x||g.y!==y;
  g.x=x;g.y=y;
  for(const b of this.bodies)if(changed||!this.pbd.sleepers.has(b))Sleeping.set(b,false)
 }
 // A single nail is a physical hinge. Sample along the tip's arc rather
 // than testing only the final angle, including when a pointer wraps at pi.
 swing(pin,angle){
  const b=pin.bodyB,pivot=pin.pointA;
  let radius=0;
  for(const p of b.vertices)radius=Math.max(radius,Math.hypot(p.x-pivot.x,p.y-pivot.y));
  const obstacles=this.bodies.filter(o=>o!==b&&!o.pocket&&!o.isSensor&&
   o.bounds.max.x>=pivot.x-radius&&o.bounds.min.x<=pivot.x+radius&&
   o.bounds.max.y>=pivot.y-radius&&o.bounds.min.y<=pivot.y+radius&&
   Runtime.canCollide(b.collisionFilter,o.collisionFilter));
  const depth=()=>{
   let max=0;
   for(const v of b.vertices)max=Math.max(max,-v.x,v.x-this.w,-v.y,v.y-this.h);
   for(let i=b.parts.length>1?1:0;i<b.parts.length;i++){
    for(const other of obstacles)max=Math.max(max,Contours.firstDepth(b.parts[i],other))
   }
   return max
  };
  const n=Math.max(1,Math.ceil(Math.abs(angle)*radius/(this.size*.055)));
  const step=angle/n;
  let previous=depth(),moved=0;
  for(let i=0;i<n;i++){
   Body.rotate(b,step,pivot);
   const next=depth();
   if(next>.05&&next>previous+1e-6){
    Body.rotate(b,-step,pivot);
    break
   }
   previous=next;moved+=step
  }
  this.lab.bind(pin,b);Body.setVelocity(b,{x:0,y:0});
  Body.setAngularVelocity(b,0);Sleeping.set(b,false);
  return Math.abs(moved-angle)<1e-6?clamp(moved,-.25,.25):0
 }
 // The handle and its exact support chain are ready on pointerdown. A
 // same-frame click never needs to mutate velocity, sleep or achievements.
 hold(b,p,group=[b],time,interactive=false){
  this.release();
  if(!interactive)this.finalSweep=null;
  if((b.isStatic&&!b.isSensor)||this.lab.nails(b).length)return;
  const all=Array.from(group),target={x:p.x,y:p.y};
  const index=all.indexOf(b);
  if(index>0)[all[0],all[index]]=[b,all[0]];
  const chosen=new Set(all);
  const parts=all.filter(a=>(!a.isStatic||a.isSensor)&&!this.lab.nails(a).length&&!chosen.has(a.pocket?.host)).map(b=>{
   if(!interactive)this.take150(b);
   return gripPart(b,p,target,this.pointer)
  });
  if(!parts.length)return;
  const waiting=wake150(this,parts,interactive,true);
  this.grab={parts,members:new Map(parts.map(p=>[p.b,p])),target,hit:{},pins:new Set(),
   x:p.x,y:p.y,fromX:p.x,fromY:p.y,vx:0,vy:0,last:time,pending:false,
   lastX:p.x,lastY:p.y,steps:1,goal:{},lastTravel:0,waiting};
  this.configureGrip(this.grab)
 }
 setFreeGrip(on){
  this.freeGrip=!!on;
  if(this.grab)this.configureGrip(this.grab)
 }
 configureGrip(g){
  const part=g.parts[0],b=part?.b;
  // Multiple selection is a shared translation. Sensors and pinned
  // objects keep their editor behaviour.
  g.swivel=!!(this.freeGrip&&g.parts.length===1&&!b.isSensor&&!b.isStatic);
  if(!b||g.parts.length!==1)return;
  const j=part.joint;
  if(j.angleB!==b.angle){
   const a=b.angle-j.angleB,c=Math.cos(a),s=Math.sin(a),q=j.pointB,x=q.x;
   q.x=x*c-q.y*s;q.y=x*s+q.y*c;
   part.dx=-q.x;part.dy=-q.y;j.angleB=b.angle
  }
  part.angle=b.angle;
  j.angularStiffness=g.swivel?0:this.pointer.angularStiffness;
  gripSize(part)
 }
 take150(b){
  this.unpack(b);Sleeping.set(b,false);
  Body.setAngularVelocity(b,0);Body.setVelocity(b,{x:0,y:0});
  const o=b.art;
  o.thrown=false;
  o.laps=o.rocketUntil=0;o.liftTest=o.orbitTrack=null;
  if(b.label==='stone'){o.grabY=b.position.y;o.dropped=false}
  o.grabs=(o.grabs||0)+1;if(o.grabs>=30)this.earn('hands');
  o.flight=null;o.wallsHit=0
 }
 startHold150(){
  const g=this.grab;if(!g?.waiting)return;
  this.finalSweep=null;
  for(const {b} of g.parts){
   this.origin150?.remember(b);
   this.take150(b)
  }
  for(const b of g.waiting){
   this.origin150?.waking(b);
   Sleeping.set(b,false)
  }
  g.waiting=null
 }
 rebindGrip(g,part,piece,mark){
  const i=g.parts.indexOf(part);
  g.members.delete(part.b);
  if(!piece||piece.isStatic||this.lab.nails(piece).length){
   g.parts.splice(i,1);
   if(!g.parts.length){
    if(this.grab===g)this.grab=null;
    if(this.finalSweep===g)this.finalSweep=null
   }
   return
  }
  g.parts[i]=gripPart(piece,mark,g.target,this.pointer);
  g.members.set(piece,g.parts[i]);this.configureGrip(g)
 }
 // Restrict only the requested translation, never move a neighbour.
 // Static contours get a hard stop, moving ones a finite contact interval.
 // A second sweep covers a change of direction along an oblique wall.
 guide(g,edit=false,goal=g){
  const config=this.pointer,hit=g.hit,pins=g.pins,plan=goal===g&&!edit;
  // A rotated tool has different extents and its material anchor moves
  // with it. Refresh even between two CCD slices of the same tick.
  if(g.swivel&&g.parts.length){
   const part=g.parts[0],b=part.b;
   if(part.joint.angleB!==b.angle)this.configureGrip(g);
   if(part.angle!==b.angle&&part.mesh===b.art.mesh&&part.scale===b.art.s){
    gripSize(part);part.angle=b.angle
   }
  }
  pins.clear();
  for(const j of this.lab.joints)if(!j.bodyA)pins.add(j.bodyB);
  let left=-Infinity,right=Infinity,top=-Infinity,bottom=Infinity;
  for(const part of g.parts){
   const b=part.b;
   if(part.scale!==b.art.s){
    const k=b.art.s/part.scale;
    part.joint.pointB.x=-(part.dx*=k);part.joint.pointB.y=-(part.dy*=k);
    gripSize(part)
   }else if(part.mesh!==b.art.mesh){
    Shapes.followHandle(part);gripSize(part)
   }
   const {ex,ey}=part,dx=part.dx+part.offsetX,dy=part.dy+part.offsetY;
   left=Math.max(left,ex-dx);right=Math.min(right,this.w-ex-dx);
   top=Math.max(top,ey-dy);bottom=Math.min(bottom,this.h-ey-dy)
  }
  const lead=g.parts[0];
  g.fromX=lead.b.position.x-lead.dx;g.fromY=lead.b.position.y-lead.dy;
  let dx=clamp(goal.x,left,right)-g.fromX,dy=clamp(goal.y,top,bottom)-g.fromY;
  if(goal.x>right||goal.x<left)g.vx=0;
  if(goal.y>bottom||goal.y<top)g.vy=0;
  const step=Math.min(1,this.size*config.correction/(Math.hypot(dx,dy)||1));
  if(!edit){dx*=step;dy*=step}
  let x=0,y=0;
  g.gravity=this.engine.gravity;
  // A sealed slot can't release pressure sideways. Check its two
  // shoulders against real fixed contours only, not the pile behind it.
  const length=Math.hypot(dx,dy),ux=length?dx/length:0,uy=length?dy/length:0;
  // The shoulder scan and first guide pass can ask for precisely the
  // same fixed-wall sweep. Reuse only within this call and vector.
  const stops=g.stops159??=new Map();
  stops.clear();
  const testX=dx,testY=dy;
  let sealed=false,stop=false;
  if(length&&!edit){
   const a=lead.b,r=this.size*.1;
   let low=Math.abs(uy)>.8?g.fromX-left<r:g.fromY-top<r;
   let high=Math.abs(uy)>.8?right-g.fromX<r:bottom-g.fromY<r;
   const box=a.bounds;
   for(const b of this.bodies){
    if(!(b.isStatic||pins.has(b))||b.isSensor||g.members.has(b)||
       !Runtime.canCollide(a.collisionFilter,b.collisionFilter))continue;
    const min=b.bounds.min,max=b.bounds.max;
    if(min.x>box.max.x+Math.max(r,dx)||max.x<box.min.x+Math.min(-r,dx)||
       min.y>box.max.y+Math.max(r,dy)||max.y<box.min.y+Math.min(-r,dy))continue;
    hit.t=1;Contours.sweep(a,b,0,0,dx,dy,hit,this.engine.detector.contours);
    const cache=g.stopPool159??=[];
    const row=cache[stops.size]??={};
    row.t=hit.t;row.x=hit.x;row.y=hit.y;
    stops.set(b,row);
    if(hit.t<1&&ux*hit.x+uy*hit.y<-.95)stop=true;
    if(!low||!high){
     const x=Math.abs(uy)>.8?r:0,y=x?0:r;
     if(!low){
      hit.t=1;Contours.sweep(a,b,0,0,-x,-y,hit,this.engine.detector.contours);
      low=hit.t<1
     }
     if(!high){
      hit.t=1;Contours.sweep(a,b,0,0,x,y,hit,this.engine.detector.contours);
      high=hit.t<1
     }
    }
    sealed=low&&high;
    hit.body=null
   }
  }
  g.sealed=sealed;
  const wasBlocked=g.safe;
  g.safe=false;
  let slide=false;
  // Measure the grip spring and pressure relief in units of the held
  // chip. A whole-block dead band could swallow most of a small shard.
  g.span=g.parts.length===1&&lead.b.art.charPiece?
   clamp(Math.sqrt(lead.b.area),this.size*.1,this.size):this.size;
  // Test distant fixed stops on the original stroke, then bound only
  // the catch-up left by a blocked tick. A fresh free flick stays exact.
  let chase=false;
  if(plan){
   // Pay off old error gradually, but keep up with *new* pointer motion.
   const fresh=g.pending?Math.max(0,ux*(g.x-g.lastX)+uy*(g.y-g.lastY)):0;
   const catchUp=Math.max(config.catchUp*this.size,fresh+this.size*.15);
   chase=g.limited&&!wasBlocked&&length>catchUp;
   if(chase){dx=ux*catchUp;dy=uy*catchUp}
   g.travel=Math.hypot(dx,dy);g.clear=g.travel;g.pitch=this.size*config.contactStep;
   g.planX=dx;g.planY=dy;
   // An isolated cursor jump may be a dropped input frame. Only sustain
   // the higher contact speed while receiving motion in this direction.
   g.budget=clamp(Math.min(g.lastTravel,fresh)+this.size*.4,this.size*config.initialPush,this.size*config.maxPush);
   // Keep the correction steady through the end of a flick, and fade
   // it back to the standard spring as pressure subsides.
   g.drive=Math.max((g.drive||0)*.90,clamp((fresh/this.size-.08)*3,0,1));
   g.lastTravel=fresh;
   g.lastX=g.x;g.lastY=g.y
  }
  g.limited=chase||step<1;g.touch=false;g.thinStop=false;g.speed=this.size*config.impact;
  // Continue short strokes through an established compound contact.
  // Never use the width of one interior triangle as a speed limit.
  // Long sweeps, fresh approaches and all immovable stops still use CCD.
  const short=!edit&&!stop&&!sealed&&length<this.size*.2&&g.parts.some(p=>p.b.parts.length>1);
  if(short){
   for(const pair of this.engine.pairs.list){
    if(!pair.isActive||pair.isSensor)continue;
    const {parentA:a,parentB:b}=pair.collision;
    g.members.get(a)?.contacts.add(b);
    g.members.get(b)?.contacts.add(a)
   }
  }
  for(let pass=0;pass<=config.slides&&(Math.abs(dx)+Math.abs(dy))>1e-7;pass++){
   let limit=1,nx=0,ny=0,hard=false;
   for(const {b:a,contacts} of g.parts){
    if(a.isSensor)continue;
    const min=a.bounds.min,max=a.bounds.max;
    const l=min.x+x+Math.min(0,dx),r=max.x+x+Math.max(0,dx);
    const top=min.y+y+Math.min(0,dy),bottom=max.y+y+Math.max(0,dy);
    for(const b of this.bodies){
     if(b.bounds.max.x<l||b.bounds.min.x>r||b.bounds.max.y<top||b.bounds.min.y>bottom||
        b.isSensor||b.pocket||b.art.broken||g.members.has(b))continue;
     const fixed=b.isStatic||pins.has(b);
     if(edit&&!fixed||b.label==='jelly'&&a.label!=='jelly'||a.label==='plastic'&&b.label==='plastic')continue;
     if(!Runtime.canCollide(a.collisionFilter,b.collisionFilter))continue;
     if(short&&!fixed&&contacts.has(b)&&length<.2*Math.min(
       a.art.s*Math.min(a.art.width,a.art.height),b.art.s*Math.min(b.art.width,b.art.height))){
      g.touch=true;continue
     }
     const prior=fixed&&!pass&&a===lead.b&&dx===testX&&dy===testY&&stops.get(b);
     if(prior){
      hit.t=prior.t;hit.x=prior.x;hit.y=prior.y
     }else{
      hit.t=limit;
      Contours.sweep(a,b,x,y,dx,dy,hit,this.engine.detector.contours)
     }
     hit.body=null;
     if(hit.t>=limit)continue;
     let t=hit.t,slideFace=fixed;
     if(!fixed){
      // Resolve the approach on the outside of a compact compound,
      // only if a real piece was hit. Hulls cannot fill empty space.
      const compound=a.parts.length>1||b.parts.length>1;
      const solid=compound&&Contours.compact(a)&&Contours.compact(b);
      const entry=hit.t;
      if(solid){
       hit.t=limit;Contours.sweepPart(a,b,x,y,dx,dy,hit);
       hit.body=null;
       if(hit.t>=limit)continue;
       t=Math.max(entry,hit.t)
      }
      const speed=-(hit.x*dx+hit.y*dy);
      if(speed<=1e-7)continue;
      g.touch=true;
      const aligned=-(ux*hit.x+uy*hit.y)>.96;
      const clearance=hit.x<-.96?this.w-b.bounds.max.x:hit.x>.96?b.bounds.min.x:
       hit.y<-.96?this.h-b.bounds.max.y:hit.y>.96?b.bounds.min.y:Infinity;
      const span=Math.min(this.size,hit.width*.5);
      const trapped=aligned&&(stop||sealed||clearance<span*.15);
      const travel=-(hit.x*b.velocity.x+hit.y*b.velocity.y)/g.steps;
      let room;
      if(trapped){
       room=Math.max(0,span*.05-hit.overlap);
       g.safe=true;
       slideFace=!stop&&!sealed&&speed<.999*Math.hypot(dx,dy)
      }else{
       // A chip with a 1px facet must not limit a 60px block to 1px/tick.
       // Use the two projected radii, account for existing compression
       // and follow the normal velocity of a yielding thin obstacle.
       // A short stroke between large concave pieces still gets the
       // exact sweep and room limit below. An interior facet is not
       // the thickness of either object and must not split world time.
       const seam=short&&compound&&!solid&&length<.2*Math.min(
        a.art.s*Math.min(a.art.width,a.art.height),b.art.s*Math.min(b.art.width,b.art.height));
       if(plan&&pass===0&&!seam&&speed>.14*span){
        g.clear=Math.min(g.clear,entry*g.travel);
        g.pitch=Math.min(g.pitch,span*config.contactStep)
       }
       const thin=hit.span<span*.68||compound;
       if(thin){
        const compression=compound&&!solid ? .49 : .78;
        room=Math.max(0,compression*span-hit.overlap+clamp(travel,-span*.15,span*1.35))
       }else room=config.penetration*span+clamp(travel*.8,0,span*.26);
       // Do not advance to the far side of the separating plane when
       // the previous slice has already used some of the clearance.
       if(g.steps>1)room=Math.min(room,Math.max(0,span*.86-hit.overlap+clamp(travel,-span*.42,span*.35)));
       // A broad handle touching a small convex body used to be
       // permitted to advance by more than that body's entire diameter.
       // Advance with a yielding face; bound compression by its thickness.
       if(a.parts.length<=2&&b.parts.length<=2&&hit.span<span*.7&&hit.span>0){
        const width=hit.span;
        const follow=clamp(travel,-.2*width,.5*width);
        const roomAtFace=Math.max(0,width*.16-hit.overlap+follow);
        if(roomAtFace<room&&t+roomAtFace/speed<limit)g.thinStop=true;
        room=Math.min(room,roomAtFace)
       }
       if(clearance<span&&aligned)room=Math.min(room,Math.max(0,clearance-hit.overlap+span*.035));
       // A floor contact must not discard the entire tangent stroke.
       if(!room&&!aligned)slideFace=true
      }
      t+=room/speed;
      if(compound&&!solid){
       const length=Math.hypot(dx,dy);
       const ahead=(dx*b.velocity.x+dy*b.velocity.y)/(length*g.steps);
       const approach=Math.min(span,.5*(a.art.s*Math.min(a.art.width,a.art.height)+
        b.art.s*Math.min(b.art.width,b.art.height)));
       t=Math.min(t,entry+(.36*approach+Math.max(0,ahead))/length)
      }
      if(t>=limit)continue
     }
     limit=t;nx=hit.x;ny=hit.y;hard=slideFace
    }
   }
   x+=dx*limit;y+=dy*limit;
   if(limit>=1)break;
   g.limited=true;
   // Slide along a blocked face only. Free neighbours still yield.
   if(!hard)break;
   const normal=nx*dx+ny*dy;
   dx=(dx-nx*normal)*(1-limit);dy=(dy-ny*normal)*(1-limit);
   dx=clamp(dx,left-g.fromX-x,right-g.fromX-x);
   dy=clamp(dy,top-g.fromY-y,bottom-g.fromY-y);
   g.safe=true;slide=true;
   const inward=Math.min(0,g.vx*nx+g.vy*ny);
   g.vx-=nx*inward;g.vy-=ny*inward
  }
  // Sliding can produce two clear legs with an obstructed diagonal.
  // The actual joint travels the chord, so validate that chord once.
  if(slide&&!edit&&x&&y){
   hit.t=1;
   for(const {b:a} of g.parts){
    if(a.isSensor)continue;
    for(const b of this.bodies){
     if(!(b.isStatic||pins.has(b))||b.isSensor||g.members.has(b)||
        !Runtime.canCollide(a.collisionFilter,b.collisionFilter))continue;
     Contours.sweep(a,b,0,0,x,y,hit,this.engine.detector.contours)
    }
   }
   hit.body=null;x*=hit.t;y*=hit.t
  }
  if(short)for(const part of g.parts)part.contacts.clear();
  g.target.x=g.fromX+x;g.target.y=g.fromY+y;
  if(this.barriers.list.length&&!edit)this.barriers.limit(this,g);
  g.particleStop=g.target.x!==g.fromX+x||g.target.y!==g.fromY+y;
  for(const part of g.parts)if(edit||part.b.isSensor)
   Body.setPosition(part.b,{x:g.target.x+part.dx,y:g.target.y+part.dy})
 }
 move(p,time){
  const g=this.grab;if(!g)return;
  let ux=p.x-g.x,uy=p.y-g.y;
  if(!ux&&!uy)return;
  this.startHold150();

  if(g.limited&&!g.pending){
   ux=clamp(ux,Math.min(0,p.x-g.fromX),Math.max(0,p.x-g.fromX));
   uy=clamp(uy,Math.min(0,p.y-g.fromY),Math.max(0,p.y-g.fromY))
  }
  // Accumulate short samples in one velocity estimate. Mouse reports
  // under 1 ms must neither lose distance nor multiply the launch speed.
  time??=(g.last??0)+16;
  const elapsed=Math.max(0,time-(g.last??time-16));
  const fresh=!g.sample||elapsed>=60||g.vx*ux+g.vy*uy<0;
  if(fresh||!g.window){
   g.sampleX=0;g.sampleY=0;g.window=0;
   g.baseX=g.vx;g.baseY=g.vy;g.fresh=fresh
  }
  g.sampleX+=ux;g.sampleY+=uy;g.window+=elapsed;
  const mix=g.fresh?1:1-Math.exp(-g.window/10);
  const rate=1000*dt/Math.max(4,g.window);
  g.vx=g.baseX+(rate*g.sampleX-g.baseX)*mix;
  g.vy=g.baseY+(rate*g.sampleY-g.baseY)*mix;
  if(g.window>=4)g.window=0;
  g.sample=g.pending=true;
  g.x=p.x;g.y=p.y;g.last=time;
  if(this.paused){
   // With the clock stopped, only the held group, pockets and their
   // balloons can move. Do not retain particle or fluid channels here.
   const origin=this.origin150;
   if(origin&&!origin.order){
    for(const b of this.bodies)if(b.pocket)origin.remember(b);
    for(const f of this.balloons)if(g.members.has(f.owner))origin.remember(f.orb)
   }
   this.guide(g,true);this.carry();
   for(const f of this.balloons)if(g.members.has(f.owner)){
    Body.translate(f.orb,{x:g.target.x-g.fromX,y:g.target.y-g.fromY});this.contain(f.orb)
   }
   g.pending=false;g.lastX=g.x;g.lastY=g.y;g.lastTravel=0
  }
 }
 // A thin thrown piece can cross a thin wall in one tick. Only subdivide
 // when its swept bounds approach another solid. Timers, grains and
 // liquids still advance once, regardless of the number of solver steps.
 flightSteps(){
  let steps=1;
  const seeds=this.fastBodies,g=this.grab||this.finalSweep;
  seeds.clear();
  // Fluid forces and linked objects can couple distant bodies. Both
  // ends of any fibre or joint always stay on the fine clock.
  const links=this.engine.world.constraints;
  // Loose ash is coupled before/after the rigid tick. With no supported
  // sleepers it needs no intermediate solve on unrelated remote piles.
  const tune=root.__K144,localAsh=(tune?.stages??7)>=6&&!tune?.no6&&this.bodies.some(b=>b.art.charPiece);
  const ashOnly=(localAsh||g?.parts[0]?.b.art.charPiece)&&!this.pbd.sleepers.size&&this.pbd.items.every(p=>p.cinder);
  const local=!this.links.size&&!this.balloons.length&&
   !this.water.drops.length&&(!this.pbd.items.length||ashOnly)&&this.engine.timing.timeScale===1&&
   !this.engine.events.beforeSolve?.length;
  this.localSteps=local;
  for(const a of this.areas.movers()){
   if(a.isSensor||a.isStatic||a.pocket||a.isSleeping||(this.grab||this.finalSweep)?.members.has(a))continue;
   const span=a.art.s*Math.min(a.art.width,a.art.height);
   const v=a.velocity;
   const speed=Math.max(Math.abs(v.x),Math.abs(v.y));
   if((!a.art.thrown&&span>this.size*.4)||speed<span*.48||speed<this.size*.03)continue;
   for(const b of this.bodies){
    if(a===b||b.isSensor||b.pocket)continue;
    const dx=v.x-b.velocity.x,dy=v.y-b.velocity.y;
    if(a.bounds.max.x+Math.max(0,dx)<b.bounds.min.x||a.bounds.min.x+Math.min(0,dx)>b.bounds.max.x||
       a.bounds.max.y+Math.max(0,dy)<b.bounds.min.y||a.bounds.min.y+Math.min(0,dy)>b.bounds.max.y)continue;
    const n=Math.min(a.art.thrown?16:10,Math.ceil(Math.hypot(dx,dy)/((a.art.thrown?.44:.55)*span)));
    // A hit can only raise the step count or add island seeds.
    // Once both are covered another flight SAT has no possible effect.
    if(n<=1||n<=steps&&(!local||seeds.has(a)&&(b.isStatic||seeds.has(b)))||
       !Runtime.canCollide(a.collisionFilter,b.collisionFilter))continue;
    if(a.art.thrown){
     // A fast throw can cross even a full block. Verify the actual
     // swept parts before splitting time for the rest of the world.
     const work=this.engine.detector.contours,hit=work.flight;
     hit.t=1;
     Contours.sweep(a,b,0,0,dx,dy,hit,work,true);
     hit.body=null;
     if(hit.t===1)continue
    }else if(local&&!g?.members.has(b)&&
     !(links.length&&links.some(j=>j.bodyA===a||j.bodyB===a||j.bodyA===b||j.bodyB===b))){
     if(Contours.missesFlight(a,b,dx,dy,this.engine.gravity))continue
    }else if(b.isStatic&&b.parts.length>2&&!this.grab&&!this.finalSweep&&
             !this.lab.joints.length&&!this.balloons.length&&!this.water.drops.length&&!this.links.size&&
             Contours.clearFlight(a,b,dx,dy,this.engine))continue;
    if(local){seeds.add(a);if(!b.isStatic)seeds.add(b)}
    steps=Math.max(steps,n);
    if(steps>=16&&!local)return 16
   }
  }
  return steps
 }
 startSlices(steps,g,dx,dy,drive=1){
  if(steps>1&&this.localSteps&&this.bodies.length>2){
   for(const j of this.engine.world.constraints){
    if(j.bodyA)this.fastBodies.add(j.bodyA);
    if(j.bodyB)this.fastBodies.add(j.bodyB)
   }
   Rigid.partition(this.engine,this.fastBodies,g,dx,dy,steps,drive)
  }
  this.fastBodies.clear();
  this.lastSubsteps=this.flightRate=steps
 }
 // Even a stationary handle can be crossed by an incoming body. Use the
 // relative sweep against real convex parts, including off-axis approaches.
 // No hit means no extra work for the solver, even on a long empty stroke.
 incomingSteps(g){
  let steps=1;
  const hit=g.hit;
  for(const {b:a} of g.parts){
   if(a.isSensor)continue;
   for(const b of this.bodies){
    if(b.isStatic||b.isSleeping||b.isSensor||b.pocket||b.art.broken||g.members.has(b)||g.pins.has(b)||
       b.label==='jelly'&&a.label!=='jelly'||a.label==='plastic'&&b.label==='plastic')continue;
    const vx=b.velocity.x,vy=b.velocity.y;
    if(Math.abs(vx)+Math.abs(vy)<this.size*.08)continue;
    const dx=g.planX-vx,dy=g.planY-vy;
    if(a.bounds.max.x+Math.max(0,dx)<b.bounds.min.x||a.bounds.min.x+Math.min(0,dx)>b.bounds.max.x||
       a.bounds.max.y+Math.max(0,dy)<b.bounds.min.y||a.bounds.min.y+Math.min(0,dy)>b.bounds.max.y||
       !Runtime.canCollide(a.collisionFilter,b.collisionFilter))continue;
    hit.t=1;
    Contours.sweep(a,b,0,0,dx,dy,hit,this.engine.detector.contours);
    hit.body=null;
    if(hit.t>=1)continue;
    const speed=vx*hit.x+vy*hit.y;
    if(speed<=this.size*.08)continue;
    const span=Math.min(this.size,hit.width*.5);
    const distance=Math.max(0,-(g.planX*hit.x+g.planY*hit.y));
    const closing=speed+Math.min(distance,g.budget);
    if(closing<=span*.43)continue;
    g.clear=0;
    steps=Math.max(steps,Math.min(16,Math.ceil(closing/(span*.43))));
    if(steps===16)return steps
   }
  }
  return steps
 }
 integrate(){
  const g=this.grab||this.finalSweep;
  this.water.motion.clear();
  if(!g){
   this.buoyancy.prepare(this);
   const n=this.flightSteps();
   this.startSlices(n,null,0,0);
   try{
    for(let i=0;i<n;i++)Rigid.step(this.engine,1000*dt/n)
   }finally{
    if(this.engine.local)Rigid.finishLocal(this.engine);
    this.flightRate=1
   }
   return
  }
  if(!root.__K144?.undo5&&Shapes.refineSupport(this,g))g.refined=true;
  this.guide(g);
  const x0=g.fromX,y0=g.fromY;
  // The initial sweep finds the unobstructed prefix. Only subdivide the
  // remainder, rechecking live contours after each pressure response.
  // Particle barriers, sensors and fixed stops already own a limited target.
  // Even one grain anywhere in the world registers every thin shard
  // as a particle wall. Only a real grain stop should cancel its slices.
  const projected=g.safe||g.sealed||g.particleStop||g.parts.some(p=>p.b.isSensor||
   !p.b.art.charPiece&&this.barriers.list.includes(p.b));
  const incoming=projected?1:this.incomingSteps(g);
  const budget=Math.min(g.travel-g.clear,g.budget);
  // An unloaded path still needs full CCD. When a smaller solid
  // actually blocks the joint, use the *verified* target if it fits
  // one safe slice. Incoming impacts, flight and refinement still vote.
  const reachable=Math.hypot(g.target.x-x0,g.target.y-y0);
  const blocked=g.limited&&g.touch&&(reachable<1e-7||
    g.thinStop&&reachable<=g.pitch&&g.parts.length===1);
  const split=!projected&&(incoming>1||!blocked&&budget>g.pitch);
  const amount=split&&g.travel?(g.clear+budget)/g.travel:1;
  const dx=split?g.planX*amount:g.target.x-x0,dy=split?g.planY*amount:g.target.y-y0;
  if(this.water.drops.length){
   const k=Math.min(1,this.size*.32/(Math.hypot(dx,dy)||1));
   for(const {b} of g.parts)this.water.motion.set(b,{x:dx*k,y:dy*k})
  }
  this.buoyancy.prepare(this);
  const drive=Math.max(incoming,split?Math.min(9,Math.ceil(budget/g.pitch)):1);
  const steps=Math.max(this.flightSteps(),drive,g.refined&&g.touch?3:1);
  this.startSlices(steps,g,dx,dy,drive);
  for(const part of g.parts){
   const b=part.b;
   part.mask=b.collisionFilter.mask;
   if(b.label!=='jelly')b.collisionFilter.mask&=~2
  }
  try{
   if(split){
    const goal=g.goal;
    g.steps=steps;
    // A sub-target is internal. Keep the outer handle velocity, elapsed
    // time and full displacement for one plough pass and one release.
    let limited=amount<1||g.travel<Math.hypot(g.x-x0,g.y-y0)-1e-6;
    for(let i=1;i<=steps;i++){
     if(g.parts.length){
      const f=(g.clear+budget*i/steps)/(g.clear+budget||1);
      goal.x=x0+dx*f;goal.y=y0+dy*f;
      this.guide(g,false,goal);
      limited||=g.limited
     }
     Rigid.step(this.engine,1000*dt/steps,g.parts.length?g:null)
    }
    g.limited=limited
   }else for(let i=0;i<steps;i++)Rigid.step(this.engine,1000*dt/steps,g)
  }finally{
   if(this.engine.local)Rigid.finishLocal(this.engine);
   g.fromX=x0;g.fromY=y0;g.steps=1;
   this.flightRate=1;
   for(const part of g.parts)part.b.collisionFilter.mask=part.mask
  }
  g.pending=false;g.pins.clear();
  if(!g.parts.length)return;
  const lead=g.parts[0],x=lead.b.position.x-lead.dx,y=lead.b.position.y-lead.dy;
  // Do not store a throw into a hard stop, including a compressed row.
  if(g.limited&&g.safe){
   g.window=0;
   g.vx=clamp(g.vx,Math.min(0,x-g.fromX),Math.max(0,x-g.fromX));
   g.vy=clamp(g.vy,Math.min(0,y-g.fromY),Math.max(0,y-g.fromY))
  }
  const system=this.pbd;
  if(system.items.length){
   const start=this.profile&&performance.now();
   for(const {b} of g.parts){
    // Grains already receive the actual stroke. A velocity-padded
    // broad-phase box would sweep the same grains twice.
    const {min,max}=b.bounds;
    min.x=min.y=Infinity;max.x=max.y=-Infinity;
    for(const v of b.vertices){
     min.x=Math.min(min.x,v.x);min.y=Math.min(min.y,v.y);
     max.x=Math.max(max.x,v.x);max.y=Math.max(max.y,v.y)
    }
    if(!this.barriers.list.includes(b))system.plow(this,b,x-g.fromX,y-g.fromY)
   }
   if(this.profile){
    const elapsed=performance.now()-start;
    this.profile.pbd+=elapsed;
    if(this.profile.sand)this.profile.sand.hand+=elapsed
   }
  }
  g.fromX=x;g.fromY=y;
  if(g===this.finalSweep){
   this.finalSweep=null;this.throwGroup(g,g.throwScale)
  }
 }
 throwGroup(g,k){
  for(const {b} of g.parts){
   if(b.isStatic||b.pocket)continue;
   if(!g.swivel){
    Body.setAngularVelocity(b,0);
    Body.setVelocity(b,{x:g.vx*k,y:g.vy*k})
   }else if(this.paused){
    Body.setAngularVelocity(b,0);Body.setVelocity(b,{x:0,y:0})
   }
   // The free joint already produced the centre velocity and spin.
   // Replacing either with mouse speed loses pendulum motion on release.
   b.art.thrown=b.speed>this.size*.38
  }
 }
 release(time=Infinity){
  this.forget150();
  if(this.grab?.waiting){this.grab=null;return}
  const g=this.grab;if(!g)return;
  const speed=Math.hypot(g.vx,g.vy);
  // Keep the measured speed for normal throws. Soften extreme flicks,
  // keeping thin blades within the collision step budget.
  let limit=this.size*3.25;
  for(const {b} of g.parts)limit=Math.min(limit,7*b.art.s*Math.min(b.art.width,b.art.height));
  const knee=Math.min(this.size,limit*.5),extra=Math.max(0,speed-knee);
  const launch=extra?knee+extra/(1+extra/(limit-knee)):speed;
  const age=time-(g.last??time);
  const k=this.paused||!Number.isFinite(time)||!speed?0:launch/speed*clamp((85-age)/53,0,1);
  for(const {b} of g.parts){
   if(this.experiment&&g.vy*k<-this.size*.05)b.art.tossUntil=this.t+2;
   if(b.label==='stone'&&b.art.grabY-b.position.y>this.size*.65)b.art.dropped=true;
   if(b.label==='brick'&&speed*k>this.size*.05)b.art.flight={hits:0,slow:0}
  }
  this.grab=null;
  this.pack();
  g.parts=g.parts.filter(part=>!part.b.pocket);
  if(!g.parts.length)return;
  g.members=new Map(g.parts.map(p=>[p.b,p]));
  if(!this.paused&&Number.isFinite(time)&&g.pending){
   // A flick can end before the next simulation frame.
   g.throwScale=k;this.finalSweep=g
  }else this.throwGroup(g,k)
 }
 particle(x,y,vx,vy,r,life,type){
  const p={x,y,vx,vy,r,life,total:life,type};
  if(type==='flame'){
   p.phase=0;p.curl=0;p.dx=vx;p.dy=vy;p.sx=0;p.sy=0;p.width=r
  }
  this.particles.push(p);
 }
 flame(x,y,n=6,spread=.14,secondary=false,source=null,burn=0){
  const s=this.size,g=this.engine.gravity,mag=Math.hypot(g.x,g.y);
  const ux=mag?-g.x/mag:0,uy=mag?-g.y/mag:0;
  // Rigid bodies store displacement per 60 Hz tick. The air field uses
  // pixels per second. Take the velocity at the emitting point, not the COM.
  const sx=source?60*(source.velocity.x-source.angularVelocity*(y-source.position.y)):0;
  const sy=source?60*(source.velocity.y+source.angularVelocity*(x-source.position.x)):0;
  for(let i=0;i<n;i++){
   const t=rand(0,6.283),r=rand(.02,spread)*s,k=(secondary?rand(.21,.88):rand(.3,1.55))*s;
   const lift=(secondary?rand(.36,1.18):.64)*s,rx=Math.cos(t),ry=Math.sin(t);
   const vx=.36*sx+rx*k+ux*lift,vy=.36*sy+ry*k+uy*lift;
   this.particle(x+rx*r,y+ry*r,vx,vy,s*(secondary?.122:rand(.14,.265)),secondary?rand(.31,.59):rand(.38,.9),'flame');
   const f=this.particles.at(-1);
   f.weakAt=secondary?f.life+1:f.life-(n>=6?.245:.14);
   f.flux=secondary?.01:.011;f.phase=t;f.curl=(source?.angularVelocity||0)*60;
   f.sx=sx;f.sy=sy;f.dx=vx-sx;f.dy=vy-sy;
   // Reveal growing seams behind the fire. Cooling the visual plume
   // does not change the radius, flux or lifetime used for heat transfer.
   const taper=clamp(burn*1.1,0,1);
   f.width=s*(.166+.048*Math.sin(t*7))*(1-.49*taper);
   f.intensity=secondary?.89-.53*taper:1
  }
 }
 heatAt(x,y,reach,power,weak=false,targets=this.bodies){
  for(let b of targets){
   const o=b.art;if(b.isSensor||o.charring||o.brittle||o.fire&&weak)continue;
   if(o.mesh){
    if(x<b.bounds.min.x-reach||x>b.bounds.max.x+reach||y<b.bounds.min.y-reach||y>b.bounds.max.y+reach)continue;
    if(!Shapes.reaches(b,{x,y},reach))continue
   }else if((b.position.x-x)**2+(b.position.y-y)**2>(o.s*.55+reach)**2)continue;
   if(o.kind==='wood'||o.kind==='coal'){
    if(!weak&&o.kind==='wood'&&!this.underwater&&this.buoyancy.forces.some(f=>f.b===b&&f.inWater&&f.wet.area>=b.area*.99))this.earn('underwater');
    if(!(o.wetUntil>this.t))Shapes.warmFuel(b,{x,y},power*(weak?3.78:42),weak?.36:1);
    continue
   }
   if(o.kind!=='iron')o.input=Math.min(1,(o.input||0)+power*14);
   if(o.kind==='iron'){
    Shapes.thermalContact(b,{x,y},power*14);
    if(!weak)o.torch=Shapes.local(b,{x,y});
    // Store the flame centroid in the rotating local coordinates of the plate.
    const u=(x-b.position.x)/o.s,v=(y-b.position.y)/o.s;
    const co=Math.cos(b.angle),si=Math.sin(b.angle);
    const weight=power/(1+Math.hypot(u,v));
    o.fluxX=(o.fluxX||0)+(co*u+si*v)*weight;
    o.fluxY=(o.fluxY||0)+(co*v-si*u)*weight;
    o.flux=(o.flux||0)+weight
   }

  }
 }
 // Heat is normalised. Cap the energy per tick so a dense brush cannot
 // melt a block instantly. Heat exchanged at rest also works for sleeping pairs.
 transferHeat(){
  for(const pair of this.engine.pairs.list){
   if(!pair.isActive)continue;
   const a=pair.bodyA.parent.art,b=pair.bodyB.parent.art;
   const iron=a?.kind==='iron'?a:b,ice=iron===a?b:a;
   if(iron?.kind!=='iron'||!ice||iron.heat<=0)continue;
   if(ice.kind==='wood'&&iron.heat>.64){
    const wood=iron===a?pair.bodyB.parent:pair.bodyA.parent;
    const metal=iron===a?pair.bodyA.parent:pair.bodyB.parent;
    const c=pair.collision;
    for(let i=0;i<c.supportCount;i++){
     const point=c.supports[i];
     const heat=Shapes.metalAt(metal,point);
     if(heat>.62){
      const spot=Shapes.warmFuel(wood,point,Math.min(1,.62+1.6*(heat-.62)));
      const source=iron.torch;
      if(spot&&source&&Math.max(iron.width,iron.height)>=2.5){
       const end=Shapes.local(metal,point),alongX=iron.width>iron.height;
       const start=alongX?source.x:source.y,finish=alongX?end.x:end.y;
       const span=Math.max(iron.width,iron.height)*Shapes.N;
       if(start*finish<0&&Math.abs(start-finish)>span*.62)spot.conducted=this.t
      }
     }
    }
   }
   if(ice.kind==='mud'&&iron.heat>.35)ice.input=1;
   if(ice.kind!=='ice')continue;
   const metal=iron===a?pair.bodyA.parent:pair.bodyB.parent;
   for(let j=0;j<pair.collision.supportCount;j++)Shapes.thermalContact(metal,pair.collision.supports[j],1,true);
   ice.input=Math.min(1,(ice.input||0)+Math.min(1,iron.heat*2))
  }
 }
 temperature(b){
  const o=b.art,s=this.size,{x,y}=b.position;
  if(o.kind==='wood'||o.kind==='coal'){Shapes.heatFuel(this,b);return}
  const input=o.input||0,prior=o.heat||0;
  o.input=0;
  // Coolant removes heat after the source moves away. While the source
  // is present it limits the rate rather than blocking heat altogether.
  const coolant=o.coolant||0;
  o.coolant=Math.max(0,coolant-dt*1.35);
  const energy=input*(1-.53*coolant);
  if(o.kind==='iron'){
   if(!prior&&!input&&!o.sources?.size&&!o.sinks?.size)return;
   const mix=o.flux?(prior>.025?.18:1):.027;
   const m=o.mesh;
   const targetX=!o.flux?0:m?clamp(o.fluxX/o.flux,(m.left-m.cx)/Shapes.N,(m.right-m.cx)/Shapes.N):clamp(o.fluxX/o.flux*1.35,-.49,.49);
   const targetY=!o.flux?0:m?clamp(o.fluxY/o.flux,(m.top-m.cy)/Shapes.N,(m.bottom-m.cy)/Shapes.N):clamp(o.fluxY/o.flux*1.35,-.49,.49);
   o.hotX=(o.hotX||0)*(1-mix)+targetX*mix;
   o.hotY=(o.hotY||0)*(1-mix)+targetY*mix;
   o.flux=o.fluxX=o.fluxY=0;
   o.heat=Shapes.conduct(b);
   if(o.heat>=.76)o.glowing=true;
   if(o.heat>.64&&!b.isStatic){if(b.isSleeping)Sleeping.set(b,false);b.sleepCounter=0}
   if(coolant&&prior>.12&&this.t>=(o.steamAt||0)){
    o.steamAt=this.t+.065;
    for(let i=0;i<3;i++)this.particle(x+rand(-.48,.48)*s,y-s*.45,rand(-.6,.6)*s,rand(-2,-.8)*s,s*rand(.09,.2),rand(.4,.8),'steam')
   }
   if(o.heat<=.25){
    if(coolant&&o.forged){this.earn('smith');o.forged=false}
    if(!o.heat){o.forged=false;o.torch=null}
    if(coolant&&o.glowing&&!this.cooling){this.cooling=true;this.notify('cooling')}
    o.glowing=false
   }
   return
  }
  if(o.kind!=='ice'){
   o.heat=clamp(prior+dt*(input?energy*.67:-.16-coolant*.62),0,1);
   if(o.kind==='bomb'&&o.heat>.12)o.fuse=Math.min(o.fuse,.22);
   if(o.kind==='sponge')o.warming=Math.min(1,o.heat*3);
   if(o.kind==='mud')o.input=o.heat>.13?o.heat:0;
   return
  }
  // Heat retained by ice continues melting it after the flame moves on.
  o.heat=clamp(prior+dt*(input?energy*2.7:-.8),0,1);
  if(!o.heat)return;
  const old=o.s,side=Math.max(0,old-s*dt*.36*o.heat);
  const gone=side<s*.2;
  const mass=o.mesh?o.mesh.cells.size/(Shapes.N**2):1;
  const amount=gone?Math.round(48*mass):Math.floor(48*mass*(1-(side/s)**2));
  for(let i=o.released||0;i<amount;i++){
   const a=b.angle+(i%4)*Math.PI/2,offset=rand(-.28,.28)*side;
   if(o.mesh){
    const r=o.mesh.rects[i%o.mesh.rects.length],p=Shapes.world(b,r.x-o.mesh.cx,r.y-o.mesh.cy);
    this.water.pour(p.x,p.y,s,1,null,true);continue
   }
   this.water.pour(x+Math.cos(a)*side*.55-Math.sin(a)*offset,
                   y+Math.sin(a)*side*.55+Math.cos(a)*offset,s,1,null,true)
  }
  o.released=amount;
  if(gone){this.experiment?.('ice');this.remove(b);return}
  this.scaleSolid(b,side/old);
  Sleeping.set(b,false);
 }
 // Shrinking a shape may separate a sleeping stack without collisionEnd.
 // Keep its entire chain of contacts awake while the support changes.
 wakeMeltingStacks(){
  const moving=new Set(this.bodies.filter(b=>b.label==='ice'&&b.art.heat>0||b.label==='sponge'&&b.art.resizing||b.label==='coal'&&b.art.fire));
  if(!moving.size)return;
  for(const base of moving){
   const {min,max}=base.bounds;
   for(const b of this.bodies){
    if(moving.has(b))continue;
    const r=b.bounds;
    if(r.max.x<min.x-2||r.min.x>max.x+2||r.max.y<min.y-2||r.min.y>max.y+2)continue;
    Sleeping.set(b,false);moving.add(b)
   }
  }
 }
 explode(b){
  const {x,y}=b.position,s=this.size;
  const airborne=!b.isStatic&&y<this.h/3&&
   !this.grab?.parts.some(p=>p.b===b)&&this.balloons.some(f=>{
    if(f.owner!==b||f.age<.35)return false;
    const dx=f.orb.position.x-x,dy=f.orb.position.y-y;
    return dy<0&&Math.hypot(dx,dy)>s*1.35
   });
  if(b.pocket?.host.label==='jelly')this.earn('trojan');
  if(b.art.duration===60&&this.t-b.art.started>=60-1e-6)this.earn('deadline');
  this.blastTimes=this.blastTimes.filter(t=>this.t-t<=.35);
  this.blastTimes.push(this.t);
  if(this.blastTimes.length>=20)this.earn('stress');
  if(b.art.houstonSource)this.awardHouston();
  this.remove(b);
  // Descendants share their initiator's counter, including across undo snapshots.
  const chain=b.art.chain||{triggered:0};
  if(b.art.chain&&++chain.triggered>=10&&!this.oppenheimer){
   this.oppenheimer=true;this.notify('oppenheimer')
  }
  this.blast(x,y,false,airborne,chain)
 }
 blast(x,y,small,airborne,chain=null){
  const s=this.size;
  this.rings.push({x,y,t:0});this.water.splash(x,y,small?s*.56:s);
  const reach=s*(small?2.45:4.8);
  this.pbd.blast(this,x,y,reach,airborne);
  for(const a of [...this.bodies]){
   const dx=a.position.x-x,dy=a.position.y-y,d=Math.hypot(dx,dy),o=a.art;
   if(o.brittle&&Shapes.Ash.blast(this,a,x,y,reach)){
    if(airborne)this.awardHouston();
    continue
   }
   if(Shapes.deformable(a)&&o.kind!=='glass'&&o.kind!=='coal'&&
      (o.kind==='iron'||o.kind==='wood'||d<=s*(small?1.12:2.55)+Math.hypot(o.width,o.height)*o.s)){
    if(Shapes.blastDamage(this,a,{x,y},small)&&airborne)this.awardHouston();
    if(!this.hasBody(a))continue
   }
   if(o.kind==='coal'&&d<s*(small?1.6:2.7)){
    const p=Shapes.local(a,{x,y}),scale=Math.max(1,Math.abs(p.x)/(o.width*9),Math.abs(p.y)/(o.height*9));
    if(o.custom&&o.mesh)Shapes.blastDamage(this,a,{x,y},small);
    else o.fracturing={x:p.x/scale,y:p.y/scale,nx:-p.x,ny:-p.y}
   }
   if(o.kind==='glass'&&!o.broken&&(d<s*(small?1.6:2.7)||
      (o.mesh&&Shapes.reaches(a,{x,y},s*(small?1.6:2.7))))){
    o.broken=true;
    if(airborne)this.awardHouston()
   }
   if(d>reach)continue;
   if(o.kind==='bomb'){
    const delay=.065+d*.038/s;
    if(delay<o.fuse){
     o.fuse=delay;o.chain=chain;
     if(airborne)o.houstonSource=true
    }
   }
   if(a.isStatic)continue;
   const k=Math.pow(1-d/reach,1.25)*s*(small?.22:.39);
   if(chain&&dy<0&&a.bounds.max.y>=this.h-s*1.25&&k*(-dy/(d||1)+.55)>s*.09)o.rocketUntil=this.t+4;
   Sleeping.set(a,false);
   Body.setVelocity(a,{x:a.velocity.x*.65+dx/(d||1)*k,y:a.velocity.y*.55+(dy/(d||1)-.55)*k});
   Body.setAngularVelocity(a,rand(-.19,.19));
   if(a.label==='brick')a.art.flight=null;
  }
  for(let i=0;i<(small?21:38);i++){
   const t=rand(0,6.283),v=rand(1,8)*s;
   this.particle(x,y,v*Math.sin(t),v*Math.cos(t),rand(.04,.18)*s,rand(.25,.78),i%4?'spark':'ash');
  }
  this.flame(x,y,small?6:12,.52);
 }
 tick(){
  if(this.paused)return;
  Contours.reset();
  if(this.grab?.waiting)this.startHold150();
  if(this.profile)this.profile.solver160??={ms:0,pairs:0,repeat:0,hits:0,anchors:0,islands:0};
  if(this.profile?.sand)this.profile.sand.steps++;
  this.origin150?.beforeStep();
  this.t+=dt;
  const s=this.size;
  const areas=this.areas;
  areas.begin();
  this.pack();this.lab.before();this.inflate();
  if(areas.magnet||areas.changed)this.pull();
  this.blow();
  if(areas.slime||areas.changed)this.stick();
  if(this.pbd.sleepers.size)this.pbd.beforeStep();
  this.barriers.begin(this);
  const press=this.grab?.pending?this.grab:null;
  const pressX=press?.fromX,pressY=press?.fromY;
  this.integrate();this.carry();
  if(press){press.pressX=press.fromX-pressX;press.pressY=press.fromY-pressY}
  Shapes.pressBeams(this);
  Shapes.Ash.loads(this,press);
  if(this.fusions.length){
   const merged=new Map();
   for(const hit of this.fusions){
    let {a,b,p}=hit;
    while(merged.has(a))a=merged.get(a);
    while(merged.has(b))b=merged.get(b);
    if(a===b)continue;
    if(this.grab?.parts.some(part=>part.b===b))[a,b]=[b,a];
    if(Shapes.join(this,a,b,p))merged.set(b,a)
   }
   this.fusions.length=0
  }
  for(const {orb} of this.balloons){
   if(orb.speed>s*.42)Body.setSpeed(orb,s*.42);
   this.contain(orb)
  }
  for(const [spring,{other,ux,uy}] of this.launches){
   Sleeping.set(other,false);
   const v=clamp(Math.sqrt(2.5*s),s*.17,s*.36);
   Body.setVelocity(other,{x:ux*v+other.velocity.x*.12,y:uy*v+other.velocity.y*.12});
  }
  this.launches.clear();
  // Transfer energy before a water contact turns a flame into steam.
  // Spent and already burning bodies are inert to weak airborne heat.
  // A fully engulfed pile has no receiver for these thousands of samples.
  areas.heat();
  if(this.particles.length){
   // Secondary flames cannot heat an already burning chip. Filter once,
   // keep the original order, and recheck ignition inside heatAt.
   const receivers=this.heatReceivers??=[];
   for(const b of this.bodies)if(!b.art.brittle&&!b.art.charring&&!b.art.fire&&!b.isSensor)receivers.push(b);
   for(const p of this.particles)if(p.type==='flame'){
    const weak=p.life<p.weakAt;
    if(!weak||receivers.length){
     const reach=p.r*.86,targets=areas.at(p.x,p.y,reach,weak?receivers:this.bodies);
     if(targets.length)this.heatAt(p.x,p.y,reach,p.flux??.011,weak,targets)
    }
   }
   receivers.length=0;
  }
  const timing=this.profile;
  let start=timing&&performance.now();
  this.water.step(this);
  if(timing){const now=performance.now();timing.water+=now-start;start=now}
  this.pbd.environment(this);
  if(timing){const now=performance.now();timing.grains+=now-start;start=now}
  this.pbd.step(this);
  if(timing){
   const elapsed=performance.now()-start;
   timing.pbd+=elapsed;
   if(timing.sand)timing.sand.solve+=elapsed
  }
  if(this.pbd.transform||this.bodies.some(b=>b.art.units)){areas.dirty=true;this.lab.settle()}
  this.transferHeat();
  // Compact in insertion order without replacing particle objects.
  let alive=0;
  for(const ring of this.rings)if((ring.t+=dt)<.39)this.rings[alive++]=ring;
  this.rings.length=alive;alive=0;
  const gravity=this.engine.gravity,buoyancy=dt*s*5.45/Math.max(.92,Math.hypot(gravity.x,gravity.y));
  for(let p of this.particles){
   p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;
   if(p.type==='flame'){
    const g=gravity,a=buoyancy;
    const age=p.total-p.life,wobble=s*dt*1.94*Math.sin(16*age+p.phase);
    // Keep old air moving while the new buoyancy vector turns the plume.
    const rx=p.vx,ry=p.vy,k=clamp(p.curl*dt*.48,-.26,.26);
    p.vx=.954*rx-g.x*a+g.y*wobble-ry*k;
    p.vy=.954*ry-g.y*a-g.x*wobble+rx*k;
    p.curl*=.94;p.sx*=.976;p.sy*=.976;
    p.dx+=(p.vx-p.sx-p.dx)*.21;p.dy+=(p.vy-p.sy-p.dy)*.21;
   }else if(p.type==='air'){p.vx*=.98;p.vy*=.98}
   else if(p.type==='splinter'){
    const g=this.engine.gravity;
    p.angle+=p.spin*dt;p.spin*=.984;
    p.vx=.988*p.vx+g.x*s*dt*9;p.vy=.988*p.vy+g.y*s*dt*9
   }else if(p.type==='sawdust'){
    const g=this.engine.gravity,drag=.93+Math.min(.045,p.r/s*1.25);
    p.angle+=p.spin*dt;p.spin*=.963;
    p.vx=p.vx*drag+g.x*s*dt*9;p.vy=p.vy*drag+g.y*s*dt*9;
    if(p.x<p.r||p.x>this.w-p.r){
     p.x=clamp(p.x,p.r,this.w-p.r);p.vx*=-.13;p.vy*=.78;p.spin*=.55
    }
    if(p.y<p.r||p.y>this.h-p.r){
     p.y=clamp(p.y,p.r,this.h-p.r);p.vy*=-.13;p.vx*=.78;p.spin*=.55
    }
   }else if(p.type==='steam'){p.vy-=s*dt*.5}
   else p.vy+=s*dt*7;
   if(p.life>0)this.particles[alive++]=p
  }
  this.particles.length=alive;
  // Snapshot just the iteration order. A synchronous fracture can
  // replace a body or append children while this pass is running.
  const scan=opt149_6?(this.thermalOrder??=[]):[...this.bodies];
  if(opt149_6)for(const b of this.bodies)scan.push(b);
  for(let b of scan){
   const o=b.art,{x,y}=b.position;
   if(areas.inert(b,o))continue;
   if(o.rocketUntil||o.liftTest)this.checkMotion(b);
   if(o.wallsHit){
    o.slowFrames=b.isSleeping||b.speed<s*.011?(o.slowFrames||0)+1:0;
    if(o.slowFrames>=10||b.isSleeping)o.wallsHit=0
   }
   if(o.acidHits){
    const hits=o.acidHits;o.acidHits=null;
    Shapes.corrode(this,b,hits);
    if(!this.hasBody(b))continue
   }
   Shapes.step(this,b);
   if(!this.hasBody(b))continue;
   if(o.broken){this.shatter(b);continue}
   if(!b.isSensor)this.temperature(b);
   if(!this.hasBody(b))continue;
   if(o.kind==='sponge')this.spongeStep(b);
   if(o.kind==='slime')o.squash*=.84;
   if(this.lab.stepBody(b))continue
   if(o.flight){
    o.flight.slow=b.speed<s*.025?o.flight.slow+1:0;
    if(o.flight.slow>5||b.isSleeping)o.flight=null
   }
   if(o.kind==='bomb'&&(o.fuse-=dt)<1e-8){this.explode(b);continue}
   if(o.fire){
    if(o.charring){
     if((o.charTime-=dt)<=0)this.burnout(b)
    }else Shapes.burn(this,b);
    if(!this.hasBody(b))continue
   }
   if(o.fire||o.brittle||o.carbon){
    Shapes.Ash.advance(this,b);
    if(!this.hasBody(b))continue
   }
   // The ordinary cap for solver impulses must not clip a player throw
   // on its first free tick. Return to it once the body slows down.
   if(o.thrown&&b.speed<=s*.38)o.thrown=false;
   const limit=o.thrown?s*3.25:s*.38;
   if(b.speed>limit)Body.setSpeed(b,limit);
   this.contain(b);
   if(areas.indexed&&!areas.dirty&&(x!==b.position.x||y!==b.position.y||
      o.kind==='ice'||o.kind==='sponge'||o.flex||o.relax))areas.refit(b)
  }
  if(opt149_6)scan.length=0;
  areas.end();
  Shapes.Ash.animate(this);
  this.carry();this.wakeMeltingStacks();
  if(this.materialsNeeded&&!this.orderly&&Math.round(this.t*60)%10===0)this.checkField();
  const sources=this.fireSources??=new Set();
  for(const b of this.bodies)if(b.label==='wood'&&b.art.fire)sources.add(b.art.fireSource??b.id);
  this.count=sources.size;sources.clear();
  if(timing){
   let parts=0;
   for(const b of this.bodies)parts+=Math.max(1,b.parts.length-1);
   const diag=timing.collision??={parts:0,steps:0,checks:0,possible:0,culled:0};
   diag.parts=parts;diag.steps+=this.lastSubsteps;
   diag.checks+=Contours.stats.checks;
   diag.possible+=Contours.stats.possible;diag.culled+=Contours.stats.culled
  }
  if(this.count>=3&&!this.won){this.won=true;this.notify('fire')}
 }
}
if(typeof module!=='undefined')module.exports=Sandbox;else root.Sandbox=Sandbox;
})(globalThis,typeof require==='function'?require('./world.js'):globalThis.KubikiWorld,typeof require==='function'?require('./water.js'):globalThis.Water,typeof require==='function'?require('./grains.js'):globalThis.Grains);
