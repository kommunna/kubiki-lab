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
assert.equal(sim.grains.items.length,1);
assert.equal(water.drops.length,3);
assert.ok(water.drops[1].warm>sim.t);
run(22);
assert.equal(sim.grains.items.length,0);
assert.equal(water.tints.values().next().value.k,'sand');
const ferro=point(120,150,'ferro');
Object.assign(ferro,{portalAt:sim.t+.21,spike:.72,dir:-.4});
point(200,190,'acid');
const state=sim.snapshot();
water.drops[0].x=0;sim.clear();sim.restore(state);
assert.deepEqual(water.snapshot(),state.drops);
assert.deepEqual(water.drops.map(p=>p.fluid),[null,'honey','acid','ferro','acid']);
assert.equal(water.tints.values().next().value.k,'sand');
assert.equal(water.drops[3].portalAt,ferro.portalAt);
assert.equal(water.drops[3].dir,ferro.dir);
console.log('OK: dense pool, extreme overlap, field resize, mixed liquids, grain/flame contacts and snapshots')

// A renderer regression used to leave diagonal holes across large pools.
// A closing segment must remain within one marching-squares cell.
const fs=require('node:fs'),vm=require('node:vm');
let maxSegment=0,loops=0;
class Trace {
 moveTo(x,y){this.x0=this.x=x;this.y0=this.y=y}
 lineTo(x,y){
  maxSegment=Math.max(maxSegment,Math.hypot(x-this.x,y-this.y));
  this.x=x;this.y=y
 }
 closePath(){this.lineTo(this.x0,this.y0);loops++}
}
const art=vm.runInNewContext(fs.readFileSync(require.resolve('../art.js'),'utf8')+';Art',{Path2D:Trace});
const ctx=new Proxy({createLinearGradient(){return {addColorStop(){}}}},{get:(obj,key)=>obj[key]||(()=>{})});
sim.clear();water.spacing=6;
for(const [n,detail] of [[1200,3],[4500,2],[10000,1.65]]){
 water.clear();maxSegment=loops=0;
 for(let i=0;i<n;i+=10){
  const x=rand()*1280,y=500+rand()*200;
  for(let j=0;j<10;j++)water.drops.push({x,y})
 }
 art.draw(ctx,sim);
 assert.ok(loops>0&&maxSegment<=Math.SQRT2*water.spacing/detail+1e-6,
  'Unexpected liquid chord at '+n+' drops: '+maxSegment)
}
console.log('OK: closed liquid contours at all three sampling resolutions')

// Two identical pools. Move the drop that originally touched a blue block
// into the second pool and verify that the colour stays in the first.
let pixels,draws=0;
class Canvas {
 getContext(){return {
  createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4),width:w}},
  putImageData(image){pixels=image}
 }}
}
const tinted=vm.runInNewContext(fs.readFileSync(require.resolve('../art.js'),'utf8')+';Art',{Path2D:Trace,OffscreenCanvas:Canvas});
let left,right,air,outlineDrawn=false,clipped=false;
ctx.fill=(path,rule)=>{if(path instanceof Trace&&rule==='evenodd')outlineDrawn=true};
ctx.clip=(path,rule)=>{if(path instanceof Trace&&rule==='evenodd')clipped=true};
ctx.drawImage=(_,sx,sy,w,h,x,y,dw,dh)=>{
 draws++;
 assert.ok(outlineDrawn&&clipped);
 const alpha=u=>{
  if(u<x||u>=x+dw||300<y||300>=y+dh)return 0;
  return pixels.data[4*(Math.floor((300-y)*h/dh)*pixels.width+Math.floor((u-x)*w/dw))+3]
 };
 left=alpha(450);right=alpha(750);air=alpha(600)
};
ctx.arc=()=>assert.fail('Unexpected reaction particle');
sim.clear();
for(const x of [450,750])for(let i=-5;i<=5;i++)for(let j=-5;j<=5;j++)point(x+i*s*.135,300+j*s*.135,'acid');
const carrier=point(450,300,'acid');
for(let i=-2;i<=2;i++)water.stain(sim,{x:450+i*17,y:300},'cube',2);
carrier.x=750;
function compare(dt){
 sim.t+=dt;water.revision++;tinted.draw(ctx,sim);
 assert.equal(air,0);
 return left-right
}
// The colour bitmap is never used for ordinary liquid or its edge.
const marks=water.tints;water.tints=new Map();
tinted.draw(ctx,sim);assert.equal(draws,0);assert.ok(outlineDrawn);
outlineDrawn=clipped=false;water.tints=marks;
const strong=compare(.2);
assert.equal(draws,1);assert.ok(strong>25&&strong<90);
const faint=compare(1);
assert.ok(faint>0&&faint<strong);assert.equal(compare(.7),0);
console.log('OK: acid colour stays at the contact, blends into the pool and fades')

