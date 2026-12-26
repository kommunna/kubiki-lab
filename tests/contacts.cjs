'use strict';
const assert=require('node:assert/strict');
const Sandbox=require('../physics.js');
const {Body}=require('../vendor/matter.min.js');
function run(sim,n){for(let i=0;i<n;i++)sim.tick()}
function wall(sim){
 const w=sim.shapes.create(sim,'iron','rectangle',{x:395,y:0,w:10,h:600});
 Body.setStatic(w,true);return w
}
for(const frames of [1,40]){
 const sim=new Sandbox(900,600,60);sim.gravity(0,0);
 const a=sim.add('cube',120,300),b=sim.add('cube',200,300),plate=wall(sim);
 sim.hold(a,a.position,[a,b],0);
 for(let i=1;i<=frames;i++){
  sim.move({x:120+540*i/frames,y:300+80*i/frames},16*i);
  if(i===frames)sim.release(16*i+1);
  sim.tick();
  assert.ok(b.position.x<=plate.bounds.min.x-29,'selected group crossed the plate');
  assert.ok(Math.abs((b.position.x-a.position.x)-80)<.1)
 }
 assert.ok(b.position.y>375,'the group must still slide along the plate')
}
{
 const sim=new Sandbox(900,600,60);sim.gravity(0,0);
 const b=sim.add('cube',110,300),plate=sim.add('iron',410,300);
 sim.nail(plate,{x:410,y:280});sim.nail(plate,{x:410,y:320});
 sim.hold(b,b.position,[b],0);
 sim.move({x:810,y:300},16);run(sim,5);
 assert.ok(b.position.x>345&&b.position.x<354,'pinned cube must stop the grab');
 sim.move({x:190,y:300},112);sim.tick();
 assert.ok(Math.abs(b.position.x-190)<.001,'movement away from contact must be free')
}
{
 const sim=new Sandbox(900,600,60);sim.gravity(0,0);
 const plate=wall(sim),b=sim.shapes.create(sim,'cube','rectangle',{x:95,y:270,w:10,h:60});
 sim.hold(b,b.position,[b],0);sim.move({x:382,y:300},16);sim.release(17);
 run(sim,10);
 assert.ok(b.position.x<plate.bounds.min.x,'thin body tunneled on release')
}
{
 const sim=new Sandbox(900,600,60);sim.gravity(0,0);
 const b=sim.add('cube',90,300),c=sim.add('iron',770,300);
 sim.hold(b,b.position,[b],0);
 sim.move({x:880,y:300},16);run(sim,3);
 assert.ok(c.position.x>855&&c.position.x-b.position.x>56,'grab squeezed through a trapped solid')
}
console.log('OK: group slide, nails, constrained push and thin release');

let seed=78;
const original=Math.random;
Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
for(const side of [false,true])for(const frames of [1,60]){
 const sim=new Sandbox(600,400,60);
 const plate=sim.shapes.create(sim,'iron','rectangle',side?{x:300,y:0,w:10,h:400}:{x:0,y:300,w:600,h:10});
 Body.setStatic(plate,true);
 for(let i=0;i<200;i++)sim.grains.put(sim,'sand',180+i%12*6,(side?240:140)+Math.floor(i/12)*7);
 run(sim,140);
 const b=sim.add('cube',side?90:210,side?370:60);
 sim.hold(b,b.position,[b],0);
 for(let j=1;j<=frames;j++){
  sim.move({x:side?90+360*j/frames:210,y:side?370:60+360*j/frames},j*16);
  sim.tick()
 }
 run(sim,40);
 assert.equal(sim.grains.items.length,200);
 assert.ok(sim.grains.items.every(p=>(side?p.x:p.y)<305),'plow pushed sand through a wall')
}
for(const kind of ['sand','ash','powder']){
 const sim=new Sandbox(800,520,60);
 for(let i=0;i<60;i++){sim.grains.pour(sim,400,120,15,kind);run(sim,3)}
 run(sim,500);
 assert.ok(sim.grains.idle,kind+' pile never settled');
 const ps=sim.grains.items;
 let overlap=0;
 for(let i=0;i<ps.length;i++)for(let j=0;j<i;j++){
  const p=ps[i],q=ps[j];
  if((p.x-q.x)**2+(p.y-q.y)**2<(.7*(q.r+p.r))**2)overlap++
 }
 assert.ok(overlap<ps.length*.03,kind+' grains deeply overlapped');
}
Math.random=original;
console.log('OK: compact dry beds, fast and gradual plowing against thin barriers');
{
 const sim=new Sandbox(900,600,60);
 const bar=sim.shapes.create(sim,'wood','rectangle',{x:290,y:290,w:240,h:20});
 const peg=sim.add('iron',300,450);
 Body.setStatic(peg,true);sim.nail(bar,{x:300,y:300});
 const pin=sim.lab.nails(bar)[0];
 assert.equal(sim.swing(pin,Math.PI),0);
 assert.ok(bar.angle>1&&bar.angle<Math.PI/2,'hinge skipped a barrier');
 const angle=bar.angle;
 sim.swing(pin,-.5);
 assert.ok(bar.angle<angle-.49)
}
console.log('OK: hinge sweeps the arc and can move away from contact');
