'use strict';
// Grab real fractured specimens produced by the same tools as the game.
const assert=require('node:assert/strict'),reference=require('./reference.cjs');
const A=reference(125),C={Sandbox:require('../physics'),Shapes:require('../shapes'),RigidBodies:require('../bodies'),Contacts:require('../contacts')};
const contourScenes=require('../tests/contour-scene');
const controls=[A,C].map(api=>({S:api.Sandbox,api,
 ...contourScenes(api.Sandbox,api.Shapes,{Body:api.RigidBodies.Body,Sleeping:api.Contacts.Sleeping})}));
function build(c,name){
 const {S,api}=c;
 if(['arc','timber','metal','rock'].includes(name))return c.grid(name,'pile',96);
 if(name==='ropes')return c.linked('ropes');
 const s=new S(1250,720,60);
 if(name==='glass'){
  // Shattering glass in this game produces visual particles. Cut a
  // pane with the eraser to obtain grabbable pieces with real colliders.
  s.gravity(0,0);
  s.shapes.create(s,'glass','rectangle',{x:220,y:280,w:480,h:110});
  for(let x=300;x<700;x+=80)s.shapes.erase(s,{x,y:260},{x:x+35,y:410},6);
  assert(s.bodies.length>1&&s.bodies.some(b=>b.art.mesh));return s
 }
 s.shapes.draw(s,'iron',[{x:170,y:240},{x:170,y:400},{x:700,y:400},{x:710,y:230}],15,false);
 if(name==='water'||name==='sand'){
  for(let i=0;i<24;i++)s.lab.pour(name,340+i*18,550,15)
 }else for(let i=0;i<8;i++)s.add('cube',220+65*i,330);
 return s
}
const original=Math.random;
for(const name of process.argv.length>2?process.argv.slice(2):['arc','timber','metal','rock','glass','drawing','water','sand','ropes']){
 for(const [id,c] of controls.entries()){
  const times=[];
  let count,travel;
  for(let k=0;k<4;k++){
   let seed=100;Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
   const s=build(c,name);
   for(let i=0;i<60;i++)s.tick();
   const b=s.bodies[name==='ropes'?80:0];
   assert(b&&s.bodies.every(b=>Number.isFinite(b.position.x+b.angle)));
   count=s.bodies.length;
   if(name==='arc')assert.equal(count,96);
   const start=b.position.x,at={...b.position};
   if(b.parts.length>1)Object.assign(at,{x:b.parts[1].position.x,y:b.parts[1].position.y});
   s.hold(b,at,[b],0);assert(s.grab);
   for(let i=1;i<=45;i++){
    const p={x:at.x+i*3,y:at.y-i*2};
    const t=performance.now();s.move(p,16*i);s.tick();
    if(k)times.push(performance.now()-t);
    assert(s.bodies.every(b=>Number.isFinite(b.position.x+b.position.y+b.angle+b.speed)))
   }
   travel=b.position.x-start;s.release(1000);
   assert(!s.grab);s.tick()
  }
  times.sort((a,b)=>a-b);
  console.log(name,id?'126':'125',count,travel.toFixed(1),[.5,.95,1].map(q=>times[Math.ceil(q*times.length)-1].toFixed(3)).join(' '))
 }
}
Math.random=original