// A dispersed pool uses one pass even when mixed. A compressed brush needs two.
sim.clear();
let passes=0;
const separate=water.separate;
water.separate=function(...args){passes++;return separate.apply(this,args)};
for(let i=0;i<800;i++)point(100+(i%80)*9.4,400+Math.floor(i/80)*9.4,'acid');
run(1);assert.equal(passes,1);conserved(800);
point(800,730);passes=0;run(1);assert.equal(passes,1);conserved(801);
sim.clear();passes=0;
for(let i=0;i<800;i++)point(450,300,'acid');
run(1);assert.equal(passes,2);conserved(800);
water.separate=separate;
console.log('OK: acid bath fast path, mixed pool and concentrated brush')

// Fresh acid does not decay in storage, on glass or in the air.
// One step at a corner or with both solver passes still incurs one charge.
function contact(kind,frames){
 const a=new Sandbox(400,300,60),b=a.add(kind,200,170);
 a.water.pour(150,90,60,1,'acid');
 const p=a.water.drops[0];
 for(let i=0;i<frames;i++){
  a.t+=1/60;
  for(let n=0;n<3;n++)a.water.etch(a,b,p,200,140)
 }
 return p
}
assert.equal(contact('glass',120).activity,1200);
assert.equal(contact('wood',1).activity,1186);
assert.equal(contact('iron',47).activity,25);
assert.equal(contact('iron',48).absorbed,true);
assert.equal(contact('stone',48).absorbed,false);
assert.ok(contact('wood',48).activity>contact('brick',48).activity);
sim.clear();
const fresh=point(500,150,'acid');
run(150);
assert.equal(fresh.activity,1200);
water.spend(fresh,'brick',sim.t);
const saved=sim.snapshot();
water.spend(fresh,'iron',sim.t+1);
sim.restore(saved);
assert.equal(water.drops[0].activity,1178);
sim.clear();
const hungry=point(440,320,'acid');
hungry.activity=1;
point(441,320,'honey');
run(1);assert.deepEqual(water.drops.map(p=>p.fluid),['honey']);
sim.clear();
point(400,240,'acid').activity=1;
sim.grains.put(sim,'sand',400,240);run(1);
assert.equal(water.drops.length,0);
assert.equal(sim.grains.items.length,1);
sim.clear();
point(490,300,'acid').activity=1;
sim.add('wood',500,300);
run(1);assert.equal(water.drops.length,0);
console.log('OK: acid depletion, material costs, one charge per step, inert glass, undo, grains and liquids')

