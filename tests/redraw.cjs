'use strict';
// Run the two production paths on identical particles and compare the entire
// retained layer, including transparent pixels outside the composite bounds.
const assert=require('node:assert/strict'),fs=require('node:fs');
class Surface{
 constructor(w,h){this.pixels=new Uint32Array(w*h)}
 getContext(){return this}
 createImageData(w,h){return {width:w,height:h,data:new Uint8ClampedArray(w*h*4)}}
 putImageData(image,x,y,l=0,t=0,w=image.width,h=image.height){
  assert.ok(x+l>=0&&y+t>=0&&w>0&&h>0&&x+l+w<=this.width&&y+t+h<=this.height);
  const src=new Uint32Array(image.data.buffer);
  for(let row=t;row<t+h;row++){
   const k=row*image.width+l;
   this.pixels.set(src.subarray(k,k+w),(y+row)*this.width+x+l)
  }
  uploads++;area+=w*h
 }
}
const art=Function('OffscreenCanvas',fs.readFileSync(require.resolve('../art.js'),'utf8')+';return Art')(Surface);
const sim={w:797,h:429,size:60,t:0,grains:{items:[]},pbd:{items:[],revision:1},
 bodies:[],particles:[],rings:[],links:new Map,lab:{joints:[],queue:[]},balloons:[],water:{drops:[]}};
let zoom=1,area,uploads,frame,frames=0;
const ctx={
 getTransform:()=>({a:zoom}),clearRect(){frame=null},save(){},restore(){},beginPath(){},arc(){},fill(){},
 drawImage(canvas,...crop){frame={pixels:canvas.pixels,crop}}
};
function draw(){
 area=uploads=0;
 art.draw(ctx,sim);
 const result={area,uploads};
 if(sim.pbd.items.length<=420){assert.equal(frame,null);return result}
 const partial=frame;
 // Fresh layer for every baseline to catch trails from older frames.
 art.draw(ctx,{...sim,pbd:null,grains:{items:sim.pbd.items,revision:0}});
 assert.deepEqual(partial.crop,frame.crop);
 if(!Buffer.from(partial.pixels.buffer).equals(Buffer.from(frame.pixels.buffer))){
  const k=partial.pixels.findIndex((v,i)=>v!==frame.pixels[i]);
  assert.fail('Pixel mismatch on frame '+frames+' at index '+k)
 }
 frames++;
 return result
}
let seed=21;
const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
function grain(x,y){return {kind:'sand2',x,y,r:2.8+rand()*.7,shade:Math.floor(rand()*4),heat:0}}
const sand=sim.pbd,list=sand.items;
for(let i=0;i<3200;i++)list.push(grain(4+rand()*789,4+rand()*421));
const front=grain(128,192),back=grain(128,192);
front.shade=3;back.shade=1;list.push(back,front);
assert.equal(draw().uploads,1);
assert.equal(draw().uploads,0);
sand.revision++;front.x+=.25;
assert.equal(draw().uploads,0);
front.x=739;front.y=402;sand.revision+=4;
const sparse=draw();
assert.equal(sparse.uploads,2);
assert.ok(sparse.area<=5*64*64);
front.heat=.85;sand.revision++;
assert.ok(draw().area>0);
front.r=7;sand.revision++;draw();
// Paused erasing, compaction, then adding back to the original count.
list.splice(50,1);list.push(grain(30,46));draw();
list.splice(100,200);draw();
list.push(grain(0,0),grain(sim.w,sim.h));draw();
list.reverse();sand.revision++;draw();
for(const scale of [.5,.50001,2.1,1]){
 zoom=scale;draw();
 for(let k=0;k<12;k++){
  sand.revision+=3;
  for(let i=0;i<(k%4===0?list.length:20);i++){
   const p=list[i];p.x=rand()*sim.w;p.y=rand()*sim.h
  }
  draw()
 }
}
sim.w=939;sim.h=550;draw();
sand.items=list.slice(0,420);draw();
sand.items=list.slice(0,421);draw();
sand.items=[];draw();
sand.items=list.map(p=>grain(p.x,p.y));draw();
// A shrinking then expanding crop must not reveal stale edge pixels.
for(const p of sand.items){p.x=200+rand()*80;p.y=200+rand()*80}
sand.revision++;draw();
sand.items.push(grain(11,11),grain(925,540));draw();
console.log(frames,'pixel comparisons passed. Isolated move:',sparse.area,'pixels in',sparse.uploads,'uploads.');
