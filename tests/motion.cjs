'use strict';
// Equivalence at the two new broad phases, including rotations and holes.
const assert=require('node:assert/strict');
const S=require('../physics.js'),Trial=require('./avalanche.js');
const {Body}=require('../vendor/matter.min.js');
const t=new Trial(S,7,3200,97),{sim:s,q}=t;
const points=[{x:320,y:146},{x:845,y:146}];
for(let i=0;i<20;i++)points.push({x:840-i*26,y:340},{x:827-i*26,y:174});
const tool=s.shapes.draw(s,'iron',points,10,false);
const box=s.shapes.create(s,'iron','rectangle',{x:490,y:470,w:300,h:12});
for(const b of [tool,box,...['cube','brick','glass','bomb'].map((k,i)=>s.add(k,200+i*130,560))]){
 for(const angle of [0,.001,.57,1.56,2.1,-.36]){
  Body.setAngle(b,angle);
  const {min,max}=b.bounds;
  q.contact.frame(b);
  for(let i=0;i<1500;i++){
   const p={x:min.x-5+t.random()*(max.x-min.x+10),y:min.y-5+t.random()*(max.y-min.y+10),vx:1,vy:1};
   const a={...p},r=.01+t.random()*6.65;
   const hit=s.water.collide(p,b,r,s,true);
   assert.equal(q.contact.resolve(s,b,a,r),!!hit);
   assert.equal(a.x,p.x);assert.equal(a.y,p.y)
  }
 }
}
console.log('OK: 54,000 position checks, stock blocks, comb, blade and rotated corners');
function make(enabled){
 const t=new Trial(S,7,1400,12),{sim,q}=t;
 q.movingGroups=enabled;
 sim.hold(sim.shapes.draw(sim,'iron',points,10,false),{x:620,y:180},[sim.bodies[0]],0);
 sim.shapes.create(sim,'cube','rectangle',{x:300,y:390,w:540,h:10});
 return t
}
const a=make(true),b=make(false);
let seen=false;
for(let f=0;f<77;f++){
 for(const t of [a,b])t.withSeed(()=>{
  const {sim,q}=t;
  if(f===5)q.blast(sim,240,100,103);
  if(f===12)sim.gravity(9.81,90);
  if(f===24)sim.release();
  if(f===30)sim.remove(sim.bodies[0]);
  if(f===35)q.items.splice(120,250);
  if(f===48)sim.gravity(9.81,0);
  if(f<24)sim.move({x:620+225*Math.sin(f*.4),y:120+f*10},(f+1)*1000/60);
  sim.tick()
 });
 seen||=a.q.grouped>0;
 assert.equal(b.q.grouped,0);
 assert.equal(a.q.items.length,b.q.items.length);
 for(let i=0;i<a.q.items.length;i++){
  const p=a.q.items[i],r=b.q.items[i];
  if(p.x!==r.x||p.y!==r.y||p.vx!==r.vx||p.vy!==r.vy||
     !!p.support!==!!r.support||p.rest!==r.rest)assert.fail('step '+f+' grain '+i)
 }
}
assert.ok(seen);
a.sim.clear();assert.equal(a.q.grouped,0);
console.log('OK: moving parcels, sweep and split, gravity, eraser, removal, clear');

// Compare the entire swept-segment result, not only the hit boolean.
// Rebuild at every pose so that a previous frame cannot hide a candidate.
const Grains=require('../grains.js');
for(const angle of [0,.785398,1.56,2.1,-.36]){
 Body.setAngle(tool,angle);
 q.overload=true;s.tick();
 const flow=q.flow,solids=s.bodies.filter(b=>!b.isSensor&&!b.pocket);
 flow.prepare(s,q.items.length);flow.geometry(s,solids);
 assert.ok(flow.index);
 for(let i=0;i<2000;i++){
  const p={x:t.random()*s.w,y:t.random()*s.h,r:1+t.random()*3};
  const dx=(t.random()-.5)*(i%2?14:80),dy=(t.random()-.5)*16;
  const list=flow.index.query(p,Math.max(Math.abs(dx),Math.abs(dy)),solids);
  const ref=Grains.clearance(p,dx,dy,solids);
  assert.equal(Grains.clearance(p,dx,dy,list||[]),ref);
  assert.equal(flow.faces.blocked(p,dx,dy,list||[]),ref<1);
  assert.equal(flow.faces.blocked(p,dx,dy,solids),ref<1)
 }
}
console.log('OK: 10,000 indexed and complete segment queries, including long moves');
