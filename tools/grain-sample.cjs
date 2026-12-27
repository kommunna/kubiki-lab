'use strict';
// node tools/grain-sample.cjs ../v88
// Both renderers see identical particle positions, radii and velocities.
const fs=require('node:fs'),path=require('node:path');
const {Canvas,Path2D,ImageData}=require('@napi-rs/canvas');
const S=require('../physics');
const width=1050,height=295;
const s=new S(width,height,68),plate=new Canvas(width,2*height+6);
const out=plate.getContext('2d');
out.fillStyle='#fffaf4';out.fillRect(0,0,width,plate.height);
const original=Math.random;
let seed=29;
const rand=Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
for(const [x,kind] of [[170,'powder'],[525,'ash'],[880,'snow']]){
 for(let i=-21;i<=21;i++){
  const h=21-Math.abs(i)*.83+rand()*1.7;
  for(let j=0;j<h;j++)s.pbd.put(s,kind,x+i*7.1+3*rand(),height-4-j*6.35+1.6*rand())
 }
 for(let j=0;j<49;j++){
  const u=j/49;
  s.pbd.put(s,kind,x+Math.sin(4*u)*14+(rand()-.5)*(10+20*u),12+j*2.7,0,3+6*u)
 }
}
Math.random=original;
for(const [i,dir] of [process.argv[2],'.'].entries()){
 const read=file=>path.resolve(dir,file+'.js');
 const art=Function('OffscreenCanvas','Path2D','ImageData','Shapes','Matter',
  fs.readFileSync(read('art'),'utf8')+';return Art')(Canvas,Path2D,ImageData,require(read('shapes')),require(read('vendor/matter.min')));
 const c=new Canvas(width,height);
 art.draw(c.getContext('2d'),s);out.drawImage(c,0,i*(height+6))
}
fs.writeFileSync('tests/grains-v89.png',plate.toBuffer('image/png'));
