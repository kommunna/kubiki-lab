'use strict';
// Observe physical part identities at the last refit before impact splits a strip.
// Optionally pass a v98 checkout to verify the control case as well.
const assert=require('node:assert/strict'),path=require('node:path');
function verify(base,control,n){
 const S=require(base+'/physics');
 const {Body}=require(base+(control?'/vendor/matter.min':'/bodies'));
 const sim=new S(900,620*n,60);sim.gravity(0,0);
 const roots=new Set(),before=new Map(),held=new Set();
 for(let i=0;i<n;i++){
  const y=300+i*620,b=sim.shapes.create(sim,'iron','rectangle',{x:250,y,w:400,h:14});
  roots.add(b);b.art.source=i;
  sim.nail(b,{x:265,y:y+7});sim.nail(b,{x:635,y:y+7});
  for(const x of [362,538])Body.setVelocity(sim.add('iron',x,y-31),{x:0,y:26})
 }
 const setParts=Body.setParts;
 Body.setParts=function(b,...args){
  setParts(b,...args);
  if(!roots.has(b)||!b.art.flex)return;
  for(const pair of sim.engine.pairs.list)for(const p of [pair.bodyA,pair.bodyB]){
   if(p.parent===b)held.add(p)
  }
  for(const p of b.parts.slice(1)){
   before.set(p,{id:p.id,owner:b,vertices:p.vertices,axes:p.axes});
   if(!control&&!held.has(p)){
    // Passive parts should never leak state even if a stale impulse is present.
    p.positionImpulse.x=7;p.constraintImpulse.angle=4;p.force.y=100;
    p.collisionFilter.group=9
   }
  }
 };
 try{sim.tick()}finally{Body.setParts=setParts}
 assert.equal(before.size,n*21);
 assert(held.size>=n);
 const live=new Set(),ids=new Set();
 let bodies=0,spans=0;
 for(const b of sim.bodies){
  if(!b.art.torn)continue;
  assert(b.art.mesh.cells instanceof Set);
  for(const p of b.parts){
   assert(!live.has(p)&&!ids.has(p.id));ids.add(p.id);live.add(p);
   const from=before.get(p);
   if(!from)continue;
   assert(!held.has(p));assert.notEqual(p.id,from.id);
   assert.equal(from.owner.art.source,b.art.source);
   assert.equal(p.positionImpulse.x,0);assert.equal(p.constraintImpulse.angle,0);
   assert.equal(p.force.y,0);assert.equal(p.collisionFilter.group,0);
   if(p===b)bodies++;
   else{
    assert.equal(p.vertices,from.vertices);assert.equal(p.axes,from.axes);
    spans++
   }
  }
 }
 for(const p of held){
  const from=before.get(p);
  assert(!live.has(p));assert.equal(p.parent,from.owner);
  assert.equal(p.id,from.id);assert.equal(p.vertices,from.vertices)
 }
 assert.equal(sim.lab.joints.length,n*2);
 assert.equal(sim.bodies.filter(b=>b.art.torn).length,n*3);
 if(control)assert.equal(bodies+spans,0);
 else{
  assert(bodies>=2*n-1);
  assert.equal(bodies+spans,before.size-held.size)
 }
 console.log(control?'v98':'current',{strips:n,previous:before.size,held:held.size,bodies,spans});
 sim.tick();assert(sim.bodies.every(b=>Number.isFinite(b.position.x+b.position.y+b.angle)))
}
if(process.argv[2])verify(path.resolve(process.argv[2]),true,30);
verify(path.resolve(__dirname,'..'),false,30);
verify(path.resolve(__dirname,'..'),false,1);
