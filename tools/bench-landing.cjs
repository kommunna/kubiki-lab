'use strict';
// Run with a separate checkout of the previous release, e.g.
// node tools/bench-landing.cjs ../v85 [--all]
const assert=require('node:assert/strict'),path=require('node:path');
const Scene=require('../tests/landing.js');
const [before,after]=[path.resolve(process.argv[2]),path.resolve(__dirname,'..')].map(root=>
 [require(path.join(root,'physics.js')),require(path.join(root,'vendor/matter.min.js')).Body]);
function run(options){
 const trials=[before,before,after].map(build=>new Scene(...build,options));
 for(const t of trials)while(t.warm()){}
 const [old,off]=trials;
 const original=old.sim.pbd.slopeContact;
 let used=0;
 assert.equal(typeof original,'function','the first build must be v85');
 old.sim.pbd.slopeContact=function(...args){
  const active=original.apply(this,args);
  if(active)used++;
  return active
 };
 off.sim.pbd.slopeContact=()=>false;
 const grains=t=>t.sim.pbd.items.map(p=>[p.x,p.y,p.vx,p.vy,p.r,p.rest]);
 for(const t of trials.slice(1)){
  assert.deepEqual(t.b.position,old.b.position);
  assert.equal(t.b.angle,old.b.angle);assert.equal(t.b.mass,old.b.mass);
  assert.deepEqual(grains(t),grains(old))
 }
 for(let f=0;f<360;f++)for(const t of trials){
  t.step();assert.equal(t.sim.pbd.items.length,t.count);
  assert.ok(Number.isFinite(t.travel+t.b.angle+t.b.speed))
 }
 const metrics=t=>[t.travelMax,t.rise,t.depth,t.spin*180/Math.PI,t.last,t.b.isSleeping&&t.sim.pbd.idle?1:0];
 console.log(options.seed,options.mode,options.angle,options.tilt,old.count,used,
  ...trials.map(t=>metrics(t).map(x=>+x.toFixed(2)).join('/')))
}
const all=process.argv.includes('--all');
console.log('seed shape bank tilt grains v85_assist_ticks | maximum_dx/rise/depth/turn_deg/last_active/asleep for v85, v85 disabled, v86');
for(const seed of all?[52,21,134]:[52]){
 for(const mode of ['bridge','cross','step']){
  for(const angle of [0,24,31])for(const tilt of [0,-22]){
   if(!all&&!(angle===24&&(!tilt||mode==='bridge')||angle===0&&mode==='bridge'&&!tilt))continue;
   run({mode,angle,tilt,seed})
  }
 }
}
