'use strict';
const S=require('../physics'),A=require('../shapes'),assert=require('node:assert/strict');
const {Body}=require('../bodies');
function reset(){let seed=175;Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)}
function tick(s,n=1){while(n--)s.tick()}
function cloud(angle,g=9.81){
 reset();
 const s=new S(1100,700,60);
 s.gravity(g,angle);s.flame(550,340,150,.05);return s
}
function mean(s,k){
 return s.particles.reduce((n,p)=>n+p[k],0)/s.particles.length
}
for(const angle of [0,90,180]){
 const s=cloud(angle);tick(s,15);
 const x=mean(s,'x')-550,y=mean(s,'y')-340;
 assert(angle===0?y<-10:angle===90?x>10:y>10);
 console.log('plume',angle,x.toFixed(2),y.toFixed(2))
}
{
 const s=cloud(0);tick(s,4);s.gravity(9.81,180);s.tick();
 assert(mean(s,'vy')<0);tick(s,15);assert(mean(s,'vy')>0);
 const zero=cloud(0,0);tick(zero,15);
 assert(Math.abs(mean(zero,'y')-340)<2);
 const wind=cloud(0);wind.wind(510,340,1,0,3);tick(wind,8);assert(mean(wind,'x')>553)
}
{
 const s=new S(1100,700,60);s.gravity(0,0);
 const b=s.add('wood',450,300);
 Body.setVelocity(b,{x:10,y:6});Body.setAngularVelocity(b,.18);
 for(const offset of [-28,28]){
  s.flame(450+offset,300,75,.05,true,b);
  assert.equal(s.particles[0].sx,600);
  assert(Math.abs(s.particles[0].sy-60*(6+.18*offset))<.0001);
  assert(mean(s,'dx')<-300);
  if(offset>0)assert(mean(s,'dy')<-350);
  s.particles.length=0
 }
 s.ignite(b);tick(s,110);assert(b.label==='coal'&&s.space);
 console.log('angular point velocity, advection, wind, zero gravity and coal OK')
}
{
 const cover=[];
 for(const side of [60,120,240]){
  reset();
  const s=new S(1000,600,60);
  const b=A.create(s,'wood','rectangle',{x:450,y:600-side,w:side,h:side},{seed:349});
  s.ignite(b);let t=0;
  while(t<120&&b.art.embers.size<b.art.mesh.cells.size*.75){s.tick();t++}
  cover.push(t)
 }
 assert(Math.max(...cover)<Math.min(...cover)*1.6);
 console.log('75% from central ignition, side 60/120/240',cover)
}
{
 reset();
 const s=new S(840,600,60),b=s.add('wood',450,570);
 s.ignite(b);tick(s,78);
 const source=new Map(b.art.embers);
 const duplicate=s.pasteSelection(s.copySelection([b]),140,0).bodies[0];
 assert.deepEqual(duplicate.art.embers,source);
 assert.notEqual(duplicate.art.embers,b.art.embers);
 const shot=s.snapshot();tick(s,140);assert(s.bodies.length>2);
 s.restore(shot);assert.deepEqual(s.bodies[0].art.embers,source);
 const id=source.keys().next().value;
 const hot=A.Ash.state(s.bodies[0],id,s.t);assert(hot.ignition&&hot.temperature===1);
 for(let x=420;x<487;x+=10)for(let y=540;y<=600;y+=10)A.wetFuel(s,s.bodies[0],{x,y});
 const cold=A.Ash.state(s.bodies[0],id,s.t);
 assert(!cold.ignition&&cold.moisture>0&&cold.temperature===0&&cold.integrity===hot.integrity&&cold.burnProgress===hot.burnProgress)
}
