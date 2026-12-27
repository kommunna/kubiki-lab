'use strict';
const assert=require('node:assert/strict');
const Sandbox=require('../physics.js');
const original=Math.random;

// Loose on the surface, then two partly buried rows with a fresh layer
// poured on top. Keep the same seed and tick count for before/after runs.
function test(scene,seed){
 let state=seed;
 Math.random=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
 const s=new Sandbox(900,600,60),q=s.pbd;
 s.gravity(9.81,0);
 function pour(n,y){
  for(let i=0;i<n;i++)q.put(s,'sand2',30+i%126*6.7,y+Math.floor(i/126)*6.75)
 }
 pour(3600,100);
 for(let i=0;i<340;i++)s.tick();
 const buried=scene==='buried',blocks=scene==='three rows'?36:24;
 for(let i=0;i<blocks;i++){
  const y=buried?440+70*Math.floor(i/12):70+84*Math.floor(i/12);
  s.add('cube',65+70*(i%12),y,0,(Math.random()-.5)*.51)
 }
 if(buried)pour(1400,50);
 const n=q.items.length;
 let lastMotion=0,quiet=0;
 const tail=[],xy=q.items.map(p=>[p.x,p.y]);
 for(let f=1;f<=700;f++){
  const revision=q.revision;
  const start=performance.now();
  s.tick();
  if(f>580)tail.push(performance.now()-start);
  if(!q.idle||q.workCount||q.revision!==revision)lastMotion=f;
  else if(f>580)quiet++;
  if(f===580)for(let i=0;i<n;i++){
   xy[i][0]=q.items[i].x;xy[i][1]=q.items[i].y
  }
 }
 const drift=Math.max(...q.items.map((p,i)=>Math.hypot(p.x-xy[i][0],p.y-xy[i][1])));
 console.log(scene,seed,'last active step',lastMotion,'quiet steps',quiet,'drift',drift.toFixed(3),'median ms',tail.sort((a,b)=>a-b)[59].toFixed(3));
 assert.equal(q.items.length,n);
 assert.equal(quiet,120,'sand did not remain asleep');
 assert.equal(drift,0,'resting grains moved');
 assert.equal(s.bodies.length,blocks);
 // A sleeping pile cannot leave any level of the stack floating.
 const heights=s.bodies.map(b=>b.position.y);
 q.clear();
 for(let i=0;i<120;i++)s.tick();
 for(let i=0;i<blocks;i++)assert.ok(s.bodies[i].position.y>heights[i]+25,'lost support under cube '+i)
}
// Removing sand under one stack must wake every level, while a second
// stack stays fixed even though erasure changes its grain indices.
function undermine(){
 let state=21;
 Math.random=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
 const s=new Sandbox(900,600,60),q=s.pbd;s.gravity(9.81,0);
 function run(n){for(let i=0;i<n;i++)s.tick()}
 for(let i=0;i<3200;i++)q.put(s,'sand2',30+i%125*6.7,140+Math.floor(i/125)*7);
 run(340);
 const stack=x=>[330,255,180].map(y=>s.add('cube',x,y)),left=stack(225),right=stack(668);
 run(500);
 const pos=b=>[b.position.x,b.position.y,b.angle];
 const saved=right.map(pos),y=left.map(b=>b.position.y);
 assert.ok(q.idle&&s.bodies.every(b=>b.isSleeping));
 s.shapes.erase(s,{x:118,y:y[0]+74},{x:328,y:y[0]+74},42);
 s.tick();
 assert.ok(left.every(b=>!b.isSleeping)&&right.every(b=>b.isSleeping));
 run(150);
 assert.ok(left.every((b,i)=>b.position.y>y[i]+20));
 assert.deepEqual(saved,right.map(pos))
}

try{
 const cases=process.argv.includes('--all')?[52,134,455]:[52];
 for(const seed of cases)for(const scene of ['two rows','three rows','buried'])test(scene,seed)
 undermine()
}finally{Math.random=original}
console.log('OK: sand stacks, buried loads, local support removal and wake');