// An isolated drop far away forces sparse traversal. The dense pool must
// have exactly the same directed boundary segments, including inner holes.
function poolEdges(sparse){
 sim.clear();water.spacing=6;
 const segments=[];
 class Edges extends Trace {
  lineTo(x,y){
   if(x<700&&this.x<700)segments.push([this.x,this.y,x,y].join(','));
   super.lineTo(x,y)
  }
 }
 const renderer=vm.runInNewContext(fs.readFileSync(require.resolve('../art.js'),'utf8')+';Art',{Path2D:Edges});
 for(let j=0;j<20;j++)for(let i=0;i<32;i++){
  if(i>=10&&i<21&&j>=6&&j<13)continue;
  water.drops.push({x:90+i*6,y:90+j*6,fluid:'acid'})
 }
 if(sparse)water.drops.push({x:1300,y:740,fluid:'acid'});
 renderer.draw(ctx,sim);
 assert.ok(segments.length>250);
 return segments.sort()
}
assert.deepEqual(poolEdges(false),poolEdges(true));
console.log('OK: dense and sparse acid have identical boundaries')

// A moving emitter must inject the same amount and momentum for each tool.
for(const kind of ['water','acid','honey','ferro']){
 const sim=new Sandbox(720,480,60),water=sim.water;
 for(let i=0;i<80;i++){
  water.stream(360,80,60,sim.engine.gravity,kind);
  assert.equal(water.drops.at(-1).vy,60*.135);
  sim.tick()
 }
 assert.equal(water.drops.length,240);
 assert.ok(water.drops.every(p=>(p.fluid||'water')===kind));
 assert.ok(water.drops.some(p=>p.y>470));
 assert.ok(water.flip.count>0)
}
function spread(kind,warm){
 const sim=new Sandbox(900,480,60);
 sim.lab.pour(kind,450,365,380);
 const ds=sim.water.drops;
 ds.forEach((p,i)=>Object.assign(p,{x:375+i%20*8,y:290+Math.floor(i/20)*8,vx:0,vy:0,warm}));
 for(let i=0;i<95;i++)sim.tick();
 assert.ok(sim.water.flip.count>0);
 const xs=ds.map(p=>p.x).sort((a,b)=>a-b);
 return xs[360]-xs[20]
}
const cold=spread('honey',0),hot=spread('honey',4);
assert.ok(hot>cold*1.25);
assert.ok(spread('melt',4)<spread('water',0)*.85);
console.log('OK: common streams, viscous spreading, heated honey and FLIP for all five fluids')

// A floating remnant must keep reacting after the initial impact.
// Seed the bath so that small fragments and sloping edges are reproducible.
{
 const oldRandom=Math.random;
 let seed=123;
 try{
  Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const bath=new Sandbox(480,330,70);
  for(let i=0;i<1000;i++){
   const x=6+(i%50)*70*.135,y=324-Math.floor(i/50)*70*.125;
   bath.water.pour(x,y,70,1,'acid');
   Object.assign(bath.water.drops.at(-1),{x,y,vx:0,vy:0})
  }
  for(let i=0;i<60;i++)bath.tick();
  for(const [i,kind] of ['wood','cube','wood','wood'].entries())bath.add(kind,60+i*117,80,0,i*.4);
  for(let i=0;i<1800&&bath.bodies.length;i++)bath.tick();
  assert.equal(bath.bodies.length,0,'floating fragments stopped dissolving');
  assert.ok(bath.water.drops.length>0&&bath.water.drops.length<1000)
 }finally{Math.random=oldRandom}
}
// A stationary drop can wet the surface without striking it. A distant
// drop must neither react nor give support, even with other liquid nearby.
{
 const bath=new Sandbox(360,300,60);
 bath.gravity(0,0);
 const b=bath.add('wood',180,150);
 const droplet=offset=>{
  bath.water.pour(180,180+offset,60,1,'acid');
  return Object.assign(bath.water.drops.at(-1),{x:180,y:180+offset,vx:0,vy:0})
 };
 const far=droplet(10);
 bath.tick();
 assert.equal(far.activity,1200);
 assert.ok(!bath.water.contacts.has(b));
 bath.water.clear();
 const near=droplet(5);
 bath.tick();
 assert.equal(near.activity,1186);
 assert.ok(bath.water.contacts.has(b));
 assert.equal(near.vy,0);
 assert.ok(near.y<185&&near.y>180)
}
console.log('OK: acid wets resting edges, leaves dry gaps alone and dissolves floating remnants')
