'use strict';
// Optional first argument is the baseline checkout.
const assert=require('node:assert/strict'),path=require('node:path');
const S=require('../physics'),M=require('../bodies');
function flick(Engine,d,ms=16,hold=1,frames=1,defer=false){
 const s=new Engine(5400,800,60);s.gravity(0,0);
 const b=s.add('cube',300,450);s.hold(b,{...b.position},[b],0);
 for(let i=1;i<=frames;i++){
  s.move({x:300+d*i/frames,y:450},ms*i/frames);
  if(!defer)s.tick()
 }
 s.release(ms+hold);
 if(defer)s.tick();
 const start=b.speed;s.tick();
 const next=b.speed;for(let i=0;i<5;i++)s.tick();
 return [start,next,b.position.x-300-d]
}
function measure(Engine,check){
 console.log('16 ms flick: distance, launch speed, speed after one step, travel in six steps');
 let prev=0;
 for(const d of [8,16,32,64,96,128,192,256,512,1024]){
  const values=flick(Engine,d);
  console.log(d,values.map(x=>x.toFixed(2)).join(' '));
  if(check){
   assert(values[0]>prev&&values[0]<60*3.25);
   assert(Math.abs(values[1]/values[0]-.988)<.001)
  }
  prev=values[0]
 }
}
if(process.argv[2])measure(require(path.resolve(process.argv[2],'physics.js')),false);
measure(S,true);
const reference=flick(S,200,40)[0];
for(const samples of [1,2,4,8,16,40,80,160,320])assert(Math.abs(flick(S,200,40,1,samples,true)[0]-reference)<1);
assert.equal(flick(S,200,40,90)[0],0);
assert(flick(S,200,40,55)[0]<reference);
{
 const s=new S(1800,800,60);s.gravity(0,0);
 const b=s.add('cube',300,300),c=s.add('wood',300,400);
 s.hold(b,{...b.position},[b,c],0);
 s.move({x:740,y:300},16);s.tick();
 s.move({x:694,y:300},24);s.release(25);s.tick();
 assert(b.velocity.x<-75&&b.velocity.x===c.velocity.x);
 assert.equal(b.velocity.y,0);
 s.hold(b,{...b.position},[b],32);
 s.paused=true;s.move({x:1000,y:300},38);s.release(39);
 assert.equal(b.speed,0)
}
let count=0;
for(const width of [60,40,30,80/3,70/3,20,50/3,40/3,10]){
 for(let gap=1;gap<=185;gap+=2){
  const s=new S(2000,800,60);s.gravity(0,0);
  const b=width===60?s.add('cube',250,400):
   s.shapes.create(s,'cube','rectangle',{x:250-width/2,y:330,w:width,h:140});
  const end=s.shapes.create(s,'iron','rectangle',{x:1000+width/2+gap,y:300,w:10,h:200});
  M.Body.setStatic(end,true);
  s.hold(b,{...b.position},[b],0);s.move({x:1000,y:400},12);s.release(13);s.tick();
  for(let i=0;i<7;i++){
   s.tick();
   assert(b.position.x<end.position.x,'crossed wall: '+width+' gap '+gap)
  }
  count++
 }
}
console.log('OK: sampling, pause, reversal, group and',count,'thin-wall throws');
