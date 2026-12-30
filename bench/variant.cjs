'use strict';
const fs=require('fs'),{Canvas,ImageData,Path2D}=require('@napi-rs/canvas');
Object.assign(global,{OffscreenCanvas:Canvas,ImageData,Path2D});
function engine(v=143,flags={}){
 const html=fs.readFileSync(__dirname+'/../versions/v'+v+'/test.html','utf8');
 const scripts=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
 const end=scripts.findIndex(s=>s.includes('const Art='));
 if(end<0)throw Error('Missing art');
 const E={__K144:flags};
 let src=scripts.slice(0,end+1).join('\n;\n');
 src=src.replace('const Art=','const {Shapes,Fracture,Iron,Flex,Grains,Water,Lab,Surface}=globalThis;const Art=');
 if(flags.probe)src=flags.probe(src);
 new Function('globalThis','require','module','exports','define',src+';globalThis.Art=Art').call(E,E);
 if(flags.diag){const fn=E.Shapes.impact;E.Shapes.impact=function(s,b,...a){if(b.label==='wood'&&b.art.fire)return;return fn(s,b,...a)}}
 return E
}
function seed(){let z=175;Math.random=()=>((z=Math.imul(z,1664525)+1013904223>>>0)/4294967296)}
function setup(E){
 seed();const s=new E.Sandbox(1280,720,65);s.gravity(9.81,0);
 E.Shapes.create(s,'wood','rectangle',{x:160,y:108,w:960,h:504},{seed:349});return s
}
// Each row specifies step, release, desired x,y, target x,y, pressure flag.
// Coordinates refer to 1280 × 720. Choose a visible grip inside the body.
const plan=[[1000,1090,250,460,1000,425,0],[1220,1310,440,265,1030,390,0],
 [1450,1530,180,570,1110,555,0],[1550,1640,500,630,1100,600,0],
 [1650,1760,670,370,1255,700,1],[1768,1860,280,490,1090,490,0],
 [1865,1965,730,380,1255,700,1],[1970,2065,320,535,1140,610,0],
 [2070,2175,750,400,1260,690,1],[2180,2280,825,415,1260,705,1]];
function steer(s,i,ctx){
 const k=s.w/1280,l=s.h/720,ms=i*1000/60;
 if(i>=60&&i<80)s.flame(s.w/2,s.h/2,3,.18);
 const row=plan.find(a=>a[0]===i);
 if(row){
  const [start,end,x,y,tx,ty,press]=row;
  const score=b=>Math.hypot(b.position.x-x*k,b.position.y-y*l)-(press?3.7:.62)*Math.sqrt(b.area);
  for(const b of s.bodies.slice().sort((a,b)=>score(a)-score(b))){
   let p={...b.position};
   if(s.pick(p)!==b){
    const part=b.parts.slice(1).sort((a,b)=>b.area-a.area).find(p=>s.pick(p.position)===b);
    if(!part)continue;p={...part.position}
   }
   ctx.drag={p,start,end,x:tx*k,y:ty*l,press};
   ctx.start(b,p,ms);break
  }
 }
 const d=ctx.drag;if(!d)return;
 if(i>=d.end){ctx.stop(ms);ctx.drag=null;return}
 const f=Math.min(1,(i-d.start)/(d.end-d.start-(d.press?12:5))),u=f*f*(3-2*f);
 if(f>0)ctx.move({x:d.p.x+u*(d.x-d.p.x),y:d.p.y+u*(d.y-d.p.y)},ms)
}
function controller(s,hooks={}){
 return {start(b,p,t){s.hold(b,p,[b],t)},move(p,t){s.move(p,t)},stop(t){s.release(t)},...hooks}
}
function counts(s){
 let active=0,parts=0,cells=0,fire=0,ash=0,pairs=0;
 for(const b of s.bodies){active+=+!b.isSleeping;parts+=b.parts.length-1;cells+=b.art.embers?.size||0;if(b.art.fire)fire++}
 for(const p of s.pbd.items)if(p.cinder)ash++;
 for(const p of s.engine.pairs.list)if(p.isActive)pairs++;
 return {n:s.bodies.length,active,sleep:s.bodies.length-active,parts,pairs,fire,cells,ash,grains:s.pbd.items.length}
}
// Exact replay checkpoint for validation only. Never serialise this state
// on a timed frame or send it to the worker.
function state148(s){
 return JSON.stringify([s.t,counts(s),s.bodies.map(b=>{
  const o=b.art;
  return [b.position.x,b.position.y,b.angle,b.velocity.x,b.velocity.y,b.angularVelocity,
   b.isSleeping,b.mass,b.inertia,o.fire,o.heat,o.burnRevision,o.charTime,
   o.embers&&Array.from(o.embers),o.charred&&Array.from(o.charred),o.damp&&Array.from(o.damp)]
 })])
}
module.exports={setup,engine,seed,steer,controller,plan,counts,state148,Canvas};
if(require.main===module){
 const E=engine(+process.argv[2]||143,{diag:process.argv.includes('diag')}),s=setup(E),ctrl=controller(s);
 let last=0,start=performance.now();
 for(let i=0;i<12000;i++){
  if(!process.argv.includes('free')||i<80)steer(s,i,ctrl);
  s.tick();let c=counts(s);if(c.cells||c.fire)last=i;
  if(i%100===0||i===2379||i-last===61)console.log(i,c.n,c.parts,c.fire,c.cells,c.ash,c.pairs,((performance.now()-start)/1000).toFixed(2));
  if(i>100&&i>last+60&&(process.argv.includes('free')||i>=2379))break
 }
}
