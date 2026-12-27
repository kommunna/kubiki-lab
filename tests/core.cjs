'use strict';
// The new rolling threshold is common to both runs. Only grouping differs.
const assert=require('node:assert/strict');
const S=require('../physics.js'),Trial=require('./avalanche.js');
const active=new Trial(S,7,3200),reference=new Trial(S,7,3200);
reference.q.adaptive=false;
const {sim,q}=active;
let frame=0,loads=0;
function compare(){
 const a=q,b=reference.q,n=a.items.length;
 assert.equal(n,b.items.length);
 assert.equal(a.idle,b.idle);
 assert.equal(a.workCount,b.workCount);
 const core=a.core;
 if(core?.count){
  assert.equal(core.grains+core.length,n);
  let count=0,last=-1;
  for(let k=0;k<core.count;k++)count+=core.groups[core.keys[k]];
  assert.equal(count,core.grains);
  for(let j=0;j<core.length;j++){
   const i=core.ids[j];
   assert.ok(i>last&&i<n);last=i
  }
  if(core.layers)loads++
 }
 for(let i=0;i<n;i++){
  const p=a.items[i],r=b.items[i];
  if(p.x!==r.x||p.y!==r.y||p.vx!==r.vx||p.vy!==r.vy||
    p.rest!==r.rest||Boolean(p.support)!==Boolean(r.support)||a.locked[i]!==b.locked[i])
   assert.fail('grain '+i+' diverged at step '+frame+JSON.stringify([p,r]));
  if(core?.count&&i<core.end&&core.groups[core.owner[i]]){
   if(!a.locked[i]||!p.rest||p.vx||p.vy||p.support)assert.fail('merged an active grain');
   if(!a.idle&&a.tiles[core.owner[i]])assert.fail('missed contact halo')
  }
 }
 for(let j=0;j<sim.bodies.length;j++){
  const x=sim.bodies[j],y=reference.sim.bodies[j];
  assert.deepEqual(x.position,y.position);
  assert.equal(x.angle,y.angle);
  assert.equal(x.isSleeping,y.isSleeping)
 }
}
function step(run){
 frame++;
 for(const t of [active,reference])t.withSeed(()=>{run?.(t.sim,t.q);t.sim.tick()});
 compare()
}
function settle(){
 for(let i=0;i<1600&&!q.idle;i++)step();
 assert.ok(q.idle,'bed failed to settle at step '+frame)
}
settle();
assert.ok(q.core.grains>1600&&q.core.count>50);
const base=q.core.grains;
console.log('Settled:',q.items.length,'grains,',base,'in',q.core.count,'units');
for(let i=0;i<123;i++)step((s,sand)=>{if(i%3===0)sand.pour(s,770,68,3)});
assert.ok(q.core.grains>base/2);
settle();
const n=q.items.length;
step(s=>s.add('iron',550,105));
for(let f=0;f<120;f++)step();
assert.ok(loads>10);
settle();
step(s=>s.remove(s.bodies[0]));settle();
// A direct write into the backing store must wake the local unit even
// when the rest of the pile is at rest.
const idx=q.items.findIndex((p,i)=>q.core.groups[q.core.owner[i]]);
assert.ok(idx>=0);
const k=q.core.owner[idx];
step((s,sand)=>{sand.items[idx].vy=-5});
assert.ok(!q.idle&&q.core.count&&!q.core.groups[k]);
settle();
const before=q.core.grains;
step((s,sand)=>sand.blast(s,614,630,194));
assert.ok((q.core?.grains||0)<before&&q.items.length===n);
for(let f=0;f<80;f++)step();
settle();
step(s=>s.shapes.erase(s,{x:300,y:700},{x:870,y:700},15));
assert.ok(q.items.length<n&&!q.idle);
settle();
step(s=>s.wind(356,695,0,-1,2));
assert.ok(!q.idle);
settle();
step(s=>s.gravity(9.81,90));
assert.equal(q.workCount,q.items.length);assert.equal(q.core,null);
settle();
assert.ok(q.core?.count);
step(s=>s.add('wood',820,340));
for(let f=0;f<115;f++)step();
step(s=>s.resize(1160,660,54));assert.equal(q.core,null);
step(s=>s.clear());assert.ok(!q.items.length&&!q.core);
console.log('OK:',frame,'identical steps, including support, blast, eraser, wind, rotated gravity and resize');
