'use strict';
const assert=require('node:assert/strict');
const Sandbox=require('../physics.js');
const {Sleeping}=require('../vendor/matter.min.js');
const w=780,h=490,s=60,step=s*.135;
const run=(sim,n)=>{for(let i=0;i<n;i++)sim.tick()};
function pool(){
 const sim=new Sandbox(w,h,s);
 let seed=3;
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 for(let j=0;j<22;j++)for(let i=0;i<Math.floor(w/step);i++){
  sim.water.pour(20,20,s,1);
  Object.assign(sim.water.drops.at(-1),{x:step*(i+.48+rand()*.04),y:h-step*(.5+j*.91+rand()*.04),vx:0,vy:0})
 }
 run(sim,110);
 return sim
}
function surface(sim){
 const tops=Array(26).fill(h);
 for(const p of sim.water.drops){
  const k=Math.floor(p.x/30);
  tops[k]=Math.min(tops[k],p.y)
 }
 return tops.sort((a,b)=>a-b)[13]
}
{
 const sim=pool(),n=sim.water.drops.length;
 const [wood,ice,brick,iron]=['wood','ice','brick','iron'].map((m,i)=>sim.add(m,120+175*i,70));
 run(sim,320);
 const y=surface(sim);
 for(const b of [wood,ice]){
  const ys=b.vertices.map(v=>v.y);
  assert.ok(Math.min(...ys)<y&&Math.max(...ys)>y,b.label+' should cross the waterline')
 }
 assert.ok(ice.position.y>wood.position.y+5,'ice floats lower than wood');
 for(const b of [brick,iron])assert.ok(b.bounds.max.y>h-3,b.label+' should sink');
 assert.equal(sim.water.drops.length,n);
 sim.paused=true;
 const before=[wood.position.y,wood.angle];
 run(sim,5);assert.deepEqual([wood.position.y,wood.angle],before)
}
{
 const sim=pool();
 const plank=sim.shapes.create(sim,'wood','rectangle',{x:95,y:270,w:180,h:44});
 run(sim,320);
 const {angle,position:{y}}=plank;
 sim.shapes.create(sim,'iron','rectangle',{x:455,y:50,w:122,h:85});
 let up=0,cw=0,ccw=0;
 for(let i=0;i<200;i++){
  sim.tick();
  cw=Math.max(cw,plank.angle-angle);ccw=Math.max(ccw,angle-plank.angle);
  up=Math.max(up,y-plank.position.y)
 }
 assert.ok(up>step&&cw>.02&&ccw>.02,'the wave should lift and rock the plank in both directions');
 run(sim,160);
 assert.ok(Math.abs(plank.angle)<.05,'rocking should die away')
}
{
 const sim=pool(),wood=sim.add('wood',210,456),ice=sim.add('ice',490,456);
 Sleeping.set(wood,true);Sleeping.set(ice,true);
 run(sim,360);
 for(const b of [wood,ice])assert.ok(b.position.y<surface(sim)+s*.55,'submerged bodies should resurface')
}
{
 // Sideways gravity. A fully immersed body displaces its whole area.
 const sim=pool();
 for(const p of sim.water.drops){const x=p.x;p.x=h-p.y;p.y=x*h/w}
 const b=sim.add('wood',70,h/2);
 sim.gravity(9,90);
 const solver=sim.buoyancy;
 solver.prepare(sim);
 const f=solver.forces[0];
 assert.ok(Math.abs(f.wet.area-b.area)<.01&&Math.abs(f.liftX-.0011*b.area*.0009)<1e-8);
 assert.ok(Math.abs(f.liftY)<1e-8);
 sim.gravity(0,0);solver.prepare(sim);assert.equal(solver.forces.length,0);
 sim.gravity(9,90);
 for(const [kind,density] of [['acid',1.08],['honey',1.38],['ferro',1.25],['melt',1.85]]){
  for(const p of sim.water.drops)p.fluid=kind;
  solver.prepare(sim);
  assert.equal(solver.forces.length,1);
  assert.ok(Math.abs(solver.forces[0].liftX/f.liftX-density)<1e-5);
  assert.equal(solver.forces[0].inWater,false)
 }
 // Mixing two fluids must not double-count the immersed area.
 sim.water.drops.forEach((p,i)=>p.fluid=i%2?'ferro':null);
 solver.prepare(sim);
 const ratio=solver.forces[0].liftX/f.liftX;
 assert.ok(ratio>1&&ratio<1.25)
}
console.log('OK: flotation, sinking, wave torque, resurfacing, gravity direction and fluid densities');

// A continuous row hides most of the free surface. The narrow layer
// visible immediately below each block must still count as water.
{
 const w=1365,h=805,s=70,sim=new Sandbox(w,h,s),step=s*.135,cols=Math.floor(w/step);
 for(let i=0;i<1900;i++){
  sim.water.pour(20,20,s,1);
  Object.assign(sim.water.drops.at(-1),{x:step*(i%cols+.5),y:h-step*(.5+Math.floor(i/cols)*.89),vx:0,vy:0})
 }
 run(sim,70);
 const row=Array.from({length:10},(_,i)=>sim.add('wood',s*(i*1.03+2),s));
 run(sim,400);
 const exposed=sim.water.drops.filter(p=>p.x>1000);
 const level=Math.min(...exposed.map(p=>p.y));
 assert.ok(row.every(b=>b.position.y<level+s*.5),'no block should remain under the raft');
 console.log('OK: adjacent wooden blocks float together')
}

// A stream striking a dry deck is not a pool under it.
for(const width of [60,220,500]){
 const sim=new Sandbox(900,600,60);
 const b=sim.shapes.create(sim,'wood','rectangle',{x:450-width/2,y:560,w:width,h:40});
 for(let i=0;i<100;i++){
  sim.water.stream(450,494,60,sim.engine.gravity);sim.tick();
  assert.ok(b.position.y>578,'jet lifted a dry deck of width '+width)
 }
}
