'use strict';
const assert=require('node:assert/strict');
const S=require('../physics'),{Body}=require('../bodies'),{Sleeping}=require('../contacts');
const {control,archiveEngine}=require('./wood-tools.cjs');
const pt=(x,y)=>({x,y});
function tick(s,n){for(let i=0;i<n;i++)s.tick()}
function notch(Engine,width,weight,gravity=9.81){
 const s=new Engine(1120,900,60),A=s.shapes;s.gravity(gravity,0);
 const b=A.create(s,'wood','rectangle',{x:320,y:300,w:130+weight,h:60},{seed:11});
 A.erase(s,pt(450,277),pt(450,330-width/2-9),9);
 A.erase(s,pt(450,385),pt(450,330+width/2+9),9);
 s.nail(b,pt(340,330));s.nail(b,pt(410,330));
 return s
}
const joint=s=>s.lab.joints.find(j=>j.fibre);
const sag=j=>Math.abs(j.bodyB.angle-j.bodyA.angle-j.fibre.rest);
function impact(speed,repeat=false){
 const s=new S(1100,1000,60);s.gravity(0,0);
 const plate=s.shapes.create(s,'wood','rectangle',{x:330,y:322.5,w:240,h:155},{seed:12,settings:{grain:0}});
 for(let i=0;i<1+Number(repeat);i++){
  if(i)reset(plate,450,400);
  const iron=s.add('iron',450,290.5);Body.setVelocity(iron,pt(0,speed));
  tick(s,12);s.remove(iron)
 }
 return s
}
function reset(b,x,y){
 Body.setPosition(b,pt(x,y));Body.setAngle(b,0);
 Body.setVelocity(b,pt(0,0));Body.setAngularVelocity(b,0);Sleeping.set(b,false)
}
function chips(Engine,n=24,repeat=false){
 // Keep the small pieces from real impacts, separate them, then count
 // actual physics bodies (not dust sprites) still in the scene at 6 s.
 const s=new Engine(1800,1200,60);s.gravity(0,0);
 for(let i=0;i<n;i++){
  const x=140+295*(i%6),y=100+260*Math.floor(i/6);
  s.shapes.create(s,'wood','rectangle',{x:x-30,y:y-30,w:60,h:60},{seed:i+1,settings:{grain:0}});
  Body.setVelocity(s.add('iron',x,y-62),pt(0,repeat?14:21))
 }
 tick(s,12);
 if(repeat){
  for(const b of [...s.bodies])if(b.label==='iron')s.remove(b);
  assert.equal(s.bodies.length,n);
  for(let i=0;i<n;i++){
   const x=140+295*(i%6),y=100+260*Math.floor(i/6);
   reset(s.bodies[i],x,y);
   Body.setVelocity(s.add('iron',x,y-62),pt(0,14))
  }
  tick(s,12)
 }
 let i=0;
 for(const b of [...s.bodies]){
  if(b.label!=='wood'||b.art.mesh.cells.size>54){s.remove(b);continue}
  Body.setVelocity(b,pt(0,0));Body.setAngularVelocity(b,0);
  Body.setPosition(b,pt(100+i%6*160,100+150*Math.floor(i/6)));i++
 }
 return s
}
module.exports={notch,chips,impact};
if(require.main===module){
 for(const Engine of [control,archiveEngine(114),S]){
  const s=chips(Engine);
  const n=s.bodies.length;
  const grains=s.particles.filter(p=>p.type==='sawdust').length;
  assert(Engine===S?grains>=24*12:grains===0);
  tick(s,360);assert(!s.particles.length);
  console.log(Engine===S?115:Engine===control?111:114,'free chips',n,'after 6 s',s.bodies.length);
  assert.equal(n,Engine===S?0:24);assert.equal(s.bodies.length,0)
 }
 const weak=notch(S,6,30),mass=weak.bodies[0].mass;
 tick(weak,16);
 const j=joint(weak);assert(j&&sag(j)>.10&&sag(j)<.18);
 assert(Math.abs(j.bodyA.mass+j.bodyB.mass-mass)<1e-6);
 assert.equal(j.bodyA.art.sheet.source,j.bodyB.art.sheet.source);
 const state=weak.snapshot();
 tick(weak,15);const peak=sag(j);
 tick(weak,149);const settled=sag(j);
 console.log('light arm, peak sample and rest (rad)',peak,settled);
 assert(peak>settled+.005&&settled>.17&&joint(weak));
 weak.restore(state);tick(weak,164);
 assert(Math.abs(sag(joint(weak))-settled)<.002);
 const pin=joint(weak),p=pt(pin.bodyA.position.x+pin.pointA.x,pin.bodyA.position.y+pin.pointA.y);
 weak.shapes.erase(weak,p,p,4);
 assert(!joint(weak));
 const heavy=notch(S,6,60);tick(heavy,1);
 let end=1;assert(joint(heavy));
 while(joint(heavy)&&end<180){heavy.tick();end++}
 console.log('heavy arm, breaks at step',end);
 assert(end>10&&end<80&&heavy.bodies.length===2&&!joint(heavy));
 for(const s of [notch(archiveEngine(110),6,60),notch(S,14,60)]){
  tick(s,180);assert(!joint(s)&&s.bodies.length===1)
 }
 const space=notch(S,6,60,0);tick(space,180);assert(sag(joint(space))<.001);
 const nearly=impact(27);tick(nearly,380);
 assert(joint(nearly)&&nearly.bodies.length===2&&nearly.bodies.some(b=>b.art.mesh.cells.size<=54));
 const partial=impact(25);tick(partial,90);assert(!joint(partial)&&partial.bodies.length===1);
 // Original v110 repeat-drop height. The last fibres now flex between
 // impacts. Move both halves together, keeping the support intact.
 const falling=new S(900,600,60),cube=falling.add('wood',450,65,0,0,{seed:12,settings:{grain:90}});
 const original=cube.mass;
 tick(falling,105);
 assert(joint(falling)&&falling.bodies.length===2);
 falling.restore(falling.snapshot());
 const dy=65-falling.bodies[0].position.y;
 for(const p of falling.bodies){Body.translate(p,pt(0,dy));Sleeping.set(p,false)}
 tick(falling,105);
 assert(falling.bodies.length>2);
 assert(Math.abs(falling.bodies.reduce((m,p)=>m+p.mass,0)-original)<1e-6);
 for(const j of falling.lab.joints)assert(falling.bodies.includes(j.bodyA)&&falling.bodies.includes(j.bodyB));
 // Lower-energy repeated blows still produce ordinary physical chips.
 // The original v115 assertion expected crowding to age every chip
 // faster. Insist on the full v147.3 lifetime even in a 200-body scene.
 for(const Engine of [archiveEngine(147.3),archiveEngine(148),archiveEngine(149),S]){
  const busy=chips(Engine,24,true);
  for(let i=0;i<176;i++)busy.add('wood',1030+65*(i%11),70+66*Math.floor(i/11));
  let elapsed=0;
  for(const [step,count,fading] of [[0,200,0],[137,200,0],[207,200,0],[280,200,24],[360,176,0]]){
   tick(busy,step-elapsed);elapsed=step;
   assert.equal(busy.bodies.length,count);
   assert.equal(busy.bodies.filter(b=>b.art.fade>0).length,fading)
  }
 }
 const sim=impact(24,true),chip=sim.bodies.find(b=>b.art.chipAge!=null);
 assert(chip&&chip.art.mesh.cells.size===43);
 const piece=sim.shapes.create(sim,'wood','rectangle',{x:790,y:100,w:15,h:15},{seed:91});
 assert(piece.art.mesh.cells.size<54);
 Body.setPosition(chip,pt(150,160));Body.setVelocity(chip,pt(0,0));Body.setAngularVelocity(chip,0);
 sim.paused=true;const age=chip.art.chipAge;tick(sim,360);assert.equal(chip.art.chipAge,age);
 sim.paused=false;
 tick(sim,280);const opacity=chip.art.fade;
 assert(opacity>0&&opacity<1);
 const saved=sim.snapshot();
 tick(sim,5);assert(chip.art.fade<opacity);
 const copy=sim.pasteSelection(sim.copySelection([chip]),480,130).bodies[0];
 tick(sim,380);
 assert(!sim.bodies.includes(chip)&&!sim.engine.world.bodies.includes(chip));
 assert(sim.bodies.includes(piece)&&sim.bodies.includes(copy)&&copy.art.fade==null);
 sim.restore(saved);
 const back=sim.bodies.find(b=>b.art.fade!=null);assert.equal(back.art.fade,opacity);
 sim.nail(back,back.position);tick(sim,400);
 assert(sim.bodies.includes(back)&&back.art.fade==null);
 console.log('OK: fracture, motion, pause, restore, nails, paste and cleanup')
}
