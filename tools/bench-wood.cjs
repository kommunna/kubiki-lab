'use strict';
// Alternate the order and discard the first three passes. Solver only, no rendering.
const root=require('node:path').resolve(__dirname,'..');
const {stroke,control}=require(root+'/tests/wood-tools.cjs'),S=require(root+'/physics');
const {chips}=require(root+'/tests/wood-debris.cjs');
const series=[[],[]],cycles=[[],[]];
const sorted=a=>a.slice().sort((a,b)=>a-b);
const med=a=>sorted(a)[Math.floor(a.length/2)];
for(let loop=0;loop<14;loop++){
 for(const i of (loop%2?[1,0]:[0,1])){
  const E=i?S:control;
  let time=0,total=0;
  for(const tool of ['G','D'])for(const [w,h,shape] of [[200,160,'rectangle'],[400,14,'rectangle'],[200,160,'ring'],[200,160,'ellipse']])for(const a of [0,45,90,135]){
   const {duration,cut}=stroke(E,a,tool,w,h,shape);
   time+=duration;total+=cut/(tool==='G'?1:2)
  }
  console.log('round',loop,'v'+(110+i),time.toFixed(2),'ms',total,'samples');
  if(loop>=3){series[i].push(time);cycles[i].push(time/total)}
 }
}
console.log('median ms',series.map(med),cycles.map(med));
const scenes=[chips(control),chips(S)];
for(const s of scenes)for(let f=0;f<360;f++)s.tick();
const cost=[[],[]];
for(let r=0;r<12;r++)for(const i of r%2?[1,0]:[0,1]){
 const s=scenes[i],t=performance.now();
 for(let f=0;f<360;f++)s.tick();
 if(r)cost[i].push((performance.now()-t)/360)
}
console.log('chips ms',cost.map(med))
