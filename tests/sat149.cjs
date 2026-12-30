'use strict';
// Exercise multiple full packets, a short final packet, a trap in the
// middle of a search, pose changes, removal and reuse after undo.
const V=require('../bench/variant.cjs'),assert=require('node:assert/strict');
V.seed();
const ref=V.engine(148),simd=V.engine(149),js=V.engine(149),fault=V.engine(149);
delete js.sat149;
const engines=[ref,simd,js,fault].map(E=>({E,det:E.Rigid.create().detector}));
const s=new ref.Sandbox(1280,720,32);
for(let i=0;i<720;i++)s.add('wood',22+15*(i%40),30+15*(i/40|0),0,(Math.random()-.5)*.24,{fragment:true,stage:1});
let stamp=0;
function check(){
 let reference;
 for(const {E,det} of engines){
  det.bodies=s.bodies.slice();
  const hits=E.Contours.search(det);
  const fields=hits.map(c=>[c.bodyA.id,c.bodyB.id,c.depth,c.normal.x,c.normal.y,c.supportCount,
   ...c.supports.slice(0,c.supportCount).map(p=>p.index)]);
  if(!reference)reference=fields;else assert.deepEqual(fields,reference);
  det.pairs.update(hits,stamp)
 }
 stamp+=17;
 assert(reference.length>1024)
}
check();
const batch=engines[1].det.contours.batch149,trap=engines[3].det.contours.batch149;
if(batch){
 assert(batch.calls>2);const sat=trap.sat;
 let calls=0;
 trap.sat=n=>{if(++calls===2)throw Error('test trap');sat(n)}
}
const save=s.snapshot();
for(const [i,b] of s.bodies.entries()){
 ref.RigidBodies.Body.setAngle(b,i%2?.54:-.23);
 if(i%11===1)ref.RigidBodies.Body.setPosition(b,{x:b.position.x+500,y:b.position.y})
}
check();
if(batch)assert.equal(engines[3].det.contours.batch149,null);
for(const b of s.bodies.slice(0,52))s.remove(b);
check();s.restore(save);check();
console.log('OK: exact manifolds, scalar fallback, rotation, deletion, restore, packet calls',batch?.calls)
