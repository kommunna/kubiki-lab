'use strict';
// Same strokes on the frozen v111 physics and the current build. Measure
// the chord in material coordinates, not its angle after skinning.
const fs=require('node:fs'),assert=require('node:assert/strict');
const S=require('../physics'),Matter=require('../vendor/matter.min');
function archiveEngine(version){
 const archive=fs.readFileSync(__dirname+'/../versions/v'+version+'/test.html','utf8');
 const scripts=[...archive.matchAll(/<script>([\s\S]*?)<\/script>/g)].slice(1,13).map(m=>m[1]);
 return engine(scripts)
}
function engine(scripts){
 return new Function('module','exports','require','define','globalThis',
  scripts.join('\n;\n')+';return globalThis.Sandbox;')(undefined,undefined,undefined,undefined,{Matter})
}
const control=archiveEngine(111);
function stroke(Engine,grain,tool,w,h,shape='rectangle',seed=12,axis=false,record){
 const sim=new Engine(1120,900,60),A=sim.shapes;sim.gravity(0,0);
 const b=A.create(sim,'wood',shape,{x:540-w/2,y:320,w,h},{seed,settings:{grain}});
 const {mass}=b,count=b.art.mesh.cells.size,{source}=b.art.sheet;
 const start={x:540,y:320+(axis||h<40?h/2:10)};
 const g=tool==='G'?A.bendHandle(sim,b,start):null;
 let r=g?.r,first,cut,f,point=start;
 const clock=performance.now();
 const inc=g?1:2;
 for(let i=inc;i<=110;i+=inc){
  const p={x:start.x+(axis?(w>h?i:0):shape==='rectangle'&&h>=40?.5*i:0),y:start.y+(axis&&w>h?0:i)};
  let done;
  if(g){A.pullHandle(sim,g,p);r=g.r;done=A.stepBeam(sim,b,r,g)}
  else{done=A.displace(sim,b,point,p,34)==='torn';point=p;r??=b.art.flex}
  if(r?.front){
   f=r.front;
   if(!first)first=i
  }
  if(record)record(sim,r,i);
  if(done){cut=i;break}
 }
 const duration=performance.now()-clock;
 const delta=f?Math.atan2(f.b[1]-f.a[1],f.b[0]-f.a[0])-Math.atan2(r.grain.y,r.grain.x):NaN;
 const deg=Math.asin(Math.abs(Math.sin(delta)))*180/Math.PI;
 if(Engine===S){
  assert(Math.abs(sim.bodies.reduce((z,p)=>z+p.mass,0)-mass)<1e-5,'mass');
  assert.equal(sim.bodies.reduce((z,p)=>z+p.art.mesh.cells.size,0),count);
  assert(sim.bodies.every(p=>p.art.sheet.source===source&&Number.isFinite(p.position.x+p.position.y+p.angle)));
  if(f)assert(f.tool&&deg<.01&&f.trail.every(([x,y])=>Number.isFinite(x+y)))
 }
 return {first,cut,deg,mode:f?.tool,duration,parts:sim.bodies.length}
}
module.exports={stroke,control,archiveEngine,engine};
if(require.main===module){
 for(const tool of ['G','D'])for(const engine of [control,S]){
  const log=[];
  for(const [w,h,shape] of [[200,160,'rectangle'],[400,14,'rectangle'],[200,160,'ring'],[200,160,'ellipse']]){
   for(const grain of [0,45,90,135]){
    const result=stroke(engine,grain,tool,w,h,shape);
    if(engine===S){
     assert(result.cut&&result.first<=result.cut&&result.deg<.01);
     assert.equal(result.parts,shape==='ring'&&grain!==0?1:2)
    }
    log.push(result);
    if(process.argv.includes('--detail'))console.log(tool,engine===S?113:111,shape,w,grain,result.cut,result.deg.toFixed(2),result.parts)
   }
  }
  console.log(tool,engine===S?113:111,'cracks',log.filter(t=>t.first).length,'cuts',log.filter(t=>t.cut).length,
   'within 5°',log.filter(t=>t.deg<=5).length,'through and aligned',log.filter(t=>t.cut&&t.deg<=5).length,
   'two pieces',log.filter(t=>t.parts===2).length)
 }
 for(const tool of ['G','D'])for(const [w,h,a] of [[240,60,0],[60,240,90]]){
  const t=stroke(S,a,tool,w,h,'rectangle',12,true);
  assert(t.cut&&t.parts===2&&t.deg<.01)
 }
}
