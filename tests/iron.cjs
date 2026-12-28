'use strict';
const assert=require('node:assert/strict');
const S=require('../physics');
const p=(x,y)=>({x,y});
function empty(){
 const sim=new S(900,620,60);sim.gravity(0,0);return sim
}
function draw(sim,shape){
 const A=sim.shapes;
 if(shape==='frame')return A.draw(sim,'iron',[p(320,220),p(580,220),p(580,380),p(320,380),p(320,220)],28,false);
 if(shape==='line')return A.draw(sim,'iron',[p(250,300),p(650,300)],25,false);
 if(shape==='oblique')return A.draw(sim,'iron',[p(250,200),p(650,400)],25,false);
 if(shape==='L')return A.draw(sim,'iron',[p(260,180),p(260,300),p(640,300)],34,false);
 if(shape==='stock')return sim.add('iron',450,300);
 if(shape==='bridge'){
  A.draw(sim,'iron',[p(300,300),p(600,300)],24,false);
  for(const x of [300,600])A.create(sim,'iron','rectangle',{x:x-50,y:250,w:100,h:100});
  return sim.pick(p(450,300))
 }
 return A.create(sim,'iron',shape,{x:380,y:230,w:140,h:140})
}
function pull(sim,g,d){
 const start=g.start;
 assert(sim.shapes.pullHandle(sim,g,p(start.x,start.y+d)));
 return sim.shapes.stepBeam(sim,g.b,g.r,g)
}
for(const type of ['line','oblique','stock','bridge','L','ellipse','ring','frame']){
 const sim=empty(),b=draw(sim,type),mass=b.mass;
 const start=p(450,type==='stock'?275:type==='ring'||type==='ellipse'?236:type==='frame'?220:300);
 const g=sim.shapes.bendHandle(sim,b,start);assert(g?.r.cloud);
 const count=g.r.base.cells.size;
 const hole=type==='frame'||type==='ring';
 let max=0,frames=0;
 for(let f=1;f<=90;f++){
  const done=pull(sim,g,f);
  frames++;
  if(done)break;
  max=Math.max(max,g.r.peak);
  assert.equal(b.art.mesh.cells.size,count);
  assert(Math.abs(b.mass-mass)<1e-6);
  if(hole){
   assert(!sim.pick(p(450,300)),'closed hole');
   assert.equal(b.art.mesh.loops.length,2)
  }
  assert(b.parts.every(a=>a.area>0&&Number.isFinite(a.inertia+a.position.x+a.position.y)))
 }
 assert(max>.3&&frames>15);
 assert.equal(sim.bodies.length,hole?1:2);
 assert.equal(sim.bodies.reduce((n,a)=>n+a.art.mesh.cells.size,0),count);
 assert(Math.abs(sim.bodies.reduce((n,a)=>n+a.mass,0)-mass)<1e-6);
 const saved=sim.snapshot();sim.restore(saved);
 for(let i=0;i<80;i++)sim.tick();
 assert(sim.bodies.every(a=>Number.isFinite(a.position.x+a.position.y+a.angle+a.mass)));
 console.log('OK:',type,frames,'steps,',count,'cells')
}
{
 const sim=empty(),A=sim.shapes;
 const b=A.create(sim,'iron','rectangle',{x:250,y:300,w:400,h:14});
 const other=A.create(sim,'iron','rectangle',{x:250,y:420,w:400,h:14});
 const g=A.bendHandle(sim,b,p(450,307)),twin=A.bendHandle(sim,other,p(450,427));
 assert.equal(g.r.cloud.groups,twin.r.cloud.groups);
 assert.notEqual(g.r.cloud.dx,twin.r.cloud.dx);
 let f=0;
 for(;f<460;f++)if(pull(sim,g,15*Math.sin(.18*f)))break;
 assert.equal(f,460);assert(!b.art.torn);
 assert(!('wear' in g.r.cloud)&&!('wear' in g.r));
 assert(twin.r.cloud.dy.every(x=>x===0));
 for(f=1;f<=120&&!pull(sim,g,f);f++){}
 assert(f<=120&&b.art.torn);
 console.log('OK: 460 low-amplitude cycles followed by rupture at',f)
}
{
 const sim=empty(),A=sim.shapes,b=draw(sim,'line');
 const g=A.bendHandle(sim,b,p(450,300));
 let last=0;
 for(let f=1;f<=50;f++){
  pull(sim,g,f);const y=Math.max(...g.r.q)*60/A.N;
  assert(y>last&&y-last<1.2);last=y
 }
 for(let i=0;i<180;i++){
  sim.tick();
  const next=Math.max(...g.r.q)*60/A.N;
  assert(Math.abs(next-last)<3,'abrupt release');last=next
 }
 assert(g.r.idle>=4&&last>10&&!b.art.torn);
 A.erase(sim,p(320,270),p(320,360),8);
 assert(sim.bodies.every(b=>!b.art.flex));
 console.log('OK: fractional hand motion and invalidation on topology edits')
}
