'use strict';
const assert=require('node:assert/strict');
const S=require('../physics.js'),SandToss=require('./toss.js');
const Trial=require('./avalanche.js');
function toss(plate,speed,enabled=true){
 const t=new SandToss(S,plate,speed,enabled);
 assert.ok(t.q.idle&&t.grains.length);
 while(t.frame<450&&!t.step()){}
 assert.equal(t.q.items.length,t.count);
 assert.ok(t.q.idle,'a throw must settle');
 return t.height()
}
const slow=toss(false,3),medium=toss(false,8),quick=toss(false,16),blade=toss(true,16);
assert.ok(slow<2&&medium>20&&quick>medium+25);
assert.ok(quick>toss(false,16,false)*2&&blade>toss(true,16,false)+20);
console.log('Median rise after 7 steps (px)',[slow,medium,quick,blade].map(Math.round));
{
 const s=new S(900,600,60),q=s.pbd;s.gravity(9.81,90);
 const p=q.put(s,'sand2',400,300);
 q.launch(s,p,-12,0);assert.equal(p.vx,0);
 q.launch(s,p,0,12);assert.equal(p.vy,0);
 q.launch(s,p,12,4);const {vx,vy}=p;
 assert.ok(vx>7&&vy>2);
 q.launch(s,p,12,4);assert.ok(Math.abs(p.vx-vx)+Math.abs(p.vy-vy)<1e-10);
 for(let i=0;i<15;i++)s.tick();
 assert.ok(p.y>330&&p.vy>vy*.94,'lateral momentum lost in flight')
}
function roll(angle){
 const t=new Trial(S,6,900,21),sim=new S(780,480,60),q=sim.pbd;
 sim.gravity(9.81,0);
 t.withSeed(()=>{
  for(let j=0;j<52;j++)for(let i=0;i<106;i++){
   const x=38+i*6.7+(j%2)*3.35;
   if(6.7*j<24+(740-x)*Math.tan(angle*Math.PI/180))q.put(sim,'sand2',x,465-j*6.7)
  }
 });
 for(let i=0;i<400&&!q.idle;i++)sim.tick();
 const top=Math.min(...q.items.filter(p=>Math.abs(p.x-200)<12).map(p=>p.y-p.r));
 const b=sim.shapes.create(sim,'wood','ellipse',{x:170,y:top-63,w:60,h:60});
 for(let i=0;i<450;i++)sim.tick();
 assert.ok(b.isSleeping&&q.idle);
 return b.position.x-200
}
assert.ok(Math.abs(roll(0))<1&&Math.abs(roll(4))<1&&Math.abs(roll(5))<1&&roll(6)>25);
console.log('OK: lift, sideways momentum, rotated gravity, flat bed and shallow bank');
