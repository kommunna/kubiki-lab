'use strict';
// An intentionally severe case in addition to the two-striker benchmark.
// Batch 30 simultaneous diagonal strokes using the same API as the hand.
// Measure the actual solve and collider refit, without drawing or sim.tick.
const path=require('node:path');
if(!process.argv[2])throw Error('Supply the previous checkout');
const versions=[path.resolve(process.argv[2]),path.resolve(__dirname,'..')].map(base=>require(base+'/physics'));
const pt=(x,y)=>({x,y});
function make(S,n){
 const sim=new S(900,620*n,60),A=sim.shapes;
 sim.gravity(0,0);
 const grips=Array.from({length:n},(_,i)=>{
  const y=220+620*i;
  const b=A.create(sim,'iron','rectangle',{x:350,y,w:200,h:160});
  return A.bendHandle(sim,b,pt(450,y+10))
 });
 return {sim,A,grips}
}
for(const n of [1,8,30]){
 const samples=versions.map(()=>({plain:[],fork:[],split:[]}));
 for(let rep=0;rep<16;rep++){
  const scenes=versions.map(S=>make(S,n));
  for(let f=1;f<=31;f++)for(let j=0;j<2;j++){
   const k=(j+rep)%2,{sim,A,grips}=scenes[k];
   const start=performance.now();
   for(const g of grips){
    A.pullHandle(sim,g,pt(450+f*.5,g.start.y+f));
    A.stepBeam(sim,g.b,g.r,g)
   }
   const dt=performance.now()-start;
   if(rep>=4)samples[k][f<26?'plain':f<31?'fork':'split'].push(dt);
   if(f===30&&grips.some(g=>!g.r.front?.opening||!!g.r.front.fork!==!!k))throw Error('Wrong active crack count');
   if(f===31&&sim.bodies.length!==2*n)throw Error('Wrong fragment count')
  }
 }
 for(const [k,s] of samples.entries())for(const [label,values] of Object.entries(s)){
  values.sort((a,b)=>a-b);
  console.log(k?'current':'base',n,label,values.length,'median',values[values.length>>1].toFixed(3),'p95',values[Math.floor(values.length*.95)].toFixed(3))
 }
}
