'use strict';
const S=require('../physics'),assert=require('node:assert/strict');
const {Body}=require('../vendor/matter.min');
function init(fast,uniform){
 let seed=61;
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const s=new S(580,380,54),q=s.pbd;
 q.wetKernel=q.batchWake=q.mergeWet=fast;
 const original=Math.random;Math.random=random;
 try{
  for(let i=0;i<1900;i++){
   const k=!uniform&&i%13===0?'powder':!uniform&&i%17===0?'ash':'sand';
   q.put(s,k,24+i%86*6,205+Math.floor(i/86)*6,0,0,uniform?.6:i%9===1?0:random())
  }
  for(let i=0;i<6;i++)s.shapes.create(s,'cube','rectangle',{x:38+i*90,y:85,w:66,h:12})
 }finally{Math.random=original}
 let coupled=0;
 const project=q.project;
 q.project=function(...args){if(args[5])coupled++;return project.apply(this,args)};
 return {q,s,random,count:()=>coupled}
}
for(const uniform of [true,false]){
 const [a,b]=[false,true].map(f=>init(f,uniform));
 let merged=false;
 for(let f=0;f<145;f++){
  for(const {q,s,random} of [a,b]){
   const saved=Math.random;Math.random=random;
   try{
    if(f===25)q.blast(s,310,313,125);
    if(f===70)Body.setVelocity(s.bodies[3],{x:3,y:-5});
    if(f===83)s.remove(s.bodies[0]);
    s.tick()
   }finally{Math.random=saved}
  }
  if(b.q.packets?.large)merged=true;
  const x=a.q,y=b.q;
  assert.equal(x.items.length,y.items.length);
  for(let i=0;i<x.items.length;i++){
   const u=x.items[i],v=y.items[i];
   if(u.x!==v.x||u.y!==v.y||u.vx!==v.vx||u.vy!==v.vy||u.moisture!==v.moisture||
      u.rest!==v.rest||u.seated!==v.seated||x.quiet[i]!==y.quiet[i]||x.locked[i]!==y.locked[i])
    assert.fail('contact mismatch '+[uniform,f,i])
  }
 }
 assert.ok(b.count()>0&&!a.count()&&merged);
}
console.log('OK: identical mixed and uniform wet contacts, batched wakes, moving groups and blasts');
