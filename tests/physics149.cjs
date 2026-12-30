'use strict';
const assert=require('node:assert/strict'),V=require('../bench/variant.cjs');
function trial(v){
 const E=V.engine(v),B=E.RigidBodies.Body;
 function fresh(){
  V.seed();const s=new E.Sandbox(1200,600,60);s.gravity(0,0);return s
 }
 function index(s){
  if(v===149){
   assert.equal(s.liveBodies.size,s.bodies.length);
   for(const b of s.bodies)assert(s.hasBody(b))
  }
 }
 const states=[];
 {
  const s=fresh();
  for(let i=0;i<14;i++)s.add('iron',120+i*60,300);
  const b=s.bodies[0],last=s.bodies.at(-1),x=last.position.x;
  const c=V.controller(s);c.start(b,{...b.position},0);
  for(let i=0;i<30;i++){
   c.move({x:120+5*i,y:300},i*1000/60);s.tick();states.push(V.state148(s))
  }
  assert(last.position.x-x>120)
 }
 {
  const s=fresh();
  const b=E.Shapes.create(s,'iron','rectangle',{x:235,y:220,w:10,h:82},{seed:349});
  const wall=s.add('iron',320,260);B.setStatic(wall,true);
  b.art.thrown=true;B.setVelocity(b,{x:85,y:0});
  for(let i=0;i<5;i++){
   s.tick();assert(b.position.x<290);if(!i)assert(s.lastSubsteps>1);
   states.push(V.state148(s))
  }
 }
 const s=fresh();
 function split(){
  const b=E.Shapes.create(s,'wood','rectangle',{x:120,y:220,w:600,h:90},{seed:349});
  const old=s.snapshot();s.hold(b,{x:157,y:270},[b],0);
  let count=1;
  for(const x of [510,330]){
   E.Shapes.erase(s,{x,y:180},{x,y:370},9);
   assert.equal(s.bodies.length,++count);index(s);
   assert.equal(s.grab.parts.length,1);
   assert.equal(s.pick({x:157,y:270}),s.grab.parts[0].b);
   s.tick();states.push(V.state148(s))
  }
  s.release();const redo=s.snapshot();
  s.restore(old);index(s);assert.equal(s.bodies.length,1);
  s.restore(redo);index(s);assert.equal(s.bodies.length,3);
  const removed=s.bodies.at(-1);s.remove(removed);index(s);
  if(v===149)assert(!s.hasBody(removed));
  s.clear();index(s)
 }
 const mib=[],pause=[];
 for(let i=0;i<12;i++){
  split();
  if(global.gc){
   const t=performance.now();global.gc();pause.push(+(performance.now()-t).toFixed(2));
   mib.push(+(process.memoryUsage().heapUsed/1048576).toFixed(3))
  }
 }
 console.log(JSON.stringify({v,mib,pause}));return states
}
if(process.argv[2]){
 // Separate processes avoid counting allocations left by the other build.
 const v=+process.argv[2],{PerformanceObserver}=require('node:perf_hooks'),events=[];
 assert([148,149].includes(v)&&!global.gc);
 const observer=new PerformanceObserver(list=>{
  for(const entry of list.getEntries())events.push(+entry.duration.toFixed(3))
 });
 observer.observe({entryTypes:['gc']});
 trial(v);
 setImmediate(()=>setImmediate(()=>{
  observer.disconnect();console.log(JSON.stringify({v,events}))
 }))
}else{
const base=trial(148),current=trial(149);
for(let i=0;i<base.length;i++)assert(base[i]===current[i],'state '+i);
console.log('OK: pressure chain, fast shard, two cuts in hand, undo/redo and clear');
}
