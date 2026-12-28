'use strict';
// Same tool samples on the frozen v112 simulator and the current build.
// An opened ring counts as one successful cut even when it stays connected.
const assert=require('node:assert/strict');
const S=require('../physics'),F=require('../fracture');
const {archiveEngine}=require('./wood-tools.cjs'),prior=archiveEngine(112);
let duplicates=0;
function bend(Engine,w,h,shape,x,y,dx){
 const sim=new Engine(1120,900,60),A=sim.shapes;sim.gravity(0,0);
 const b=A.create(sim,'iron',shape,{x:450-w/2,y:300-h/2,w,h});
 const p={x:450+x,y:300-h/2+y},g=A.bendHandle(sim,b,p);
 const mass=b.mass,count=b.art.mesh.cells.size;
 let onset=0,retries=0;
 for(let f=1;f<=180;f++){
  assert(A.pullHandle(sim,g,{x:p.x+dx*f,y:p.y+f}));
  // Match substeps of a fast pointer move. A through crack always refits.
  const done=A.stepBeam(sim,b,g.r,g,true);
  if(g.r.front&&!onset)onset=f;
  if(done){
   assert(Math.abs(sim.bodies.reduce((a,q)=>a+q.mass,0)-mass)<1e-6);
   assert.equal(sim.bodies.reduce((a,q)=>a+q.art.mesh.cells.size,0),count);
   const ids=new Set();let repeated=false;
   for(const body of sim.bodies)for(const part of body.parts){
    if(ids.has(part.id))repeated=true;
    ids.add(part.id);
    assert(part.area>0&&Number.isFinite(part.inertia+part.position.x+part.position.y))
   }
   if(repeated)duplicates++;
   if(Engine===S)assert(!repeated);
   return [onset,f]
  }
  if(g.r.front?.advance===1&&++retries===8)return [onset,'retry']
 }
 return [onset,'incomplete']
}
for(const [w,h,type='rectangle',dx=.5,y=10] of [[60,60],[120,120],[200,160],[240,240],[300,300],[400,14,'rectangle',0,7],[200,200,'ring',0]]){
 const [a,b]=[prior,S].map(E=>bend(E,w,h,type,0,y,dx));
 assert(a.every(Number.isFinite)&&b.every(Number.isFinite));
 if(w>=120&&h>=120&&type==='rectangle')assert(b[0]>a[0]&&b[1]>a[1]);
 else assert.equal(a[0],b[0]);
 console.log(type,w,h,'onset/cut',a.join('/'),b.join('/'))
}
// The same local extension gives the same answer after compression,
// stretching, unloading and holding, irrespective of past reversals.
const c={x:[0,1],y:[0,0],dx:[0,.24],dy:[0,0],hot:[0,0],gauges:{a:[0],b:[1],inv:[1]}};
for(const law of Object.values(F.laws)){
 if(law.elastic)continue;
 const load=()=>F.measure(c,law);
 const initial=load();
 for(let j=0;j<800;j++){c.dx[1]=j%2?.24:-.18;load()}
 assert.equal(load(),initial);c.dx[1]=0;assert.equal(load(),0);c.dx[1]=.24
}
const all=process.argv.includes('--all');
for(const Engine of [prior,S]){
 let total=0,stuck=0;duplicates=0;
 for(const w of [35,45,60,90,120,160,240,350]){
  for(const type of ['rectangle','ellipse','ring'])for(const x of [-.42,-.22,0,.2,.44])for(const dx of [-1,-.5,0,.5,1]){
   if(!all&&!(type==='ellipse'&&[160,240,350].includes(w)&&x===-.22||type==='rectangle'&&w===35&&x===.44))continue;
   const y=(type==='rectangle'?.08:.5-.43*Math.sqrt(1-(x*2)**2))*w;
   const result=bend(Engine,w,w,type,x*w,y,dx);
   total++;if(result[1]==='retry')stuck++;
   if(Engine===S)assert(Number.isFinite(result[1]),[w,type,x,dx,result].join(' '))
  }
 }
 console.log(Engine===S?'current':'v112',total,'bends, repeated invalid cuts',stuck,'duplicate contact parts',duplicates);
 if(Engine===prior)assert(stuck>0)
}
// Sweep D down a thick plate and re-enter at the same spot. Strong
// strokes can still break it after a first permanent indentation.
for(const w of [60,120,200,300])for(const Engine of [prior,S]){
 const s=new Engine(1120,900,60),A=s.shapes,h=w*.8;s.gravity(0,0);
 const b=A.create(s,'iron','rectangle',{x:450-w/2,y:320-h/2,w,h});
 const mass=b.mass,n=b.art.mesh.cells.size,p={x:450,y:330-h/2};
 let onset=0,cut=0,pass=0;
 for(;pass<3&&!cut;pass++){
  let last=p;
  for(let f=1;f<=Math.max(60,w*.6);f++){
   const to={x:p.x+f*.5,y:p.y+f},result=A.displace(s,b,last,to,34);
   last=to;
   if(!onset&&b.art.flex?.front)onset=f;
   if(result==='torn'){cut=f;break}
   assert(!b.art.flex?.blocked)
  }
 }
 assert(cut&&onset&&s.bodies.length===2);
 assert.equal(s.bodies.reduce((a,q)=>a+q.art.mesh.cells.size,0),n);
 assert(Math.abs(s.bodies.reduce((a,q)=>a+q.mass,0)-mass)<1e-6);
 console.log('D',Engine===S?'current':'v112',w,h,'onset',onset,'cut',pass,cut)
}
