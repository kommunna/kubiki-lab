'use strict';
// Compare the actual v131 engine with the current one. No tolerance for a
// changed lever arm, impulse, sleep state or contact order after grouping.
const assert=require('node:assert/strict'),ref=require('../tools/reference.cjs')(131);
const now={Sandbox:require('../physics'),Shapes:require('../shapes'),
 RigidBodies:require('../bodies'),Contacts:require('../contacts'),Contours:require('../contours')};
const make=require('./contour-scene');
const builds=[ref,now].map(v=>({...v,...make(v.Sandbox,v.Shapes,{...v.RigidBodies,Sleeping:v.Contacts.Sleeping})}));
let ticks=0,points=0,groups=0,duplicates=0,reused=0;
function equal(a,b){
 assert.equal(a.bodies.length,b.bodies.length);
 for(let i=0;i<a.bodies.length;i++){
  const u=a.bodies[i],v=b.bodies[i];
  for(const key of ['position','positionPrev','velocity','positionImpulse']){
   assert.equal(u[key].x,v[key].x);assert.equal(u[key].y,v[key].y)
  }
  for(const key of ['angle','angularVelocity','anglePrev','motion','isSleeping','sleepCounter'])assert.equal(u[key],v[key])
 }
 const p=a.engine.pairs,q=b.engine.pairs;
 for(const name of ['list','collisionStart','collisionEnd','collisionActive'])assert.equal(p[name].length,q[name].length);
 for(let i=0;i<p.list.length;i++){
  const x=p.list[i],y=q.list[i],c=x.collision,d=y.collision;
  assert.equal(c.depth,d.depth);
  assert.equal(c.normal.x,d.normal.x);assert.equal(c.normal.y,d.normal.y);
  assert.equal(x.separation,y.separation);
  assert.equal(x.contactCount,y.contactCount);
  for(let j=0;j<x.contactCount;j++){
   const u=x.contacts[j],v=y.contacts[j];
   assert.equal(u.vertex.index,v.vertex.index);
   assert.equal(u.vertex.x,v.vertex.x);assert.equal(u.vertex.y,v.vertex.y);
   assert.equal(u.normalImpulse,v.normalImpulse);assert.equal(u.tangentImpulse,v.tangentImpulse);
   points++
  }
 }
 const w=b.engine.detector.contours,s=w.solver;
 assert(s.pressures<=s.rows&&s.duplicates<=s.rows-s.pressures);
 reused+=w.reused;groups+=s.rows-s.pressures;duplicates+=s.duplicates;ticks++
}
for(const name of ['metal','timber','rock','arc','ring']){
 const pair=builds.map(v=>v.grid(name,'pile',24));
 const at=[];
 for(let i=0;i<118;i++){
  for(const [k,s] of pair.entries()){
   if(i===35){
    const b=s.bodies[0],p=at[k]={...b.parts[1].position};
    s.hold(b,p,[b],0)
   }
   if(i>=35&&i<70)s.move({x:at[k].x+(i-34)*3,y:at[k].y-(i-34)*2},(i-34)*16);
   if(i===70)s.release(568);
   if(i===82)s.restore(s.snapshot());
   if(i===90)builds[k].RigidBodies.Body.setAngularVelocity(s.bodies[4],.24);
   if(i===105)s.remove(s.bodies[1]);
   s.tick()
  }
  equal(...pair)
 }
}
assert(groups>0&&duplicates>0&&reused>0);
console.log({ticks,points,groups,duplicates,reused});
// Edit only an interior part. No parent motion or change in part count.
// In particular, a previously empty corridor can now contain a contact.
{
 const {Body,Bodies}=now.RigidBodies,C=now.Contours;
 function row(y){
  return Body.create({parts:Array.from({length:34},(_,i)=>Bodies.rectangle(40+12*i,y+(i===17?6:0),10,10))})
 }
 const a=row(100),b=row(113),det={bodies:[a,b],collisions:[]};C.attach(det);
 const read=()=>C.search(det).map(c=>[c.bodyA.id,c.bodyB.id,c.depth,c.normal.x,c.normal.y]);
 const before=read();
 assert.deepEqual(read(),before);assert(det.contours.reused);
 Body.translate(a.parts[6],{x:0,y:5});
 const after=read();
 assert(det.contours.rebuilt);assert(after.length>before.length);
 const fresh={bodies:[a,b],collisions:[]};
 ref.Contours.attach(fresh);
 assert.deepEqual(after,ref.Contours.search(fresh).map(c=>[c.bodyA.id,c.bodyB.id,c.depth,c.normal.x,c.normal.y]))
}
console.log('OK: v131 motion, pressure, contact points, undo and interior refit')
if(process.argv.includes('--grid')){
 console.log('shape rows pressure_groups same_depth reused rebuilt tested131 tested132 exact131 exact132 cached indexed pruned');
 for(const name of ['metal','timber','rock','arc','ring','iron']){
  const pair=builds.map(v=>v.grid(name)),at=[],totals=new Float64Array(12);
  for(let i=1;i<=105;i++){
   for(const [k,s] of pair.entries()){
    if(i===61){
     const b=s.bodies[0],p=at[k]={...b.parts[b.parts.length>1?1:0].position};
     s.hold(b,p,[b],0)
    }
    if(i>60)s.move({x:at[k].x+3*(i-60),y:at[k].y-2*(i-60)},16*(i-60));
    s.tick()
   }
   equal(...pair);
   if(i<=60)continue;
   const [u,v]=pair.map(s=>s.engine.detector.contours),p=v.solver;
   assert(v.exact<=u.exact);
   [p.rows,p.pressures,p.duplicates,v.reused,v.rebuilt,u.tested,v.tested,u.exact,v.exact,v.cached,v.indexed,v.pruned].forEach((n,j)=>totals[j]+=n)
  }
  console.log(name,...Array.from(totals,x=>(x/45).toFixed(2)))
 }
 console.log({ticks,points,groups,duplicates,reused})
}
