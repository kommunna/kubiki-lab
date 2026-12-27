'use strict';
const assert=require('node:assert/strict');
const S=require('../physics.js'),{Body}=require('../vendor/matter.min.js'),Scene=require('./slide.js');
function run(options){
 const t=new Scene(S,Body,options);
 while(t.warm()){}
 for(let i=0;i<660;i++){
  t.step();
  assert.ok(Number.isFinite(t.travel+t.b.angle+t.b.speed));
  assert.equal(t.sim.pbd.items.length,t.count)
 }
 const detail=JSON.stringify([options,t.travel,t.maxDepth,t.spin,t.last]);
 assert.ok(t.b.isSleeping&&t.sim.pbd.idle&&t.last<640,'still active '+detail);
 assert.ok(t.spin<.85,'tumbling '+detail);
 return t
}
const flat=run({angle:0}),light=run({}),reverse=run({mirror:true}),metal=run({material:'iron'});
assert.ok(Math.abs(flat.travel)<1&&Math.abs(flat.b.angle)<.03,'drift on a flat bed');
for(const t of [light,reverse,run({mode:'lip',tilt:-10}),run({tilt:-10,drop:-12})]){
 assert.ok(t.travel>160&&t.maxDepth<24,'caught under the bank');
 assert.ok(t.moved>=6&&t.at80>0,'no displacement of the surface layer')
}
assert.ok(Math.abs(metal.travel)<6&&metal.maxDepth>light.maxDepth,'same response at different loads');
assert.ok(run({material:'rubber'}).travel<10,'lost material friction');
assert.ok(run({bar:true,material:'iron'}).travel<12,'iron bar drifted');
const smoothBar=run({bar:true,mode:'lip'}),ironBar=run({bar:true,material:'iron',mode:'lip'});
assert.ok(ironBar.travel>=80&&ironBar.travel<smoothBar.travel,'bar runout on a steep face');
assert.ok(ironBar.at80>smoothBar.at80,'no load effect over equal travel');
const shallow=run({mode:'runout'});
assert.ok(shallow.travel>160&&shallow.travel<330,'failed to stop following a grade change');
const height=shallow.b.position.y;
shallow.sim.pbd.clear();
for(let i=0;i<120;i++)shallow.step();
assert.ok(shallow.b.position.y>height+40,'support persisted after removal');
console.log('OK: sliding, contact friction, surface motion, steep lip, mirror, stopping and removal');
