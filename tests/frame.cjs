'use strict';
const assert=require('node:assert/strict');
const S=require('../physics.js'),Trial=require('./avalanche.js'),Scene=require('./frame-scene.js');
const {Body}=require('../bodies'),{Events}=require('../world'),Budget=require('../meter.js');
const state=b=>[b.position.x,b.position.y,b.velocity.x,b.velocity.y,b.angle,b.angularVelocity,b.isSleeping];
function lane(){
 const t=new Scene(S,Trial,'lane');
 while(t.warm()){}
 t.mount();return t
}
const control=lane(),moving=lane(),group=lane();
const sim=group.sim;
sim.release();
const bar=sim.shapes.create(sim,'iron','rectangle',{x:115,y:163,w:170,h:10});
const handle=sim.bodies[56];
sim.hold(handle,handle.position,[handle,bar],0);
let ticks=0;
Events.on(moving.sim.engine,'beforeUpdate',()=>ticks++);
for(let f=0;f<90;f++){
 moving.move(f);
 sim.move({x:f%2?175:1100,y:110+Math.sin(f)*64},16*(f+1));
 if(f===89)sim.release(16*(f+1)+1);
 for(const t of [control,moving,group]){
  t.sim.tick();t.measure();
  for(let i=0;i<56;i++)assert.deepEqual(state(t.sim.bodies[i]),state(control.sim.bodies[i]))
 }
}
assert.equal(ticks,90);
assert.equal(control.maxTravel,moving.maxTravel);
assert.ok(control.maxTravel<10);
console.log('OK: 56 distant blocks exactly match stationary control, including a thin group and final flick');
{
 const s=new S(1100,600,60);
 const bottom=s.add('cube',200,570),top=s.add('cube',200,510),remote=s.add('cube',950,570);
 for(let i=0;i<300;i++)s.tick();
 assert.ok(remote.isSleeping);
 s.hold(bottom,bottom.position,[bottom],0);
 assert.ok(remote.isSleeping);
 s.move({x:470,y:570},10);
 for(let i=0;i<60;i++)s.tick();
 assert.ok(top.position.y>550,'unsupported block did not fall');
 assert.ok(remote.isSleeping)
}
{
 const t=new Trial(S,7,3200),{sim:s,q}=t;
 for(let f=0;!q.idle&&f<500;f++)s.tick();
 assert.ok(q.idle);
 const b=s.add('cube',100,55);
 s.hold(b,b.position,[b],0);
 const bed=q.items.map(p=>[p.x,p.y]);
 for(let f=0;f<20;f++){
  s.move({x:f%2?100:1100,y:55},16*(f+1));s.tick();
  assert.ok(q.idle);assert.equal(q.workCount,0);
  assert.notEqual(q.flow?.time,s.t)
 }
 assert.deepEqual(q.items.map(p=>[p.x,p.y]),bed)
}
console.log('OK: nearby support wakes, remote cube and sand stay at rest');
{
 const b=new Budget(),q={items:{length:10000},workCount:9000},sim={pbd:q};
 let total=0;
 for(let i=0;i<240;i++)total+=b.begin(1000/120,true);
 assert.equal(total,120);
 assert.equal(b.begin(1000/30,true),2);assert.ok(b.fits(1,4));
 let count=0;
 for(let i=0;i<60;i++){
  const due=b.begin(1000/30,true);
  b.apply(sim);
  // The v147.2 clock never trades material quality for elapsed time.
  assert.equal(q.coarse,false);assert.equal(q.relaxed,false);
  assert.equal(sim.visualLevel,0);
  for(let j=0;j<due;j++){
   if(j&&!b.fits(j,j*21))break;
   count++
  }
  b.sample(sim,1,21,6)
 }
 assert.equal(count,120);
 assert.equal(b.begin(5000,true),6);
 assert.equal(b.begin(0,true),6);b.reset();
 assert.equal(b.begin(1000/60,true),1);
 for(let i=0;i<90;i++)b.sample(sim,1,2,1);
 b.apply(sim);assert.ok(!q.coarse&&!q.relaxed);
 for(const bodies of [2,50,63,64,228]){
  b.reset();assert(b.begin(300,false,bodies)>1);
  assert(b.fits(1,21));
  assert.equal(b.begin(0,false,bodies),6);assert.equal(b.begin(0,false,bodies),6);
  assert.equal(b.begin(1000/60,false,bodies),1);
  assert.equal(b.begin(1000/30,false,bodies),2);assert(b.fits(1,3))
 }
 b.reset();
 assert.equal(b.begin(250,false),6);assert.equal(b.begin(0,false),6);assert.equal(b.begin(0,false),3)
}
console.log('OK: 120/30 Hz clocks, bounded overload, recovery, original liquid clock');
{
 const a=new Trial(S,7,3200),b=new Trial(S,7,3200);
 b.q.useKernel=false;
 for(const t of [a,b]){
  const {q,sim}=t;
  sim.tick();q.relaxed=true;q.burst=true;
  const tool=sim.add('cube',240,110);
  sim.hold(tool,tool.position,[tool],0)
 }
 let short=0;
 const project=a.q.project;
 a.q.project=function(...args){if(args[4]===2)short++;return project.apply(this,args)};
 for(let f=0;f<24;f++){
  for(const t of [a,b]){
   const {q,sim}=t;
   sim.move({x:300+f*10,y:145},16*(f+1));
   if(!f)q.blast(sim,330,125,124);
   sim.tick()
  }
  for(let i=0;i<3200;i++){
   const p=a.q.items[i],r=b.q.items[i];
   assert.ok(p.x===r.x&&p.y===r.y&&p.vx===r.vx&&p.vy===r.vy)
  }
 }
 assert.ok(short>0);
 const q=a.q,n=q.items.length;
 q.queueing=true;q.cacheSupports=false;q.burst=true;
 q.flow.backlog=32;q.flow.moved.fill(0);
 for(let i=0;i<32;i++){q.flow.moved[i*3]=2;q.flow.extra[i]=i*3}
 const scan=()=>{
  const length=q.neighbours(n,q.pitch,0,1);
  return [q.pairs.slice(0,length),q.first.slice(),q.next.slice(0,n),q.degree.slice(0,n),q.seat.slice(0,n)]
 };
 const fast=scan();q.kernel=null;
 assert.deepEqual(scan(),fast)
}
console.log('OK: reduced iterations and pressure backlog, WASM and scalar paths agree');

