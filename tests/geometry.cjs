'use strict';
// Structural checks independent of the timing harness.
const assert=require('node:assert/strict');
const M=require('../tools/reference.cjs')(121).Matter,{Body,Bodies,Detector}=M;
const G=require('../geometry'),C=require('../contours'),R=require('../rigid'),S=require('../physics');
function check(body,g=G.read(body)){
 const d=g.data,o=g.offsets;
 assert.equal(g.used,body.parts.length);
 assert.equal(o[0],0);
 for(let i=0;i<g.used;i++){
  const p=body.parts[i],v=p.vertices;
  let k=o[i];
  const xs=v.map(q=>q.x),ys=v.map(q=>q.y);
  assert.deepEqual([...d.subarray(k,k+5)],[Math.min(...xs),Math.max(...xs),Math.min(...ys),Math.max(...ys),v.length]);
  k+=5;
  for(let j=0;j<Math.max(4,v.length);j++){
   const q=v[j]||v[2];
   assert.equal(d[k++],q.x);assert.equal(d[k++],q.y)
  }
  for(const a of p.axes){assert.equal(d[k++],a.x);assert.equal(d[k++],a.y)}
  assert.equal(k,o[i+1])
 }
 return g
}
function compound(n){
 const parts=[];
 for(let i=0;i<n;i++)parts.push(Bodies.polygon(40+18*(i%6),40+20*Math.floor(i/6),[3,4,5,7,12][i%5],8));
 return Body.create({parts})
}
function signature(c){
 return [c.bodyA.id,c.bodyB.id,c.depth,c.normal.x,c.normal.y,c.supportCount,
  ...c.supports.slice(0,c.supportCount).map(v=>[v.body.id,v.index])]
}
function compare(det,frame){
 const expected=Detector.collisions(Detector.create({bodies:det.bodies})).map(signature);
 const actual=C.search(det,frame);
 assert.deepEqual(actual.map(signature),expected);
 for(const c of actual)for(let i=0;i<c.supportCount;i++){
  const v=c.supports[i];assert.equal(v.body.vertices[v.index],v)
 }
 return actual.length
}
{
 const a=compound(37),b=compound(42),det=Detector.create({bodies:[a,b]});
 C.attach(det);
 const buf=check(a).data;
 assert(compare(det)>0);
 const w=det.contours;
 assert(w.possible>w.tested&&w.tested>=w.exact&&w.exact>0);
 const frame=G.begin();
 // Simulate integration followed by a joint in the same substep.
 for(const [x,y,t] of [[.25,2,.03],[1,-.8,-.012]]){
  a.position.x+=x;a.position.y+=y;a.angle+=t;
  G.transform(a,x,y,t,frame)
 }
 assert.equal(check(a,G.read(a,frame)).data,buf);
 assert(compare(det,frame)>0);
 Body.scale(a,1.3,.97);Body.setAngle(a,.77);check(a);compare(det);
 // Refit an interior part without changing the parent pose or part count.
 Body.setVertices(a.parts[14],Bodies.polygon(0,0,9,5).vertices.map(({x,y})=>({x,y})));
 compare(det);check(a);
 const clone=structuredClone(a);
 assert.notEqual(check(clone).data,check(a).data);
 // Match the game refit contract. Matter builds the hull about the origin.
 Body.setAngle(a,0);Body.setPosition(a,{x:0,y:0});
 Body.setParts(a,[...compound(95).parts.slice(1)]);
 check(a);compare(det);
 // Match the game refit contract. Matter builds the hull about the origin.
 Body.setAngle(a,0);Body.setPosition(a,{x:0,y:0});
 Body.setParts(a,[...compound(6).parts.slice(1)]);
 check(a);compare(det)
}
{
 const e=R.create(),a=compound(19),b=compound(19);
 e.world.add([a,b]);check(a);check(b);
 let expected;
 require('../world').Events.on(e,'beforeSolve',()=>{
  // The broad boxes still overlap. An old record would return the
  // correct number of pairs but the wrong penetration or corner.
  Body.translate(b,{x:2.5,y:-1.3});
  expected=Detector.collisions(Detector.create({bodies:[a,b]})).map(signature)
 });
 R.step(e,1000/60);
 assert(expected.length>0);
 assert.deepEqual(e.detector.collisions.map(signature),expected);
 M.Sleeping.set(a,true);M.Sleeping.set(b,true);
 R.step(e,1000/60);
 assert.equal(e.detector.collisions.length,0);
 assert.equal(e.detector.contours.exact,0)
}
{
 const sim=new S(1050,720,60),A=sim.shapes;
 sim.gravity(0,0);
 const b=A.create(sim,'iron','ring',{x:380,y:230,w:140,h:140});
 check(b);
 function bend(y,dir){
  const q=sim.bodies[0],g=A.bendHandle(sim,q,{x:450,y});
  for(let f=1;f<=300;f+=3){
   A.pullHandle(sim,g,{x:450,y:y+dir*f});
   const cut=A.stepBeam(sim,q,g.r,g,true);
   for(const body of sim.bodies)check(body);
   if(cut)return
  }
  assert.fail('Ring did not open')
 }
 bend(236,1);
 const snap=sim.snapshot();
 for(let i=0;i<2;i++){
  if(i)sim.restore(snap);
  bend(360,-1);
  assert.equal(sim.bodies.length,2);
  assert.notEqual(G.read(sim.bodies[0]).data,G.read(sim.bodies[1]).data);
  for(let j=0;j<10;j++){sim.tick();for(const q of sim.bodies)check(q)}
 }
}
console.log('OK: packed geometry, ordered supports, block pruning, joints, edits, buffers, fracture and undo')
