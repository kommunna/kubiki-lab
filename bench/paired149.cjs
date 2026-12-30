'use strict';
// An extra control for machine-speed drift. Every version owns a complete
// sandbox, IDs and RNG closure. Switch the RNG outside the measured tick.
const V=require('./variant.cjs'),dense=require('./dense149.cjs');
const assert=require('node:assert/strict');
const [scene='1000',rep='0']=process.argv.slice(2);
const fire=scene==='fire',end=fire?2380:200;
function run(version){
 const E=V.engine(version);
 const {s,input}=fire?flame():dense(V,E);
 function flame(){
  const s=V.setup(E),c=V.controller(s);
  return {s,input:i=>V.steer(s,i,c)}
 }
 return {s,input,random:Math.random,rows:[]}
}
const pair=[run(148),run(149)];
assert.notEqual(pair[0].random,pair[1].random);
for(let i=0;i<end;i++)for(let j=0;j<2;j++){
 const p=pair[(i+j+Number(rep))&1];
 Math.random=p.random;
 p.input(i);
 const t=performance.now();p.s.tick();
 p.rows.push([i,performance.now()-t,p.s.bodies.length])
}
assert(V.state148(pair[0].s)===V.state148(pair[1].s));
console.log(JSON.stringify({scene,rep,rows:pair.map(p=>p.rows)}))
