'use strict';
// node --expose-gc tools/bench-frame.cjs ../v83 [--once] [--wet] [scenes...]
// Requires @napi-rs/canvas. Time one input, one fixed tick and one draw.
// The separate browser page measures the actual rAF schedule.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {Canvas,Path2D,ImageData}=require('@napi-rs/canvas');
global.Path2D=Path2D;
const Trial=require('../tests/avalanche.js'),Scene=require('../tests/frame-scene.js');
const [base,...flags]=process.argv.slice(2);
const scenes=flags.filter(x=>!x.startsWith('--'));
if(!scenes.length)scenes.push('lane','paddle','comb','wide','paddle+blocks','blocks');
const once=flags.includes('--once'),results=new Map();
const builds=[path.resolve(base),path.resolve(__dirname,'..')].map(dir=>{
 const read=f=>path.join(dir,f+'.js');
 const art=Function('OffscreenCanvas','Path2D','ImageData','Shapes','Matter',
  fs.readFileSync(read('art'),'utf8')+';return Art')(Canvas,Path2D,ImageData,require(read('shapes')),require(read('vendor/matter.min')));
 return {S:require(read('physics')),art,FrameBudget:require(read('meter'))}
});
const wet=flags.includes('--wet');
// --wet-both pairs the same moisture level in builds with wet contacts.
const both=flags.includes('--wet-both');
if(both)for(const build of builds)build.moisture=.6;
else if(wet)builds.push({...builds[1],moisture:.6});
function start(kind,{S,art,FrameBudget,moisture}){
 const scene=new Scene(S,Trial,kind);
 let k=0;
 while(scene.warm())assert.ok(++k<800);
 if(moisture)for(const p of scene.sim.pbd.items)scene.sim.pbd.setMoisture(p,moisture,scene.sim.t);
 scene.mount();
 return {scene,art,ctx:new Canvas(1280,720).getContext('2d'),samples:[],budget:typeof FrameBudget==='function'?new FrameBudget():null}
}
function step(t,f){
 const {scene,ctx,art,budget,samples}=t,s=scene.sim,q=s.pbd;
 budget?.apply(s);
 const begin=performance.now();
 scene.move(f);s.tick();
 const middle=performance.now();
 art.draw(ctx,s);
 const end=performance.now();
 budget?.sample(s,1,middle-begin,end-middle);
 scene.measure();
 assert.equal(q.items.length,scene.kind==='lane'?0:10000);
 for(const p of q.items)assert.ok(p.x>=0&&p.x<=s.w&&p.y>=0&&p.y<=s.h&&Number.isFinite(p.vx+p.vy));
 for(const b of s.bodies)assert.ok(Number.isFinite(b.position.x+b.position.y+b.angle+b.speed));
 if(f>=36)samples.push([middle-begin,end-middle,end-begin,!!q.coarse,!!q.relaxed,q.items.length?q.measureDensity(s).peak:0])
}
const pct=(a,p=.5)=>a.slice().sort((x,y)=>x-y)[Math.ceil(a.length*p)-1];
function report(t){
 const v=t.samples,sub=i=>v.map(r=>r[i]),mean=i=>sub(i).reduce((a,b)=>a+b,0)/v.length;
 return [pct(sub(0)),pct(sub(1)),pct(sub(2)),pct(sub(2),.95),mean(3)*100,mean(4)*100,mean(5),t.scene.maxTravel||0]
}
const fmt=a=>a.map(v=>v.toFixed(3)).join(' ');
async function run(){
console.log('physics draw sum p95 coarse% relaxed% meanPeak maxTravel | base then current, ms per step',both?'both 60%':wet?'then current 60%':'');
for(let rep=0;rep<(once?1:4);rep++)for(const kind of rep%2?scenes.slice().reverse():scenes){
 await new Promise(setImmediate);global.gc?.();
 const pair=builds.map(v=>start(kind,v));
 for(let f=0;f<(kind==='lane'?90:180);f++){
  for(let j=0;j<pair.length;j++)step(pair[(f+rep+j)%pair.length],f);
  // Release native backing stores between batches, outside all timers.
  if(!(f%30))await new Promise(setImmediate)
 }
 const row=pair.flatMap(report);
 for(const t of pair)t.ctx.canvas.width=1;
 pair.length=0;
 console.log(rep,kind,fmt(row));
 if(rep||once){
  if(!results.has(kind))results.set(kind,[]);
  results.get(kind).push(row)
 }
}
for(const [kind,rows] of results)console.log('total',kind,fmt(rows[0].map((_,i)=>pct(rows.map(r=>r[i])))))
}
run().catch(e=>{console.error(e);process.exitCode=1});
