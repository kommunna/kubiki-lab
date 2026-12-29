'use strict';
// Node 24, V8 allocation sampling. Never use these runs for timing.
// Compare the bytes allocated *during* a split with the subset of new
// allocations still reachable after collection. Pre-existing memory,
// native allocation and the display are outside the sampling scope.
const {Session}=require('node:inspector/promises'),path=require('node:path');
const assert=require('node:assert/strict');
if(!process.argv[2])throw Error('Supply a previous checkout');
const versions=[path.resolve(process.argv[2]),path.resolve(__dirname,'..')].map(base=>
 [require(base+'/physics'),require('./checkout.cjs')(base)]);
const session=new Session(),n=30,pt=(x,y)=>({x,y});
function setup([S,M],plates,cut=1){
 const sim=new S(900,620*n,60),A=sim.shapes,grips=[];
 sim.gravity(0,0);
 for(let i=0;i<n;i++){
  const y=620*i;
  if(plates){
   const b=A.create(sim,'iron','rectangle',{x:350,y:y+220,w:200,h:160});
   grips.push(A.bendHandle(sim,b,pt(450,y+230)))
  }else{
   const b=A.create(sim,'iron','rectangle',{x:250,y:y+300,w:400,h:14});
   sim.nail(b,pt(265,y+307));sim.nail(b,pt(635,y+307));
   for(const x of [362,538])M.Body.setVelocity(sim.add('iron',x,y+269),pt(0,26))
  }
 }
 if(plates)for(let f=1;f<cut;f++)stroke(sim,grips,f);
 assert(!sim.bodies.some(b=>b.art.torn));
 return {sim,grips,plates,cut}
}
function stroke(sim,grips,f){
 for(const g of grips){
  sim.shapes.pullHandle(sim,g,pt(450+f*.5,g.start.y+f));
  sim.shapes.stepBeam(sim,g.b,g.r,g)
 }
}
// Find the first tear outside the sampled interval. The material laws
// changed after v98. Sampling its old step 31 now measures only bending.
function firstTear(v){
 const {sim,grips}=setup(v,true);
 for(let f=1;f<=90;f++){
  stroke(sim,grips,f);
  if(sim.bodies.some(b=>b.art.torn))return f
 }
 throw Error('Plate stayed intact')
}
function fractureStep(scene){
 if(scene.plates)stroke(scene.sim,scene.grips,scene.cut);
 else scene.sim.tick();
 scene.grips.length=0
}
function check(scene){
 assert.equal(scene.sim.bodies.filter(b=>b.art.torn).length,n*(scene.plates?2:3))
}
async function sample(scene,all){
 await session.post('HeapProfiler.startSampling',{samplingInterval:2048,
  includeObjectsCollectedByMajorGC:all,includeObjectsCollectedByMinorGC:all});
 fractureStep(scene);
 await session.post('HeapProfiler.collectGarbage');
 const {profile}=await session.post('HeapProfiler.stopSampling');
 check(scene); // Keep the result live until after collection.
 function bytes(node,inStep=false){
  const keep=inStep||node.callFrame.functionName==='fractureStep';
  let size=keep?node.selfSize:0;
  for(const child of node.children)size+=bytes(child,keep);
  return size
 }
 const result=bytes(profile.head);
 assert(result>0);return result
}
async function run(){
 session.connect();
 for(const plates of [false,true]){
  const data=versions.map(()=>[[],[]]),cut=plates?versions.map(firstTear):[1,1];
  console.log(plates?'plates':'beams','fracture steps',...cut);
  for(let i=0;i<4;i++)for(const [k,v] of versions.entries()){
   const scene=setup(v,plates,cut[k]);fractureStep(scene);check(scene)
  }
  for(let i=0;i<10;i++)for(let mode=0;mode<2;mode++)for(let j=0;j<2;j++){
   const k=(i+j+mode)%2;
   data[k][mode].push(await sample(setup(versions[k],plates,cut[k]),mode===0))
  }
  const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
  for(const [i,[total,live]] of data.entries()){
   const a=mean(total),b=mean(live);
   console.log(i?'current':'base',plates?'plates':'beams','allocated',Math.round(a),
    'retained',Math.round(b),'transientEstimate',Math.round(a-b),'bytes')
  }
 }
}
// Cross-check the strip burst without the sampling profiler. Measure
// growth over one synchronous step and exclude intervals interrupted by
// collection. Keep ArrayBuffer storage separate from the JavaScript heap.
async function growth(){
 const {PerformanceObserver}=require('node:perf_hooks');
 const natural=process.argv.includes('--natural');
 if(!natural&&!global.gc)throw Error('Use node --expose-gc --max-semi-space-size=64');
 const events=[],runs=[],observer=new PerformanceObserver(list=>events.push(...list.getEntries()));
 observer.observe({entryTypes:['gc']});
 const warmup=natural||process.argv.includes('--warm')?80:12;
 const samples=natural?100:30;
 for(let i=-warmup;i<samples;i++)for(let j=0;j<2;j++){
  const k=(i+j)&1,scene=setup(versions[k],false);
  if(i>=0&&!natural)global.gc();
  const t=performance.now(),before=process.memoryUsage();
  fractureStep(scene);
  const after=process.memoryUsage(),end=performance.now();
  if(i>=0)runs.push({k,t,end,heap:after.heapUsed-before.heapUsed,buffers:after.arrayBuffers-before.arrayBuffers});
  check(scene);
  await new Promise(resolve=>setImmediate(resolve))
 }
 await new Promise(resolve=>setImmediate(resolve));
 observer.disconnect();
 for(let k=0;k<2;k++){
  const valid=runs.filter(r=>r.k===k&&r.heap>=0&&!events.some(e=>e.startTime<r.end&&e.startTime+e.duration>r.t));
  assert(valid.length>0);
  const median=key=>valid.map(r=>r[key]).sort((a,b)=>a-b)[Math.floor(valid.length/2)];
  console.log(k?'current':'base','retained samples',valid.length,'heap growth',median('heap'),'array buffers',median('buffers'))
 }
}
if(process.argv.includes('--growth')||process.argv.includes('--natural'))growth();
else run().finally(()=>session.disconnect());
