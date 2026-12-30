'use strict';
const {create}=require('./grains151.cjs'),V=require('./variant.cjs'),assert=require('node:assert/strict');
function state({s,q}){
 const f=q.flow;
 return [V.state148(s), JSON.stringify(s.bodies.map(b=>[b.id,b.art.mesh?.cells.size,b.art.mesh?.carbonCut])),
 JSON.stringify(s.engine.pairs.list.map(p=>[p.left,p.right,p.isActive,p.contactCount,p.separation,p.collision?.depth,p.collision?.normal,...p.contacts.flatMap(q=>[q.vertex?.index,q.normalImpulse,q.tangentImpulse])])),
 JSON.stringify(q.items.map((p,i)=>[p.id,p.kind,p.cinder,p.x,p.y,p.vx,p.vy,p.r,p.rest,p.support,p.moisture,p.heat,p.dose,p.loadFactor,p.fuse,q.locked?.[i],q.seat?.[i],q.degree?.[i]])),
 JSON.stringify([s.grab?.parts.map(p=>p.b.id),f?.backlog,f?.pending,f?.count,f?.transfers,f?.time===s.t?Array.from(f.at.subarray(0,q.items.length)):[]])]
}
function check(a,b,i){
 for(let k=0;k<a.length;k++){
  if(a[k]===b[k])continue;
  let j=0;while(a[k][j]===b[k][j])j++;
  throw Error(JSON.stringify({i,k,j,old:a[k].slice(Math.max(0,j-100),j+100),new:b[k].slice(Math.max(0,j-100),j+100)}))
 }
}
module.exports={state,check};
if(require.main===module){
 const [scene='fire',steps=3480,flags='']=process.argv.slice(2);
 const a=create(150,scene),b=create(151,scene,false,flags);
 for(let i=0;i<+steps;i++){
  a.advance(i);b.advance(i);
  check(state(a),state(b),i);
 }
 console.log(JSON.stringify({scene,steps:+steps,flags,...V.counts(b.s)}))
}
