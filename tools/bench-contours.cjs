'use strict';
// Run from the repository root with "node tools/bench-contours.cjs".
// Simulation only. The archived and current worlds share identical libraries.
// Compare poses OUTSIDE each timing sample. Alternate tick and setup order.
const fs=require('node:fs'),assert=require('node:assert/strict');
const M=require('../vendor/matter.min'),A=require('../shapes');
const make=require('../tests/contour-scene');
const read=f=>fs.readFileSync(f,'utf8');
const src=[...read('versions/v119/test.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1].trim());
// Keep the control independent down to the contact store and geometry.
assert.equal(src[0],read('vendor/matter.min.js').trim());
assert(src[15].includes('new PairStore()')&&src[16].includes('class Sandbox'));
const old={Matter:M};
new Function('globalThis','require','module','exports',src.slice(1,17).join('\n;\n'))(old);
const engines=[old.Sandbox,require('../physics')];
const api=[M,{Body:require('../bodies').Body,Sleeping:require('../contacts').Sleeping}];
const scenes=[make(old.Sandbox,old.Shapes,M),make(engines[1],A,api[1])];
const times=new Map(),work=new Map(),now=()=>performance.now();
let verified=0;
function compare(a,b){
 assert.equal(a.bodies.length,b.bodies.length);
 assert.equal(a.engine.detector.collisions.length,b.engine.detector.collisions.length);
 const old=a.engine.pairs,current=b.engine.pairs;
 assert.equal(old.list.length,current.list.length);
 assert.equal(old.collisionStart.length,current.collisionStart.length);
 assert.equal(old.collisionEnd.length,current.collisionEnd.length);
 assert.equal(old.collisionActive.length,current.collisionActive.length);
 assert.equal(current.size,current.list.length);
 for(let i=0;i<a.bodies.length;i++){
  const u=a.bodies[i],v=b.bodies[i];
  if(u.position.x!==v.position.x||u.position.y!==v.position.y||u.angle!==v.angle||
     u.velocity.x!==v.velocity.x||u.velocity.y!==v.velocity.y||u.angularVelocity!==v.angularVelocity||
     u.sleepCounter!==v.sleepCounter||u.motion!==v.motion||u.isSleeping!==v.isSleeping||u.parts.length!==v.parts.length)throw Error('Body '+i+' diverged at '+a.t);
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
  compare(...pair);
  if(key){
   const f=pair[1].engine.detector.contours.solver;
   assert(f.manifolds<=f.rows&&f.batches<=f.rows);
   if(!work.has(key))work.set(key,[0,0,0,0,0,0]);
   const w=work.get(key);
   w[0]+=f.rows;w[1]+=f.manifolds;w[2]+=f.batches;
   const c=pair[1].engine.detector.contours;
   assert(c.possible>=c.tested&&c.tested>=c.exact);
   w[3]+=c.possible;w[4]+=c.tested;w[5]+=c.exact
  }
 }
 return pair
}
function output(){
 for(const [name,data] of times){
  const summary=data.map(a=>{
   a.sort((x,y)=>x-y);
   return [.5,.95].map(p=>+a[Math.floor(a.length*p)].toFixed(3))
  });
  console.log(name,data[0].length,JSON.stringify(summary));
  if(work.has(name)&&(/-pile$/.test(name)||name==='mixed'))
   console.log('contacts',name,JSON.stringify(work.get(name)))
 }
 times.clear();work.clear()
}
if(process.argv[2]==='--rings'){
 // Longer run for near-tangent pairs versus densely interlocked ones.
 for(let pass=-2;pass<12;pass++){
  for(const name of (pass&1?['arc','ring']:['ring','arc'])){
   trial(pass,k=>scenes[k].grid(name,'pile'),60,i=>i>10&&pass>=0&&name+'-pile')
  }
 }
 output();
 console.log('Verified body steps',verified);
 return
}
// Diagnostic only. GC entries arrive asynchronously after the synchronous
// trial loop. Report overlap, without attributing earlier allocations to
// either engine in this shared process.
if(process.argv[2]==='--wall-gc'){
 const events=[],windows=[];
 const observer=new (require('node:perf_hooks').PerformanceObserver)(list=>events.push(...list.getEntries()));
 observer.observe({entryTypes:['gc']});
 ringFlight(true,6,60,windows);
 console.log('Verified body steps',verified);
 setTimeout(()=>{
  observer.disconnect();
  for(let k=0;k<2;k++){
   const rows=windows.filter(w=>w.k===k).sort((a,b)=>b.ms-a.ms);
   for(const w of rows){
    w.gc=0;
    for(const e of events)w.gc+=Math.max(0,Math.min(w.t+w.ms,e.startTime+e.duration)-Math.max(w.t,e.startTime))
   }
   console.log('v'+(119+k),'steps with GC',rows.filter(w=>w.gc).length,'slowest [step ms, GC overlap ms]',
    JSON.stringify(rows.slice(0,4).map(w=>[+w.ms.toFixed(3),+w.gc.toFixed(3)])))
  }
 },120);
 return
}
if(process.argv[2]==='--wall'){
 ringFlight(true,6,60);
 console.log('Verified body steps',verified);
 return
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
 const {Body}=api[k];
 const A=k?require('../shapes'):old.Shapes;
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
   const s=scenes[k].grid(kind),A=s.shapes,{Body}=api[k];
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
// A real strike must retain four substeps. Both versions skip the void.
function ringFlight(hit,warmup,samples,windows){
 const label=hit?'ring-wall':'ring-hole';
 const data=[[],[]];times.set(label,data);
 for(let pass=-warmup;pass<samples;pass++){
  const pair=[];
  for(let j=0;j<2;j++){
   const k=(pass+j)&1,s=pair[k]=scenes[k].grid('metal');
   for(let i=0;i<30;i++)s.tick();
   const {Body}=api[k],A=s.shapes,ring=A.create(s,'iron','ring',{x:200,y:15,w:170,h:170});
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
   if(pass>=0){
    data[k].push(ms);
    if(windows)windows.push({t:start,ms,k})
   }
   assert.equal(steps,hit?4:1);
   assert.equal(touches>0,hit);
   assert.equal(s.bodies.length,98)
  }
  compare(...pair);
 }
 output();
 if(samples>=50)console.log('Worst and steps above 50 ms',JSON.stringify(data.map(a=>[+Math.max(...a).toFixed(3),a.filter(t=>t>50).length])))
}
for(const hit of [false,true])ringFlight(hit,3,11);
console.log('Verified body steps',verified)
