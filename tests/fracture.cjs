'use strict';
const assert=require('node:assert/strict');
const S=require('../physics'),Matter=require('../vendor/matter.min'),F=require('../fracture');
const pt=(x,y)=>({x,y});
function empty(){
 const sim=new S(1050,720,60);sim.gravity(0,0);return sim
}
function ring(sim,w=140,h=w){
 return sim.shapes.create(sim,'iron','ring',{x:450-w/2,y:300-h/2,w,h})
}
function bend(sim,b,a,dx,dy,limit=300,step=3){
 const A=sim.shapes,g=A.bendHandle(sim,b,a);assert(g?.r.cloud);
 for(let f=1;f<=limit;f+=step){
  assert(A.pullHandle(sim,g,pt(a.x+dx*f,a.y+dy*f)));
  if(A.stepBeam(sim,b,g.r,g,f<limit))return f;
  if(g.r.blocked)return -1
 }
 return 0
}
function check(sim,mass,n){
 assert(Math.abs(sim.bodies.reduce((s,b)=>s+b.mass,0)-mass)<1e-6);
 assert.equal(sim.bodies.reduce((s,b)=>s+b.art.mesh.cells.size,0),n);
 assert.equal(new Set(sim.bodies.flatMap(b=>[...b.art.mesh.cells])).size,n);
 for(const b of sim.bodies){
  assert(b.art.torn);
  assert(b.parts.every(a=>a.area>0&&Number.isFinite(a.position.x+a.position.y+a.inertia)));
  assert(b.art.mesh.loops.every(loop=>loop.length>2&&loop.flat().every(Number.isFinite)))
 }
}
{
 // Undo, heat fields, angle, mass, pin ownership and fresh gauges.
 const sim=empty(),b=ring(sim),{mass}=b,n=b.art.mesh.cells.size,A=sim.shapes;
 sim.nail(b,pt(390,300));sim.nail(b,pt(510,300));
 b.art.temper=new Map([...b.art.mesh.cells].map(i=>[i,.018]));
 assert(bend(sim,b,pt(450,236),0,1)>0);
 check(sim,mass,n);
 assert.equal(b.art.mesh.loops.length,1);
 assert.equal(sim.bodies.length,1);
 assert(!sim.pick(pt(450,300)));
 assert.equal(sim.pick(pt(450,360)),b);
 assert.equal(sim.lab.nails(b).length,2);
 const state=sim.snapshot();
 const grip=A.bendHandle(sim,b,pt(450,360));
 assert(!('damage' in grip.r.cloud)&&!('fatigue' in b.art.mesh));
 assert(A.ironField(b,'stress',()=>{})<1e-10);
 assert(bend(sim,b,pt(450,360),0,-1)>0);
 check(sim,mass,n);
 assert.equal(sim.bodies.length,2);
 assert(sim.bodies.every(a=>sim.lab.nails(a).length===1));
 assert(sim.bodies.every(a=>a.art.temper.size&&[...a.art.temper.keys()].every(k=>a.art.mesh.cells.has(k))));
 sim.restore(state);
 assert.equal(sim.bodies.length,1);assert.equal(sim.bodies[0].art.mesh.loops.length,1);
 assert(bend(sim,sim.bodies[0],pt(450,360),0,-1)>0);check(sim,mass,n);
 for(let i=0;i<100;i++)sim.tick();
 assert(sim.bodies.every(p=>Number.isFinite(p.position.x+p.position.y+p.angle)));
 console.log('OK: opening, fresh gauges, opposite wall, two pieces, heat, nails, undo, stable motion')
}
{
 let cases=0;
 for(const [w,h] of [[37,37],[50,50],[66,66],[90,90],[140,140],[200,200],[280,280],[350,350],[160,90],[90,160],[440,70]]){
  for(let i=0;i<8;i++){
   const sim=empty(),b=ring(sim,w,h),{mass}=b,n=b.art.mesh.cells.size;
   const t=i*Math.PI/4,co=Math.cos(t),si=Math.sin(t);
   for(const sign of [1,-1]){
    const a=pt(450+sign*co*.43*w,300+sign*si*.43*h);
    assert.equal(sim.pick(a)?.id,b.id);
    assert(bend(sim,b,a,-co*sign,-si*sign,Math.max(w,h)*.8)>0,[w,h,i,sign].join('/'));
    check(sim,mass,n);
    assert.equal(sim.bodies.length,sign===1?1:2);
    assert(sim.bodies.every(piece=>piece.art.mesh.loops.length===1))
   }
   cases++
  }
 }
 console.log('OK:',cases,'two-sided ring tests, 11 sizes and aspect ratios, 8 directions')
}
{
 const sim=empty(),A=sim.shapes;
 let b=A.draw(sim,'iron',[pt(320,220),pt(580,220),pt(580,380),pt(320,380),pt(320,220)],28,false);
 b=A.draw(sim,'iron',[pt(450,220),pt(450,380)],28,false);
 const {mass}=b,n=b.art.mesh.cells.size;
 assert(bend(sim,b,pt(385,220),0,1)>0);
 assert.equal(sim.bodies.length,1);assert.equal(b.art.mesh.loops.length,2);
 check(sim,mass,n);
 assert(!sim.pick(pt(510,300)));assert.equal(sim.pick(pt(510,220))?.id,b.id);
 assert(bend(sim,b,pt(385,380),0,-1)>0);
 assert.equal(sim.bodies.length,2);
 assert.deepEqual(sim.bodies.map(p=>p.art.mesh.loops.length).sort(),[1,2]);
 check(sim,mass,n);
 console.log('OK: intact second opening follows the correct fragment')
}
{
 const sim=empty(),A=sim.shapes;
 const b=A.draw(sim,'iron',[pt(320,380),pt(320,220),pt(580,220),pt(580,380)],28,false);
 const n=b.art.mesh.cells.size,{mass}=b;
 Matter.Body.setAngle(b,.57);
 const start=A.world(b,0,-b.art.mesh.cy-48);
 assert(bend(sim,b,start,-Math.sin(.57),Math.cos(.57))>0);
 assert.equal(sim.bodies.length,2);check(sim,mass,n);
 console.log('OK: rotated open frame')
}
{
 const sim=empty(),b=ring(sim),A=sim.shapes,start=pt(450,237);
 const g=A.bendHandle(sim,b,start),r=g.r;
 const apply=d=>{
  A.pullHandle(sim,g,pt(start.x,start.y+d));
  return A.stepBeam(sim,b,r,g,true)
 };
 for(let i=0;i<360;i++)assert(!apply(Math.min(16,i)));
 const after=r.peak;
 for(let i=0;i<360;i++)assert(!apply(16));
 assert(Math.abs(r.peak-after)<.0001);
 let f=0;while(f<300&&!apply(19*Math.sin(++f*.23))){}
 assert.equal(f,300);assert(!b.art.torn);
 let distance=20;
 while(distance<180&&!apply(distance))distance++;
 assert(distance<180&&b.art.torn);
 assert.equal(b.art.mesh.loops.length,1);
 console.log('OK: static grip stable for 720 steps, 300 light reversals, strong pull opens wall at',distance)
}
{
 const sim=empty(),b=ring(sim);
 assert(bend(sim,b,pt(450,236),0,1)>0);
 while(sim.bodies.length<300)assert(sim.add('cube',51,51));
 assert.equal(bend(sim,b,pt(450,360),0,-1),-1);
 assert.equal(sim.bodies.length,300);
 assert.equal(b.art.fractures,1);
 console.log('OK: body limit prevented a second cut')
}
for(const speed of [17,46]){
 const sim=empty(),b=sim.shapes.create(sim,'iron','ring',{x:350,y:260,w:200,h:200});
 const mass=b.mass;
 Matter.Body.setVelocity(sim.add('iron',450,226),pt(0,speed));
 for(let k=0;k<8;k++)sim.tick();
 assert.equal(!!b.art.torn,speed===46);
 assert.equal(b.art.mesh.loops.length,speed===46?1:2);
 assert(Math.abs(b.mass-mass)<1e-6);
 console.log('OK: collision at',speed,b.art.torn?'opens one wall':'keeps loop')
}
{
 const c={n:2,x:[0,3],y:[0,4],dx:[8,1],dy:[2,1],hot:[0,0],
  gauges:{a:[0],b:[1],inv:[.2]}};
 assert(F.measure(c,F.laws.iron)<1e-8);
 assert(!('damage' in c));
 console.log('OK: translation and rotation without strain')
}
