'use strict';
// Exercise the dense-pile branch (the two-body CCD sweep alone cannot).
const assert=require('node:assert/strict');
const reference=require('../tools/reference.cjs'),contours=require('./contour-scene'),make=require('./push-scene');
const current={Sandbox:require('../physics'),Shapes:require('../shapes'),
 RigidBodies:require('../bodies'),Contacts:require('../contacts'),KubikiWorld:require('../world')};
const dt=1000/60;
let local=0,pressure=0,parked=0,resumed=0,crossed=0;
function audit(s){
 const e=s.engine;
 assert(!e.local);
 assert(Math.abs(e.timing.timestamp-s.t*1000)<1e-5);
 assert.equal(e.pairs.size,e.pairs.list.length);
 assert.equal(e.pairs.list.filter(p=>p.isActive).length,e.detector.collisions.length);
 for(const p of e.pairs.list)assert.equal(e.pairs.find(p.left,p.right),p);
 assert(s.bodies.every(b=>Number.isFinite(b.position.x+b.position.y+b.angle+b.angularVelocity+b.speed)))
}
function replay(api,kind,v,mode,watch){
 let seed=100;
 Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const a=make(api,contours,kind,v,mode),s=a.s,e=s.engine;
 for(let i=0;i<130;i++)s.tick();
 a.hold();
 const b=a.driver;
 const prior=new Map(),sleep=new Map();
 let peak=0,jam=0,stored=0;
 const trace=[];
 let seen=false;
 if(watch)api.KubikiWorld.Events.on(e,'afterUpdate',()=>{
  const z=e.local;
  if(!z?.push||z.join)return;
  assert.equal(mode,'push');assert(s.grab);
  assert(!z.coarse.has(b));
  assert.equal(z.slow.length,z.coarse.size);
  assert.equal(z.fast.length+z.slow.length,e.world.bodies.length);
  seen=true;local++;pressure+=z.chain;
  for(const p of z.deferred){
   const c=p.collision;
   assert(z.coarse.has(c.parentA)||z.coarse.has(c.parentB));
   assert.equal(e.pairs.find(p.left,p.right),p);
   assert(!e.pairs.collisionEnd.includes(p));
   if(!sleep.has(p))sleep.set(p,[p.left,p.right,p.timeUpdated,p.contacts[0].normalImpulse]);
   else{
    const stamp=sleep.get(p);
    assert.deepEqual([p.left,p.right,p.timeUpdated,p.contacts[0].normalImpulse],stamp)
   }
   parked++
  }
 });
 for(let i=1;i<=a.stop+18;i++){
  const prev=b.position.x;
  a.advance(i);audit(s);
  for(const [p,[l,r]] of sleep)if(e.pairs.find(l,r)===p&&p.isActive)resumed++;
  sleep.clear();
  if(i<=a.stop&&mode==='push'){
   peak=Math.max(peak,a.lag);
   if(a.lag>15&&Math.abs(b.position.x-prev)<1)jam++;
   for(const z of s.bodies){
    if(z===b)continue;
    const x=z.position.x-b.position.x,y=z.position.y-b.position.y,p=prior.get(z);
    if(p&&x<=0&&p.x>0&&Math.abs(p.y+(y-p.y)*p.x/(p.x-x))<30)crossed++;
    prior.set(z,{x,y})
   }
  }
  if(mode!=='push'||kind==='wood'||kind==='timber')trace.push(s.bodies.map(z=>[z.position.x,z.position.y,z.angle,z.velocity.x,z.velocity.y,z.angularVelocity]))
 }
 if(mode==='push'&&watch){
  assert.equal(seen,kind!=='wood'&&kind!=='timber',kind+'/'+v);assert.equal(jam,0,kind+'/'+v);
  assert(peak<Math.max(14,.5*v),kind+'/'+v+' lag '+peak);
  assert(b.position.x>530,kind+'/'+v+' failed to push')
 }
 return trace
}
const original=Math.random;
try{
 for(const kind of ['cube','wood','iron','stone','metal','timber','rock']){
  for(const v of process.argv.includes('--all')?[24,42,72]:[42]){
   const trace=replay(current,kind,v,'push',true);
   if(trace.length)assert.deepEqual(trace,replay(reference(131),kind,v,'push',false))
  }
 }
 for(const mode of ['air','throw'])assert.deepEqual(replay(current,'wood',24,mode,true),replay(reference(131),'wood',24,mode,false));
 assert(pressure&&parked&&resumed&&local);
 assert.equal(crossed,0);
 console.log({local,pressure,parked,resumed,crossed})
}finally{Math.random=original}
