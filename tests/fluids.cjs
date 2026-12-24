'use strict';
const assert=require('node:assert/strict');
const Sandbox=require('../physics.js');
const {Body}=require('../vendor/matter.min.js');
const w=1365,h=805,s=70;
const sim=new Sandbox(w,h,s),water=sim.water;
const run=n=>{for(let i=0;i<n;i++)sim.tick()};
const point=(x,y,kind=null)=>{
 water.pour(x,y,s,1,kind);
 return Object.assign(water.drops.at(-1),{x,y,vx:0,vy:0})
};
function conserved(n){
 assert.equal(water.drops.length,n);
 assert.ok(water.drops.every(p=>Number.isFinite(p.vx+p.vy)&&p.x>=0&&p.x<=w&&p.y>=0&&p.y<=h))
}
// The pressure of a deep pool must not squeeze water between the viewport
// and the short end of a long wall with less than one drop of clearance.
const shelf=sim.shapes.create(sim,'iron','rectangle',{x:2,y:746,w:1361,h:56});
Body.setStatic(shelf,true);
let seed=7;
const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const spacing=s*.135,cols=Math.floor(w/spacing);
for(let i=0;i<5000;i++){
 point((i%cols+.5+rand()*.01)*spacing,h-59-((i/cols|0)*.89+.5-rand()*.01)*spacing)
}
run(120);conserved(5000);
assert.ok(water.drops.every(p=>p.y<shelf.bounds.min.y));
sim.clear();
for(let i=0;i<10000;i++)point(450,300);
run(5);conserved(10000);
assert.ok(water.drops.some(p=>Math.abs(p.x-450)>s));
sim.expand(w*1.5,h*1.5,50,50);
run(2);assert.equal(water.drops.length,10000);
sim.clear();sim.gravity(0,0);
// The fine grid is rebuilt after absorption, before processing flame/grain hits.
const sponge=sim.add('sponge',350,450);
point(350,450);
point(920,355);point(1090,355,'honey');point(700,300,'acid');
for(const x of [920,1090,1200])sim.particle(x,355,0,0,7,1,'flame');
sim.grains.put(sim,'sand',700,300);
sim.tick();
assert.equal(sponge.art.water,1);
assert.deepEqual(sim.particles.map(p=>p.type),['steam','flame','flame']);
assert.equal(sim.grains.items.length,0);
assert.equal(water.drops.length,2);
assert.ok(water.drops[1].warm>sim.t);
const ferro=point(120,150,'ferro');
Object.assign(ferro,{portalAt:sim.t+.21,spike:.72,dir:-.4});
point(200,190,'acid');
const state=sim.snapshot();
water.drops[0].x=0;sim.clear();sim.restore(state);
assert.deepEqual(water.snapshot(),state.drops);
assert.deepEqual(water.drops.map(p=>p.fluid),[null,'honey','ferro','acid']);
assert.equal(water.drops[2].portalAt,ferro.portalAt);
assert.equal(water.drops[2].dir,ferro.dir);
console.log('OK: dense pool, extreme overlap, field resize, mixed liquids, grain/flame contacts and snapshots')
