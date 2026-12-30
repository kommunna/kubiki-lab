'use strict';
// Quick attribution. 2x2 rotation over consecutive steps, so the timings
// are indicative. The flags affect work only, never input or physical time.
const V=require('./variant.cjs'),fs=require('node:fs'),assert=require('node:assert/strict');
const flags={probe:src=>src.replace('const localRest=use151_4&&','const localRest=globalThis.__K144.rest&&')
 .replace('this.contact.memo=use151_6&&','this.contact.memo=globalThis.__K144.memo&&')};
const E=V.engine(151,flags),s=V.setup(E),q=s.pbd,hand=V.controller(s),baseline=V.engine(150);
const code=fs.readFileSync(__dirname+'/../meter.js','utf8').split('const sand=this.sandDetail.open?')[1].split(':null;')[0];
const fresh=Function('return ('+code+')'),rows=[];
let queries=0;
function tangentChecks(){
 for(const b of s.bodies){
  const m=b.art.mesh;if(!m?.carbonCut)continue;
  const d=b.art.s/18;
  for(const x of [m.left-1,m.left,m.left+.5,m.right-.5,m.right,m.right+1,-1])
   for(const y of [m.top-1,m.top,m.top+.5,m.bottom,m.bottom+1,-1])
    for(const r of [.49,.5,1,1.01,2,2.1])for(const opt of ['occupancy',true]){
     const args=[b,(x-m.cx)*d,(y-m.cy)*d,r*d,opt];
     assert.deepEqual(E.Shapes.probe(...args),baseline.Shapes.probe(...args));queries++
    }
 }
}
for(let i=0;i<3480;i++){
 V.steer(s,i,hand);
 const quiet=i>=3180,part=(i%8<4?i%4:7-i%8),detail=!!(part&1);
 flags.rest=!quiet||!(part&2);flags.memo=quiet||!(part&2);
 const d=detail?fresh():null;
 const p=s.profile={pbd:0,water:0,grains:0,sand:d};
 s.tick();s.profile=null;
 if(i===2100)tangentChecks();
 if((i>=1830&&i<2280)||quiet||[2280,2340,2580,2880].includes(i)){
  rows.push([i,+flags.rest,+flags.memo,+detail,p.pbd,q.fast,q.items.length,q.workCount,
   q.items.filter(p=>Math.hypot(p.vx,p.vy)>.001).length,
   q.locked.subarray(0,q.items.length).reduce((a,b)=>a+b,0),
   d?.sleepChecks,d?.candidates,d?.probes,d?.reused,d?.field,d?.bodies,d?.cycles])
 }
}
console.log(JSON.stringify({queries,columns:'step rest memo detail pbd fast count work active locked certified candidates probes reused field bounds substeps'.split(' '),rows}))
