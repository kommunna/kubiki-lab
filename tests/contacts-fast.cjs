'use strict';
const assert=require('node:assert/strict');
const S=require('../physics.js'),Trial=require('./avalanche.js');
const fast=new Trial(S,6,3200),plain=new Trial(S,6,3200);
plain.q.useKernel=false;
function same(label){
 const a=fast.q,b=plain.q,n=a.items.length;
 assert.equal(a.idle,b.idle,label);
 assert.equal(a.workCount,b.workCount,label);
 assert.deepEqual(a.items,b.items,label);
 for(const key of ['locked','quiet','degree','seat']){
  assert.deepEqual(a[key].subarray(0,n),b[key].subarray(0,n),key+' '+label)
 }
}
function run(count,action){
 for(let f=0;f<count;f++){
  for(const t of [fast,plain])t.withSeed(()=>{action?.(t,f);t.sim.tick()});
  if(f%30===0||f===count-1)same('step '+f)
 }
}
run(340);
assert.ok(fast.q.kernel&&!plain.q.kernel&&fast.q.idle);
run(123,({sim,q},f)=>{if(f%3===0)q.pour(sim,770,68,3)});
run(50,({sim,q},f)=>{if(!f)q.blast(sim,614,630,194)});
// Trigger the high-density fallback, then change capacity and gravity.
run(12,({sim,q},f)=>{if(!f)for(let i=0;i<38;i++)q.put(sim,'sand2',415,150)});
run(16,({sim,q},f)=>{
 if(!f)for(let i=0;i<3200;i++)q.put(sim,'sand2',100+(i%150)*7,18+Math.floor(i/150)*7);
 if(f===8)sim.gravity(9.81,90)
});
console.log('OK: accelerated and JS contacts identical including a dense pour and buffer growth');
