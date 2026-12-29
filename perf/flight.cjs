'use strict';
const fs=require('fs'),{engine,seed}=require('./variant.cjs');
const rows=[],wall=754;
function run(mode,pieces,offset){
 const cap=Number(mode),E=engine(144,{no6:mode==='old'}),S=E.Shapes,B=E.RigidBodies.Body;
 if(cap){
  const f=E.Sandbox.prototype.flightSteps;
  E.Sandbox.prototype.flightSteps=function(){return Math.min(cap,f.call(this))}
 }
 seed();const s=new E.Sandbox(1280,720,65);s.gravity(0,0);
 const obstacle=S.create(s,'wood','rectangle',{x:wall,y:55,w:7,h:155},{seed:349});B.setStatic(obstacle,true);
 const b=S.create(s,'wood','rectangle',{x:wall-116+offset,y:115,w:16,h:12},{seed:349});
 b.art.charPiece=true;b.art.thrown=true;
 B.setVelocity(b,{x:163,y:0});
 for(let j=0;j<pieces;j++){
  const p=S.create(s,'wood','rectangle',{x:80+(j%16)*46,y:431+Math.floor(j/16)*30,w:39,h:21},{seed:349});p.art.charPiece=true
 }
 const a=s.pbd.put(s,'ash',210,370,0,0);a.cinder=true;
 const t=performance.now();s.integrate();const elapsed=performance.now()-t;
 rows.push({mode,pieces,offset,elapsed,sub:s.lastSubsteps,passed:b.position.x>wall+7,x:b.position.x})
}
for(let turn=0;turn<14;turn++){
 for(const mode of (turn%2?['old','fine','2','3']:['3','2','fine','old']))run(mode,96,(turn*8)%86)
}
fs.writeFileSync(__dirname+'/raw/flight.json',JSON.stringify(rows));for(const mode of ['old','fine','2','3']){let a=rows.filter(x=>x.mode===mode);console.log(mode,a.filter(x=>x.passed).length,a.map(x=>x.sub),a.map(x=>x.elapsed.toFixed(2)))}
