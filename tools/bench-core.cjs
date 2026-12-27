'use strict';
// Compare grouped and ungrouped physics with an identical rolling threshold.
// Run one warm-up and three measured rounds, alternating which scene goes
// first at every step. Report the median of the three per-round medians.
const S=require('../physics.js'),Trial=require('../tests/avalanche.js'),assert=require('node:assert/strict');
const file=process.argv[2],base=file?require(require('node:path').resolve(file)):S;
const results={};
console.log('round / grains / scene / '+(file?'v81 ms / v82 ms':'ungrouped ms / grouped ms'));
for(let rep=0;rep<4;rep++)for(const n of [3200,10000]){
 const pair=[false,true].map(on=>{
  const t=new Trial(on?S:base,7,n);
  t.q.adaptive=!!file||on;t.sim.profile={pbd:0,water:0,grains:0};
  return t
 });
 const step=(f,fn,ms)=>{
  for(let j=0;j<2;j++){
   const ix=(j+f+rep)%2,t=pair[ix],{sim,q}=t;
   t.withSeed(()=>{fn?.(sim,q,f);sim.profile.pbd=0;sim.tick()});
   if(ms)ms[ix].push(sim.profile.pbd)
  }
 };
 function settle(){
  let f=0;
  while(!pair[0].q.idle&&f<800)step(++f);
  assert.ok(pair.every(t=>t.q.idle))
 }
 const med=a=>+a.sort((u,v)=>u-v)[a.length>>1].toFixed(4);
 function phase(label,length,action){
  const ms=[[],[]];for(let i=0;i<length;i++)step(i,action,ms);
  const times=ms.map(med),k=n+' '+label;
  console.log(rep,k,...times);
  if(rep)(results[k]??=[]).push(times);
  assert.equal(pair[0].q.items.length,pair[1].q.items.length);
  for(let i=0;i<pair[0].q.items.length;i++){
    const p=pair[0].q.items[i],r=pair[1].q.items[i];
    if(p.x!==r.x||p.y!==r.y||p.vx!==r.vx||p.vy!==r.vy)assert.fail(k+' '+i)
  }
 }
 settle();
 phase('trickle',123,(s,q,f)=>{if(f%3===0)q.pour(s,770,68,3)});
 settle();
 phase('cubes',340,(s,q,f)=>{if(f%26===0)s.add('wood',60+f/26*87,75)});
}
for(const [k,p] of Object.entries(results))console.log('total',k,...[0,1].map(ix=>p.map(m=>m[ix]).sort((a,b)=>a-b)[1]));
