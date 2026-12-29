'use strict';
// Replay the same fractures without gravity or impacts. Compare the size
// and exact retirement tick of each chip with the archived v139 solver.
const assert=require('node:assert/strict');
const reference=require('../tools/reference.cjs')(139);
// v142 is the last release to use the exact v139 retirement ticks.
// The current impact and fade schedule has its own v143 assertions.
const current=require('../tools/reference.cjs')(142);
const random=Math.random;
function replay({Sandbox,Shapes},kind){
 let z=175;
 Math.random=()=>((z=Math.imul(z,1664525)+1013904223>>>0)/4294967296);
 const s=new Sandbox(900,600,60);
 s.gravity(0,0);s.space=true;
 const b=kind==='beam'?
  Shapes.create(s,'wood','rectangle',{x:120,y:100,w:290,h:105},{seed:349}):
  s.add(kind,450,370,0,0,{seed:349});
 const removed=[],remove=s.remove;
 s.remove=function(p,...args){
  assert(p.art.brittle&&!p.art.fire&&!p.art.carbon.node&&p.art.charPiece);
  assert(p.area/s.size**2<=.105);
  assert(s.t>=Math.max(p.art.carbon.after,p.art.lastGlow||0)+.55);
  removed.push([Math.round(s.t*60),p.area]);
  return remove.call(this,p,...args)
 };
 s.burnout(b);
 for(let i=0;i<720;i++)s.tick();
 assert(removed.length&&s.bodies.length&&s.pbd.items.length);
 assert(s.bodies.every(p=>p.area/s.size**2>.105&&p.art.brittle&&s.engine.world.bodies.includes(p)));
 return {removed,retained:s.bodies.map(p=>p.area),grains:s.pbd.items.length}
}
try{
 for(const kind of ['coal','wood','beam']){
  const result=replay(current,kind);
  assert.deepEqual(result,replay(reference,kind));
  console.log(kind,'ash ticks',result.removed.map(p=>p[0]),'retained',result.retained.length)
 }
}finally{Math.random=random}
