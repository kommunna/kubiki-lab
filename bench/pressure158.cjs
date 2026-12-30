// Adapted from the supplied kubiki-check.cjs. Run once per version and scene:
// node bench/pressure158.cjs 157|158 discs|ash
'use strict';
const fs=require('node:fs'),now=()=>performance.now();
function load(v=157,probe=x=>x){
 const html=fs.readFileSync('versions/v'+v+'/index.html','utf8');
 const scripts=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g), m=>m[1]);
 const end=scripts.findIndex(a=>a.includes('class Sandbox'));
 if(end<0) throw Error('Не найдена сборка v'+v);
 const scope={},src=scripts.slice(0,end+1).join('\n;\n');
 new Function('globalThis','require','module','exports','define',probe(src)).call(scope,scope);
 return scope;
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
const [, ,v,scene]=process.argv;
if(!['157','158'].includes(v)||!['ash','discs'].includes(scene))throw Error('version / scene');
// Expose the two pure SAT routines only to the post-step inspection.
const inspect=v==='158'&&scene==='discs';
const E=load(v,src=>inspect?src.replace('const api={measure,compact,','const api={ordered158,hinted149,measure,compact,'):src),rows=[];
let checked=0;

function overlap(a,b){
 return a.min.x<b.max.x&&a.max.x>b.min.x&&a.min.y<b.max.y&&a.max.y>b.min.y
}
// Measure after containment, outside the timer. Use actual convex pieces on both versions.
function depth(s){
 let peak=0,sample=inspect;
 const B=s.bodies;
 for(let i=0;i<B.length;i++){
  const a=B[i];if(a.isSensor||a.pocket)continue;
  for(let j=0;j<i;j++){
   const b=B[j];if(b.isSensor||b.pocket||!overlap(a.bounds,b.bounds)||
    !E.KubikiWorld.canCollide(a.collisionFilter,b.collisionFilter))continue;
   for(let l=+(a.parts.length>1);l<a.parts.length;l++){
    const p=a.parts[l];if(!overlap(p.bounds,b.bounds))continue;
    for(let k=+(b.parts.length>1);k<b.parts.length;k++){
     const q=b.parts[k];if(!overlap(p.bounds,q.bounds))continue;
     const d=E.Contours.measure(p,q);peak=Math.max(peak,d);
     if(sample&&d&&E.Contours.ordered158(p)&&E.Contours.ordered158(q)){
      const ref={},fast={frame:-2-checked};
      E.Contours.measure(p,q,ref);
      if(E.Contours.hinted149(p,q,fast)!==d||ref.axis!==fast.axis)throw Error('SAT mismatch');
      sample=false;checked++
     }
    }
   }
  }
 }
 return peak
}
function tick(s,i,action,cube){
 const sand={steps:0,candidates:0,probes:0,reused:0,cycles:0,passes:0,pairs:0,bodies:0,flow:0,field:0,wake:0,hand:0,work:0,sleepChecks:0,solve:0};
 s.profile={sand,water:0,grains:0,pbd:0};
 const t=now();action();s.tick();const ms=now()-t;
 const c=counts(s),g=s.grab,p=g?.parts[0];
 const lag=p?Math.hypot(p.b.position.x-p.dx-g.x,p.b.position.y-p.dy-g.y):null;
 const inside=cube?s.bodies.filter(b=>b!==cube&&E.Contours.insideConvex(cube.vertices,b.position)).length:null;
 rows.push({i,ms,pairs:c.pairs,flow:sand.flow,field:sand.field,depth:depth(s),lag,inside,n:c.n,ash:c.ash,active:c.active})
}
function report(start,end){
 const pts=rows.filter(r=>r.i>=start&&r.i<end),out={start,end:end-1,count:pts.length};
 for(const k of Object.keys(pts[0]).slice(1)){
  const a=pts.map(r=>r[k]).filter(x=>x!=null).sort((a,b)=>a-b);
  if(!a.length)continue;
  if(!a.every(Number.isFinite))throw Error(k);
  out[k]=[a.reduce((s,v)=>s+v,0)/a.length,a[Math.ceil(.95*a.length)-1],a.at(-1),a.length].map(x=>+x.toFixed(4))
 }
 console.log(JSON.stringify(out))
}
function run(E,o={}){
 seed();
 const {n=299,w=1280,h=720,d=13,size=60,cols=23,kind='cube',shape='ellipse',press=60,rest=125,push=94,hold=65,sy=1,ver=157}=o;
 const s=new E.Sandbox(w,h,size);s.gravity(9.81,0);
 const e=s.engine;
 
 if(o.ptr)Object.assign(s.pointer,o.ptr);
 const pts=[];
 for(let i=0;i<n;i++){
 let x=w-(i%cols+1)*(d+1),y=h-(Math.floor(i/cols)+1)*(d+1);
 pts.push(E.Shapes.create(s,kind,shape,{x,y,w:d,h:d},{seed:11+i}));}
 const px=w-cols*(d+1)-press*.5-25;
 const cube=press===size?s.add('cube',px,h-press*sy):E.Shapes.create(s,'cube','rectangle',{x:px-press/2,y:h-press*1.5,w:press,h:press});
 if(s.bodies.length!==n+1||!cube)throw Error('n'+s.bodies.length);
 if(o.init)o.init(s,pts,cube);
 for(let i=0;i<rest;i++)s.tick();
 const p={...cube.position};s.hold(cube,p,[cube],0);
 for(let i=0;i<push+hold;i++)tick(s,i,()=>{
  const u=(i+1)/push;
  if(i<push)s.move({x:p.x+(w-press/2-p.x)*u,y:p.y+(h-press/2-p.y)*u},(i+1)*1000/60)
 },cube);
 report(0,push);report(push,push+hold);report(0,push+hold);
 console.log(JSON.stringify(rows.at(-1)))
}
if(scene==='discs'){run(E);if(inspect)console.log(JSON.stringify({checked}))}
else{
 const s=setup(E),h=controller(s);
 for(let i=0;i<2175;i++){
  if(i<1865){steer(s,i,h);s.tick()}
  else tick(s,i,()=>steer(s,i,h))
 }
 report(1865,1965);report(1970,2065);report(2070,2175);report(1865,2175);
 console.log(JSON.stringify(rows.at(-1)))
}
