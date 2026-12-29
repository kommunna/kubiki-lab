const assert = require('node:assert/strict');
const Sandbox = require('../physics.js');
const run=(s,n)=>{for(let i=0;i<n;i++)s.tick()};
let notices=0;
const sim=new Sandbox(1200,680,72,()=>notices++);
const fireRow=()=>[300,500,700].map(x=>sim.add('wood',x,320));
function torch(scene,b,n){
 for(let i=0;i<n;i++){scene.flame(b.position.x,b.position.y,3);scene.tick()}
}
const row=fireRow();
sim.paused=true;
for (let b of row) sim.flame(b.position.x,b.position.y,12);
const bomb=sim.add('bomb',1050,280);
const frozen=JSON.stringify(sim.particles);
run(sim,400);
assert.equal(JSON.stringify(sim.particles),frozen);
assert.equal(bomb.position.y,280);
assert.equal(bomb.art.fuse,3);
assert.equal(sim.count,0);
sim.paused=false;
run(sim,1);
assert.equal(sim.count,0);assert.ok(row.every(b=>b.art.heat>0));run(sim,6);
assert.equal(sim.count,0);
for(let i=0;i<50;i++){for(const b of row)sim.flame(b.position.x,b.position.y,3);sim.tick()}
assert.equal(sim.count,3);
assert.equal(notices,1);
run(sim,70);
assert.equal(notices,1);
assert.ok(sim.bodies.includes(bomb));
sim.paused=true;run(sim,300);assert.ok(sim.bodies.includes(bomb));
sim.paused=false;run(sim,70);assert.ok(!sim.bodies.includes(bomb));
run(sim,2150);
// A nearby explosion during ignition is not a delayed hit after burnout.
assert(sim.bodies.length>0&&sim.bodies.every(b=>b.art.brittle));
const settled=sim.bodies.length,deposit=sim.pbd.items.length;
run(sim,110);
assert.equal(sim.bodies.length,settled);assert.equal(sim.pbd.items.length,deposit);
assert.equal(sim.particles.length,0);
assert.equal(sim.won,true);
const t=new Sandbox(1100,700,70);
const a=t.add('wood',160,665);
const ice=t.add('ice',480,665);
const cube=t.add('cube',840,665);
for(let x of [160,480,840])t.flame(x,665,14);
torch(t,a,53);
assert.equal(t.count,1);assert.ok(t.bodies.includes(ice)&&ice.art.s<70&&ice.art.s>35);assert.ok(t.water.drops.length>0);assert.ok(t.bodies.includes(cube));
run(t,360);
assert.ok(t.water.drops.length>0);t.clear(); // Free-flowing meltwater can now reach and extinguish the first log.
for(let x of [160,470]){t.add('wood',x,665);t.flame(x,665,12)}
for(let i=0;i<56;i++){for(const b of t.bodies)t.flame(b.position.x,b.position.y,3);t.tick()}
assert.equal(t.count,2);assert.equal(t.won,false);
t.clear();t.paused=true;
const stack=[];
for(let i=0;i<60;i++)stack.push(t.add('bomb',100+i%10*78,70+Math.floor(i/10)*78));
run(t,400);assert.equal(t.bodies.length,60);
t.paused=false;t.flame(100,70);run(t,130);
assert.equal(t.bodies.length,0);
t.clear();let b=t.add('cube',450,665);t.add('bomb',375,665).art.fuse=.01;
run(t,6);assert.ok(b.position.x>500);
t.paused=true;t.hold(b,b.position);t.move({x:300,y:300},1000);t.release(1010);
assert.equal(b.position.x,300);assert.equal(b.isStatic,false);assert.equal(b.speed,0);
t.resize(400,500,34);assert.equal(t.size,34);
console.log('OK: freeze, simultaneous vs cumulative, fire, melt, 60-bomb cascade, impulse, drag, resize')
const lab=new Sandbox(1200,600,72);
lab.gravity(0,0);
const first=lab.add('cube',200,300),second=lab.add('wood',200,410),target=lab.add('cube',410,300);
lab.hold(first,{...first.position},[first,second]);
lab.move({x:680,y:300},100);
run(lab,14);
assert.ok(target.position.x>775&&target.velocity.x>5);
assert.ok(Math.abs(first.position.x-second.position.x)<3);
assert.ok(Math.abs(first.position.y-second.position.y+110)<5);
lab.release(230);lab.clear();
const test=lab.add('cube',600,300);
run(lab,90);assert.equal(test.position.y,300);
lab.gravity(9,-90);run(lab,18);
assert.ok(test.position.x>630&&Math.abs(test.position.y-300)<.1);
lab.paused=true;lab.flame(350,150);const px=lab.particles[0].x,py=lab.particles[0].y;
lab.expand(2400,1200);assert.equal(test.art.s,72);
assert.ok(Math.abs(lab.particles[0].x-px-600)<.001&&Math.abs(lab.particles[0].y-py-600)<.001);
console.log('OK: group drag, transferred impulse, gravity, independent scale')

