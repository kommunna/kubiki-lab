'use strict';
const assert=require('node:assert/strict');
const Sandbox=require('../physics.js');
const {Body}=require('../vendor/matter.min.js');
const events=[];
const sim=new Sandbox(900,600,60,k=>events.push(k));
function run(n){for(let i=0;i<n;i++)sim.tick()}
for(const coalAsh of [false,true]){
 for(let i=0;i<12;i++)sim.grains.put(sim,'ash',360+i*4,597).coalAsh=coalAsh;
 sim.water.pour(370,591,60,8);
 run(120);
 assert.equal(sim.grains.items.length,12);
 assert.ok(sim.grains.items.every(p=>p.kind==='ash'));
 assert.equal(sim.bodies.length,0);
 sim.clear()
}
console.log('OK: both wood and coal ash stay granular in water');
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
// Contact against the same face for a controlled duration.
for(const k of ['glass','wood','iron']){
 const b=sim.add(k,400,300),p={fluid:'acid',x:400,y:270,vx:0,vy:0};
 for(let i=0;i<48;i++){
  // Multiple particles and both substeps cannot multiply the etch speed.
  for(let n=0;n<40;n++)sim.water.etch(sim,b,p,p.x,p.y);
  sim.tick();
  if(i===9)assert.ok(!b.art.mesh)
  if(i===20)assert.equal(!!b.art.mesh,k==='wood')
 }
 if(k==='glass')assert.ok(!b.art.mesh&&!sim.water.tints.size);
 else{
  assert.ok(b.art.mesh.cells.size>245&&b.art.mesh.cells.size<314);
  assert.equal(sim.water.fumes.length,0);assert.equal(sim.water.tints.values().next().value.k,k);assert(sim.pick({x:400,y:300}))
 }
 sim.clear()
}
{
 const pool=new Sandbox(360,300,60),glass=pool.add('glass',180,270);
 pool.nail(glass,glass.position);pool.lab.pour('acid',180,120,230);
 let vapor=false,pop=false,contact=false,ambient=false;
 for(let i=0;i<210;i++){
  pool.tick();vapor||=pool.water.fumes.length>0;
  assert(pool.water.bubbles.length<=16);
  contact||=pool.water.bubbles.some(b=>b.contact);
  ambient||=pool.water.bubbles.some(b=>!b.contact);
  pop||=pool.water.fumes.some(f=>f.hot)
 }
 assert.ok(contact&&ambient&&vapor&&pop&&!glass.art.mesh&&pool.bodies.includes(glass));
 assert.equal(pool.water.drops.length,230);
 pool.remove(glass);
 const block=pool.add('cube',180,250,2);pool.nail(block,block.position);
 for(let i=0;i<95;i++)pool.tick();
 assert.ok(block.art.mesh&&[...pool.water.tints.values()].some(d=>d.k==='cube'&&d.color===2));
 for(const b of [...pool.bodies])pool.remove(b);
 for(let i=0;i<120;i++)pool.tick();
 assert(!pool.water.tints.size)
}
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

