'use strict';
// Run from the project root. Compare full in-game creation and editing
// separately from frame costs. No drawing or calls to sim.tick().
const fs=require('node:fs'),assert=require('node:assert/strict'),{serialize}=require('node:v8');
const M=require('../vendor/matter.min'),K=require('../bodies'),make=require('../tests/contour-scene');
const html=fs.readFileSync('versions/v119/test.html','utf8');
const src=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
const prior={Matter:M};
assert(src[16].includes('class Sandbox'));
new Function('globalThis','require','module','exports',src.slice(1,17).join('\n;\n'))(prior);
const sim=[prior.Sandbox,require('../physics')],shapes=[prior.Shapes,require('../shapes')];
const engine=[M,{...K,Sleeping:require('../contacts').Sleeping}];
const scenes=sim.map((S,i)=>make(S,shapes[i],engine[i]));
const geometry=[prior.Geometry,require('../geometry')];
function check(a,b){
 assert.equal(a.bodies.length,b.bodies.length);
 for(let i=0;i<a.bodies.length;i++){
  const u=a.bodies[i],v=b.bodies[i];assert.equal(u.parts.length,v.parts.length);
  for(let j=0;j<u.parts.length;j++){
   const p=u.parts[j],q=v.parts[j];
   assert.equal(q.mass,p.mass);assert.equal(q.inertia,p.inertia);
   assert.equal(q.position.x,p.position.x);assert.equal(q.position.y,p.position.y);
   for(const name of ['vertices','axes']){
    const x=p[name],y=q[name];assert.equal(x.length,y.length);
    for(let k=0;k<x.length;k++){
     assert.equal(x[k].x,y[k].x);assert.equal(x[k].y,y[k].y)
    }
   }
  }
 }
}
function trial(name,makeWorld,run,samples=40){
 const data=[[],[]];
 for(let pass=-6;pass<samples;pass++){
  const worlds=[];
  for(let j=0;j<2;j++){
   const k=(pass+j)&1,s=worlds[k]=makeWorld(k);
   const start=performance.now();run(k,s);const ms=performance.now()-start;
   if(pass>=0)data[k].push(ms)
  }
  check(...worlds)
 }
 console.log(name,samples,JSON.stringify(data.map(a=>{
  a.sort((x,y)=>x-y);return [.5,.95].map(f=>+a[Math.floor(f*a.length)].toFixed(3))
 })))
}
for(const label of ['iron','bomb','ring']){
 trial('create-'+label,k=>scenes[k].empty(),(k,s)=>scenes[k].fill(s,label))
}
for(const type of ['metal','arc']){
 const pair=scenes.map(o=>o.grid(type,'free'));
 trial('edit-'+type,k=>pair[k],(k,s)=>{
  for(const b of s.bodies){
   engine[k].Body.setAngle(b,b.angle+.02);
   engine[k].Body.translate(b,{x:.18,y:-.04})
  }
 });
 const size=pair.map((s,k)=>s.bodies.reduce((sum,b)=>{
  const g=geometry[k].read(b);
  return sum+g.offsets.byteLength+g.data.byteLength
 },0));
 console.log('bytes',type,JSON.stringify(size));
 // Serialised body data only, not the live heap or an entire undo slot.
 console.log('serialized',type,JSON.stringify(pair.map(s=>serialize(s.bodies).byteLength)))
}
