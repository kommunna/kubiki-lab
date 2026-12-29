'use strict';
// Retain the v134 beam and editor regressions at several degrees of burn.
const assert=require('node:assert/strict');
const S=require('../physics'),A=require('../shapes'),old=require('../tools/reference.cjs')(133).Sandbox;
const initialRandom=Math.random;
function reset(){
 let seed=175;
 Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
}
function tick(s,n=1){while(n-->0)s.tick()}
function plank(Engine,burnTicks,loose=false,heavy=false){
 reset();
 const s=new Engine(540,282,60),a=s.shapes,b=a.create(s,'wood','rectangle',{x:70,y:175,w:400,h:14},{seed:349});
 if(loose){
  for(const x of [100,440])require('../bodies').Body.setStatic(s.add('cube',x,b.bounds.max.y+30),true)
 }else for(const x of [85,455])s.nail(b,{x,y:182});
 if(burnTicks){
  s.ignite(b);tick(s,burnTicks);
  for(let x=75;x<472;x+=12)a.wetFuel(s,b,{x,y:182});
  assert(!b.art.fire)
 }
 tick(s,60);
 const mass=b.mass;
 s.add('iron',270,144);
 if(loose||heavy)s.add('iron',270,84);
 if(heavy)s.add('iron',270,24);
 let sag=0;
 for(let t=1;t<=105;t++){
  s.tick();
  if(b.art.flex)sag=Math.max(sag,...b.art.flex.q.map(q=>Math.abs(q)*60/a.N));
  const parts=s.bodies.filter(b=>b.label==='wood');
  if(parts.length>1){
   assert(Math.abs(parts[0].bounds.max.x-270)<45);
   assert(parts.some(part=>part.art.quenched?.size));
   assert(Math.abs(parts.reduce((v,p)=>v+p.mass,0)/mass-1)<.01);
   return {sag,split:t}
  }
 }
 return {sag,split:0}
}
try{
 const before=plank(old,95),sound=plank(S,0),warm=plank(S,200),mid=plank(S,420);
 // With earlier thermal cracks we have less time to load an intact
 // span. Apply the same three-block load to dry and quenched controls.
 const dryHeavy=plank(S,0,false,true),after=plank(S,590,false,true);
 assert.equal(dryHeavy.split,0);
 assert.equal(before.split+sound.split+warm.split,0);
 assert(warm.sag>sound.sag&&mid.sag>warm.sag&&after.split>0);
 console.log('beam', {before,sound,warm,mid,dryHeavy,after});
 const piers=plank(S,670,true);
 assert(piers.split>0);
 console.log('two supports',piers)
 {
  reset();
  const s=new S(900,600,60);
  const b=A.create(s,'wood','rectangle',{x:250,y:300,w:400,h:24});
  s.ignite(b);
  // Manipulate a live flame on a bent board, cool while it is bent, then
  // check every stationary coordinate again after elastic recovery.
  const g=A.bendHandle(s,b,{x:450,y:312});
  for(let i=1;i<=38;i++){
   A.pullHandle(s,g,{x:450,y:312+Math.min(i,14)});
   assert(!A.stepBeam(s,b,g.r,g));
   s.t+=1/60;A.burn(s,b);
   for(const id of b.art.embers.keys())assert(b.art.mesh.cells.has(id))
  }
  assert(b.art.fire&&b.art.embers.size>4);
  for(let x=250;x<655;x+=14)for(let y=285;y<350;y+=12)A.wetFuel(s,b,{x,y});
  assert(!b.art.fire&&b.art.quenched.size>3);
  const burned=b.art.quenched.size;
  s.gravity(0,0);
  tick(s,120);
  assert.equal(b.art.quenched.size,burned);
  for(const id of b.art.quenched.keys())assert(b.art.mesh.cells.has(id));
  console.log('deformation during combustion, cooling and elastic recovery',burned)
 }
 {
  reset();
  const s=new S(900,600,60),a=s.add('wood',300,570),b=s.add('wood',345,570);
  b.art.focus={x:4,y:0};s.ignite(b);tick(s,22);
  for(let x=307;x<432;x+=11)for(let y=541;y<602;y+=11)A.wetFuel(s,b,{x,y});
  assert(b.art.quenched?.size&&!b.art.fire);
  const count=b.art.quenched.size;
  // Bring the cooled drawing back across the seam for the editor union.
  require('../bodies').Body.setPosition(b,{x:a.position.x+46.66,y:a.position.y});
  assert(A.join(s,a,b));
  assert(a.art.quenched.size>=count-1&&a.art.strength<1);
  const middle=a.position.x+2;
  A.erase(s,{x:middle,y:516},{x:middle,y:617},5);
  assert.equal(s.bodies.length,2);
  const [fresh,used]=s.bodies.sort((a,b)=>a.position.x-b.position.x);
  assert(!fresh.art.quenched?.size&&used.art.quenched?.size);
  assert.equal(fresh.art.strength,1);
  assert(used.density<fresh.density);
  console.log('cold seam, cut, local strength and density OK')
 }
 }finally{Math.random=initialRandom}
