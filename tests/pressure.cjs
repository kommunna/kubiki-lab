'use strict';
const assert=require('node:assert/strict');
const Sandbox=require('../physics.js');
const {Body}=require('../vendor/matter.min.js');
const random=Math.random;
let seed=135;
Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
function run(sim,n){for(let i=0;i<n;i++)sim.tick()}
function bed(wall=false){
 const sim=new Sandbox(720,450,60);
 seed=135;
 if(wall){
  const plate=sim.shapes.create(sim,'cube','rectangle',{x:300,y:90,w:10,h:360});
  Body.setStatic(plate,true)
 }
 for(let j=0;j<26;j++)for(let i=0;i<122;i++){
  const x=(i+.5)*720/122;
  if(!wall||x>=315)sim.grains.put(sim,'sand',x,445-5.9*j)
 }
 run(sim,130);
 return sim
}
function intact(sim,count){
 assert.equal(sim.grains.items.length,count);
 assert.ok(sim.grains.items.every(p=>p.x>=0&&p.x<=720&&p.y>=0&&p.y<=450&&Number.isFinite(p.vx+p.vy)));
 assert.ok(!sim.grains.patch,'pressure must clear after the stroke')
}
for(const frames of [1,4]){
 const sim=bed(),ps=sim.grains.items;
 const underneath=()=>ps.filter(p=>Math.abs(p.x-360)<27&&p.y>=380).length;
 const start=underneath(),count=ps.length;
 const swept=ps.filter(p=>Math.abs(p.x-360)<28&&p.y>300&&p.y<400);
 const b=sim.add('cube',360,226);
 sim.hold(b,b.position,[b],0);
 for(let i=1;i<=frames;i++){
  sim.move({x:360,y:226+144*i/frames},16*i);sim.tick()
 }
 assert.ok(underneath()<start*1.45,'rapid compression still packs two layers into one');
 run(sim,6);
 for(const dir of [-1,1])assert.ok(swept.filter(p=>dir*(p.x-360)>31).length>swept.length*.18,'sand must vent past both shoulders');
 intact(sim,count)
}
{
 const sim=bed(true),ps=sim.grains.items,count=ps.length;
 const top=Math.min(...ps.filter(p=>Math.abs(p.x-360)<80).map(p=>p.y));
 sim.blast(360,390,false,false);
 run(sim,15);
 const spray=ps.filter(p=>p.y<top-24);
 assert.ok(spray.length>100,'a buried blast must reach the free surface');
 assert.ok(spray.filter(p=>p.x>360).length>spray.length*.65,'the open side must carry more of the spray');
 run(sim,60);
 assert.ok(ps.every(p=>p.x>=305),'sand crossed the thin plate');
 intact(sim,count)
}
{
 const sim=bed(),ps=sim.grains.items,count=ps.length;
 const b=sim.add('cube',190,398);
 sim.hold(b,b.position,[b],0);
 sim.move({x:400,y:398},16);sim.tick();
 const bins=new Map();
 for(const p of ps){
  const k=Math.floor(p.x/18)+40*Math.floor(p.y/18);
  bins.set(k,(bins.get(k)||0)+1)
 }
 assert.ok(Math.max(...bins.values())<50,'a long horizontal sweep stacked grains on the leading edge');
 run(sim,10);intact(sim,count)
}
Math.random=random;
console.log('OK: fast plunge, lateral escape, asymmetric blast, thin wall, long scoop and grain conservation');
