'use strict';
// Time an actual world step with two impacts per strip, including contacts,
// new bodies and constraints. The next step is timed separately.
const path=require('node:path');
if(!process.argv[2])throw Error('Supply a previous checkout');
const wood=process.argv.includes('--wood');
const versions=[path.resolve(process.argv[2]),path.resolve(__dirname,'..')].map(base=>
 [require(base+'/physics'),require(base+'/vendor/matter.min')]);
function make([S,M],n){
 const sim=new S(900,620*n,60);sim.gravity(0,0);
 for(let i=0;i<n;i++){
  const y=300+i*620,b=sim.shapes.create(sim,wood?'wood':'iron','rectangle',{x:250,y,w:400,h:14});
  sim.nail(b,{x:265,y:y+7});sim.nail(b,{x:635,y:y+7});
  for(const x of [362,538])M.Body.setVelocity(sim.add('iron',x,y-31),{x:0,y:wood?17:26})
 }
 return sim
}
for(const n of [1,8,30,50]){
 const samples=versions.map(()=>({impact:[],next:[]}));
 for(let i=0;i<56;i++){
  const sims=versions.map(v=>make(v,n));
  for(const phase of ['impact','next'])for(let j=0;j<2;j++){
   const k=(i+j)%2,sim=sims[k];
   const start=performance.now();sim.tick();const dt=performance.now()-start;
   if(i>=8)samples[k][phase].push(dt);
   const shards=sim.bodies.filter(b=>b.art.torn);
   if(shards.length!==3*n||shards.reduce((a,b)=>a+b.art.mesh.cells.size,0)!==480*n||
    sim.lab.joints.length!==2*n)throw Error('Unexpected split')
  }
 }
 for(const [k,s] of samples.entries())for(const [phase,t] of Object.entries(s)){
  t.sort((a,b)=>a-b);
  const q=p=>t[Math.floor(p*t.length)].toFixed(3);
  console.log(k?'current':'base',n,phase,t.length,'median',q(.5),'p95',q(.95),'max',t.at(-1).toFixed(3))
 }
}
