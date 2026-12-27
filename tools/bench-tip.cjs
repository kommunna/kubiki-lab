'use strict';
// node tools/bench-tip.cjs ../v84
const assert=require('node:assert/strict'),path=require('node:path');
const Scene=require('../tests/tip.js');
const builds=[path.resolve(process.argv[2]),path.resolve(__dirname,'..')].map(root=>
 [require(path.join(root,'physics.js')),require(path.join(root,'vendor/matter.min.js')).Body]);
function pair(options){
 const trials=builds.map(args=>new Scene(...args,options));
 for(const t of trials)while(t.warm()){}
 const [a,b]=trials;
 assert.deepEqual(a.b.position,b.b.position);assert.equal(a.b.angle,b.b.angle);
 assert.deepEqual(a.origin,b.origin);
 for(let i=0;i<a.count;i++)assert.equal(a.sim.pbd.items[i].y,b.sim.pbd.items[i].y);
 const steps=options.mode==='pile'?540:360;
 for(let f=0;f<steps;f++)for(const t of trials){
  t.step();
  assert.ok(Number.isFinite(t.b.angle+t.b.speed+t.travel));
  assert.equal(t.sim.pbd.items.length,t.count)
 }
 return trials
}
const seeds=[21,52,134];
console.log('bed: first step below 5 degrees / final tilt / final sleep, base then current');
for(const material of ['wood','iron','stone'])for(const angle of [30,45,70,77]){
 const trials=pair({material,angle});
 console.log('bed',material,angle,...trials.flatMap(t=>[t.flat||'>360',+t.tilt.toFixed(2),+t.b.isSleeping]))
}
console.log('pile: first step below 5 degrees / grains moved horizontally >6 px / last active tick, base then current');
for(const material of ['wood','iron','stone'])for(const angle of [45,70]){
 const trials=pair({mode:'pile',material,angle});
 console.log('pile',material,angle,...trials.flatMap(t=>[t.flat||'>540',t.displaced,t.last]))
}
console.log('roll: distance over 360 ticks for each seed, then medians, base then current');
for(const [material,radius] of [['wood',30],['iron',55]])for(const angle of [0,5,7,8,9,10,12,16]){
 const sets=[[],[]];
 for(const seed of seeds){
  const trials=pair({mode:'roll',material,angle,radius,seed});
  trials.forEach((t,i)=>sets[i].push(+t.travel.toFixed(1)))
 }
 console.log('roll',material,angle,...sets.flat(),...sets.map(a=>a.sort((x,y)=>x-y)[1]))
}
