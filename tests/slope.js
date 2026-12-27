'use strict';
// The same geometry is used in the browser replay and in the headless test.
// For the bank, the angle describes the initial fill, before it settles.
class SlopeScene{
 constructor(sim,angle){
  this.sim=sim;
  this.mound=angle==null;
  const sand=sim.pbd;
  if(this.mound){
   // Pour a tall column and let the solver form its own slopes.
   for(let i=0;i<4200;i++)sand.put(sim,'sand2',560+(i%55-27)*6.72,12+Math.floor(i/55)*6.78)
  }else{
   const grade=Math.tan(angle*Math.PI/180);
   for(let j=0;j<82;j++)for(let i=0;i<160;i++){
    const u=27+i*6.7+(j%2)*3.35;
    if(6.7*j<(angle?12:98)+(530-Math.abs(u-560))*grade)sand.put(sim,'sand2',u,630-j*6.7)
   }
  }
 }
 drop(){
  const {sim,mound}=this,ps=sim.pbd.items;
  this.start=ps.map(p=>[p.x,p.y]);
  const circles=mound?[[358,72,'iron'],[526,32],[637,32],[791,78]]:[[353,65,'iron'],[458,29],[657,29],[782,69]];
  this.balls=circles.map(([x,r,kind])=>{
   const top=Math.min(...ps.filter(p=>Math.abs(p.x-x)<16).map(p=>p.y-p.r));
   const b=sim.shapes.create(sim,kind||'wood','ellipse',{x:x-r,y:Math.max(3,top-r*2-21),w:r*2,h:r*2});
   return {b,x,r,dir:Math.sign(x-560)}
  })
 }
 travel(){
  return this.balls.map(({b,x,dir})=>(b.position.x-x)*dir)
 }
 downhill(){
  let count=0;
  const ps=this.sim.pbd.items;
  for(let i=0;i<ps.length;i++){
   const [x,y]=this.start[i];
   if((ps[i].x-x)*Math.sign(x-560)>6&&ps[i].y>y+2)count++
  }
  return count
 }
}
if(typeof module!=='undefined')module.exports=SlopeScene;
