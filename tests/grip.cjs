'use strict';
const assert=require('node:assert/strict');
const S=require('../physics'),{Body}=require('../bodies'),{Events}=require('../world');
const A=require('../shapes'),C=require('../contours');
const point=(x,y)=>({x,y});
function room(){const s=new S(1500,800,60);s.gravity(0,0);return s}
const near=(x,y)=>assert(Math.abs(x-y)<1e-5,x+' vs '+y);
function clean(s){
 assert(!s.grab&&!s.finalSweep);
 assert(!s.engine.world.constraints.some(c=>c.label==='Pointer'));
 assert(!s.snapshot().joints.some(c=>c.label==='Pointer'))
}
for(const samples of [1,8,17,67,134]){
 const s=room(),b=s.add('wood',180,320,0,.79);
 const p=point(193,307),joints=s.engine.world.constraints.length;
 s.hold(b,p,[b],0);
 assert.equal(s.engine.world.constraints.length,joints);
 let count=0,sweeps=0;
 Events.on(s.engine,'beforeUpdate',()=>count++);
 const sweep=C.sweep;
 try{
  C.sweep=(...args)=>{sweeps++;return sweep(...args)};
  for(let i=1;i<=samples;i++)s.move(point(193+340*i/samples,307),i*16/samples);
  near(b.position.x,180);assert(!count&&!sweeps);
  s.tick();assert.equal(count,1);
  near(b.position.x,520);near(b.position.y,320);near(b.angle,.79);
  s.move(point(213,307),32);s.tick();
  near(b.position.x,200);
  for(let j=0;j<180;j++)s.tick();
  near(b.position.x,200);near(b.angle,.79);
  assert(!s.copySelection([b]).joints.some(j=>j.label==='Pointer'));
  s.release(4000);near(b.speed,0);clean(s)
 }finally{C.sweep=sweep}
}
console.log('OK: 1–134 samples/tick, no solver on move, off-centre rotation, rest, copy and history');
{
 const s=room(),b=A.create(s,'wood','rectangle',{x:150,y:270,w:300,h:60});
 s.hold(b,point(413,300),[b],0);
 const snapshot=s.snapshot();
 A.erase(s,point(375,239),point(375,341),10);
 const piece=s.grab.parts[0].b;
 assert.notEqual(piece,b);assert(!s.grab.members.has(b));
 assert(A.reaches(piece,point(413,300),0));
 s.move(point(510,330),20);s.tick();
 near(piece.position.x-s.grab.parts[0].dx,510);
 A.erase(s,point(510,330),point(510,330),10);
 clean(s);
 s.restore(snapshot);clean(s);
 const c=s.bodies[0];s.hold(c,c.position,[c],44);
 s.move(point(800,400),48);s.release(49);s.remove(c);
 clean(s);s.tick()
}
{
 const s=room(),b=s.add('wood',380,300);
 s.hold(b,point(395,300),[b],0);
 const session=A.startResize(s,b,1,1);
 A.resize(s,session,point(470,390),false);
 s.move(point(720,440),30);s.tick();
 near(b.position.x,690);near(b.position.y,440);
 s.release();clean(s)
}
console.log('OK: follow split, remove material point, restore, remove during flick, resize');
for(const w of [4,8,16,30,60]){
 for(const fixed of [false,true]){
  const s=room(),b=A.create(s,'iron','rectangle',{x:130,y:380,w,h:40});
  const wall=A.create(s,'iron','rectangle',{x:778,y:280,w:6,h:240});
  if(fixed)Body.setStatic(wall,true);
  let impact=0;
  Events.on(s.engine,'collisionStart',({pairs})=>{for(const p of pairs){
   const c=p.collision;
   if([c.parentA,c.parentB].includes(b)&&[c.parentA,c.parentB].includes(wall))impact++
  }});
  s.hold(b,b.position,[b],0);
  s.move(point(1350,400),16);
  for(let i=0;i<5;i++){
   s.tick();
   if(fixed)assert(b.position.x<wall.position.x);
   else assert(impact||b.position.x<wall.position.x,'skipped moving thin wall')
  }
  if(!fixed)assert(impact,'missing narrow-phase contact');
  s.release(3000);assert.equal(b.speed,0)
 }
}
{
 const s=room(),b=s.add('cube',530,360),ring=A.create(s,'iron','ring',{x:350,y:180,w:360,h:360});
 Body.setStatic(ring,true);
 s.hold(b,b.position,[b],0);s.move(point(580,360),16);s.tick();near(b.position.x,580);
 for(let i=1;i<=150;i++){
  const t=i*.83;
  s.move(point(530+450*Math.cos(t),360+300*Math.sin(t)),16*(i+1));s.tick();
  assert(Math.hypot(b.position.x-530,b.position.y-360)<135,'escaped ring')
 }
 s.release();clean(s)
}
console.log('OK: small shards, dynamic and static blades, 150 fast strokes inside a hollow compound');
{
 const s=room(),row=[];
 for(let i=0;i<6;i++)row.push(s.add('cube',120+i*60,400));
 const b=row[0],end=row[5];Body.setStatic(end,true);
 s.hold(b,b.position,[b],0);
 for(let i=1;i<=240;i++){
  s.move(point(1100,400),16*i);s.tick();
  near(end.position.x,420);
  for(let j=1;j<row.length;j++)assert(row[j].position.x-row[j-1].position.x>54);
 }
 s.release(4000);near(b.speed,0);clean(s);
 for(let i=0;i<60;i++){s.tick();assert(b.speed<3)}
}
console.log('OK: 4 s against a stop, no crossover and no spring release');
