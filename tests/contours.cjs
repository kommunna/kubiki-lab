'use strict';
const assert=require('node:assert/strict');
const S=require('../physics'),A=require('../shapes'),M=require('../tools/reference.cjs')(121).Matter;
const C=require('../contours'),{Body,Sleeping,Detector}=M;
const {grid}=require('./contour-scene')(S,A,M);
const point=(x,y)=>({x,y});
function signature(c){
 return [c.bodyA.id,c.bodyB.id,c.depth,c.normal.x,c.normal.y,c.supportCount,
  ...c.supports.slice(0,c.supportCount).map(p=>[p.body.id,p.index])]
}
function check(det){
 const expected=Detector.collisions(Detector.create({bodies:det.bodies})).map(signature);
 const actual=C.search(det).map(signature);
 assert.deepEqual(actual,expected);
 return expected.length
}
{
 const s=new S(1120,900,60);s.gravity(0,0);
 const ring=A.create(s,'iron','ring',{x:280,y:220,w:180,h:180});
 const box=A.create(s,'wood','rectangle',{x:100,y:150,w:10,h:10});
 const det=s.engine.detector,work=det.contours;
 Detector.setBodies(det,[ring,box]);
 const edges=C.boundary(ring);
 assert(edges.length>0&&edges.length<8*(ring.parts.length-1));
 Body.setPosition(box,ring.position);
 assert(!C.overlaps(ring,box,work));assert.equal(check(det),0);
 // Full containment in solid material, then crossing, then back into the hole.
 for(const d of [76,65,0]){
  Body.setPosition(box,point(ring.position.x+d,ring.position.y));
  assert.equal(C.overlaps(ring,box,work),!!d);
  assert.equal(check(det)>0,!!d)
 }
 Body.setAngle(ring,.721);
 Body.setPosition(box,point(370+76*Math.cos(.721),310+76*Math.sin(.721)));
 assert.equal(C.boundary(ring),edges);
 assert(check(det)>0);
 box.isSensor=true;assert(check(det)>0);box.isSensor=false;
 box.collisionFilter.mask=0;assert.equal(check(det),0);box.collisionFilter.mask=-1;
 Sleeping.set(box,true);Sleeping.set(ring,true);assert.equal(check(det),0);
 Sleeping.set(ring,false);Sleeping.set(box,false);
 const snap=s.snapshot(),g=A.startResize(s,ring,1,1);
 A.resize(s,g,point(g.anchor.x+260*Math.cos(g.angle)-195*Math.sin(g.angle),
  g.anchor.y+260*Math.sin(g.angle)+195*Math.cos(g.angle)),false);
 assert.notEqual(C.boundary(ring),edges);
 check(det);
 s.restore(snap);Detector.setBodies(det,s.bodies);assert(check(det)>0)
}
// A long thin crossing with no contained corner, plus exact tangency.
// A touch must be passed on even if the resolver gives it zero depth.
{
 const s=new S(800,600,60);
 const a=A.create(s,'iron','rectangle',{x:100,y:150,w:160,h:10});
 const b=A.create(s,'wood','rectangle',{x:400,y:150,w:10,h:160});
 const det=Detector.create({bodies:[a,b]});C.attach(det,1);
 Body.setPosition(b,a.position);assert(C.overlaps(a,b,det.contours));assert(check(det)>0);
 Body.translate(b,point(85,0));assert(C.overlaps(a,b,det.contours));check(det);
 Body.translate(b,point(.01,0));assert(!C.overlaps(a,b,det.contours));assert.equal(check(det),0)
}
// Repeat with live rotations/translations and shared vertex references.
// Compare every ordered contact, its supports, normal and penetration.
let seed=2327,checks=0,misses=0;
const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
for(const [a,b] of [['ring','ring'],['ring','iron'],['ring','metal'],['arc','iron'],
 ['arc','timber'],['arc','metal'],['arc','arc'],['arc','ring'],
 ['wood','iron'],['rock','timber'],['metal','metal'],['timber','wood']]){
 const p=grid(a,'free',1).bodies[0],q=grid(b,'free',1).bodies[0];
 const det=Detector.create({bodies:[p,q]});C.attach(det);
 for(let i=0;i<1300;i++){
  Body.setAngle(p,rand()*Math.PI*2);Body.setAngle(q,rand()*Math.PI*2);
  Body.setPosition(q,point(p.position.x+rand()*200-100,p.position.y+rand()*200-100));
  const pt=q.position;
  assert.equal(C.contains(p,pt),!!M.Query.point([p],pt).length);
  assert.equal(C.firstDepth(q,p),M.Query.collides(q,[p])[0]?.depth||0);
  const found=C.overlaps(p,q,det.contours),count=check(det);
  if(!found){assert.equal(count,0);misses++}
  checks++
 }
}
// Compare indexed and exhaustive sweeps with the same virtual offset.
{
 const s=grid('arc','free',1),b=s.bodies[0],a=grid('metal','free',1).bodies[0];
 const work=s.engine.detector.contours;
 assert(b.parts.length>32);
 for(let i=0;i<800;i++){
  if(i===400)s.scaleSolid(b,1.35);
  Body.setAngle(a,rand()*6);Body.setAngle(b,rand()*6);
  Body.setPosition(a,point(b.position.x-140,b.position.y+rand()*200-100));
  const args=[a,b,rand()*5,rand()*5,205,rand()*40-20];
  const hit={t:1},full={t:1},art=b.art;
  C.sweep(...args,hit,work);
  b.art=null;C.sweep(...args,full,work);b.art=art;
  assert.deepEqual(hit,full)
 }
}
console.log('OK: hole, full containment, crossing, touching, filters, sleep, resize, undo,',
 checks,'random pairs,',misses,'disjoint')
