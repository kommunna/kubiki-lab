'use strict';
// Exercise live edits, changing step sizes, old snapshots, sleeping and
// breaking constraints against the frozen v120 game, not a second solver
// in the live world.
const assert=require('node:assert/strict');
const control=require('../tools/control120.cjs'),M=control.Matter;
const S=require('../physics'),Rigid=require('../rigid'),Joints=require('../joints');
const {Body,Bodies}=require('../bodies'),{Sleeping}=require('../contacts');
const {notch}=require('./wood-debris.cjs');
const pt=(x,y)=>({x,y});
let steps=0;
function check(a,b){
 const left=a.world,right=b.world;
 assert.equal(left.constraints.length,right.constraints.length);
 assert.equal(left.bodies.length,right.bodies.length);
 assert.equal(a.pairs.list.length,b.pairs.list.length);
 for(let i=0;i<left.bodies.length;i++){
  const u=left.bodies[i],v=right.bodies[i];
  for(const key of ['position','positionPrev','velocity','angle','angularVelocity',
    'anglePrev','positionImpulse','constraintImpulse','isSleeping','sleepCounter','motion','bounds']){
   assert.deepEqual(v[key],u[key],key+' differs on body '+i+' at '+steps)
  }
  assert(Number.isFinite(v.angle+v.position.x+v.position.y),[i,steps,v.mass,v.inertia].join(' '))
 }
 for(let i=0;i<left.constraints.length;i++){
  const x=left.constraints[i],y=right.constraints[i];
  for(const key of ['angleA','angleB','length','stiffness','damping','angularStiffness'])
   assert.equal(x[key],y[key],key+' at '+steps);
  for(const key of ['pointA','pointB']){
   // Zero offsets can have either sign after rotating the origin.
   assert(x[key].x===y[key].x&&x[key].y===y[key].y)
  }
  for(const end of ['bodyA','bodyB']){
   assert.equal(left.bodies.indexOf(x[end]),right.bodies.indexOf(y[end]))
  }
 }
 steps++
}
function edit(w,key,items){if(w[key])w[key](items);else M.Composite[key](w,items)}
function rig(rigid,api){
 const engine=rigid.create({enableSleeping:true,constraintIterations:6});
 const a=Bodies.rectangle(250,120,31,42),b=Bodies.circle(320,130,16);
 const c=Bodies.rectangle(390,161,39,25),d=Bodies.circle(452,200,14);
 Body.setStatic(d,true);
 const ties=[
  api.create({bodyA:a,bodyB:b,pointB:pt(-9,2),stiffness:.28,damping:.07}),
  api.create({bodyA:b,bodyB:c,pointA:pt(5.1,3),pointB:pt(-7,-3),angularStiffness:.36,stiffness:.89,damping:.1}),
  api.create({pointA:pt(244,99),bodyB:a,pointB:pt(-6,-21),length:0,stiffness:1}),
  api.create({bodyA:d,bodyB:c,length:73,damping:.05}),
  api.create({bodyA:c,pointA:pt(11,7),pointB:pt(410,120),stiffness:.7,damping:.09}),
  api.create({bodyA:c,bodyB:d,length:69,stiffness:.31,damping:.06})
 ];
 Body.setAngularVelocity(a,-.08);Body.setVelocity(c,pt(.4,1.3));
 edit(engine.world,'add',[a,b,c,d,...ties]);
 return {engine,a,b,c,d,ties,rigid}
}
const pair=[rig(control.Rigid,M.Constraint),rig(Rigid,Joints)];
for(let i=0;i<260;i++){
 for(const {engine,a,b,c,d,ties,rigid} of pair){
  if(i===17)Sleeping.set(b,true);
  if(i===29)Body.setStatic(c,true);
  if(i===40)Body.setStatic(c,false);
  if(i===45)Body.setStatic(d,false);
  if(i===51)Body.setInertia(d,Infinity);
  if(i===62)Body.setDensity(b,.003);
  if(i===68)Body.scale(a,.9,1.4);
  if(i===78)ties[1].stiffness=0;
  if(i===93)ties[1].damping=0;
  if(i===105)ties[2].pointA.x+=9;
  if(i===114)edit(engine.world,'remove',ties[0]);
  if(i===123)edit(engine.world,'remove',ties);
  if(i===185)edit(engine.world,'add',ties);
  rigid.step(engine,1000/60/[1,2,4,11,16][i%5])
 }
 check(pair[0].engine,pair[1].engine)
}
function tick(sims,n){
 for(let i=0;i<n;i++){
  for(const s of sims)s.tick();
  check(sims[0].engine,sims[1].engine)
 }
}
const versions=[control.Sandbox,S];
const sims=versions.map(Engine=>{
 const s=new Engine(1400,850,60);
 const a=s.add('iron',220,250),b=s.add('iron',345,237),c=s.add('iron',485,260);
 s.lab.connect(a,b,{length:120,tension:100});
 s.lab.connect(b,c,{length:85,tension:100,stretch:36});
 s.nail(a,pt(211,235));s.balloon(c);
 return s
});
tick(sims,46);
const snap=sims[0].snapshot();
for(const s of sims){
 s.restore(structuredClone(snap));
 const copies=s.pasteSelection(s.copySelection(s.bodies),580,130);
 assert.equal(copies.joints.length,3);assert.equal(copies.balloons.length,1);
 s.lab.bind(copies.joints[2],copies.bodies[0],pt(782,342));
 s.pop(s.balloons[0])
}
tick(sims,48);
for(const s of sims){
 s.lab.unhook(s.lab.joints[2]);s.remove(s.bodies[1]);
 s.resize(1500,925,60)
}
tick(sims,64);
for(const s of sims){
 s.clear();s.gravity(0,0);
 const a=s.add('iron',240,240),b=s.add('iron',400,240);
 for(let i=0;i<14;i++)s.lab.connect(a,b,{length:i%2?25:120,tension:2});
 s.nail(a,pt(240,240))
}
tick(sims,1);
for(const s of sims){
 assert.equal(s.lab.joints.length,8);
 assert(s.lab.joints.slice(0,7).every(j=>!j.stiffness&&j.reach===192));
 assert(!s.lab.joints[7].bodyA);
 Body.translate(s.bodies[1],pt(40,0))
}
tick(sims,12);
for(const s of sims)assert.equal(s.lab.joints.length,1);
for(const weight of [30,60]){
 const wood=versions.map(Engine=>notch(Engine,6,weight));
 tick(wood,1);
 const first=wood[1].lab.joints.find(j=>j.fibre);assert(first);
 tick(wood,38);assert(wood[1].lab.joints.includes(first));
 tick(wood,1);assert.equal(wood[1].lab.joints.includes(first),weight===30);
 // The falling end can develop a second hinge on impact.
 tick(wood,140);assert.equal(wood[1].lab.joints.includes(first),weight===30)
}
// A full room with horizontal and vertical ropes. Compare to the
// frozen solver up to input, then validate each engine independently.
// Their pointer constraints intentionally have different equations.
{
 const rooms=versions.map(Engine=>{
  const room=new Engine(2400,1340,60);
  for(let i=0;i<300;i++){
   const x=120+(i%25)*88,y=100+Math.floor(i/25)*84;
   const body=room.add('cube',x,y);
   if(i<25)room.nail(body,pt(x,y));
   if(i%25)room.lab.connect(room.bodies[i-1],body,{tension:100});
   if(i>=25)room.lab.connect(room.bodies[i-25],body,{tension:100})
  }
  return room
 });
 tick(rooms,10);
 for(const room of rooms){
  const b=room.bodies[287];room.hold(b,{...b.position},[b],0);
  assert(room.grab)
 }
 for(let i=1;i<=30;i++){
  for(const room of rooms)room.move(pt(1176+6*i,1024+i*3),16*i);
  for(const room of rooms){
   room.tick();
   const b=room.bodies[287];
   assert(Math.hypot(b.position.x-(1176+6*i),b.position.y-(1024+i*3))<30);
   assert.equal(room.engine.world.constraints.length,588)
  }
 }
 for(const room of rooms){
  room.release(486);
  assert(!room.grab);
  for(let i=0;i<40;i++)room.tick();
  for(const b of room.bodies)assert(Number.isFinite(b.position.x+b.position.y+b.angle+b.speed))
 }
 for(const room of rooms)assert.equal(room.engine.world.constraints.length,588)
}
// A fixed body created with isStatic set used to lose its finite inertia
// when released. Test both initialisation paths without a broken control.
{
 const e=Rigid.create(),opt={mass:6,inertia:357,friction:.5};
 const fixed=Bodies.circle(64,91,14,{...opt,isStatic:true});
 const plain=Bodies.circle(64,91,14,opt);
 const load=Bodies.rectangle(74,188,23,29);
 const tie=Joints.create({bodyA:fixed,bodyB:load,stiffness:.62,damping:.09});
 e.world.add([fixed,load,tie]);
 Body.setStatic(fixed,true);Rigid.step(e,1000/60);assert.equal(fixed.position.y,91);
 Body.setStatic(fixed,false);
 for(const key of ['mass','inverseMass','inertia','inverseInertia','density','friction'])
  assert.equal(fixed[key],plain[key]);
 for(let i=0;i<60;i++)Rigid.step(e,1000/60);
 assert(fixed.position.y>91&&Number.isFinite(fixed.position.y+load.position.y))
}
// Trap legacy calls, including factory calls from the game and lab.
const saved={...M.Constraint};
try{
 for(const key of Object.keys(saved))if(typeof saved[key]==='function'){
  M.Constraint[key]=()=>{throw Error('Legacy Constraint.'+key)}
 }
 const s=notch(S,6,30);
 const a=s.add('iron',650,280),b=s.add('iron',830,280);
 s.nail(a,pt(661,277));s.lab.connect(a,b);s.balloon(b);
 for(let i=0;i<30;i++)s.tick();
 assert.equal(s.engine.world.constraints.length,6);
 const rows=s.engine.joints.rows;
 s.restore(s.snapshot());s.tick();assert.equal(s.engine.joints.rows,rows);
 s.clear();s.tick();assert.equal(s.engine.world.constraints.length,0)
}finally{Object.assign(M.Constraint,saved)}
console.log('OK:',steps,'matched steps, off-centre pivots, slack, damping, release, copy, restore, breakage and disabled vendor Constraint')
