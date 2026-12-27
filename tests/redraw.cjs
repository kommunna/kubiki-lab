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
  const src=new Uint32Array(image.data.buffer,image.data.byteOffset,image.width*image.height);
  for(let row=t;row<t+h;row++){
   const k=row*image.width+l;
   this.pixels.set(src.subarray(k,k+w),(y+row)*this.width+x+l)
  }
  uploads++;area+=w*h
 }
}
class DirectImage{
 constructor(data,width,height){Object.assign(this,{data,width,height})}
}
function renderer(image,wasm){
 const source=fs.readFileSync(require.resolve('../art.js'),'utf8');
 return Function('OffscreenCanvas','ImageData','WebAssembly',source+';return Art')(Surface,image,wasm)
}
const art=renderer(DirectImage,WebAssembly);
const sim={w:797,h:429,size:60,t:0,grains:{items:[]},pbd:{items:[],revision:1,showParticles:true},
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
 const {items,showParticles}=sim.pbd;
 if(!items.length||showParticles&&items.length<=420){assert.equal(frame,null);return result}
 const partial=frame;
 // Compare the retained surface with a fresh reconstruction. Use a new
 // layer for the reference to detect stale pixels outside the crop.
 const fresh={items,revision:0,referenceSurface:true,coarse:sim.pbd.coarse};
 art.draw(ctx,showParticles?{...sim,pbd:null,grains:fresh}:{...sim,pbd:fresh});
 assert.deepEqual(partial.crop,frame.crop);
 if(!Buffer.from(partial.pixels.buffer).equals(Buffer.from(frame.pixels.buffer))){
  const k=partial.pixels.findIndex((v,i)=>v!==frame.pixels[i]);
  assert.fail('Pixel mismatch on frame '+frames+' at index '+k)
 }
 frame=partial;
 frames++;
 return result
}
function exercise(showParticles){
 let seed=21;
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 function grain(x,y){return {kind:'sand2',x,y,r:2.8+rand()*.7,shade:Math.floor(rand()*4),heat:0}}
 const sand=sim.pbd,list=sand.items;sand.showParticles=showParticles;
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
 assert.ok(sparse.area<=6*64*64);
 if(showParticles)front.heat=.85;else front.shade=0;sand.revision++;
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
 // Single grain and edits on either side of a tile boundary.
 if(!showParticles){
  sand.items=[grain(67,63)];draw();
  for(const x of [70,63,59,61,80,61,120,125,133,256,255]){
   sand.items.push(grain(x,64));draw()
  }
  for(let y=21;y<=312;y+=3){
   sand.items.push(grain(125,y));draw()
  }
  for(let y=35;y<265;y+=15){
   sand.items.splice(7,3);draw()
  }
 }
}
exercise(true);
sim.w=797;sim.h=429;sim.pbd={items:[],revision:1};
exercise(false);
// The interior of a regular bed must be continuous, textured, and a
// little darker than the upper edge. Keep a real empty channel open.
sim.w=420;sim.h=202;
const q=sim.pbd={items:[],revision:1};
for(let y=42;y<=174;y+=6)for(let x=14;x<=405;x+=6){
 if(x>=194&&x<=220)continue;
 q.items.push({kind:'sand2',x,y,r:3.1,shade:((x+y)/6|0)&3})
}
draw();
assert.equal(art.sandAccelerated(q),true);
const first=frame.pixels.slice();
let surface=0,interior=0;
const colors=new Set();
for(let x=24;x<180;x++){
 surface+=first[43*sim.w+x]>>8&255;
 interior+=first[115*sim.w+x]>>8&255;
 for(let y=54;y<166;y++){
  const pixel=first[y*sim.w+x];
  assert.equal(pixel>>>24,255);
  colors.add(pixel)
 }
}
assert.ok(colors.size>40&&surface>interior);
for(let y=35;y<180;y++)assert.equal(first[y*sim.w+208],0);
sim.t=999;q.revision++;
assert.equal(draw().uploads,0);
assert.deepEqual(frame.pixels,first);
q.items.push({kind:'sand2',x:342,y:28,r:3.1,shade:2});
draw();
for(let y=0;y<sim.h;y++){
 const start=y*sim.w;
 assert.deepEqual(frame.pixels.subarray(start,start+204),first.subarray(start,start+204))
}
// Test canvas implementations that need a separate pixel buffer, and
// hosts that cannot instantiate SIMD. Exercise full and sparse uploads.
const target=frame.pixels.slice();
for(const [image,wasm,accelerated] of [[undefined,WebAssembly,true],[DirectImage,undefined,false]]){
 const other=renderer(image,wasm);
 const pbd={items:q.items.slice(0,-1),revision:1};
 other.draw(ctx,{...sim,pbd});
 assert.equal(other.sandAccelerated(pbd),accelerated);
 assert.deepEqual(frame.pixels,first);
 pbd.items.push(q.items.at(-1));pbd.revision++;
 other.draw(ctx,{...sim,pbd});
 assert.deepEqual(frame.pixels,target)
}
// Fixed coordinates isolate changes caused by speed, direction and landing.
// The first and last images must be identical, including transparent pixels.
sim.w=512;sim.h=335;
const flying={kind:'sand2',x:192,y:128,r:3.47,shade:2,vx:0,vy:0,rest:false};
const moving=sim.pbd={items:[flying],revision:0};
function shoot(vx,vy){
 flying.vx=vx;flying.vy=vy;moving.revision++;
 const state={...flying};
 draw();
 assert.deepEqual(flying,state);
 assert.equal(moving.items.length,1);
 return frame.pixels.slice()
}
function radius(pixels){
 let result=0;
 for(let k=0;k<pixels.length;k++){
  if(pixels[k]>>>24)result=Math.max(result,Math.hypot(k%sim.w-flying.x,(k/sim.w|0)-flying.y))
 }
 return result
}
const landed=shoot(0,0),slow=shoot(0,2.4),fast=shoot(0,10);
assert.ok(radius(landed)<radius(slow)&&radius(slow)<radius(fast));
assert.equal(draw().uploads,0);
sim.t+=12;
assert.deepEqual(shoot(0,10),fast);
assert.ok(!Buffer.from(shoot(10,0).buffer).equals(Buffer.from(fast.buffer)));
assert.deepEqual(shoot(0,0),landed);
flying.rest=true;
assert.deepEqual(shoot(9,3),landed);
flying.rest=false;
const plain={items:[flying],revision:1,plainSurface:true};
art.draw(ctx,{...sim,pbd:plain});
assert.deepEqual(frame.pixels,landed);
// A compact sheet in flight should keep a continuous interior. Moving the
// neighbours away changes the appearance of an otherwise unchanged sample.
for(let y=74;y<184;y+=6)for(let x=138;x<252;x+=6){
 if(x!==192||y!==128)moving.items.push({...flying,x,y})
}
moving.revision++;draw();
const sheet=frame.pixels.slice();
for(let y=96;y<160;y++)for(let x=160;x<224;x++)assert.equal(sheet[y*sim.w+x]>>>24,255);
moving.items.splice(1);
assert.deepEqual(shoot(0,10),fast);
// At high zoom a single spray can cross three tile rows. Exercise sparse
// uploads, deletion, a change of heading and clipping against the canvas.
let seed=118;
const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
for(let i=0;i<110;i++)moving.items.push({...flying,x:rand()*sim.w,y:rand()*sim.h,r:2.8+rand()*.7,shade:i&3});
moving.items.push({...flying,x:0,y:0},{...flying,x:sim.w,y:sim.h});
for(const scale of [.65,1,2.91]){
 zoom=scale;
 for(let j=0;j<20;j++){
  const p=moving.items[j];
  p.x=j%2===0?j*14:sim.w-j;p.y=j%2===0?j*9:sim.h-j;
  p.vx=j%2===0?-8:7;p.vy=j%3===0?0:9;
  moving.revision++;draw()
 }
 moving.items.splice(2,3);moving.revision++;draw()
}
// A quality switch must invalidate even an otherwise unchanged revision.
zoom=1;draw();
const originalPixels=frame.pixels.slice();
sim.pbd.coarse=true;draw();
assert.ok(frame.pixels.length<originalPixels.length);
assert.equal(draw().uploads,0);
sim.pbd.coarse=false;draw();
assert.deepEqual(frame.pixels,originalPixels);
console.log(frames,'pixel comparisons passed. Continuous bed, stable texture, flight and landing.');

