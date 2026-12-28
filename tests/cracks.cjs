'use strict';
// These tests exercise the solver and actual contour, independently of
// the comparison page or visual overlay.
const assert=require('node:assert/strict');
const S=require('../physics'),Matter=require('../vendor/matter.min');
const p=(x,y)=>({x,y});
function empty(){
 const sim=new S(900,620,60);sim.gravity(0,0);return sim
}
function frame(sim){
 return sim.shapes.draw(sim,'iron',[p(320,220),p(580,220),p(580,380),p(320,380),p(320,220)],28,false)
}
function step(sim,g,x,y){
 const A=sim.shapes;
 assert(A.pullHandle(sim,g,p(g.start.x+x,g.start.y+y)));
 return A.stepBeam(sim,g.b,g.r,g)
}
function quiet(sim,count){
 for(let f=0;f<count;f++)sim.tick()
}
{
 const sim=empty(),b=frame(sim),A=sim.shapes;
 const g=A.bendHandle(sim,b,p(450,220)),r=g.r;
 let last=0,count=0;
 for(let f=1;f<=39;f++){
  assert(!step(sim,g,0,f));
  if(!r.front)continue;
  const fraction=r.front.advance;
  assert(fraction>=last&&fraction<1);count++;last=fraction
 }
 assert(count>=5&&last>.28&&last<.7);
 assert(r.front.crossed.length>0&&r.lines[0].length>=3);
 assert.equal(b.art.mesh.loops.length,2);
 const start=r.front.trail.slice(0,-1).map(a=>a.slice());
 const end=r.front.trail.at(-1).slice();
 quiet(sim,60);
 assert.deepEqual(end,r.front.trail.at(-1));
 assert.equal(r.front.advance,last);
 const state=sim.snapshot();
 function resume(dx){
  sim.restore(structuredClone(state));
  const body=sim.bodies[0],h=A.bendHandle(sim,body,p(450,249)),target=h.r.front;
  assert.deepEqual(target.trail.slice(0,-1),start);
  let progress=false;
  for(let f=1;f<=45;f++){
   const done=step(sim,h,dx*f,f);
   if(target.advance>last&&target.advance<1)progress=true;
   if(done){
    assert(progress);
    assert.deepEqual(target.trail.slice(0,start.length),start);
    assert.equal(target.advance,1);
    assert.equal(h.r.front,target);
    assert(body.art.torn&&body.art.mesh.loops.length===1);
    assert(target.trail.some(q=>Math.abs(q[1])>.015));
    return target.trail
   }
  }
  assert.fail('Crack did not reopen')
 }
 const a=resume(0);
 assert.deepEqual(a,resume(0));
 assert.notDeepEqual(a,resume(.35));
 console.log('OK: partial crack, stop, snapshot, reload, deterministic replay, turn under shear')
}
for(const speed of [17,41,46]){
 const sim=empty(),A=sim.shapes;
 const b=A.create(sim,'iron','ring',{x:350,y:260,w:200,h:200}),mass=b.mass;
 Matter.Body.setVelocity(sim.add('iron',450,226),p(0,speed));
 const history=[];
 for(let i=0;i<8;i++){
  sim.tick();
  const r=b.art.flex;
  history.push(b.art.torn?1:r?.front?.advance||0);
  assert(Math.abs(mass-b.mass)<1e-6);
  if(r?.lines)assert(r.lines.flat(2).every(Number.isFinite))
 }
 if(speed===17)assert(history.every(x=>x===0));
 else{
  assert(history[0]>0&&history[1]>history[0]&&history[1]<1);
  if(speed===41)assert(history[2]<1&&history[2]===history[7]&&!b.art.torn);
  else assert(history[2]===1&&b.art.mesh.loops.length===1)
 }
 console.log('OK: impact',speed,history.map(x=>Math.round(x*100)).join(' '))
}
{
 const sim=empty(),A=sim.shapes;
 const create=y=>A.create(sim,'iron','rectangle',{x:250,y:y-12,w:400,h:24});
 const b=create(300),twin=create(460);
 const g=A.bendHandle(sim,b,p(450,300)),h=A.bendHandle(sim,twin,p(450,460));
 const ref=h.r.cloud.groups,weights=ref.w.slice();
 assert.equal(g.r.cloud.groups,ref);
 for(let i=1;i<=61;i++)assert(!step(sim,g,0,i));
 assert(g.r.front.advance>.4&&g.r.front.advance<1);
 assert.notEqual(g.r.cloud.groups,ref);
 assert.deepEqual(ref.w,weights);
 assert(g.r.front.crossed.length>0&&g.r.cloud.groups.w.some((w,k)=>w!==weights[k]));
 const at=g.r.front.advance;
 quiet(sim,120);assert.equal(g.r.front.advance,at);
 assert(!h.r.front);
 console.log('OK: cracked bar has private weakened kernel, intact twin unaffected')
}
{
 const sim=empty(),A=sim.shapes,b=frame(sim),g=A.bendHandle(sim,b,p(450,220));
 for(let i=1;i<=39;i++)step(sim,g,0,i);
 const prior=g.r.front;
 quiet(sim,60);
 const m=b.art.mesh,pos=A.world(b,g.r.base.cx-m.cx,-24+g.r.base.cy-m.cy+g.r.q[0]);
 const h=A.bendHandle(sim,b,pos);
 for(let i=1;i<=80;i++)if(step(sim,h,-i*.5,i))break;
 assert(b.art.torn&&prior.advance<1);
 const scars=b.art.mesh.scars;
 assert(scars.some(s=>s.advance===prior.advance));
 const next=A.bendHandle(sim,b,p(450,380));
 assert(next.r.fronts.some(f=>f.advance===prior.advance));
 console.log('OK: an unfinished crack survived a different wall opening')
}
for(const speed of [20,21]){
 const sim=empty(),A=sim.shapes;
 const b=A.create(sim,'iron','rectangle',{x:250,y:300,w:400,h:14});
 sim.nail(b,p(265,307));sim.nail(b,p(635,307));
 for(const x of [362,538])Matter.Body.setVelocity(sim.add('iron',x,269),p(0,speed));
 sim.tick();
 const {cloud,front}=b.art.flex;
 assert(front.advance>0&&front.advance<1);
 if(speed===20){
  assert(!cloud.intact&&!front.links);
  assert(front.advance<.12)
 }else{
  assert(cloud.intact&&front.crossed.length>0);
  assert(front.advance>.3)
 }
 console.log('OK: strip impact',speed,'depth',Math.round(front.advance*100),'%, crossed',front.crossed?.length||0)
}
