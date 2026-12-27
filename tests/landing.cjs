'use strict';
const assert=require('node:assert/strict');
const S=require('../physics.js'),{Body}=require('../vendor/matter.min.js'),Scene=require('./landing.js');
for(const options of [
 {mode:'bridge'},{mode:'bridge',tilt:-22},{mode:'bridge',angle:31,tilt:-22},
 {mode:'step',mirror:true},{mode:'cross',angle:31,material:'stone'},{mode:'step',angle:0,tilt:31}
]){
 const t=new Scene(S,Body,options);
 while(t.warm()){}
 const {sim:s,b}=t;
 const y=b.position.y,mesh=b.art.mesh;
 assert.ok(b.parts.length>2);
 for(let i=0;i<480;i++){
  t.step();
  assert.ok(Number.isFinite(t.travel+b.speed+b.angle));
  assert.equal(s.pbd.items.length,t.count)
 }
 const detail=JSON.stringify([options,t.travelMax,t.rise,t.depth,t.spin,t.last]);
 assert.equal(b.art.mesh,mesh,'unexpected damage');
 assert.ok(t.travelMax<10&&t.spin<.85,'launched sideways '+detail);
 assert.ok(t.rise<2,'excessive rise '+detail);
 assert.ok(b.position.y>y+50&&t.depth>4&&t.depth<65,'did not seat in the bed '+detail);
 assert.ok(s.pbd.idle&&b.isSleeping,'still moving '+detail);
 const rest=b.position.y;
 s.pbd.clear();
 for(let i=0;i<120;i++)s.tick();
 assert.ok(b.position.y>rest+15,'lost support '+detail)
}
// An incoming horizontal impulse must survive the first contact.
{
 const t=new Scene(S,Body,{mode:'step',angle:0});
 while(t.warm()){}
 const {b,sim:s}=t;
 Body.setVelocity(b,{x:3,y:0});
 while(!s.pbd.tracks.get(b)&&t.frame<100)t.step();
 assert.ok(t.travel>20&&s.pbd.tracks.get(b)&&b.velocity.x>.2,'landing cancelled a throw')
}
console.log('OK: compound landings, local compaction, mirror, rebound, rest, removal and throw');
