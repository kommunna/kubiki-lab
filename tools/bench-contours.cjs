'use strict';
// Run from the repository root with "node tools/bench-contours.cjs".
// Simulation only. The archived and current worlds share identical libraries.
// Compare poses OUTSIDE each timing sample. Alternate tick and setup order.
const fs=require('node:fs'),assert=require('node:assert/strict');
const M=require('../vendor/matter.min'),{Body}=M,A=require('../shapes');
const make=require('../tests/contour-scene');
const read=f=>fs.readFileSync(f,'utf8');
const src=[...read('versions/v116/test.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1].trim());
const deps=['vendor/matter.min','flip','water','grains','pbd','lab','flex','surface','fracture','iron','shapes','buoyancy'];
deps.forEach((f,i)=>assert(src[i]===read(f+'.js').trim(),'Changed v116 dependency '+f));
// Keep the reference physics and detector together. Matter's original
// search must remain the fallback for a v116 world of simple bodies.
function load(code,imports={}){
 const module={};
 new Function('module','require',code)(module,ref=>imports[ref]||require('../'+ref));
 return module.exports
}
// v116 installs its detector on Matter. v117 calls its own step
// directly and leaves the reference engine completely alone.
const old=load(src[12]);
const v116=load(src[13],{'./contours.js':old});
const engines=[v116,require('../physics')];
const scenes=engines.map(S=>make(S,A,M));
const times=new Map(),now=()=>performance.now();
let verified=0;
function compare(a,b){
 assert.equal(a.bodies.length,b.bodies.length);
 assert.equal(a.engine.detector.collisions.length,b.engine.detector.collisions.length);
 for(let i=0;i<a.bodies.length;i++){
  const u=a.bodies[i],v=b.bodies[i];
  if(u.position.x!==v.position.x||u.position.y!==v.position.y||u.angle!==v.angle||
     u.velocity.x!==v.velocity.x||u.velocity.y!==v.velocity.y||u.angularVelocity!==v.angularVelocity||
     u.isSleeping!==v.isSleeping||u.parts.length!==v.parts.length)throw Error('Body '+i+' diverged at '+a.t);
  verified++
 }
}
function trial(pass,setup,steps,label){
 const pair=[];
 for(let j=0;j<2;j++){
  const k=(j+pass)&1;
  pair[k]=setup(k)
 }
 for(let i=1;i<=steps;i++){
  const key=label(i);
  if(key&&!times.has(key))times.set(key,[[],[]]);
  for(let j=0;j<2;j++){
   const k=(pass+i+j)&1,s=pair[k];
   const start=now();s.tick();const ms=now()-start;
   if(key)times.get(key)[k].push(ms)
  }
  compare(...pair)
 }
 return pair
}
function output(){
 for(const [name,data] of times){
  const summary=data.map(a=>{
   a.sort((x,y)=>x-y);
   return [.5,.95].map(p=>+a[Math.floor(a.length*p)].toFixed(3))
  });
  console.log(name,data[0].length,JSON.stringify(summary))
 }
 times.clear()
}
if(process.argv[2]==='--wood'){
 impacts('wood',12,12,80);
 console.log('Verified body steps',verified);
 return
}
const runs=Number(process.argv[2]||3);
for(const name of ['iron','metal','ring','arc'])trial(0,k=>scenes[k].grid(name,'pile',24),35,()=>null);
for(const name of ['iron','wood','ring','rock','timber','metal','mixed','arc']){
 for(let pass=0;pass<runs;pass++){
  if(name==='mixed')trial(pass,k=>scenes[k].mixed(),115,i=>i>64&&name);
  else for(const mode of ['free','pile','sleep']){
   const pile=mode==='pile';
   trial(pass,k=>scenes[k].grid(name,mode),pile?120:60,
    i=>i<=10?null:name+'-'+(i>60?'late':mode))
  }
 }
 output()
}
function strike(k,kind,n){
 const s=new engines[k](2700,620*n,60);s.gravity(0,0);
 for(let i=0;i<n;i++){
  const y=300+i*620;
  if(kind==='strip'){
   const b=A.create(s,'iron','rectangle',{x:250,y,w:400,h:14});
   s.nail(b,{x:265,y:y+7});s.nail(b,{x:635,y:y+7});
   for(const x of [362,538])Body.setVelocity(s.add('iron',x,y-31),{x:0,y:26})
  }else{
   A.create(s,'wood','rectangle',{x:330,y,w:240,h:155},{seed:12,settings:{grain:0}});
   Body.setVelocity(s.add('iron',450,y-32),{x:0,y:30})
  }
 }
 return s
}
function impacts(kind,n,warmup,samples){
 for(let pass=-warmup;pass<samples;pass++){
  const [s]=trial(pass,k=>strike(k,kind,n),kind==='strip'?2:3,i=>pass>=0&&kind+n+'-'+i);
  assert.equal(s.bodies.filter(b=>b.art.torn).length,n*(kind==='strip'?3:1))
 }
 output()
}
for(const [kind,n] of [['strip',1],['strip',30],['wood',1],['wood',12]])impacts(kind,n,5,16);
for(const kind of ['iron','metal'])for(const hit of [false,true]){
 for(let pass=-3;pass<11;pass++){
  trial(pass,k=>{
   const s=scenes[k].grid(kind);
   for(let i=0;i<30;i++)s.tick();
   const a=A.create(s,'iron','rectangle',{x:275,y:60,w:80,h:10});
   Body.setStatic(A.create(s,'iron','rectangle',{x:hit?275:410,y:91,w:80,h:10}),true);
   a.art.thrown=true;Body.setVelocity(a,{x:0,y:48});
   assert.equal(s.flightSteps(),hit?11:1);
   return s
  },1,()=>pass>=0&&kind+(hit?'-hit':'-miss'))
 }
 output()
}
// A real strike must retain four substeps. A clear path in a fixed
// ring is the one intentional change of timestep: check collisions
// and actual step counts separately, not bitwise integration equality.
for(const hit of [false,true]){
 const label=hit?'ring-wall':'ring-hole';
 const data=[[],[]];times.set(label,data);
 for(let pass=-3;pass<11;pass++){
  const pair=[];
  for(let j=0;j<2;j++){
   const k=(pass+j)&1,s=pair[k]=scenes[k].grid('metal');
   for(let i=0;i<30;i++)s.tick();
   const ring=A.create(s,'iron','ring',{x:200,y:15,w:170,h:170});
   Body.setStatic(ring,true);
   const chip=A.create(s,'iron','rectangle',{x:hit?310:265,y:95,w:20,h:10});
   Body.setVelocity(chip,{x:22,y:0});
   let touches=0,steps=0;
   M.Events.on(s.engine,'beforeUpdate',()=>steps++);
   M.Events.on(s.engine,'collisionStart',({pairs})=>{
    for(const {collision:c} of pairs)
     if(c.parentA===chip||c.parentB===chip)touches++
   });
   const start=now();s.tick();const ms=now()-start;
   if(pass>=0)data[k].push(ms);
   assert.equal(steps,hit||k===0?4:1);
   assert.equal(touches>0,hit);
   assert.equal(s.bodies.length,98)
  }
  if(hit)compare(...pair)
 }
 output()
}
console.log('Verified body steps',verified)
