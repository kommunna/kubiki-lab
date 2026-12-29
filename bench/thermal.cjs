'use strict';
// Run with Node 24 and @napi-rs/canvas 0.1.100. Only the benchmark reads pixels.
const {setup,engine,steer,controller,counts,Canvas}=require('./variant.cjs');
const assert=require('node:assert/strict');
const versions=[145,146],starts=[1056,1585,1916],N=10;
const originalRandom=Math.random;
const E=engine(145),warm=setup(E),ctrl=controller(warm);
for(let i=0;i<245;i++){steer(warm,i,ctrl);warm.tick()}
const s=setup(E),undo=[],motion=controller(s,{
 start(b,p,t){undo.push(s.snapshot());s.hold(b,p,[b],t)}
});
const renderers=versions.map(v=>({v,art:engine(v).Art,c:new Canvas(1280,720).getContext('2d')}));
const median=a=>{a.sort((x,y)=>x-y);return (a[4]+a[5])/2};
function pair(i,scale=1){
 const pixels=[],ms={};
 for(let k=0;k<2;k++){
  const {v,art,c}=renderers[(i+k)%2];
  c.reset();
  if(scale!==1)c.setTransform(scale,0,0,scale,640*(1-scale),360*(1-scale));
  const t=performance.now();art.draw(c,s);c.getImageData(0,0,1,1);
  ms[v]=performance.now()-t;
  pixels.push(c.getImageData(0,0,1280,720).data)
 }
 const [a,b]=pixels;
 assert(Buffer.from(a.buffer,a.byteOffset,a.byteLength).equals(Buffer.from(b.buffer,b.byteOffset,b.byteLength)),
  'RGBA mismatch at '+i+' scale '+scale);
 return ms
}
console.log(process.version,require('@napi-rs/canvas/package.json').version);
let window=[];
for(let i=0;i<starts.at(-1)+N;i++){
 steer(s,i,motion);s.tick();
 const at=starts.find(t=>i>=t-5&&i<t+N);
 if(!at)continue;
 const ms=pair(i);
 if(i>=at)window.push(ms);
 if(i===at+N-1){
  const [a,b]=versions.map(v=>median(window.map(r=>r[v])));
  console.log(at,i,counts(s).n,a.toFixed(2),b.toFixed(2),((b/a-1)*100).toFixed(1)+'%',
   window.filter(r=>r[146]<r[145]).length+'/'+N);
  if(process.argv.includes('--rows'))console.log(JSON.stringify(window));
  window=[];global.gc?.()
 }
}
pair(1926,.5);pair(1927,2);
Math.random=originalRandom;
console.log('All RGBA checks passed');
