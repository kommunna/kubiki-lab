'use strict';
// Same simulation state on both renderers, including the first four cold pairs.
const {create}=require('./grains151.cjs'),V=require('./variant.cjs'),assert=require('node:assert/strict');
const [scene='fire',repeat='1']=process.argv.slice(2),fire=scene==='fire',world=create(150,scene);
function view(v){
 const stats={};
 const E=V.engine(v,{stats,probe(src){
  return src.replace('return {badge,draw,range','return {drawMixture,grains,badge,draw,range')
   .replace('  if(kernel)shadePacked(layer,regions);',`
   const z=globalThis.__K144.stats,stamp=performance.now();
   z.prep+=stamp-z.start;z.rects+=regions.length;
   for(const a of regions)z.area+=(a.r-a.l)*(a.d-a.t);
   z.shift=rows.shiftY||6;
   if(kernel)shadePacked(layer,regions);`)
   .replace('  if(full)uploadRegion(layer,x0',`  const shadeTime=performance.now();z.shade+=shadeTime-stamp;
  if(full)uploadRegion(layer,x0`)
   .replace('uploadSand(layer,l,t,r-l,d-t)','uploadSand(layer,l,t,r-l,d-t);z.upload+=performance.now()-shadeTime')
   .replace(' repaintSand(layer,rows,grains,left,top,right,bottom,device);',' repaintSand(layer,rows,grains,left,top,right,bottom,device);globalThis.__K144.stats.start=performance.now();')
 }});
 const canvas=new V.Canvas(1280,720),ctx=canvas.getContext('2d');
 return function({q,s},i,full=false){
  ctx.resetTransform();ctx.clearRect(0,0,1280,720);
  Object.assign(stats,{start:performance.now(),prep:0,rects:0,shade:0,area:0,upload:0,shift:0});
  const t=stats.start;
  if(full){
   if(i===2100){ctx.translate(-320,-170);ctx.scale(1.25,1.25)}
   E.Art.draw(ctx,s,null,null)
  }else if(q.mixed)E.Art.drawMixture(ctx,s,q,null);
  else E.Art.grains(ctx,s,q,q.items,null);
  const ms=performance.now()-t;
  return {data:Buffer.from(ctx.getImageData(0,0,1280,720).data.buffer),r:{i,v,ms,...stats,start:undefined}}
 }
}
const pairs=Array.from({length:+repeat},()=>[view(150),view(151)]),full=[view(150),view(151)];
const rows=[],frames=[];
for(let i=0;i<=(fire?2298:187);i++){
 world.advance(i);
 if(fire?i<1860||i%3:i<86)continue;
 for(let j=0;j<pairs.length;j++){
  const p=pairs[j],k=(i+j)%2,a=p[k](world,i),b=p[1-k](world,i);
  if(!a.data.equals(b.data)){
   let diff=0,first;
   for(let n=0;n<a.data.length;n+=4)if(a.data.readUInt32LE(n)!==b.data.readUInt32LE(n)){diff++;first??=[n/4%1280,n/5120|0]}
   throw Error(JSON.stringify({i,j,diff,first,stats:[a.r,b.r]}))
  }
  rows.push([j,a.r,b.r])
 }
 if(fire&&[1860,1965,2085,2100,2145,2280].includes(i)){
  const [a,b]=full.map(draw=>draw(world,i,true));
  assert(a.data.equals(b.data),'frame '+i);frames.push(i)
 }
}
console.log(JSON.stringify({scene,frames,rows}))
