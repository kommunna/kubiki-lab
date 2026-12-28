'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const S=require('../physics'),M=require('../vendor/matter.min');
const p=(x,y)=>({x,y});
function setup(S){
 const sim=new S(900,620,60);sim.gravity(0,0);return sim
}
function stroke(sim,g,target){
 assert(sim.shapes.pullHandle(sim,g,target));
 return sim.shapes.stepBeam(sim,g.b,g.r,g)
}
function check(sim,mass,count){
 const parts=sim.bodies;
 assert(Math.abs(parts.reduce((s,b)=>s+b.mass,0)-mass)<1e-6);
 assert.equal(parts.reduce((s,b)=>s+b.art.mesh.cells.size,0),count);
 assert(parts.every(b=>b.parts.every(z=>z.area>0&&Number.isFinite(z.inertia+z.position.x+z.position.y))));
 assert.equal(new Set(parts.flatMap(b=>b.parts.map(part=>part.id))).size,parts.reduce((s,b)=>s+b.parts.length,0))
}
for(const sign of [-1,1]){
 const sim=setup(S),A=sim.shapes;
 const b=A.create(sim,'iron','rectangle',{x:350,y:220,w:200,h:160});
 const g=A.bendHandle(sim,b,p(450,230)),r=g.r;
 const mass=b.mass,count=b.art.mesh.cells.size;
 const move=f=>stroke(sim,g,p(450+sign*.5*f,230+f));
 const stop=sign<0?33:30;
 let last=0,start;
 for(let f=1;f<=stop;f++){
  assert(!move(f));
  const child=r.front?.fork;
  if(!child)continue;
  if(!start)start=f;
  assert.equal(child.side,sign);
  assert.deepEqual(child.trail[0],r.front.trail[child.index]);
  assert(child.advance>=last);last=child.advance;
  check(sim,mass,count)
 }
 const front=r.front,child=front.fork;
 assert(child.opening>0&&child.trail.length>=3&&start<stop);
 assert(r.lines.length>r.fronts.length);
 // At least one originally intact support is cut by the secondary path
 // alone. Do not rely on the renderer or the number of painted lines.
 const c=r.cloud,{to,id,w}=c.groups;
 const project=([t,h])=>{
  const [x,y]=front.a,u=front.b[0]-x,v=front.b[1]-y;
  return [x+u*t-v*h,y+v*t+u*h]
 };
 function crosses(x,y,i,trail){
  const u=c.x[i]-x,v=c.y[i]-y;
  for(let k=1;k<trail.length;k++){
   const [a,b]=project(trail[k-1]),[h,j]=project(trail[k]);
   const dx=h-a,dy=j-b,d=u*dy-v*dx;
   if(!d)continue;
   const t=((a-x)*dy-(b-y)*dx)/d,s=((a-x)*v-(b-y)*u)/d;
   if(t>0&&t<1&&s>0&&s<1)return true
  }
  return false
 }
 let weakened=0;
 for(let i=0;i<c.n;i++)for(let k=to[i];k<to[i+1];k++){
  if(crosses(c.x[i],c.y[i],id[k],child.trail)&&!crosses(c.x[i],c.y[i],id[k],front.trail)
   &&front.crossed.includes(k)&&w[k]<c.intact.w[k])weakened++
 }
 assert(weakened>0);
 const m=b.art.mesh;
 assert(r.lines.at(-1).slice(1,-1).some(([x,y])=>!sim.pick(A.world(b,x-m.cx,y-m.cy))));
 const state=sim.snapshot();
 const before=structuredClone(child.trail);
 for(let i=0;i<60;i++)sim.tick();
 assert.deepEqual(child.trail,before);
 assert((child.opening||0)<state.bodies[0].art.flex.front.fork.opening);
 const replay=()=>{
  sim.restore(structuredClone(state));
  const part=sim.bodies[0],h={...g,b:part,r:part.art.flex};
  assert.deepEqual(h.r.front.fork.trail,before);
  let split;
  for(let f=stop+1;f<=50;f++)if(stroke(sim,h,p(450+sign*.5*f,230+f))){split=f;break}
  assert.equal(sim.bodies.length,2);
  check(sim,mass,count);
  const owners=sim.bodies.filter(b=>b.art.mesh.scars?.some(s=>s.daughter));
  assert.equal(owners.length,1);
  const owner=owners[0],mesh=owner.art.mesh,scar=mesh.scars.find(s=>s.daughter);
  const hand=A.world(owner,scar.a[0]-mesh.cx,scar.a[1]-mesh.cy);
  const handle=A.bendHandle(sim,owner,hand);
  const daughter=handle.r.fronts.find(s=>s.daughter);
  assert.equal(daughter.advance,scar.advance);
  let second;
  for(let f=1;f<=80;f++)if(stroke(sim,handle,p(hand.x,hand.y+f))){second=f;break}
  assert.equal(handle.r.front,daughter);assert.equal(daughter.advance,1);
  check(sim,mass,count);assert.equal(sim.bodies.length,3);
  return [split,second,...sim.bodies.map(b=>b.art.mesh.cells.size)]
 };
 const result=replay();assert.deepEqual(replay(),result);
 console.log('OK: shear',sign,'fork at',start,'independent weakened links',weakened,'tears and cells',result)
}
for(const vertical of [false,true]){
 const sim=setup(S),A=sim.shapes;
 const b=A.create(sim,'iron','rectangle',vertical?{x:415,y:100,w:70,h:400}:{x:250,y:265,w:400,h:70});
 const g=A.bendHandle(sim,b,p(450,300)),r=g.r,mass=b.mass,count=b.art.mesh.cells.size;
 const original=new Set(r.base.cells);
 for(let f=1;f<=64;f++){
  assert(!stroke(sim,g,p(450+(vertical?f:0),300+(vertical?0:f))));
  const m=b.art.mesh;
  check(sim,mass,count);
  for(let i=0;i<r.width;i++)for(let j=r.lo[i];j<r.hi[i];j++){
   const u=i+r.start,v=j+r.offset[i];
   assert(m.cells.has(vertical?v+65536*u:u+65536*v))
  }
  for(const z of b.parts.slice(1)){
   assert.equal(z.parent,b);
   for(const v of z.vertices)assert(v.body===z&&M.Bounds.contains(z.bounds,v))
  }
 }
 assert.deepEqual(r.base.cells,original);
 assert(r.front.fork.opening>0);
 const gap=r.lines.at(-1)[2],m=b.art.mesh;
 assert(!sim.pick(A.world(b,gap[0]-m.cx,gap[1]-m.cy)));
 console.log('OK: fork contact, stable mask and bounds, vertical',vertical)
}
function wear(S,brush,vertical=false){
 const sim=setup(S),A=sim.shapes,point=t=>p(450+(vertical?t:0),300+(vertical?0:t));
 const b=A.create(sim,'iron','rectangle',vertical?{x:443,y:270,w:14,h:60}:{x:420,y:293,w:60,h:14});
 let prev=point(0);
 const g=A.bendHandle(sim,b,prev);
 for(let i=1;i<=90;i++){
  const q=point((brush?20:15)*Math.sin(.18*i));
  if(brush)assert.equal(A.displace(sim,b,prev,q,60),'moved');
  else assert(!stroke(sim,g,q));
  prev=q;sim.tick()
 }
 const values=Array.from(g.r.cloud.wear||g.r.cloud.plastic,x=>x/20).sort((a,b)=>a-b);
 const peak=A.ironField(b,'fatigue',()=>{});
 assert(Math.abs(values.at(-1)-peak)<1e-6);
 const n=values.length;
 return {peak,median:(values[n/2-1]+values[n/2])*.5,hot:values.filter(x=>x>=.8).length,n}
}
for(const brush of [true,false]){
 const stats=wear(S,brush);
 assert(stats.peak>.35&&stats.median<.25&&stats.hot<stats.n/2);
 assert.deepEqual(stats,wear(S,brush,true));
 if(process.argv[2]){
  const old=wear(require(path.resolve(process.argv[2])+'/physics'),brush);
  console.log('v96',old);
  if(brush)assert(old.median>.8)
 }
 console.log('OK: local wear',brush?'D':'G',stats)
}
