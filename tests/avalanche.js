'use strict';
// Each stage has its own random sequence. Rendering or advancing one
// sandbox must never change subsequent pours in the other one.
class SandTrial{
 constructor(Simulator,stage,n=900,seed=21){
  this.stage=stage;
  this.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  this.withSeed(()=>{
   const sim=this.sim=n===900?new Simulator(900,600,60):new Simulator(1280,720,60);
   sim.gravity(9.81,0);
   const q=this.q=sim.pbd;
   if(stage===5)q.naturalSlopes=false;
   if(n===900)return;
   const cols=n===3200?91:160;
   for(let i=0;i<n;i++)q.put(sim,'sand2',sim.w/2+(i%cols-(cols-1)/2)*6.72,15+Math.floor(i/cols)*6.78)
  })
 }
 withSeed(run){
  const previous=Math.random;
  Math.random=this.random;
  try{return run()}finally{Math.random=previous}
 }
 // The mass throw starts with the same falling bed as the blast test.
 // Move a real held plate, allowing the sweep to launch individual grains.
 mountPlate(){
  const s=this.sim;
  const b=s.shapes.create(s,'iron','rectangle',{x:90,y:655,w:1100,h:10});
  s.hold(b,b.position,[b],0);
  this.startY=b.position.y
 }
 liftPlate(i){
  if(i<7)this.sim.move({x:640,y:this.startY-(i+1)*16},16.667*(i+1))
 }
 slow(i){
  this.withSeed(()=>{
   if(i%4===0)this.q.pour(this.sim,450,320,3);
   this.sim.tick()
  })
 }
 shape(){
  // Estimate the overall angle from height and footprint. Omit isolated
  // grains along the floor. This is not the local angle used by the solver.
  const pitch=this.sim.size*.145,heights=new Float64Array(Math.ceil(this.sim.w/pitch));
  for(const p of this.q.items){
   const k=Math.floor(p.x/pitch);
   heights[k]=Math.max(heights[k],this.sim.h-p.y+p.r)
  }
  const height=Math.max(...heights),width=heights.filter(h=>h>9).length*pitch;
  return {height,width,angle:Math.atan2(2*height,width)*180/Math.PI}
 }
}
if(typeof module!=='undefined')module.exports=SandTrial;
