'use strict';
// Two disjoint free-flight domains. Isolation is exact here: no solids,
// shared supports, pressure, or possible intersection even at swept speed.
const V=require('./variant.cjs'),E=V.engine(151),assert=require('node:assert/strict');
function flight(together,gravity){
 V.seed();
 const s=new E.Sandbox(1280,720,65);s.gravity(gravity,0);
 const slow=s.pbd.put(s,'sand',100,200,0,0);
 if(together)s.pbd.put(s,'sand',1100,110,9,0);
 s.tick();
 return [slow.y,slow.vy,s.pbd.fast]
}
for(const g of [1,9.81]){
 const global=flight(true,g),local=flight(false,g);
 console.log(JSON.stringify({g,global,local}));
 if(g===1)assert.notEqual(local[0],global[0])
}
