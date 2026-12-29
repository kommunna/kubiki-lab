'use strict';
const assert=require('node:assert/strict');
const S=require('../physics.js');
let seed=17;
Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
function run(sim,n){for(let i=0;i<n;i++)sim.tick()}
{
 const sim=new S(700,500,60);
 sim.grains.pour(sim,350,460,35,'sand');
 function fire(n){
  for(let i=0;i<n;i++){
   for(let x=315;x<=385;x+=14)sim.flame(x,490,2);
   sim.tick()
  }
 }
 fire(35);
 assert.equal(sim.grains.items.length,35);
 assert.ok(sim.grains.items.some(p=>p.heat>0&&p.heat<1));
 fire(75);
 assert.equal(sim.bodies.length,0);
 assert.equal(sim.water.drops.length,35);
 assert.ok(sim.water.drops.every(p=>p.fluid==='melt'));
 const state=sim.snapshot();
 sim.paused=true;run(sim,220);assert.equal(sim.water.drops.length,35);
 sim.paused=false;
 run(sim,240);
 const glass=sim.bodies[0];
 assert.equal(sim.water.drops.length,0);
 assert.equal(sim.bodies.length,1);assert.equal(glass.label,'glass');
 assert.ok(glass.art.mesh&&glass.art.width>3*glass.art.height);
 const brick=sim.add('brick',glass.position.x,glass.bounds.min.y-95);
 require('../bodies').Body.setVelocity(brick,{x:0,y:6});
 run(sim,20);
 assert.ok(!sim.bodies.includes(glass),'cast glass must shatter on impact');
 assert.ok(sim.particles.some(p=>p.type==='shard'));
 sim.restore(state);assert.equal(sim.water.drops[0].warm,state.drops.warm[0]);
 assert.equal(sim.water.drops[0].fluid,'melt')
}
{
 const sim=new S(700,500,60);
 const steel=sim.add('iron',350,470);
 sim.water.pour(350,400,60,120);
 run(sim,60);
 for(let i=0;i<180;i++){sim.flame(350,470,6);sim.tick()}
 const peak=steel.art.heat;
 assert.ok(steel.art.coolant>0&&peak>.35&&peak<.95);
 sim.particles.length=0;run(sim,6);
 assert.ok(steel.art.heat>0&&steel.art.heat<peak);
 run(sim,180);assert.equal(steel.art.heat,0)
}
{
 const sim=new S(1000,620,60);
 const hole=sim.add('hole',500,310);
 const plate=sim.shapes.create(sim,'iron','rectangle',{x:320,y:220,w:360,h:180});
 const initial=plate.art.mesh.cells.size;
 run(sim,60);assert.ok(plate.art.mesh.cells.size<initial&&sim.bodies.includes(plate));
 run(sim,490);assert.equal(sim.bodies.length,1);assert.equal(sim.bodies[0],hole)
}
console.log('OK: sand melt, cooling to shaped glass, snapshots, immersion heating, large plate absorption');

// A surface fire starts locally. The far end remains cold and the board
// retains its total area through progressive cuts.
{
 const sim=new S(900,600,60);
 const board=sim.shapes.create(sim,'wood','rectangle',{x:200,y:540,w:300,h:60});
 const area=board.art.mesh.cells.size;
 let ash=0;sim.ashSound=cells=>{ash+=cells};
 for(let i=0;i<60;i++){
  sim.flame(210,570,3,.18);sim.tick();
  if(i===6)assert.ok(board.art.heat>0&&!board.art.fire)
 }
 assert.ok(board.art.fire);
 const state=sim.snapshot();
 assert([...board.art.embers.keys()].every(id=>id%65536<75));
 run(sim,940);
 assert(sim.bodies.length>1&&sim.bodies.every(b=>b.art.fire));
 run(sim,900);
 assert(sim.bodies.some(b=>b.art.charred?.size));
 assert(sim.bodies.some(b=>!b.art.brittle));
 run(sim,240);
 assert.equal(sim.bodies.reduce((n,b)=>n+b.art.mesh.cells.size,ash),area);
 assert(sim.bodies.length>=12&&sim.bodies.length<=25);
 assert(sim.grains.items.every(p=>p.kind==='ash'&&p.cinder));
 sim.restore(state);
 assert.ok(sim.bodies[0].art.embers instanceof Map);
 run(sim,20)
}
{
 const sim=new S(900,600,60);
 const first=sim.add('wood',300,570),second=sim.add('wood',360,570);
 const far=sim.add('wood',690,570);
 for(let i=0;i<20;i++){sim.flame(300,570,3,.18);sim.tick()}
 assert.ok(first.art.fire&&!second.art.fire);
 run(sim,95);
 assert.ok(second.art.fire&&!far.art.fire);
 run(sim,180);assert.equal(sim.won,false,'one burning log cannot count as three')
}
