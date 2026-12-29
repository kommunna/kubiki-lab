'use strict';
// node tools/bench-push.cjs 3 [--fork] [--speed=24,42,72] [wood metal ...]
// Both frozen scripts run on the same thread, alternating order by tick.
const assert=require('node:assert/strict');
const reference=require('./reference.cjs'),make=require('../tests/push-scene'),contours=require('../tests/contour-scene');
const rounds=Number(process.argv[2]??3),options=process.argv.slice(3);
const fork=options.includes('--fork'),dev=options.includes('--dev');
const names=options.filter(x=>!x.startsWith('--'));
if(!names.length)names.push('cube','iron','stone','wood','metal','timber','rock');
const speeds=(options.find(x=>x.startsWith('--speed='))?.slice(8)||'6,18,24,42,72').split(',').map(Number);
const builds=[reference(131),dev?{Sandbox:require('../physics'),Shapes:require('../shapes'),Contacts:require('../contacts'),RigidBodies:require('../bodies'),KubikiWorld:require('../world')}:reference(132)];
function run(api,k,v,m){
 let seed=100;
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 Math.random=random;
 const a=make(api,contours,k,v,m),s=a.s,e=s.engine;
 for(let i=0;i<130;i++)s.tick();
 a.hold();
 let frame;
 api.KubikiWorld.Events.on(e,'afterUpdate',()=>{
  const z=e.local;
  frame.steps++;frame.hits+=e.detector.collisions.length;
  if(z&&!z.join){
   frame.saved+=z.slow.length;
   frame.retained+=z.deferred.length;
   frame.chain+=z.chain||0
  }
 });
 const orig=s.bodies.map(b=>[b,b.position.x,b.position.y]);
 return {a,step(i,delta){
  Math.random=random;
  frame={ms:0,steps:0,hits:0,saved:0,retained:0,chain:0};
  const prev=a.driver.position.x;
  const start=performance.now();
  a.advance(i,delta);frame.ms=performance.now()-start;
  frame.lag=a.lag;frame.dx=a.driver.position.x-prev;
  frame.n=s.bodies.length;
  frame.jam=+(frame.lag>15&&Math.abs(frame.dx)<1);
  frame.displaced=0;
  for(const [b,x,y] of orig)if(b!==a.driver&&s.bodies.includes(b)&&Math.hypot(b.position.x-x,b.position.y-y)>6)frame.displaced++;
  assert(s.bodies.every(b=>Number.isFinite(b.position.x+b.position.y+b.angle+b.speed+b.angularVelocity)));
  assert(!e.local&&e.pairs.size===e.pairs.list.length);
  assert(Math.abs(e.timing.timestamp-s.t*1000)<1e-5);
  return frame
 }}
}
const oldRandom=Math.random;
const pose=t=>t.a.s.bodies.map(b=>[b.position.x,b.position.y,b.angle,b.velocity.x,b.velocity.y,b.angularVelocity,b.isSleeping,b.parts.length]);
console.log('kind speed mode round tick version ms steps hits saved retained chain lag dx n jam displaced');
try{
 for(const k of names){
  for(const v of fork?[24]:speeds){
   for(const m of fork?['fork']:v===24?['air','throw','push']:['push']){
    for(let r=0;r<=rounds;r++)for(const at of fork?[5,7,9,13]:[0]){
     const states=[];
     for(const delta of fork?[0,22,24,60]:[v]){
      const trials=builds.map(api=>run(api,k,v,m));
      const stop=trials[0].a.stop;
      assert.deepEqual(pose(trials[0]),pose(trials[1]));
      for(let i=1;i<=(at||stop+18);i++){
       for(let j=0;j<2;j++){
        const id=(i+j+r)%2,t=trials[id];
        if(at&&i===at){
         const before=pose(t);
         if(!states[id])states[id]=before;
         else assert.deepEqual(before,states[id])
        }
        const f=t.step(i,i===at?delta:v);
        if((r||!rounds)&&(at?i===at:i>2)){
         const stage=at?'fork'+delta:i<=stop?m:i<=stop+9?m+'-rest':m+'-off';
         console.log([k,v,stage,r,i,131+id,...Object.values(f)].join(' '))
        }
       }
      }
     }
    }
   }
  }
 }
}finally{Math.random=oldRandom}
