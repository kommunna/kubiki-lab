'use strict';
// No native canvas required. Track the atlas cells addressed by real cuts.
const fs=require('node:fs'),assert=require('node:assert/strict');
const S=require('../physics'),A=require('../shapes'),{Body}=require('../bodies');
let pages=0,painted=0,scale=1;
const copies=[];
function context(){
 const stack=[];
 return new Proxy({globalAlpha:1,save(){stack.push(this.globalAlpha)},restore(){this.globalAlpha=stack.pop()},
  getTransform:()=>({a:scale}),createRadialGradient:()=>({addColorStop(){}}),
  createLinearGradient:()=>({addColorStop(){}}),
  drawImage(canvas,x,y,w,h){copies.push([canvas.id,x,y,w,h])}},
 {get:(target,k)=>target[k]??(()=>{})})
}
global.Path2D=class{constructor(){return context()}};
class Surface{
 constructor(w,h){
  assert.equal(w,1024);assert.equal(h,1024);this.id=++pages
 }
 getContext(){const c=context();c.clearRect=()=>painted++;return c}
}
const Art=new Function('Shapes','Fracture','Flex','Iron','OffscreenCanvas',
 fs.readFileSync(require.resolve('../art.js'),'utf8')+';return Art')(A,require('../fracture'),require('../flex'),require('../iron'),Surface);
const ctx=context(),draw=s=>{copies.length=0;Art.draw(ctx,s);return copies.slice()};
const scenes=require('./contour-scene')(S,A,{Body,Sleeping:require('../contacts').Sleeping});
{
 const s=scenes.grid('metal','pile',1),b=s.bodies[0];
 const first=draw(s),start=painted;assert.equal(first.length,1);
 Body.setPosition(b,{x:220,y:155});Body.setAngle(b,1.3);
 assert.deepEqual(draw(s),first);assert.equal(painted,start);
 scale=2;assert.equal(draw(s).length,1);assert.equal(painted,start+1);
 scale=5;assert.equal(draw(s).length,0);
 scale=1;draw(s);
 const mark=painted;
 b.art.mesh.lines=[[[6,7],[8,9]]];draw(s);
 assert.equal(painted,mark+1);
 b.art.fade=.5;assert.equal(draw(s).length,0);
 delete b.art.fade;
 s.restore(s.snapshot());draw(s);assert.equal(painted,mark+2)
}
{
 const s=new S(1050,720,60);s.gravity(0,0);
 A.create(s,'iron','ring',{x:380,y:230,w:140,h:140});
 const original=draw(s);
 assert.equal(original.length,1);
 for(const [y,sign] of [[236,1],[360,-1]]){
  const b=s.bodies[0],g=A.bendHandle(s,b,{x:450,y});
  let cut=false;
  for(let f=1;f<=300;f+=3){
   A.pullHandle(s,g,{x:450,y:y+sign*f});
   cut=A.stepBeam(s,b,g.r,g,true);
   if(cut)break;
   if(b.art.flex)assert.equal(draw(s).length,0)
  }
  assert(cut);
  const current=draw(s);assert.notDeepEqual(current,original);
  assert.deepEqual(draw(s),current)
 }
 assert.equal(s.bodies.length,2);
 assert.equal(draw(s).length,2)
}
{
 const s=scenes.grid('arc','pile',96);
 scale=2;
 for(let i=0;i<8;i++)draw(s);
 const count=painted,cached=draw(s);
 assert.equal(cached.length,32);assert.equal(count,painted);
 assert.deepEqual(draw(s),cached);assert.equal(painted,count);
 assert(pages<=8)
}
console.log('OK: rotation, zoom, cracks, fade, undo, repeated ring cuts and atlas limit')
