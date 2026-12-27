'use strict';
// Time the grain avalanche and local rim contact paths. Switching them off changes
// trajectories, contact counts, settling times and therefore the workload.
const assert=require('node:assert/strict');
const S=require('../physics.js'),Trial=require('../tests/avalanche.js');
const Slope=require('../tests/slope.js'),Scene=require('../tests/frame-scene.js');
const once=process.argv.includes('--once');
const median=a=>a.slice().sort((x,y)=>x-y)[a.length>>1];
const pct95=a=>a.slice().sort((x,y)=>x-y)[Math.ceil(a.length*.95)-1];
const results=new Map();
function measure(key,sim,count,advance,save){
 const q=sim.pbd;
 let surface=0,body=0,support=0,releases=0,checks=0,hits=0,triggers=0,total=0;
 const durations=[],calls=[];
 const seen=new Set(),contacts=q.rimContact,load=q.support;
 q.rimContact=function(...args){
  const t=performance.now(),ok=contacts.apply(this,args);
  body+=performance.now()-t;checks++;if(ok)hits++;
  return ok
 };
 q.support=function(...args){
  const t=performance.now(),ret=load.apply(this,args);
  support+=performance.now()-t;return ret
 };
 for(let i=0;i<count;i++){
  const slopes=q.slopes;
  if(slopes&&!seen.has(slopes)){
   const release=slopes.release;seen.add(slopes);
   slopes.release=function(...args){
    const t=performance.now(),ok=release.apply(this,args),dt=performance.now()-t;
    surface+=dt;calls.push(dt);releases++;if(ok)triggers++;
    return ok
   }
  }
  const old=surface+body,start=performance.now();
  advance(i);
  total+=performance.now()-start;
  durations.push(surface+body-old)
 }
 delete q.rimContact;delete q.support;
 for(const slopes of seen)delete slopes.release;
 const row=[count,total/count,surface/count,body/count,(support-body)/count,100*(surface+body)/total,
  pct95(durations),releases,triggers,checks,hits,calls.length?pct95(calls):0];
 if(save){
  if(!results.has(key))results.set(key,[]);
  results.get(key).push(row)
 }
}
function series(seed,save){
 const original=Math.random;
 const random=()=>{let x=seed;Math.random=()=>((x=Math.imul(x,1664525)+1013904223>>>0)/4294967296)};
 try{
  const trial=new Trial(S,7,900,seed);
  measure('pour900',trial.sim,1200,f=>trial.slow(f),save);
  assert.equal(trial.q.items.length,900);
  for(const angle of [0,12,32,null,46]){
   random();
   const s=new S(1120,650,60);s.gravity(9.81,0);
   const scene=new Slope(s,angle),q=s.pbd,n=q.items.length;
   if(angle===46){
    measure('collapse46',s,180,()=>s.tick(),save)
   }else{
    for(let i=0;!q.idle&&i<430;i++)s.tick();
    scene.drop(); // Same 430-tick settling limit as tests/slopes.cjs.
    measure(angle===null?'mound':('balls'+angle),s,180,()=>s.tick(),save)
   }
   assert.equal(q.items.length,n)
  }
  for(const [kind,key] of [['blocks','blocks36'],['wide','stir203'],['paddle+blocks','stir36']]){
   random();
   const scene=new Scene(S,Trial,kind),s=scene.sim;
   while(scene.warm()){}
   scene.mount();
   for(let i=0;i<36;i++){s.pbd.relaxed=kind!=='blocks'&&i>=10;scene.move(i);s.tick()}
   measure(key,s,144,f=>{scene.move(f+36);s.tick()},save);
   if(kind==='paddle+blocks')measure('stop36',s,120,()=>s.tick(),save);
   assert.equal(s.pbd.items.length,10000)
  }
 }finally{Math.random=original}
}
// Diagnostic only. Start from the same settled bed, then disable the avalanche and rim
// branches for the second scene. Count changed positions as a warning
// against interpreting total time differences as pure solver costs.
function ab(){
 const original=Math.random;
 function build(kind,seed){
  let x=seed;
  Math.random=()=>((x=Math.imul(x,1664525)+1013904223>>>0)/4294967296);
  if(kind==='balls32'){
   const s=new S(1120,650,60);s.gravity(9.81,0);
   const scene=new Slope(s,32);
   for(let f=0;!s.pbd.idle&&f<430;f++)s.tick();
   scene.drop();
   return {s,step(){s.tick()},travel(){return scene.travel().reduce((a,b)=>a+b)/4}}
  }
  const scene=new Scene(S,Trial,kind),s=scene.sim;
  while(scene.warm()){}
  scene.mount();
  for(let f=0;f<36;f++){s.pbd.relaxed=kind!=='blocks'&&f>=10;scene.move(f);s.tick()}
  return {s,step(f){scene.move(f+36);s.tick()},travel(){return 0}}
 }
 function differences([a,b]){
  const p=a.s.pbd.items,q=b.s.pbd.items;
  assert.equal(p.length,q.length);
  let changed=0;
  for(let i=0;i<p.length;i++)if(p[i].x!==q[i].x||p[i].y!==q[i].y)changed++;
  return changed
 }
 try{
  console.log('scene mean_tick_on mean_tick_off grains_changed mean_ball_travel_on mean_ball_travel_off');
  for(const kind of ['balls32','wide','paddle+blocks','blocks']){
   const count=kind==='balls32'?180:144,series=[];
   for(let rep=0;rep<(once?1:4);rep++){
    const seed=[52,52,21,134][rep],pair=[build(kind,seed),build(kind,seed)];
    assert.equal(differences(pair),0);
    const q=pair[1].s.pbd;
    q.naturalSlopes=false;q.rimContact=()=>false;
    const time=[0,0];
    for(let i=0;i<count;i++)for(let j=0;j<2;j++){
     const ix=(rep+i+j)%2,start=performance.now();
     pair[ix].step(i);time[ix]+=performance.now()-start
    }
    if(once||rep)series.push([time[0]/count,time[1]/count,differences(pair),...pair.map(t=>t.travel())])
   }
   console.log(kind,...series[0].map((_,i)=>+median(series.map(r=>r[i])).toFixed(4)))
  }
 }finally{Math.random=original}
}
if(process.argv.includes('--ab')){
 ab()
}else{
 console.log('scene steps tick_ms surface_ms rim_ms support_excluding_rim_ms share_% p95_combined_ms scans slides rim_queries rim_hits p95_per_scan_ms');
 if(!once)series(52,false);
 for(const seed of once?[52]:[52,21,134])series(seed,true);
 for(const [key,rows] of results){
  const values=rows[0].map((_,i)=>median(rows.map(r=>r[i])));
  console.log(key,...values.map(v=>+v.toFixed(5)))
 }
}
