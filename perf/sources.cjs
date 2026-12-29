'use strict';
const fs=require('fs'),{engine,seed,counts,Canvas}=require('./variant.cjs');
const rows=[],pair=[true,false].map(no4=>{
 const E=engine(144,{no4,probe:src=>src.replace('function fireSources(f,sim,particles,gx,gy,time){','function fireSources(...a){const t=performance.now();try{return emit(...a)}finally{globalThis.cost+=performance.now()-t}}function emit(f,sim,particles,gx,gy,time){').replace('roots.set(tile.jets,count);','globalThis.hits++;$&')});
 return {E,no4,c:new Canvas(1280,720).getContext('2d')}
});
seed();const E=pair[1].E,s=new E.Sandbox(1280,720,65);s.gravity(9.81,0);
for(let i=0;i<4;i++){
 const b=E.Shapes.create(s,'wood','rectangle',{x:40+i%2*610,y:50+Math.floor(i/2)*350,w:535,h:230},{seed:349+i});
 s.ignite(b);E.RigidBodies.Body.setStatic(b,true)
}
for(let i=0;i<265;i++)s.tick();
const b=s.bodies[0],x=b.position.x;
for(let i=0;i<50;i++){
 s.tick();
 E.RigidBodies.Body.setPosition(b,{x:x+Math.sin(i/8)*16,y:b.position.y});
 for(const j of (i%2?[1,0]:[0,1])){
  const {E,c,no4}=pair[j];E.cost=E.hits=0;c.reset();const a=performance.now();
  E.Art.draw(c,s);c.getImageData(0,0,1,1);
  const draw=performance.now()-a;
  if(i>=10)rows.push({opt:!no4,i,hits:E.hits,sources:E.cost,draw,...counts(s)})
 }
}
fs.writeFileSync(__dirname+'/raw/sources.json',JSON.stringify(rows));console.log(rows.at(-1))