// A grab tracks its original contact point without a speed cap or a trailing spring.
const drag=new Sandbox(1800,800,64);
const held=drag.add('cube',120,350),mate=drag.add('wood',120,455);
const hit=drag.add('ice',590,350);
drag.hold(held,{x:135,y:340},[held,mate],0);
for(const [x,y,t] of [[145,342,8],[220,347,16],[1320,340,24],[1322,341,32],[1300,270,40]]){
 drag.move({x,y},t);
 const before=held.position.x;
 assert.equal(drag.grab.x,x);
 drag.tick();
 if(x<500){
  assert.ok(Math.abs(held.position.x-(x-15))<.001);
  assert.ok(Math.abs(held.position.y-(y+10))<.001)
 }else{
  assert(held.position.x>before);
  if(x===1320)assert(held.position.x<hit.position.x&&hit.velocity.x>0)
 }
 assert.ok(Math.abs(mate.position.y-held.position.y-105)<.001);
 assert.ok(Math.abs(mate.position.x-held.position.x)<.001)
}
run(drag,45);
assert.ok(Math.abs(held.position.x-1285)<.001&&Math.abs(held.position.y-280)<.001);
assert.ok(hit.position.x>650);
drag.release(150);assert.equal(held.speed,0);
drag.clear();drag.gravity(0,0);
const striker=drag.add('cube',160,310),victim=drag.add('cube',480,310);
drag.hold(striker,{x:160,y:310},[striker],0);
drag.move({x:810,y:310},9);drag.release(10);drag.tick();
assert.ok(victim.velocity.x>5);
assert.ok(striker.velocity.x>5);
console.log('OK: cursor lock, changing speed, group offsets, swift contact and release in one frame')

const scene=new Sandbox(1200,600,64);
scene.gravity(0,0);
const timed=scene.add('bomb',400,300,0,0,{seconds:7});
run(scene,120);assert.ok(Math.abs(timed.art.fuse-5)<.01);
scene.configure(timed,{seconds:1});
scene.paused=true;run(scene,90);assert.equal(timed.art.fuse,1);
scene.paused=false;run(scene,60);assert.ok(!scene.bodies.includes(timed));
scene.clear();
const magnet=scene.add('magnet',300,300),metal=scene.add('iron',550,300);
const block=scene.add('cube',300,90);
run(scene,10);
assert.ok(metal.position.x<540);assert.equal(block.position.y,90);
scene.configure(magnet,{targets:['cube']});
run(scene,6);assert.ok(block.position.y>92);
scene.clear();
const leaf=scene.add('wood',450,300);
scene.paused=true;scene.wind(500,300,-1,0);run(scene,6);assert.equal(leaf.position.x,450);
scene.paused=false;run(scene,3);assert.ok(leaf.velocity.x<0);
scene.clear();scene.gravity(9,0);
const pad=scene.add('spring',300,568),ball=scene.add('cube',300,350);
run(scene,46);assert.ok(ball.velocity.y<-6);
scene.clear();
const bouncing=scene.add('rubber',240,400),normal=scene.add('cube',600,400);
run(scene,58);assert.ok(bouncing.position.y<normal.position.y-35);
scene.clear();
const throwAt=(x,count)=>{
 const brick=scene.add('brick',x,578);
 for(let i=0;i<count;i++)scene.add('glass',x+(3+i*1.1)*64,568);
 scene.hold(brick,{...brick.position},[brick],0);
 scene.move({x:x+64,y:578},16);scene.tick();scene.release(17);run(scene,35);
 assert.equal(scene.bodies.filter(b=>b.label==='glass').length,0);
};
throwAt(100,2);scene.clear();throwAt(100,1);assert.equal(scene.vandal,false);
scene.clear();throwAt(100,3);assert.equal(scene.vandal,true);
console.log('OK: timer reset, target filters, wind, spring, rubber, three panes per single throw')

