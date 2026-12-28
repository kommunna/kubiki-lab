'use strict';
// Node 24, V8 allocation sampling. Never use these runs for timing.
// Compare the bytes allocated *during* a split with the subset of new
// allocations still reachable after collection. Pre-existing memory,
// native allocation and the display are outside the sampling scope.
const {Session}=require('node:inspector/promises'),path=require('node:path');
const assert=require('node:assert/strict');
if(!process.argv[2])throw Error('Supply a v98 checkout');
const versions=[path.resolve(process.argv[2]),path.resolve(__dirname,'..')].map(base=>
 [require(base+'/physics'),require(base+'/vendor/matter.min')]);
const session=new Session(),n=30,pt=(x,y)=>({x,y});
function setup([S,M],plates){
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
 if(plates)for(let f=1;f<=30;f++)stroke(sim,grips,f);
 return {sim,grips,plates}
}
function stroke(sim,grips,f){
 for(const g of grips){
  sim.shapes.pullHandle(sim,g,pt(450+f*.5,g.start.y+f));
  sim.shapes.stepBeam(sim,g.b,g.r,g)
 }
}
function fractureStep(scene){
 if(scene.plates)stroke(scene.sim,scene.grips,31);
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
  const data=versions.map(()=>[[],[]]);
  for(let i=0;i<4;i++)for(const v of versions){
   const scene=setup(v,plates);fractureStep(scene);check(scene)
  }
  for(let i=0;i<10;i++)for(let mode=0;mode<2;mode++)for(let j=0;j<2;j++){
   const k=(i+j+mode)%2;
   data[k][mode].push(await sample(setup(versions[k],plates),mode===0))
  }
  const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
  for(const [i,[total,live]] of data.entries()){
   const a=mean(total),b=mean(live);
   console.log(i?'current':'base',plates?'plates':'beams','allocated',Math.round(a),
    'retained',Math.round(b),'transientEstimate',Math.round(a-b),'bytes')
  }
 }
}
run().finally(()=>session.disconnect());
