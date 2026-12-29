'use strict';
// Assertions on the actual colour pass, not just the ignition flags.
const assert=require('node:assert/strict'),fs=require('node:fs');
const {create,step,dustView}=require('./flame-scenes.js');
const game={Sandbox:require('../physics'),Shapes:require('../shapes'),RigidBodies:require('../bodies')};
const old=require('../tools/reference.cjs')(138);
const scripts=Array.from(fs.readFileSync('versions/v138/test.html','utf8').matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
const ctx={save(){},restore(){},drawImage(){},putImageData(img,x,y,i,j,w,h){
 assert(w+i<=img.width&&h+j<=img.height)
},createImageData(width,height){return {width,height,data:new Uint8ClampedArray(width*height*4)}}};
class Canvas {getContext(){return ctx}}
function painter(code,E=game,phone=false){
 const src=code.replace('return {badge,draw,range','return {firelight,flames,badge,draw,range');
 const view=new Function('Shapes','OffscreenCanvas','matchMedia',src+';return Art')(E.Shapes,Canvas,()=>({matches:phone}));
 return s=>{
  const r=Math.random;
  Math.random=()=>{throw Error('Unexpected game RNG call')};
  try{view.firelight(ctx,s.particles,s.size,s.t,s)}finally{Math.random=r}
  return view.flames.get(s)
 }
}
const code=fs.readFileSync(require.resolve('../art.js'),'utf8'),render=painter(code),previous=painter(scripts[19],old);
function advance(test,n,paint=render){
 let f;
 while(n--){step(test);f=paint(test.s)}
 return f
}
function band(f,x,y,d){
 const v=f.light||f.prev;
 let sum=0,count=0;
 for(let j=Math.round((y-d)/f.step+.5);j<=Math.round((y+d)/f.step+.5);j++)
  for(let i=Math.round((x-d)/f.step+.5);i<=Math.round((x+d)/f.step+.5);i++){
   sum+=v[j*f.W+i];count++
  }
 return sum/count
}
let seed=175;
const rand=Math.random;
Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
try{
 const one=create(game,'one',true),{s}=one;
 let hot=0,edge=0,foot=0,prior=0,f,prev;
 for(let i=1;i<=128;i++){
  step(one);
  f=render(s);prev=previous(s);
  if(i<=68)continue;
  hot+=band(f,640,686,9);edge+=band(f,609,686,3);foot+=band(f,640,709,6);
  prior+=band(prev,640,709,6)
 }
 console.log('Mean centre, edge, bottom and v138 bottom',...[hot,edge,foot,prior].map(v=>(v/60).toFixed(3)));
 assert(hot>edge*1.1&&foot>prior+12&&foot>20);
 assert(f.unit*2>prev.unit*4&&f.w<=f.pitch&&f.h<=f.rows);
 assert(f.pitch*f.rows<f.W*f.H,'single fire must use a cropped canvas');
 for(let y=0;y<f.h;y++)assert.equal(f.rgba[y*f.pitch+f.w],0,'stale colour outside active crop');
 const saved=f.rgba.slice();
 s.paused=true;advance(one,7);assert.deepEqual(f.rgba,saved);
 s.clear();assert(!render(s)?.on);
 seed=175;
 const smoke=create(game,'smoke');const wood=smoke.objects[0];
 let peak=0,puffs=0;
 for(let i=0;i<270;i++){
  f=advance(smoke,1);const o=wood.art;
  assert(!o.fire&&!o.embers?.size&&!o.charred?.size);
  peak=Math.max(peak,o.heat);puffs=Math.max(puffs,f?.puffCount||0);
  if(i===90){
   assert(!smoke.s.particles.some(p=>p.type==='flame'));
   assert(f.light.some(v=>v<-.02)&&!f.light.some(v=>v>0));
   assert(f.prev.every(v=>v===0),'smoke must not provide heat');
   assert(band(f,270,173,23)<-.006)
  }
 }
 assert(!f.on&&puffs>0&&puffs<=96*7&&peak<.62&&peak>.35);
 const crowd=create(game,'many',true),phone=painter(code,game,true);
 let changed=false,priorField;
 for(let i=0;i<90;i++){
  f=advance(crowd,1,phone);
  if(priorField&&priorField!==f){
   assert(f.on&&f.prev.some(v=>v>.1));changed=true
  }
  priorField=f
 }
 assert(changed&&f.busy&&f.W*f.H<32000&&f.w<=2*f.W);
 assert(!crowd.s.particles.some(p=>p.type==='sawdust'));
 const hit=create(game,'hit');for(let i=0;i<5;i++)step(hit);
 const orig=hit.s.particles,ns=[];
 for(const percent of [100,50,0]){
  dustView(hit.s,percent,()=>{
   ns.push(hit.s.particles.filter(p=>p.type==='sawdust').length);
   assert.deepEqual(hit.s.particles.filter(p=>p.type!=='sawdust'),orig.filter(p=>p.type!=='sawdust'))
  });
  assert.equal(hit.s.particles,orig)
 }
 assert(ns[0]>300&&ns[1]===Math.ceil(ns[0]/2)&&ns[2]===0);
 console.log('Heat without ignition',peak,'puff peak',puffs/7,'dust',ns);
 console.log('OK: face, smoke, pause, guard pixels, adaptive field and reversible dust filter')
}finally{Math.random=rand}