// An unsupported stack must fall even after every block has gone to sleep.
const stackTest=new Sandbox(900,600,60);
const support=stackTest.add('ice',450,570);
const middle=stackTest.add('cube',450,510),top=stackTest.add('cube',450,450);
run(stackTest,380);const y=top.position.y;
const melt=()=>{stackTest.flame(support.position.x,support.position.y,3);stackTest.tick()};
for(let i=0;i<80;i++)melt();
assert.ok(top.position.y>y+16&&stackTest.bodies.includes(support));
for(let i=0;i<145&&stackTest.bodies.includes(support);i++)melt();
assert.equal(stackTest.water.drops.length,48);run(stackTest,70);
assert.ok(top.position.y>y+40);assert.ok(middle.position.y>560);
stackTest.remove(middle);run(stackTest,90);assert.ok(top.position.y>560);
const awards=[];
const motor=new Sandbox(900,600,60,x=>awards.push(x));
motor.paused=true;
const m=motor.add('magnet',150,300,0,0,{radius:2,targets:['spring']});
assert.equal(motor.motor,false);
const spring=motor.add('spring',420,300);
assert.equal(motor.motor,true);
motor.gravity(0,0);motor.paused=false;
run(motor,12);assert.equal(spring.position.x,420);
motor.configure(m,{radius:6});run(motor,12);assert.ok(spring.position.x<408);
motor.add('spring',600,100);assert.deepEqual(awards,['motor']);
const late=new Sandbox(900,600,60);
late.add('spring',600,300);const magnet2=late.add('magnet',200,300);
assert.equal(late.motor,false);late.configure(magnet2,{targets:['iron','spring']});assert.equal(late.motor,true);
const split=new Sandbox(1200,600,60);
split.add('brick',500,60);
run(split,95);assert.deepEqual(split.bodies.map(b=>b.art.stage),[1,1]);
for(let stage=2;stage<=3;stage++){
 split.bodies.slice(0,4).forEach((b,i)=>{split.hold(b,{...b.position});split.paused=true;
  split.move({x:200+i*200,y:80},100);split.release();split.paused=false});
 const cells=split.bodies.reduce((sum,b)=>sum+b.art.mesh.cells.size,0);
 run(split,95);
 if(stage===3){assert.equal(split.bodies.length,0);break}
 assert.ok(split.bodies.length>=3);
 assert.equal(split.bodies.reduce((sum,b)=>sum+b.art.mesh.cells.size,0),cells)
}
const rain=new Sandbox(800,600,60);
const wood=rain.add('wood',400,570);wood.art.focus={x:0,y:-8};rain.ignite(wood);
rain.paused=true;rain.water.pour(400,370,60,30);
const stationary=JSON.stringify(rain.water.drops);run(rain,40);
assert.equal(JSON.stringify(rain.water.drops),stationary);
rain.paused=false;run(rain,85);assert.equal(wood.art.fire,false);
assert.ok(rain.water.drops.some(d=>d.y>560));
rain.gravity(9,-90);run(rain,120);
assert.ok(rain.water.drops.every(d=>Number.isFinite(d.x)&&d.x>=0&&d.x<800));
rain.clear();assert.equal(rain.water.drops.length,0);
console.log('OK: unsupported stack, magnet radius, motor in both orders, brick fragments, water and fire')

