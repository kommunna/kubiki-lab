'use strict';
// Exercise the real painter before and after the first contour update,
// without a native canvas dependency. Compare the drawn layers in order.
const assert=require('node:assert/strict'),fs=require('node:fs');
const Sandbox=require('../physics'),Shapes=require('../shapes'),F=require('../fracture');
global.Path2D=class {
 constructor(){this.points=[]}
 point(x,y){assert(Number.isFinite(x+y));this.points.push(x,y)}
 moveTo(x,y){this.point(x,y)}
 lineTo(x,y){this.point(x,y)}
 quadraticCurveTo(x,y,u,v){this.point(x,y);this.point(u,v)}
 ellipse(x,y,a,b){this.point(x,y);assert(a>0&&b>0)}
 closePath(){}
};
const Art=new Function('Shapes','Fracture','Iron','Flex',fs.readFileSync(require.resolve('../art.js'),'utf8')+';return Art')(
 Shapes,F,require('../iron'),require('../flex'));
const calls=[],paths=[];
const ctx=new Proxy({
 createRadialGradient(){return this.createLinearGradient()},
 createLinearGradient(){return {stops:[],addColorStop(t,c){this.stops.push(c)}}},
 fill(path){calls.push(this.fillStyle?.stops||this.fillStyle);if(path)paths.push(path)},
 stroke(path){calls.push(this.strokeStyle);if(path)paths.push(path)},
 getTransform(){return {a:1}}
},{get(o,k){return o[k]||(()=>{})}});
const canvas={width:128,height:128,getContext:()=>ctx};
function record(paint){
 paths.length=calls.length=0;paint();
 return [...calls]
}
for(const k of Shapes.pens){
 const s=new Sandbox(900,620,92);s.space=true;s.gravity(0,0);
 const b=s.add(k,520,200,0,0,{seed:12}),paint=()=>Art.draw(ctx,s);
 const badge=record(()=>Art.badge(canvas,k));
 assert.deepEqual(record(paint),badge,k+' stock');
 const g=Shapes.bendHandle(s,b,{x:490,y:180});assert(g,k);
 if(k==='stone'){
  const c=g.r.cloud;
  assert(c.rims.some(x=>x<.95)&&c.rims.some(x=>x===1));
  assert(c.rims.every(x=>x>=.87999&&x<=1));
  assert.equal(g.r.minerals,b.art.sheet);
  const {source,xy}=g.r.minerals;
  for(const path of source.paths.filter(p=>p.radius)){
   const drawn=paths.find(p=>p.points.some((x,i)=>!(i%2)&&x===xy[path.start]&&p.points[i+1]===xy[path.start+1]));
   assert(drawn,'Missing mineral');
   const start=drawn.points.indexOf(xy[path.start]);
   assert.deepEqual(drawn.points.slice(start,start+path.end-path.start),Array.from(xy.subarray(path.start,path.end)))
  }
  assert(!c.gauges.rims)
 }else assert(!g.r.cloud.rims);
 for(let i=1;i<=16&&!b.art.mesh;i++){
  Shapes.pullHandle(s,g,{x:490+i,y:180+i});
  assert(!Shapes.stepBeam(s,b,g.r,g),k+' premature split')
 }
 assert(b.art.mesh,k+' missing contour');
 const after=record(paint);
 assert.deepEqual(after.slice(0,badge.length),badge,k+' first bend');
 const previous=paths.slice();
 record(paint);
 assert(paths.every((p,i)=>p===previous[i]),k+' static path reuse')
}
// Zoom fades detail but keeps the same material-space curves and seed.
{
 const s=new Sandbox(900,620,60),b=s.add('wood',450,200);
 const sheet=b.art.sheet;
 const draw=z=>{
  ctx.getTransform=()=>({a:z});
  record(()=>Art.draw(ctx,s));return paths.slice()
 };
 const full=draw(1);
 for(const z of [.2,.26,.4,.7,1.5,2.5,.4,.22,1]){
  const view=draw(z);
  assert.equal(view.length,full.length-(z<=.25?1:0));
  assert(view.every(p=>full.includes(p)));
  assert.equal(b.art.sheet,sheet)
 }
 assert.deepEqual(draw(1),full)
}
// Compare gauges at a visible rim and in the surrounding matrix.
const sheet=F.Surface.stone(12,{left:0,top:0,right:100,bottom:100});
const {start}=sheet.source.paths.find(p=>p.radius);
const x=(sheet.xy[start]+sheet.xy[start+2])/2,y=(sheet.xy[start+1]+sheet.xy[start+3])/2;
const c={step:2,n:4,x:[x-1,x+1,1,3],y:[y,y,1,1],gauges:{a:[0,2],b:[1,3],inv:[.5,.5]}};
F.stoneSites({cloud:c,start:0,base:{}},sheet);
assert(Math.abs(c.rims[0]-.88)<1e-5&&c.rims[1]===1);
console.log('OK: 13 materials, same badge and first bend layers, cached paths and local stone strength');
