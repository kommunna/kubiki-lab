'use strict';
// Direct parity with the v119 factory and editor. Test even the tiny
// rounding differences that can select another support in a pile.
const assert=require('node:assert/strict');
const M=require('../tools/reference.cjs')(121).Matter,K=require('../bodies'),G=require('../geometry');
const S=require('../physics'),A=require('../shapes');
const p=(x,y)=>({x,y});
let checked=0;
function state(b){
 return b.parts.map(q=>({
  pos:q.position,prev:q.positionPrev,angle:q.angle,was:q.anglePrev,
  velocity:q.velocity,spin:q.angularVelocity,speed:q.speed,angularSpeed:q.angularSpeed,
  force:q.force,torque:q.torque,
  isStatic:q.isStatic,isSleeping:q.isSleeping,group:q.collisionFilter,
  r:q.circleRadius,d:q.density,m:q.mass,i:q.inertia,a:q.area,im:q.inverseMass,ii:q.inverseInertia,
  box:q.bounds,n:q.axes,v:q.vertices.map(u=>[u.x,u.y,u.index,u.isInternal])
 }))
}
function compare(pair){
 const [a,b]=pair;
 assert.deepEqual(state(b),state(a));
 for(const q of b.parts){
  assert.equal(q.parent,b);
  for(const u of q.vertices)assert.equal(u.body,q)
 }
 checked++
}
function exercise(make){
 const pair=[M,K].map(make);
 compare(pair);
 for(const [op,...args] of [
  ['setVelocity',p(.047,-3.872)],['setSpeed',8.4],['setAngularVelocity',-.27],
  ['setPosition',p(39.2,102.7)],['setAngle',.813],['rotate',-.455,p(345,180)],
  ['translate',p(0,-17.07),true],['scale',.79,1.35],['scale',.8,.8,p(322.4,29.3)],
  ['setDensity',.00071],['setStatic',true],['setPosition',p(-36,158)],['setAngle',-1.6],
  ['setStatic',false],['applyForce',p(4,6),p(.001,.002)],['updateVelocities']
 ]){
  [M,K].forEach(({Body},i)=>Body[op](pair[i],...args));compare(pair)
 }
}
for(const size of [4,13.3,42,51,60,78,101.67]){
 for(const k of [.196,.09,0])exercise(({Bodies})=>Bodies.rectangle(201,-32,size,.79*size,
  {chamfer:{radius:size*k,quality:4},density:.0028,label:'iron'}));
 for(const k of [.445,.11])exercise(({Bodies})=>Bodies.circle(-24,17.1,size*k,{friction:.03}));
 for(const n of [3,4,7,9,40])exercise(({Bodies})=>Bodies.polygon(1,2,n,size));
 exercise(({Body,Bodies})=>Body.create({parts:[
  Bodies.rectangle(-2,18,size,size),Bodies.polygon(5,2,7,size),
  Bodies.rectangle(-25,-4,.64*size,18)
 ]}))
}
// Templates survive eviction without sharing active vertices or normals.
const first=K.Bodies.rectangle(4,3,33,24),copy=structuredClone(state(first));
for(let i=0;i<140;i++){
 const w=K.Bodies.rectangle(4,3,i%2?33:70+i,24);
 K.Body.scale(w,2,3);K.Body.setAngle(w,.1*i);
 assert.notEqual(w.axes[0],first.axes[0]);
 assert.notEqual(w.vertices[0],first.vertices[0])
}
assert.deepEqual(state(first),copy);
// No factory, integration, or vertex utilities from the vendor should
// be reachable, even via water, balloon, pin and fracture callbacks.
const saved=[];
try{
 for(const name of ['Body','Bodies','Vertices','Axes','Bounds','Sleeping']){
  const api=M[name];
  for(const [key,f] of Object.entries(api))if(typeof f==='function'){
   saved.push([api,key,f]);
   api[key]=()=>{throw Error('Unexpected vendor call '+name+'.'+key)}
  }
 }
 const sim=new S(1120,900,60);sim.gravity(0,0);
 const b=A.create(sim,'iron','ring',{x:380,y:230,w:140,h:140});
 const g=G.read(b);assert(g.used>1);
 const bend=(y,dy)=>{
  const grip=A.bendHandle(sim,b,p(450,y));
  for(let f=1;f<=300;f+=3){
   A.pullHandle(sim,grip,p(450,y+dy*f));
   if(A.stepBeam(sim,b,grip.r,grip,true))return
  }
  assert.fail('Failed to tear ring')
 };
 bend(236,1);bend(360,-1);
 assert.equal(sim.bodies.length,2);
 const wood=sim.add('wood',675,450);
 sim.nail(wood,p(675,450));
 sim.balloon(wood);assert.equal(sim.balloons.length,1);sim.add('water',670,440);
 const ball=sim.add('bomb',670,300);
 sim.scaleSolid(ball,.75);
 K.Body.setVelocity(ball,p(0,6));
 sim.pbd.pour(sim,675,385,20);
 const snap=sim.snapshot();
 for(let i=0;i<38;i++)sim.tick();
 sim.restore(snap);
 for(let i=0;i<12;i++)sim.tick();
 assert(sim.bodies.every(q=>Number.isFinite(q.position.x+q.position.y+q.angle)))
}finally{
 for(const [api,key,f] of saved)api[key]=f
}
console.log('OK:',checked,'exact factory and edit states, independent vertices, fracture, pin, balloon, water, sand, restore without vendor body APIs')