// Compare continuous surfaces, including cropped windows crossing tile
// boundaries, under SIMD and scalar rendering and after local erasure.
{
 const fallback=renderer(DirectImage,undefined),palettes=new Set();
 const read=(engine,bed,t=0)=>{
  const W=1090,H=500,screen=new Uint32Array(W*H);
  const c={...ctx,getTransform:()=>({a:1}),drawImage(canvas,l,t,w,h,dx,dy){
   for(let j=0;j<h;j++){
    const from=(j+t)*canvas.width+l;
    screen.set(canvas.pixels.subarray(from,from+w),(j+dy)*W+dx)
   }
  }};
  engine.draw(c,{...sim,t,w:W,h:H,pbd:bed});
  return screen
 };
 for(const kind of ['powder','ash','snow','future']){
  const bed={items:[],revision:2,mixed:true};
  for(let y=0;y<18;y++)for(let x=0;x<30;x++)
   bed.items.push({x:240+6*x,y:260+6*y,r:3.1,kind,shade:(x+y)%4,wetUntil:0,heat:0,fuse:Infinity});
  const base=read(art,bed);
  palettes.add(base[300*1090+289]);
  const tones=new Set();
  for(let y=275;y<344;y++)for(let x=252;x<392;x++){
   const px=base[y*1090+x];tones.add(px);
   assert.ok(px>>>24,'pore inside '+kind)
  }
  assert.ok(tones.size>20);
  assert.deepEqual(read(fallback,bed),base);
  if(kind==='powder'){
   for(const p of bed.items)p.wetUntil=3;
   bed.revision++;
   assert.notDeepEqual(read(art,bed,2),base);
   assert.deepEqual(read(art,bed,4),base)
  }
  for(const dx of [18,420,-275]){
   for(const p of bed.items)p.x+=dx;
   bed.items.splice(10,18);bed.revision++;
   assert.deepEqual(read(art,bed,4),read(fallback,{...bed},4))
  }
 }
 assert.equal(palettes.size,4)
}
console.log('OK: powder, wet powder, ash, snow, fallback grain finish and changing crop');
// Temperature should colour the material itself, with no extra disks.
// Cold, heating, moving and cooling states must match a fresh scalar pass.
{
 sim.w=448;sim.h=196;
 const scalar=renderer(DirectImage,undefined);
 let arcs=0;ctx.arc=()=>arcs++;
 for(const kind of ['ash','powder','sand']){
  const bed=sim.pbd={mixed:kind!=='sand',items:[],revision:1};
  for(let y=42;y<=150;y+=6)for(let x=28;x<=408;x+=6)
   bed.items.push({x,y,r:3.1,kind,shade:kind==='sand'?bed.items.length%4:0,wetUntil:0,heat:0,fuse:Infinity});
  const read=(engine=art,q=bed)=>{
   engine.draw(ctx,{...sim,pbd:q});
   return frame.pixels.slice()
  };
  const cold=read();
  if(kind==='sand'){
   // The reference is a mix of light and dark grains. Test the mean
   // over the bed instead of constraining a single quartz fleck.
   function mean(pixels){
    let r=0,g=0,b=0,n=0;
    for(const col of pixels)if(col>>>24===255){
     r+=col&255;g+=col>>8&255;b+=col>>16&255;n++
    }
    return [r/n,g/n,b/n]
   }
   const dry=mean(cold);
   const wet=mean(read(scalar,{...bed,items:bed.items.map(p=>({...p,moisture:.65}))}));
   console.log('Dry and damp RGB',dry.map(Math.round),wet.map(Math.round));
   assert.ok(dry.every((v,i)=>Math.abs(v-[199,161,114][i])<12));
   assert.ok(wet.every((v,i)=>v<dry[i]-12))
  }
  for(const center of [125,253,379]){
   bed.cooling=kind!=='powder';
   for(const p of bed.items){
    const dist=Math.hypot(p.x-center,p.y-96);
    if(kind==='powder')p.fuse=dist<38?.03:Infinity;
    else p.heat=Math.max(0,.82-dist/78)
   }
   bed.revision++;
   const hot=read();
   assert.deepEqual(hot,read(scalar,{...bed}));
   assert.notDeepEqual(hot,cold);
   for(let i=0;i<hot.length;i++)assert.equal(hot[i]>>>24,cold[i]>>>24);
   for(let x=center-12;x<=center+12;x++)assert((hot[96*448+x]&255)>215,kind)
  }
  for(const p of bed.items){p.heat=0;p.fuse=Infinity}
  bed.cooling=false;bed.revision++;
  assert.deepEqual(read(),cold)
 }
 assert.equal(arcs,0)
}
console.log('OK: beige sand and continuous heat, no glow outside material or after cooling');
