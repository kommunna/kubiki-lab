// Run with Node 24. The three backends receive identical input.
import {readFileSync} from 'node:fs';
import {runInThisContext} from 'node:vm';
import assert from 'node:assert/strict';
const base=new URL('../',import.meta.url);
globalThis.sandStrategy='auto';

const html=readFileSync(new URL('index.html',base),'utf8');
for(const [,file] of html.matchAll(/<script src="(game\/[^"]+\.js)(?:\?[^"]*)?"/g)){
  if(file==='game/art.js')break;
  runInThisContext(readFileSync(new URL(file,base),'utf8'),{filename:file});
}
await import(new URL('game/port.js',base));
function reseed(seed){
  Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}
function init(sim,w,h,s){
  sim.clear();
  sim.resize(w,h,s);
  sim.gravity(9.81,0);
  sim.setFreeGrip(true);
  sim.paused=false;
}
const round=x=>+x.toFixed(3);
// Fixed trace, identical state and warm-up. Measure the same 84 contact steps.
// Timings are stage-inclusive, not added to the total.
function trace(mode){
 globalThis.sandWasm=mode;
 const sim=new Sandbox(1280,624,32);
 init(sim,1280,720,52);reseed(112005);
 for(let i=0;i<10000;i++)sim.pbd.put(sim,'sand',88+i%200*5.55,717-Math.floor(i/200)*5.55);
 for(let i=0;i<20;i++)sim.tick();
 const a=sim.add('cube',52*.53,720-52*1.6,0);
 sim.hold(a,{...a.position},[a],0,true);
 const e=sim.p2.world.sand,b=e.batch,w=b.kernel;
 const stats={step:[]};
 let measured=false;
 for(const [object,k] of [[e,'advanceGrains'],[e,'indexActive'],[b,'gather'],[w,'delta'],[w,'scan'],[w,'solve'],[b,'pressure'],[e,'commitGrains']]){
  const fn=object[k];stats[k]=[];
  object[k]=function(...args){
   const t=performance.now(),result=fn.apply(this,args);
   if(measured)stats[k].push(performance.now()-t);
   return result;
  };
 }
 const g=sim.p2.s.sand;
 let stamp=0,calls=0;
 for(let i=0;i<112;i++){
   const t=(i+1)*Math.PI/28;
   sim.move({x:640-635*Math.cos(t),y:716-26*Math.sin(t)**2},i*1000/60);
   measured=i>=28;
   const start=performance.now();sim.tick();
   if(measured)stats.step.push(performance.now()-start);
   calls+=w.calls;
   for(const a of [g.x,g.y,g.vx,g.vy]){
    const words=new Int32Array(a.buffer,a.byteOffset,2*g.size);
    for(const word of words)stamp=Math.imul(stamp^word,16777619);
   }
 }
 for(const [k,v] of Object.entries(stats)){
  if(!v.length)continue;
  v.sort((a,b)=>a-b);stats[k]=[v[v.length>>1],v[Math.ceil(v.length*.95)-1],v.reduce((a,b)=>a+b,0)/84].map(round)
 }
 console.log(JSON.stringify({mode,stamp,calls,label:w.label,status:w.status,stats}));
 return stamp;
}
const hashes=['0','1','simd'].map(trace);assert.equal(new Set(hashes).size,1);
