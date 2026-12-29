'use strict';
// An active contact alone does not rule out tunnelling: the first manifold
// can already be on the wrong side. Check ordering throughout the stroke.
const assert=require('node:assert/strict');
const reference=require('../tools/reference.cjs'),scene=require('./grip-scene.js');
const current={Sandbox:require('../physics'),RigidBodies:require('../bodies'),
 Contours:require('../contours'),Rigid:require('../rigid'),KubikiWorld:require('../world')};
const tick=1000/60;
const remote=process.argv.includes('--local');
let partitioned=0;
function duel(api,width,u,v,gap,release=false){
 const M=api.Matter,s=M?null:new api.Sandbox(3600,1200,60);
 const engine=M?M.Engine.create():s.engine;
 engine.gravity.y=0;
 const {Bodies,Body}=M||api.RigidBodies;
 function add(x,w,h){
  // Identical sharp faces and surface coefficients for the three solvers.
  const b=Bodies.rectangle(x,600,w,h,{label:'cube'});
  if(M)M.Composite.add(engine.world,b);
  else{
   const seed=s.add('cube',x,600);
   b.art=seed.art;b.art.width=w/60;b.art.height=h/60;
   engine.world.remove(seed);engine.world.add(b);s.bodies[s.bodies.indexOf(seed)]=b
  }
  return b
 }
 const a=add(1200,60,60),b=add(1230+gap+width/2,width,width===60?60:120);
 if(remote&&!M){
  // With only two bodies there is no remote region to defer. Repeat
  // these very same trajectories with a third body outside their path.
  const far=add(3200,60,60);
  Body.setVelocity(far,{x:-1,y:0});
  let seen=false;
  api.KubikiWorld.Events.on(engine,'afterUpdate',()=>{
   const z=engine.local;
   if(z&&!z.join&&!seen&&z.coarse.has(far)){partitioned++;seen=true}
  })
 }
 Body.setVelocity(b,{x:-v,y:0});
 if(release)b.art.thrown=v>60*.38;
 const mouse={position:{...a.position},button:0,sourceEvents:{}};
 if(M){
  const joint=M.MouseConstraint.create(engine,{mouse,constraint:{stiffness:.2}});
  M.Composite.add(engine.world,joint);
  M.MouseConstraint.update(joint,[a,b])
 }else s.hold(a,a.position,[a],0);
 let contact=false;
 (M||api.KubikiWorld).Events.on(engine,'collisionStart',({pairs})=>{
  for(const p of pairs){
   const {parentA:l,parentB:r}=p.collision;
   if(l===a&&r===b||l===b&&r===a)contact=true
  }
 });
 let last=b.position.x-a.position.x,side=0;
 // Ordinary neighbours in the game are speed-limited after the first
 // tick. Leave time to reach the handle even when the pointer is still.
 const end=release?12:Math.ceil((gap+100)/(u+Math.min(v,20)))+6;
 for(let i=1;i<=end;i++){
  mouse.position.x=1200+Math.min(900,u*i);
  if(M)M.Engine.update(engine,tick);
  else{
   if(!release||i===1)s.move(mouse.position,i*tick);
   if(release&&i===1)s.release(tick+1);
   s.tick()
  }
  const dx=b.position.x-a.position.x,dy=b.position.y-a.position.y;
  assert(Number.isFinite(dx+dy+a.angle+b.angle));
  // Discard genuine lateral escapes. Compare interpolated centre lines
  // at equal x, not the separation one frame after a possible pass.
  if(last>0&&dx<=0&&Math.abs(side+(dy-side)*last/(last-dx))<30)
   return contact?'swapped':'missed';
  last=dx;side=dy
 }
 return contact?'held':'noContact'
}
function matrix(id,api,release=false){
 partitioned=0;
 const counts={held:0,swapped:0,missed:0,noContact:0};
 const speeds=release?[75,120,180,240,360,600]:[0,20,45,75,120,165,240];
 const gaps=release?[.1,10,30,50,80,120,160]:[.1,10,30,50,80,120,160,210,310];
 for(const w of [60,15,10])for(const u of speeds){
  for(const v of [0,20,40,60,90,120,160])for(const gap of gaps){
   if(!u&&!v)continue;
   const result=duel(api,w,u,v,gap,release);
   counts[result]++;
   if(api===current)assert.equal(result,'held',[w,u,v,gap].join('/'))
  }
 }
 console.log(id,counts)
 if(remote&&api===current){
  console.log(id,'duels with local steps',partitioned);
  assert(partitioned>0)
 }
}
if(process.argv.includes('--compare')){
 const base=reference(127);
 matrix('v127',base);
 matrix('v127 release',base,true);
 matrix('Matter.js',{Matter:reference(121).Matter})
}
matrix('v128',current);
matrix('v128 release',current,true);
for(const [name,peak] of [['flick',10],['rush',30],['burst',120],['push',8],['228',9]]){
 const test=scene(current,name);
 let max=0,passes=0;
 for(let i=1;i<=test.end;i++){
  const r=test.run(i);
  max=Math.max(max,r.lag);passes+=r.passes;
  assert(Math.abs(test.e.timing.timestamp-(185+i)*tick)<1e-6,'split advanced game time')
 }
 console.log(name,{max,passes});
 assert.equal(passes,0,name);assert(max<peak,name);
 test.dispose()
}

// A lateral near miss must not be slowed by the relative sweep.
{
 const s=new current.Sandbox(2400,800,60);s.gravity(0,0);
 const b=s.add('cube',300,300),other=s.add('cube',530,370);
 current.RigidBodies.Body.setVelocity(other,{x:-100,y:0});
 s.hold(b,b.position,[b],0);s.move({x:980,y:300},tick);s.tick();
 assert(Math.abs(b.position.x-980)<1e-6);
 assert(Math.abs(s.engine.timing.lastDelta-tick)<1e-6);
 assert(other.position.x<440&&Math.abs(other.position.y-370)<1e-6)
}
