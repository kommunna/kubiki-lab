'use strict';
// Sleep transitions and persistent contacts for a single Kubiki world.
// Motion filter, support ordering and event semantics compatible with
// Matter.js 0.20.0 by Liam Brummitt (MIT, vendor/Matter-LICENSE.txt).
(function(root,Runtime){
const {Events}=Runtime;
const threshold=.08,bias=.9;
function set(body,asleep){
 const was=body.isSleeping;
 body.isSleeping=asleep;
 if(asleep!==was)Sleeping.revision++;
 if(asleep){
  body.sleepCounter=body.sleepThreshold;
  body.positionImpulse.x=body.positionImpulse.y=0;
  body.positionPrev.x=body.position.x;body.positionPrev.y=body.position.y;
  body.anglePrev=body.angle;
  body.speed=body.angularSpeed=body.motion=0;
  if(!was)Events.emit(body,'sleepStart')
 }else{
  body.sleepCounter=0;
  if(was)Events.emit(body,'sleepEnd')
 }
}
function update(bodies,dt){
 const ratio=dt/Runtime.delta;
 for(let i=0;i<bodies.length;i++){
  const b=bodies[i];
  if(b.force.x||b.force.y){set(b,false);continue}
  // A move or turn since the last contact can invalidate a rest state.
  // Read the live displacement, without creating a temporary vector.
  if(b.isSleeping&&b.sleepCounter===b.sleepThreshold&&b.sleepThreshold>0&&ratio>=1&&
     b.motion===0&&b.angle===b.anglePrev&&b.position.x===b.positionPrev.x&&b.position.y===b.positionPrev.y&&
     !b.positionImpulse.x&&!b.positionImpulse.y&&!b.speed&&!b.angularSpeed)continue;
  const scale=Runtime.delta/b.deltaTime;
  const x=(b.position.x-b.positionPrev.x)*scale,y=(b.position.y-b.positionPrev.y)*scale;
  const w=(b.angle-b.anglePrev)*Runtime.delta/b.deltaTime;
  const speed=Math.sqrt(x*x+y*y),motion=speed*speed+w*w;
  b.motion=bias*Math.min(b.motion,motion)+(1-bias)*Math.max(b.motion,motion);
  if(b.sleepThreshold>0&&b.motion<threshold){
   if(++b.sleepCounter>=b.sleepThreshold/ratio)set(b,true)
  }else if(b.sleepCounter>0)b.sleepCounter--
 }
}
function afterCollisions(list,areas){
 for(let i=0;i<list.length;i++){
  const p=list[i];
  if(!p.isActive)continue;
  const a=p.bodyA.parent,b=p.bodyB.parent;
  if(a.isSleeping===b.isSleeping||a.isStatic||b.isStatic)continue;
  if((a.isSleeping?b:a).motion>threshold){
   const sleeper=a.isSleeping?a:b;
   set(sleeper,false);areas?.impact(sleeper)
  }
 }
}
const Sleeping={set,update,afterCollisions,revision:0};

function hash(a,b){
 const h=Math.imul(a,73856093)^Math.imul(b,19349663);
 return h^(h>>>16)
}
function support(){
 return {vertex:null,normalImpulse:0,tangentImpulse:0,ax:0,ay:0,bx:0,by:0,armA:0,armB:0}
}
class Pair{
 constructor(){
  this.contacts=[support(),support()]
 }
 bind(c,stamp){
  const a=c.bodyA,b=c.bodyB;
  // Refitting a fragment can change its id while its previous end
  // event is still pending. Never derive the stored keys from live ids.
  this.left=a.id;this.right=b.id;
  this.bodyA=a;this.bodyB=b;this.collision=c;
  this.isSensor=a.isSensor||b.isSensor;
  this.timeCreated=stamp;
  this.lastDt=0;this.isActive=false;this.contactCount=0;
  this.revA=this.revB=-1;this.nx=this.ny=0;this.reused=false;
  c.pair=this
 }
 get id(){return this.left.toString(36)+':'+this.right.toString(36)}
}
// Keep the familiar scalar reaction across neighbouring features within
// the same patch. Only identical anchors can reuse the local lever cache.
function refresh(p,c,stamp,prior){
 const a=c.parentA,b=c.parentB,points=p.contacts;
 const ra=a.shapeRevision,rb=b.shapeRevision;
 const u=c.supports[0],v=c.supports[1],nx=c.normal.x,ny=c.normal.y;
 const geometry=p.revA===ra&&p.revB===rb;
 const solid=a.parts.length<=2&&b.parts.length<=2;
 const valid=geometry&&p.nx*nx+p.ny*ny>0;
 if(points[1].vertex===u||points[0].vertex===v){
  const first=points[0];points[0]=points[1];points[1]=first
 }
 // Multi-span normals can be internal seams. Their actual pressure
 // direction is established later by preparePositions on the outer face.
 if(!geometry||solid&&!valid){
  points[0].normalImpulse=points[0].tangentImpulse=0;
  points[1].normalImpulse=points[1].tangentImpulse=0
 }
 p.reused=valid&&p.isActive&&points[0].vertex===u&&
  (c.supportCount===1||p.contactCount===2&&points[1].vertex===v);
 p.nx=nx;p.ny=ny;p.revA=ra;p.revB=rb;
 points[0].vertex=u;points[1].vertex=v;
 p.isActive=true;p.timeUpdated=stamp;p.separation=c.depth;
 p.contactCount=c.supportCount;
 // Materials can change while a pair survives. Share this pass only.
 if(prior&&prior.collision.parentA===a&&prior.collision.parentB===b){
  p.inverseMass=prior.inverseMass;p.friction=prior.friction;
  p.frictionStatic=prior.frictionStatic;p.restitution=prior.restitution;p.slop=prior.slop
 }else{
  p.inverseMass=a.inverseMass+b.inverseMass;
  p.friction=Math.min(a.friction,b.friction);
  p.frictionStatic=Math.max(a.frictionStatic,b.frictionStatic);
  p.restitution=Math.max(a.restitution,b.restitution);
  p.slop=Math.max(a.slop,b.slop)
 }
}
// Keep insertion order for the solver, and a separate numeric index for
// narrow-phase lookups. No string keys in the frame loop. Backward shifts
// on deletion preserve probe chains without leaving tombstones behind.
class PairStore{
 constructor(reuse=false){
  // The sandbox consumes its contact events synchronously. Separate
  // public PairStore clients can retain event objects indefinitely.
  this.reuse=reuse;
  this.freePairs=[];this.freeHits=[];
  this.list=[];this.collisionStart=[];this.collisionActive=[];this.collisionEnd=[];
  this.slots=new Array(32).fill(null);this.size=0;
  this.held=null
 }
 // During a burst, every tear consults the same support owners. Build
 // their set only on the first request. References survive through the
 // end event and are dropped when the next contact pass starts.
 protectedParts(){
  if(!this.held){
   const held=this.held=new Set();
   for(const list of [this.list,this.collisionEnd])for(let i=0;i<list.length;i++){
    const p=list[i];held.add(p.bodyA);held.add(p.bodyB)
   }
  }
  return this.held
 }
 // Retire last step's end events only after the next search. Dormant
 // supports remain in list. Never retain a fragment through the pool.
 recycle(){
  const end=this.collisionEnd;
  for(let i=0;i<end.length;i++){
   const p=end[i],c=p.collision;
   if(this.freeHits.length<1024){
    c.bodyA=c.bodyB=c.parentA=c.parentB=c.pair=null;
    c.supports[0]=c.supports[1]=null;
    this.freeHits.push(c)
   }
   if(this.freePairs.length<1024){
    p.bodyA=p.bodyB=p.collision=null;
    for(let k=0;k<2;k++){
     const v=p.contacts[k];v.vertex=null;v.normalImpulse=v.tangentImpulse=0
    }
    this.freePairs.push(p)
   }
   if(this.freePairs.length===1024&&this.freeHits.length===1024)break
  }
 }
 clear(){
  this.freePairs.length=this.freeHits.length=0;
  this.held=null;
  this.list.length=this.collisionStart.length=this.collisionActive.length=this.collisionEnd.length=0;
  this.slots=new Array(32).fill(null);this.size=0
 }
 find(a,b){
  const slots=this.slots,mask=slots.length-1;
  let j=hash(a,b)&mask,p;
  while((p=slots[j])){
   if(p.left===a&&p.right===b)return p;
   j=(j+1)&mask
  }
  return null
 }
 insert(p){
  const slots=this.slots,mask=slots.length-1;
  let j=hash(p.left,p.right)&mask;
  while(slots[j])j=(j+1)&mask;
  slots[j]=p;this.size++
 }
 grow(){
  const slots=this.slots;
  this.size=0;this.slots=new Array(slots.length*2).fill(null);
  for(let i=0;i<slots.length;i++)if(slots[i])this.insert(slots[i])
 }
 remove(p){
  const slots=this.slots,mask=slots.length-1;
  let hole=hash(p.left,p.right)&mask;
  while(slots[hole]!==p){
   if(!slots[hole])throw Error('Missing contact in pair store');
   hole=(hole+1)&mask
  }
  let j=(hole+1)&mask;
  while(slots[j]){
   const q=slots[j],home=hash(q.left,q.right)&mask;
   if(((j-home)&mask)>=((j-hole)&mask)){slots[hole]=q;hole=j}
   j=(j+1)&mask
  }
  slots[hole]=null;this.size--
 }
 update(hits,stamp){
  this.held=null;
  const list=this.list,start=this.collisionStart,active=this.collisionActive,end=this.collisionEnd;
  if(this.reuse&&end.length)this.recycle();
  let ns=0,na=0,ne=0,keep=0,prior=null,reused=0;
  for(let i=0;i<hits.length;i++){
   const c=hits[i];
   let p=c.pair;
   if(!p){
    if(this.size*2>=this.slots.length)this.grow();
    p=this.freePairs.pop()||new Pair();p.bind(c,stamp);
    this.insert(p);
    start[ns++]=p;list.push(p)
   }else if(p.isActive)active[na++]=p;
   refresh(p,c,stamp,prior);prior=p;
   if(p.reused)reused++
  }
  this.reused=reused;
  for(let i=0;i<list.length;i++){
   const p=list[i];
   if(p.timeUpdated<stamp){
    p.isActive=false;p.contactCount=0;
    // Keep dormant supports for wake-up. An ended pair must remain
    // readable until the fracture pass has finished borrowing parts.
    if(!(p.bodyA.sleepCounter>0&&p.bodyB.sleepCounter>0)){
     this.remove(p);end[ne++]=p;continue
    }
   }
   list[keep++]=p
  }
  list.length=keep;start.length=ns;active.length=na;end.length=ne
 }
}
const api={Sleeping,PairStore};
if(typeof module!=='undefined')module.exports=api;else root.Contacts=api
})(globalThis,typeof require==='function'?require('./world.js'):globalThis.KubikiWorld);
