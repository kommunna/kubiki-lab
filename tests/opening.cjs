'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const S=require('../physics'),Matter=require('../vendor/matter.min');
const p=(x,y)=>({x,y});
function testGap(kind,stop){
 const sim=new S(900,620,60),A=sim.shapes;sim.gravity(0,0);
 const frame=kind==='frame',ring=kind==='ring',vertical=kind==='vertical';
 const b=frame?A.draw(sim,'iron',[p(320,220),p(580,220),p(580,380),p(320,380),p(320,220)],28,false)
  :ring?A.create(sim,'iron','ring',{x:350,y:200,w:200,h:200})
  :A.create(sim,'iron','rectangle',vertical?{x:438,y:100,w:24,h:400}:{x:250,y:288,w:400,h:24});
 const start=p(450,frame?220:ring?207:300),mass=b.mass,size=b.art.mesh.cells.size;
 const g=A.bendHandle(sim,b,start),r=g.r;
 let last=0;
 for(let f=1;f<=stop;f++){
  A.pullHandle(sim,g,p(start.x+(vertical?f:0),start.y+(vertical?0:f)));
  assert(!A.stepBeam(sim,b,r,g));if(f===stop-3)last=r.front.opening
 }
 const front=r.front,peak=front.opening,depth=front.advance,mesh=b.art.mesh;
 assert(peak>last&&last>0);assert(mesh.faces&&mesh.faces!==mesh.loops);
 const trail=r.lines[r.fronts.indexOf(front)],a=trail[0],z=trail.at(-1);
 const at=t=>A.world(b,a[0]+t*(z[0]-a[0])-mesh.cx,a[1]+t*(z[1]-a[1])-mesh.cy);
 assert(!sim.pick(at(.23)),'solid collider across the open mouth');
 assert.equal(sim.pick(at(1.25)),b,'ligament missing beyond tip');
 assert.equal(sim.bodies.length,1);assert.equal(mesh.cells.size,size);
 const state=sim.snapshot(),gapPoint=at(.23);
 sim.tick();assert(front.opening<peak&&front.opening>0);
 for(let i=1;i<60;i++)sim.tick();
 assert(front.opening<peak*.65);
 assert.equal(depth,front.advance);
 assert.equal(b.art.mesh.cells.size,size);assert(Math.abs(b.mass-mass)<1e-6);
 assert(b.parts.every(a=>a.area>0&&Number.isFinite(a.inertia)));
 if(ring){
  const distant=A.bendHandle(sim,b,p(450,390));
  assert(distant);
  for(let f=1;f<=6;f++){
   A.pullHandle(sim,distant,p(450,390-f));
   assert(!A.stepBeam(sim,b,distant.r,distant));
   assert.equal(front.opening,0);
   assert.equal(front.advance,depth)
  }
 }
 const px=u=>(u*b.art.s/A.N).toFixed(2);
 sim.restore(state);
 assert(!sim.pick(gapPoint));assert.equal(sim.bodies[0].art.flex.front.opening,peak);
 console.log('OK:',kind,'opening px',px(last),px(peak),'after release',px(front.opening),'depth %',Math.round(depth*100))
}
testGap('ring',55);testGap('frame',39);testGap('strip',61);testGap('vertical',61);
function branch(S,M,speed,width=14,blast=false,pins=false){
 const sim=new S(1120,720,60),A=sim.shapes;sim.gravity(0,0);
 const b=A.create(sim,'iron','rectangle',{x:130,y:240,w:300,h:270});
 A.draw(sim,'iron',[p(420,355),p(634,355)],width,false);
 if(pins){sim.nail(b,p(185,270));sim.nail(b,p(185,474))}
 const count=b.art.mesh.cells.size,mass=b.mass;
 if(blast)A.blastDamage(sim,b,p(610,313),blast==='small');
 else{
  const striker=A.create(sim,'iron','rectangle',{x:556,y:355-width*.5-230,w:380,h:225});
  M.Body.setVelocity(striker,p(0,speed))
 }
 let max=0,plastic=0;
 for(let f=0;f<14;f++){
  const r=b.art.flex;
  if(r){
   const c=r.cloud;
   for(let i=0;i<c.n;i++)if(c.x[i]>r.width-21){
    max=Math.max(max,c.dy[i]*b.art.s/A.N);
    plastic=Math.max(plastic,c.plastic[i]*b.art.s/A.N)
   }
  }
  if(b.art.torn)break;
  sim.tick()
 }
 if(!b.art.torn){assert.equal(b.art.mesh.cells.size,count);assert(Math.abs(b.mass-mass)<1e-6)}
 return {max,plastic,cut:!!b.art.torn}
}
const old=process.argv[2]&&path.resolve(process.argv[2]);
const previous=old&&[require(old+'/physics'),require(old+'/vendor/matter.min')];
const outcomes=[[6],[10],[14],[17],[22],[14,30],[0,14,true],[0,14,'small'],[14,14,false,true]].map(args=>{
 const result=branch(S,Matter,...args);
 const prior=previous&&branch(...previous,...args);
 console.log(args.join('/'),prior?'base '+prior.max.toFixed(2):'',result.max.toFixed(2),'px, plastic',result.plastic.toFixed(2),'cut',result.cut);
 return result
});
assert.equal(outcomes[0].max,0);
assert(outcomes[1].max<outcomes[2].max&&outcomes[2].max<outcomes[3].max);
assert(outcomes[2].max>15&&outcomes[2].plastic>1&&!outcomes[2].cut);
assert(outcomes[5].max<outcomes[2].max&&outcomes[5].max>0);
assert(outcomes[6].max>outcomes[7].max&&outcomes[7].plastic>0);
assert(outcomes[8].cut);
{
 const sim=new S(900,620,60),A=sim.shapes;sim.gravity(0,0);
 const b=A.create(sim,'iron','rectangle',{x:350,y:220,w:200,h:160});
 const wood=sim.add('wood',180,280),mass=b.mass,area=b.art.mesh.cells.size;
 const from=p(450,300),to=p(480,300);
 assert(!A.displace(sim,wood,from,to,32)&&!wood.art.flex);
 assert.equal(A.ironField(b,'stress',()=>{}),0);assert(!b.art.flex);
 assert.equal(A.displace(sim,b,from,to,32),'moved');
 const r=b.art.flex,c=r.cloud;
 assert(Math.max(...c.px)>1&&Math.max(...c.u)<Math.max(...c.dx)*.5);
 assert.equal(b.art.mesh.cells.size,area);assert(Math.abs(b.mass-mass)<1e-6);
 const saved=structuredClone(r),profile=[];
 for(const mode of ['stress','fatigue']){
  const values=[];
  const max=A.ironField(b,mode,(x,y,r,d)=>{assert(Number.isFinite(x+y+r+d));values.push(d)});
  assert.equal(max,Math.max(...values));assert(max>0);profile.push(max)
 }
 assert.notEqual(...profile);
 assert.deepEqual(r,saved);
 console.log('OK: internal displacement, separate read-only fields, constant mass, brush outside wood untouched')
}
