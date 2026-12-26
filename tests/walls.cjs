'use strict';
// Tag particles by their starting side. A surviving count alone cannot
// distinguish a good seal from two equal streams leaking in opposite ways.
const assert=require('node:assert/strict');
const Sandbox=require('../physics.js'),{Body}=require('../vendor/matter.min.js');
const random=Math.random;
function scene(kind,w=480,h=420){
 let seed=21;
 Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const s=new Sandbox(w,h,60);s.gravity(9.81,0);
 const liquid=kind==='water',q=liquid?s.water:kind==='sand2'?s.pbd:s.grains;
 const particles=liquid?q.drops:q.items;
 const fill=(x0,y0,width,height)=>{
  const d=liquid?8.3:6.5;
  for(let x=x0;x<x0+width;x+=d)for(let y=y0;y<y0+height;y+=d){
   if(liquid)q.pour(x,y,60,1);else q.put(s,kind,x,y);
   Object.assign(particles.at(-1),{x,y,vx:0,vy:0})
  }
 };
 return {s,particles,fill}
}
for(const kind of ['sand2','water','sand']){
 // First press into free space, then try to crush the layer against a
 // pinned plate. A sealed piston must stop before crossing its contents.
 const {s,particles,fill}=scene(kind);
 const plate=y=>s.shapes.create(s,'iron','rectangle',{x:0,y,w:480,h:10});
 const floor=plate(360);Body.setStatic(floor,true);
 const bar=plate(195);
 s.hold(bar,bar.position,[bar],0);
 fill(70,235,345,53);
 const original=particles.slice();
 for(let i=1;i<=75;i++){
  if(i<=2)s.move({x:240,y:i===1?300:355},i*16);
  s.tick();
  assert.ok(bar.position.y>=299.99);
  assert.equal(particles.length,original.length);
  for(const p of original)assert.ok(p.y>=bar.position.y+5&&p.y<=360,kind+' leaked through piston')
 }
}
for(const kind of ['sand2','water','sand']){
 // A rotated hollow drawing. Move it through other particles, then let
 // gravity act on the contents without locking them to the drawing.
 const {s,particles,fill}=scene(kind,680,600);
 const points=[{x:220,y:180},{x:460,y:180},{x:460,y:420},{x:220,y:420},{x:220,y:180}];
 const b=s.shapes.draw(s,'iron',points,8,false);
 Body.setAngle(b,.37);s.hold(b,b.position,[b],0);
 fill(280,235,107,110);
 const count=particles.length,firstY=particles[0].y;
 fill(120,50,440,48);fill(120,480,440,48);
 const original=particles.slice();
 function check(){
  s.tick();
  assert.equal(particles.length,original.length);
  const c=Math.cos(b.angle),a=Math.sin(b.angle);
  for(let i=0;i<original.length;i++){
   const p=original[i],x=p.x-b.position.x,y=p.y-b.position.y;
   const u=x*c+y*a,v=y*c-x*a,d=Math.max(Math.abs(u),Math.abs(v));
   assert.ok(i<count?d<120:d>120,kind+' switched sides');
   assert.ok(!s.shapes.contains(b,u,v),kind+' inside wall')
  }
 }
 for(let i=0;i<100;i++)check();
 assert.ok(particles[0].y>firstY+15,kind+' should settle inside');
 for(const [x,y] of [[340,420],[472,420],[472,192],[212,192],[340,300]]){
  const from={...b.position};
  for(let i=1;i<=4;i++){
   s.move({x:from.x+(x-from.x)*i/4,y:from.y+(y-from.y)*i/4},s.t*1000);check()
  }
  for(let i=0;i<20;i++)check()
 }
}
Math.random=random;
console.log('OK: thin piston, sealed shelf, moving hollow shapes and particle conservation on both sides')
