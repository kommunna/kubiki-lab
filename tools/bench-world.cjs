'use strict';
// Time only scene membership changes and preparing the next sweep.
// No drawing, physics, body creation or assertions in the timed region.
const assert=require('node:assert/strict');
const old=require('./reference.cjs')(121),{Composite,Detector}=old.Matter;
const make=require('../tests/contour-scene');
const scenes=[make(old.Sandbox,old.Shapes,old.RigidBodies),
 make(require('../physics'),require('../shapes'),require('../bodies'))];
function prepare(engine){
 const {world,detector}=engine;
 // Same order as v121 Rigid.step.
 const bodies=Composite.allBodies(world);
 Composite.allConstraints(world);
 if(world.isModified){
  Detector.setBodies(detector,bodies);
  Composite.setModified(world,false,false,true)
 }
}
function setup(k,n){
 const s=scenes[k].linked('net'),e=s.engine,w=e.world;
 const initial=w.bodies.slice(),links=w.constraints.slice();
 const members=s.bodies.slice(-n);
 assert.equal(links.length,186);
 // Return one connected set to the scene in its original order.
 const items=members.concat(links.filter(j=>members.includes(j.bodyA)||members.includes(j.bodyB)));
 const expected=links.filter(j=>!items.includes(j)).concat(items.slice(n));
 const run=k?()=>{
  w.remove(items);w.add(items);w.begin(e.detector);w.end()
 }:()=>{
  Composite.remove(w,items);Composite.add(w,items);prepare(e)
 };
 function verify(){
  for(const list of [w.bodies,e.detector.bodies,w.constraints]){
   const order=list===w.constraints?expected:initial;
   assert.equal(list.length,order.length);
   for(let i=0;i<list.length;i++)assert.equal(list[i],order[i])
  }
 }
 run();verify();
 return {run,verify,links:items.length-n}
}
for(const n of [1,12,96]){
 const pair=[setup(0,n),setup(1,n)],times=[[],[]],batch=100;
 assert.equal(pair[0].links,pair[1].links);
 for(let pass=-12;pass<80;pass++)for(let j=0;j<2;j++){
  const k=(pass+j)&1,{run,verify}=pair[k];
  const t=performance.now();
  for(let i=0;i<batch;i++)run();
  const elapsed=(performance.now()-t)/batch;
  verify();
  if(pass>=0)times[k].push(elapsed)
 }
 console.log(n,pair[0].links,JSON.stringify(times.map(values=>{
  values.sort((a,b)=>a-b);
  return [values[40],values[76]]
 })))
}
