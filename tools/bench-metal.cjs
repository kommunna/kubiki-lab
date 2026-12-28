'use strict';
// Time the extra diagnostic layer over identical rendered poses. Use
// node tools/bench-metal.cjs [../base96] with @napi-rs/canvas. Includes a readback
// to finish drawing. No UI, simulation time or browser FPS in the result.
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const {Canvas,Path2D,ImageData}=require('@napi-rs/canvas');
global.Path2D=Path2D;
const roots=[path.resolve(__dirname,'..')];
if(process.argv[2])roots.unshift(path.resolve(process.argv[2]));
const versions=roots.map(base=>{
 const S=require(base+'/physics'),Shapes=require(base+'/shapes'),Matter=require(base+'/vendor/matter.min');
 const art=fs.readFileSync(path.join(base,'art.js'),'utf8');
 const Art=Function('OffscreenCanvas','Path2D','ImageData','Shapes','Matter',art+';return Art')(Canvas,Path2D,ImageData,Shapes,Matter);
 return {S,Art}
});
const p=(x,y)=>({x,y});
function setup({S}){
 const sim=new S(900,620,60),A=sim.shapes;
 sim.gravity(0,0);
 const b=A.create(sim,'iron','ring',{x:350,y:200,w:200,h:200});
 const g=A.bendHandle(sim,b,p(450,207)),ctx=new Canvas(900,620).getContext('2d');
 return {sim,b,g,ctx}
}
function bench(cached){
 const names=['plain','stress','fatigue'];
 const data=versions.map(v=>({samples:names.map(()=>[]),scenes:names.map(()=>setup(v))}));
 for(let index=0;index<126;index++){
  const step=Math.min(56,index<56?index+1:cached?56:42+index%14);
  for(let j=0;j<3;j++)for(let m=0;m<versions.length;m++){
   const id=(m+index)%versions.length,{samples,scenes}=data[id],version=versions[id];
   const k=(j+index)%3;
   if(!cached&&index>=56&&step===42)scenes[k]=setup(version);
   const {sim,b,g,ctx}=scenes[k],A=sim.shapes;
   for(let f=(scenes[k].step||0)+1;f<=step;f++){
    A.pullHandle(sim,g,p(450,207+f));assert(!A.stepBeam(sim,b,g.r,g))
   }
   scenes[k].step=step;
   const overlay=k?{mode:names[k],peak:0}:null;
   const t=performance.now();
   version.Art.draw(ctx,sim,null,overlay);ctx.getImageData(450,250,1,1);
   if(index>=56){
    samples[k].push(performance.now()-t);
    if(k)assert(overlay.peak>0)
   }
  }
 }
 for(const [id,{samples}] of data.entries())for(const [k,values] of samples.entries()){
  values.sort((a,b)=>a-b);
  console.log(...(versions.length>1?[id?'current':'base']:[]),cached?'held':'moving',names[k],values.length,'median',values[35].toFixed(3),'p95',values[66].toFixed(3))
 }
}
bench(true);bench(false)
