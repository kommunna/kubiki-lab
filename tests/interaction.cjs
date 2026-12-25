'use strict';
const assert=require('node:assert/strict');
const S=require('../physics.js'),{Body}=require('../vendor/matter.min.js');
function run(s,n){for(let i=0;i<n;i++)s.tick()}
{
 const s=new S(900,600,60);
 const b=s.shapes.create(s,'iron','rectangle',{x:150,y:545,w:440,h:55});
 s.nail(b,{x:160,y:570});s.nail(b,{x:570,y:570});
 const at=x=>s.shapes.metalAt(b,{x,y:570});
 const heat=n=>{for(let i=0;i<n;i++){s.heatAt(175,565,6,.1);s.tick()}};
 heat(50);assert.ok(at(175)>.25&&at(335)<.04);
 heat(330);assert.ok(at(175)>.85&&at(335)>.15&&at(550)<.06);
 const snap=s.snapshot();s.restore(snap);
 assert.ok(s.bodies[0].art.temper instanceof Map)
}
{
 const events=[],s=new S(460,380,60,id=>events.push(id));s.gravity(0,0);
 const b=s.add('rubber',220,187);
 Body.setVelocity(b,{x:18,y:12});run(s,150);
 assert.deepEqual(events,['restless']);
 s.clear();for(let i=0;i<48;i++)s.add('rubber',150,150);
 assert.equal(events.length,1);
 s.add('rubber',160,160);s.add('rubber',160,160);
 assert.deepEqual(events,['restless','fifty'])
}
for(const n of [9,10]){
 const events=[],s=new S(1200,600,60,id=>events.push(id));s.gravity(0,0);
 const root=s.add('bomb',300,300);
 for(let i=0;i<n;i++){
  const b=s.add('bomb',470+80*(i%5),240+Math.floor(i/5)*100,0,0,{seconds:20});
  Body.setStatic(b,true)
 }
 s.explode(root);assert.equal(events.length,0);
 run(s,60);assert.equal(s.bodies.length,0);
 assert.deepEqual(events,n===10?['oppenheimer']:[])
}
console.log('OK: local conduction, rubber flight and cumulative spawns, chain detonation');
function bendAt(x){
 const sim=new S(900,620,60);sim.gravity(0,0);
 const b=sim.shapes.create(sim,'iron','rectangle',{x:220,y:300,w:400,h:45});
 sim.nail(b,{x:235,y:322});sim.nail(b,{x:605,y:322});
 for(let i=0;i<200;i++){sim.heatAt(310,305,6,.1);sim.tick()}
 const box=sim.add('iron',x,145);

 Body.setVelocity(box,{x:0,y:15});
 const {mass,area}=b,m=b.art.mesh;
 for(let i=0;i<12;i++)sim.tick();
 assert.ok(Math.abs(mass-b.mass)<1e-5&&Math.abs(area-b.area)<1e-5);
 return b.art.mesh.bottom-b.art.mesh.top-(m.bottom-m.top)
}

assert.ok(bendAt(310)>bendAt(530));
