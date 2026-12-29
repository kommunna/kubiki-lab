'use strict';
// Compare the actual contact stream, including warm-start feature IDs.
const assert=require('node:assert/strict');
const old=require('../tools/reference.cjs')(130).Contours;
const C=require('../contours'),{Body,Bodies}=require('../bodies');
const Scene=require('./contour-scene')(require('../physics'),require('../shapes'),
 {Body,Sleeping:require('../contacts').Sleeping});
function detector(api,bodies){
 const d={bodies:bodies.slice(),collisions:[]};api.attach(d);return d
}
function signature(c){
 return [c.bodyA.id,c.bodyB.id,c.depth,c.normal.x,c.normal.y,c.face,
  ...c.supports.slice(0,c.supportCount).map(v=>[v.body.id,v.index])]
}
let indexed=0,cached=0,pruned=0,checks=0;
function compare(bodies){
 const a=detector(old,bodies),b=detector(C,bodies);
 return ()=>{
  const expected=old.search(a).map(signature),actual=C.search(b).map(signature);
  assert.deepEqual(actual,expected);
  const w=b.contours;
  assert(w.cached<=w.exact);
  indexed+=w.indexed;cached+=w.cached;pruned+=w.pruned;checks++;
  return actual.length
 }
}
// Move through the whole contact patch in small increments, leave it,
// reverse ordering, then refit a part with the same parent and part count.
for(const name of ['metal','rock','arc','timber','ring']){
 const [a,b]=Scene.grid(name,'free',2).bodies;
 const check=compare([a,b]);
 Body.setAngle(a,.77);Body.setAngle(b,.75);
 const p={...a.position};
 // The rotated tips share an AABB corner but no material.
 if(name==='metal'){
  for(let offset=16;offset<=70;offset+=2){
   Body.setPosition(b,{x:p.x+offset,y:p.y-offset});check()
  }
 }
 for(let i=0;i<180;i++){
  const x=65-i*.45;
  Body.setPosition(b,{x:p.x+x,y:p.y+12*Math.sin(i/41)});
  Body.setAngle(b,.75+i*.0004);
  check();check()
 }
 Body.scale(b,1.08,.93);check();
 Body.setPosition(b,{x:p.x-12,y:p.y});check()
}
// Incomplete hierarchy nodes, saturated candidate storage, and a
// direct child edit that invalidates a previously empty neighbourhood.
for(const n of [16,17,31,32,33,64,65,101,132]){
 const row=y=>Body.create({parts:Array.from({length:n},(_,i)=>
  Bodies.rectangle(40+12*(i%13),y+14*Math.floor(i/13),10,10))});
 const a=row(100),b=row(111),check=compare([a,b]);
 check();check();
 Body.translate(a.parts[14],{x:0,y:2});check();
 Body.setAngle(b,.14);check();check()
}
{
 const block=()=>Body.create({parts:Array.from({length:18},()=>Bodies.rectangle(40,40,12,12))});
 const check=compare([block(),block()]);
 assert.equal(check(),324);assert.equal(check(),324)
}
assert(indexed&&cached&&pruned,JSON.stringify({indexed,cached,pruned}));
console.log('OK: live BVH, separating hints, external silhouette, dense fallback',
 {checks,indexed,cached,pruned});
