'use strict';
const assert=require('node:assert/strict');
const S=require('../physics.js'),{Body}=require('../vendor/matter.min.js');
const random=Math.random;
let seed=21;
Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
function run(sim,n){for(let i=0;i<n;i++)sim.tick()}
function valid(sim,n){
 assert.equal(sim.pbd.items.length,n);
 for(const p of sim.pbd.items){
  assert.ok(p.x>=p.r-.01&&p.y>=p.r-.01&&p.x<=sim.w-p.r+.01&&p.y<=sim.h-p.r+.01);
  assert.ok(Number.isFinite(p.vx+p.vy))
 }
}
{
 // Compare incremental support against a fresh scan on exactly the
 // same predictions. Check pair order as well as which grains touch.
 const sim=new S(900,600,60),q=sim.pbd;
 for(let i=0;i<256;i++)q.put(sim,'sand2',40+i%32*6,110+Math.floor(i/32)*6);
 sim.tick();
 const n=q.items.length,g=q.pitch;
 q.locked.fill(1);
 for(let i=0;i<n;i++){
  q.x[i]=40+i%32*6;q.y[i]=110+Math.floor(i/32)*6;
  q.radii[i]=3
 }
 function compare(excluded=-1){
  let m=0;
  for(let i=0;i<n;i++)if(i!==excluded)q.work[m++]=i;
  const cached=q.cache,priorDegree=q.degree.slice(),priorSeat=q.seat.slice();
  q.cache=null;q.cacheSupports=false;
  const fresh=q.neighbours(m,g,0,1);
  const expected=q.pairs.slice(0,fresh),degree=q.degree.slice(),seat=q.seat.slice();
  q.degree.set(priorDegree);q.seat.set(priorSeat);
  q.cache=cached;q.cacheSupports=true;
  const count=q.neighbours(m,g,0,1);
  assert.deepEqual(q.pairs.slice(0,count),expected);
  for(let a=0;a<m;a++){
   const i=q.work[a];
   assert.equal(q.degree[i],degree[i]);
   assert.equal(q.seat[i],seat[i])
  }
 }
 compare();compare();
 assert.ok(q.cache.dirty.every(v=>!v),'stationary cells should reuse support');
 q.locked[33]=0;q.x[33]+=.4;compare();
 assert.equal(q.cache.dirty[q.cache.cell[255]],0,'distant contacts should remain cached');
 q.x[33]+=138;compare(); // change both origin and destination
 q.locked[33]=1;compare();
 compare(129);compare(); // a grain leaves the work set, then comes back
 for(let i=0;i<35;i++)q.x[i]=q.y[i]=80;
 compare();assert.ok(!q.cacheSupports,'dense painted overlaps must use the capped search')
 seed=21;
}
{
 const sim=new S(900,600,60);
 sim.paused=true;sim.add('sand2',200,70);sim.add('sand',200,70);
 const state=sim.snapshot();run(sim,8);
 assert.deepEqual(sim.pbd.items,state.pbd);assert.equal(sim.grains.items.length,30);assert.equal(sim.grains,sim.pbd);
 sim.clear();assert.equal(sim.pbd.items.length,0);
 sim.restore(state);sim.paused=false;
 assert.equal(sim.pbd.items.length,30);sim.shapes.erase(sim,{x:200,y:40},{x:200,y:120},44);
 assert.equal(sim.pbd.items.length,0);assert.equal(sim.grains.items.length,0);
 sim.gravity(0,0);sim.add('sand2',300,260);run(sim,30);
 assert(sim.pbd.items.every(p=>Math.abs(p.y-260)<18));
 sim.gravity(9.81,90);run(sim,140);valid(sim,15);
 assert.ok(sim.pbd.items.every(p=>p.x<60))
}
{
 const sim=new S(900,600,60);
 const wall=sim.shapes.create(sim,'cube','rectangle',{x:0,y:400,w:900,h:10});
 Body.setStatic(wall,true);
 for(let i=0;i<550;i++)sim.pbd.put(sim,'sand2',200+(i%70)*6.7,99+Math.floor(i/70)*7);
 run(sim,180);valid(sim,550);
 assert.ok(sim.pbd.items.every(p=>p.y<400),'thin shelf');
 sim.remove(wall);run(sim,180);
 assert.ok(sim.pbd.items.every(p=>p.y>420),'wake on support removal')
}
{
 const sim=new S(900,600,60);
 for(let i=0;i<60;i++){sim.lab.pour('sand2',450,120,15);run(sim,3)}
 run(sim,450);valid(sim,900);
 assert.ok(sim.pbd.idle,'bed should go to sleep');
 const ps=sim.pbd.items;
 const top=Math.min(...ps.map(p=>p.y));
 assert.ok(top<530&&top>320);
 const before=ps.map(p=>[p.x,p.y]);run(sim,25);
 assert.deepEqual(ps.map(p=>[p.x,p.y]),before);
 const b=sim.add('cube',450,135);
 run(sim,160);assert.ok(b.position.y<545,'body should rest on pile');
 sim.hold(b,b.position,[b],0);
 for(let i=0;i<10;i++){sim.move({x:450+17*i,y:564},16*i);sim.tick()}
 run(sim,20);valid(sim,900);
 assert.ok(ps.filter(p=>p.x>641).length>45,'sweep');
 sim.release();sim.remove(b);run(sim,120);
 sim.blast(620,560,false,false);run(sim,6);
 assert.ok(ps.filter(p=>p.vy< -2).length>10,'blast');
 run(sim,140);valid(sim,900)
}
{
 // A tall, unsupported column slumps, then must stop breathing under its
 // own weight. Measure actual positions as well as the solver's idle flag.
 seed=21;
 const sim=new S(900,600,60);
 sim.gravity(9.81,0);
 const sand=sim.pbd,ps=sand.items,cols=55;
 for(let i=0;i<3200;i++){
  sand.put(sim,'sand2',450+(i%cols-27)*60*.112,12+Math.floor(i/cols)*60*.113)
 }
 run(sim,420);valid(sim,3200);
 assert.ok(sand.idle,'deep pile never settled');
 const before=ps.map(p=>[p.x,p.y]),revision=sand.revision;
 run(sim,120);
 assert.deepEqual(ps.map(p=>[p.x,p.y]),before);
 assert.equal(sand.revision,revision,'sleeping bed must reuse the rendered layer');

 // Fast grains on the right switch the time step. There must be no
 // pressure wave through the base on the opposite side.
 const base=ps.filter(p=>p.x<410&&p.y>520).map(p=>[p,p.x,p.y]);
 assert.ok(base.length>300);
 let drift=0;
 for(let f=0;f<100;f++){
  if(f%3===0)sim.lab.pour('sand2',765,72,3);
  sim.tick();
  assert.ok(sand.workCount<ps.length/2,'a narrow stream should not scan the entire bed for contacts');
  for(const [p,x,y] of base)drift=Math.max(drift,Math.hypot(p.x-x,p.y-y))
 }
 assert.ok(drift<.3,'distant ripple: '+drift);
 run(sim,300);valid(sim,3302);assert.ok(sand.idle);
 for(let f=0;f<12;f++){sim.lab.pour('sand2',450,490,3);run(sim,3)}
 run(sim,300);valid(sim,3338);
 assert.ok(sand.idle,'grains painted inside the bed must find space');
 for(const p of ps.slice(-36))for(const q of ps){
  if(q!==p)assert.ok(Math.hypot(p.x-q.x,p.y-q.y)>.75*(p.r+q.r),'trapped inside a sleeping grain')
 }
 sim.gravity(9.81,90);run(sim,25);
 assert.ok(!sand.idle&&ps.some(p=>p.vx<-1),'gravity must wake resting layers');
}
{
 // Two independently supported heaps. The falling left heap crosses
 // several tile boundaries while the right shelf must remain asleep.
 seed=21;
 const sim=new S(1300,810,60),q=sim.pbd;
 function shelf(x){
  const b=sim.shapes.create(sim,'cube','rectangle',{x:x-218,y:465,w:436,h:16});
  Body.setStatic(b,true);
  const grains=Array.from({length:580},(_,i)=>
   q.put(sim,'sand2',x+(i%29-14)*6.8,130+Math.floor(i/29)*7));
  return {b,grains}
 }
 const left=shelf(245),right=shelf(1055);
 run(sim,400);assert.ok(q.idle);
 const stationary=()=>right.grains.map(p=>[p.x,p.y,p.support]);
 const before=stationary();
 const passing=sim.add('cube',650,150);
 run(sim,5);assert.ok(q.idle);assert.equal(q.workCount,0);
 sim.remove(passing);sim.remove(left.b);
 sim.tick();
 assert.ok(q.workCount>0&&q.workCount<=left.grains.length);
 const distant=new Set(right.grains);
 for(let i=0;i<q.workCount;i++)assert.ok(!distant.has(q.items[q.work[i]]));
 run(sim,360);
 assert.ok(q.idle&&left.grains.every(p=>p.y>620),'support loss must propagate up through the tiles');
 assert.deepEqual(stationary(),before);

 // Removal compacts the array and moves the indices of the entire
 // right heap. Its sleep state and shelf contacts must follow the grains.
 sim.shapes.erase(sim,{x:10,y:780},{x:540,y:780},30);
 const top=q.items.filter(p=>p.x<540&&p.y<730);
 assert.ok(top.length>0);
 sim.tick();assert.ok(q.workCount>0&&q.workCount<q.items.length/2);
 run(sim,300);
 assert.ok(q.idle&&top.every(p=>p.y>745),'unsupported sand stayed suspended after erasing');
 assert.deepEqual(stationary(),before);

 sim.wind(245,800,0,-1,3);sim.tick();
 assert.ok(q.workCount>0&&q.workCount<q.items.length/2,'wind must reactivate only local grains');
 assert.deepEqual(stationary(),before);
 sim.gravity(9.81,90);sim.tick();
 assert.equal(q.workCount,q.items.length,'all tiles need a new support check after rotation')
}
{
 seed=21;
 const sim=new S(800,550,52);
 sim.gravity(0,0);
 for(let i=0;i<1600;i++)sim.pbd.put(sim,'sand2',400+(i%40-19.5)*52*.112,12+Math.floor(i/40)*52*.113);
 run(sim,100);sim.gravity(274,0);run(sim,400);valid(sim,1600);
 assert.ok(sim.pbd.idle,'high gravity must not pump energy into the bed');
 assert.ok(sim.pbd.items.every(p=>p.y>210));
}
{
 // A staggered contact can carry a load across a column boundary, but
 // moving the same grain out of contact must leave a real gap.
 const sim=new S(600,450,60),q=sim.pbd;
 sim.gravity(9.81,0);sim.add('cube',300,50);
 const edge=40*sim.w/Math.floor(sim.w/(sim.size*.098));
 for(const [x,y] of [[edge-1.6,447],[edge+1.6,442],[500,447]])q.put(sim,'sand2',x,y).r=3;
 sim.tick();assert.equal(q.surface[40],1,'missed diagonal support');
 q.items[1].y=430;q.items[1].rest=false;
 sim.tick();assert.equal(q.surface[40],-1,'support across empty space')
}
{
 // Uneven loading at rest must not roll a supported body. A real edge
 // or an off-centre impact should still turn it.
 function rotation(x,speed){
  const sim=new S(600,450,60);sim.gravity(9.81,0);
  const b=sim.add('cube',300,50);
  for(let i=0;i<3;i++){
   const p=sim.pbd.put(sim,'sand2',x+i*6,447);p.r=3;p.rest=true
  }
  Body.setPosition(b,{x:300,y:445-(b.bounds.max.y-b.position.y)});
  Body.setVelocity(b,{x:0,y:speed});
  sim.tick();return b.angularVelocity
 }
 assert.equal(rotation(292,1),0);
 assert.ok(rotation(282,1)>0&&rotation(306,1)<0);
 assert.ok(Math.abs(rotation(292,7))>1e-5)
}
{
 // A small residual spin should die out in either direction. A hard
 // spin or a sideways throw should still get the normal impact response.
 function afterLanding(omega,vx=0){
  seed=21;
  const sim=new S(600,450,60);sim.gravity(9.81,0);
  const b=sim.add('cube',300,50);
  for(let i=-12;i<=12;i++){
   const p=sim.pbd.put(sim,'sand2',300+i*6,447);
   p.r=3;p.y=447;p.rest=true
  }
  Body.setPosition(b,{x:300,y:444-(b.bounds.max.y-b.position.y)});
  run(sim,60);
  Body.setVelocity(b,{x:vx,y:0});Body.setAngularVelocity(b,omega);
  sim.tick();return b.angularVelocity
 }
 for(const sign of [-1,1]){
  assert.ok(Math.abs(afterLanding(sign*.0006))<1e-8);
  assert.ok(sign*afterLanding(sign*.09)>.05);
  assert.ok(sign*afterLanding(sign*.0006,6)>.0003)
 }
}
for(const layout of [107,21]){
 // The first bed used to lose 46 px of height. In the second the block
 // kept turning another 15 degrees after the initial impact.
 seed=layout;
 const sim=new S(365,760,60),q=sim.pbd;sim.gravity(9.81,0);
 for(let i=0;i<4350;i++)q.put(sim,'sand2',sim.w/2+(i%51-25)*60*.112,12+Math.floor(i/51)*60*.113);
 for(let i=0;i<500&&!q.idle;i++)sim.tick();
 assert.ok(q.idle);
 const b=sim.add('iron',180,70);
 let low=Infinity,high=-Infinity,rotation=0;
 for(let f=0;f<900;f++){
  const before=b.angle;
  sim.tick();
  if(f<100)continue;
  if(f>100)rotation+=Math.abs(b.angle-before);
  low=Math.min(low,b.position.y);high=Math.max(high,b.position.y)
 }
 assert.ok(b.inverseInertia>0&&low>265&&high<300,'unexpected landing depth');
 assert.ok(high-low<2,'lost support after landing: '+(high-low));
 assert.ok(rotation<Math.PI/180,'continued rocking on the bed: '+rotation);
 assert.ok(q.idle,'resting load kept the bed moving');
 assert.ok(b.isSleeping&&b.speed===0&&b.angularSpeed===0,'bed slept while its load stayed active');
 q.clear();run(sim,100);assert.ok(b.position.y>700,'invisible support after clearing sand')
}
{
 // A sleeping load must follow its local contacts, including after undo.
 seed=21;
 const sim=new S(900,600,60),q=sim.pbd;sim.gravity(9.81,0);
 for(let i=0;i<1800;i++)q.put(sim,'sand2',30+i%125*6.7,140+Math.floor(i/125)*7);
 run(sim,230);
 const left=sim.add('iron',220,70),right=sim.add('cube',668,70);
 run(sim,360);
 assert.ok(q.idle&&left.isSleeping&&right.isSleeping);
 const pose=b=>[b.position.x,b.position.y,b.angle];
 const a=pose(left),z=pose(right),state=sim.snapshot();
 const revision=q.revision;
 run(sim,120);
 assert.deepEqual(pose(left),a);assert.deepEqual(pose(right),z);
 assert.equal(q.revision,revision);
 sim.shapes.erase(sim,{x:140,y:a[1]+64},{x:300,y:a[1]+64},32);
 sim.tick();
 assert.ok(!left.isSleeping&&right.isSleeping,'only the undermined load should wake');
 run(sim,120);
 assert.ok(left.position.y>a[1]+30);
 assert.deepEqual(pose(right),z);

 sim.restore(structuredClone(state));sim.gravity(9.81,0);
 run(sim,90);
 const [iron,cube]=sim.bodies;
 assert.ok(q.idle&&iron.isSleeping&&cube.isSleeping);
 assert.deepEqual(pose(iron),a);assert.deepEqual(pose(cube),z);
 assert.deepEqual(q.items,state.pbd,'undo must not compact the bed again');
 Body.setVelocity(iron,{x:3,y:-5});sim.tick();
 assert.ok(!iron.isSleeping&&iron.position.y<a[1]-3,'lost external impulse');
 assert.ok(cube.isSleeping);
 sim.gravity(9.81,90);sim.tick();
 assert.ok(!cube.isSleeping&&!q.idle,'gravity change must wake the bed and its loads')
}
Math.random=random;
console.log('OK: PBD, pause, undo, eraser, gravity, sleep, thin shelf, load, sweep, blast, pressure and local wake')
