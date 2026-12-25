'use strict';
const assert=require('node:assert/strict');
const Sandbox=require('../physics.js'),Shapes=require('../shapes.js');
const {Body}=require('../vendor/matter.min.js');
const sim=new Sandbox(1000,700,72);
const at=(x,y)=>({x,y}),ticks=n=>{for(let i=0;i<n;i++)sim.tick()};
const ring=[at(300,160),at(600,160),at(600,400),at(300,400),at(300,160)];
let frame=Shapes.draw(sim,'iron',ring,32,false);
assert.ok(frame.parts.length>1);assert.equal(sim.pick(at(450,280)),undefined);
assert.equal(sim.pick(at(302,280)),frame);
sim.heatAt(450,280,15,1);assert.ok(!frame.art.input);
sim.heatAt(300,280,15,1);assert.ok(frame.art.input);
sim.nail(frame,at(300,280));sim.nail(frame,at(600,280));sim.add('cube',450,240);sim.water.pour(400,200,72,10);ticks(150);
assert.ok(sim.bodies[1].position.y<360);assert.ok(sim.water.drops.every(p=>p.y<400));
sim.clear();
frame=Shapes.draw(sim,'plastic',ring,30,true);
assert.equal(sim.pick(at(450,280)),frame);
const mass=frame.mass;
Shapes.erase(sim,at(450,280),at(450,280),54);
assert.ok(frame.mass<mass);assert.equal(sim.pick(at(450,280)),undefined);
assert.equal(sim.bodies.length,1);
Body.setAngle(frame,Math.PI/2);
Shapes.erase(sim,at(280,280),at(625,280),15);
assert.equal(sim.bodies.length,2);
assert.ok(sim.bodies.every(b=>b.label==='plastic'&&b.angle===Math.PI/2));
assert.ok(sim.pick(at(450,170)));assert.ok(sim.pick(at(450,390)));
sim.clear();
let stick=Shapes.draw(sim,'wood',[at(220,280),at(480,280)],28);
Shapes.draw(sim,'wood',[at(310,280),at(310,390)],28);
assert.equal(sim.bodies.length,1);assert.equal(sim.pick(at(310,375)),stick);
sim.nail(stick,at(237,280));Shapes.erase(sim,at(275,230),at(275,330),10);
stick=sim.pick(at(237,280));assert.equal(sim.lab.nails(stick).length,1);assert.equal(sim.lab.nails(sim.pick(at(420,280))).length,0);
ticks(90);assert.equal(sim.pick(at(237,280)),stick);
sim.clear();
const plastic=sim.add('plastic',370,104);
const oldMass=plastic.mass;ticks(145);
assert.ok(plastic.art.mesh&&!plastic.art.relax);
assert.ok(Math.abs(plastic.mass-oldMass)<.001);
const permanent=plastic.art.mesh.cells;ticks(110);assert.equal(plastic.art.mesh.cells,permanent);
sim.clear();
const sponge=sim.add('sponge',580,108),original=sponge.mass;
let compressed=false;
for(let i=0;i<200;i++){sim.tick();if(sponge.art.relax)compressed=true}
assert.ok(compressed&&!sponge.art.relax);assert.ok(Math.abs(sponge.mass-original)<.001);
sim.clear();sim.paused=true;
Shapes.draw(sim,'ice',[at(420,260),at(475,235),at(525,150)],34);
Shapes.erase(sim,at(0,0),at(900,600),550);assert.equal(sim.bodies.length,0);
console.log('OK: open and filled outlines, holes, contacts, pin, rotation, split, local dents, elastic recovery')

