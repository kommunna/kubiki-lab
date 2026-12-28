'use strict';
// Run with node tools/bench-flex.cjs ../v96 from a current checkout.
// Interleave fixed steps. Leave construction, drawing and the impact step
// out of the steady-state statistics. All numbers are milliseconds.
const path=require('node:path');
if(!process.argv[2])throw Error('Supply a checkout to compare against');
const versions=[path.resolve(process.argv[2]),path.resolve(__dirname,'..')].map(base=>
 [require(base+'/physics'),require(base+'/vendor/matter.min')]);
// The original stress test stays below crack initiation. --cracks drives
// each strip just over onset. --deeper also crosses internal supports.
const deeper=process.argv.includes('--deeper'),cracks=deeper||process.argv.includes('--cracks');
function make([S,M],n){
 const sim=new S(900,620*n,60);sim.bars=[];sim.gravity(0,0);
 for(let i=0;i<n;i++){
  const y=300+i*620,b=sim.shapes.create(sim,'iron','rectangle',{x:250,y,w:400,h:14});
  sim.bars.push(b);sim.nail(b,{x:265,y:y+7});sim.nail(b,{x:635,y:y+7});
  for(const x of [362,538])M.Body.setVelocity(sim.add('iron',x,y-31),{x:0,y:deeper?21:cracks?20:17})
 }
 return sim
}
const stress=process.argv.includes('--stress');
function run(n){
 const data=[[],[]],first=[[],[]],active=[[],[]];
 for(let repeat=0;repeat<18;repeat++){
  const sims=versions.map(v=>make(v,n));
  for(let f=0;f<60;f++)for(let j=0;j<2;j++){
   const i=(repeat+j)%2;
   const t=performance.now();sims[i].tick();
   const dt=performance.now()-t;
   if(repeat>=4){
    (f===0?first:data)[i].push(dt);
    if(f>=1&&f<=12)active[i].push(dt)
   }
  }
  if(cracks){
   const bars=sims[1].bars;
   if(bars.some(b=>!(b.art.flex?.front?.advance>0)))throw Error('Missing partial crack');
   if(deeper&&bars.some(b=>!b.art.flex.front.crossed?.length))throw Error('No weakened links')
  }
 }
 for(let i=0;i<2;i++){
  active[i].sort((a,b)=>a-b);data[i].sort((a,b)=>a-b);first[i].sort((a,b)=>a-b);
  console.log(i?'current':'base',n,'beams, impact',first[i][7].toFixed(3),
   'active',active[i][active[i].length>>1].toFixed(3),'median',data[i][data[i].length>>1].toFixed(3),'p95',data[i][Math.floor(.95*data[i].length)].toFixed(3))
 }
}
for(let pair=0;pair<2;pair++)for(const n of stress?[1,8,10,30,50]:cracks?[1,8,30]:[1,8])run(n)
