'use strict';
const assert=require('node:assert/strict');
const S=require('../physics.js'),{Body}=require('../vendor/matter.min.js');
let seed=21;
const original=Math.random;
Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
function run(sim,n){for(let i=0;i<n;i++)sim.tick()}
for(const k of ['sand','powder','snow','ash']){
 const sim=new S(900,600,60);
 const plate=sim.shapes.create(sim,'iron','rectangle',{x:0,y:421,w:900,h:40});
 Body.setStatic(plate,true);
 for(let i=0;i<1900;i++)sim.grains.put(sim,k,40+(i%125)*6.5,50+Math.floor(i/125)*7);
 run(sim,145);
 const pile=sim.grains.items;
 assert.equal(pile.length,1900);
 assert.ok(pile.every(p=>p.y<plate.bounds.min.y),k+' crossed the shelf');
 assert.ok(Math.max(...pile.map(p=>p.y))-Math.min(...pile.map(p=>p.y))>60,k+' collapsed');
 sim.remove(plate);
 run(sim,85);
 assert.ok(pile.every(p=>p.y>430),k+' did not fall after removing the shelf');
 if(k==='powder'){
  pile[0].fuse=0;run(sim,140);assert.equal(sim.grains.items.length,0)
 }
 if(k==='sand'){
  sim.gravity(9,90);run(sim,230);
  // A corner pile has a sloping free face. Check both the bulk and the tail.
  assert.ok(pile.reduce((sum,p)=>sum+p.x,0)/pile.length<140);
  assert.ok(pile.every(p=>p.x<440),'support must follow gravity')
 }
}
Math.random=original;
{
 const sim=new S(1365,805,70);sim.gravity(0,0);
 const hole=sim.add('hole',1130,350,0,0,{settings:{range:3}});
 const b=sim.add('iron',96,350),p=sim.grains.put(sim,'sand',96,160);
 sim.water.pour(96,550,70,1);
 const drop=sim.water.drops[0];drop.vx=drop.vy=0;
 sim.tick();
 assert.ok(b.velocity.x>0&&b.velocity.y<0&&p.vx>0&&drop.vx>0);
 assert.ok(!hole.art.settings);
 run(sim,320);
 assert.ok(!sim.bodies.includes(b)&&sim.bodies.includes(hole));
}
console.log('OK: dense pile depth, shelf, removal, rotated gravity, chain ignition, full-field spiral');
