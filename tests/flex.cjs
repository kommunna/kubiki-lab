'use strict';
const assert=require('node:assert/strict');
const S=require('../physics'),M=require('../vendor/matter.min'),Flex=require('../flex');
const near=(a,b)=>assert(Math.abs(a-b)<1e-6,`${a} vs ${b}`);
const advance=(sim,n)=>{for(let i=0;i<n;i++)sim.tick()};
const pieces=sim=>sim.bodies.filter(b=>b.art.specimen);
function fixture(kind,speed,count=2,h=14){
 const sim=new S(900,620,60);sim.gravity(0,0);
 const b=sim.shapes.create(sim,kind,'rectangle',{x:250,y:300,w:400,h});
 b.art.specimen=true;
 sim.nail(b,{x:265,y:300+h/2});sim.nail(b,{x:635,y:300+h/2});
 for(const x of count===2?[362,538]:[450])M.Body.setVelocity(sim.add('iron',x,269),{x:0,y:speed});
 return {sim,b,mass:b.mass,area:b.area}
}
{
 const {sim,b,mass,area}=fixture('iron',17);
 advance(sim,3);
 assert(b.art.flex.peak<1&&Math.max(...b.art.flex.q)>7);
 assert(b.art.mesh.rim.length>4);
 near(b.mass,mass);near(b.area,area);
 assert.equal(pieces(sim).length,1);
 const state=sim.snapshot();
 advance(sim,157);
 assert(b.art.flex.cloud.py.some(x=>Math.abs(x)>.01));
 assert(Math.max(...b.art.flex.q)>1);
 sim.restore(state);assert(pieces(sim)[0].art.flex.q instanceof Float64Array);
 advance(sim,12);assert.equal(pieces(sim).length,1);
 const wood=fixture('wood',11);
 wood.sim.tick();
 assert(wood.b.art.flex.front.advance>0&&wood.b.art.flex.front.advance<1);
 assert(wood.b.art.flex.lines[0].length>1);
 assert(Math.max(...wood.b.art.flex.q)<1.5);
 assert(!wood.b.art.flex.cloud.permanent);
 assert(wood.b.art.flex.cloud.py.every(v=>v===0));
 console.log('OK: permanent bend, continuous hull, snapshot and brittle fissure')
}
for(const [kind,v,count,expected] of [
 ['iron',26,1,[244,236]],['iron',26,2,[132,212,136]],['wood',17,2,[132,212,136]]
]){
 const {sim,b,area,mass}=fixture(kind,v,count);
 if(kind==='iron')b.art.temper=new Map([...b.art.mesh.cells].map(i=>[i,.022]));
 sim.tick();
 const parts=pieces(sim);
 assert.deepEqual(parts.map(p=>p.art.mesh.cells.size),expected);
 assert(parts.every(p=>p.art.torn&&p.art.mesh.rim?.length>=4));
 near(parts.reduce((v,p)=>v+p.mass,0),mass);
 near(parts.reduce((v,p)=>v+p.area,0),area);
 assert.equal(new Set(parts.flatMap(p=>[...p.art.mesh.cells])).size,480);
 if(kind==='iron')assert(parts.every(p=>p.art.temper.size===p.art.mesh.cells.size));
 assert.equal(sim.lab.joints.length,2);
 assert.equal(sim.lab.nails(parts[0]).length,1);
 assert.equal(sim.lab.nails(parts.at(-1)).length,1);
 advance(sim,10);
 for(const p of parts)assert(Number.isFinite(p.position.x+p.position.y+p.angle));
 if(count===2)assert(parts[1].position.y>parts[0].position.y+25);
 console.log('OK:',kind,count,'strikers',expected,'cells, mass, area, independent motion, anchors')
}
{
 const r=Flex.create('iron',120,4);
 let t=0;
 for(;t<150;t++){
  const fail=Flex.solve(r,[0,120],{x:60,target:Math.sin(t*.18)*3});
  assert.equal(fail.length,0);assert(r.peak<1);
 }
 assert(!('wear' in r));
 assert(Flex.solve(r,[0,120],{x:60,target:40}).length>0);
 console.log('OK: repeated light bending stays below rupture, large bend still breaks')
}
for(const vertical of [false,true]){
 const sim=new S(900,620,60);
 const b=sim.shapes.create(sim,'iron','rectangle',vertical?{x:443,y:110,w:14,h:400}:{x:250,y:303,w:400,h:14});
 const start={x:450,y:310},a=.43;
 M.Body.setAngle(b,a);
 const grip=sim.shapes.bendHandle(sim,b,start);
 const step=vertical?[Math.cos(a),Math.sin(a)]:[-Math.sin(a),Math.cos(a)];
 for(let i=1;i<=35;i++){
  assert(sim.shapes.pullHandle(sim,grip,{x:start.x+step[0]*i*3,y:start.y+step[1]*i*3}));
  if(sim.shapes.stepBeam(sim,b,grip.r,grip))break
 }
 assert(b.art.torn);
 assert(sim.bodies.length>1);
 assert.equal(sim.bodies.reduce((n,p)=>n+p.art.mesh.cells.size,0),480)
}
{
 const sim=new S(900,620,60);
 for(const [kind,type] of [['wood','ring'],['wood','ellipse'],['glass','rectangle']]){
  const b=sim.shapes.create(sim,kind,type,{x:250,y:280,w:400,h:60});
  assert(sim.shapes.bendHandle(sim,b,{x:450,y:282})?.r.cloud);sim.clear()
 }
 const device=sim.add('magnet',420,310);
 assert.equal(sim.shapes.bendHandle(sim,device,device.position),undefined);sim.clear();
 const b=sim.shapes.create(sim,'iron','rectangle',{x:250,y:300,w:400,h:14});
 const grip=sim.shapes.bendHandle(sim,b,b.position);
 while(sim.bodies.length<300)assert(sim.add('cube',51,51));
 for(let i=1;i<30&&!grip.r.blocked;i++){
  grip.target=i;sim.shapes.stepBeam(sim,b,grip.r,grip)
 }
 assert(grip.r.blocked&&!b.art.torn);assert.equal(b.art.mesh.cells.size,480);
 console.log('OK: rotated and vertical grips, exclusions and safe object cap')
}
for(const velocity of [0,22]){
 let seed=21;const random=Math.random;
 Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const sim=new S(2000,620,60),heap=[];
 const b=sim.shapes.create(sim,'iron','rectangle',{x:220,y:300,w:400,h:14});
 sim.nail(b,{x:235,y:307});sim.nail(b,{x:605,y:307});
 for(let j=0;j<14;j++)for(let k=0;k<4;k++)heap.push(sim.add('cube',800+78*j,590-60*k));
 advance(sim,250);
 assert(heap.every(h=>h.isSleeping));
 const initial=heap.map(h=>({...h.position}));
 M.Body.setVelocity(sim.add('iron',410,268),{x:0,y:velocity});
 if(!velocity){sim.add('iron',410,208);sim.add('iron',410,148)}
 for(let i=1;i<=360;i++){
  sim.tick();assert(heap.every(h=>h.isSleeping));
  if(i===60)assert(Math.max(...b.art.flex.q)>2);
  assert(heap.every((h,j)=>h.position.x===initial[j].x&&h.position.y===initial[j].y))
 }
 Math.random=random;
 console.log('OK:',velocity?'impact':'resting load','56 distant blocks stayed asleep over 360 ticks')
}
