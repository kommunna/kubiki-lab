'use strict';
const assert=require('node:assert/strict');
const S=require('../physics.js'),{Body}=require('../vendor/matter.min.js');
const random=Math.random;
let seed=21;
Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
function run(sim,n){for(let i=0;i<n;i++)sim.tick()}
function valid(sim,n){
 assert.equal(sim.pbd.items.length,n);
 for(const p of sim.pbd.items){
  assert.ok(p.x>=p.r-.01&&p.y>=p.r-.01&&p.x<=sim.w-p.r+.01&&p.y<=sim.h-p.r+.01);
  assert.ok(Number.isFinite(p.vx+p.vy))
 }
}
{
 const sim=new S(900,600,60);
 sim.paused=true;sim.add('sand2',200,70);sim.add('sand',200,70);
 const state=sim.snapshot();run(sim,8);
 assert.deepEqual(sim.pbd.items,state.pbd);assert.equal(sim.grains.items.length,15);
 sim.clear();assert.equal(sim.pbd.items.length,0);
 sim.restore(state);sim.paused=false;
 assert.equal(sim.pbd.items.length,15);sim.shapes.erase(sim,{x:200,y:40},{x:200,y:120},44);
 assert.equal(sim.pbd.items.length,0);assert.equal(sim.grains.items.length,0);
 sim.gravity(0,0);sim.add('sand2',300,260);run(sim,30);
 assert(sim.pbd.items.every(p=>Math.abs(p.y-260)<18));
 sim.gravity(9.81,90);run(sim,140);valid(sim,15);
 assert.ok(sim.pbd.items.every(p=>p.x<60))
}
{
 const sim=new S(900,600,60);
 const wall=sim.shapes.create(sim,'cube','rectangle',{x:0,y:400,w:900,h:10});
 Body.setStatic(wall,true);
 for(let i=0;i<550;i++)sim.pbd.put(sim,'sand2',200+(i%70)*6.7,99+Math.floor(i/70)*7);
 run(sim,180);valid(sim,550);
 assert.ok(sim.pbd.items.every(p=>p.y<400),'thin shelf');
 sim.remove(wall);run(sim,180);
 assert.ok(sim.pbd.items.every(p=>p.y>420),'wake on support removal')
}
{
 const sim=new S(900,600,60);
 for(let i=0;i<60;i++){sim.lab.pour('sand2',450,120,15);run(sim,3)}
 run(sim,450);valid(sim,900);
 assert.ok(sim.pbd.idle,'bed should go to sleep');
 const ps=sim.pbd.items;
 const top=Math.min(...ps.map(p=>p.y));
 assert.ok(top<530&&top>320);
 const before=ps.map(p=>[p.x,p.y]);run(sim,25);
 assert.deepEqual(ps.map(p=>[p.x,p.y]),before);
 const b=sim.add('cube',450,135);
 run(sim,160);assert.ok(b.position.y<545,'body should rest on pile');
 sim.hold(b,b.position,[b],0);
 for(let i=0;i<10;i++){sim.move({x:450+17*i,y:564},16*i);sim.tick()}
 run(sim,20);valid(sim,900);
 assert.ok(ps.filter(p=>p.x>641).length>45,'sweep');
 sim.release();sim.remove(b);run(sim,120);
 sim.blast(620,560,false,false);run(sim,6);
 assert.ok(ps.filter(p=>p.vy< -2).length>10,'blast');
 run(sim,140);valid(sim,900)
}
Math.random=random;
console.log('OK: independent PBD, pause, undo, eraser, gravity, sleep, thin shelf, load, sweep and blast')
