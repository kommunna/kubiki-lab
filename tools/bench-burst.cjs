'use strict';
// Same seeds, step counts, pours and blast as tests/avalanches.html?burst.
// Default: toggle the new path. For a separate v80 checkout, pass the
// absolute or relative path to its physics.js as the first argument.
const assert=require('node:assert/strict'),path=require('node:path');
const S=require('../physics.js'),Trial=require('../tests/avalanche.js');
const file=process.argv.slice(2).find(arg=>!arg.startsWith('--'));
const base=file?require(path.resolve(file)):S;
const current=process.argv.includes('--v81');
if(current)assert.ok(file,'--v81 requires the path to v81/physics.js');
const once=process.argv.includes('--once'),results=new Map();
const median=a=>a.slice().sort((x,y)=>x-y)[a.length>>1];
function compare([a,b],name,f){
 const x=a.q,y=b.q;
 assert.equal(x.idle,y.idle,name);
 assert.equal(x.workCount,y.workCount,name);
 assert.equal(x.items.length,y.items.length,name);
 for(let i=0;i<x.items.length;i++){
  const p=x.items[i],q=y.items[i];
  // Matter IDs differ between the two sandboxes. Only one plate is present.
  if(p.x!==q.x||p.y!==q.y||p.vx!==q.vx||p.vy!==q.vy||p.rest!==q.rest||
     p.launched!==q.launched||!!p.support!==!!q.support||x.locked[i]!==y.locked[i]||
     x.quiet[i]!==y.quiet[i]||x.degree[i]!==y.degree[i]||x.seat[i]!==y.seat[i])
   assert.fail(name+' step '+f+' grain '+i)
 }
}
console.log('round / grains / scene / '+(current?'v81 / v82':'v80 / v81')+' (ms per physics step)');
for(let rep=0;rep<(once?1:4);rep++)for(const n of [3200,10000]){
 function setup(plate){
  return [base,S].map((Simulator,j)=>{
   const t=new Trial(Simulator,7,n);
   t.q.batchImpulses=current||!!j;
   t.sim.profile={pbd:0,water:0,grains:0};
   if(plate)t.mountPlate();
   return t
  })
 }
 let pair=setup(false);
 function step(name,f,action,times){
  for(let j=0;j<2;j++){
   const ix=(j+f+rep)%2,t=pair[ix],{sim}=t;
   t.withSeed(()=>{action?.(t,f);sim.profile.pbd=0;sim.tick()});
   if(times)times[ix].push(sim.profile.pbd)
  }
  compare(pair,name,f)
 }
 function settle(limit){
  for(let f=0;!pair[0].q.idle&&f<limit;f++)step('settle',f);
  assert.ok(pair.every(t=>t.q.idle),'did not settle')
 }
 function run(name,count,action){
  const times=[[],[]],key=n+' '+name;
  for(let f=0;f<count;f++)step(name,f,action,times);
  const values=times.map(median);
  console.log(rep,key,...values.map(x=>x.toFixed(4)));
  if(rep||once){
   if(!results.has(key))results.set(key,[[],[]]);
   values.forEach((v,j)=>results.get(key)[j].push(v))
  }
 }
 run('fall',84);
 settle(616);
 run('rest',80);
 run('trickle',123,({sim,q},f)=>{if(f%3===0)q.pour(sim,770,68,3)});
 settle(430);
 for(const t of pair)t.withSeed(()=>t.q.blast(t.sim,614,630,194));
 assert.ok(pair[0].q.burst===current&&pair[1].q.burst);
 run('blast',80);
 assert.equal(pair[1].q.items.length,n+123);
 pair=setup(true);
 settle(800);
 run('lift',80,(t,f)=>t.liftPlate(f));
 assert.ok(pair[0].q.burst===current&&pair[1].q.burst);
 assert.equal(pair[1].q.items.length,n)
}
for(const [key,sets] of results){
 const [a,b]=sets.map(median);
 console.log('total',key,a.toFixed(4),b.toFixed(4),((b/a-1)*100).toFixed(1)+'%')
}
