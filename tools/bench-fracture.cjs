'use strict';
// Run with node tools/bench-fracture.cjs ../v97. Time a real single
// pointer stroke, including collision geometry, without painting.
const path=require('node:path');
if(!process.argv[2])throw Error('Supply the previous checkout');
const versions=[path.resolve(process.argv[2]),path.resolve(__dirname,'..')].map(base=>require(base+'/physics'));
const pt=(x,y)=>({x,y});
function make(S){
 const sim=new S(900,620,60),A=sim.shapes;
 sim.gravity(0,0);
 const b=A.create(sim,'iron','ring',{x:350,y:200,w:200,h:200});
 return {sim,A,b}
}
const samples=versions.map(()=>({setup:[],grip:[],growth:[],tear:[],split:[]}));
for(let rep=0;rep<56;rep++){
 const scenes=versions.map(make);
 for(let f=0;f<=90;f++)for(let j=0;j<2;j++){
  const id=(rep+j)%2,s=scenes[id],{sim,A,b}=s;
  if(s.done)continue;
  const t=performance.now();
  if(!f)s.g=A.bendHandle(sim,b,pt(450,207));
  else{
   A.pullHandle(sim,s.g,pt(450,207+f));
   s.done=A.stepBeam(sim,b,s.g.r,s.g)
  }
  const elapsed=performance.now()-t;
  if(rep<12)continue;
  if(!f)samples[id].setup.push(elapsed);
  else if(s.done)samples[id].tear.push(elapsed);
  else if(f<=45)samples[id].grip.push(elapsed);
  else if(f<=57)samples[id].growth.push(elapsed)
 }
 // Same second stroke as in the visual comparison. Track the cost of
 // converting one open contour into two independent rigid bodies.
 for(let j=0;j<2;j++){
  const id=(rep+j)%2,{sim,b,A}=scenes[id],g=A.bendHandle(sim,b,pt(450,390));
  for(let f=1;f<=84;f++){
   const t=performance.now();
   A.pullHandle(sim,g,pt(450,390-f));
   if(A.stepBeam(sim,b,g.r,g)){
    if(rep>=12)samples[id].split.push(performance.now()-t);
    break
   }
  }
  if(sim.bodies.length!==2)throw Error('Missing second tear')
 }
}
for(const [i,sample] of samples.entries())for(const [phase,times] of Object.entries(sample)){
 if(!times.length)continue;
 times.sort((a,b)=>a-b);
 const q=p=>times[Math.floor(p*times.length)].toFixed(3);
 console.log(i?'current':'base',phase,times.length,'median',q(.5),'p95',q(.95))
}
