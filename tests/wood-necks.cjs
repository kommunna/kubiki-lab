'use strict';
const assert=require('node:assert/strict');
const S=require('../physics'),{Body}=require('../vendor/matter.min');
const {control,stroke,archiveEngine}=require('./wood-tools.cjs'),makeNotch=require('./notches.js');
const joint=s=>s.lab.joints.find(j=>j.fibre);
const full=process.argv.includes('--all');
function world(E=S){
 const s=new E(900,760,60);s.gravity(0,0);return s
}
// Compare the contact geometry and the cut in material space, not just
// the number of cases that ended in two bodies.
function trace(E,tool,w,h,shape,grain){
 const data=[];
 const result=stroke(E,grain,tool,w,h,shape,12,false,(s,r,frame)=>{
  const parts=s.bodies.map(b=>[b.mass,b.position.x,b.position.y,b.inertia,
   b.art.mesh.cells.size,b.art.torn?b.art.sheet.xy:null,b.parts.length,...b.parts.flatMap(p=>p.vertices.flatMap(v=>[v.x,v.y]))]);
  data.push([frame,r?.front?.advance,...parts])
 });
 return {cut:result.cut,first:result.first,data}
}
// Preserve the v111 to v112 bit-exact optimization check. The current
// material law has no cyclic history, so compare onset and separation
// timings, geometry and the full tool trace for deterministic replay.
const prior=archiveEngine(112);
let steps=0;
for(const tool of ['G','D'])for(const [w,h,type] of [[200,160,'rectangle'],[400,14,'rectangle'],[200,160,'ring'],[200,160,'ellipse']]){
 for(const angle of [0,45,90,135]){
  const args=[tool,w,h,type,angle],before=trace(prior,...args),after=trace(S,...args);
  assert.deepEqual(before,trace(control,...args),args.join(' '));
  assert.equal(after.first,before.first);
  assert.equal(after.cut,before.cut);
  assert.deepEqual(after,trace(S,...args),args.join(' '));
  steps+=after.data.length
 }
}
console.log('matching tool steps',steps);
for(const Engine of [control,S]){
 for(const profile of [0,1,2])for(const w of [8,14]){
  let count=0,found=0;
  for(let deg=0;deg<180;deg+=full?1:15){
   const s=world(Engine),b=makeNotch(s,deg,w,profile);
   assert.equal(s.bodies.length,1);
   const mass=b.mass,cells=b.art.mesh.cells.size,source=b.art.sheet.source;
   s.tick();count++;
   const j=joint(s);
   if(j)found++;
   if(Engine!==S)continue;
   assert.equal(!!j,w===8,[profile,w,deg].join('/'));
   assert.equal(s.bodies.length,w===8?2:1);
   assert(Math.abs(s.bodies.reduce((m,p)=>m+p.mass,0)-mass)<1e-6);
   assert.equal(s.bodies.reduce((m,p)=>m+p.art.mesh.cells.size,0),cells);
   assert(s.bodies.every(p=>p.art.sheet.source===source&&Number.isFinite(p.inertia)));
   if(j){
    const x=j.bodyA.position.x+j.pointA.x,y=j.bodyA.position.y+j.pointA.y;
    assert(Math.hypot(x-450,y-390)<22);
    assert(j.fibre.width>0&&j.fibre.width<=3.1)
   }
  }
  console.log(Engine===S?113:111,profile,w,found,'/',count)
 }
}
// A straight narrow strip, a tip, an open slot and an enclosed hole
// should not gain a joint. Every specimen is actually edited.
for(const [w,h,a,z,r,expected=false] of [
 [170,9,[400,300],[400,301],2],
 [160,65,[500,280],[500,324],10],
 [180,180,[300,330],[464,330],11],
 // End the slot only 4 px from the far edge. This leaves a real hinge.
 [180,180,[300,330],[505,330],11,true],
 [180,180,[390,308],[474,308],4]
]){
 const s=world(),pt=([x,y])=>({x,y});
 const b=s.shapes.create(s,'wood','rectangle',{x:340,y:300,w,h},{seed:11});
 s.shapes.erase(s,pt(a),pt(z),r);
 assert(b.art.inspectNeck);s.tick();
 assert.equal(!!joint(s),expected);assert.equal(s.bodies.length,expected?2:1)
}
for(const angle of [19.25,44.9,71.3,136.72]){
 const s=world(),b=makeNotch(s,angle,8,1);
 Body.setAngle(b,.73);s.tick();assert(joint(s));
 const j=joint(s);
 assert(Math.abs(j.bodyB.angle-j.bodyA.angle)<1e-8);
 for(let i=0;i<60;i++)s.tick();
 assert(joint(s)&&Math.abs(j.bodyB.angle-j.bodyA.angle)<.001)
}
console.log('OK: rotation, holes, slots, mass, inertia, grain and collision geometry')
// Crack the plate with the tool before the next rigid-body step. The
// surviving piece now has a continuously deformed outline, not the
// integer mask that came out of the eraser.
for(const E of [control,S]){
 let found=0;
 for(const angle of [15,30,45,75,120,165])for(const profile of [0,1,2])for(const tool of ['G','D']){
  const s=world(E),A=s.shapes,b=makeNotch(s,angle,8,profile);
  A.setGrain(b,0);
  const x=angle>90?498:402,start={x,y:310},g=tool==='G'?A.bendHandle(s,b,start):null;
  const mass=b.mass,size=b.art.mesh.cells.size,source=b.art.sheet.source;
  let p=start;
  for(let f=1;f<=90;f++){
   const to={x,y:310+f*(g?1:2)};
   if(g){A.pullHandle(s,g,to);if(A.stepBeam(s,b,g.r,g))break}
   else if(A.displace(s,b,p,to,34)==='torn')break;
   p=to
  }
  assert.equal(s.bodies.length,2);assert(s.bodies.every(q=>q.art.mesh.loops));
  s.tick();
  if(joint(s))found++;
  if(E===S)assert(joint(s)&&s.bodies.length===3);
  assert(Math.abs(s.bodies.reduce((m,p)=>m+p.mass,0)-mass)<1e-6);
  assert.equal(s.bodies.reduce((m,p)=>m+p.art.mesh.cells.size,0),size);
  assert(s.bodies.every(q=>q.art.sheet.source===source))
 }
 console.log(E===S?113:111,'after tool fracture',found,'/ 36')
}
for(const angle of [7.6,42.5,73.75,168.12]){
 const s=world(),b=makeNotch(s,angle,8,1);
 const a=angle*Math.PI/180,p={x:450-66*Math.cos(a),y:390-66*Math.sin(a)};
 s.shapes.erase(s,p,p,10);
 const count=b.art.mesh.cells.size;s.tick();
 assert(joint(s)&&s.bodies.some(q=>q.art.mesh.loops.length===2));
 assert(!s.pick(p));assert.equal(s.bodies.reduce((n,q)=>n+q.art.mesh.cells.size,0),count)
}
