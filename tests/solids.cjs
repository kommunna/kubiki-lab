'use strict';
// All drawing materials pass through the game's tools and collision code.
const assert=require('node:assert/strict'),S=require('../physics'),A=require('../shapes');
const {Body}=require('../vendor/matter.min');
const elastic=['cube','rubber','sponge','jelly','slime'];
const brittle=['wood','glass','ice','brick','coal','stone'];
const pt=(x,y)=>({x,y});
function world(){
 const s=new S(900,620,60);s.space=true;s.gravity(0,0);return s
}
function body(s,k,type){
 return A.create(s,k,type==='bar'?'rectangle':type,
  type==='bar'?{x:250,y:300,w:400,h:14}:{x:350,y:220,w:200,h:160})
}
function check(s,mass,count){
 let m=0,cells=0;
 const ids=new Set();
 for(const b of s.bodies){
  assert(Number.isFinite(b.mass+b.angle+b.inertia+b.velocity.x+b.velocity.y));
  if(b.art.skin)assert(['left','top','right','bottom','cx','cy'].every(k=>Number.isFinite(b.art.skin[k])));
  assert(b.art.mesh.cells instanceof Set);
  cells+=b.art.mesh.cells.size;m+=b.mass;
  for(const p of b.parts){
   assert(p.parent===b&&p.label===b.label&&p.vertices.every(v=>Number.isFinite(v.x+v.y)));
   assert(!ids.has(p.id));ids.add(p.id)
  }
 }
 assert.equal(cells,count);
 assert(Math.abs(m-mass)<1e-6)
}
function bend(s,k,type,steps){
 const b=body(s,k,type),origin=pt(450,type==='bar'?307:230);
 // A radial crack opens the ring. Tangential grain can instead split a cap.
 if(k==='wood'&&type==='ring')A.setGrain(b,90);
 const mass=b.mass,mesh=b.art.mesh,count=mesh.cells.size;
 assert(!b.art.flex);
 for(const name of ['stress','fatigue'])assert.equal(A.ironField(b,name,()=>{}),0);
 assert(!b.art.flex);
 const g=A.bendHandle(s,b,origin);assert(g?.r.cloud,k);
 const r=g.r;
 let cut=0,max=0;
 for(let f=1;f<=steps;f++){
  A.pullHandle(s,g,pt(450+(type==='rectangle'?f*.5:0),origin.y+f));
  const split=A.stepBeam(s,b,r,g);
  max=Math.max(max,...r.q.map(v=>Math.abs(v)));
  if(split){cut=f;break}
 }
 check(s,mass,count);
 return {b,r,mass,mesh,count,cut,max:max*60/A.N}
}
assert.deepEqual([...A.pens].sort(),[...elastic,...brittle,'plastic','iron'].sort());
for(const k of A.pens){
 const line=[];
 for(const shape of ['bar','rectangle','ring']){
  const s=world();
  const {b,r,mesh,count,mass,cut,max}=bend(s,k,shape,90);
  assert(max>.3&&Number.isFinite(max));
  if(brittle.includes(k)){
   assert(!r.cloud.permanent);
   assert(cut||k==='stone'&&shape==='bar'&&r.front?.advance>0,k+' '+shape);
   if(cut)assert.equal(s.bodies.length,shape==='ring'?1:2)
  }
  if(elastic.includes(k)||k==='plastic'){
   assert(!cut);assert.equal(s.bodies.length,1);
   const stock=s.snapshot();
   for(let f=0;f<180;f++)s.tick();
   check(s,mass,count);
   if(k==='plastic'){
    assert(r.cloud.permanent);
    assert(Math.max(...r.q.map(Math.abs))>.6)
   }else{
    assert(!b.art.flex);assert.equal(b.art.mesh,mesh);
    if(shape==='ring')assert(!s.pick(b.position));
    assert(!r.cloud.permanent);
    assert(r.cloud.dx.every(v=>v===0)&&r.cloud.dy.every(v=>v===0))
   }
   if(shape==='bar'){
    const left=b.art.flex?Math.max(...r.q.map(Math.abs))*60/A.N:0;
    line.push('release='+left.toFixed(2))
   }
   if(shape==='rectangle'){
    s.restore(stock);assert(s.bodies[0].art.flex.cloud.dx instanceof Float64Array);
    for(let f=0;f<180;f++)s.tick();
    check(s,mass,count);assert.equal(!!s.bodies[0].art.flex,k==='plastic')
   }
  }
  line.push([shape,cut||'-',max.toFixed(2),s.bodies.length].join('/'))
 }
 const s=world(),b=body(s,k,'rectangle'),mass=b.mass,count=b.art.mesh.cells.size;
 const result=A.displace(s,b,pt(450,225),pt(471,254),42);
 assert(['torn','moved'].includes(result),k);
 check(s,mass,count);
 console.log(k,...line,'brush',result)
}
// Two independent loaded regions must stay separate. The tips are supported.
for(const k of ['wood','ice','brick','coal','stone']){
 const s=world(),b=body(s,k,'bar'),mass=b.mass,count=b.art.mesh.cells.size;
 s.nail(b,pt(265,307));s.nail(b,pt(635,307));
 for(const x of [362,538])Body.setVelocity(s.add('iron',x,269),pt(0,17));
 s.tick();
 const pieces=s.bodies.filter(b=>b.label===k);
 assert.equal(pieces.length,3,k);
 check({bodies:pieces},mass,count);
 assert.deepEqual(pieces.map(p=>s.lab.nails(p).length),[1,0,1]);
 assert(pieces.every(b=>b.art.torn))
}
for(const k of ['rubber','sponge','slime','jelly','plastic','cube','wood','brick','ice','stone','coal','glass']){
 const s=world(),b=body(s,k,'rectangle');
 const mass=b.mass,count=b.art.mesh.cells.size;
 A.blastDamage(s,b,pt(450,181),false);
 assert(b.art.flex||b.art.torn,k);
 for(let i=0;i<8;i++)s.tick();
 check(s,mass,count)
}
for(const k of ['mud','soil',...elastic]){
 const s=world(),b=s.add(k,450,300),mass=b.mass;
 Body.setAngle(b,.37);
 const g=A.bendHandle(s,b,pt(450,280));assert(g?.r.cloud);
 A.pullHandle(s,g,pt(450,284));A.stepBeam(s,b,g.r,g);
 for(let i=0;i<185;i++)s.tick();
 assert(Math.abs(b.mass-mass)<1e-6);
 if(elastic.includes(k))assert(!b.art.mesh&&!b.art.flex)
}
{
 const s=world(),b=body(s,'wood','bar');
 const g=A.bendHandle(s,b,pt(450,307));
 for(let f=1;f<=26;f++){
  A.pullHandle(s,g,pt(450,307+f));A.stepBeam(s,b,g.r,g)
 }
 const before=structuredClone(g.r);
 for(const mode of ['stress','fatigue']){
  const v=A.ironField(b,mode,()=>{});assert(v>0&&Number.isFinite(v))
 }
 assert.deepEqual(g.r,before);
 const snap=s.snapshot();s.restore(snap);
 assert(s.bodies[0].art.flex.front.advance>0);
 for(const name of ['bomb','magnet','spring','portal']){
  const item=s.add(name,150,240);
  assert(!A.bendHandle(s,item,item.position));
  assert(!A.displace(s,item,item.position,pt(185,250),40))
 }
}
console.log('OK: volumes, masks, real impact, openings, release, pins, brush, blast, snapshots and maps')
