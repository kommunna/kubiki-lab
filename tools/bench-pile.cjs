'use strict';
// Common deterministic layout for both timing harnesses. The caller
// selects the archived game and resets its random sequence before use.
const assert=require('node:assert/strict');
module.exports=function specimens(S,A,Body,kind,raw){
 const s=new S(1280,920,60);
 s.gravity(0,0);
 if(raw){
  for(let i=0;i<96;i++)s.add(kind,90+(i%12)*100,100+(i/12|0)*100,0,0,{seed:i})
 }else for(let i=0;i<48;i++){
  const x=100+130*(i%9),y=100+130*(i/9|0);
  const b=A.create(s,kind,'rectangle',{x:x-40,y:y-40,w:80,h:80},{seed:i,settings:{grain:0}});
  const at={x:x+(i%7-3)*2,y:y-30},g=A.bendHandle(s,b,at);
  for(let j=1;j<=75;j++){
   A.pullHandle(s,g,{x:at.x+(.45+i%5*.03)*j,y:at.y+j});
   if(A.stepBeam(s,b,g.r,g))break
  }
 }
 assert.equal(s.bodies.length,96);
 let j=0;
 for(const b of s.bodies){
  const i=(j++*37)%96;
  Body.setAngle(b,.11*Math.cos(i*13.9));
  Body.setPosition(b,{x:83+(i%12)*100,y:s.h-68-(i/12|0)*100});
  Body.setVelocity(b,{x:0,y:0});Body.setAngularVelocity(b,0)
 }
 s.gravity(9.81,0);return s
};
