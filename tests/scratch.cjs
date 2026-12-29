'use strict';
// Exercise the lifetime boundary between a visible collisionEnd, a free
// contact record and an unrelated physical pair in the same sandbox.
const assert=require('node:assert/strict');
const {Bodies,Body}=require('../bodies'),Rigid=require('../rigid'),{Events}=require('../world');
const step=e=>Rigid.step(e,1000/60);
function check(reuse){
 const e=Rigid.create({gravity:{y:0},reuseContacts:reuse}),s=e.pairs;
 const a=Bodies.rectangle(40,40,20,20,{isSensor:true}),b=Bodies.rectangle(50,40,20,20);
 e.world.add([a,b]);
 let ended;
 Events.on(e,'collisionEnd',({pairs})=>{ended=pairs[0]});
 step(e);
 const old=s.list[0],hit=old.collision;
 assert(old.isSensor);
 old.contacts[0].normalImpulse=-100;
 old.contacts[1].tangentImpulse=.34;
 Body.translate(a,{x:120,y:0});
 step(e);
 assert.equal(ended,old);
 assert.equal(ended.bodyA,a);assert.equal(hit.parentB,b);
 assert(s.protectedParts().has(a));
 e.world.remove(a);e.world.remove(b);
 step(e);
 if(!reuse){
  assert.equal(ended.bodyA,a);assert.equal(hit.parentB,b);
  assert.equal(s.freePairs.length+s.freeHits.length,0);return
 }
 assert.equal(s.freePairs[0],old);assert.equal(s.freeHits[0],hit);
 for(const p of [old.bodyA,old.bodyB,old.collision,hit.parentA,hit.parentB,hit.bodyA,hit.bodyB,
  hit.pair,...hit.supports,...old.contacts.map(q=>q.vertex)])assert.equal(p,null);
 const c=Bodies.rectangle(10,30,20,20),d=Bodies.rectangle(10,39,20,20);
 e.world.add([c,d]);
 let starts=0;
 Events.on(e,'collisionStart',({pairs})=>{
  const p=pairs[0];starts++;
  assert.equal(p,old);assert.equal(p.collision,hit);
  assert.equal(p.isSensor,false);assert.equal(p.timeCreated,p.timeUpdated);
  assert.equal(p.bodyA,c);assert.equal(p.bodyB,d);assert.equal(p.collision.pair,p);
  for(const q of p.contacts){
   assert.equal(q.normalImpulse,0);assert.equal(q.tangentImpulse,0);
   if(q.vertex)assert([c,d].includes(q.vertex.body))
  }
 });
 step(e);assert.equal(starts,1);
 Body.translate(c,{x:120,y:0});step(e);step(e);
 assert.equal(s.freeHits.length,1);assert.equal(s.freePairs.length,1);
 Rigid.clear(e);assert.equal(s.freeHits.length+s.freePairs.length,0)
}
check(false);check(true);
// A single large burst cannot permanently size the pool to its peak.
{
 const e=Rigid.create({reuseContacts:true,gravity:{y:0}});
 const parts=Array.from({length:48},()=>Bodies.rectangle(0,0,20,20,{isSensor:true}));
 e.world.add(parts);step(e);
 assert.equal(e.pairs.size,1128);
 for(const b of parts)e.world.remove(b);
 step(e);assert.equal(e.pairs.collisionEnd.length,1128);
 step(e);assert.equal(e.pairs.freePairs.length,1024);assert.equal(e.pairs.freeHits.length,1024)
}
console.log('OK: retired contact reuse, owner isolation, zero impulses, separate worlds and bounded storage');
// Once a crack has crossed its first link, fracture.js can rewrite the
// weights of the same neighbourhood on multiple consecutive steps.
// Compare the whole trail, including updates before visible separation.
{
 const old=require('../tools/reference.cjs')(123).Sandbox,now=require('../physics');
 const {stroke}=require('./wood-tools.cjs');
 let samples=0,changing=0;
 for(const tool of ['G','D'])for(const grain of [0,45,90,135]){
  function trace(S){
   const log=[];
   stroke(S,grain,tool,200,160,'rectangle',12,false,(sim,r,i)=>{
    const c=r?.cloud;
    log.push([i,sim.bodies.length,r?.peak,r?.front?.advance,c?.dx.slice(),c?.dy.slice(),c?.res.slice()]);
    if(S===now&&c?.intact)changing++
   });
   return log
  }
  const expected=trace(old),actual=trace(now);
  assert.deepEqual(actual,expected);samples+=actual.length
 }
 assert(changing>0);
 console.log('OK:',samples,'wood tool samples,',changing,'after weakening')
}
