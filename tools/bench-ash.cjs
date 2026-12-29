'use strict';
// Run successive builds in isolation from the release archives. Timing includes
// contact resolution, thermal simulation, break-up, particles and PBD. No draw.
const reference=require('./reference.cjs'),assert=require('node:assert/strict');
const versions=[134,135],engines=versions.map(reference),rounds=Number(process.argv[2]||3);
const counts=process.argv.slice(3).map(Number);
const oldRandom=Math.random;
function trial({Sandbox,Shapes},n){
 let seed=175;
 Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const s=new Sandbox(1280,720,60);
 for(let i=0;i<n;i++){
  const b=s.add('wood',65+80*(i%15),690-62*Math.floor(i/15));
  s.shapes.initWood(b,349+i)
 }
 for(let i=0;i<90;i++)s.tick();
 for(const b of s.bodies)s.ignite(b);
 const burn=[],split=[],burst=[];
 let peak=n,fx=0,pre,spent;
 for(let i=0;i<510;i++){
  if(i===450){
   pre=s.pbd.items.length;
   spent=s.bodies.filter(b=>b.art.brittle).length
  }
  const time=performance.now();
  if(i===450)for(const x of [115,430,745,1060])s.blast(x,588,false,false);
  s.tick();
  const elapsed=performance.now()-time;
  if(i<120)burn.push(elapsed);
  else if(i<240)split.push(elapsed);
  else if(i>=450)burst.push(elapsed);
  peak=Math.max(peak,s.bodies.length);fx=Math.max(fx,s.ashFx.length);
  assert(fx<=Shapes.Ash.config.limit);
  assert(peak<=(Shapes.Ash.config.maxBodies||n));
 }
 const grains=s.pbd.items;
 assert(grains.length>0&&grains.length<=Shapes.Ash.config.maxAsh);
 assert(grains.every(p=>Number.isFinite(p.x+p.y+p.vx+p.vy)));
 assert(s.bodies.every(b=>Number.isFinite(b.position.x+b.position.y+b.angle)));
 assert.equal(s.engine.world.bodies.filter(b=>b.label==='wood').length,s.bodies.length);
 return {peak,spent,pre,remain:s.bodies.length,fx,grains:grains.length,burn,split,burst}
}
try{
 console.log('v cubes peak spent preAsh remain peakFx endAsh | burn split burst (median / p95 / max ms)');
 for(const engine of engines)trial(engine,1);
 for(const n of counts.length?counts:[1,24,60]){
  const data=[[],[]];
  for(let i=0;i<rounds;i++)for(const j of i%2?[1,0]:[0,1])data[j].push(trial(engines[j],n));
  for(const [j,v] of versions.entries()){
   const runs=data[j],results=[];
   for(const stage of ['burn','split','burst']){
    const ts=runs.flatMap(r=>r[stage]).sort((a,b)=>a-b);
    results.push([.5,.95,1].map(q=>ts[Math.ceil(q*ts.length)-1].toFixed(3)).join('/'))
   }
   console.log(v,n,...['peak','spent','pre','remain','fx','grains'].map(k=>Math.max(...runs.map(r=>r[k]))),'|',...results)
  }
 }
}finally{Math.random=oldRandom}