{
 // Service the outstanding steps without dropping the remaining time.
 const b=new Budget();
 assert.equal(b.begin(5000,false,120),6);
 assert(b.fits(1,21));
 for(let i=1;i<50;i++)assert.equal(b.begin(0,false,120),6);
 assert.equal(b.begin(0,false,120),0);
 assert.equal(b.begin(1000/60,false,120),1);
 assert.equal(b.begin(1000/30,false,120),2);
 assert(b.fits(1,6));
}
{
 // Replay a fixed synthetic CPU cost, feeding the time spent on one
 // frame into the next. No dependence on host scheduling or actual FPS.
 const page=require('node:fs').readFileSync(__dirname+'/../versions/v112/test.html','utf8');
 const src=[...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('class FrameBudget'));
 const Prior=new Function('module',src+';return FrameBudget;')(undefined);
 function overrun(Type,cost){
  const b=new Type(),sim={paused:false,pbd:{items:[],idle:true,workCount:0}};
  let elapsed=1000/30,work=[];
  for(let i=0;i<60;i++){
   const due=b.begin(elapsed,false,120);
   let n=0;
   for(;n<due;n++)if(n&&!b.fits(n,n*cost))break;
   work.push(n);
   elapsed=Math.max(1000/60,n*cost+6);
   b.sample(sim,n,n*cost,6)
  }
  return work
 }
 assert.deepEqual(overrun(Budget,3),overrun(Prior,3));
 assert.deepEqual(overrun(Prior,21).slice(-10),Array(10).fill(6));
 assert.deepEqual(overrun(Budget,21).slice(-10),Array(10).fill(6))
}
