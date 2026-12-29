'use strict';
// Exercise the ordinary body, constraint, contact and PBD paths. No
// injected contact events or calls to the fragmentation implementation.
const assert=require('node:assert/strict');
const S=require('../physics'),A=require('../shapes'),{Body}=require('../bodies'),{Sleeping}=require('../contacts');
let seed=175;
Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
function tick(s,n=1){while(n-->0)s.tick()}
function sample(s,x=450,y=570){
 const b=s.add('wood',x,y,0,0,{seed:349});s.burnout(b);return b
}
// Include chips already returned to PBD when checking material conservation.
function collect(s,large=false){
 const retired=[],remove=s.remove;
 s.remove=function(b,...args){
  if(b.art.brittle){
   const config=A.Ash.config;
   if(large&&b.area>s.size*s.size*config.autoArea){
    assert(b.art.charPiece&&b.art.largeFire&&!b.art.fire&&!b.art.carbon.node);
    assert(b.art.carbon.rest>=config.settleDelay+config.settleFade)
   }else assert(b.area<=s.size*s.size*config.autoArea);
   retired.push(b)
  }
  return remove.call(this,b,...args)
 };
 return retired
}
function single(){
 seed=175;
 const s=new S(900,600,60);
 sample(s);tick(s,140);
 const b=s.bodies.sort((a,b)=>b.mass-a.mass)[0];
 for(const p of [...s.bodies])if(p!==b)s.remove(p);
 assert(b.art.charPiece);return {s,b}
}
{
 const s=new S(900,600,60),b=s.add('wood',450,570,0,0,{seed:349}),mass=b.mass,area=b.area;
 const retired=collect(s),changes=[];let ignition,cover,complete,last=1,cracks=0;
 for(let t=1;t<=2120;t++){
  if(t<=18)s.flame(450,570,3);
  s.tick();
  if(!ignition&&b.art.fire)ignition=t;
  if(!cover&&b.art.embers?.size>=.75*312)cover=t;
  if(!complete&&ignition&&!s.bodies.some(q=>q.art.fire))complete=t;
  if(!cracks&&b.art.carbon?.node&&b.art.carbon.score>A.Ash.config.crackAt)cracks=t;
  const count=s.bodies.length+retired.length;
  if(count!==last){
   assert(s.bodies.some(q=>q.art.fire&&!q.art.brittle),'splits must precede burnout');
   last=count;changes.push(t)
  }
 }
 assert(ignition>=9&&ignition<=18&&cover>=24&&cover<=48);
 assert(complete-ignition>=1750&&complete-ignition<=2000);
 assert(cracks>cover&&cracks<complete*.23&&changes.length>=4&&last>=6&&last<=12);
 assert(changes[0]>cracks+100&&changes[0]<complete*.45);
 assert(changes.at(-1)-changes[0]>complete*.45&&changes.at(-1)<complete-60);
 assert(s.bodies.every(q=>q.art.brittle&&!q.art.fire&&q.art.mesh.carbonCut&&q.art.sheet.source===b.art.sheet.source));
 const all=s.bodies.concat(retired);
 assert(retired.length&&s.bodies.length);
 const cells=all.flatMap(p=>[...p.art.mesh.cells]);
 assert.equal(cells.length,312);assert.equal(new Set(cells).size,312);
 assert(Math.abs(all.reduce((n,b)=>n+b.area,0)/area-1)<1e-6);
 assert(Math.abs(all.reduce((n,b)=>n+b.mass,0)/mass-A.Ash.config.density)<.002);
 assert(s.bodies.some(p=>p.art.mesh.rim.some(([x,y])=>Math.abs(x-Math.round(x))>.05&&Math.abs(y-Math.round(y))>.05)));
 assert(s.bodies.every(q=>s.engine.world.bodies.includes(q)&&s.pick(q.position)===q));
 const grains=s.pbd.items.length;assert(grains>0);
 tick(s,600);
 assert.equal(s.bodies.length,last-retired.length);assert.equal(s.pbd.items.length,grains);
 assert(s.bodies.every(b=>b.isSleeping));
 console.log('ignition, 75%, crack, burnout, split ticks',ignition,cover,cracks,complete,changes)
}
{
 const s=new S(1100,600,60),b=A.create(s,'wood','rectangle',{x:160,y:570,w:440,h:30},{seed:11});
 const retired=collect(s,true);
 s.ignite(b);tick(s,2250);
 const all=s.bodies.concat(retired);
 assert(all.length>=12&&all.length<=25);
 assert.equal(all.reduce((n,b)=>n+b.art.mesh.cells.size,0),132*9);
 assert(s.pbd.items.every(p=>p.kind==='ash'));
 console.log('long beam',s.bodies.length)
}
// The remaining fixtures isolate geometry, impact and identical PBD
// initial conditions. Hold all chips until the scripted impact.
A.Ash.config.autoArea=0;
{
 const s=new S(900,600,60);s.gravity(0,0);
 const b=A.create(s,'wood','ring',{x:200,y:140,w:140,h:140},{seed:325});
 Body.setAngle(b,.73);s.burnout(b);
 const center={...b.position},count=b.art.mesh.cells.size;
 tick(s,13);
 const snap=s.snapshot();tick(s,115);
 const pattern=()=>s.bodies.map(b=>b.art.mesh.loops);
 const first=pattern();
 assert(!s.pick(center)&&s.bodies.length>5);
 assert.equal(s.bodies.reduce((n,b)=>n+b.art.mesh.cells.size,0),count);
 s.restore(snap);tick(s,115);
 assert.deepEqual(pattern(),first);
 console.log('rotated hole, deterministic replay',s.bodies.length)
}
{
 const {s,b}=single();
 const start={...b.position};
 s.hold(b,start,[b],0);assert(s.grab);
 for(let i=1;i<=110;i++){
  s.move({x:start.x+1.2*i,y:start.y-60*Math.sin(i*Math.PI/110)},i*16.66);tick(s)
 }
 s.release();tick(s,130);
 assert(s.bodies.includes(b)&&b.position.x>start.x+92&&!s.pbd.items.length);
 const p={...b.position};
 s.pushFinger(p,p,7,16);s.pushFinger(p,{x:p.x+.5,y:p.y},7,16);
 assert(!A.bendHandle(s,b,p));A.displace(s,b,p,{x:p.x+1,y:p.y},8);
 tick(s,25);assert(s.bodies.includes(b)&&!s.pbd.items.length);
 s.paused=true;const snapshot=s.snapshot();tick(s,60);assert.deepEqual(s.snapshot(),snapshot);
 console.log('carry, place, finger, editor and pause OK')
}
function strike(speed){
 const {s,b}=single();
 Body.setPosition(b,{x:450,y:560});Body.setVelocity(b,{x:0,y:speed});tick(s,16);
 return {s,b}
}
{
 assert.equal(strike(1).s.bodies.length,1);
 assert.equal(strike(6).s.bodies.length,2);
 const {s,b}=strike(16);
 assert(!s.bodies.length&&s.pbd.items.length>=1&&!s.engine.world.bodies.includes(b));
 assert(!s.engine.pairs.list.some(p=>p.collision.parentA===b||p.collision.parentB===b));
 assert(s.pbd.items.every(p=>p.kind==='ash'&&p.r>=2.61&&p.r<=3.33&&p.loadFactor===.26));
 console.log('soft, medium and hard drop',s.pbd.items.length,'grains')
}
for(const side of [false,true]){
 const {s,b}=single();
 Body.setPosition(b,{x:side?899-(b.bounds.max.x-b.position.x):450,y:599-(b.bounds.max.y-b.position.y)});
 const w=side?s.add('iron',b.bounds.min.x-32,570):s.add('iron',450,b.bounds.min.y-32);
 const {x,y}=w.position;s.hold(w,{x,y},[w],0);
 for(let i=1;i<=45&&s.bodies.includes(b);i++){
  s.move({x:x+(side?2*i:0),y:y+(side?0:2*i)},i*16.67);s.tick()
 }
 assert(!s.bodies.includes(b)&&s.pbd.items.length&&s.bodies.includes(w));
 assert(b.art.crush?.damage>=1);
 console.log(side?'sweep against wall':'vertical compression',b.art.crush.damage)
}
{
 const {s,b}=single();Sleeping.set(b,false);
 Body.setPosition(b,{x:455,y:60});tick(s,110);
 assert(!s.bodies.includes(b)&&s.pbd.items.length);
 const other=single();tick(other.s,160);
 other.s.add('iron',other.b.position.x,65);tick(other.s,130);
 assert(other.s.pbd.items.length&&!other.s.bodies.includes(other.b));
 console.log('gravity and iron strike OK')
}
{
 const s=new S(900,600,60);sample(s,270);sample(s,780);tick(s,260);
 const far=s.bodies.filter(b=>b.position.x>600);
 s.blast(270,570,true,false);tick(s,1);
 assert(s.pbd===s.grains&&s.pbd.items.length>=5&&s.pbd.items.length<=8);
 assert(far.every(b=>s.bodies.includes(b)));for(const b of far)s.remove(b);
 const control=new S(900,600,60);
 const initial=s.snapshot();
 initial.particles=[];initial.ashFx=[];
 s.restore(structuredClone(initial));control.restore(initial);
 const source=s.pbd.items;
 control.pbd.items.length=0;
 // Identical positions, velocities and distribution of the standard
 // particle diameters. Keep the extra provenance flags only on residue.
 const rng=Math.random;
 for(const p of source){
  // Replay only the random size draw of put(). A changed radius, load
  // factor or velocity on the production route will fail this comparison.
  const roll=(p.r/3-.87)/.24;
  assert(roll>=0&&roll<1);
  Math.random=()=>roll;
  const q=control.pbd.put(control,'ash',p.x,p.y,p.vx,p.vy);
  assert.equal(q.loadFactor,p.loadFactor)
 }
 Math.random=rng;
 for(const v of [s,control]){
  seed=522;v.grains.pour(v,280,496,45,'sand');
  tick(v,380)
 }
 const coords=v=>v.pbd.items.map(p=>[p.x,p.y,p.rest,p.kind,p.loadFactor]);
 assert.deepEqual(coords(s),coords(control));
 const bed=s.snapshot(),floor=s.pbd.items.reduce((v,p)=>v+p.y,0);
 assert(s.pbd.items.some(p=>p.rest&&p.kind==='ash')&&s.pbd.items.some(p=>p.rest&&p.kind==='sand'));
 s.gravity(9.81,180);tick(s,55);
 assert(s.pbd.items.reduce((v,p)=>v+p.y,0)<floor-1000);
 s.restore(bed);const x0=s.pbd.items.map(p=>p.x);
 const driver=s.add('cube',190,570);
 s.hold(driver,driver.position);
 for(let i=0;i<28;i++){s.move({x:190+6*i,y:570},i*16);s.tick()}
 assert(s.pbd.items.some((p,i)=>p.kind==='ash'&&p.x>x0[i]+15));
 s.release();
 console.log('standard ash, mixed sand, sleep, gravity, plow and blast OK')
}
{
 // A simultaneous shock must drain the queue, not discard excess hits.
 const s=new S(960,580,60);seed=175;
 for(let j=0;j<4;j++)sample(s,350+75*j,550);
 tick(s,220);
 const total=s.bodies.length,cap=A.Ash.config.maxDeposits;
 assert(total>cap&&s.bodies.every(b=>b.art.brittle));
 s.blast(465,500,false,false);tick(s);
 assert.equal(s.bodies.length,total-cap);
 assert(s.bodies.every(b=>b.art.coalBlow&&s.engine.world.bodies.includes(b)));
 tick(s,Math.ceil(total/cap));
 assert(!s.bodies.length&&!s.engine.world.bodies.some(b=>b.label==='wood'));
 assert(s.pbd.items.length>=20&&s.pbd.items.length<=30);
 console.log('batched impacts',total,cap,s.pbd.items.length)
}
