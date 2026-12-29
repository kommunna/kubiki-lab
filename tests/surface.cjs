'use strict';
// Numerical seam checks use real bend/brush gestures and the same projection
// as the canvas. No artificial cut or injected damage.
const assert=require('node:assert/strict');
const S=require('../physics'),A=require('../shapes'),Surface=require('../surface');
const Iron=require('../iron'),Flex=require('../flex'),{Body}=require('../bodies'),{Sleeping}=require('../contacts');
const p=(x,y)=>({x,y});
function world(){
 const s=new S(1120,660,60);s.gravity(0,0);return s
}
function near(a,b,epsilon=1e-4){
 assert(Math.abs(a-b)<epsilon,a+' vs '+b)
}
function maxDiff(a,b){
 let error=0;
 for(let i=0;i<a.length;i++)error=Math.max(error,Math.abs(a[i]-b[i]));
 return error
}
function placed(b){return Surface.project(b.art.sheet,b.art.flex,Iron,Flex)}
function pull(s,b,at,n,dx=0){
 const g=A.bendHandle(s,b,at);assert(g);
 const rest=b.art.sheet;
 for(let f=1;f<=n;f++){
  A.pullHandle(s,g,p(at.x+f*dx,at.y+f));
  if(A.stepBeam(s,b,g.r,g))return {r:g.r,rest,cut:f}
 }
 return {r:g.r,rest}
}
{
 const s=world(),pieces=[];
 for(let i=0;i<32;i++)pieces.push(s.add('wood',70+(i%12)*82,70+85*Math.floor(i/12)));
 const sheets=pieces.map(b=>b.art.sheet);
 assert.equal(new Set(sheets.map(s=>s.source.seed)).size,32);
 assert.equal(new Set(sheets.map(s=>s.xy.join(','))).size,32);
 assert(sheets.every(s=>s.source.knots.length&&s.source.tones.length===5));
 const b=pieces[0],before=structuredClone(b.art.sheet),{source}=before;
 Body.rotate(b,.73);Body.translate(b,p(22,12));
 assert.deepEqual(b.art.sheet,before);
 assert.deepEqual(Surface.wood(source.seed,source.box,0).xy,before.xy);
 const snapshot=s.snapshot();s.restore(snapshot);
 assert.deepEqual(s.bodies[0].art.sheet,before)
}
{
 const s=world(),b=A.create(s,'wood','rectangle',{x:215,y:100,w:80,h:350},{seed:749});
 for(const angle of [0,45,90,135,'auto']){
  A.setGrain(b,angle);
  const {source,xy}=b.art.sheet;
  assert.equal(source.seed,749);
  const expected=(angle==='auto'?90:angle)*Math.PI/180;
  near(A.grainAngle(b),expected);near(source.angle,expected);
  // Measure the actual long direction of one ribbon in local XY.
  const path=source.paths[1],j=(path.start+path.end)/2-2;
  const u=xy[j]-xy[path.start],v=xy[j+1]-xy[path.start+1];
  assert(Math.abs(Math.cos(expected)*u+Math.sin(expected)*v)>.98*Math.hypot(u,v))
 }
 const before=b.art.sheet,resize=A.startResize(s,b,1,1);
 for(const [w,h] of [[150,275],[240,185]]){
  A.resize(s,resize,p(resize.anchor.x+w,resize.anchor.y+h),false);
  const {sheet,mesh}=b.art;
  assert.equal(sheet.source.seed,before.source.seed);
  assert.equal(sheet.source.angle,before.source.angle);
  assert(sheet.source.bands>before.source.bands);
  assert.deepEqual(sheet.xy.subarray(0,before.xy.length),before.xy);
  assert(mesh.right>resize.mask.right&&mesh.bottom<resize.mask.bottom)
 }
}
{
 const s=world(),b=A.create(s,'wood','rectangle',{x:350,y:220,w:200,h:160},{seed:12});
 const old=b.art.sheet;
 for(let f=0;f<8;f+=2)A.displace(s,b,p(450,230+f),p(450,232+f),34);
 assert(b.art.flex&&!b.art.flex.front);
 const xy=placed(b).slice();
 assert(maxDiff(old.xy,xy)>.05);
 assert(A.ironField(b,'stress',()=>{})>0);
 const snapshot=s.snapshot();s.restore(snapshot);
 assert.deepEqual(placed(s.bodies[0]),xy);
 // An eraser must freeze the bend, too.
 A.erase(s,p(452,190),p(452,412),8);assert.equal(s.bodies.length,2);
 for(const piece of s.bodies)assert.deepEqual(piece.art.sheet.xy,xy);
 assert.equal(s.bodies[0].art.sheet,s.bodies[1].art.sheet)
}
for(const type of ['rectangle','ring','ellipse']){
 const s=world(),b=A.create(s,'wood',type,{x:350,y:220,w:200,h:160},{seed:15});
 if(type==='ring')A.setGrain(b,90);
 const {r,rest,cut}=pull(s,b,p(450,230),130,type==='rectangle'?.5:0);
 assert(cut&&!r.strip);
 const final=Surface.project(rest,r,Iron,Flex);
 assert(maxDiff(final,rest.xy)>.01);
 assert.equal(s.bodies.length,type==='ring'?1:2);
 for(const q of s.bodies){
  const sheet=q.art.sheet;
  assert.equal(sheet.source,rest.source);
  assert.equal(sheet.cuts.length,2);
  assert.deepEqual(sheet.xy.subarray(0,final.length),final);
  assert(sheet.xy.every(Number.isFinite));
  assert.equal(sheet,s.bodies[0].art.sheet)
 }
 if(type==='rectangle'){
  const [a,z]=s.bodies,peer=z.art.sheet,copy=peer.xy.slice();
  const resize=A.startResize(s,a,1,1);
  A.resize(s,resize,p(resize.anchor.x+130,resize.anchor.y+140),false);
  assert.equal(a.art.sheet.source.seed,peer.source.seed);assert.notEqual(a.art.sheet.xy,peer.xy);
  assert.equal(a.art.sheet.cuts.length,peer.cuts.length);
  for(const path of peer.source.paths){
   for(let i=path.start;i<path.end;i+=2){
    near(a.art.sheet.xy[i],copy[i]-resize.frame.left);
    near(a.art.sheet.xy[i+1],copy[i+1]-resize.frame.top)
   }
  }
  assert.deepEqual(z.art.sheet.xy,copy);
  A.setGrain(a,90);assert.equal(z.art.sheet,peer);assert.equal(a.art.sheet.cuts.length,2)
 }
}
{
 const s=world();
 let b=A.create(s,'wood','rectangle',{x:230,y:300,w:600,h:22},{seed:11});
 const original=b.art.sheet,reference=original.xy.slice();
 for(let t=0;t<3;t++){
  const m=b.art.mesh,at=A.world(b,(m.left+m.right)/2-m.cx,(m.top+m.bottom)/2-m.cy);
  const {r,cut}=pull(s,b,at,160);
  assert(cut&&r.strip);assert.equal(s.bodies.length,t+2);
  for(let i=0;i<80;i++)s.tick();
  for(const part of s.bodies){
   const {sheet}=part.art;
   assert.equal(sheet.source,original.source);
   assert(sheet.cuts.length>=2);
   // All pieces return to the SAME absolute rest coordinates, including
   // the ones that have been loaded, snapped and unloaded twice.
   assert(maxDiff(reference,sheet.xy)<.0001)
  }
  b=s.bodies.reduce((a,b)=>a.mass>b.mass?a:b)
 }
 assert(s.bodies.some(q=>q.art.sheet.cuts.length===4));
 const snap=s.snapshot();s.restore(snap);
 assert(s.bodies.every(q=>q.art.sheet.source===s.bodies[0].art.sheet.source))
}
// A small curved chip can occupy less than six cell centres, even when
// the real continuous area is above the limit. No mass may disappear.
for(const seed of [3507691905,1408362973,2631693420]){
 const s=new S(900,600,60),b=s.add('wood',450,65,0,0,{seed});
 const {mass}=b,{source}=b.art.sheet;
 for(let hit=0;hit<2;hit++){
  Body.setPosition(b,p(450,65));Sleeping.set(b,false);
  for(let f=0;f<105;f++)s.tick();
  assert.equal(s.bodies.length,hit+1);
  if(!hit)assert(b.art.flex.front.advance>0&&b.art.flex.front.advance<1);
  assert(s.bodies.every(q=>q.art.sheet.source===source));
  near(s.bodies.reduce((sum,q)=>sum+q.mass,0),mass)
 }
}
console.log('OK: 32 seeds, rotation, resize, 5 grain modes, brush, eraser, 3 sheet shapes, repeated breaks, springback and undo');
