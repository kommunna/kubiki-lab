'use strict';
// Differential test of the private scanline rasterizers. Use a trusted
// local v97 checkout. Compare exact membership and bounds after each edit,
// including near-empty spans and the case where both reject the contour.
const fs=require('node:fs'),assert=require('node:assert/strict');
const path=require('node:path');
if(!process.argv[2])throw Error('Supply a v97 checkout');
const src=fs.readFileSync(path.join(__dirname,'../shapes.js'),'utf8');
const ref=fs.readFileSync(path.resolve(process.argv[2],'shapes.js'),'utf8');
const lib=s=>Function('const stride=65536,key=(x,y)=>x+y*stride,Y=id=>Math.round(id/stride);'+
 s.slice(s.indexOf('function ironRows('),s.indexOf('function crackMotion('))+
 ';return {sampleMask,ironRows,cutMask:typeof cutMask==="function"&&cutMask,splitMask:typeof splitMask==="function"&&splitMask}')();
const {sampleMask:sample,splitMask,cutMask}=lib(src),{sampleMask:prev,ironRows}=lib(ref);
function compareSplit(loops,area,first,full){
 const mask=cutMask(loops,area);
 assert.equal(mask.size,full.size);
 const rows=ironRows(first),groups=[[],[]];
 for(const k of full){
  const y=Math.round(k/65536),x=k-y*65536+.5;
  let inside=false;
  for(const edge of rows.get(y)||[])if(x<edge)inside=!inside;
  groups[inside?0:1].push(k);
  assert(mask.has(k));
  assert.equal(mask.has(k-1),full.has(k-1))
 }
 const pieces=splitMask(mask,first);
 for(const [i,p] of pieces.entries()){
  assert.deepEqual([...p.cells],groups[i]);
  if(!p.cells.size)continue;
  const ys=groups[i].map(k=>Math.round(k/65536)),xs=groups[i].map((k,j)=>k-ys[j]*65536);
  assert.deepEqual([p.left,p.top,p.right,p.bottom],[Math.min(...xs),Math.min(...ys),Math.max(...xs)+1,Math.max(...ys)+1])
 }
}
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
  const edge=[-.49999999999999994,-.5,.5,1.5,ox][k%5];
  const seam=[[-60,-50],[edge,-50],[edge,0],[edge+ox,50],[-60,50]];
  compareSplit(loops,area,i%2?[seam]:[seam,loops[1]],a);
  const yy=[...a].map(y=>Math.round(y/65536)),xx=[...a].map((x,i)=>x-yy[i]*65536);
  assert.deepEqual([m.left,m.top,m.right,m.bottom],[Math.min(...xx),Math.min(...yy),Math.max(...xx)+1,Math.max(...yy)+1])
 }
}
assert(successes>3100);
console.log(successes,'equivalent masks,',3200-successes,'rejected by both')
