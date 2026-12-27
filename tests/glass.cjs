'use strict';
const assert=require('node:assert/strict');
const S=require('../physics'),{Body}=require('../vendor/matter.min');
function impact(size,vy,vx=0,Engine=S,body=Body){
 const s=new Engine(960,620,60);s.gravity(0,0);
 const b=size===60?s.add('glass',480,620-size/2-2):
  s.shapes.create(s,'glass','rectangle',{x:480-size/2,y:620-size-2,w:size,h:size});
 body.setVelocity(b,{x:vx,y:vy});
 for(let i=0;i<5;i++)s.tick();
 return !s.bodies.includes(b)
}
assert.ok(!impact(60,8)&&impact(60,10));
assert.ok(impact(30,8.5)&&!impact(120,10)&&impact(120,12));
assert.ok(!impact(60,3,18),'tangential speed should not break a pane');
function hit(width){
 const s=new S(960,620,60);s.gravity(0,0);
 const b=s.add('glass',480,300);
 const tool=s.shapes.create(s,'iron','rectangle',{x:450-width-2,y:300-width/2,w:width,h:width});
 Body.setVelocity(tool,{x:11,y:0});
 for(let i=0;i<5;i++)s.tick();
 return !s.bodies.includes(b)
}
assert.ok(!hit(12)&&hit(60),'impact transfer must depend on mass');
console.log('OK: glass size, glancing contacts, low and high normal impact, light and heavy loads');
if(process.argv[2]){
 const dir=require('node:path').resolve(process.argv[2]);
 const base=require(dir+'/physics'),prevBody=require(dir+'/vendor/matter.min').Body;
 function threshold(size,Engine,body){
  for(let i=60;i<180;i++)if(impact(size,i/10,0,Engine,body))return i/10;
  throw Error('threshold exceeds scan range')
 }
 console.log('side (px), previous, current (px/step)');
 for(const side of [30,60,90,120,180])console.log(side,threshold(side,base,prevBody),threshold(side,S,Body))
}
