'use strict';
// Differential test of the private scanline rasterizers. Use a trusted
// local v96 checkout. Compare exact membership and bounds after each edit,
// including near-empty spans and the case where both reject the contour.
const fs=require('node:fs'),assert=require('node:assert/strict');
const path=require('node:path');
if(!process.argv[2])throw Error('Supply a v96 checkout');
const src=fs.readFileSync(path.join(__dirname,'../shapes.js'),'utf8');
const ref=fs.readFileSync(path.resolve(process.argv[2],'shapes.js'),'utf8');
const lib=s=>Function('const stride=65536,key=(x,y)=>x+y*stride;'+s.slice(s.indexOf('function ironRows('),s.indexOf('function crackMotion('))+';return sampleMask')();
const sample=lib(src),prev=lib(ref);
let seed=12345678;
function rand(){seed=(seed*1664525+1013904223)>>>0;return seed/2**32}
let successes=0;
for(let i=0;i<100;i++){
 const m={};
 const r=rand()*25+4,s=rand()*30+4,R=rand()*.65;
 const n=Math.floor(rand()*20)+16;
 for(let k=0;k<32;k++){
  const ox=rand()*4-2,oy=rand()*4-2;
  const loops=(i%2?[1]:[1,R]).map(t=>Array.from({length:n},(_,j)=>{
   const a=2*Math.PI*j/n,d=1+rand()*.1;
   return [ox+Math.cos(a)*r*t*d,oy+Math.sin(a)*s*t*d]
  }))
  const area=Math.round(Math.PI*r*s*1.1*(i%2?1:1-R*R));
  const a=prev(loops,area),b=sample(loops,area,m);
  assert.equal(!!a,!!b);
  if(!a)continue;
  assert.deepEqual(b,a);m.cells=b;successes++;
  const yy=[...a].map(y=>Math.round(y/65536)),xx=[...a].map((x,i)=>x-yy[i]*65536);
  assert.deepEqual([m.left,m.top,m.right,m.bottom],[Math.min(...xx),Math.min(...yy),Math.max(...xx)+1,Math.max(...yy)+1])
 }
}
assert(successes>3100);
console.log(successes,'equivalent masks,',3200-successes,'rejected by both')
