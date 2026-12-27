'use strict';
// Exercise the old and batched paths on identical substeps, including
// the last scratch record and overloaded contacts. No timing assertions.
const assert=require('node:assert/strict');
const S=require('../physics.js'),Trial=require('./avalanche.js');
const t=new Trial(S,7,3200),{sim,q}=t;
sim.tick();
assert.ok(q.kernel?.burst);
assert.equal(q.burst,false);
q.blast(sim,3000,3000,100);
assert.equal(q.burst,false);
const n=q.items.length;
function scan(batch){
 q.burst=batch;
 q.cacheSupports=false;
 q.overload=false;
 const count=q.neighbours(n,q.pitch,.6,.8);
 return {pairs:q.pairs.slice(0,count),overload:q.overload,degree:q.degree.slice(0,n),
  seat:q.seat.slice(0,n),next:q.next.slice(0,n),first:q.first.slice()}
}
const x=q.x.slice(),y=q.y.slice();
for(const cluster of [1,13,14,24,25,26,40]){
 q.x.set(x);q.y.set(y);
 q.x.fill(25,0,cluster);q.y.fill(400,0,cluster);
 const old=scan(false);
 assert.equal(old.overload,cluster>=14);
 assert.deepEqual(scan(true),old)
}
// Compare the tile union and the rim with the scalar wakeBox path.
// Include all corners, pre-existing support changes and interior gaps.
for(const p of q.items){p.x=t.random()*sim.w;p.y=t.random()*sim.h}
for(let i=0;i<4;i++)Object.assign(q.items[i],{x:(i&1)*sim.w,y:(i>>1)*sim.h});
for(let i=0;i<n;i++)q.work[i]=i;
for(const count of [4,55,256,1024]){
 const reset=()=>{q.tiles.fill(0);q.wakeBox(85,250,135,280)};
 reset();
 for(let i=0;i<count;i++)q.wakeBox(q.items[i].x,q.items[i].y);
 const expected=q.tiles.slice();
 reset();q.wakeBatch(count);
 assert.deepEqual(q.tiles,expected)
}
sim.clear();assert.equal(q.burst,false);

// A mass toss followed by a blast, a release and a change of gravity.
// Recheck the JS-only implementation with the same sequence of inputs.
const pair=[false,true].map(fast=>{
 const scene=new Trial(S,7,1200,52);
 scene.q.batchImpulses=fast;
 scene.q.useKernel=fast;
 scene.mountPlate();
 return scene
});
function step(action){
 for(const a of pair)a.withSeed(()=>{action?.(a);a.sim.tick()});
 const [a,b]=pair.map(x=>x.q);
 assert.equal(a.idle,b.idle);
 assert.equal(a.workCount,b.workCount);
 assert.equal(a.items.length,b.items.length);
 for(let i=0;i<a.items.length;i++){
  const p=a.items[i],r=b.items[i];
  if(p.x!==r.x||p.y!==r.y||p.vx!==r.vx||p.vy!==r.vy||
     p.rest!==r.rest||p.launched!==r.launched||!!p.support!==!!r.support||
     a.locked[i]!==b.locked[i]||a.quiet[i]!==b.quiet[i]||
     a.degree[i]!==b.degree[i]||a.seat[i]!==b.seat[i])assert.fail('grain '+i+' diverged')
 }
}
function settle(){
 for(let i=0;i<950&&!pair[0].q.idle;i++)step();
 assert.ok(pair.every(a=>a.q.idle&&!a.q.burst))
}
settle();
for(let i=0;i<7;i++)step(a=>a.liftPlate(i));
assert.ok(pair[1].q.burst&&!pair[0].q.burst);
step(a=>a.q.blast(a.sim,600,520,194));
for(let f=0;f<90;f++)step(a=>{
 if(f===5)a.sim.release();
 if(f===25)a.sim.gravity(9.81,90);
 if(f===50)a.q.blast(a.sim,90,480,140)
});
step(a=>a.sim.remove(a.sim.bodies[0]));
settle();
assert.equal(pair[1].q.items.length,1200);
console.log('OK: ordered pairs, dense fallback, tile union, throw, release, blasts and sleep');
