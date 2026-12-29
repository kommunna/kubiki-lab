'use strict';
// In addition to comparing trajectories, check the exact inputs to
// the following step: expanded bounds, contacts and warm-start values.
const assert=require('node:assert/strict');
const old=require('../tools/reference.cjs')(122);
const current={Sandbox:require('../physics'),RigidBodies:require('../bodies'),
 Contacts:require('../contacts'),Shapes:require('../shapes')};
const make=require('./contour-scene');
const builds=[old,current];
const scenes=builds.map(v=>make(v.Sandbox,v.Shapes,{...v.RigidBodies,Sleeping:v.Contacts.Sleeping}));
let verified=0,spans=0,impulses=0;
function compare(a,b){
 assert.equal(a.bodies.length,b.bodies.length);
 for(let i=0;i<a.bodies.length;i++){
  const p=a.bodies[i],q=b.bodies[i];
  assert.deepEqual(p.positionPrev,q.positionPrev);
  assert.equal(p.anglePrev,q.anglePrev);
  assert.equal(p.parts.length,q.parts.length);
  for(let j=0;j<p.parts.length;j++){
   const u=p.parts[j].bounds,v=q.parts[j].bounds;
   assert.equal(u.min.x,v.min.x);assert.equal(u.min.y,v.min.y);
   assert.equal(u.max.x,v.max.x);assert.equal(u.max.y,v.max.y);
   spans++
  }
 }
 const list=a.engine.pairs.list,other=b.engine.pairs.list;
 assert.equal(list.length,other.length);
 for(let i=0;i<list.length;i++){
  const p=list[i],q=other[i];
  assert.equal(p.contactCount,q.contactCount);
  assert.equal(p.separation,q.separation);
  assert.deepEqual(p.collision.normal,q.collision.normal);
  for(let j=0;j<p.contactCount;j++){
   const u=p.contacts[j],v=q.contacts[j];
   assert.equal(u.vertex.index,v.vertex.index);
   assert.equal(u.normalImpulse,v.normalImpulse);
   assert.equal(u.tangentImpulse,v.tangentImpulse);
   impulses++
  }
 }
 const state=b.engine.detector.contours.solver;
 if(state.left){
  assert(state.left.every(x=>x===null));
  assert(state.right.every(x=>x===null))
 }
 verified++
}
for(const kind of ['arc','metal','timber','rock','ring']){
 const rooms=scenes.map(v=>v.grid(kind,'pile',24));
 for(let step=0;step<60;step++){
  for(let k=0;k<2;k++){
   const s=rooms[k],b=s.bodies[6],body=builds[k].RigidBodies.Body;
   if(step===15){body.setAngularVelocity(b,-.12);body.setVelocity(b,{x:-.6,y:-1})}
   if(step===25)s.restore(s.snapshot());
   if(step===38)s.remove(b);
   s.tick()
  }
  compare(...rooms)
 }
}
// A retired support cannot be given to a fragment on the same step.
{
 const {Bodies,Body}=current.RigidBodies,R=require('../rigid'),e=R.create({gravity:{y:0}});
 const a=Bodies.rectangle(40,40,20,20,{isSensor:true}),b=Bodies.rectangle(50,40,20,20);
 e.world.add([a,b]);R.step(e,1000/60);
 const p=e.pairs;
 assert.equal(p.held,null);
 const live=p.protectedParts();
 assert(live.has(a)&&live.has(b));assert.equal(live,p.protectedParts());
 Body.translate(a,{x:70,y:0});R.step(e,1000/60);
 assert.equal(p.list.length,0);assert.equal(p.collisionEnd.length,1);
 assert.notEqual(p.protectedParts(),live);assert(p.protectedParts().has(a));
 R.step(e,1000/60);assert.equal(p.protectedParts().size,0);
 R.clear(e);assert.equal(p.held,null)
}
// Interleave two equal-sized fits with different forces. A temporary
// workspace may be shared. A solved displacement must be private.
for(const [w,h] of [[400,14],[14,400],[240,155],[155,240],[80,80]]){
 for(const kind of ['wood','iron']){
  const sets=builds.map(({Sandbox:S,Shapes:A})=>[1,-1].map(sign=>{
   const s=new S(940,760,60);s.gravity(0,0);
   const p={x:470,y:380},b=A.create(s,kind,'rectangle',{x:p.x-w/2,y:p.y-h/2,w,h},{seed:11});
   const g=A.bendHandle(s,b,p);assert(g?.r.cloud);
   return {s,A,b,g,sign}
  }));
  const c=sets[1][0].g.r.cloud;
  assert.notEqual(c.dx.buffer,sets[1][1].g.r.cloud.dx.buffer);
  const fields=['dx','dy','vx','vy','px','py','hot','fx','fy','res'];
  for(const name of fields)assert.equal(c[name].buffer,c.dx.buffer);
  const copy=structuredClone(c);copy.dx.fill(1);
  assert(c.dx.every(x=>x===0)&&copy.dy.every(x=>x===0));
  for(let i=0;i<2;i++){
   const [u,v]=sets.map(group=>group[i].g.r);
   for(const name of ['lo','hi','paths','strip','flat','restArea'])assert.deepEqual(u[name],v[name]);
   assert.deepEqual(u.cloud.x,v.cloud.x);assert.deepEqual(u.cloud.y,v.cloud.y)
  }
  for(let n=1;n<=8;n++)for(let i=0;i<2;i++){
   const pair=sets.map(group=>group[i]);
   for(const {s,A,b,g,sign} of pair){
    if(b.art.flex!==g.r)continue;
    A.pullHandle(s,g,{x:470+sign*n*.33,y:380+sign*n*.47});
    A.stepBeam(s,b,g.r,g)
   }
   for(const name of fields)assert.deepEqual(pair[0].g.r.cloud[name],pair[1].g.r.cloud[name])
  }
 }
}
console.log('OK:',verified,'dense steps,',spans,'bounds,',impulses,'contact points, protected parts and independent deformation fields')
