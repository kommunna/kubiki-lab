'use strict';
// Optional headless renderer for the two published pages. Requires
// @napi-rs/canvas only for this benchmark. The browser has its own canvas.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {Canvas,Path2D,ImageData}=require('@napi-rs/canvas');
Object.assign(global,{Path2D,ImageData,OffscreenCanvas:Canvas});
const reference=require('./reference.cjs'),scenes=require('../tests/contour-scene');
const names=['cube','wood','timber','iron','metal','stone','rock','ring','arc'];
const seed=100;
let random=seed;
const original=Math.random;
Math.random=()=>((random=Math.imul(random,1664525)+1013904223>>>0)/4294967296);
function suite(id){
 const api=reference(id);
 const scripts=Array.from(fs.readFileSync(__dirname+'/../versions/v'+id+'/test.html','utf8')
  .matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
 const art=scripts.find(s=>s.includes('const Art='));
 const meter=scripts.find(s=>s.includes('class FrameMeter'));
 const {Art,FrameMeter}=new Function('api','const {Shapes,Fracture,Iron,Flex,Grains,Water,Lab}=api;\n'+
  art+'\n;'+meter+'\n;return {Art,FrameMeter}')(api);
 const {Sandbox:S,Shapes:A,RigidBodies:{Body},Contacts:{Sleeping}}=api;
 const {grid}=scenes(S,A,{Body,Sleeping});
 function build(name,n=96){
  random=seed;
  if(name!=='cube')return grid(name,'pile',n);
  const s=new S(12*62+120,Math.ceil(n/12*60.3)+200,60);
  s.gravity(9.81,0);
  for(let i=0;i<n;i++)s.add('cube',85+(i%12)*62,s.h-30.2-60.3*(i/12|0));
  return s
 }
 function painter(name){
  const s=build(name),ctx=new Canvas(Math.ceil(s.w),Math.ceil(s.h)).getContext('2d');
  const clock=Object.assign(Object.create(FrameMeter.prototype),{data:[],limit:150,snapshot:true});
  const times=[],sync=[];
  return {id,times,sync,run(sample){
   clock.start(performance.now(),s);
   const t=performance.now();ctx.setTransform(1,0,0,1,0,0);Art.draw(ctx,s);clock.end(s,t,ctx,1);
   ctx.getImageData(0,0,1,1);
   if(sample){times.push(clock.pending.draw);sync.push(performance.now()-t)}
  }}
 }
 function picture(name,angle,zoom){
  const s=build(name,1),b=s.bodies[0];
  Body.setPosition(b,{x:190,y:184});Body.setAngle(b,angle);
  const ctx=new Canvas(380,368).getContext('2d');
  ctx.translate(190,184);ctx.scale(zoom,zoom);ctx.translate(-190,-184);
  Art.draw(ctx,s);Art.draw(ctx,s);Art.draw(ctx,s);
  return ctx.getImageData(0,0,380,368).data
 }
 return {painter,picture}
}
function stat(values,q=.5){
 const sorted=values.slice().sort((a,b)=>a-b);
 return sorted[Math.ceil(sorted.length*q)-1].toFixed(3)
}
function verify(pair){
 for(const name of ['metal','arc','rock','timber','ring']){
  for(const [angle,zoom] of [[0,1],[.72,1],[-1.2,1.8],[.37,3]]){
   const [u,v]=pair.map(p=>p.picture(name,angle,zoom));
   let mass=0,diff=0,area=0,missing=0;
   for(let i=0;i<u.length;i+=4){
    const x=u[i+3]/255,y=v[i+3]/255;
    mass+=x;area+=y;
    if(x>.95&&y<.05)missing++;
    for(let j=0;j<3;j++)diff+=Math.abs(x*u[i+j]-y*v[i+j])
   }
   const delta=diff/(3*255*mass);
   console.log(name,angle,zoom,(area/mass).toFixed(4),delta.toFixed(4),missing);
   assert(mass>100&&Math.abs(area/mass-1)<.035&&delta<.065&&missing<5,'check '+name+' at '+zoom)
  }
 }
}
try{
 const pair=[suite(128),suite(129)];
 if(process.argv.includes('--verify'))verify(pair);
 else{
  console.log('shape version draw_ms p95_ms flush_ms');
  for(const name of process.argv.length>2?process.argv.slice(2):names){
   const painters=pair.map(s=>s.painter(name));
   for(let i=0;i<57;i++){
    for(const p of painters)p.run(i>=12);
    painters.reverse()
   }
   for(const p of painters)console.log(name,p.id,stat(p.times),stat(p.times,.95),stat(p.sync))
  }
 }
}finally{Math.random=original}
