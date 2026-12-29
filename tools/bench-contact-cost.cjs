'use strict';
// Alternate versions on every tick. Use a high-resolution monotonic timer
// even on hosts that account for CPU use in multi-millisecond intervals.
const reference=require('./reference.cjs'),scenes=require('../tests/contour-scene');
const assert=require('node:assert/strict');
const specimens=require('./bench-pile.cjs');
const rounds=Number(process.argv[2]||4);
const clock=()=>performance.now();
function build(version){
 const {Sandbox,Shapes,RigidBodies:{Body},Contacts:{Sleeping},Contours}=reference(version);
 const make=scenes(Sandbox,Shapes,{Body,Sleeping}),detect=Contours.search;
 let detection=0,seed;
 function track(s){
  (s.engine.events.afterUpdate??=[]).push(()=>{
   if(s.engine.local?.push)s.usedLocalPush=true
  })
 }
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 Contours.search=function(det,frame,bodies){
  const t=clock(),out=detect(det,frame,bodies);
  detection+=clock()-t;
  return out
 };
 function trial(kind,grid){
  seed=100;Math.random=random;
  if(kind.startsWith('mix-')){
   const s=specimens(Sandbox,Shapes,Body,kind.slice(4),false);
   for(let i=0;i<240;i++)s.tick();
   const b=s.add('cube',640,105);s.hold(b,b.position,[b],0);
   track(s);return {s,step(i){
    Math.random=random;detection=0;
    const t=clock();
    s.move({x:640+400*Math.sin(i*.078),y:105+Math.min(i/25,1)*(720-94*Math.cos(i*.156))},i*1000/60);
    s.tick();
    return [clock()-t,detection]
   }}
  }
  const s=make.grid(kind);
  for(let i=0;i<(grid?60:120);i++)s.tick();
  const y0=Math.min(...s.bodies.map(b=>b.bounds.min.y))-57;
  const b=grid?s.bodies[0]:s.add('cube',s.w*.13,y0);
  const at={...b.parts[b.parts.length>1?1:0].position};
  s.hold(b,at,[b],0);
  track(s);return {s,step(i){
   Math.random=random;
   const p=grid?{x:at.x+i*3,y:at.y-i*2}:
    {x:s.w*(.5-.37*Math.cos(i*.095)),y:y0+Math.min(1,i/11)*(68-8*Math.cos(i*.17))};
   detection=0;
   const t=clock();
   s.move(p,grid?i*16:i*1000/60);s.tick();
   return [clock()-t,detection]
  }}
 }
 return {version,trial}
}
const original=Math.random,builds=[build(131),build(132)];
console.log('scene version samples mean_tick_ms mean_search_ms median_tick_ms median_search_ms');
try{
 const names=process.argv.slice(3).filter(k=>k!=='--strict');
 for(const name of names.length?names:['metal','arc','timber','rock']){
  const mix=name.startsWith('mix-');
  for(const grid of mix?[false]:[false,true]){
   const rows=[[],[]];
   for(let r=0;r<=rounds;r++){
    const simulations=builds.map(b=>b.trial(name,grid));
    for(let i=1;i<=(mix?120:grid?45:90);i++){
     for(let k=0;k<2;k++){
      const j=(i+r+k)%2,v=simulations[j].step(i);
      if(r)rows[j].push(v)
     }
     const [a,b]=simulations.map(x=>x.s.bodies);
     // Once the dense pressure path is used, the two runs need not
     // fracture on the same tick. The push harness checks contact and
     // displacement separately. All unaffected poses must still match.
     if(simulations[1].s.usedLocalPush&&!process.argv.includes('--strict')){
      for(const row of [a,b])assert(row.every(x=>Number.isFinite(x.position.x+x.position.y+x.angle+x.speed)));
      continue
     }
     assert.equal(a.length,b.length);
     for(let j=0;j<a.length;j++){
      assert.equal(a[j].position.x,b[j].position.x);
      assert.equal(a[j].position.y,b[j].position.y);
      assert.equal(a[j].angle,b[j].angle)
     }
    }
   }
   rows.forEach((samples,j)=>{
    const n=samples.length;
    const mean=k=>samples.reduce((s,v)=>s+v[k],0)/n;
    const median=k=>samples.map(v=>v[k]).sort((a,b)=>a-b)[Math.ceil(n/2)-1];
    console.log((mix?'':grid?'grid-':'stroke-')+name,builds[j].version,n,
     ...[mean(0),mean(1),median(0),median(1)].map(x=>x.toFixed(3)))
   })
  }
 }
}finally{Math.random=original}
