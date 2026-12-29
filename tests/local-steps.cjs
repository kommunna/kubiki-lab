'use strict';
// Run with node tests/local-steps.cjs. Compare both islands to isolated
// controls. Include warm contacts and check the whole public event stream.
const assert=require('node:assert/strict');
const S=require('../physics'),A=require('../shapes'),C=require('../contours');
const {Body}=require('../bodies'),{Sleeping}=require('../contacts'),{Events}=require('../world');
const scenes=require('./contour-scene')(S,A,{Body,Sleeping});
const dt=1000/60;
function target(s,mode){
 const chip=A.create(s,'wood','rectangle',{x:200,y:40,w:10,h:38},{seed:11});
 const disk=A.create(s,'iron','ellipse',{x:mode===0?305:224,y:mode===2?30:74,w:60,h:60},{seed:11});
 Body.setVelocity(chip,{x:20,y:0});
 return [chip,disk]
}
const pose=b=>[b.position.x,b.position.y,b.angle,b.velocity.x,b.velocity.y,b.angularVelocity,b.motion,b.sleepCounter,b.isSleeping];
function valid(s){
 const e=s.engine;
 assert(!e.local);
 assert.equal(e.pairs.size,e.pairs.list.length);
 for(const p of e.pairs.list)assert.equal(e.pairs.find(p.left,p.right),p);
 assert.equal(e.detector.collisions.length,e.pairs.list.filter(p=>p.isActive).length);
 assert(Math.abs(e.timing.timestamp-s.t*1000)<1e-6);
 for(const b of s.bodies)assert(Number.isFinite(b.position.x+b.position.y+b.angle+b.velocity.x+b.velocity.y))
}
function run(mode){
 const pile=()=>scenes.grid('metal','pile',96),s=pile(),ref=pile();
 const solo=new S(s.w,s.h,60);solo.gravity(9.81,0);
 for(let i=0;i<40;i++){s.tick();ref.tick();solo.tick()}
 const pair=target(s,mode),only=target(solo,mode);
 const cold=new Set(s.bodies.slice(0,96)),effects=[],normal=[];
 for(const [world,log] of [[s,effects],[ref,normal]])Events.on(world.engine,'collisionStart collisionEnd collisionActive',e=>{
  for(const p of e.pairs){
   const c=p.collision;
   if(world===s&&!cold.has(c.parentA)&&!cold.has(c.parentB))continue;
   log.push(e.name)
  }
 });
 let steps=0,local=0,impact=0;
 Events.on(s.engine,'afterUpdate',()=>{
  steps++;
  if(s.engine.local&&!s.engine.local.join){
   local++;
   assert.equal(s.engine.local.slow.length,96)
  }
  for(const c of s.engine.detector.collisions)if(c.parentA===pair[0]||c.parentB===pair[0])impact++
 });
 assert.equal(s.flightSteps(),mode===2?4:1);
 for(let i=0;i<3;i++){
  s.tick();solo.tick();ref.tick();valid(s);
  if(!i){
   assert.equal(steps,mode===2?4:1);
   assert.equal(local,steps-1);
   assert.equal(impact>0,mode===2)
  }
  assert.deepEqual(pair.map(pose),only.map(pose));
  assert.deepEqual(s.bodies.slice(0,96).map(pose),ref.bodies.map(pose));
  assert.deepEqual(effects,normal)
 }
}
for(let i=0;i<3;i++)run(i);
console.log('OK: empty lane, near miss and head-on. Remote warm pile matches independent control');
{
 const s=new S(1300,700,60);s.gravity(0,0);
 const b=s.add('cube',120,450);
 const row=[b];for(let i=1;i<7;i++)row.push(s.add('cube',120+i*60,450));
 const far=s.add('cube',1050,120),other=s.add('cube',1110,120);
 s.lab.fibre(far,other,{x:1080,y:120},1);
 const loose=s.add('cube',1100,600);Body.setVelocity(loose,{x:-2,y:0});
 s.hold(b,b.position,[b],0);s.move({x:192,y:450},dt);
 let parts=0;
 Events.on(s.engine,'afterUpdate',()=>{
  const z=s.engine.local;
  if(!z||z.join)return;
  assert(z.coarse.has(loose));
  for(const item of [...row,far,other])assert(!z.coarse.has(item));
  parts++
 });
 s.tick();valid(s);assert(parts>0);
 assert(Math.abs(loose.velocity.x+1.976)<1e-9);
 assert(row[1].position.x>180);
 s.release(100);s.restore(s.snapshot());s.tick();valid(s)
}
console.log('OK: whole pressure chain, fibre endpoints, unrelated motion and restore');
{
 // A rotating tip can enter the obstacle even when the centre moves away.
 const s=new S(800,600,60);s.gravity(0,0);
 const a=A.create(s,'iron','rectangle',{x:150,y:270,w:10,h:100});
 const b=s.add('cube',220,320);
 Body.setAngularVelocity(a,Math.PI/2);
 assert(!C.missesFlight(a,b,0,0,s.engine.gravity));
 Body.setAngularVelocity(a,0);
 assert(C.missesFlight(a,b,0,0,s.engine.gravity))
}
// Compare the conservative rejection with sampled actual polygons including
// two rotating silhouettes. A gap at current orientation alone is insufficient.
{
 const s=new S(1300,850,60);s.gravity(0,0);
 const a=A.create(s,'wood','rectangle',{x:300,y:300,w:10,h:74});
 const b=A.create(s,'iron','ellipse',{x:430,y:300,w:68,h:42});
 let clear=0;
 for(let i=0;i<240;i++){
  const x=374+42*Math.cos(i*.9),y=330+55*Math.sin(i*.47);
  const ax=.7*Math.sin(i),bx=.5*Math.cos(i);
  const dx=16+37*Math.sin(i*.17),dy=30*Math.cos(i*.81);
  Body.setAngle(a,i*.35);Body.setAngle(b,i*.22);
  Body.setPosition(a,{x:305,y:337});Body.setPosition(b,{x,y});
  Body.setAngularVelocity(a,ax);Body.setAngularVelocity(b,bx);
  if(!C.missesFlight(a,b,dx,dy,s.engine.gravity))continue;
  clear++;
  for(let k=0;k<=24;k++){
   const t=k/24;
   Body.setAngle(a,i*.35+ax*t);Body.setAngle(b,i*.22+bx*t);
   Body.setPosition(a,{x:305+t*dx,y:337+t*dy});
   assert.equal(C.firstDepth(a,b),0,'discarded a rotating hit '+i+'/'+k)
  }
 }
 assert(clear>50);console.log('OK: 240 rotating sweeps, checked',clear,'rejections at 25 poses each')
}
