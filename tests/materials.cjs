'use strict';
const assert=require('node:assert/strict');
const S=require('../physics.js');
const {Body}=require('../bodies');
let seed=21;
Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
function run(sim,n){for(let i=0;i<n;i++)sim.tick()}
// Exercise a real gesture through the current wooden specimen. No
// pre-marked cracks or direct calls into the mineral fracture path.
function splitWood(sim,b){
 const A=sim.shapes,m=b.art.mesh;
 const at=A.world(b,0,m.top+1-m.cy),g=A.bendHandle(sim,b,at);
 if(!g)return;
 const x=g.r.vertical?1:0;
 for(let f=1;f<=160;f++){
  A.pullHandle(sim,g,{x:at.x+x*f,y:at.y+(1-x)*f});
  if(A.stepBeam(sim,b,g.r,g))return true
 }
}
function plank(){
 const sim=new S(800,600,60);
 const board=sim.shapes.create(sim,'wood','rectangle',{x:200,y:540,w:300,h:60});
 return {sim,board}
}
function delay(wet){
 const {sim,board}=plank();
 if(wet){
  for(let i=0;i<60;i++){if(i<18)sim.water.stream(250,475,60,sim.engine.gravity);sim.tick()}
  assert.ok(board.art.damp.size);
  sim.water.clear()
 }
 let steam=false;
 for(let i=1;i<=240;i++){
  sim.flame(250,540,3,.18);sim.tick();
  if(sim.particles.some(p=>p.type==='steam'))steam=true;
  if(board.art.fire){
   if(wet)assert.ok(steam);
   for(const j of board.art.embers.keys())assert.ok(!board.art.damp?.has(j));
   return i
  }
 }
 assert.fail('wood should dry and ignite')
}
const dry=delay(false),wet=delay(true);
assert.ok(wet>dry+35);
{
 const {sim,board}=plank();
 for(let i=0;i<70;i++){
  for(const x of [260,440])sim.flame(x,540,3,.18);
  sim.tick()
 }
 const edges=()=>[...board.art.embers.keys()].map(i=>i-Math.round(i/65536)*65536);
 assert.ok(edges().some(x=>x<45)&&edges().some(x=>x>45));
 for(let i=0;i<10;i++){sim.water.stream(260,485,60,sim.engine.gravity);sim.tick()}
 // Fast fire extends beyond the splash. Check the actual wetted patch.
 assert.ok(edges().some(x=>x>45));
 assert.ok(board.art.quenched.size>10);
 for(const id of board.art.embers.keys())assert(!board.art.damp.has(id));
 const snapshot=sim.snapshot();
 run(sim,5);sim.restore(snapshot);
 assert.ok(sim.bodies[0].art.damp.size&&sim.bodies[0].art.embers.size)
}
{
 const sim=new S(800,600,60);
 const a=sim.add('wood',300,300),b=sim.add('wood',345,300);
 sim.shapes.wetFuel(sim,b,{x:345,y:275});
 b.art.focus={x:7,y:6};sim.ignite(b);
 assert.ok(sim.shapes.join(sim,a,b));
 assert.ok(a.art.damp.size&&a.art.embers.size);
 const emberX=[...a.art.embers.keys()][0]%65536;
 assert.ok(emberX>a.art.mesh.cx+7);
 // The vertical split keeps the wet patch and ember on the right.
 sim.shapes.setGrain(a,90);
 assert(splitWood(sim,a));
 assert.equal(sim.bodies.length,2);
 const burning=sim.bodies.filter(b=>b.art.fire);
 assert.equal(burning.length,1);
 assert.ok(burning[0].position.x>324&&burning[0].art.damp.size)
}
for(const heat of [.5,1]){
 const sim=new S(800,600,60);
 const wood=sim.add('wood',450,570),metal=sim.add('iron',450,510);
 run(sim,180);metal.art.heat=heat;run(sim,95);
 assert.equal(!!wood.art.fire,heat===1)
}
for(const kind of ['wood','coal','brick','stone']){
 const sim=new S(1200,600,60);sim.space=true;sim.gravity(0,0);
 const hit=b=>{
  if(kind==='wood')return splitWood(sim,b);
  b.art.fracturing={x:0,y:-9*b.art.height,nx:0,ny:1};
  sim.t+=1;sim.shapes.step(sim,b)
 };
 const small=sim.shapes.create(sim,kind,'rectangle',{x:40,y:40,w:10,h:10});
 const mineral=kind==='brick'||kind==='stone';
 hit(small);assert.equal(sim.bodies.length,mineral?0:1);
 let body=sim.shapes.create(sim,kind,'rectangle',{x:100,y:180,w:980,h:80});
 for(let i=1;i<=(mineral?2:5);i++){
  const n=sim.bodies.length;
  hit(body);
  body=[body,...sim.bodies.slice(n)].reduce((a,b)=>a.area>b.area?a:b);
  assert.equal(sim.bodies.length,n+1);
  assert.equal(body.art.fractures,i)
 }
 if(mineral){
  const before=sim.grains.items.length;
  hit(body);assert(!sim.bodies.includes(body));
  if(kind==='stone')assert(sim.grains.items.slice(before).some(p=>p.kind==='sand'));
  else assert.equal(sim.grains.items.length,before)
 }
}
function deflection(h,speed,heat=0){
 const sim=new S(900,620,60);sim.gravity(0,0);
 const b=sim.shapes.create(sim,'iron','rectangle',{x:220,y:300,w:400,h});
 sim.nail(b,{x:235,y:300+h/2});sim.nail(b,{x:605,y:300+h/2});
 b.art.heat=heat;
 const box=sim.add('iron',410,145);
 Body.setVelocity(box,{x:0,y:speed});
 const {mass,area}=b,m=b.art.mesh;
 run(sim,Math.ceil(135/speed)+3);
 assert.ok(Math.abs(b.mass-mass)<1e-5&&Math.abs(b.area-area)<1e-5);
 assert.equal(sim.lab.nails(b).length,2);
 return (b.art.mesh.bottom-b.art.mesh.top)-(m.bottom-m.top)
}
const thin=deflection(14,22),thick=deflection(60,22);
assert.equal(deflection(14,3),0);
assert.ok(thin>thick&&thick>0);
assert.ok(deflection(60,22,1)>thick);
console.log('OK: local cooling and drying, join and fracture, hot metal ignition, area-based fracture and thickness-dependent bending');
