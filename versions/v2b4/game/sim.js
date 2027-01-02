
'use strict';
(function(root,Runtime,Water,Grains){
const Joints=typeof require==='function'?require('./joints.js'):root.Joints;
const {Sleeping}=typeof require==='function'?require('./contacts.js'):root.Contacts;
const Contours=typeof require==='function'?require('./contours.js'):root.Contours;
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
 const part={b,dx,dy,angle:b.angle,joint};
 Shapes.bindHandle(part);
 return part
}
const pose150=typeof require==='function'?require('./geometry.js'):root.Geometry;
const vectors150=['position','positionPrev','velocity','force','positionImpulse','constraintImpulse'];
const stride150=2*vectors150.length+1;
// One transient arena per sandbox, never referenced by clipboard/undo.
// Only scalar buffers survive release. Rebuild object wrappers on Alt only.
class DragArena{
 constructor(){
  this.corners=new Float64Array(0);
  this.vectors=new Float64Array(0);
  this.liquid={};
  this.capacity=0
 }
 saveVectors(b,index,count){
  let a=this.vectors,k=index*stride150;
  if(k+stride150>a.length){
   this.vectors=new Float64Array(Math.max(a.length*2,(count+1)*stride150,k+stride150));
   this.vectors.set(a);a=this.vectors
  }
  for(const name of vectors150){
   const v=b[name];a[k++]=v.x;a[k++]=v.y
  }
  a[k]=b.constraintImpulse.angle
 }
 restoreVectors(row,index){
  const a=this.vectors;
  let k=index*stride150;
  for(const name of vectors150)row[name]={x:a[k++],y:a[k++]};
  row.constraintImpulse.angle=a[k]
 }
 reserve(end){
  if(end>this.corners.length){
   const next=new Float64Array(Math.max(256,end,this.corners.length*2));
   next.set(this.corners);
   this.corners=next
  }
  return this.corners
 }
 capture(sim,origin){
  const list=sim.pbd.items,n=list.length;
  if(this.capacity<n){
   this.capacity=Math.max(n,Math.ceil(this.capacity*1.25));
   this.data=new Float64Array(6*this.capacity);
   this.flags=new Uint8Array(this.capacity)
  }
  const bank=sim.p2.grains.surface(sim.pbd),z=sim.p2.scale,rate=z*60;
  const {data,flags}=this;
  let wet=this.wet;
  this.length=n;
  for(let i=0,j=0;i<n;i++,j+=6){
   const p=list[i];
   // Common sand and Wick channels are scalar. Use the graph copier for
   // alternate materials, ongoing reactions and traversal through portals.
   if(p.kind!=='sand'||p.etchedAt!=null||
      p.hot||p.spent||p.compact||p.houston||p.slip||p.fuse!==Infinity||
      p.portalAt!=null||p.moisture==null&&(p.wetUntil||p.loadFactor!=null||p.seated!=null)){
    flags[i]=128;
    (origin.special??=new Map()).set(i,origin.field(p));
    continue
   }
   const k=bank?p.physical.index:-1;
   data[j]=bank?bank.x[k]/z:p.x;
   data[j+1]=bank?bank.y[k]/z:p.y;
   data[j+2]=bank?bank.vx[k]/rate:p.vx;
   data[j+3]=bank?bank.vy[k]/rate:p.vy;
   data[j+4]=p.r;data[j+5]=p.heat;
   flags[i]=p.shade|(p.rest?4:0)|(p.support?8:p.support===false?16:0);
   if(p.moisture!=null){
    if(!wet||wet.length<6*n)wet=this.wet=new Float64Array(6*this.capacity);
    flags[i]|=32;
    wet[j]=p.moisture;wet[j+1]=p.wetUntil;wet[j+2]=p.wetTime;
    wet[j+3]=p.bond;wet[j+4]=p.loadFactor;
    if(p.seated!=null){wet[j+5]=p.seated;flags[i]|=64}
   }
  }
 }
 restore(special){
  const {data,flags,length,wet}=this,list=new Array(length);
  for(let i=0,j=0;i<length;i++,j+=6){
   const f=flags[i];
   list[i]=f===128?special.get(i):{
    kind:'sand',r:data[j+4],x:data[j],y:data[j+1],vx:data[j+2],vy:data[j+3],
    shade:f&3,wetUntil:0,fuse:Infinity,hot:false,spent:false,houston:false,
    compact:false,heat:data[j+5],rest:!!(f&4),support:f&8?true:f&16?false:0,slip:0
   };
   if(f&32){
    const p=list[i];
    p.moisture=wet[j];p.wetUntil=wet[j+1];p.wetTime=wet[j+2];
    p.bond=wet[j+3];p.loadFactor=wet[j+4];
    if(f&64)p.seated=wet[j+5]
   }
  }
  return list
 }
}
class Origin150{
 constructor(sim,selection){
  this.sim=sim;this.selection=[...selection];
  this.arena=sim.dragArena??=new DragArena();this.used=0;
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
  // Map insertion order is stable across removals and shape replacement.
  this.arena.saveVectors(b,this.bodies.size,this.sim.bodies.length);
  row.collisionFilter={...b.collisionFilter};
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
  this.arena.capture(s,this);
  if(s.water.drops.length||s.water.tints.size)this.drops=s.water.snapshot(this.arena.liquid);
  else this.drops={length:0,tints:[],spacing:s.water.spacing}
 }
 // The solver transforms corners in place. Keep their exact binary64
 // values on first write only, avoiding roundoff from an inverse rotation.
 moving(b){
  if(this.coords.has(b))return;
  let n=0;
  for(const p of b.parts)n+=7+2*(p.vertices.length+p.axes.length);
  let i=this.used;
  this.coords.set(b,i);this.used+=n;
  const a=this.arena.reserve(this.used);
  for(const p of b.parts){
   a[i++]=p.position.x;a[i++]=p.position.y;a[i++]=p.angle;
   a[i++]=p.bounds.min.x;a[i++]=p.bounds.min.y;a[i++]=p.bounds.max.x;a[i++]=p.bounds.max.y;
   for(const v of p.vertices){a[i++]=v.x;a[i++]=v.y}
   for(const h of p.axes){a[i++]=h.x;a[i++]=h.y}
  }
  pose150.watch150(b,null)
 }
 // Passive part slots may be donated to another body by fracture.
 // Preserve topology only for bodies actually refitted during this drag.
 refit(b){
  if(!this.bodies.has(b)||this.refits.has(b))return;
  this.moving(b);
  const list=b.parts.slice();
  this.refits.set(b,list.map(p=>{
   const data=p===b?this.bodies.get(b):{...p};
   if(p!==b){
    for(const k of vectors150)data[k]={...p[k]};
    data.collisionFilter={...p.collisionFilter}
   }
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
  let slot=0;
  for(const [b,r] of this.bodies){
   this.arena.restoreVectors(r,slot++);
   restore(b,r)
  }
  for(const entries of this.refits.values())for(const [p,data] of entries)restore(p,data);
  const a=this.arena.corners;
  for(const [b,start] of this.coords){
   let i=start;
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
   const items=this.arena.restore(this.special);
   s.restore({w,h,t,clock,gravity,bodies:this.order,joints,queue,balloons,links,count,ashCarry,
    particles:[],rings:[],gusts:[],...channels,pbd:items,drops:this.drops},true)
  }
  return this.selection
 }
}
// Side tables only. A scene snapshot and the Alt gesture must never retain
// the spatial index or put it in the serialized physics graph.
class ActiveAreas {
 constructor(sim){
  this.sim=sim;this.rows=new Map();
  this.grid=[];this.empty=[];this.near=[];this.serial=0;
  this.queue=[];this.byOrder=(a,b)=>this.rows.get(a).order-this.rows.get(b).order;
  this.running=false;this.indexed=false
 }
 // Physics owns sweeps and the active set. Build the game-side spatial
 // index only when heat needs it, using final poses (including fractures).
 begin(){
  const s=this.sim,list=s.bodies,pitch=s.size*.67;
  if(this.pitch!==pitch||this.w!==s.w||this.h!==s.h){
   this.pitch=pitch;this.w=s.w;this.h=s.h;
   this.cols=Math.ceil(s.w/pitch)+1;this.lines=Math.ceil(s.h/pitch)+1;
   this.grid=[];this.rows.clear()
  }
  this.running=true;this.indexed=false;this.changed=false;this.units=this.iron=false;
  this.jelly=this.magnet=this.slime=this.listeners=this.special=false;
  // One boundary check catches editor writes, static transforms and
  // externally applied forces even when a sleeper sent no transition.
  for(let i=0;i<list.length;i++){
   const b=list[i],o=b.art;
   s.p2.observe(b);
   if(o.units)this.units=true;
   if(b.label==='iron')this.iron=true;
   if(b.pocket||b.label==='jelly')this.jelly=true;
   if(o.targets?.size)this.magnet=true;
   if(b.label==='slime')this.slime=true;
   if(b.events?.sleepEnd?.length||b.events?.sleepStart?.length)this.listeners=true;
   if(b.isSensor||o.jet||o.motor||o.bubble)this.special=true;
  }
  const g=s.engine.gravity;
  this.full=this.gx!==g.x||this.gy!==g.y||this.scale!==g.scale||this.listeners||this.special||
   this.jelly||this.magnet||this.slime||s.water.drops.length||s.gusts.length||s.links.size||
   s.balloons.length||s.engine.world.constraints.length||s.engine.events.beforeSolve?.length;
  this.gx=g.x;this.gy=g.y;this.scale=g.scale;
 }
 edit(b,remove){
  this.changed=true;
  if(remove){
   const r=this.rows.get(b);
   if(r){this.unlink(r);this.rows.delete(b)}
  }else if(this.running){
   if(b.label==='jelly')this.jelly=true;
   if(b.label==='magnet')this.magnet=true;
   if(b.label==='slime')this.slime=true
  }
  // Child geometry is initialized after add(). Until the next refit,
  // use the complete world for any remaining heat queries.
  if(this.indexed&&!remove)this.dirty=true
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
  if(r.left!=null&&r.minX===min.x&&r.minY===min.y&&r.maxX===max.x&&r.maxY===max.y&&
     r.cx===p.x&&r.cy===p.y&&r.radius===z&&r.pad===pad)return;
  r.minX=min.x;r.minY=min.y;r.maxX=max.x;r.maxY=max.y;
  r.cx=p.x;r.cy=p.y;r.radius=z;r.pad=pad;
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
  if(this.indexed)this.indexBodies()
 }
 indexBodies(){
  const s=this.sim;
  this.indexed=true;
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
  return this.neighbours(b,reach)
 }
 neighbours(b,reach){
  const s=this.sim;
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
  out.sort(this.byOrder);
  return out
 }
 // This guard is evaluated at the body's original turn, after sources
 // earlier in the same step. A material transition must never wait a tick.
 inert(b,o){
  const k=b.label;
  // A cold, undecorated cube has no game-side material work even while
  // moving. Physics and user controls have already run. Require initialized
  // zero heat channels, and re-check all effect flags at the actual turn.
  const plain=k==='cube'&&o.kind==='cube'&&!o.mesh&&!o.flex&&
   o.input===0&&o.coolant===0&&o.heat===0;
  if(this.full||b.isSensor||b.pocket)return false;
  if(!plain&&(!b.isSleeping||b.speed||b.angularSpeed||
     b.velocity.x||b.velocity.y||b.angularVelocity))return false;
  if(k!=='iron'&&k!=='stone'&&k!=='wood'&&k!=='brick'&&k!=='cube')return false;
  if(o.fire||o.charring||o.carbon||o.brittle||o.focus||o.damp?.size||o.spots?.length||o.heat||
     o.input||o.coolant||o.sinks?.size||o.sources?.size||o.flux||o.temper||o.thrown||
     o.wallsHit||o.acidHits||o.rocketUntil||o.liftTest||o.flight||o.chipAge!=null||o.broken||
     o.impact||o.fracturing||o.flex&&(!o.flex.resting161||o.flex.idle<4||o.flex.pulse||o.flex.follow)||o.relax||o.inspectNeck||o.strikes||o.sticky||o.motor||
     o.jet||o.bubble||o.units||o.fade!=null)return false;
  const {min,max}=b.bounds;
  return min.x>=0&&min.y>=0&&max.x<=this.w&&max.y<=this.h
 }
 end(){
  this.near.length=0;
  this.running=this.indexed=false
 }
}
class Sandbox{
 constructor(w,h,size,notify=()=>{}){
  this.pointer={...pointer};this.freeGrip=true;
  this.engine=root.Kubiki2.create();
  this.engine.gravity.y=.9;
  this.areas=this.engine.areas=new ActiveAreas(this);
  this.rebounds=new Map();
  this.fastBodies=new Set();
  this.thermalOrder=[];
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
  this.blastTimes=[];this.bodies=[];this.liveBodies=new Set();this.walls=[];this.particles=[];this.rings=[];
  this.t=0;this.paused=false;this.grab=null;this.notify=notify;this.count=0;this.won=false;
  this.fusions=[];this.gusts=[];this.launches=new Map();this.vandal=false;this.motor=false;this.cooling=false;
  this.balloons=[];this.links=new Map();this.bonds=false;this.space=false;this.houston=false;this.omnom=false;
  this.buoyancy=new Buoyancy();
  Runtime.Events.on(this.engine,'beforeUpdate',()=>{this.lift();this.buoyancy.apply()});
  this.barriers=new Shapes.ParticleWalls();this.shapes=Shapes;this.lab=new Lab(this);this.grains=this.pbd=new PBDSand();this.water=new Water();this.crop=new WeakMap();
  this.resize(w,h,size);
  this.p2=new root.Kubiki2.Port(this);
 }
 get manualCount(){
  let count=0;
  for(const b of this.bodies)if(b.origin==='player')count++;
  return count
 }
 add(kind,x,y,color=0,rotation=0,options={}){
  if(Lab.loose.includes(kind))return this.lab.pour(kind,x,y,15,options.moisture??0);
  if(Lab.liquids.includes(kind))return this.lab.pour(kind,x,y);
  if(!options.fragment&&!options.generated&&this.manualCount>=300)return null;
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
  b.origin=options.fragment?'fragment':options.generated?'generated':'player';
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
  this.engine.world.add(b);this.bodies.push(b);this.liveBodies.add(b);this.areas.edit(b,false);
  this.lab.init(b,options);
  if((kind==='wood'||kind==='stone')&&!options.fragment&&!options.drawing)Shapes.initSurface(b,options.seed);
  if(kind==='rubber'&&!options.fragment)this.countRubber();
  if(kind==='rubber'||kind==='sponge')this.elasticity(b,kind==='rubber'?90:50);
  if(kind==='jelly')b.collisionFilter.category=2;
  if(b.isSensor)Body.setStatic(b,true);
  if(kind==='fan'){Body.setStatic(b,true);b.art.pin={x:0,y:0}}
  if(kind==='magnet'||kind==='spring')this.checkMotor();
  if(this.manualCount===300)this.earn('overload');
  return b;
 }
 earn(id){
  if(this[id])return;
  this[id]=true;this.notify(id)
 }
 checkField(){
  if(this.manualCount>=300)this.earn('overload');
  if(this.orderly||!this.materialsNeeded||this.bodies.length<12)return;
  const present=this.fieldKinds??=new Set();present.clear();
  for(const b of this.bodies)present.add(b.label);
  const required=this.materialsNeeded();
  // Only inspect particles if the remaining requirements can be met by them.
  for(const kind of required){
   if(!present.has(kind)&&!Lab.loose.includes(kind)&&!Lab.liquids.includes(kind)&&
      kind!=='snow'&&kind!=='ash'&&kind!=='melt')return
  }
  for(const p of this.grains.items)present.add(p.kind);
  for(const p of this.water.drops)if(p.fluid)present.add(p.fluid);
  if(required.every(k=>present.has(k)))this.earn('orderly')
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
   root.Kubiki2.mark(orb);orb.force.x-=g.x*buoyancy;orb.force.y-=g.y*buoyancy;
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
   const deforming=crumbled||!shatters&&obj.label!=='wood'&&obj.label!=='iron'&&Shapes.impact(this,obj,other,speed,pair);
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
 // Check the whole support, including adjacent parts. If the moving
 // support is just inside the solver slop, follow it until it settles,
 // overlaps again, or actually retreats. No timeout or delayed impact.
 hasBody(b){return this.liveBodies.has(b)}
 wakeUnion(body){
  // The retired donors invalidate their own support links in Store.remove.
  Sleeping.set(body,false)
 }
 remove(b,localWake=false){
  if(b.label==='jelly')for(const c of this.bodies)if(c.pocket?.host===b)this.unpack(c);
  this.lab.remove(b);
  if(b.art?.partner){b.art.partner.art.partner=null;b.art.partner=null}
  for(const [key,link] of this.links)if(link.a===b||link.b===b)this.links.delete(key);
  if(this.balloons.length)for(const f of [...this.balloons])if(f.owner===b)this.pop(f);
  for(const key of ['grab','finalSweep']){
   if(!this[key])continue;
   if(!this[key].members.delete(b))continue;
   this[key].parts=this[key].parts.filter(part=>part.b!==b);
   if(!this[key].parts.length)this[key]=null
  }
  Shapes.releaseHeat(b);this.engine.world.remove(b);
  const i=this.bodies.indexOf(b);
  if(i>=0){
   this.areas.edit(b,true);this.bodies.splice(i,1);this.liveBodies.delete(b);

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
  if(!data||this.manualCount+data.bodies.length>300)return null;
  const batch=structuredClone(data);
  const {bodies,balloons,joints,links}=batch;
  for(const b of bodies)b.origin='player';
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
  this.bodies.push(...bodies);for(const b of bodies)this.liveBodies.add(b);if(this.manualCount===300)this.earn('overload');this.lab.joints.push(...joints);this.balloons.push(...balloons);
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
   queue,joints,items:this.pbd.items,pbd:this.pbd.items,
   gravity:this.engine.gravity,clock:this.engine.timing.timestamp});
  snapshot.drops=this.water.snapshot();return snapshot
 }
 restore(state,cleared=false){
  if(!cleared)this.clear();
  const {t,w,h,bodies,balloons,particles,rings,gusts,links,count}=state;
  if(this.w!==w||this.h!==h)this.setWalls(w,h);
  Object.assign(this,{t,w,h,bodies,balloons,particles,rings,gusts,links,count});
  for(const b of bodies)this.liveBodies.add(b);
  this.ashFx=state.ashFx||[];this.ashCarry=state.ashCarry||0;
  this.crop=new WeakMap();this.engine.timing.timestamp=state.clock;
  Object.assign(this.engine.gravity,state.gravity);
  this.lab.queue=state.queue;this.lab.joints=state.joints;
  this.water.restore(state.drops);this.pbd.items=state.pbd||state.items||[];
  if(state.pbd&&state.items&&state.items!==state.pbd)this.pbd.items.push(...state.items);
  this.pbd.restoreMaterials(this);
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
  this.forget150();this.dragArena=null;
  for(const f of [...this.balloons])this.pop(f);
  this.blastTimes=[];this.fusions.length=0;this.lab.clear();this.links.clear();this.pbd.clear();this.water.clear();this.grab=this.finalSweep=null;
  for(const b of this.bodies){Shapes.releaseHeat(b);this.engine.world.remove(b)}
  this.p2.reset();this.areas=this.engine.areas=new ActiveAreas(this);
  this.crop=new WeakMap();this.wakeGrid=null;this.barriers=new Shapes.ParticleWalls();this.buoyancy=new Buoyancy();
  this.rebounds.clear();this.fastBodies.clear();this.thermalOrder.length=0;this.burnSites=this.burnScratch=this.fireSources=null;
  this.ashFx.length=this.ashPool.length=this.ashCarry=this.ashVolume=0;
  this.liveBodies.clear();this.bodies.length=this.particles.length=this.rings.length=this.gusts.length=0;this.launches.clear();this.count=0;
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
   const g=this.finalSweep;g.x+=dx;g.fromX+=dx;g.y+=dy;g.fromY+=dy
  }
 }
 gravity(force,angle){
  const rad=angle*Math.PI/180,g=this.engine.gravity;
  const x=-Math.sin(rad)*force/10,y=Math.cos(rad)*force/10;
  // The UI reapplies the same gravity when restoring an undo snapshot.
  if(g.x===x&&g.y===y)return;
  g.x=x;g.y=y;
  for(const b of this.bodies)Sleeping.set(b,false)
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
  const chosen=group instanceof Set?group:new Set(all);
  const parts=[],members=new Map();
  for(const a of all){
   if(a.isStatic&&!a.isSensor||this.lab.nails(a).length||chosen.has(a.pocket?.host))continue;
   if(!interactive)this.take150(a);
   const part=gripPart(a,p,target,this.pointer);
   parts.push(part);members.set(a,part)
  }
  if(!parts.length)return;
  const waiting=interactive?[]:null;
  this.grab={parts,members,target,pins:new Set(),
   x:p.x,y:p.y,fromX:p.x,fromY:p.y,vx:0,vy:0,last:time,pending:false,
   waiting};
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
 // Paused editor positioning. During play the Physics grip owns the anchor.
 guide(g){
  g.target.x=g.x;g.target.y=g.y;
  for(const p of g.parts){
   Body.setPosition(p.b,{x:g.x+p.dx,y:g.y+p.dy});
   this.contain(p.b)
  }
 }
 move(p,time){
  const g=this.grab;if(!g)return;
  let ux=p.x-g.x,uy=p.y-g.y;
  if(!ux&&!uy)return;
  this.startHold150();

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
   g.pending=false
  }
 }
 integrate(){this.p2.step()}
 release(time=Infinity){
  this.forget150();
  if(this.grab?.waiting){this.grab=null;return}
  const g=this.grab;if(!g)return;
  const speed=Math.hypot(g.vx,g.vy);
  const k=+(!this.paused&&Number.isFinite(time));
  for(const {b} of g.parts){
   b.art.thrown=!!(k&&speed);
   if(this.experiment&&g.vy*k<-this.size*.05)b.art.tossUntil=this.t+2;
   if(b.label==='stone'&&b.art.grabY-b.position.y>this.size*.65)b.art.dropped=true;
   if(b.label==='brick'&&speed*k>this.size*.05)b.art.flight={hits:0,slow:0}
  }
  this.grab=null;
  this.pack();
  if(g.parts.some(part=>part.b.pocket)){
   let keep=0;
   for(const part of g.parts){
    if(part.b.pocket)g.members.delete(part.b);
    else g.parts[keep++]=part
   }
   g.parts.length=keep;
   if(!keep)return
  }
  if(!this.paused&&Number.isFinite(time)&&g.pending){
   // A flick can end before the next simulation frame.
   g.throwScale=k;this.finalSweep=g
  }else this.p2.rt.grip.clear()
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
 // Refresh the shared index after all thermal edits and the final carry.
 // Stamp on enqueue so that each body enters the wave at most once.
 wakeMeltingStacks(){
  const a=this.areas,q=a.queue;
  if(!q.length)return;
  a.indexBodies();
  const wave=++a.serial;
  for(const b of q)a.rows.get(b).wave=wave;
  for(let i=0;i<q.length;i++){
   const base=q[i],{min,max}=base.bounds;
   for(const b of a.neighbours(base,2)){
    const row=a.rows.get(b);
    if(!row||row.wave===wave)continue;
    const r=b.bounds;
    if(r.max.x<min.x-2||r.min.x>max.x+2||r.max.y<min.y-2||r.min.y>max.y+2)continue;
    row.wave=wave;q.push(b);
    Sleeping.set(b,false)
   }
  }
  q.length=0;
  a.end()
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
  Contours.reset(!!this.profile);
  const detail=this.profile&&(this.profile.detail161??={bend:0,mesh:0,breaks:0,search:0,wake:0,wakes:0});
  const beforeWake=detail&&Sleeping.wakes;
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

  this.barriers.begin(this);
  const press=this.grab?.pending?this.grab:null;
  const pressX=press?.fromX,pressY=press?.fromY;
  this.integrate();this.carry();
  if(press){press.pressX=press.fromX-pressX;press.pressY=press.fromY-pressY}

  Shapes.Ash.loads(this,press);
  if(this.fusions.length){
   const merged=this.merged??=new Map();
   for(const hit of this.fusions){
    let {a,b,p}=hit;
    while(merged.has(a))a=merged.get(a);
    while(merged.has(b))b=merged.get(b);
    if(a===b)continue;
    if(this.grab?.parts.some(part=>part.b===b))[a,b]=[b,a];
    if(Shapes.join(this,a,b,p))merged.set(b,a)
   }
   merged.clear();this.fusions.length=0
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
  if(this.water.drops.length)this.p2.syncEdits();
  this.water.step(this);this.p2.liquid.flush();
  if(timing){const now=performance.now();timing.water+=now-start;start=now}
  this.pbd.environment(this);
  if(timing){const now=performance.now();timing.grains+=now-start;start=now}
  if(this.pbd.transform||areas.units||areas.changed&&this.bodies.some(b=>b.art.units)){areas.dirty=true;this.lab.settle()}
  const heatTime=timing&&performance.now();
  this.transferHeat();
  if(timing)timing.reactions=(timing.reactions||0)+performance.now()-heatTime;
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
  // Keep the iteration order fixed while synchronous fractures append
  // or replace bodies. Only copy references, never the material graph.
  const scan=this.thermalOrder;
  for(const b of this.bodies)scan.push(b);
  for(const b of scan){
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
   if(o.thrown&&b.speed<=s*.38)o.thrown=false;
   if(areas.indexed&&!areas.dirty&&(x!==b.position.x||y!==b.position.y||
      o.kind==='ice'||o.kind==='sponge'||o.flex&&!o.flex.resting161||o.relax))areas.refit(b)
  }
  scan.length=0;
  areas.end();
  Shapes.Ash.animate(this);
  if(areas.jelly||areas.changed)this.carry();
  const sources=this.fireSources??=new Set();
  for(const b of this.bodies){
   const o=b.art;
   if(b.label==='wood'&&o.fire)sources.add(o.fireSource??b.id);
   else if(b.label==='ice'&&o.heat>0||b.label==='sponge'&&o.resizing||
           b.label==='coal'&&o.fire)areas.queue.push(b)
  }
  this.wakeMeltingStacks();
  if(this.materialsNeeded&&!this.orderly&&Math.round(this.t*60)%10===0)this.checkField();
  this.count=sources.size;sources.clear();
  if(timing){
   let parts=0;
   detail.wakes+=Sleeping.wakes-beforeWake;
   detail.active=detail.parked=detail.asleep=0;
   for(const b of this.bodies){
    parts+=Math.max(1,b.parts.length-1);
    if(b.isSleeping&&!b.isStatic)detail.asleep++;
    const r=b.art.flex,k=this.p2.records.get(b)?.k;
    if(k&&this.p2.world.materials.moving.has(k))detail.active++;
    else if(r){if(r.resting161)detail.parked++;else detail.active++}
   }
   const diag=timing.collision??={parts:0,steps:0,checks:0,possible:0,culled:0};
   diag.parts=parts;diag.steps+=this.lastSubsteps;
   diag.checks+=Contours.stats.checks+this.p2.frame.requests+this.p2.frame.partChecks;
   diag.possible+=this.p2.rt.index.pairs.rigidCount;diag.culled+=Contours.stats.culled+Math.max(0,this.p2.frame.checks-this.p2.frame.requests)
  }
  if(this.count>=3&&!this.won){this.won=true;this.notify('fire')}
 }
}
if(typeof module!=='undefined')module.exports=Sandbox;else root.Sandbox=Sandbox;
})(globalThis,typeof require==='function'?require('./world.js'):globalThis.KubikiWorld,typeof require==='function'?require('./water.js'):globalThis.Water,typeof require==='function'?require('./grains.js'):globalThis.Grains);

