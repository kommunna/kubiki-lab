'use strict';
// Run full and local pressures in alternating order on COPIES. Never
// advance the real particles twice. Record both cheap and routed calls.
const assert=require('node:assert/strict'),V=require('./variant.cjs');
const E=V.engine(149,{probe:s=>s.replace('class PBDSand extends Grains','globalThis.PressFlow=PressFlow;class PBDSand extends Grains')});
const s=V.setup(E),c=V.controller(s),P=E.PressFlow;
const move=P.prototype.move,geometry=P.prototype.geometry;
const ref=new P(),test=new P(),rows=[];
P.prototype.geometry=function(sim,b,occupancy){
 if(!occupancy)this.full=true;
 return geometry.apply(this,arguments)
};
let i=0,stress=false;
function trial(flow,sand,sim,solids,press){
 const copy={items:sand.items.map(p=>({...p})),longStroke:sand.longStroke};
 flow.full=false;
 const t=performance.now();
 move.call(flow,copy,sim,solids,press,flow===ref);
 const ms=performance.now()-t;
 return {ms,full:flow.full,state:[copy.items.map(p=>[p.x,p.y,p.support,p.rest]),flow.pending,flow.count,flow.transfers,flow.backlog,
   [...flow.moved.slice(0,copy.items.length)],[...flow.extra.slice(0,flow.backlog)]]}
}
function check(sand,sim,solids,press){
 let a,b;
 const run=f=>trial(f,sand,sim,solids,press);
 if(rows.length%2){b=run(test);a=run(ref)}else{a=run(ref);b=run(test)}
 assert.deepEqual(b.state,a.state,'pressure at '+i);
 rows.push([i,sand.items.length,a.full,a.ms,b.ms,test.local149,test.count])
}
P.prototype.move=function(sand,sim,solids,press,whole){
 if(this!==test&&this!==ref&&!whole&&i>=1830&&i<2300){
  check(sand,sim,solids,press);
  if(!stress&&solids.length>=8&&sand.items.length){
   stress=true;
   const items=Array.from({length:160},()=>({...sand.items[0],x:128,y:112,rest:false}));
   check({items},sim,solids,true);
   const edge=rows.pop();
   console.log(JSON.stringify({edge}))
  }
 }
 return move.apply(this,arguments)
};
for(;i<2300;i++){V.steer(s,i,c);s.tick()}
assert(rows.length>0&&stress);
console.log(JSON.stringify({rows}));
