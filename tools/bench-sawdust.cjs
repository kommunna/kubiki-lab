'use strict';
// Run 'node tools/bench-sawdust.cjs' for a census in v138. Optional
// --paint times the archived renderer and needs @napi-rs/canvas.
const fs=require('node:fs'),reference=require('./reference.cjs');
const {create,dustView}=require('../tests/flame-scenes.js');
const paint=process.argv.includes('--paint');
const version=process.argv.includes('--new')?139:138;
const E=reference(version);
let view;
if(paint){
 const {Canvas,Path2D,ImageData}=require('@napi-rs/canvas');
 Object.assign(global,{OffscreenCanvas:Canvas,Path2D,ImageData});
 const file=fs.readFileSync(__dirname+'/../versions/v'+version+'/test.html','utf8');
 const source=Array.from(file.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]).find(src=>src.includes('const Art='));
 view=new Function('globalThis','const {Shapes,Fracture,Iron,Flex,Grains,Water,Lab,Surface}=globalThis;'+source+';return Art')(E)
}
function scene(key){
 if(key!=='pile')return create(E,key,true).s;
 const s=new E.Sandbox(1280,720,60);
 for(let i=0;i<12;i++)s.ignite(s.add('wood',470+i%6*62,690-Math.floor(i/6)*62,0,0,{seed:231+i}));
 for(let i=0;i<85;i++)s.tick();
 // Skip the long uniform interval. Leave the crack graph and contact
 // solver untouched. Time only the subsequent 200 real ticks.
 for(const b of s.bodies)for(const [id,t] of b.art.embers)b.art.embers.set(id,t+640);
 return s
}
function stats(r){
 r.sort((a,b)=>a-b);
 return [.5,.95].map(k=>+r[Math.ceil(r.length*k)-1].toFixed(2))
}
function run(key){
 const runs=[100,50,0].map(share=>({share,times:[],ctx:paint&&new OffscreenCanvas(1280,720).getContext('2d')}));
 let seed=175;Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const s=scene(key),counts={sawdust:0},steps=[];
 let bodies=0;
 for(let i=0;i<(key==='hit'?83:200);i++){
  const start=performance.now();s.tick();
  const elapsed=performance.now()-start;
  const n={};
  for(const p of s.particles)n[p.type]=(n[p.type]||0)+1;
  for(const p of s.ashFx)n['fx'+p.k]=(n['fx'+p.k]||0)+1;
  for(const name in n)counts[name]=Math.max(counts[name]||0,n[name]);
  bodies=Math.max(bodies,s.bodies.length);
  if(i<(key==='hit'?8:68))continue;
  steps.push(elapsed);
  if(paint)for(let j=0;j<3;j++){
   const {share,ctx,times}=runs[(j+i)%3];
   dustView(s,share,()=>{
    const now=performance.now();
    view.draw(ctx,s);ctx.getImageData(0,0,1,1);
    times.push(performance.now()-now)
   })
  }
 }
 console.log(JSON.stringify({version,key,bodies,counts,physics:stats(steps),draw:paint&&runs.map(r=>[r.share,stats(r.times)])}))
}
// Optional update-only control. Retire selected sawdust exactly once
// after the identical impact, never during the timed ticks.
function updateOnly(){
 const shares=[100,50,0],worlds=shares.map(()=>reference(version)),times=shares.map(()=>[]),count=[];
 const pose=s=>s.bodies.map(b=>[b.id,b.position.x,b.position.y,b.angle,b.mass]);
 const assert=require('node:assert/strict');
 for(let round=0;round<5;round++){
  const group=worlds.map((engine,j)=>{
   let seed=175;Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
   const s=create(engine,'hit').s;
   for(let i=0;i<5;i++)s.tick();
   let index=0;
   if(j)s.particles=s.particles.filter(p=>p.type!=='sawdust'||j===1&&index++%2===0);
   count[j]=s.particles.filter(p=>p.type==='sawdust').length;
   return s
  });
  for(let i=0;i<64;i++){
   for(let j=0;j<3;j++){
    const m=(round+i+j)%3,start=performance.now();
    group[m].tick();
    const ms=performance.now()-start;
    if(round&&i>=4)times[m].push(ms)
   }
   for(let j=1;j<3;j++)assert.deepEqual(pose(group[0]),pose(group[j]))
  }
 }
 console.log(JSON.stringify({version,count,ticks:times[0].length,physics:times.map(stats)}))
}
const random=Math.random;
try{
 if(process.argv.includes('--updates'))updateOnly();
 else for(const key of ['hit','many','pile'])run(key)
}finally{Math.random=random}
