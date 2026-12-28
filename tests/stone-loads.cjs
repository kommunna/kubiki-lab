'use strict';
// Repeat the v108 drop protocol, with the same initial conditions and
// deterministic random stream in both versions. Compare after each hit.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const S=require('../physics'),A=require('../shapes'),Surface=require('../surface');
const M=require('../vendor/matter.min');
const page=fs.readFileSync(path.join(__dirname,'../versions/v108/test.html'),'utf8');
const src=[...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].slice(1,13).map(m=>m[1]).join('\n;\n');
const old=new Function('module','exports','require','define','globalThis',src+';return globalThis.Sandbox;')(undefined,undefined,undefined,undefined,{Matter:M});
function trial(Engine,seed){
 const sim=new Engine(900,600,60);
 const b=sim.add('stone',450,65,0,0,{seed});
 const ref=b.art.sheet?.source;
 function run(n){
  for(let i=0;i<n;i++)sim.tick();
  for(const q of sim.bodies){
   assert(Number.isFinite(q.position.x+q.position.y+q.mass+q.angle));
   assert.equal(q.art.sheet?.source,ref)
  }
  return sim.bodies.length
 }
 const start=run(105),advance=b.art.flex?.front?.advance||0;
 M.Body.setPosition(b,{x:450,y:65});M.Sleeping.set(b,false);
 const second=run(105);
 sim.bodies.forEach((q,i)=>{
  M.Body.setPosition(q,{x:300+200*i,y:65});M.Sleeping.set(q,false)
 });
 return {start,advance,second,third:run(110)}
}
function drops(Engine,seeds){
 const random=Math.random,values=[];
 try{
  for(const seed of seeds){
   let n=seed;
   Math.random=()=>((n=Math.imul(n,1664525)+1013904223)>>>0)/4294967296;
   values.push(trial(Engine,seed))
  }
 }finally{Math.random=random}
 const counts=k=>values.reduce((sum,v)=>sum+(v[k]>1),0);
 const advanced=values.map(v=>v.advance).sort((a,b)=>a-b);
 console.log(Engine===S?'v109':'v108',JSON.stringify({split1:counts('start'),split2:counts('second'),
  firstAdvance:[advanced[0],advanced[24],advanced[47]],thirdCounts:[0,1,2,3,4].map(n=>values.filter(q=>q.third===n).length)}));
 assert.equal(counts('start'),0);assert(advanced[0]>0);assert(counts('second')>=32)
}
const seeds=Array.from({length:48},Surface.nextStoneSeed);
drops(old,seeds);drops(S,seeds);
// Compare active steering to the same v109 physical field with steering
// alone disabled. Same initial crack anchors, strain weights and loading.
function plate(seed,guide){
 const s=new S(1120,660,60);s.gravity(0,0);
 const b=A.create(s,'stone','rectangle',{x:350,y:220,w:200,h:160},{seed});
 const g=A.bendHandle(s,b,{x:450,y:230}),r=g.r;
 if(!guide)r.minerals=null;
 for(let f=1;f<=120;f++){
  A.pullHandle(s,g,{x:450+f*.5,y:230+f});
  if(A.stepBeam(s,b,r,g))return r.front
 }
 assert.fail('No through crack')
}
let altered=0,maxChange=0;
for(let seed=1;seed<=24;seed++){
 const a=plate(seed,true),b=plate(seed,false);
 assert.deepEqual(a.a,b.a);assert.deepEqual(a.b,b.b);
 assert.equal(a.trail.length,b.trail.length);
 const diff=Math.max(...a.trail.map((p,j)=>Math.abs(p[1]-b.trail[j][1])*a.size));
 if(diff>1e-6)altered++;
 maxChange=Math.max(maxChange,diff)
}
assert(altered>12&&altered<24&&maxChange>.5);
console.log('Stone steering changed',altered,'of 24 paths. Maximum lateral change in material cells',maxChange);
