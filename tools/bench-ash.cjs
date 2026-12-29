'use strict';
// Time only touch scheduling + the first 48 simulation ticks. The same
// fully spent material is used in each trial, independent of ignition time.
const assert=require('node:assert/strict');
const S=require('../physics'),{Ash}=require('../shapes');
const rounds=Number(process.argv[2]||3),config=Ash.config;
const counts=process.argv.slice(3).map(Number);
const oldRandom=Math.random;
function trial(n){
 let seed=175;
 Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const s=new S(1280,720,60);
 for(let i=0;i<n;i++)s.add('wood',65+64*(i%18),690-60.2*Math.floor(i/18));
 for(let i=0;i<90;i++)s.tick();
 for(const b of s.bodies)s.burnout(b);
 for(let i=0;i<90;i++)s.tick();
 assert.equal(s.bodies.length,n);assert(!s.pbd.items.length);
 const start=performance.now();
 for(const b of s.bodies)assert(s.touchAsh({x:b.position.x-27,y:b.position.y}));
 const plan=performance.now()-start,times=[];
 let peak=0,end=0;
 for(let i=0;i<90;i++){
  const t=performance.now();s.tick();
  if(i<48)times.push(performance.now()-t);
  if(!s.bodies.length&&!end)end=i+1;
  peak=Math.max(peak,s.ashFx.length);
  assert(peak<=config.limit);assert(s.pbd.items.length<=config.maxAsh);
  assert(s.bodies.length<=n)
 }
 assert(end>0&&end<=48);
 assert(!s.engine.world.bodies.some(b=>b.label==='wood'));
 assert(!s.engine.pairs.list.some(p=>p.isActive));
 assert(s.pbd.items.length>n&&s.pbd.items.every(p=>p.cinder&&Number.isFinite(p.x+p.y+p.vx+p.vy)));
 return {times,peak,grains:s.pbd.items.length,end,plan}
}
try{
 console.log('objects plan_ms median_ms p95_ms max_ms fx_peak grains ticks');
 for(const n of counts.length?counts:[1,24,60]){
  trial(n);
  const runs=Array.from({length:rounds},()=>trial(n));
  const times=runs.flatMap(r=>r.times).sort((a,b)=>a-b);
  const quantile=q=>times[Math.ceil(q*times.length)-1].toFixed(2);
  console.log(n,(runs.reduce((total,r)=>total+r.plan,0)/rounds).toFixed(2),
   quantile(.5),quantile(.95),quantile(1),
   ...['peak','grains','end'].map(k=>Math.max(...runs.map(r=>r[k]))))
 }
}finally{Math.random=oldRandom}
