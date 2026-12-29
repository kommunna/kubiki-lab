'use strict';
// Exercise a native Matter world alongside Kubiki. Include sensors, sleeping
// stacks, constraint removal and key changes on an existing contact.
const assert=require('node:assert/strict');
const M=require('../tools/reference.cjs')(121).Matter;
const {Engine,Body,Bodies,Composite,Events,Constraint,Sleeping}=M;
const original=[Engine.update,M.Detector.collisions,M.Resolver.solvePosition,M.Resolver.solveVelocity];
const Rigid=require('../rigid'),{PairStore,Sleeping:Rest}=require('../contacts');
assert.deepEqual([Engine.update,M.Detector.collisions,M.Resolver.solvePosition,M.Resolver.solveVelocity],original);
function setup(custom){
 const e=(custom?Rigid:Engine).create({enableSleeping:true,positionIterations:9,velocityIterations:7,constraintIterations:6});
 const boxes=[Bodies.rectangle(350,415,850,30,{isStatic:true}),
  Bodies.rectangle(350,295,610,4,{isStatic:true,isSensor:true})];
 for(let i=0;i<96;i++){
  const b=Bodies.rectangle(55+i%12*50,379.9-Math.floor(i/12)*40,40,40,
   {restitution:i%3*.15,friction:i%2?.035:.7,frictionStatic:.85,frictionAir:.012});
  boxes.push(b)
 }
 const disk=Bodies.circle(320,25,25),pivot=Constraint.create({
  pointA:{x:235,y:25},bodyB:disk,length:85,stiffness:.8,damping:.076
 });
 Body.setAngularVelocity(disk,.146);boxes.push(disk);
 if(custom)e.world.add([...boxes,pivot]);else Composite.add(e.world,[...boxes,pivot]);
 const events=[];
 Events.on(e,'beforeUpdate beforeSolve collisionStart collisionActive collisionEnd afterUpdate',v=>{
  events.push(v.name,v.timestamp,v.delta,v.pairs?.length)
 });
 return {e,boxes,pivot,events}
}
const old=setup(false),current=setup(true);
function advance({e,boxes,pivot,events},step,i){
 events.length=0;
 if(i===18){if(step===Rigid.step)e.world.remove(pivot);else Composite.remove(e.world,pivot)}
 if(i===25)boxes[10].id=M.Common.nextId();
 if(i===37)(step===Rigid.step?Rest:Sleeping).set(boxes[24],true);
 if(i===43)Body.applyForce(boxes[24],boxes[24].position,{x:.002,y:-.04});
 if(i===74)Body.setAngularVelocity(boxes[29],-.085);
 if(i===86)(step===Rigid.step?Rigid:Engine).clear(e);
 if(i===87)e.world.isModified=true;
 step(e,1000/60/(i%11===5?4:1))
}
let pairs=0,impulses=0;
for(let i=0;i<135;i++){
 advance(old,Engine.update,i);advance(current,Rigid.step,i);
 assert.deepEqual(current.events,old.events,'events '+i);
 const x=old.e.pairs.list,y=current.e.pairs.list;
 assert.equal(x.length,y.length);
 for(let j=0;j<x.length;j++){
  const a=x[j],b=y[j];pairs++;
  assert.equal(a.separation,b.separation);
  assert.equal(a.contactCount,b.contactCount);
  assert.equal(a.isActive,b.isActive);
  for(let k=0;k<a.contactCount;k++){
   const p=a.contacts[k],q=b.contacts[k];impulses++;
   assert.equal(p.normalImpulse,q.normalImpulse);
   assert.equal(p.tangentImpulse,q.tangentImpulse);
   assert.equal(p.vertex.index,q.vertex.index)
  }
 }
 for(let j=0;j<old.boxes.length;j++){
  const a=old.boxes[j],b=current.boxes[j];
  for(const key of ['position','positionPrev','velocity','angle','angularVelocity',
   'anglePrev','positionImpulse','constraintImpulse','isSleeping','sleepCounter','motion','bounds']){
   assert.deepEqual(a[key],b[key],key+' at step '+i+', body '+j)
  }
 }
}
assert(current.e.pairs instanceof PairStore);
console.log('OK: 135 steps, events, sensors, pin, wake, reset, refit,',pairs,'pairs,',impulses,'contact impulses')
