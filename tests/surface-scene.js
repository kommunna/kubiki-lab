'use strict';
// Alternating A/B pairs. Advance both scenes outside the paint timer.
// The draw sample comes from the same FrameMeter as in the main game.
class SurfaceScene{
 constructor(S,artist,ctx,kind,material='wood'){
  const sim=this.sim=new S(1280,720,kind==='pile'?47:kind==='cubes'?55:60);
  this.c=ctx;this.art=artist;this.kind=kind;this.bars=[];
  sim.gravity(0,0);
  this.clock=Object.assign(Object.create(FrameMeter.prototype),{data:[],limit:150,snapshot:true});
  if(kind==='cubes'||kind==='pile'){
   const cols=kind==='pile'?20:15,rows=kind==='pile'?12:8;
   for(let i=0;i<rows*cols;i++){
    sim.add(material,(i%cols+.5)*1280/cols,(Math.floor(i/cols)+.5)*720/rows,0,.1*Math.cos(i),{seed:i})
   }
  }else{
   const A=sim.shapes;
   for(let i=0;i<16;i++){
    const x=160+i%4*320,y=79+Math.floor(i/4)*162;
    const b=A.create(sim,material,'rectangle',{x:x-134,y:y-9,w:268,h:18},{seed:53+i});
    const g=A.bendHandle(sim,b,{x,y});
    if(kind==='broken'){
     for(let j=1;j<=100;j++){
      A.pullHandle(sim,g,{x,y:y+j});
      if(A.stepBeam(sim,b,g.r,g))break
     }
    }else this.bars.push({b,g,x,y})
   }
  }
 }
 sample(t){
  const {clock,sim,c,art}=this,A=sim.shapes;
  for(const {b,g,x,y} of this.bars){
   A.pullHandle(sim,g,{x,y:y+7*Math.sin(t*.15)});A.stepBeam(sim,b,g.r,g)
  }
  clock.start(performance.now(),sim);
  const start=performance.now();
  c.setTransform(1,0,0,1,0,0);art.draw(c,sim);clock.end(sim,start,c,1);
  return clock.pending.draw
 }
 static stats(times){
  times.sort((a,b)=>a-b);
  return {median:times[Math.floor(times.length*.5)],p95:times[Math.ceil(times.length*.95)-1],
   mean:times.reduce((a,b)=>a+b)/times.length}
 }
}
