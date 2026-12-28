'use strict';
// Paired full world steps without rendering. Each sample has an independent
// target and one striker. The mixture deliberately includes different outcomes.
const path=require('node:path');
if(!process.argv[2])throw Error('Supply a v99 checkout');
const kinds=['wood','glass','brick','ice','coal','stone','rubber','sponge','jelly','slime','plastic','cube','iron'];
const versions=[path.resolve(process.argv[2]),path.resolve(__dirname,'..')].map(base=>
 [require(base+'/physics'),require(base+'/vendor/matter.min')]);
function scene([S,M],group){
 const sim=new S(900,620*group.length,60);sim.space=true;sim.gravity(0,0);
 for(const [i,k] of group.entries()){
  const y=300+620*i,b=sim.shapes.create(sim,k,'rectangle',{x:250,y,w:400,h:14});
  sim.nail(b,{x:265,y:y+7});sim.nail(b,{x:635,y:y+7});
  M.Body.setVelocity(sim.add('iron',450,y-31),{x:0,y:17})
 }
 return sim
}
for(const [name,group] of [['mixed13',kinds],['mixed26',kinds.concat(kinds)],['rubber13',Array(13).fill('rubber')]]){
 const times=versions.map(()=>[[],[],[]]),counts=versions.map(()=>[]);
 for(let i=0;i<16;i++){
  const sims=versions.map(v=>scene(v,group));
  for(let f=0;f<=60;f++)for(let j=0;j<2;j++){
   const k=(i+j)%2,sim=sims[k];
   const start=performance.now();sim.tick();const dt=performance.now()-start;
   if(i>=4)times[k][f===0?0:f<=15?1:2].push(dt);
   if(f===60&&i>=4)counts[k].push(sim.bodies.length)
  }
 }
 for(const [k,data] of times.entries()){
  console.log(name,k?'v100':'v99','bodies',Math.min(...counts[k]),Math.max(...counts[k]));
  for(const [i,t] of data.entries()){
   t.sort((a,b)=>a-b);
   console.log(['impact','next15','next45'][i],t.length,t[t.length>>1].toFixed(3),t[Math.floor(t.length*.95)].toFixed(3))
  }
 }
}
