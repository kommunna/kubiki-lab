'use strict';
// Run with a separate checkout of the previous release.
// node tools/bench-slide.cjs ../v86 --all
const assert=require('node:assert/strict'),path=require('node:path');
const Scene=require('../tests/slide.js');
const builds=[path.resolve(process.argv[2]),path.resolve(__dirname,'..')].map(root=>
 [require(path.join(root,'physics.js')),require(path.join(root,'vendor/matter.min.js')).Body]);
function run(options){
 const trials=builds.map(build=>new Scene(...build,options));
 for(const t of trials)while(t.warm()){}
 const [old,now]=trials;
 const grains=t=>t.sim.pbd.items.map(p=>[p.x,p.y,p.vx,p.vy,p.r,p.rest]);
 assert.deepEqual(now.b.position,old.b.position);
 assert.equal(now.b.angle,old.b.angle);assert.equal(now.b.mass,old.b.mass);
 assert.deepEqual(grains(now),grains(old));
 for(let f=0;f<720;f++)for(const t of trials){
  t.step();assert.equal(t.sim.pbd.items.length,t.count);
  assert.ok(Number.isFinite(t.travel+t.b.angle+t.b.speed))
 }
 const metrics=t=>[t.travel,t.maxDepth,t.spin*180/Math.PI,t.moved,t.at80??-1,t.last,t.b.isSleeping&&t.sim.pbd.idle?1:0];
 console.log(options.seed,options.name,old.count,...trials.map(t=>metrics(t).map(x=>+x.toFixed(2)).join('/')))
}
const all=process.argv.includes('--all');
console.log('seed case grains | dx/max_depth/max_turn_deg/moved/moved_at_80/last_active/asleep for v86, v87');
const cases={
 flat:{angle:0},gentle:{angle:14},bank:{},mirror:{mirror:true},aligned:{tilt:25},
 lip:{mode:'lip',tilt:-10},runout:{mode:'runout'},embedded:{drop:-12,tilt:-10},
 wood:{material:'wood'},rubber:{material:'rubber'},iron:{material:'iron'},
 bar:{bar:true},ironBar:{bar:true,material:'iron'},
 steepBar:{mode:'lip',bar:true},steepIron:{mode:'lip',bar:true,material:'iron'}
};
for(const seed of all?[52,21,134]:[Number(process.argv[3])||52]){
 for(const [name,opts] of Object.entries(cases))run({seed,name,...opts})
}