// Both coolants work, but wetting cold metal or just leaving it alone does not.
for(const method of ['ice','water','air']){
 const rewards=[];
 const hot=new Sandbox(800,600,60,k=>rewards.push(k));
 const iron=hot.add('iron',400,570);
 const burn=()=>{hot.flame(400,570,3);hot.tick()};
 for(let i=0;i<50;i++)burn();
 assert.ok(iron.art.heat>0&&iron.art.heat<.76);
 for(let i=0;i<110;i++)burn();
 assert.ok(iron.art.heat>.95&&hot.bodies.includes(iron));
 if(method==='water')hot.water.pour(400,470,60,24);
 if(method==='ice')hot.add('ice',400,510);
 const heat=iron.art.heat;hot.paused=true;run(hot,140);assert.equal(iron.art.heat,heat);
 hot.paused=false;run(hot,method==='air'?1500:140);
 assert.ok(iron.art.heat<=.25);
 hot.water.pour(400,570,60,20);run(hot,120);
 assert.deepEqual(rewards,method==='air'?[]:['cooling'])
}
const viewport=new Sandbox(1000,600,60);
const left=viewport.add('cube',80,560),inside=viewport.add('iron',500,540),high=viewport.add('glass',550,100);
const edge=viewport.add('wood',240,540,0,.7);
viewport.water.pour(900,400,60,5);
viewport.paused=true;
viewport.expand(500,300,-250,-300,true);
assert.deepEqual(viewport.bodies.map(b=>b.label),['iron','wood']);
assert.equal(viewport.water.drops.length,0);
assert.ok(edge.vertices.every(v=>v.x>=-1e-6));
viewport.expand(1000,600);
assert.equal(viewport.bodies.length,2);
assert.equal(inside.position.x,500);
viewport.paused=false;
for(const a of [90,-90,180,0]){
 viewport.gravity(140,a);run(viewport,70);
 for(const b of viewport.bodies)for(const v of b.vertices)assert.ok(v.x>=-.001&&v.y>=-.001&&v.x<=viewport.w+.001&&v.y<=viewport.h+.001)
}
console.log('OK: progressive melt, quenching with ice or water, ambient cooling, viewport and walls')
const slow=new Sandbox(1000,600,60);
slow.add('cube',35,300);
for(let i=1;i<=16;i++)slow.expand(1000-i*10,600,-5,0,true);
assert.equal(slow.bodies.length,0);
const jet=new Sandbox(800,600,60);
for(let i=0;i<30;i++){
 jet.water.stream(400,60,60,jet.engine.gravity);jet.tick()
}
assert.ok(jet.water.drops.every(p=>Math.abs(p.x-400)<11));
assert.ok(jet.water.drops.some(p=>p.y>300));

// Mid-height falls break glass but not brick. Blasts need an actual impact.
const hard=new Sandbox(850,600,60);
const sturdy=hard.add('brick',200,330);
hard.add('glass',480,330);
run(hard,110);assert.deepEqual(hard.bodies.map(b=>b.label),['brick']);
hard.explode(hard.add('bomb',230,500));
assert.ok(!sturdy.art.broken);
const pool=new Sandbox(1100,700,60);
pool.water.pour(400,370,60,2050);
const firstDrop=pool.water.drops[0];
pool.water.stream(400,70,60,pool.engine.gravity);
run(pool,8);
assert.equal(pool.water.drops.length,2053);
assert.equal(firstDrop,pool.water.drops[0]);
assert.ok(pool.water.drops.every(p=>Number.isFinite(p.x+p.y+p.vx+p.vy)));
const plate=new Sandbox(800,600,60);
const steel=plate.add('iron',400,300,0,Math.PI/2);
plate.nail(steel);
for(let i=0;i<100;i++){plate.heatAt(428,300,5,.1);plate.tick()}
assert.ok(steel.art.hotY<-.4&&Math.abs(steel.art.hotX)<.01);
for(let i=0;i<30;i++){plate.heatAt(372,300,5,.1);plate.tick()}
assert.ok(steel.art.hotY>.4);
run(plate,610);assert.equal(steel.art.heat,0);assert.equal(plate.cooling,false);

const rise=(label,n)=>{
 const s=new Sandbox(900,700,60),b=s.add(label,450,670);
 for(let i=0;i<n;i++)s.balloon(b);
 run(s,110);return b.position.y
};
assert.ok(rise('cube',2)<rise('cube',1)-110);
assert.ok(rise('iron',1)>660);assert.ok(rise('iron',3)<500);
const rig=new Sandbox(900,700,60);
const load=rig.add('cube',450,360);
rig.nail(load);
const f=rig.balloon(load);
assert.ok([0,1,2,3].includes(f.color));
rig.paused=true;run(rig,70);assert.equal(f.age,0);
const small=f.orb.circleRadius;rig.paused=false;
run(rig,90);assert.ok(f.orb.circleRadius>small*2);
assert.ok(Math.abs(load.position.y-f.orb.position.y-96)<4);
rig.hold(load,load.position);assert.equal(rig.grab,null);
rig.gravity(9,90);run(rig,150);
assert.equal(load.position.x,450);assert.equal(load.position.y,360);
assert.ok(f.orb.position.x>530);
rig.nail(load);run(rig,100);
assert.ok(load.position.x>565);
rig.pop(f);assert.equal(rig.engine.world.constraints.length,0);
rig.clear();rig.gravity(0,0);
const weightless=rig.add('cube',460,380);
rig.balloon(weightless);run(rig,90);
assert.ok(Math.abs(weightless.position.y-380)<1);
rig.remove(weightless);assert.equal(rig.balloons.length,0);
assert.equal(rig.engine.world.bodies.length,4);
console.log('OK: strong brick, water beyond 1200, local heating, pins, ropes, balloon lift and cleanup')

