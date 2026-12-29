'use strict';
// Recreate the v115 study from real fractures, including the opened ring.
// Only scene setup uses copy/paste. Each body has its own physics state.
function contourScenes(S,A,M){
const {Body,Sleeping}=M;
const p=(x,y)=>({x,y});
const templates=new Map();
function cut(kind,w=60,h=60,type='rectangle',stop=200){
 const sim=new S(1120,900,60);sim.gravity(0,0);
 const b=A.create(sim,kind,type,{x:450-w/2,y:300-h/2,w,h},{seed:12,settings:{grain:0}});
 const at=p(450,300-h/2+Math.min(10,h/2)),g=A.bendHandle(sim,b,at);
 let j=0;
 for(;j<stop;j++){
  A.pullHandle(sim,g,p(at.x+(type==='ring'?0:.5)*(j+1),at.y+j+1));
  if(A.stepBeam(sim,b,g.r,g))break
 }
 return {sim,j,b,g}
}
function template(name){
 if(templates.has(name))return templates.get(name);
 let s=new S(1000,800,60),b;s.gravity(0,0);
 if(['wood','iron','stone'].includes(name))b=s.add(name,500,400,0,0,{seed:12});
 else if(name==='ring')b=A.create(s,'iron','ring',{x:450,y:350,w:60,h:60});
 else{
  const args={metal:['iron'],timber:['wood'],rock:['stone'],arc:['iron',90,90,'ring']}[name];
  const r=cut(...args);s=r.sim;b=s.bodies.reduce((a,b)=>a.mass>b.mass?a:b)
 }
 Body.setAngle(b,0);Body.setVelocity(b,p(0,0));Body.setAngularVelocity(b,0);
 Body.setPosition(b,p(500,400));
 const data=s.copySelection([b]);
 const box=data.box;
 const obj={data,w:box.right-box.left,h:box.bottom-box.top};
 templates.set(name,obj);return obj
}
function grid(name,mode='pile',n=96){
 const {w,h,data}=template(name),cols=12,rows=Math.ceil(n/cols),packed=mode==='pile';
 const dx=packed?w+2:w+16,dy=packed?h+.3:h+20;
 const W=Math.ceil(dx*cols)+120,H=Math.ceil(dy*rows)+200;
 const s=new S(W,H,60);s.gravity(packed?9.81:0,0);
 for(let i=0;i<n;i++){
  const row=Math.floor(i/cols),col=i%cols;
  const x=55+dx*col,y=(packed?H-h-.2-row*dy:50+row*dy);
  const b=s.pasteSelection(data,x-data.box.left,y-data.box.top).bodies[0];
  if(mode==='free')Body.setVelocity(b,p(.62,.27));
  if(mode==='sleep')Sleeping.set(b,true);
 }
 return s
}
function mixed(){
 const s=new S(1280,920,60);
 for(let i=0;i<96;i++){
  const type=['timber','wood','metal','arc','rock','metal','ring','iron','timber','rock','wood','ring','iron'][(i*7)%13];
  const {w,h,data}=template(type);
  const x=75+102*(i%12),y=s.h-20-h/2-Math.floor(i/12)*100;
  const b=s.pasteSelection(data,x-data.box.left-w/2,y-data.box.top-h/2).bodies[0];
  Body.setAngle(b,(Math.cos(i*13.9))*.12)
 }
 return s
}
// Factory comparison: build the whole group inside the measured
// interval, but initialise the world before the timer starts.
function empty(){return new S(1340,1040,60)}
function fill(s,label){
 for(let i=0;i<96;i++){
  const x=75+i%12*104,y=72+Math.floor(i/12)*110;
  if(label==='ring')A.create(s,'iron','ring',{x,y,w:60,h:60},{seed:12});
  else s.add(label,x,y,0,0,{seed:12})
 }
 return s
}
return {grid,mixed,cut,template,empty,fill}
}
if(typeof module!=='undefined')module.exports=contourScenes;
