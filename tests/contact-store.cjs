'use strict';
const assert=require('node:assert/strict');
const M=require('../tools/reference.cjs')(121).Matter;
const Rigid=require('../rigid'),{PairStore,Sleeping}=require('../contacts');
const {Body,Bodies,Composite,Events}=M;
// Reference lifecycle for repeated growth, removal in the middle of
// probe chains, dormant pairs, swapped supports and reusing a body id.
function feature(i){
 const a=Bodies.rectangle(0,0,10,10),b=Bodies.rectangle(0,9,10,10);
 a.id=i*8192+1;b.id=a.id+1024;
 return [a,b]
}
const bodies=Array.from({length:384},(_,i)=>feature(i));
const store=new PairStore(),expected=M.Pairs.create();
function collide(a,b,p,flip){
 const c=p?.collision||M.Collision.create(a,b);
 c.collided=true;c.depth=1;c.supportCount=2;
 c.supports[0]=b.vertices[flip?1:0];c.supports[1]=b.vertices[flip?0:1];
 return c
}
let comparisons=0;
for(let step=0;step<80;step++){
 const next=[],control=[];
 for(let i=0;i<bodies.length;i++){
  const [a,b]=bodies[i];
  if(i===5&&step===20)a.id++;
  a.sleepCounter=b.sleepCounter=(i+step)%17<6?10:0;
  if((i*37+step*13)%11<4)continue;
  const k=M.Pair.id(a,b),p=store.find(a.id,b.id),q=expected.table[k];
  assert.equal(!!p,!!q);
  next.push(collide(a,b,p,step%2));
  control.push(collide(a,b,q,step%2))
 }
 store.update(next,step);M.Pairs.update(expected,control,step);
 for(const key of ['list','collisionStart','collisionActive','collisionEnd']){
  assert.deepEqual(store[key].map(p=>p.id),expected[key].map(p=>p.id))
 }
 assert.equal(store.size,expected.list.length);
 for(let j=0;j<store.list.length;j++){
  const p=store.list[j],q=expected.list[j];
  assert.equal(store.find(p.left,p.right),p);
  assert.equal(p.isActive,q.isActive);assert.equal(p.contactCount,q.contactCount);
  for(let k=0;k<2;k++){
   assert.equal(p.contacts[k].vertex,q.contacts[k].vertex);
   assert.equal(p.contacts[k].normalImpulse,q.contacts[k].normalImpulse);
   p.contacts[k].normalImpulse=q.contacts[k].normalImpulse=-step-k
  }
  comparisons++
 }
}
store.clear();assert.equal(store.size,0);assert(store.slots.every(p=>!p));
// Two separate feet, each made of narrow pieces. One pressure direction
// per pair of parents, without losing the individual torques or events.
function bench(custom){
 const e=(custom?Rigid:M.Engine).create({enableSleeping:true,positionIterations:9,velocityIterations:7});
 const part=(x,y)=>Bodies.rectangle(x,y,9,20);
 const feet=y=>Body.create({parts:[-55,-45,-35,35,45,55].map(x=>part(x,y))});
 const floor=feet(20),object=feet(.4);
 Body.setStatic(floor,true);
 Body.setVelocity(object,{x:.18,y:.25});
 if(custom)e.world.add([floor,object]);else Composite.add(e.world,[floor,object]);
 return {e,object}
}
const old=bench(false),fresh=bench(true);
let merged=0;
for(let i=0;i<180;i++){
 if(i===90){
  for(const {object:b} of [old,fresh])Body.applyForce(b,{x:40,y:0},{x:.001,y:-.01})
 }
 M.Engine.update(old.e,1000/60);Rigid.step(fresh.e,1000/60);
 const stats=fresh.e.detector.contours.solver;
 if(!i){assert.equal(stats.rows,6);assert.equal(stats.manifolds,1);assert.equal(stats.batches,1)}
 merged+=stats.rows-stats.manifolds;
 for(const key of ['position','velocity','angle','angularVelocity','isSleeping','sleepCounter']){
  assert.deepEqual(fresh.object[key],old.object[key])
 }
 const pairs=fresh.e.pairs.list;
 assert.equal(pairs.length,old.e.pairs.list.length);
 for(let j=0;j<pairs.length;j++){
  for(let k=0;k<pairs[j].contactCount;k++){
   for(const key of ['normalImpulse','tangentImpulse']){
    assert.equal(pairs[j].contacts[k][key],old.e.pairs.list[j].contacts[k][key])
   }
  }
 }
}
assert(merged>0);
// The game step, including an explicit wake-up, must work while the
// legacy entry points are unavailable. Only this test process is patched.
// Body construction still belongs to Matter, including initial flags.
const box=Bodies.rectangle(0,0,10,10),floor=Bodies.rectangle(0,10,50,10,{isStatic:true});
const saved=[];
try{
 for(const [obj,keys] of [[M.Sleeping,['set','update','afterCollisions']],
  [M.Pairs,['create','update','clear']],[M.Pair,['id','create','update','setActive']]]){
  for(const k of keys){
   saved.push([obj,k,obj[k]]);
   obj[k]=()=>assert.fail('legacy call '+k)
  }
 }
 const e=Rigid.create({enableSleeping:true});
 e.world.add([box,floor]);
 const events=[];
 Events.on(box,'sleepStart sleepEnd',ev=>events.push(ev.name));
 for(let i=0;i<120;i++)Rigid.step(e,1000/60);
 assert(box.isSleeping);
 Body.applyForce(box,box.position,{x:0,y:-.001});
 Rigid.step(e,1000/60);
 assert(!box.isSleeping);
 Sleeping.set(box,true);Sleeping.set(box,true);Sleeping.set(box,false);
 assert.deepEqual(events,['sleepStart','sleepEnd','sleepStart','sleepEnd']);
 Rigid.clear(e);assert.equal(e.pairs.size,0)
}finally{for(const [obj,k,fn] of saved)obj[k]=fn}
console.log('OK:',comparisons,'pair states,',merged,'merged pressure projections, two feet, sleep, wake and independent store')
