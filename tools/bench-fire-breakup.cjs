'use strict';
// node tools/bench-fire-breakup.cjs [--paint] [--rounds=3] [--versions=142,143] [--profile]
// Each archived game gets its own bodies, clock, contacts and RNG sequence.
// --paint uses @napi-rs/canvas and waits for a pixel readback on every frame.
const fs=require('node:fs'),reference=require('./reference.cjs');
const paint=process.argv.includes('--paint');
const rounds=Number(process.argv.find(arg=>arg.startsWith('--rounds='))?.split('=')[1]||3);
const ticks=Number(process.argv.find(arg=>arg.startsWith('--ticks='))?.split('=')[1]||2650);
const random=Math.random;
const versions=(process.argv.find(arg=>arg.startsWith('--versions='))?.split('=')[1]||'139,140').split(',').map(Number);
const profile=process.argv.includes('--profile');
function watch(r,obj,key,field){
 const fn=obj[key];
 obj[key]=function(...args){
  const start=performance.now();
  try{return fn.apply(this,args)}finally{r.cost[field]+=performance.now()-start}
 }
}
function engine(v){
 const E=reference(v);
 if(paint){
  const {Canvas,Path2D,ImageData}=require('@napi-rs/canvas');
  Object.assign(global,{OffscreenCanvas:Canvas,Path2D,ImageData});
  const html=fs.readFileSync(__dirname+'/../versions/v'+v+'/test.html','utf8');
  const code=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]).find(src=>src.includes('const Art='));
  E.art=new Function('globalThis','const {Shapes,Fracture,Iron,Flex,Grains,Water,Lab,Surface}=globalThis;'+code+';return Art')(E)
 }
 const result={E,v,all:[],splits:[],burn:[],draw:[],clean:[],passes:[],cost:{},
  splitCost:[],spread:[],heat:[],motion:[]};
 if(profile){
  watch(result,E.Shapes,'burn','burn');
  watch(result,E.Shapes.Ash,'advance','breakup');
  watch(result,E.Sandbox.prototype,'integrate','motion')
 }
 return result
}
function bench(r,record){
 let z=175;
 Math.random=()=>((z=Math.imul(z,1664525)+1013904223>>>0)/4294967296);
 const {E}=r,s=new E.Sandbox(960,600,60);
 const c=paint&&new OffscreenCanvas(s.w,s.h).getContext('2d');
 for(const x of [40,520])s.ignite(E.Shapes.create(s,'wood','rectangle',{x,y:359,w:360,h:240},{seed:349}));
 let cuts=0,peak=0,empty=0;
 for(let i=0;i<ticks;i++){
  if(profile)r.cost.burn=r.cost.breakup=r.cost.motion=0;
  const t=performance.now();
  s.tick();
  const a=performance.now();
  if(paint){E.art.draw(c,s);c.getImageData(0,0,1,1)}
  const b=performance.now();
  peak=Math.max(peak,s.bodies.length);cuts+=s.coalCuts;
  if(!s.bodies.length&&!empty)empty=i+1;
  if(!record)continue;
  if(profile){
   if(i<90&&r.cost.burn)r.spread.push(r.cost.burn);
   if(i>=90&&i<1920){
    if(s.coalCuts)r.splitCost.push(r.cost.breakup);
    if(r.cost.burn)r.heat.push(r.cost.burn);
    r.motion.push(r.cost.motion)
   }
  }
  if(i>=1920){r.clean.push(b-t);continue}
  if(i<90)continue;
  r.all.push(b-t);r.draw.push(b-a);
  if(s.coalCuts)r.splits.push(b-t);else r.burn.push(a-t)
 }
 if(record)r.passes.push({cuts,peak,bodies:s.bodies.length,grains:s.pbd.items.length,empty})
}
function stats(seq){
 if(!seq.length)return;
 seq.sort((a,b)=>a-b);
 const vals=[seq.reduce((a,b)=>a+b)/seq.length,...[.50,.95,.99,1].map(q=>seq[Math.ceil(q*seq.length)-1])];
 return [seq.length,...vals.map(v=>+v.toFixed(3))]
}
try{
 const results=versions.map(engine);
 for(let i=0;i<rounds;i++){
  for(const r of results){
   bench(r,true);
   console.log(i+1,r.v,r.passes.at(-1))
  }
  results.reverse()
 }
 for(const r of results){
  console.log(r.v,paint?'tick + canvas':'tick','n mean p50 p95 p99 max (ms)');
  if(profile)for(const k of ['spread','heat','motion','splitCost'])console.log(k,stats(r[k]));
  for(const k of ['all','splits','burn','draw','clean'])if(k!=='draw'||paint)console.log(k,stats(r[k]))
 }
}finally{Math.random=random}
