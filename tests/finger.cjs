'use strict';
const assert=require('node:assert/strict');
const S=require('../physics'),{Body}=require('../bodies'),{Sleeping}=require('../contacts');
const start={x:32,y:240},end={x:850,y:240};
function scene(){
 const s=new S(900,510,60);
 s.gravity(0,0);
 return s
}
function sweep(kind,y=240,ms=20){
 const s=scene(),b=s.add(kind,380,y);
 Sleeping.set(b,true);
 assert.equal(s.pushFinger(start,start,18,10),false);
 assert.equal(s.pushFinger(start,end,18,ms),true);
 assert(!b.isSleeping&&!s.grab);
 assert.equal(b.position.x,380);
 const speed=b.velocity.x;
 assert(speed>0&&speed<17);
 s.tick();
 assert(b.position.x>380);
 return {speed,spin:b.angularVelocity}
}
assert(sweep('wood').speed>sweep('iron').speed);
assert(sweep('cube',240,6000).speed<sweep('cube').speed);
assert(sweep('cube',263).spin>0&&sweep('cube',217).spin<0);
{
 const s=scene(),fixed=s.add('wood',450,240),far=s.add('iron',220,395);
 Body.setStatic(fixed,true);Sleeping.set(far,true);
 assert(!s.pushFinger(start,end,18,10));
 assert(far.isSleeping&&far.speed===0&&fixed.speed===0);
 const ring=s.shapes.create(s,'iron','ring',{x:120,y:150,w:180,h:180});
 assert(!s.pushFinger({x:195,y:240},{x:225,y:240},9,10));
 assert.equal(ring.speed,0);
 assert(s.pushFinger(start,end,9,10));
 assert(ring.speed>0);
 const thin=s.shapes.create(s,'iron','rectangle',{x:640,y:200,w:11,h:85});
 s.pushFinger(end,start,8,2);
 assert(thin.velocity.x<0)
}
for(const kind of ['sand','ash','powder','snow','water','acid','honey','ferro','melt']){
 const s=scene(),loose=['sand','ash','powder','snow'].includes(kind);
 const put=(x,y)=>{
  if(loose)return s.pbd.put(s,kind,x,y,0,0,.4);
  if(kind==='melt')s.water.molten(s,{x,y,vx:0,vy:0});
  else s.water.pour(x,y,60,1,kind);
  return Object.assign(s.water.drops.at(-1),{x,y,vx:0,vy:0})
 };
 const p=put(320,240),near=put(490,258),far=put(330,310);
 if(loose)p.rest=s.pbd.idle=true;
 s.paused=true;assert(!s.pushFinger(start,end,18,10));assert.equal(p.vx,0);
 s.paused=false;
 assert(s.pushFinger(start,end,18,10),kind);
 assert(p.vx>near.vx&&near.vx>0&&p.vy===0);
 assert(p.vx<=60*.245&&!far.vx&&!far.vy);
 if(loose)assert(!s.pbd.idle&&!p.rest&&p.fuse===Infinity);
 s.tick();assert(p.x>320,kind);
 assert.equal((loose?s.pbd.items:s.water.drops).length,3)
}
console.log('OK: swept contact, holes, angular response, mass, pause and 9 particle materials');
