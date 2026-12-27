'use strict';
// Same camera, seed and trajectories as bench-motion. The empty lane is
// independent of both sand and gravity settings in the user's saved world.
class FrameScene{
 constructor(S,Trial,kind){
  this.kind=kind;
  if(kind==='lane'){
   const s=this.sim=new S(1280,720,60);
   s.gravity(9.8,0);
   for(let j=0;j<4;j++)for(let i=0;i<14;i++)s.add('cube',120+i*76,600-j*63);
   this.remaining=250
  }else{
   this.trial=new Trial(S,7,10000,21);
   this.sim=this.trial.sim
  }
 }
 warm(){
  if(this.remaining)this.remaining--;
  else if(this.kind==='lane'||this.sim.pbd.idle)return false;
  this.sim.tick();
  return true
 }
 mount(){
  const {kind,sim:s}=this;
  if(kind==='lane'){
   this.origin=s.bodies.map(b=>({...b.position}));
   this.maxTravel=0;
   const b=s.add('cube',200,100);s.hold(b,b.position,[b],0);
   return
  }
  if(kind!=='blocks'){
   let paddle;
   if(kind==='comb'||kind==='wide'){
    const teeth=kind==='wide'?40:10,right=640+10*teeth;
    const pts=[{x:640-10*teeth,y:155},{x:right,y:155}];
    for(let i=0;i<teeth;i++)pts.push({x:right-5-i*20,y:290},{x:right-15-i*20,y:165});
    paddle=s.shapes.draw(s,'iron',pts,10,false);
    if(paddle.art.mesh.rects.length!==(teeth===40?203:53))throw Error('comb')
   }else paddle=s.shapes.create(s,'iron','rectangle',{x:535,y:150,w:210,h:145});
   s.hold(paddle,paddle.position,[paddle],0)
  }
  if(kind.includes('blocks'))this.trial.withSeed(()=>{
   for(let j=0;j<3;j++)for(let i=0;i<12;i++)
    s.add('cube',80+78*i+(i>=6?260:0),58+76*j,0,(Math.random()-.5)*.24)
  })
 }
 move(f){
  const {kind,sim:s}=this,ms=(f+1)*1000/60;
  if(kind==='blocks')return;
  if(kind==='lane')return s.move({x:f%2?200:980,y:100},ms);
  const a=(f+1)*Math.PI*2/72,p=Math.min(1,(f+1)/20);
  s.move({x:640+(kind==='wide'?220:455)*Math.sin(a),y:p*480+(1-p)*222-85*Math.cos(2*a)},ms)
 }
 measure(){
  if(!this.origin)return;
  for(let i=0;i<this.origin.length;i++){
   const p=this.origin[i],b=this.sim.bodies[i];
   this.maxTravel=Math.max(this.maxTravel,Math.hypot(b.position.x-p.x,b.position.y-p.y))
  }
 }
}
if(typeof module!=='undefined')module.exports=FrameScene;
