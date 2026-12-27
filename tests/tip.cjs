'use strict';
const assert=require('node:assert/strict');
const S=require('../physics.js'),{Body}=require('../vendor/matter.min.js'),Scene=require('./tip.js');
function run(options,steps){
 const t=new Scene(S,Body,options);
 while(t.warm()){}
 for(let f=0;f<steps;f++){
  t.step();assert.equal(t.sim.pbd.items.length,t.count);
  assert.ok(Number.isFinite(t.b.angle+t.b.speed+t.travel))
 }
 for(const p of t.sim.pbd.items)assert.ok(p.x>=0&&p.x<=t.sim.w&&p.y>=0&&p.y<=t.sim.h&&Number.isFinite(p.vx+p.vy));
 return t
}
for(const options of [{material:'wood'},{material:'iron',mirror:true},{material:'ice'},
                      {material:'stone',angle:77},{vertical:true,angle:70,mirror:true}]){
 const t=run(options,360);
 assert.ok(t.flat<160,'a shallow contact should give way');
 assert.ok(Math.abs(t.tilt)<5&&t.b.isSleeping,'lingering spin')
}
const deep=run({depth:48},360);
assert.ok(deep.b.isSleeping&&deep.tilt>6,'a buried end must still carry a load');
const small=run({mode:'pile'},540);
assert.ok(small.flat<100&&small.displaced>small.count*.75&&small.b.isSleeping&&small.sim.pbd.idle);
const raised=run({mode:'pile',rows:15},540);
assert.ok(raised.tilt<-8&&raised.b.isSleeping,'floor and mound should support both ends');
raised.sim.pbd.clear();
for(let i=0;i<180;i++)raised.step();
assert.ok(Math.abs(raised.tilt)<1,'invisible support after clearing sand');
console.log('OK: tip contact, opposite end, material, depth, pile displacement and support removal');
const roll=run({mode:'roll',material:'iron',radius:55,angle:8,seed:134},360);
assert.ok(roll.travel>150&&roll.b.angle>2,'lost momentum in a shallow rut');
const flat=run({mode:'roll',material:'iron',radius:55,angle:0,seed:134},360);
assert.ok(Math.abs(flat.travel)<1&&flat.b.isSleeping,'spontaneous rolling');
console.log('OK: continued rolling on a bank and rest on a flat bed');
