'use strict';
const assert=require('node:assert/strict');
const Sandbox=require('../physics.js');
const {Body}=require('../vendor/matter.min.js');
const events=[];
const sim=new Sandbox(900,600,60,k=>events.push(k));
function run(n){for(let i=0;i<n;i++)sim.tick()}
function fire(b,n){
 for(let i=0;i<n;i++){
  sim.flame(b.position.x,b.position.y,4);
  sim.tick()
 }
}
function mud(size){
 for(let i=0;i<size;i++)sim.grains.put(sim,'ash',360+i*4,597);
 sim.water.pour(370,591,60,8);
 run(25);
 const lump=sim.bodies.find(b=>b.label==='mud');
 assert.ok(lump);assert.ok(lump.art.water<=8);
 return lump
}
const seed=mud(12);
sim.paused=true;run(650);assert.equal(seed.label,'mud');
sim.paused=false;run(300);
sim.hold(seed,seed.position);sim.move({x:490,y:490},80);run(150);
sim.release();run(220);assert.equal(seed.label,'mud');
run(560);assert.equal(seed.label,'soil');assert.equal(seed.art.bloom,1);
sim.clear();
const lump=mud(4);
fire(lump,120);assert.equal(lump.label,'clay');assert.ok(sim.clayOpen);
run(65);sim.water.pour(lump.position.x,lump.position.y,60,6);run(1);fire(lump,170);
assert.equal(lump.label,'clay');assert.ok(!sim.brickOpen);
sim.add('clay',lump.position.x+43,lump.position.y,0,0,{units:4});
run(10);fire(lump,210);
assert.equal(lump.label,'brick');assert.ok(sim.brickOpen);
assert.deepEqual(events.filter(k=>['clay','brick'].includes(k)),['clay','brick']);
sim.clear();
const full=sim.add('clay',450,560);
fire(full,200);assert.equal(full.label,'clay');
sim.water.pour(full.position.x,full.position.y,60,5);run(1);
fire(full,150);assert.equal(full.label,'brick');
assert.equal(events.filter(x=>x==='brick').length,1);
console.log('OK: ash, moisture, rest, flower, heat, merging, one-time unlocks');
sim.clear();sim.gravity(0,0);
const lab=sim.lab;
const a=sim.add('cube',300,350),b=sim.add('cube',420,350);
lab.connect(a,b,{tension:100});sim.nail(a,a.position);
lab.attach('motor',a,a.position,{spin:3});run(8);
assert.ok(a.angle>0);assert.equal(lab.joints.length,2);
sim.remove(a);assert.equal(lab.joints.length,0);
lab.attach('jet',b,b.position,{angle:0,power:1,fuel:1});run(5);
assert.ok(b.velocity.x>0);
sim.clear();
const portal=sim.add('portal',150,300);sim.add('portal',620,300);
const ball=sim.add('rubber',150,300);
Body.setVelocity(ball,{x:2,y:0});run(2);
assert.ok(ball.position.x>620&&ball.velocity.x>1.8);
sim.remove(portal);assert.ok(!sim.bodies[0].art.partner);
sim.clear();
const mag=sim.add('magnet',260,230);
lab.pour('ferro',450,230,1);run(12);assert.ok(sim.water.drops[0].x<435);
sim.clear();sim.add('hole',250,400);const food=sim.add('iron',250,400);run(1);assert.ok(sim.bodies.includes(food)&&food.art.mesh);run(120);
assert.equal(sim.bodies.length,1);
sim.clear();
const pane=sim.add('glass',400,300);
lab.pour('acid',400,300,16);run(10);assert.ok(sim.bodies.includes(pane)&&pane.art.mesh&&!sim.pick({x:400,y:300}));
sim.clear();const iron=sim.add('iron',400,300);
lab.pour('acid',400,300,16);run(10);assert.ok(iron.art.mesh&&!sim.pick({x:400,y:300}));
sim.clear();
console.log('OK: attachments, portals, fluids and hole')

for(const type of ['hole','portal']){
 sim.clear();sim.gravity(9,0);
 const sensor=sim.add(type,300,200);
 assert.ok(!sensor.art.pin&&!lab.nails(sensor).length);
 sim.nail(sensor);run(20);sim.nail(sensor);run(20);
 assert.ok(sensor.isStatic&&sensor.position.y===200&&!lab.nails(sensor).length);
 sim.hold(sensor,sensor.position,[sensor],0);sim.move({x:470,y:280},40);sim.release(50);run(40);
 assert.ok(sensor.position.x===470&&sensor.position.y===280)
}
sim.clear();sim.gravity(0,0);
const host=sim.shapes.create(sim,'jelly','rectangle',{x:200,y:200,w:420,h:180});
const first=sim.add('wood',260,270),copy=sim.add('wood',350,270);
sim.add('iron',440,270);run(5);
assert.ok(!sim.omnom&&first.pocket&&copy.pocket);
const spring=sim.add('spring',750,270);
sim.hold(spring,spring.position,[spring],0);sim.move({x:530,y:270},30);run(2);
sim.release(50);run(3);
assert.ok(sim.omnom&&spring.pocket?.host===host);
Body.translate(host,{x:40,y:20});sim.carry();
assert.equal(spring.position.x,570);
const stored=sim.snapshot();
sim.remove(host);assert.ok(!spring.pocket&&spring.collisionFilter.mask);
sim.restore(stored);run(5);
assert.ok(sim.bodies[1].pocket.host===sim.bodies[0]);
assert.equal(events.filter(x=>x==='omnom').length,1);
sim.clear();
const wood=sim.add('wood',360,310);
sim.nail(wood);sim.balloon(wood);sim.water.pour(500,500,60,8);
sim.add('portal',150,250);sim.add('portal',720,250);
const graph=sim.snapshot();sim.clear();sim.restore(graph);
assert.ok(sim.bodies[1].art.partner===sim.bodies[2]);
assert.ok(lab.nails(sim.bodies[0]).length===1&&sim.balloons[0].owner===sim.bodies[0]);
assert.equal(sim.water.drops.length,8);run(5);
console.log('OK: floating portals, gradual consumption, jelly capture, achievement and undo')

