'use strict';
// Alternate complete ticks. No drawing or comparisons inside timed regions.
const assert=require('node:assert/strict'),old=require('./reference.cjs')(122);
const make=require('../tests/contour-scene');
const scenes=[make(old.Sandbox,old.Shapes,{Body:old.RigidBodies.Body}),
 make(require('../physics'),require('../shapes'),require('../bodies'))];
const poses=['angle','anglePrev','angularVelocity','sleepCounter','isSleeping','motion'];
const states=['position','positionPrev','velocity','constraintImpulse'];
let bodies=0,joints=0;
function compare(a,b){
 assert.equal(a.bodies.length,b.bodies.length);
 assert.equal(a.balloons.length,b.balloons.length);
 assert.equal(a.engine.pairs.list.length,b.engine.pairs.list.length);
 const old=a.engine.world.constraints,now=b.engine.world.constraints;
 assert.equal(old.length,now.length);
 for(let i=0;i<old.length;i++){
  const u=old[i],v=now[i];
  if(u.angleA!==v.angleA||u.angleB!==v.angleB||u.stiffness!==v.stiffness||u.damping!==v.damping||
   u.pointA.x!==v.pointA.x||u.pointA.y!==v.pointA.y||u.pointB.x!==v.pointB.x||u.pointB.y!==v.pointB.y)
   throw Error('Attachment '+i+' diverged at '+a.t);
  joints++
 }
 const n=a.bodies.length;
 for(let i=0;i<n+a.balloons.length;i++){
  const x=i<n?a.bodies[i]:a.balloons[i-n].orb,y=i<n?b.bodies[i]:b.balloons[i-n].orb;
  for(const k of poses)if(x[k]!==y[k])throw Error(k+' diverged at '+a.t);
  for(const k of states)if(x[k].x!==y[k].x||x[k].y!==y[k].y)throw Error(k+' diverged at '+a.t);
  assert.equal(x.constraintImpulse.angle,y.constraintImpulse.angle);
  bodies++
 }
}
function trial(name,expected,n){
 const times=[[],[]];
 for(let pass=-2;pass<n;pass++){
  const pair=[];
  for(let j=0;j<2;j++){
   const k=(pass+j)&1;
   pair[k]=scenes[k].linked(name);
   assert.equal(pair[k].engine.world.constraints.length,expected);
  }
  for(let i=0;i<120;i++){
   for(let j=0;j<2;j++){
    const k=(pass+j+i)&1,s=pair[k],start=performance.now();
    s.tick();
    const ms=performance.now()-start;
    if(pass>=0&&i>=20)times[k].push(ms)
   }
   compare(...pair)
  }
  for(const s of pair)assert.equal(s.engine.world.constraints.length,expected)
 }
 console.log(name,expected,times[0].length,JSON.stringify(times.map(a=>{
  a.sort((x,y)=>x-y);
  return [.5,.95].map(f=>+a[Math.floor(f*a.length)].toFixed(4))
 })))
}
const runs=Number(process.argv[2]||8);
for(const [name,n] of Object.entries({pins:96,net:186,balloons:96,fibres:144}))trial(name,n,runs);
console.log('Verified body and link steps',bodies,joints)
