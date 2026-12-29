'use strict';
// Regression cases from manual dragging on the comparison page. Check
// progress at every tick: a good median can hide both a jam and a snap.
const assert=require('node:assert/strict'),scene=require('./grip-scene');
const current={Sandbox:require('../physics'),RigidBodies:require('../bodies'),
 Contours:require('../contours'),Rigid:require('../rigid'),Shapes:require('../shapes'),
 Contacts:require('../contacts')};
const {Sandbox,Shapes}=current;
function stroke(api,name){
 const t=scene(api,name),b=t.block;
 let x=b.position.x,y=b.position.y,peak=0,jump=0,stuck=0,stall=0,lag;
 for(let i=1;i<=t.end;i++){
  const r=t.run(i),d=Math.hypot(r.x-x,r.y-y);
  lag=r.lag;
  peak=Math.max(peak,lag);
  jump=Math.max(jump,d);
  stall=lag>14&&d<1?stall+1:0;
  stuck=Math.max(stuck,stall);x=r.x;y=r.y
 }
 t.run(t.end+1);t.dispose();
 return {peak,jump,stuck,lag}
}
for(const name of ['push','wood','228']){
 const result=stroke(current,name);
 console.log(name,result);
 assert.equal(result.stuck,0);
 assert(result.peak<(name==='228'?36:14));
 assert(result.jump<(name==='228'?68:38));
 assert(result.lag<6)
}
// A gap opening after pressure must not consume the entire outstanding
// distance at once. A reversal towards the handle cancels the old goal.
{
 const s=new Sandbox(2000,800,60);s.gravity(0,0);
 const b=s.add('cube',300,400),other=s.add('cube',380,400);
 s.hold(b,b.position,[b],0);s.move({x:1200,y:400},16);s.tick();
 const at=b.position.x;assert(at>310&&at<other.position.x);
 s.remove(other);s.tick();
 assert(b.position.x>at&&b.position.x-at<80);
 const back=b.position.x-45;
 s.move({x:back,y:400},48);s.tick();
 assert(Math.abs(b.position.x-back)<.01)
}
// Use an actual fractured plank, narrow solids and a chip. A moving
// contact must transfer pressure. A trace of a collision on the wrong side
// is not sufficient. In this head-on setup there is no intervening pile.
const {template}=require('./contour-scene')(Sandbox,Shapes,{
 Body:current.RigidBodies.Body,Sleeping:current.Contacts.Sleeping
});
const timber=template('timber').data;
let trials=0;
for(const kind of ['cube','wood','timber','blade','sliver','chip']){
 for(const speed of [10,20,30,40,50,60,80,100,150,300,600]){
  for(const gap of [0,7,17,31,45,65,123]){
   const s=new Sandbox(2700,800,60);s.gravity(0,0);
   const b=s.add('cube',300,400),x=360+gap;
   let other;
   if(kind==='timber')other=s.pasteSelection(timber,x-500,0).bodies[0];
   else if(kind==='cube'||kind==='wood')other=s.add(kind,x,400,0,0,{seed:12});
   else{
    const [w,h]=kind==='blade'?[6,180]:kind==='sliver'?[8,45]:[11,10];
    other=Shapes.create(s,kind==='blade'?'iron':'wood','rectangle',
     {x:x-w*.5,y:400-h*.5,w,h},{seed:12})
   }
   const key=[kind,speed,gap].join('/');
   let contact=false,pushed=false;
   s.hold(b,b.position,[b],0);
   for(let f=1;f<=Math.ceil(600/speed)+12;f++){
    s.move({x:300+Math.min(600,speed*f),y:400},f*16);s.tick();
    for(const pair of s.engine.pairs.list){
     const {parentA:a,parentB:c}=pair.collision;
     if(pair.isActive&&(a===b&&c===other||a===other&&c===b))contact=true
    }
    if(!s.bodies.includes(other))break;
    pushed||=other.position.x>x+3;
    const dy=Math.abs(other.position.y-b.position.y);
    // A long bar may bend around the cube. Test its actual far edge.
    if(dy<27)assert(other.vertices.some(v=>v.x>=b.position.x-29),key+' crossed');
    assert(Number.isFinite(other.position.x+other.angle+b.position.x),key)
   }
   assert(contact&&(pushed||!s.bodies.includes(other)),key+' missed');
   s.release();trials++
  }
 }
}
console.log('OK: recovery, reversal and',trials,'head-on strokes');
