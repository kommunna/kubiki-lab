'use strict';
// Run separately from the benchmark so frame timing never decides correctness.
const assert=require('node:assert/strict');
const S=require('../physics'),Shapes=require('../shapes'),{Body}=require('../bodies');
const {Ash}=Shapes;
let seed=175;
Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
function tick(s,n=1){while(n-->0)s.tick()}
function sample(s,x=450,y=570){
 const b=s.add('wood',x,y);s.burnout(b);return b
}
function duration(s,b){
 let ticks=0;
 while(s.bodies.includes(b)&&ticks<120){tick(s);ticks++}
 assert(!s.bodies.includes(b));return ticks
}
const at=(x,y)=>({x,y});
{
 const s=new S(900,600,60),b=s.add('wood',450,570),before=[b.mass,b.density,b.restitution];
 for(let j=0;j<60;j++){s.flame(450,570,3);s.tick()}
 assert(b.art.fire);tick(s,100);
 assert(b.art.embers.size&&b.art.charred.size&&!b.art.brittle);
 assert(b.mass<before[0]&&b.mass>before[0]*Ash.config.density);
 tick(s,370);
 assert(b.art.brittle&&!b.art.fire&&b.art.charred.size===312);
 assert(!s.ashFx.length&&!s.pbd.items.length&&s.bodies.length===1);
 assert(b.density<before[1]&&b.restitution<=before[2]&&b.art.strength<.05);
 const original=structuredClone(s.snapshot());
 const p=at(b.position.x-29,b.position.y);
 for(let i=0;i<100;i++)assert.equal(s.pick(p),b);
 assert(!b.art.ashWave);s.hold(b,p);
 assert(!s.grab&&b.art.ashWave.size===312);tick(s,6);
 assert(!s.pick(p)&&s.pick(at(472,570))===b);
 assert(s.pbd.items.every(p=>p.x<445));
 assert(!s.ashFx.some(p=>p.k===3));
 s.paused=true;const stopped=s.snapshot();tick(s,60);
 assert.deepEqual(s.snapshot(),stopped);
 s.paused=false;
 const elapsed=6+duration(s,b);
 assert(elapsed>=18&&elapsed<=48);
 tick(s,155);
 assert(!s.ashFx.length&&s.pbd.items.length>30);
 assert(!s.pick(at(450,570))&&!s.engine.world.bodies.includes(b));
 assert(!s.engine.pairs.list.some(p=>p.collision.parentA===b||p.collision.parentB===b));
 assert(s.pbd.items.every(p=>p.kind==='ash'&&p.y>535));
 const bed=s.snapshot(),floor=s.pbd.items.reduce((v,p)=>v+p.y,0);
 s.gravity(9.81,180);tick(s,55);
 assert(s.pbd.items.reduce((v,p)=>v+p.y,0)<floor-1000);
 s.restore(bed);const x0=s.pbd.items.map(p=>p.x);
 const driver=s.add('cube',370,570);
 s.hold(driver,driver.position);
 for(let i=0;i<28;i++){s.move(at(370+6*i,570),i*16);s.tick()}
 assert(s.pbd.items.some((p,i)=>p.x>x0[i]+15));
 s.release();
 s.restore(stopped);assert(s.bodies[0].art.ashWave?.size);
 tick(s,90);assert.equal(s.bodies.length,0);
 s.restore(original);assert(s.pbd.items.length===0&&s.bodies[0].art.brittle);
 s.ignite(s.bodies[0]);assert(!s.bodies[0].art.fire);
 console.log('burn, rest, edge, pause, deposit, gravity, plow and undo',elapsed,'ticks')
}
{
 const s=new S(900,600,60),base=s.add('cube',450,570),b=s.add('wood',450,510);
 tick(s,120);s.ignite(b);tick(s,600);
 assert(b.art.brittle&&s.bodies.includes(b)&&!s.pbd.items.length);
 const weight=s.add('iron',450,170);let wait=0;
 while(!b.art.ashWave?.size&&wait++<90)s.tick();
 assert(b.art.ashWave?.size&&b.art.ashY<5);
 const dt=duration(s,b);assert(dt<30);
 assert(s.bodies.includes(base)&&s.bodies.includes(weight));
 console.log('resting on another object and impact from above',dt,'ticks')
}
{
 const s=new S(900,600,60),b=sample(s,420,150);
 tick(s,16);assert(!b.art.ashWave);
 const t=duration(s,b);assert(t>30&&t<95);
 assert(s.pbd.items.length>15);
 const a=sample(s,310,570),c=sample(s,775,570);
 s.blast(230,560,false,false);assert(a.art.ashWave?.size&&!c.art.ashWave);
 tick(s,60);assert(!s.bodies.includes(a)&&s.bodies.includes(c));
 console.log('fall and blast')
}
{
 const s=new S(900,600,60),b=Shapes.create(s,'wood','rectangle',{x:200,y:540,w:300,h:60});
 const m=b.art.mesh,initial=m.cells.size;
 const x=i=>i-Math.round(i/65536)*65536;
 const left=[...m.cells].filter(i=>x(i)<16),right=[...m.cells].filter(i=>x(i)>72);
 Ash.spent(s,b,m,[...left,...right]);
 assert(!s.touchAsh(at(350,570)));assert(s.touchAsh(at(202,570)));
 assert.equal(b.art.ashWave.size,left.length);
 tick(s,70);
 assert.equal(b.art.mesh.cells.size,initial-left.length);
 assert.equal(b.art.charred.size,right.length);
 assert(s.pick(at(350,570))&&s.pick(at(490,570))&&!s.pick(at(225,570)));
 assert(Shapes.bendHandle(s,b,at(330,570)));
 console.log('disconnected spent ends, intact flexible core')
}
{
 const s=new S(900,600,60);
 const items=[200,320,460,650].map(x=>sample(s,x));
 assert(s.pushFinger(at(135,570),at(215,570),8,80));
 assert(items[0].art.ashWave?.size&&!items[1].art.ashWave);
 tick(s,5);assert(s.touchAsh(at(215,570),at(490,570),0,100));
 assert(items[1].art.ashWave&&items[2].art.ashWave&&!items[3].art.ashWave);
 assert(items[1].art.ashVX>0);
 let sparks=false,types=new Set();
 for(let i=0;i<60;i++){
  tick(s);
  for(const p of s.ashFx){types.add(p.k);if(p.k===3)sparks=true}
 }
 assert(sparks&&types.size===4);
 assert.equal(s.bodies.length,1);assert.equal(s.bodies[0],items[3]);
 tick(s,130);assert(!s.ashFx.length&&s.ashPool.length);
 s.pushFinger(at(120,590),at(520,590),25,70);
 assert(s.ashFx.some(p=>p.k===2));
 s.clear();assert.equal(s.ashFx.length+s.ashPool.length,0);
 console.log('continuous swipe, hot particles, pool and lifting settled ash')
}
{
 const s=new S(900,600,60);
 s.gravity(0,0);
 const b=Shapes.create(s,'wood','ring',{x:220,y:200,w:160,h:160});
 s.burnout(b);Body.setAngle(b,.56);
 assert(!s.touchAsh(b.position));
 const c=s.copySelection([b]);
 const clone=s.pasteSelection(c,300,0).bodies[0];
 assert.notEqual(b.art.charred,clone.art.charred);
 assert(s.touchAsh(at(150,280),at(280,280)));tick(s,120);
 assert(!s.bodies.includes(b)&&s.bodies.includes(clone)&&clone.art.brittle);
 console.log('rotated ring, opening and independent copy')
}
{
 // The two bodies start in contact. Let the island sleep before pressing.
 const s=new S(900,600,60),b=sample(s),weight=s.add('cube',450,510);
 tick(s,180);
 assert(b.art.brittle&&!b.art.ashWave&&!s.pbd.items.length);
 s.hold(weight,weight.position,[weight],0);
 tick(s,4);
 assert(!b.art.ashWave);
 for(let i=1;i<=6;i++){s.move(at(450,510+5*i),16*i);s.tick()}
 assert(b.art.ashWave?.size||!s.bodies.includes(b));
 s.release();tick(s,70);
 assert(!s.bodies.includes(b)&&s.bodies.includes(weight)&&s.pbd.items.length>30);
 console.log('resting load, then renewed pressure')
}
{
 const s=new S(900,600,60),b=sample(s);
 const top=at(450,542);
 s.paused=true;assert(!s.touchAsh(top));s.paused=false;
 assert(s.touchAsh(top));tick(s,8);
 const before=s.snapshot(),particles=s.ashFx.length;
 s.wind(420,535,1,0,1.3,4);s.blow();
 assert(s.ashFx.some((p,i)=>p.vx>before.ashFx[i].vx));
 assert.equal(s.ashFx.length,particles);
 const vx=s.ashFx[0].vx;
 s.resize(1800,1200,120);assert.equal(s.ashFx[0].vx,2*vx);
 tick(s,100);assert(!s.bodies.includes(b)&&s.pbd.items.length>30);
 console.log('air flow, protected pause, rescale during collapse')
}