const {Body}=require('../bodies'),{Sleeping}=require('../contacts');
const boons=[];
const workshop=new Sandbox(900,600,60,k=>boons.push(k));
assert.equal(workshop.add('coal',300,300),null);
const board=workshop.add('wood',450,65);
run(workshop,105);assert.ok(board.art.flex.front.advance>0&&board.art.flex.front.advance<1);
function dropAgain(body,x){
 Body.setPosition(body,{x,y:65});Sleeping.set(body,false)
}
dropAgain(board,450);run(workshop,105);
assert.equal(workshop.bodies.length,2);assert.ok(workshop.bodies.every(b=>b.art.mesh&&b.art.skin));
workshop.bodies.forEach((b,i)=>dropAgain(b,300+200*i));run(workshop,110);
assert.equal(workshop.bodies.length,2);
workshop.clear();
const log=workshop.add('wood',400,570);
workshop.flame(400,570);
torch(workshop,log,58);workshop.gravity(0,0);run(workshop,2150);
function solidResidue(){
 assert(workshop.bodies.length&&workshop.bodies.every(b=>b.art.brittle));
 assert(workshop.bodies.every(b=>b.area>workshop.size**2*workshop.shapes.Ash.config.autoArea));
 assert(workshop.pbd.items.every(p=>p.cinder&&p.kind==='ash'));
 assert(workshop.bodies.length+workshop.pbd.items.length>=3)
}
solidResidue();workshop.blast(400,570,false,false);run(workshop,60);
assert.equal(workshop.bodies.length,0);assert.ok(workshop.grains.items.length>0&&workshop.grains.items.every(g=>g.kind==='ash'));
assert.equal(workshop.space,false);
workshop.clear();
const zero=workshop.add('wood',400,300);
torch(workshop,zero,55);run(workshop,110);
assert.equal(zero.label,'coal');assert.equal(workshop.space,true);
assert.ok(workshop.add('coal',550,300));assert.deepEqual(boons,['space']);
workshop.clear();assert.ok(workshop.add('coal',300,300));
torch(workshop,workshop.bodies[0],95);run(workshop,50);assert.ok(workshop.bodies[0].art.fire);
const loose=workshop.grains.items.length;
assert.equal(loose,0);
assert(workshop.bodies[0].art.s===60&&workshop.bodies[0].art.embers.size>10);
run(workshop,2700);
solidResidue();workshop.blast(300,300,false,false);run(workshop,60);
assert.ok(workshop.grains.items.length>loose);assert.equal(workshop.bodies.length,0);assert.ok(workshop.grains.items.length>0&&workshop.grains.items.every(g=>g.kind==='ash'));
workshop.clear();
for(const x of [300,390,480,570])workshop.add('powder',x,300);
assert.equal(workshop.bodies.length,0);assert.equal(workshop.grains.items.length,60);
workshop.flame(300,300);run(workshop,120);assert.equal(workshop.grains.items.length,0);
workshop.clear();
const wet=workshop.grains.pour(workshop,400,300,1,'powder');
workshop.water.pour(400,300,60,8);run(workshop,2);workshop.water.clear();
workshop.flame(400,300);run(workshop,80);assert.equal(wet.fuse,Infinity);assert.ok(workshop.grains.items.includes(wet));
workshop.clear();workshop.gravity(9,0);
const pad9=workshop.add('sponge',450,570),dryMass=pad9.mass;
workshop.water.pour(450,570,60,30);run(workshop,2);
assert.equal(pad9.art.water,30);assert.ok(pad9.mass>dryMass);
assert.equal(workshop.water.drops.length,0);dropAgain(pad9,450);run(workshop,75);
assert.ok(workshop.water.drops.length>0&&pad9.art.water>20);
assert.equal(workshop.water.drops.length+pad9.art.water,30);
workshop.clear();
const jelly=workshop.add('slime',440,240);workshop.nail(jelly);
const payload=workshop.add('cube',440,302);
run(workshop,95);assert.ok(payload.position.y<315);assert.equal(workshop.links.size,1);
dropAgain(payload,180);run(workshop,95);assert.equal(workshop.links.size,0);
workshop.clear();
console.log('OK: wood damage, ash, coal lock and burn, sponge, slime, wet and dry powder')

