'use strict';
// Time the extra diagnostic layer over identical rendered poses. Use
// node tools/bench-metal.cjs with @napi-rs/canvas. Includes a readback
// to finish drawing. No UI, simulation time or browser FPS in the result.
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const {Canvas,Path2D,ImageData}=require('@napi-rs/canvas');
const S=require('../physics'),Shapes=require('../shapes'),Matter=require('../vendor/matter.min');
global.Path2D=Path2D;
const art=fs.readFileSync(path.join(__dirname,'../art.js'),'utf8');
const Art=Function('OffscreenCanvas','Path2D','ImageData','Shapes','Matter',art+';return Art')(Canvas,Path2D,ImageData,Shapes,Matter);
const p=(x,y)=>({x,y});
function setup(){
 const sim=new S(900,620,60),A=sim.shapes;
 sim.gravity(0,0);
 const b=A.create(sim,'iron','ring',{x:350,y:200,w:200,h:200});
 const g=A.bendHandle(sim,b,p(450,207)),ctx=new Canvas(900,620).getContext('2d');
 return {sim,b,g,ctx}
}
function bench(cached){
 const names=['plain','stress','fatigue'],samples=names.map(()=>[]),scenes=names.map(setup);
 for(let index=0;index<126;index++){
  const step=Math.min(56,index<56?index+1:cached?56:42+index%14);
  for(let j=0;j<3;j++){
   const k=(j+index)%3;
   if(!cached&&index>=56&&step===42)scenes[k]=setup();
   const {sim,b,g,ctx}=scenes[k],A=sim.shapes;
   for(let f=(scenes[k].step||0)+1;f<=step;f++){
    A.pullHandle(sim,g,p(450,207+f));assert(!A.stepBeam(sim,b,g.r,g))
   }
   scenes[k].step=step;
   const overlay=k?{mode:names[k],peak:0}:null;
   const t=performance.now();
   Art.draw(ctx,sim,null,overlay);ctx.getImageData(450,250,1,1);
   if(index>=56){
    samples[k].push(performance.now()-t);
    if(k)assert(overlay.peak>0)
   }
  }
 }
 for(const [k,values] of samples.entries()){
  values.sort((a,b)=>a-b);
  console.log(cached?'held':'moving',names[k],values.length,'median',values[35].toFixed(3),'p95',values[66].toFixed(3))
 }
}
bench(true);bench(false)
