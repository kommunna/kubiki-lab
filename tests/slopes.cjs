'use strict';
const assert=require('node:assert/strict');
const Sandbox=require('../physics.js'),SlopeScene=require('./slope.js');
const original=Math.random;
function seedRun(seed){
 let state=seed;
 Math.random=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296)
}
function test(angle,seed){
 seedRun(seed);
 const sim=new Sandbox(1120,650,60),q=sim.pbd;
 sim.gravity(9.81,0);
 const scene=new SlopeScene(sim,angle);
 for(let i=0;i<430&&!q.idle;i++)sim.tick();
 scene.drop();
 let covered=0,last=0;
 for(let f=1;f<=580;f++){
  sim.tick();
  if(!q.idle||q.workCount)last=f;
  if(f%5===0){
   // Count particles in the area above the upper thirds of the balls.
   let n=0;
   for(const p of q.items)if(scene.balls.some(({b,r})=>
    p.y<b.position.y-r*.35&&Math.abs(p.x-b.position.x)<r+6))n++;
   covered=Math.max(covered,n)
  }
 }
 const travel=scene.travel(),moved=scene.downhill();
 console.log(angle??'mound',seed,'travel',travel.map(Math.round),'downhill',moved,'overhead',covered,'last active',last);
 assert.equal(q.items.length,scene.start.length);
 assert.ok(last<500,'sand kept moving at the toe');
 assert.ok(scene.balls.every(({b})=>b.isSleeping),'spinning against another ball');
 if(angle===0){
  assert.ok(travel.every(x=>Math.abs(x)<4),'spurious slope on a level bed');
  return
 }
 assert.ok(travel.every(x=>x>110),'ball stuck on the slope');
 assert.ok(scene.balls.every(({b,dir})=>b.angle*dir>1),'slipping without rotation');
 assert.ok(moved>55,'no surface flow');
 assert.ok(covered<15,'sand wrapped over a rolling ball')
}
// Turn gravity and the same slope together. Rolling direction changes
// in world space, even though downhill travel in bed coordinates does not.
function rotated(gravity,type){
 seedRun(52);
 const side=gravity%180!==0,pos=gravity===270||gravity===0;
 const sim=new Sandbox(side?500:900,side?900:500,60),q=sim.pbd;
 sim.gravity(9.81,gravity);
 const at=(u,v)=>side?[pos?v:500-v,u]:[u,pos?v:500-v];
 // Leave room for the support-removal check at the foot of the bank.
 const extra=type==='cube'?35:0;
 const slope=Math.tan((type==='cube'?25:19)*Math.PI/180);
 for(let j=0;j<65;j++)for(let i=0;i<126;i++){
  const u=27+i*6.7+(j%2)*3.35;
  if(6.7*j<15+extra+(420-Math.abs(u-450))*slope)q.put(sim,'sand2',...at(u,500-24-j*6.7))
 }
 for(let i=0;i<370&&!q.idle;i++)sim.tick();
 const [x,y]=at(596,289-extra);
 const b=type==='cube'?sim.add('cube',x,y):sim.shapes.create(sim,'wood',type,{x:x-30,y:y-30,w:60,h:60});
 let maxTurn=0;
 for(let i=0;i<550;i++){sim.tick();maxTurn=Math.max(maxTurn,Math.abs(b.angle))}
 const across=side?b.position.y:b.position.x;
 assert.ok(q.idle&&b.isSleeping,'object or grains still active');
 if(type==='cube'){
  // The face can follow a 25 degree bank. Check for tipping onto
  // the next face throughout the run, including the stop at the wall.
  const down=()=> (side?b.position.x:b.position.y)*(pos?1:-1);
  const height=down();
  assert.ok(across>716&&maxTurn<Math.PI/4,'cube stuck or rolled like a disk');
  assert.ok(height>(side?x:y)*(pos?1:-1)+15,'cube did not land');
  q.clear();
  for(let f=0;f<120;f++)sim.tick();
  assert.ok(down()>height+20,'cube left suspended after clearing the sand')
 }else{
  assert.ok(across>716,'wrong downhill direction');
  assert.ok(b.angle*(side===pos?-1:1)>1,'wrong spin direction')
 }
}
try{
 for(const seed of process.argv.includes('--all')?[52,21,134]:[52]){
  for(const angle of [0,12,22,32,null])test(angle,seed)
 }
 for(const gravity of process.argv.includes('--all')?[0,90,180,270]:[90])
  for(const type of ['ellipse','ring','cube'])rotated(gravity,type)
}finally{Math.random=original}
console.log('OK: slope flow, travel, rotation, flat bed and rest at the foot')
