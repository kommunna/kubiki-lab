'use strict';
// Node 24. Heap sampling across whole runs with ordinary GC. No per-step
// profiler restarts or manual GC. Keep setup and verification off the
// measured stack. Run without inspector flags for representative timings
// in bench-contours.cjs separately.
const assert=require('node:assert/strict'),path=require('node:path');
const {Session}=require('node:inspector/promises'),session=new Session();
const make=require('../tests/contour-scene');
if(!process.argv[2])throw Error('Pass the v123 checkout directory');
const versions=[path.resolve(process.argv[2]),path.resolve(__dirname,'..')].map(base=>{
 const S=require(base+'/physics'),A=require(base+'/shapes'),{Body}=require(base+'/bodies');
 const scenes=make(S,A,{Body,Sleeping:require(base+'/contacts').Sleeping});
 return {S,A,Body,scenes}
});
function setup({S,A,Body,scenes},kind){
 if(kind==='bend'){
  const sim=new S(900,620,60);sim.gravity(0,0);
  const b=A.create(sim,'iron','rectangle',{x:350,y:220,w:200,h:160});
  const g=A.bendHandle(sim,b,{x:450,y:230});
  return {sim,tick(i){
   A.pullHandle(sim,g,{x:450+i*.5,y:g.start.y+i});
   A.stepBeam(sim,b,g.r,g)
  }}
 }
 if(kind==='strip'||kind==='wood'){
  const count=kind==='strip'?30:12,s=new S(2700,620*count,60);s.gravity(0,0);
  for(let i=0;i<count;i++){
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
  return {sim:s,tick:()=>s.tick()}
 }
 const sim=scenes.grid(kind,'pile');
 for(let i=0;i<10;i++)sim.tick();
 return {sim,tick:()=>sim.tick()}
}
// Named entry points identify the versions within one shared profile.
function priorStep(scene,i){scene.tick(i)}
function currentStep(scene,i){scene.tick(i)}
function compare(a,b){
 assert.equal(a.bodies.length,b.bodies.length);
 assert.equal(a.engine.pairs.size,b.engine.pairs.size);
 for(let i=0;i<a.bodies.length;i++){
  const p=a.bodies[i],q=b.bodies[i];
  assert.equal(p.position.x,q.position.x);assert.equal(p.position.y,q.position.y);
  assert.equal(p.angle,q.angle);assert.equal(p.parts.length,q.parts.length);
  assert.equal(p.art.torn,q.art.torn);
  if(p.art.flex)assert.deepEqual(p.art.flex.q,q.art.flex.q)
 }
}
async function bench(kind,steps,rep,warm){
 const tick=[priorStep,currentStep];
 for(let pass=-warm;pass<rep;pass++){
  if(!pass)await session.post('HeapProfiler.startSampling',{samplingInterval:2048,
   includeObjectsCollectedByMajorGC:true,includeObjectsCollectedByMinorGC:true});
  const pair=[];
  for(let j=0;j<2;j++){
   const k=(pass+j)&1;
   pair[k]=setup(versions[k],kind)
  }
  for(let i=1;i<=steps;i++){
   for(let j=0;j<2;j++){
    const k=(pass+j+i)&1;tick[k](pair[k],i)
   }
   compare(pair[0].sim,pair[1].sim)
  }
 }
 const {profile}=await session.post('HeapProfiler.stopSampling');
 const bytes=[0,0];
 function visit(node,k){
  if(node.callFrame.functionName==='priorStep')k=0;
  if(node.callFrame.functionName==='currentStep')k=1;
  if(k>=0)bytes[k]+=node.selfSize;
  for(const child of node.children)visit(child,k)
 }
 visit(profile.head,-1);assert(bytes.every(x=>x>0));
 console.log(kind,rep*steps,...bytes.map(x=>Math.round(x/(rep*steps))))
}
// Exact object identities provide a separate control independent of
// stack sampling. Count transitions, not the contacts lasting a whole run.
function reuse(k,kind){
 const {sim}=setup(versions[k],kind);
 const seenPairs=new WeakSet(),seenHits=new WeakSet();
 let starts=0,pairs=0,hits=0;
 // Include records already live (or retired) at the end of warm-up.
 const store=sim.engine.pairs;
 function record(p){
  seenPairs.add(p);seenHits.add(p.collision)
 }
 for(const p of store.list)record(p);
 for(const p of store.collisionEnd)record(p);
 for(const p of store.freePairs||[])seenPairs.add(p);
 for(const c of store.freeHits||[])seenHits.add(c);
 require('../world').Events.on(sim.engine,'collisionStart',e=>{
  for(const p of e.pairs){
   starts++;
   if(seenPairs.has(p))pairs++;
   if(seenHits.has(p.collision))hits++;
   record(p)
  }
 });
 for(let i=0;i<50;i++)sim.tick();
 return [starts,pairs,hits]
}
async function run(){
 if(process.argv.includes('--contacts')){
  for(const kind of ['arc','metal','timber','rock']){
   const base=reuse(0,kind),current=reuse(1,kind);
   assert.equal(current[0],base[0]);
   assert.equal(base[1]+base[2],0);
   assert(current[1]>0&&current[2]>0);
   console.log(kind,...current)
  }
  return
 }
 session.connect();
 for(const kind of ['arc','metal','timber','rock'])await bench(kind,50,5,2);
 await bench('bend',42,12,4);
 for(const kind of ['strip','wood'])await bench(kind,1,16,10)
}
run().finally(()=>{if(!process.argv.includes('--contacts'))session.disconnect()});