const scene=new Sandbox(900,600,60);
const run=n=>{while(n--)scene.tick()};
const rect=(kind,x,y,w,h)=>Shapes.create(scene,kind,'rectangle',{x,y,w,h});
const beam=rect('wood',200,230,380,52);
for(const x of [230,550])scene.nail(beam,at(x,260));
run(60);assert.ok(Math.abs(beam.angle)<.01);
Shapes.erase(scene,at(380,200),at(380,325),14);
run(90);assert.equal(scene.bodies.length,2);
for(const part of scene.bodies){
 const pins=scene.lab.nails(part);
 assert.equal(pins.length,1);assert.ok(Math.abs(part.angle)>.6);
 assert.ok(scene.pick(pins[0].pointA)===part)
}
scene.clear();scene.gravity(0,0);
const oval=Shapes.create(scene,'iron','ellipse',{x:300,y:200,w:100,h:80});
assert.ok(!scene.pick(at(301,201)));assert.ok(scene.pick(at(350,240))===oval);
Body.setAngle(oval,.53);
const drag=Shapes.startResize(scene,oval,1,1);
Shapes.resize(scene,drag,at(530,420),true);
const scaled=Shapes.startResize(scene,oval,1,1);
assert.ok(Math.hypot(scaled.anchor.x-drag.anchor.x,scaled.anchor.y-drag.anchor.y)<.1);
assert.ok(scaled.box.w>150&&Math.abs(scaled.box.w/scaled.box.h-1.25)<.04);
scene.clear();
scene.add('wood',200,300);scene.add('wood',400,300);
rect('wood',210,290,180,20);rect('ice',230,290,80,40);
assert.equal(scene.bodies.length,2);
assert.ok(scene.pick(at(180,300))===scene.pick(at(420,300)));
scene.clear();
scene.add('plastic',220,300);scene.add('plastic',278,300);run(1);
assert.equal(scene.bodies.length,1);assert.ok(scene.pick(at(197,300))&&scene.pick(at(300,300)));
scene.clear();
scene.add('plastic',220,300);
const lump=scene.add('plastic',285,300);
Body.setVelocity(lump,{x:-10,y:0});run(2);
assert.equal(scene.bodies.length,1);
assert.ok(Shapes.bounds(scene.bodies[0]).h>65);
scene.clear();
for(const k of ['bomb','fan','hole','portal','magnet','spring']){
 const device=scene.add(k,300,300);
 Shapes.resize(scene,Shapes.startResize(scene,device,1,1),at(410,340),false);
 assert.ok(Shapes.bounds(device).w>100);
 Shapes.erase(scene,at(405,270),at(405,345),10);
 assert.equal(scene.bodies.length,0,k)
}
scene.space=true;
for(const kind of Shapes.pens){
 const part=rect(kind,300,200,200,80);
 Shapes.corrode(scene,part,[at(345,230)]);
 assert.equal(scene.pick(at(345,230))===part,kind==='glass',kind);
 assert.equal(scene.pick(at(395,230)),part,kind);
 scene.clear()
}
const block=scene.add('iron',400,300);
scene.blast(320,300,false,false);
assert.ok(block.art.mesh&&!scene.pick(at(376,300))&&scene.pick(at(420,300)));
scene.clear();scene.add('wood',400,300);scene.blast(320,300,false,false);
assert.ok(scene.particles.some(p=>p.type==='splinter'));
console.log('OK: split pendulums, shape handles, unions, plastic contact, devices, corrosion and blasts')


{
 const Sandbox=require('../physics.js');
 function bounce(kind,value,water=0){
  const scene=new Sandbox(900,600,60);
  const b=scene.add(kind,450,100,0,0,{settings:{bounce:value}});
  if(water){b.art.water=water;scene.spongeMass(b)}
  let speed=0,compressed=false;
  for(let i=0;i<95;i++){
   scene.tick();
   speed=Math.max(speed,-b.velocity.y);
   if(b.art.relax?.elastic)compressed=true
  }
  assert.ok(compressed);
  return speed
 }
 const rubber=bounce('rubber',90),dry=bounce('sponge',50),wet=bounce('sponge',50,180);
 assert.ok(rubber>dry*1.6&&dry>wet*1.5&&wet>0);
 assert.equal(bounce('rubber',0),rubber,'material elasticity must be fixed');
 const scene=new Sandbox(900,600,60);scene.space=true;
 const b=scene.shapes.create(scene,'coal','rectangle',{x:350,y:80,w:160,h:60});
 const area=b.art.mesh.cells.size;
 for(let i=0;i<160;i++)scene.tick();
 assert.equal(scene.bodies.length,2);
 assert.ok(scene.bodies.every(c=>c.label==='coal'&&c.art.fractures===1));
 assert.equal(scene.bodies.reduce((n,c)=>n+c.art.mesh.cells.size,0),area);
 scene.clear();scene.add('coal',450,560);
 for(let i=0;i<100;i++)scene.tick();
 assert.equal(scene.bodies.length,1);
 scene.blast(455,550,false,false);scene.tick();
 assert.equal(scene.bodies.length,2)
}

// Opposite strikes on identical slabs should leave opposite short ends.
for(const x of [300,480]){
 const scene=new (require('../physics.js'))(800,600,60);scene.gravity(0,0);
 const b=scene.shapes.create(scene,'brick','rectangle',{x:240,y:350,w:300,h:45});
 const area=b.art.mesh.cells.size;
 const hammer=scene.add('magnet',x,190);Body.setVelocity(hammer,{x:0,y:23});
 for(let i=0;i<10;i++)scene.tick();
 const pieces=scene.bodies.filter(b=>b.label==='brick').sort((a,b)=>a.position.x-b.position.x);
 assert.equal(pieces.length,2);
 const [left,right]=pieces.map(q=>q.art.mesh.cells.size);
 assert.equal(left+right,area);
 assert.equal(left<right,x===300);
 assert.deepEqual(pieces[0].art.skin,pieces[1].art.skin)
}