function launch({balloon=true,target='glass',duration=3}={}){
 const notices=[],s=new Sandbox(1200,700,60,k=>notices.push(k));
 const b=s.add('bomb',400,660,0,0,{seconds:duration});
 if(balloon)s.balloon(b);
 if(target){
  const victim=s.add(target,505,duration===1?490:120);
  if(target==='powder')s.nail(s.add('iron',505,155));else s.nail(victim)
 }
 run(s,220);return notices
}
assert.deepEqual(launch(),['houston']);
assert.deepEqual(launch({target:'powder'}),['houston']);
assert.deepEqual(launch({target:'cube'}),[]);
assert.deepEqual(launch({target:null}),[]);
assert.deepEqual(launch({duration:1}),[]);
assert.deepEqual(launch({balloon:false}),[]);
console.log('OK: Houston requires a suspended bomb, height and actual destruction')

const full=new Sandbox(900,600,60);
const sponge=full.add('sponge',450,570);
const initialMass=sponge.mass;
for(let i=0;i<216;i++){
 full.water.pour(sponge.position.x,sponge.position.y,60,1);full.tick()
}
assert.equal(sponge.art.water,216);
assert.ok(Math.abs(sponge.art.s-90)<.001);
assert.ok(sponge.bounds.max.x-sponge.bounds.min.x>88);
assert.ok(sponge.mass>initialMass*2);
full.squeeze(sponge,8);run(full,30);
assert.equal(sponge.art.water,216);
full.paused=true;full.flame(sponge.position.x,sponge.position.y,10);
run(full,30);assert.equal(sponge.art.water,216);
full.paused=false;
for(let i=0;i<240;i++){
 full.flame(sponge.position.x,sponge.position.y,3);full.tick();
 if(i===90)assert.ok(sponge.art.water>0&&sponge.art.water<216&&full.particles.some(p=>p.type==='steam'))
}
assert.equal(sponge.art.water,0);assert.equal(full.water.drops.length,0);
assert.ok(Math.abs(sponge.art.s-60)<.01);
const got=[];
const sticky=new Sandbox(1000,800,60,k=>got.push(k));
sticky.gravity(0,0);
const core=sticky.add('slime',500,400,0,0,{strength:100});
const pieces=[[0,-61],[-61,-31],[-61,31],[61,-31],[61,31]];
for(const [x,y] of pieces.slice(0,4))sticky.add('cube',500+x,400+y);
sticky.add('powder',500,460);
sticky.add('slime',200,200);sticky.add('iron',260,200);
run(sticky,3);
assert.equal(sticky.links.size,5);assert.equal(sticky.bonds,false);
const fifth=sticky.add('wood',561,431);run(sticky,2);
assert.equal(sticky.links.size,6);assert.deepEqual(got,['bonds']);
Body.setPosition(fifth,{x:950,y:400});sticky.tick();assert.equal(sticky.links.size,6);
sticky.configure(core,{strength:50});sticky.tick();assert.equal(sticky.links.size,5);
sticky.configure(core,{strength:0});run(sticky,3);
assert.equal(sticky.links.size,1);assert.deepEqual(got,['bonds']);
sticky.clear();assert.equal(sticky.grains.items.length,0);
const sand=sticky.add('powder',500,300);
sticky.paused=true;run(sticky,4);const start=sand.y;
sticky.gravity(9,0);run(sticky,10);assert.equal(sand.y,start);
sticky.paused=false;run(sticky,120);
assert.ok(sticky.grains.items.every(p=>p.y>750&&p.y<800));
sticky.gravity(9,90);run(sticky,130);
assert.ok(sticky.grains.items.every(p=>p.x<100&&p.x>0));
console.log('OK: swelling, drying, adjustable bonds, distinct blocks, loose grains')
