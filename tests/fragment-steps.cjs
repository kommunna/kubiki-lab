'use strict';
// An actual chip hitting a *connected* pile. The old isolated-island
// test uses the same pile, but its projectile never reaches it.
const assert=require('node:assert/strict');
const previous=require('../tools/reference.cjs')(129);
const current={Sandbox:require('../physics'),Shapes:require('../shapes'),
 RigidBodies:require('../bodies'),Contacts:require('../contacts'),KubikiWorld:require('../world')};
const make=require('./contour-scene');
const scene=api=>make(api.Sandbox,api.Shapes,{...api.RigidBodies,Sleeping:api.Contacts.Sleeping});
const dt=1000/60;
function valid(s){
 const e=s.engine;
 assert(!e.local);
 assert(Math.abs(e.timing.timestamp-s.t*1000)<1e-6);
 assert.equal(e.pairs.size,e.pairs.list.length);
 for(const p of e.pairs.list)assert.equal(e.pairs.find(p.left,p.right),p);
 for(const b of s.bodies)assert(Number.isFinite(b.position.x+b.position.y+b.angle+b.speed+b.angularVelocity))
}
function impact(api,tip=34,redirect=false){
 const {Shapes:A,RigidBodies:{Body},KubikiWorld:{Events}}=api;
 const s=scene(api).grid('metal');
 for(let i=0;i<40;i++)s.tick();
 const target=s.bodies[0],far=s.bodies.at(-1),x=target.bounds.min.x;
 const chip=A.create(s,'wood','rectangle',{x:x-16,y:target.position.y-12,w:6,h:24},{seed:11});
 Body.setVelocity(chip,{x:tip,y:0});
 const handle=s.add('cube',120,85);
 s.hold(handle,handle.position,[handle],0);
 s.move({x:135,y:85},dt);
 let steps=0,hits=0,all=0,contacts=0,removed=0;
 let smallest=Infinity,largest=0;
 Events.on(s.engine,'afterUpdate',()=>{
  const {local:z,detector:d}=s.engine;
  steps++;
  if(z&&!z.join){
   assert(z.coarse.has(far));
   for(const b of [chip,target,handle])assert(!z.coarse.has(b));
   smallest=Math.min(smallest,z.slow.length);largest=Math.max(largest,z.slow.length)
  }else all++;
  const rows=d.contours.solver.rows;
  assert(rows<=d.collisions.length);
  for(const c of d.collisions){
   if(c.parentA===chip||c.parentB===chip)hits++;else contacts++;
   if(!c.interior)continue;
   assert(z?.buffered&&!z.join);
   assert(c.parentA!==handle&&c.parentB!==handle);
   const group=d.collisions.filter(p=>p.face===c.face);
   assert(group.length>=3);
   assert(group.some(p=>!p.interior&&p.depth>=c.depth));
   const projection=(p,i)=>c.normal.x*p.supports[i].y-c.normal.y*p.supports[i].x;
   const points=g=>g.flatMap(p=>Array.from({length:p.supportCount},(_,i)=>projection(p,i)));
   const raw=points(group),kept=points(group.filter(p=>!p.interior));
   assert.equal(Math.min(...raw),Math.min(...kept));
   assert.equal(Math.max(...raw),Math.max(...kept));
   removed++
  }
  // Sudden change of direction just after the prediction. The second
  // piece must bring its new neighbours onto the finer clock.
  if(redirect&&steps===1)Body.setVelocity(s.bodies[1],{x:60,y:0})
 });
 s.tick();valid(s);
 assert(chip.position.x<target.position.x&&hits);
 assert(Math.abs(handle.position.x-135)<1e-6);
 if(redirect){
  assert(largest>smallest);
  assert(removed>0)
 }
 return {steps,hits,all,contacts,removed}
}
const old=impact(previous),now=impact(current);
assert.equal(now.steps,old.steps);
assert.equal(now.hits,old.hits);
assert.equal(now.all,1);assert.equal(old.all,old.steps);
assert(now.contacts<old.contacts*.5);
console.log({old,now,redirect:impact(current,34,true)});
for(const speed of [24,28,49,60])assert(impact(current,speed).steps>=5);
// A fast chip alone should get short steps. A second falling body need
// not itself generate a CCD pair to make this a settling pile.
{
 const s=scene(current).grid('metal');
 for(let i=0;i<40;i++)s.tick();
 const snapshot=s.snapshot();
 for(const falling of [false,true]){
  const sim=new current.Sandbox(snapshot.w,snapshot.h,60);
  sim.restore(structuredClone(snapshot));
  const target=sim.bodies[0];
  const chip=current.Shapes.create(sim,'wood','rectangle',
   {x:target.bounds.min.x-16,y:target.position.y-12,w:6,h:24},{seed:11});
  const {Body}=current.RigidBodies;
  Body.setVelocity(chip,{x:34,y:0});
  if(falling)Body.setVelocity(sim.add('cube',120,85),{x:0,y:14});
  let local=0,steps=0,hits=0;
  current.KubikiWorld.Events.on(sim.engine,'afterUpdate',()=>{
   steps++;
   if(sim.engine.local?.buffered&&!sim.engine.local.join)local++;
   for(const c of sim.engine.detector.collisions)if(c.parentA===chip||c.parentB===chip)hits++
  });
  sim.tick();valid(sim);
  assert.equal(steps,7);assert.equal(local,falling?0:6);
  assert(hits&&chip.position.x<target.position.x)
 }
}
console.log('OK: dense pile, chip impact, changed trajectory, support extremities and active handle');
