'use strict';
// Alternate the order and discard the first three passes. Solver only, no rendering.
const root=require('node:path').resolve(__dirname,'..');
const {stroke,control,engine}=require(root+'/tests/wood-tools.cjs');
const fs=require('node:fs');
// Same browser wrappers and the same Matter.js for both solvers.
const S=engine(['flip','water','grains','pbd','lab','flex','surface','fracture','iron','shapes','buoyancy','physics']
 .map(name=>fs.readFileSync(root+'/'+name+'.js','utf8')));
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
   if(!cut)throw Error('Incomplete stroke');
   time+=duration;total+=cut/(tool==='G'?1:2)
  }
  console.log('round',loop,'v'+(111+i),time.toFixed(2),'ms',total,'samples');
  if(loop>=3){series[i].push(time);cycles[i].push(time/total)}
 }
}
console.log('median ms',series.map(med),cycles.map(med));
console.log('paired changes, %',sorted(series[0].map((v,i)=>Math.round((series[1][i]/v-1)*1000)/10)));
const scenes=[chips(control),chips(S)];
for(const s of scenes)for(let f=0;f<360;f++)s.tick();
const cost=[[],[]];
for(let r=0;r<12;r++)for(const i of r%2?[1,0]:[0,1]){
 const s=scenes[i],t=performance.now();
 for(let f=0;f<360;f++)s.tick();
 if(r)cost[i].push((performance.now()-t)/360)
}
console.log('chips ms',cost.map(med))
// Time the first step after erasing, including the two new bodies when
// the sliver is recognised. Keep the fixture construction out of timing.
if(process.argv.includes('--notches')){
 const makeNotch=require(root+'/tests/notches.js');
 const rows=[[[],[]],[[],[]]];
 for(let pass=0;pass<4;pass++)for(let a=0;a<180;a+=15)for(const shape of [0,1,2]){
  for(const w of [8,14])for(const i of pass%2?[1,0]:[0,1]){
   const E=i?S:control,s=new E(900,760,60);s.gravity(0,0);
   makeNotch(s,a,w,shape);
   const t=performance.now();s.tick();
   const dt=performance.now()-t;
   if(pass)rows[w===8?0:1][i].push(dt)
  }
 }
 for(const [k,row] of rows.entries())console.log(k?'thick':'thin','post-edit tick, ms',row.map(med))
}
