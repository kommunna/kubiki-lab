'use strict';
// node tools/bench-local.cjs [runs] [lane grid mix stroke]
// Both engines use identical loaders. No renderer, scene creation, cuts or
// snapshot copies in the timer. Reverse order each round. Discard round zero.
const assert=require('node:assert/strict'),reference=require('./reference.cjs');
const scenes=require('../tests/contour-scene'),specimens=require('./bench-pile.cjs');
const audit=process.argv.includes('--audit');
const verify=audit||process.argv.includes('--verify'),cpu=process.argv.includes('--cpu');
const now=cpu?()=>{
 const t=process.threadCpuUsage();
 return (t.user+t.system)/1000
}:()=>performance.now();
const rounds=verify?0:Number(process.argv[2]||3),filter=process.argv.slice(3).filter(k=>k!=='--verify'&&k!=='--cpu'&&k!=='--audit');
const active=name=>!filter.length||filter.includes(name);
const results=new Map();
// The verification pass is separate. Comparing all bodies inside a
// timing run would change allocation and garbage collection pressure.
const controls=new Map();
let checked=0,poses=0,local=0,diverged=0;
function compare(key,sim,c){
 const split=key.lastIndexOf(' '),scene=key.slice(0,split),tag=key.slice(split+1);
 let test=controls.get(scene);
 if(!test)controls.set(scene,test={tag,frames:[],at:0});
 const frame=new Float64Array(6+sim.bodies.length*8);
 frame.set([c.steps,c.hits,c.local,c.rows,c.pressures,sim.pbd.items.length]);
 let i=6;
 for(const b of sim.bodies){
  frame[i++]=b.position.x;frame[i++]=b.position.y;frame[i++]=b.angle;
  frame[i++]=b.velocity.x;frame[i++]=b.velocity.y;frame[i++]=b.angularVelocity;
  frame[i++]=+b.isSleeping;frame[i++]=b.parts.length
 }
 if(audit){
  assert(frame.every(Number.isFinite)&&!sim.engine.local);
  assert.equal(sim.engine.pairs.size,sim.engine.pairs.list.length);
  frame.pushed=!!c.pushed
 }
 if(test.tag===tag)test.frames.push(frame);
 else{
  const expected=test.frames[test.at++];
  if(audit&&(frame.pushed||expected.pushed)){
   local++;
   if(expected.length!==frame.length||frame.some((value,j)=>value!==expected[j]))diverged++
  }else{
   assert.deepEqual(frame,expected,scene+' step '+test.at);
   checked++;poses+=sim.bodies.length
  }
 }
}
let seed=100;
const random=Math.random;
Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
function record(key,time,sim,c,pass){
 if(verify){compare(key,sim,c);return}
 if(!pass)return;
 if(!results.has(key))results.set(key,[]);
 const g=sim.grab,p=g?.parts[0];
 const lag=p?Math.hypot(p.b.position.x-p.dx-g.x,p.b.position.y-p.dy-g.y):0;
 results.get(key).push([time,sim.bodies.length,c.steps,c.hits,c.local,c.saved,c.rows,lag,sim.pbd.items.length,c.pressures,c.tested,c.exact,c.cached,c.indexed,c.pruned])
}
function monitor(sim,chip){
 const c={};
 c.reset=()=>{c.steps=c.local=c.hits=c.saved=c.rows=c.pressures=c.tested=c.exact=c.cached=c.indexed=c.pruned=0};
 c.reset();
 const engine=sim.engine;
 (engine.events.afterUpdate??=[]).push(()=>{
  c.steps++;
  const w=engine.detector.contours;
  c.rows+=w.solver.rows;c.pressures+=w.solver.pressures;
  c.tested+=w.tested;c.exact+=w.exact;c.cached+=w.cached||0;
  c.indexed+=w.indexed||0;c.pruned+=w.pruned||0;
  const z=engine.local;
  if(z&&!z.join)c.saved+=z.slow.length;
  if(audit&&z?.push)c.pushed=true;
  const list=engine.detector.collisions;
  if(!chip)c.hits+=list.length;
  else for(const h of list){
   if(h.parentA===chip||h.parentB===chip)c.local++;
   else c.hits++
  }
 });
 return c
}
function suite(version){
 const {Sandbox:S,Shapes:A,RigidBodies:{Body},Contacts:{Sleeping}}=reference(version);
 const sample=scenes(S,A,{Body,Sleeping});
 let snap;
 function lane(mode,pass){
  if(!snap){
   seed=100;
   const src=sample.grid('metal');
   for(let i=0;i<40;i++)src.tick();
   snap=src.snapshot()
  }
  const s=new S(snap.w,snap.h,60);s.restore(structuredClone(snap));
  const b=s.bodies[0],edge=mode===3;
  const chip=A.create(s,'wood','rectangle',edge?
   {x:b.bounds.min.x-16,y:b.position.y-12,w:6,h:24}:{x:200,y:40,w:10,h:38},{seed:11});
  if(!edge)A.create(s,'iron','ellipse',{x:mode===0?305:224,y:mode===2?30:74,w:60,h:60},{seed:11});
  Body.setVelocity(chip,{x:edge?34:20,y:0});
  const c=monitor(s,chip),start=now();
  s.tick();
  record(['open','miss','hit','edge'][mode]+' '+version,now()-start,s,c,pass);
  assert.equal(c.local>0,mode>=2);
  if(edge)assert(chip.position.x<b.position.x)
 }
 function grid(name,pass){
  seed=100;
  const s=sample.grid(name),c=monitor(s);
  for(let i=1;i<=60;i++)s.tick();
  const b=s.bodies[0],at={...b.parts[b.parts.length>1?1:0].position};
  s.hold(b,at,[b],0);
  for(let i=1;i<=45;i++){
   const p={x:at.x+i*3,y:at.y-i*2};
   c.reset();const start=now();
   s.move(p,i*16);s.tick();
   record('grid-'+name+' '+version,now()-start,s,c,pass);
   assert.equal(s.bodies.length,96)
  }
  s.release(1000)
 }
 function mix(kind,raw,pass){
  seed=100;
  const s=specimens(S,A,Body,kind,raw),c=monitor(s);
  let move;
  for(let i=1;i<=360;i++){
   if(i===241){
    const b=s.add('cube',640,105);s.hold(b,b.position,[b],0);
    move=t=>s.move({x:640+400*Math.sin(t*.078),y:105+Math.min(t/25,1)*(720-94*Math.cos(t*.156))},t*1000/60)
   }
   c.reset();const start=now();
   if(move)move(i-240);
   s.tick();
   const time=now()-start;
   const phase=i<=12?'fall':i<=75?'impact':i<=140?'settle':i<=240?'late':'mix';
   record(phase+'-'+kind+(raw?'-whole ':'-cut ')+version,time,s,c,pass);
   assert(s.bodies.every(b=>Number.isFinite(b.position.x+b.position.y+b.angle+b.speed)))
  }
 }
 function stroke(name,air,pass){
  seed=100;
  const s=name==='cube'?new S(864,683,60):sample.grid(name);
  if(name==='cube'){
   s.gravity(9.81,0);
   for(let i=0;i<96;i++)s.add('cube',85+i%12*62,s.h-30.2-60.3*(i/12|0))
  }
  for(let i=0;i<120;i++)s.tick();
  const y0=Math.min(...s.bodies.map(b=>b.bounds.min.y))-57-(air?95:0);
  const b=s.add('cube',s.w*.13,y0),c=monitor(s);
  s.hold(b,b.position,[b],0);
  for(let i=1;i<=90;i++){
   const x=s.w*(.5-.37*Math.cos(i*.095)),y=y0+Math.min(1,i/11)*(68-8*Math.cos(i*.17));
   c.reset();const start=now();
   s.move({x,y},i*1000/60);s.tick();
   record((air?'air-':'stroke-')+name+' '+version,now()-start,s,c,pass);
   assert(s.bodies.every(b=>Number.isFinite(b.position.x+b.position.y+b.angle+b.speed)))
  }
 }
 return {lane,grid,mix,stroke}
}
function report(){
 const fmt=x=>x.toFixed(3);
 for(const [name,data] of results){
  const time=data.map(a=>a[0]).sort((a,b)=>a-b);
  const mean=k=>data.reduce((s,a)=>s+a[k],0)/data.length;
  console.log(name,data.length,...[time[Math.ceil(time.length*.5)-1],time[Math.ceil(time.length*.95)-1],
   mean(0),mean(1),Math.max(...data.map(x=>x[1])),mean(2),mean(3),mean(4),mean(5),mean(6),mean(7),
   Math.max(...data.map(x=>x[7])),mean(8),mean(9),
   Math.max(...data.map(x=>x[3])),Math.max(...data.map(x=>x[6])),
   mean(10),mean(11),mean(12),mean(13),mean(14)].map(fmt))
 }
 results.clear()
}
const runs=[suite(131),suite(132)];
if(!verify)console.log('scene version n median_ms p95_ms mean_ms mean_bodies peak_bodies steps hits chip_hits skipped_body_steps solved_rows lag peak_lag grains pressure_groups peak_hits peak_rows tested exact cached indexed pruned');
try{
 if(active('lane')){
  for(let i=0;i<(verify?1:20);i++){
   for(let h=0;h<4;h++)for(const r of runs)r.lane((i+h)%4,i>=4);
   runs.reverse()
  }
  report()
 }
 if(active('grid')){
  for(const name of ['iron','metal','wood','timber','stone','rock','ring','arc']){
   for(let i=0;i<=rounds;i++){
    for(const r of runs)r.grid(name,i);
    runs.reverse()
   }
   report()
  }
 }
 if(active('stroke')){
  for(const name of ['cube','wood','iron','stone','timber','metal','rock']){
   for(let i=0;i<=rounds;i++){
    for(const air of [true,false]){
     for(const r of runs)r.stroke(name,air,i)
    }
    runs.reverse()
   }
   report()
  }
 }
 if(active('mix')){
  for(const [kind,raw] of [['cube',true],['iron',true],['wood',true],['stone',true],['iron',false],['wood',false],['stone',false]]){
   for(let i=0;i<=rounds;i++){
    for(const r of runs)r.mix(kind,raw,i);
    runs.reverse()
   }
   report()
  }
 }
 if(verify){
  assert(checked>0);
  for(const test of controls.values())assert.equal(test.at,test.frames.length);
  console.log('Exact v131 / v132 checks',{checked,poses});
  if(audit)console.log('From first local push in each affected scene',{local,diverged})
 }
}finally{Math.random=random}
