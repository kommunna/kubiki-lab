'use strict';
// Time wall-bin construction AND queries. Compare actual swept positions,
// including strokes crossing bin edges. Then test a mixed rotating world.
const assert=require('node:assert/strict'),V=require('./variant.cjs'),dense=require('./dense149.cjs');
function mixed(E){
 V.seed();
 const s=new E.Sandbox(1280,720,65);
 for(let i=0;i<36;i++){
  const b=E.Shapes.create(s,'iron','rectangle',{x:45+i*33,y:350+(i%3)*36,w:8,h:132},{seed:349+i});
  E.RigidBodies.Body.setStatic(b,true)
 }
 for(let i=0;i<10;i++){
  s.lab.pour(i%3?'sand':'powder',165+i*22,112+i*12,3,.4);
  s.water.pour(400+i*29,75+i*13,65,13,i%4?null:'acid')
 }
 return s
}
function rotate(E){
 const s=mixed(E),out=[];
 for(let i=0;i<120;i++){
  if(i%30===0)s.gravity(9.81,i*3);
  s.tick();
  const loc=p=>[p.x,p.y,p.vx,p.vy,p.kind,p.cinder];
  out.push(require('node:crypto').createHash('sha256').update(JSON.stringify([V.state148(s),s.pbd.items.map(loc),s.water.drops.map(loc)])).digest('hex'))
 }
 return out
}
const load=v=>V.engine(v,{probe:s=>s.replace('const Shapes={Ash,','const Shapes={wakeNearby,Ash,')});
const engines=[load(148),load(149)],s=mixed(engines[1]);
const walls=engines.map(E=>new E.Shapes.ParticleWalls());
for(const wall of walls){wall.begin(s);assert.equal(wall.list.length,36)}
const heap=dense(V,engines[1]).s,shards=heap.bodies.slice(0,5);
const paths=Array.from({length:1200},(_,i)=>[i*121%1277,280+i*11%301,i%2?7:-9,i%5-2]);
const rows=[];
for(let j=0;j<52;j++){
 const result=[];
 for(const n of j%2?[1,0]:[0,1]){
  const w=walls[n],points=paths.map(([x,y,u,v])=>({x:x+u,y:y+v}));
  let t=performance.now();
  if(n)w.lanes149(s);
  for(let i=0;i<paths.length;i++)w.clip(points[i],paths[i][0],paths[i][1],3);
  const clip=performance.now()-t;
  result[n]=points;
  let found=0;t=performance.now();
  for(const b of heap.bodies)found+=+(n?heap.hasBody(b):heap.bodies.includes(b));
  const live=performance.now()-t;
  assert.equal(found,1000);
  t=performance.now();
  for(let k=0;k<32;k++)engines[n].Shapes.wakeNearby(heap,shards);
  if(j>=12)rows.push([n+148,clip,live,performance.now()-t])
 }
 assert.deepEqual(result[0],result[1])
}
assert.deepEqual(rotate(engines[0]),rotate(engines[1]));
console.log(JSON.stringify({rows}))
