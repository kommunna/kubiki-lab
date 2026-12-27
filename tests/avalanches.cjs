'use strict';
const assert=require('node:assert/strict');
const S=require('../physics.js'),Trial=require('./avalanche.js');

// Feed known profiles directly into the surface pass. Move the bed, not
// gravity, to exercise both sides and all four screen orientations.
function thresholds(gx,gy,sign,wall=false){
 const {sim,q}=new Trial(S,6);
 sim.engine.gravity.x=gx;sim.engine.gravity.y=gy;
 for(let i=0;i<24;i++)q.put(sim,'sand2',60+10*i,100);
 sim.tick();
 const bank=q.slopes,{pitch,origin}=bank;
 function sample(degrees,blocked=false){
  const slope=Math.tan(degrees*Math.PI/180)*sign;
  for(let i=0;i<24;i++){
   const k=i%12,u=origin+((wall ? .5 : 20.5)+k)*pitch;
   const v=450*gx+300*gy+pitch*(slope*(k-6)+(i>=12?3:0));
   Object.assign(q.items[i],{x:u*gy+v*gx,y:v*gy-u*gx,r:3,vx:0,vy:0,rest:true,support:0})
  }
  q.workCount=24;q.locked.fill(1);
  const solids=blocked?[{bounds:{min:{x:0,y:0},max:{x:900,y:600}}}]:[];
  const result=bank.release(q,solids,gx,gy,1);
  assert.ok(q.items.slice(12).every(p=>p.rest),'woke the core');
  for(const p of q.items)if(!p.rest)assert.ok(sign*(p.vx*gy-p.vy*gx)>0,'uphill slip');
  return result
 }
 if(wall){
  assert.ok(!sample(47)&&!sample(47),'fed a slope into a side wall');
  return
 }
 assert.ok(!sample(34)&&!sample(34),'started below the upper threshold');
 assert.ok(!sample(41)&&!sample(34),'single transient started a slide');
 assert.ok(!sample(41)&&sample(41),'persistent steep face did not slip');
 assert.ok(sample(34),'stopped too early');
 assert.ok(!sample(28)&&!sample(34),'restarted below the upper threshold');
 assert.ok(!sample(42,true)&&!sample(42,true),'pushed a bank against a solid');
 for(let i=0;i<8;i++)sample(45);
 assert.ok(!sample(45),'kept pushing a jammed surface');
 sim.gravity(0,0);sim.tick();assert.equal(q.slopes,null);
 sim.gravity(9.81,0);sim.tick();assert.notEqual(q.slopes,bank);
 sim.clear();assert.equal(q.slopes,null)
}
thresholds(0,1,-1,true);
for(const [x,y] of [[0,1],[1,0],[0,-1],[-1,0]])for(const sign of [-1,1])thresholds(x,y,sign);

function settle(trial,n){
 const {q,sim}=trial;
 let ticks=0;
 while(!q.idle&&ticks<550){sim.tick();ticks++}
 assert.ok(q.idle,'failed to settle');
 assert.equal(q.items.length,n);
 const before=q.items.map(p=>[p.x,p.y]),revision=q.revision;
 for(let i=0;i<120;i++)sim.tick();
 assert.deepEqual(q.items.map(p=>[p.x,p.y]),before);
 assert.equal(q.revision,revision);
 return {ticks,...trial.shape()}
}
function pour(stage,seed){
 const trial=new Trial(S,stage,900,seed);
 for(let i=0;i<1200;i++)trial.slow(i);
 const stats=settle(trial,900);
 console.log('seed',seed,'stage',stage,'ticks',stats.ticks,'height',stats.height.toFixed(1),
  'width',stats.width.toFixed(1),'angle',stats.angle.toFixed(1));
 return stats
}
for(const seed of [21,52,134]){
 const old=pour(5,seed),now=pour(6,seed);
 assert.ok(now.height<old.height*.95&&now.width>old.width,'no lateral spread')
}
function bank(stage,angle){
 const trial=new Trial(S,stage),{sim,q}=trial;
 const slope=Math.tan(angle*Math.PI/180);
 trial.withSeed(()=>{
  for(let j=0;j<57;j++)for(let i=0;i<110;i++){
   const x=85+i*6.7+(j%2)*3.35;
   if(6.7*j<12+(270-Math.abs(x-450))*slope)q.put(sim,'sand2',x,585-j*6.7)
  }
 });
 const stats=settle(trial,q.items.length);
 return {...stats,positions:q.items.map(p=>[p.x,p.y])}
}
for(const a of [22,34])assert.deepEqual(bank(6,a),bank(5,a));
assert.ok(bank(6,46).angle<bank(5,46).angle-2);
console.log('OK: local onset, stop, gravity, obstacles, slow pour, stable banks and sleep')
