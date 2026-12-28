'use strict';
// Use real tools for all changes to a stone's shape. Compare the projected
// points immediately before release with the placement the fragments use.
const assert=require('node:assert/strict');
const S=require('../physics'),A=require('../shapes'),Surface=require('../surface');
const F=require('../fracture'),Iron=require('../iron'),Flex=require('../flex'),{Body}=require('../vendor/matter.min');
const p=(x,y)=>({x,y});
function world(){
 const s=new S(1120,660,60);s.gravity(0,0);return s
}
function near(a,b,epsilon=1e-4){assert(Math.abs(a-b)<epsilon,a+' vs '+b)}
function pull(s,b,at,dx=0){
 const g=A.bendHandle(s,b,at);assert(g);
 const rest=b.art.sheet;
 for(let f=1;f<=160;f++){
  A.pullHandle(s,g,p(at.x+f*dx,at.y+f));
  if(A.stepBeam(s,b,g.r,g))return {r:g.r,rest,cut:f}
 }
 assert.fail('Stone did not split')
}
{
 const s=world(),pieces=[];
 for(let i=0;i<32;i++)pieces.push(s.add('stone',70+(i%12)*82,70+85*Math.floor(i/12)));
 const sheets=pieces.map(b=>b.art.sheet);
 assert.equal(new Set(sheets.map(s=>s.source.seed)).size,32);
 assert.equal(new Set(sheets.map(s=>s.xy.join(','))).size,32);
 for(const sheet of sheets){
  assert(sheet.source.paths.filter(p=>p.radius).length>=4);
  assert.deepEqual(Surface.stone(sheet.source.seed,sheet.source.box),sheet)
 }
 const b=pieces[0],before=structuredClone(b.art.sheet);
 Body.rotate(b,.73);Body.translate(b,p(22,12));
 assert.deepEqual(b.art.sheet,before);
 const snap=s.snapshot();s.restore(snap);
 assert.deepEqual(s.bodies[0].art.sheet,before)
}
// Two identical bodies can share a solver template but not the rim field.
{
 const s=world(),a=s.add('stone',260,320),b=s.add('stone',540,320);
 const r=A.bendHandle(s,a,a.position).r,t=A.bendHandle(s,b,b.position).r;
 assert.equal(r.cloud.gauges,t.cloud.gauges);
 assert.notDeepEqual(r.cloud.rims,t.cloud.rims);
 assert(!r.cloud.gauges.rims)
}
// At exactly the same strain, the gauge on the edge fails before one in
// uniform stone. A vertical solver frame and an offset must agree with XY.
{
 const sheet=Surface.stone(135,{left:-20,top:40,right:50,bottom:113});
 const {xy}=sheet,{start:k}=sheet.source.paths.find(q=>q.radius);
 const x=(xy[k]+xy[k+2])*.5,y=(xy[k+1]+xy[k+3])*.5;
 for(const vertical of [true,false]){
  const start=vertical?40:-20;
  const u=(vertical?y:x)-start,v=vertical?x:y;
  const c={n:4,step:2,x:[u-1,u+1,-9,-7],y:[v,v,-8,-8],
   dx:[0,.17,0,.17],dy:[0,0,0,0],hot:[0,0,0,0],
   gauges:{a:[0,2],b:[1,3],inv:[.5,.5]}};
  F.stoneSites({cloud:c,base:{},start,vertical},sheet);
  near(c.rims[0],.88);assert.equal(c.rims[1],1);
  assert(F.measure(c,F.laws.stone)>1);assert.equal(c.critical,0);
  c.dx[1]=0;assert(F.measure(c,F.laws.stone)<1)
 }
 assert.equal(Surface.rim(sheet,x,y,1,0,0,new Set()),0)
}
{
 const s=world(),b=A.create(s,'stone','rectangle',{x:350,y:220,w:200,h:160},{seed:12});
 const old=b.art.sheet;
 for(let f=0;f<8;f+=2)A.displace(s,b,p(450,230+f),p(450,232+f),34);
 assert(b.art.flex&&!b.art.flex.front);
 const xy=Surface.project(old,b.art.flex,Iron,Flex).slice();
 assert(xy.some((v,i)=>Math.abs(v-old.xy[i])>.015));
 assert(A.ironField(b,'stress',()=>{})>0);
 const snapshot=s.snapshot();s.restore(snapshot);
 const {sheet,flex}=s.bodies[0].art;assert.equal(flex.minerals,sheet);
 assert.deepEqual(Surface.project(sheet,flex,Iron,Flex),xy);
 A.erase(s,p(452,190),p(452,412),8);assert.equal(s.bodies.length,2);
 for(const part of s.bodies)assert.deepEqual(part.art.sheet.xy,xy);
 assert.equal(s.bodies[0].art.sheet,s.bodies[1].art.sheet)
}
for(const type of ['rectangle','ring','ellipse']){
 const s=world(),b=A.create(s,'stone',type,{x:350,y:220,w:200,h:160},{seed:12});
 const {r,rest}=pull(s,b,p(450,230),type==='rectangle'?.5:0);
 assert(!r.strip);
 const final=Surface.project(rest,r,Iron,Flex);
 assert.equal(s.bodies.length,type==='ring'?1:2);
 for(const q of s.bodies){
  const sheet=q.art.sheet;
  assert.equal(sheet.source,rest.source);assert.equal(sheet.cuts.length,2);
  assert.deepEqual(sheet.xy.subarray(0,final.length),final);
  assert(sheet.xy.every(Number.isFinite));
  assert.equal(sheet,s.bodies[0].art.sheet)
 }
 if(type==='rectangle'){
  const [a,z]=s.bodies,peer=z.art.sheet,copy=peer.xy.slice();
  const resize=A.startResize(s,a,1,1);
  A.resize(s,resize,p(resize.anchor.x+130,resize.anchor.y+240),false);
  const {sheet,mesh}=a.art,m=resize.frame;
  assert.equal(sheet.source.seed,peer.source.seed);assert.notEqual(sheet.xy,peer.xy);
  assert.deepEqual(z.art.sheet.xy,copy);
  for(const path of peer.source.paths)if(path.radius){
   for(let i=path.start;i<path.end;i+=2){
    near(sheet.xy[i],copy[i]-m.left);
    near(sheet.xy[i+1],copy[i+1]-m.top)
   }
  }
  assert.equal(sheet.cuts.length,peer.cuts.length);
  for(const [index,cut] of peer.cuts.entries()){
   const edge=sheet.cuts[index];
   assert.equal(edge.end-edge.start,cut.end-cut.start);
   for(let i=cut.start,j=edge.start;i<cut.end;i+=2,j+=2){
    near(sheet.xy[j],(copy[i]-m.left)*mesh.right/(m.right-m.left));
    near(sheet.xy[j+1],(copy[i+1]-m.top)*mesh.bottom/(m.bottom-m.top))
   }
  }
  assert.equal(A.bendHandle(s,a,a.position).r.minerals,sheet)
 }
}
{
 const s=world();
 let b=A.create(s,'stone','rectangle',{x:230,y:300,w:600,h:22},{seed:11});
 const origin=b.art.sheet,mass=b.mass;
 for(let n=0;n<3;n++){
  const m=b.art.mesh,at=A.world(b,(m.left+m.right)/2-m.cx,(m.top+m.bottom)/2-m.cy);
  const peers=new Map(s.bodies.filter(q=>q!==b).map(q=>[q,q.art.sheet]));
  const {r,rest}=pull(s,b,at);
  const last=Surface.project(rest,r,Iron,Flex);
  assert.equal(s.bodies.length,n+2);
  near(s.bodies.reduce((sum,q)=>sum+q.mass,0),mass);
  for(const part of s.bodies){
   const {sheet}=part.art;
   assert.equal(sheet.source,origin.source);
   if(peers.has(part))assert.equal(sheet,peers.get(part));
   else assert.deepEqual(sheet.xy.subarray(0,last.length),last)
  }
  for(let i=0;i<80;i++)s.tick();
  b=s.bodies.reduce((a,b)=>a.mass>b.mass?a:b)
 }
 const snapshot=s.snapshot();s.restore(snapshot);
 assert(s.bodies.every(q=>q.art.sheet.source===s.bodies[0].art.sheet.source))
}
console.log('OK: 32 stone patterns, gauge strength, 2 frames, rotation, brush, resize, eraser, holes, repeated splits and undo');
