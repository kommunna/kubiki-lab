'use strict';
// Diagnostic only. Identify contact normals we cannot simply delete from
// the reference engine without changing the response. Use original material coordinates
// to tag strips between two completely covered vertical cuts. At runtime
// check the direction of their local x-axis and rule out the same normal
// on the opposing part. This is a count of rows, not distinct contacts.
const {Sandbox,Shapes,RigidBodies:{Body},Contacts:{Sleeping}}=require('./reference.cjs')(Number(process.argv[2]||132));
const {grid}=require('../tests/contour-scene')(Sandbox,Shapes,{Body,Sleeping});
const hidden=new WeakSet();
function interior(b){
 const strips=b.art?.mesh?.rects;
 if(!strips||!strips.every(r=>r.points))return;
 const cuts=new Map();
 for(const [i,r] of strips.entries()){
  const v=r.points;
  for(let j=0;j<v.length;j++){
   const p=v[j],q=v[(j+1)%v.length];
   if(p[0]!==q[0])continue;
   let group=cuts.get(p[0]);
   if(!group)cuts.set(p[0],group=[]);
   group.push({i,lo:Math.min(p[1],q[1]),hi:Math.max(p[1],q[1]),up:p[1]>q[1]})
  }
 }
 const tally=new Map();
 for(const group of cuts.values())for(const k of group){
  const covered=group.some(y=>y.up!==k.up&&y.i!==k.i&&y.lo<=k.lo+1e-10&&y.hi>=k.hi-1e-10);
  if(covered)tally.set(k.i,(tally.get(k.i)||0)+1)
 }
 for(const [i,n] of tally)if(n===2)hidden.add(b.parts[i+1])
}
function aligned(p,n){
 return p.axes.some(a=>Math.abs(a.x*n.x+a.y*n.y)>1-1e-12)
}
function alongCut(p,n){
 return hidden.has(p)&&Math.abs(Math.cos(p.parent.angle)*n.x+Math.sin(p.parent.angle)*n.y)>1-1e-12
}
const original=Math.random;
console.log('specimen rows internal_axis_only');
try{
 for(const name of ['metal','rock','timber','arc']){
  let seed=100;
  Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const s=grid(name);
  for(const b of s.bodies)interior(b);
  for(let i=0;i<60;i++)s.tick();
  const b=s.bodies[0],at={...b.parts[1].position};
  s.hold(b,at,[b],0);
  let total=0,used=0;
  (s.engine.events.afterUpdate??=[]).push(()=>{
   for(const {bodyA:a,bodyB:b,normal:n} of s.engine.detector.collisions){
    total++;
    if(alongCut(a,n)&&!aligned(b,n)||alongCut(b,n)&&!aligned(a,n))used++
   }
  });
  for(let i=1;i<=45;i++){
   s.move({x:at.x+i*3,y:at.y-i*2},i*16);s.tick()
  }
  console.log(name,total,used)
 }
}finally{Math.random=original}
