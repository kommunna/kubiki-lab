'use strict';
// node bench/areas154.cjs 153   or   node bench/areas154.cjs 154
// One run per archived build, no renderer. Instrument only the local copy.
const fs=require('node:fs'),v=process.argv[2];
if(!['153','154'].includes(v))throw Error('version');
const html=fs.readFileSync(__dirname+'/../versions/v'+v+'/test.html','utf8');
const scripts=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
let src=scripts.slice(0,scripts.findIndex(s=>s.includes('const Art='))).join('\n;\n');
function hook(a,b){
 if(src.split(a).length!==2)throw Error('Ambiguous counter: '+a);
 src=src.replace(a,()=>b)
}
hook('   Shapes.step(this,b);','   meter.bodies++;Shapes.step(this,b);');
hook('  for(let b of targets){','  meter.candidates+=targets.length;for(let b of targets){');
hook('  const touching=degree[i]>0||p.support;','  meter.predictions++;const touching=degree[i]>0||p.support;');
hook('  if(gravity){b.force.y+=','  meter.integrated++;if(gravity){b.force.y+=');
hook('  let count=0,touched=moving>0;', '  meter.checked+=limit;let count=0,touched=moving>0;');
if(v==='154')hook('  return localSize;','  meter.checked+=localSize;return localSize;');
const E={},meter={};
const reset=()=>{meter.bodies=meter.candidates=meter.predictions=meter.integrated=meter.checked=0};
new Function('globalThis','require','module','exports','define','meter',src).call(E,E,undefined,undefined,undefined,undefined,meter);
const variant=fs.readFileSync(__dirname+'/variant.cjs','utf8');
const scenario=variant.slice(variant.indexOf('function seed()'),variant.indexOf('function state148('))
 .replace('k=s.w/1280','k=1').replace('s.w/2,s.h/2','640,360')
 .replace('s.bodies.slice().sort','s.bodies.filter(b=>b.position.x<1280&&!b.isStatic).sort');
const {seed,steer,controller,counts}=new Function(scenario+';return {seed,steer,controller,counts}')();
seed();
const sim=new E.Sandbox(2220,720,65);sim.gravity(9.81,0);
E.Shapes.create(sim,'wood','rectangle',{x:160,y:108,w:960,h:504},{seed:349});
function fixed(x,y,w,h){
 const b=E.Shapes.create(sim,'iron','rectangle',{x,y,w,h});
 E.RigidBodies.Body.setStatic(b,true);return b
}
fixed(1282,0,26,720);
const shelf=fixed(1330,490,845,65),pile=[];
for(let row=0;row<6;row++)for(let col=0;col<9;col++){
 const b=sim.add('iron',1374+col*69,490-(row+.5)*65);
 E.Contacts.Sleeping.set(b,true);pile.push(b)
}
// A second patch of physical ash tests the boundary of the active bed.
for(let row=0;row<4;row++)for(let col=0;col<22;col++){
 const p=sim.pbd.put(sim,'ash',1995+col*7.2,486-row*7.2);p.cinder=true
}
const hand=controller(sim),rows=[],sleep=()=>pile.filter(b=>b.isSleeping).length;
const left=()=>sim.pbd.items.filter(p=>p.x<1280&&p.cinder).length;
const result={v,node:process.version,grip:[]};
for(let i=0;i<1966;i++){
 steer(sim,i,hand);
 if(i===1865)result.start={...counts(sim),left:left(),sleep:sleep()};
 if([1865,1915,1964,1965].includes(i)){
  const b=sim.grab?.parts[0]?.b;
  result.grip.push([i,b?.id,b?.position.x,b?.position.y])
 }
 reset();const start=performance.now();
 sim.tick();
 const ms=performance.now()-start;
 if(i>=1865&&i<1965)rows.push({ms,...meter,work:sim.pbd.workCount,right:sleep(),n:sim.bodies.length,particles:sim.pbd.items.length})
}
result.end={...counts(sim),left:left(),sleep:sleep()};
const before=pile.map(b=>b.position.y);
sim.remove(shelf);
result.sleepAfterRemoval=sleep();sim.tick();
const dy=pile.map((b,i)=>b.position.y-before[i]);
result.fall={awake:pile.length-sleep(),falling:dy.filter(x=>x>0).length,min:Math.min(...dy),max:Math.max(...dy)};
const times=rows.map(x=>x.ms).sort((a,b)=>a-b);
result.mean=Object.fromEntries(Object.keys(rows[0]).map(k=>[k,rows.reduce((s,r)=>s+r[k],0)/rows.length]));
result.median=(times[49]+times[50])/2;result.p95=times[94];
console.log(JSON.stringify({...result,rows}))
