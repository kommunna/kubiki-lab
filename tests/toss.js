'use strict';
// The same stroke is used by the browser comparison and regression test.
// Measure flight from the moment the handle stops, excluding its own lift.
class SandToss{
 constructor(Simulator,plate,speed,transfer=true){
  const sim=this.sim=new Simulator(900,600,60),q=this.q=sim.pbd;
  sim.gravity(9.81,0);
  this.speed=speed;
  this.frame=0;
  if(!transfer)q.launch=()=>{};
  const random=Math.random;
  let seed=52;
  Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  try{
   this.tool=plate?sim.shapes.create(sim,'iron','rectangle',{x:320,y:480,w:260,h:10}):sim.add('cube',450,490);
   sim.hold(this.tool,this.tool.position,[this.tool],0);
   const cols=plate?26:7;
   this.count=plate?130:28;
   for(let i=0;i<this.count;i++)q.put(sim,'sand2',450+(i%cols-(cols-1)/2)*6.7,452-Math.floor(i/cols)*6.7);
   for(let i=0;i<330&&!q.idle;i++)sim.tick()
  }finally{Math.random=random}
  this.grains=q.items.filter(p=>p.y<480&&Math.abs(p.x-450)<(plate?115:28));
  this.rise=this.grains.map(()=>0);
  this.start=this.tool.position.y
 }
 step(){
  const {sim,q,speed,grains,rise}=this,f=++this.frame;
  if(f<=7)sim.move({x:450,y:this.start-f*speed},16.667*f);
  sim.tick();
  if(f===7)this.base=grains.map(p=>p.y);
  if(f>7)for(let i=0;i<rise.length;i++)rise[i]=Math.max(rise[i],this.base[i]-grains[i].y);
  return f>7&&q.idle
 }
 height(){return this.rise.slice().sort((a,b)=>a-b)[this.rise.length>>1]}
}
if(typeof module!=='undefined')module.exports=SandToss;
