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
for(const [kind,angle,count] of [['sand',0,1900],['powder',90,1900],['ash',0,1900],['sand',0,240]]){
 const sim=new S(900,600,60);
 const shelf=kind==='ash'?sim.shapes.create(sim,'iron','rectangle',{x:0,y:421,w:900,h:40}):null;
 if(shelf)Body.setStatic(shelf,true);
 sim.gravity(9,angle);
 for(let i=0;i<count;i++){
  const x=count<320?392+i%18*6.5:40+(i%125)*6.5,y=50+Math.floor(i/125)*7;
  sim.grains.put(sim,kind,angle?900-y:x,angle?x*.65:y)
 }
 run(sim,185);
 const block=sim.add('iron',angle?760:450,angle?300:70);
 const gap=()=>angle?block.bounds.min.x:(shelf?shelf.bounds.min.y:600)-block.bounds.max.y;
 run(sim,200);

 assert.ok(gap()>(count<320?6:30),kind+' failed to carry iron');
 sim.grains.clear();run(sim,85);
 assert.ok(Math.abs(gap())<3,kind+' left invisible support')
}
// Compare identical beds so surface roughness cannot mask impact depth.
function sandBed(count){
 seed=21;
 const sim=new S(900,600,60);
 for(let i=0;i<count;i++)sim.grains.put(sim,'sand',40+(i%125)*6.5,50+Math.floor(i/125)*7);
 run(sim,160);return sim
}
function landing(kind,speed){
 const sim=sandBed(2400),b=sim.add(kind,450,460);
 Body.setVelocity(b,{x:0,y:speed});
 run(sim,100);
 const bottom=b.bounds.max.y;run(sim,80);
 assert.ok(Math.abs(bottom-b.bounds.max.y)<5,'settled blocks must stop sinking');
 assert.equal(sim.grains.items.length,2400);
 return bottom
}
const light=landing('wood',18),heavy=landing('iron',18),gentle=landing('iron',0);
assert.ok(heavy>light+12&&heavy>gentle+12&&heavy<570,'impact speed and mass affect sand');
for(const [dir,steps] of [[1,100],[-1,60],[1,1]]){
 const sim=sandBed(680),start=450-dir*330,b=sim.add('cube',start,570);
 sim.hold(b,b.position,[b],0);
 for(let i=1;i<=steps;i++){
  sim.move({x:start+dir*390*i/steps,y:570},i*16);sim.tick()
 }
 run(sim,60);
 const pile=sim.grains.items;
 const ahead=pile.filter(p=>dir*(p.x-b.position.x)>25&&dir*(p.x-b.position.x)<170);
 assert.equal(pile.length,680);
 assert.ok(ahead.length>220&&ahead.some(p=>p.y<540),'sand must build up in front');
 assert.ok(pile.filter(p=>Math.abs(p.x-450+dir*135)<155).length<75,'clear the swept strip')
}
for(const k of ['ash','snow','powder']){
 const sim=new S(900,600,60);
 for(let i=0;i<680;i++)sim.grains.put(sim,k,40+i%125*6.5,540+Math.floor(i/125)*7);
 run(sim,170);
 const b=sim.add('cube',120,570);
 sim.hold(b,b.position,[b],0);
 for(let i=1;i<=100;i++){sim.move({x:120+390*i/100,y:570},i*16);sim.tick()}
 run(sim,60);
 const pile=sim.grains.items;
 assert.equal(pile.length,680);
 assert.ok(pile.filter(p=>p.x>535&&p.x<680).length>210,k+' cannot be pushed')
}
{
 // Match the random sequence and pour geometry. A wet, freely poured heap
 // should keep a steeper and narrower face than the same dry heap.
 function heap(wet){
  seed=21;
  const sim=new S(900,600,60);
  const shelf=sim.shapes.create(sim,'iron','rectangle',{x:300,y:475,w:300,h:40});
  Body.setStatic(shelf,true);
  for(let i=0;i<10;i++){sim.lab.pour('sand',450,240,15,wet);run(sim,10)}
  run(sim,500);
  const p=sim.grains.items;
  assert.equal(p.length,150);
  return {sim,shelf,p,top:()=>Math.min(...p.map(a=>a.y)),span:Math.max(...p.map(a=>Math.abs(a.x-450)))}
 }
 const dry=heap(false),{sim,shelf,p,top,span}=heap(true);
 assert.ok(top()<350&&span<50,'wet heap lost its shape');
 assert.ok(top()<dry.top()-25&&span<dry.span*.65,'wet wall slumped');
 const start=top();sim.remove(shelf);run(sim,200);
 assert.ok(top()>start+70,'unsupported wall must fall');
 sim.t+=121;run(sim,250);
 assert.ok(p.some(a=>Math.abs(a.x-450)>50),'dry wall must crumble')
}
{
 const sim=new S(900,600,60);
 sim.lab.pour('sand',450,572,15);sim.water.pour(450,572,60,8);
 run(sim,40);
 assert.ok(sim.grains.items.some(p=>p.wetUntil>sim.t+60))
}
{
 const sim=sandBed(1400);run(sim,400);
 const saved=sim.grains.items.map(p=>[p.x,p.y]);
 run(sim,121);
 assert.ok(sim.grains.items.every((p,i)=>Math.abs(p.x-saved[i][0])+Math.abs(p.y-saved[i][1])<.01),'resting grains should not wander');
 const p=sim.grains.items.reduce((a,b)=>a.y<b.y?a:b),height=p.y;
 p.vy=-6;run(sim,4);assert(p.y<height-10)
}
{
 seed=51;
 const sim=new S(1300,810,60);
 for(let i=0;i<3200;i++)sim.grains.put(sim,'sand',45+i%185*6.51,30+Math.floor(i/185)*7,Math.random()*1.7-.85,Math.random()*3);
 for(let i=0;i<8;i++)sim.add('cube',200+i*90,760);
 run(sim,300);
 assert.ok(sim.grains.idle,'grain bed between stationary cubes should sleep');
 const p=sim.grains.items.find(p=>p.x>190&&p.x<210&&p.y>730);
 assert(p);const y=p.y;sim.remove(sim.bodies[0]);run(sim,50);
 assert.ok(!sim.grains.idle&&p.y>y+10,'releasing the underlying cube must wake the bed')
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
console.log('OK: sand landing and plowing, dense pile depth, shelf, removal, rotated gravity, chain ignition, full-field spiral');
