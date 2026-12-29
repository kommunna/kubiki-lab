'use strict';
// Time in 60 Hz simulation ticks. The same torch, seed and shock run
// against the frozen v135 solver and the current game.
const assert=require('node:assert/strict');
const reference=require('../tools/reference.cjs')(135);
const current={Sandbox:require('../physics'),Shapes:require('../shapes')};
const original=Math.random;
function measure({Sandbox,Shapes},kind){
 let z=175;
 Math.random=()=>((z=Math.imul(z,1664525)+1013904223>>>0)/4294967296);
 const s=new Sandbox(900,600,60);
 s.space=true;
 const b=s.add(kind,450,570,0,0,{seed:349}),cuts=[];
 let ignition,cover,crack,end,last=1;
 for(let t=1;t<=3200;t++){
  if(t<=(kind==='wood'?18:42))s.flame(450,570,3);
  s.tick();
  if(!ignition&&b.art.fire)ignition=t;
  if(!cover&&b.art.embers?.size>=.75*312)cover=t;
  if(!crack&&b.art.carbon?.node&&b.art.carbon.score>Shapes.Ash.config.crackAt)crack=t;
  if(last!==s.bodies.length){cuts.push(t);last=s.bodies.length}
  if(!end&&ignition&&!s.bodies.some(q=>q.art.fire))end=t;
  if(end&&t>end+180)break
 }
 assert(ignition&&cover&&crack&&end&&cuts.length);
 assert(s.bodies.every(q=>q.art.brittle)&&!s.pbd.items.length);
 s.blast(450,570,false,false);
 for(let i=0;i<45;i++)s.tick();
 assert.equal(s.bodies.length,0);
 assert(s.pbd.items.every(p=>p.kind==='ash'&&p.r>=2.61&&p.r<=3.33&&p.loadFactor===.26));
 return {ignition,cover,crack,cuts,end,ash:s.pbd.items.length}
}
try{
 for(const kind of ['wood','coal']){
  const old=measure(reference,kind),next=measure(current,kind);
  const factor=(next.end-next.ignition)/(old.end-old.ignition);
  assert(factor>9.5&&factor<10.5);
  assert(Math.abs(old.ignition-next.ignition)<=2&&Math.abs(old.cover-next.cover)<=4);
  assert(next.crack>next.cover&&next.crack<next.end*.23);
  assert(next.cuts[0]>next.crack&&next.cuts[0]<next.end*.45);
  assert(next.cuts.at(-1)-next.cuts[0]>next.end*.45&&next.cuts.at(-1)<next.end-60);
  assert(next.ash>0&&next.ash<old.ash*.3);
  console.log(kind,{old,next,factor})
 }
}finally{Math.random=original}
