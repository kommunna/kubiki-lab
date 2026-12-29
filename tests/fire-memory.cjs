'use strict';
// Run separately with node tests/fire-memory.cjs. No DOM or external packages.
const assert=require('node:assert/strict');
const S=require('../physics'),A=require('../shapes');
const originalRandom=Math.random;
function reset(){
 let n=175;
 Math.random=()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296)
}
function tick(s,n=1){while(n-->0)s.tick()}
function soak(s,b){
 // Drive the same local water-contact hook as water.js, covering all cells.
 for(let x=423;x<482;x+=10)for(let y=543;y<601;y+=10)A.wetFuel(s,b,{x,y})
}
function cube(){
 reset();
 const s=new S(900,600,60);
 return {s,b:s.add('wood',450,570)}
}
try{
 for(const kind of ['wood','coal']){
  reset();
  const s=new S(900,600,60);s.space=true;
  const b=s.add(kind,450,570);
  b.art.focus={x:0,y:-8};s.ignite(b);tick(s,30);
  for(let i=0;i<45;i++){s.water.stream(450,527,60,s.engine.gravity);s.tick()}
  assert(!b.art.fire&&b.art.quenched?.size>0);
  const mass=b.mass;
  s.water.clear();tick(s,700);
  assert(!b.art.damp.size&&b.art.quenched.size>0);
  for(let i=0;i<85;i++){s.heatAt(450,544,8,.1);s.tick()}
  assert(b.art.fire&&b.mass<mass);
  console.log(kind,'surface flame, water stream, drying and reheating OK')
 }
 {
  const {s,b}=cube(),initial=b.mass;
  for(let j=0;j<60;j++){s.flame(450,570,3);s.tick()}
  tick(s,65);
  const mass=b.mass,strength=b.art.strength;
  assert(mass<initial*.95&&b.art.fire&&!b.art.charred?.size);
  soak(s,b);tick(s,655);
  assert(!b.art.fire&&!b.art.damp.size&&b.art.quenched.size);
  assert(!s.touchAsh({x:450,y:570}),'quenched wood must stay solid');
  const old=s.snapshot(),burns=new Map(b.art.quenched);
  const print=n=>(100*n/initial).toFixed(2)+'%';
  b.art.focus={x:0,y:0};s.ignite(b);tick(s);
  assert(b.art.fire&&b.mass<=mass+1e-8&&b.art.strength<=strength+1e-8,'relighting must not heal wood');
  for(const [id,age] of b.art.embers){
   assert(!b.art.quenched.has(id));
   if(burns.has(id))assert(age>=Math.round(burns.get(id)*15))
  }
  console.log('Dry and relit mass:',print(mass),print(b.mass));
  tick(s,360);
  assert(b.art.brittle&&!b.art.quenched.size);
  s.restore(old);
  const original=s.bodies[0];
  assert.deepEqual(original.art.quenched,burns);
  const copy=s.pasteSelection(s.copySelection([original]),160,0).bodies[0];
  assert.deepEqual(copy.art.quenched,burns);
  assert.notEqual(copy.art.quenched,original.art.quenched);
  const grip=A.startResize(s,copy,1,-1);
  A.resize(s,grip,{x:grip.anchor.x+120,y:grip.anchor.y-120},false);
  assert(copy.art.quenched.size>burns.size&&copy.art.quenched.size<=copy.art.mesh.cells.size);
  assert.deepEqual(original.art.quenched,burns);
  console.log('Memory after drying, ignition, undo, clone and resize OK')
 }
 {
  const {s,b}=cube();
  s.burnout(b);soak(s,b);
  assert.equal(b.art.damp.size,b.art.charred.size);
  assert(s.touchAsh({x:424,y:570}));
  for(let i=0;i<60;i++){
   s.tick();assert(!s.ashFx.some(p=>p.k===3),'wet ash emitted a spark')
  }
  assert(!s.bodies.length&&s.pbd.items.some(p=>p.cinder));
  console.log('Fully cooled residue has no sparks, still crumbles OK')
 }
 {
  const {s,b}=cube();
  s.burnout(b);
  A.wetFuel(s,b,{x:424,y:570});
  let hot=0,cold=0;
  for(const [id,t] of b.art.charred){
   if(b.art.damp.has(id)){assert(t<=s.t-A.Ash.config.glow);cold++}
   else{assert.equal(t,s.t);hot++}
  }
  assert(cold>0&&hot>0);
  console.log('Local splash preserves neighbouring hot cells OK')
 }
 {
  reset();
  const s=new S(900,600,60),b=A.create(s,'wood','rectangle',{x:200,y:540,w:300,h:60});
  s.burnout(b);tick(s,100);
  const left={x:205,y:570},right={x:495,y:570},middle={x:350,y:570};
  assert(s.touchAsh(left));tick(s,6);
  assert(!s.pick(left)&&s.pick(right));
  const before=new Map(b.art.ashWave);
  assert(s.touchAsh(right));
  for(const [id,t] of b.art.ashWave)assert(t<=before.get(id),'second touch delayed existing wave');
  const saved=s.snapshot();
  let elapsed=0;
  while(s.pick(right)&&elapsed<20){s.tick();elapsed++}
  assert(elapsed<=4&&s.pick(middle));
  console.log('Second end opened after',elapsed,'tick(s)');
  s.restore(saved);
  tick(s,12);
  assert(!s.pick(right)&&!s.pick({x:479,y:570})&&s.pick(middle));
  tick(s,140);
  assert.equal(s.bodies.length,0);
  assert(s.pbd.items.length>0&&s.pbd.items.length<=A.Ash.config.maxAsh);
  console.log('Two merging fronts, restore and deposit OK')
 }
 {
  reset();
  const s=new S(900,600,60),b=A.create(s,'wood','rectangle',{x:200,y:540,w:300,h:60});
  const m=b.art.mesh,X=i=>i-Math.round(i/65536)*65536;
  const left=[...m.cells].filter(i=>X(i)<40),right=[...m.cells].filter(i=>X(i)>56);
  A.Ash.spent(s,b,m,[...left,...right]);
  assert(s.touchAsh({x:203,y:570}));
  assert(s.touchAsh({x:325,y:570}));
  tick(s,100);
  assert(s.pick({x:350,y:570})&&s.pick({x:480,y:570}));
  assert.equal(b.art.charred.size,right.length);
  console.log('Extra touch cannot cross fresh wood OK')
 }
}finally{Math.random=originalRandom}
