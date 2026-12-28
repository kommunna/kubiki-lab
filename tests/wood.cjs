'use strict';
// Run with a v100 checkout to print the same measurements for both builds.
const assert=require('node:assert/strict'),path=require('node:path');
const S=require('../physics'),A=require('../shapes'),Flex=require('../flex');
const p=(x,y)=>({x,y});
function world(Engine=S){
 const s=new Engine(900,620,60);s.gravity(0,0);return s
}
const bar=s=>s.shapes.create(s,'wood','rectangle',{x:250,y:300,w:400,h:14});
function tick(s,n){for(let i=0;i<n;i++)s.tick()}
// The old front grew from an exterior anchor. A tool now starts an
// interior crack. Measure the first visible segment, not a future exit.
function origin(f){
 if(!f.tool)return f.a;
 const [t,h]=f.trail[Math.floor(f.trail.length/2)];
 const u=f.b[0]-f.a[0],v=f.b[1]-f.a[1];
 return [f.a[0]+t*u-h*v,f.a[1]+t*v+h*u]
}
function stroke(s,b,at,steps,diagonal=0){
 const a=s.shapes,g=a.bendHandle(s,b,at);
 let first,where,peak=0,cut;
 for(let f=1;f<=steps;f++){
  a.pullHandle(s,g,p(at.x+f*diagonal,at.y+f));
  const split=a.stepBeam(s,b,g.r,g),r=g.r;
  peak=Math.max(peak,...r.q.map(v=>Math.abs(v)*60/a.N));
  if(!first&&r.front){
   first=f;
   const [x,y]=origin(r.front);
   where=Math.hypot(x-g.x,y-g.y)*60/a.N
  }
  if(split){cut=f;break}
 }
 return {first,where,peak,cut,g}
}
function measurements(Engine){
 const s=world(Engine),a=s.shapes;
 const {first,peak,cut}=stroke(s,bar(s),p(450,307),90);
 const offsets=[];
 for(const shape of ['rectangle','ring','ellipse']){
  const values=[];
  for(const x of [390,420,450,480,510]){
   s.clear();
   const b=a.create(s,'wood',shape,{x:350,y:220,w:200,h:160},shape==='ring'?{settings:{grain:90}}:{});
   const y=shape==='rectangle'?230:310-80*Math.sqrt(1-((x-450)/100)**2);
   const v=stroke(s,b,p(x,y),90,shape==='rectangle'?.5:0);
   assert(v.cut&&v.first<v.cut);
   assert.equal(s.bodies.length,shape==='ring'?1:2);
   values.push(v.where)
  }
  offsets.push(values)
 }
 s.clear();
 const plate=a.create(s,'wood','rectangle',{x:350,y:220,w:200,h:160}),m=plate.art.mesh;
 let brush;
 for(let f=0;f<=42;f+=2){
  a.displace(s,plate,p(450,230+f),p(450,232+f),34);
  const r=plate.art.flex;
  if(r?.front){
   const [x,y]=origin(r.front);
   brush=Math.hypot((x+r.start-m.cx)*60/a.N,70+(y-m.cy)*60/a.N);
   break
  }
 }
 const load=new Engine(900,920,60);
 const b=a.create(load,'wood','rectangle',{x:250,y:600,w:400,h:14});
 load.nail(b,p(265,607));load.nail(b,p(635,607));
 const weight=load.add('iron',450,569);
 tick(load,100);
 const sag=b.art.flex.q[24]*60/a.N;
 load.remove(weight);tick(load,61);
 assert(!b.art.flex);
 console.log('bar',first,cut,peak.toFixed(2),'sag',sag.toFixed(2),'brush',brush.toFixed(2));
 console.log('plate, ring, ellipse distances',offsets.map(row=>row.map(v=>v.toFixed(1)).join(' ')).join(' / '));
 return {first,peak,cut,offsets,brush,sag}
}
if(process.argv[2])measurements(require(path.resolve(process.argv[2],'physics.js')));
const values=measurements(S);
assert(values.peak>12&&values.first>19&&values.cut>34&&values.sag>1);
assert(values.offsets.flat().every(d=>d<18)&&values.brush<18);
assert(!Flex.create('wood',120,4));
{
 // A tiny chip has no cloud. A strong blast must never fall back to the
 // old random crater cut or schedule a separate mineral split.
 const s=world(),b=A.create(s,'wood','rectangle',{x:350,y:200,w:10,h:10});
 const mesh=b.art.mesh;
 A.blastDamage(s,b,p(354,200),false);
 assert(s.bodies.includes(b)&&b.art.mesh===mesh&&!b.art.flex);
 b.art.fracturing={x:0,y:-1,nx:0,ny:1};s.tick();
 assert(!b.art.fracturing&&!b.art.fissure)
}
{
 const s=world(),b=bar(s),mass=b.mass,at=p(450,307);
 const {g}=stroke(s,b,at,31);
 const r=g.r;
 for(let i=0;i<30;i++)A.stepBeam(s,b,r,g);
 const crack=r.front.advance,chips=s.particles.length;
 assert(crack>0&&crack<1&&r.front.opening>0&&chips>0);
 for(let i=0;i<80;i++)A.stepBeam(s,b,r,g);
 assert(Math.abs(crack-r.front.advance)<.00001);
 assert.equal(s.particles.length,chips);
 tick(s,70);
 assert(r.q.every(x=>x===0)&&r.front.opening===0&&r.front.advance===crack);
 assert(!s.particles.length);
 const snap=s.snapshot();
 const second=stroke(s,b,at,31);
 assert(second.g.r.front.advance>crack);
 s.restore(snap);
 assert.equal(s.bodies[0].art.flex.front.advance,crack);
 assert(stroke(s,s.bodies[0],at,60).cut<values.cut);
 assert.equal(s.bodies.length,2);
 assert(s.particles.length>=12&&s.particles.every(q=>q.type==='splinter'&&Number.isFinite(q.spin+q.angle)));
 // A lengthwise split sheds chips along the opening and at both ends.
 assert(s.particles.some(q=>q.x<265)&&s.particles.some(q=>q.x>635));
 assert(s.bodies.every(q=>q.art.flex?.cloud));
 const q=s.particles[0],a=q.angle;
 tick(s,3);assert(q.angle!==a&&Math.abs(q.x-450)+Math.abs(q.y-307)>1);
 tick(s,85);
 assert(!s.particles.length);
 assert(s.bodies.every(q=>!q.art.flex&&q.art.mesh.right-q.art.mesh.left===120));
 assert(s.bodies.every(q=>q.art.mesh.bottom-q.art.mesh.top<4));
 assert(Math.abs(s.bodies.reduce((n,q)=>n+q.mass,0)-mass)<1e-6);
 assert.equal(s.bodies.reduce((n,q)=>n+q.art.mesh.cells.size,0),480)
}
console.log('OK: wood loading, crack location, recovery, repeat, hold, chips, snapshot and mass');
{
 // Tension along the long axis breaks cross-grained boards first. The
 // unsigned axis also steers diagonal tips in opposite directions.
 const trials=[];
 for(const grain of [0,45,90,135]){
  const s=world(),b=A.create(s,'wood','rectangle',{x:250,y:300,w:400,h:14},{settings:{grain}});
  const {first,cut,g}=stroke(s,b,p(450,307),60);
  assert(cut>first&&s.bodies.length===2);
  assert(s.bodies.every(q=>A.grainAngle(q)===grain*Math.PI/180));
  assert(s.particles.every(q=>Math.abs(q.angle-grain*Math.PI/180)<.25));
  trials.push({first,cut,tip:(g.r.front.b[0]-g.r.front.a[0])/g.r.front.size});
  A.setGrain(s.bodies[0],'auto');
  assert.equal(s.bodies[1].art.settings.grain,grain)
 }
 const [along,slash,across,back]=trials;
 assert(along.first>slash.first&&slash.first>across.first);
 assert(along.cut>slash.cut&&slash.cut>across.cut);
 assert.equal(slash.cut,back.cut);
 assert(slash.tip*back.tip<-.001);
 console.log('wood 0/45/90/135, first crack and split',trials.map(q=>q.first+'/'+q.cut).join(' '))
}
{
 const s=world(),b=A.draw(s,'wood',[p(110,110),p(310,310)],20,false);
 const angle=A.grainAngle(b);
 assert(Math.abs(angle-Math.PI/4)<.02);
 require('../vendor/matter.min.js').Body.rotate(b,1.3);
 assert.equal(A.grainAngle(b),angle);
 s.clear();
 const v=A.create(s,'wood','rectangle',{x:220,y:100,w:14,h:400});
 assert.equal(A.grainAngle(v),Math.PI/2);
 const r=A.bendHandle(s,v,p(227,300)).r;
 assert(r.vertical&&Math.abs(r.grain.x-1)<1e-6);
 A.setGrain(v,0);
 assert(r.grain.x===0&&r.grain.y===1);
 s.clear();
 const board=bar(s);
 const {g}=stroke(s,board,p(450,307),26);
 const path=structuredClone(g.r.front.trail);
 A.setGrain(board,45);
 assert.deepEqual(board.art.flex.front.trail,path);
 const snap=s.snapshot();A.setGrain(board,0);s.restore(snap);
 assert.equal(A.grainAngle(s.bodies[0]),Math.PI/4);
 assert.deepEqual(s.bodies[0].art.flex.front.trail,path)
}
{
 const path=grain=>{
  const s=world(),b=A.create(s,'wood','rectangle',{x:350,y:220,w:200,h:160},{settings:{grain}});
  const {g,cut}=stroke(s,b,p(450,230),80,.5);
  assert(cut);
  const {a,b:end}=g.r.front;
  return Math.abs(end[0]-a[0])>Math.abs(end[1]-a[1])
 };
 assert(path(0)&&!path(90))
}
console.log('OK: local grain direction, split, chip orientation, diagonal drawing, rotation, live edit and undo');
