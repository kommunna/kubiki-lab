'use strict';
// Run with an optional trusted v98 checkout for exact post-cut comparison.
const assert=require('node:assert/strict'),path=require('node:path');
const sources=[path.resolve(__dirname,'..')];
if(process.argv[2])sources.unshift(path.resolve(process.argv[2]));
const versions=sources.map(p=>[require(p+'/physics'),require(p+'/vendor/matter.min')]);
const point=(x,y)=>({x,y});
function state(sim){
 return sim.bodies.map(b=>({
  pos:b.position,ang:b.angle,vel:b.velocity,spin:b.angularVelocity,mass:b.mass,I:b.inertia,
  cells:Array.from(b.art.mesh?.cells||[]),loops:b.art.mesh?.loops,scars:b.art.mesh?.scars,
  fatigue:b.art.mesh?.fatigue,heat:b.art.temper,nails:sim.lab.nails(b).map(j=>j.pointA),
  parts:b.parts.map(p=>({p:p.position,area:p.area,m:p.mass,I:p.inertia,density:p.density,
   force:p.force,filter:p.collisionFilter,sleep:p.sleepCounter,dt:p.deltaTime,contacts:p.totalContacts,
   positionImpulse:p.positionImpulse,constraintImpulse:p.constraintImpulse,
   vertices:p.vertices.map(v=>[v.x,v.y]),axes:p.axes}))
 }))
}
function compare(sims){
 if(sims.length===2)assert.deepEqual(state(sims[1]),state(sims[0]))
}
function check(sim,n,cells,mass){
 const pieces=sim.bodies.filter(b=>b.art.torn);
 assert.equal(pieces.length,n);
 assert.equal(pieces.reduce((a,b)=>a+b.art.mesh.cells.size,0),cells);
 assert(Math.abs(pieces.reduce((a,b)=>a+b.mass,0)-mass)<1e-6);
 const ids=new Set(),masks=new Set();
 for(const b of pieces){
  const m=b.art.mesh;
  assert(m.cells instanceof Set&&!masks.has(m.cells));masks.add(m.cells);
  for(const p of b.parts){
   assert(!ids.has(p.id));ids.add(p.id);
   assert.equal(p.parent,b);
   assert(p.area>0&&Number.isFinite(p.inertia+p.position.x+p.position.y));
   assert(p.vertices.every(v=>v.body===p))
  }
 }
}
function hit([S,M],n,v,size=60){
 const sim=new S(900,620*n,size);sim.gravity(0,0);
 let mass=0;
 for(let i=0;i<n;i++){
  const y=300+i*620,b=sim.shapes.create(sim,'iron','rectangle',{x:250,y,w:400,h:14});
  mass+=b.mass;
  sim.nail(b,point(265,y+7));sim.nail(b,point(635,y+7));
  for(const x of [362,538])M.Body.setVelocity(sim.add('iron',x,y-size/2-1),point(0,v))
 }
 sim.tick();
 if(v===26&&size===60){
  check(sim,3*n,480*n,mass);
  assert.equal(sim.lab.joints.length,n*2)
 }
 return sim
}
{
 const sims=versions.map(v=>hit(v,30,26));compare(sims);
 for(const sim of sims){
  const snapshot=sim.snapshot();
  sim.restore(snapshot);sim.tick();
  assert.equal(sim.bodies.filter(b=>b.art.torn).length,90)
 }
 compare(sims);
 console.log('OK: 90 independent pieces, 60 pins, snapshot, next world step')
}
// Switch between box sizes and return to 60 to exercise density rounding.
// The same input can produce different fragment counts at different sizes.
for(const size of versions.length>1?[60,42,78,51,60]:[60])for(const v of [26,35,41]){
 const sims=versions.map(source=>hit(source,2,v,size));
 compare(sims);
 for(let f=0;f<20;f++){for(const s of sims)s.tick();compare(sims)}
 console.log('OK: impact and 20 following steps at',v,'size',size)
}
function plate([S],count){
 const sim=new S(900,620*count,60),A=sim.shapes;sim.gravity(0,0);
 let mass=0;
 const grips=Array.from({length:count},(_,i)=>{
  const y=220+620*i,b=A.create(sim,'iron','rectangle',{x:350,y,w:200,h:160});
  mass+=b.mass;
  return A.bendHandle(sim,b,point(450,y+10))
 });
 for(let f=1;f<=31;f++)for(const g of grips){
  A.pullHandle(sim,g,point(450+f*.5,g.start.y+f));
  assert.equal(!!A.stepBeam(sim,g.b,g.r,g),f===31)
 }
 check(sim,2*count,count*2880,mass);
 for(let i=0;i<count;i++){
  const m=sim.bodies[i].art.mesh,z=sim.bodies[i+count].art.mesh;
  assert.equal(new Set([...m.cells,...z.cells]).size,2880);
  assert.equal(m.cells.size,1304);assert.equal(z.cells.size,1576);
  assert.equal(Number(!!m.scars)+Number(!!z.scars),1)
 }
 return sim
}
{
 const sims=versions.map(v=>plate(v,30));
 compare(sims);
 for(const s of sims)s.tick();
 compare(sims);
 console.log('OK: 60 plate fragments, 86,400 cells, inherited branches, subsequent motion')
}
