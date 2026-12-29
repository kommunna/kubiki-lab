'use strict';
// Run from the repository root with "node tools/bench-contours.cjs".
// Simulation only. The archived and current worlds share identical libraries.
// Compare poses OUTSIDE each timing sample. Alternate tick and setup order.
const fs=require('node:fs'),assert=require('node:assert/strict');
const M=require('../vendor/matter.min'),{Body}=M,A=require('../shapes');
const make=require('../tests/contour-scene');
const read=f=>fs.readFileSync(f,'utf8');
const src=[...read('versions/v115/test.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1].trim());
const deps=['vendor/matter.min','flip','water','grains','pbd','lab','flex','surface','fracture','iron','shapes','buoyancy'];
deps.forEach((f,i)=>assert(src[i]===read(f+'.js').trim(),'Changed v115 dependency '+f));
function engine(code){
 const module={};
 new Function('module','require',code)(module,ref=>require('../'+ref));
 return module.exports
}
const engines=[engine(src[12]),engine(read('physics.js'))];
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
for(const [kind,n] of [['strip',1],['strip',30],['wood',1],['wood',12]]){
 for(let pass=-5;pass<16;pass++){
  const [s]=trial(pass,k=>strike(k,kind,n),kind==='strip'?2:3,i=>pass>=0&&kind+n+'-'+i);
  assert.equal(s.bodies.filter(b=>b.art.torn).length,n*(kind==='strip'?3:1))
 }
 output()
}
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
console.log('Verified body steps',verified)
