'use strict';
// Run with Node. Optional --paint requires @napi-rs/canvas for offscreen
// drawing. No package is required by the game or the simulation benchmark.
const fs=require('node:fs'),assert=require('node:assert/strict');
const paint=process.argv.includes('--paint');
if(paint){
 const {Canvas,Path2D,ImageData}=require('@napi-rs/canvas');
 Object.assign(global,{OffscreenCanvas:Canvas,Path2D,ImageData})
}
function runtime(v){
 const html=fs.readFileSync(__dirname+'/../versions/v'+v+'/test.html','utf8');
 const code=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
 assert(code[18].includes('class Sandbox')&&code[19].includes('const Art='));
 const scope={};
 const art=paint?'const {Shapes,Fracture,Iron,Flex,Grains,Water,Lab}=globalThis;\n'+code[19]+'\nglobalThis.Art=Art;':'';
 new Function('globalThis','require','module','exports','define',code.slice(0,19).join('\n;\n')+'\n;'+art).call(scope,scope);
 return scope
}
function trial({Sandbox,Art}){
 let seed=175;Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const s=new Sandbox(1920,300,60),ctx=paint&&new OffscreenCanvas(s.w,s.h).getContext('2d');
 for(let i=0;i<24;i++){
  const b=s.add('wood',40+i*80,270);
  s.shapes.initWood(b,123+i);s.ignite(b)
 }
 const hot=[],cold=[],step=[];
 function draw(samples){
  if(!paint)return;
  const start=performance.now();
  Art.draw(ctx,s);ctx.getImageData(0,0,1,1);
  samples.push(performance.now()-start)
 }
 for(let t=0;t<80;t++){
  const start=performance.now();s.tick();
  step.push(performance.now()-start);
  draw(hot)
 }
 for(const b of s.bodies){
  const x=b.position.x;
  for(let i=-27;i<=28;i+=10)for(let y=243;y<=300;y+=10)s.shapes.wetFuel(s,b,{x:x+i,y})
 }
 for(let i=0;i<660;i++)s.tick();
 assert.equal(s.bodies.length,24);
 assert(s.bodies.every(b=>!b.art.fire&&!b.art.damp?.size));
 draw([]);
 if(paint)for(let k=0;k<80;k++)draw(cold);
 return {step,hot,cold}
}
const original=Math.random;
try{
 const versions=[133,134],engines=versions.map(runtime),data=[[],[]];
 for(const runtime of engines)trial(runtime);
 for(const i of [0,1,1,0,0,1,1,0])data[i].push(trial(engines[i]));
 for(const [i,v] of versions.entries())for(const metric of paint?['step','hot','cold']:['step']){
  const times=data[i].flatMap(a=>a[metric]).sort((a,b)=>a-b);
  console.log(v,metric,'median / p95 ms',...[.5,.95].map(q=>times[Math.ceil(q*times.length)-1].toFixed(3)))
 }
}finally{Math.random=original}
