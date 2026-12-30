'use strict';
const assert=require('node:assert/strict'),V=require('../bench/variant.cjs'),FrameBudget=require('../meter.js');
const E=V.engine(150),B=E.RigidBodies.Body;
function fresh(){
 V.seed();const s=new E.Sandbox(1280,720,65);s.gravity(0,0);return s
}
function start(s,b,group=[b]){
 const p={...b.position};
 s.hold(b,p,group,0,true);s.remember150(new Set(group));
 assert(s.grab&&s.origin150);assert.equal(s.origin150.bodies.size,0);
 return p
}
function values(s){
 const id=b=>s.bodies.indexOf(b);
 return [JSON.parse(V.state148(s)),s.engine.timing.timestamp,s.lab.joints.map(j=>[id(j.bodyA),id(j.bodyB),j.pointA,j.pointB,j.length]),
  s.bodies.map(b=>[b.label,b.art.grabs,b.pocket&&id(b.pocket.host),b.collisionFilter.mask,b.sleepCounter,b.art.mesh?.cells.size,
   b.parts.map(p=>[p.angle,p.position.x,p.position.y,p.vertices.map(v=>[v.x,v.y]),p.axes.map(a=>[a.x,a.y]),p.bounds.min.x,p.bounds.min.y,p.bounds.max.x,p.bounds.max.y])]),
  s.pbd.items.map(p=>[p.x,p.y,p.kind,p.vx,p.vy]),s.water.drops.map(d=>[d.x,d.y,d.vx,d.vy]),s.particles.map(p=>[p.x,p.y,p.life])]
}
function check(s,b,group,action,name){
 const expected=structuredClone(values(s)),n=s.bodies.length;
 const p=start(s,b,group);
 action(p);
 const originals=s.rewind150();
 assert.deepEqual(values(s),expected,name);
 assert(!s.grab&&!s.origin150);
 assert.equal(s.liveBodies.size,n);
 const clip=s.copySelection(originals);
 const batch=s.pasteSelection(clip,235,10);
 assert.equal(s.bodies.length,n+clip.bodies.length);
 assert.equal(batch.joints.length,clip.joints.length);
 for(const j of batch.joints)assert(batch.bodies.includes(j.bodyB)&&(!j.bodyA||batch.bodies.includes(j.bodyA)));
 for(const b of batch.bodies)if(b.pocket)assert(batch.bodies.includes(b.pocket.host));
 assert.equal(new Set(s.bodies.flatMap(b=>b.parts.map(p=>p.id))).size,s.bodies.reduce((n,b)=>n+b.parts.length,0));
 for(const b of s.bodies)assert(s.hasBody(b));
 s.tick();console.log('OK',name)
}
{
 const s=fresh(),b=s.add('stone',300,210);
 B.setAngularVelocity(b,.17);B.setVelocity(b,{x:2,y:4});b.art.thrown=true;
 const before=structuredClone(values(s));start(s,b);s.release(5);assert.deepEqual(values(s),before);
 assert(b.art.thrown&&!s.origin150);
 E.Contacts.Sleeping.set(b,true);start(s,b);s.release(5);assert(b.isSleeping);
 start(s,b);s.tick();assert.equal(b.art.grabs,1);s.release(20);
 start(s,b);s.move({x:350,y:180},7);s.release(9);
 assert(s.finalSweep&&!s.origin150);s.tick();assert(b.velocity.x>0);
 start(s,b);s.clear();assert(!s.origin150&&!s.grab)
}
for(const paused of [false,true]){
 const s=fresh(),b=s.add('iron',220,260),c=s.add('iron',220,355);
 s.paused=paused;s.lab.connect(b,c,{tension:100});
 for(let i=1;i<=8;i++)s.add('iron',220+65*i,260);
 const next=s.bodies[2],x=next.position.x;
 for(const a of s.bodies)E.Contacts.Sleeping.set(a,true);
 check(s,b,[b,c],()=>{
  for(let i=1;i<=14;i++){s.move({x:220+i*8,y:260},i*16);s.tick()}
  if(!paused)assert(next.position.x>x)
 },'rope, group, supports, paused='+paused)
}
{
 const s=fresh(),b=s.add('jelly',340,300),c=s.add('wood',340,300,0,0,{fragment:true,stage:1});
 s.pack();assert(c.pocket?.host===b);
 check(s,b,[b],()=>{s.move({x:400,y:310},12);s.tick();s.tick()},'pocket')
}
{
 const s=fresh(),b=E.Shapes.create(s,'wood','rectangle',{x:120,y:220,w:600,h:90},{seed:349});
 for(let i=0;i<30;i++){s.flame(210,260,5,.3);s.tick()}
 assert(b.art.fire);
 s.lab.pour('sand',860,170,8);s.water.pour(920,110,65,13);
 check(s,b,[b],p=>{
  s.move({x:p.x+5,y:p.y},15);s.tick();
  E.Shapes.erase(s,{x:510,y:180},{x:510,y:370},9);
  assert(s.bodies.length>=2);
  for(let i=0;i<8;i++)s.tick()
 },'burning wood, cut in hand, sand, water')
}
for(const debt of [0,.45,9.25]){
 const t=new FrameBudget();t.credit=debt;
 for(let i=0;i<5;i++)assert.equal(t.begin(200,false,20,true),0);
 assert.equal(t.credit,debt);
 let steps=0;
 for(let i=0;i<6;i++){
  const due=t.begin(1000/60,false,20,false);
  for(let j=0;j<due;j++){t.spend(1);steps++}
 }
 assert.equal(steps,6+Math.floor(debt));assert(Math.abs(t.credit-debt%1)<1e-9)
}
console.log('OK click, sleep, quick throw, release, pause, debt');
{
 // Check every shipped module, including handlers outside game.js.
 const fs=require('node:fs'),html=fs.readFileSync(__dirname+'/../versions/v150/index.html','utf8');
 assert.doesNotMatch(html,/\b(undoStack|redoStack|checkpoint|captureStep|restoreSelection|KeyZ)\b|Ctrl\+Z|⌘Z/);
 const source=html.match(/function finishShelfDrag\(g,e\)\{[\s\S]*?\n\}/)[0];
 const calls=[],node={classList:{remove(){}}};
 const actions={
  lastCardTap:null,opening:new Set(),parcels:new Set(),shop:{open:false},$:()=>node,
  shelfDrop:()=>null,inField:()=>true,point:e=>e.p,
  compute148:{invalidate(){calls.push('invalidate')}},
  place:(k,p)=>calls.push([k,p]),choose:k=>calls.push(k)
 };
 const drop=new Function(...Object.keys(actions),source+';return finishShelfDrag')(...Object.values(actions));
 const g={kind:'wood',ghost:{remove(){}},source:node},e={type:'pointerup',p:{x:200,y:300}};
 drop(g,e);
 assert.deepEqual(calls,['invalidate',['wood',e.p],null]);
 calls.length=0;drop({...g,kind:'rope'},e);assert.deepEqual(calls,['rope']);
 calls.length=0;drop(g,{type:'pointercancel'});assert.deepEqual(calls,[]);
 console.log('OK shipped gesture handlers, shelf drop, rope and cancel')
}
