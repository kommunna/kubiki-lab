'use strict';
const fs=require('fs'),assert=require('assert/strict');
const {engine,setup,controller,steer,seed,counts,Canvas}=require('./variant.cjs');
const file=__dirname+'/raw/geometry.json',profile=[],scenes={};
const E=engine(144,{probe:s=>s.replace('const Shapes={Ash,','const Shapes={rebuild,woodContact,maskBounds,Ash,')});
const A=E.Shapes,B=E.RigidBodies.Body;
const now=()=>performance.now();
function solid(loops,x,y){
 let yes=false;
 for(const r of loops){let a=r.at(-1);for(const b of r){
  if((b[1]>y)!==(a[1]>y)&&a[0]+(b[0]-a[0])*(y-a[1])/(b[1]-a[1])>x)yes=!yes;a=b
 }}
 return yes
}
function cells(loops){
 const list=loops.flat(),xs=list.map(p=>p[0]),ys=list.map(p=>p[1]),out=[];
 for(let y=Math.floor(Math.min(...ys));y<Math.max(...ys);y++)for(let x=Math.floor(Math.min(...xs));x<Math.max(...xs);x++)
 if(solid(loops,x+.5,y+.5))out.push(x+65536*y);
 return out
}
function make(loops,x,y,vx=0,vy=0,angle=0,spin=0){
 return {loops,x,y,vx,vy,angle,spin,material:cells(loops)}
}
function populate(){
 const old=engine(143),warm=setup(old);
 for(let i=0;i<245;i++){if(i>=60&&i<80)warm.flame(640,360,3,.18);warm.tick()}
 const s=setup(old),ctrl=controller(s);
 for(let i=0;i<=1055;i++){steer(s,i,ctrl);s.tick()}
 scenes.cut=s.bodies.filter(b=>b.art.mesh?.loops?.length).map(b=>({
  loops:b.art.mesh.faces||b.art.mesh.loops,x:b.position.x,y:b.position.y,angle:b.angle,
  vx:b.velocity.x,vy:b.velocity.y,spin:b.angularVelocity,material:[...b.art.mesh.cells]
 }));
 const ring=[[0,0],[1,.04],[2,0],[3,.08],[4,0],[5,.06],[6,0],[7,.05],[8,0],[9,.04],[10,0],[11,.07],[12,0],[13,.08],[14,0],[14,7],[9,7],[8.8,4],[7,4],[6.8,7],[0,7]];
 scenes.pile=[];
 for(let j=0;j<10;j++)for(let i=0;i<16;i++){
  scenes.pile.push(make([ring],488+i*50,707-j*25,1+(i%3)*.07,1.7,j%2?.012:-.012,0))
 }
 scenes.edge=[make([[[0,0],[42,0],[42,2],[0,2]]],500,480,0,3,1.37),
 make([[[0,0],[30,0],[30,19],[22,19],[22,4],[14,4],[14,18],[0,18]]],580,660,0,0,.07),
 make([[[0,0],[24,0],[24,20],[0,20]],[[4,4],[4,16],[20,16],[20,4]]],740,650,0,0,.15)];
 fs.writeFileSync(__dirname+'/raw/poses.json',JSON.stringify(scenes))
}
function newScene(data,compact){
 seed();const s=new E.Sandbox(1280,720,65);s.gravity(9.81,0);let build=0,partition=0;
 for(const o of data){
  const b=s.add('wood',o.x,o.y,0,0,{fragment:true}),set=new Set(o.material);
  const a=now(),m=A.woodContact(o.loops,false,compact);partition+=now()-a;
  assert(m?.rects.length);
  m.sheetCut=m.carbonCut=true;A.maskBounds(m,set);b.art.custom=true;b.art.charPiece=true;
  A.rebuild(s,b,m,{x:o.x,y:o.y},o.angle,{x:o.vx,y:o.vy},o.spin);
  build+=now()-a;
  B.setPosition(b,{x:o.x,y:o.y});B.setVelocity(b,{x:o.vx,y:o.vy});B.setAngularVelocity(b,o.spin);
  A.initSurface(b,349);
 }
 return {s,build,partition}
}
function shapeError(s){
 let area=0,worst=0,missing=0,beyond=0,probes=0,maxDev=0;
 for(const b of s.bodies){
  const m=b.art.mesh,parts=m.rects.map(r=>r.points);let a=0;
  for(const p of b.parts.slice(1))a+=p.area;
  area+=Math.abs(a-b.area);worst=Math.max(worst,Math.abs(a/b.area-1));
  const dist=(x,y,r)=>{
   let best=Infinity,u=r.at(-1);
   for(const v of r){
    const dx=v[0]-u[0],dy=v[1]-u[1],t=Math.min(1,Math.max(0,((x-u[0])*dx+(y-u[1])*dy)/(dx*dx+dy*dy||1)));
    best=Math.min(best,Math.hypot(u[0]+dx*t-x,u[1]+dy*t-y));u=v
   }
   return best
  };
  for(const r of m.loops)for(let k=0;k<r.length;k++){
   const p=r[k],q=r[(k+1)%r.length],dx=q[0]-p[0],dy=q[1]-p[1],d=Math.hypot(dx,dy);
   if(d<1e-8)continue;
   for(const t of [0,.5]){
    const x=p[0]+dx*t,y=p[1]+dy*t;
    maxDev=Math.max(maxDev,Math.min(...parts.map(p=>dist(x,y,p)))*65/18);
    for(const delta of [-.11,.11]){
     const u=x-dy/d*delta,v=y+dx/d*delta,ref=solid(m.loops,u,v),hit=parts.some(r=>solid([r],u,v));probes++;
     if(ref&&!hit)missing++;if(!ref&&hit)beyond++
    }
   }
  }
 }
 return {area,worst,missing,beyond,probes,maxDev}
}
function dump(s){return s.bodies.map(b=>({loops:b.art.mesh.loops,parts:b.art.mesh.rects.map(r=>r.points),x:b.position.x,y:b.position.y,angle:b.angle,mass:b.mass,I:b.inertia}))}
function test(){
 if(fs.existsSync(__dirname+'/raw/poses.json'))Object.assign(scenes,require('./raw/poses.json'));else populate();const overlays={};
 for(const [name,data] of Object.entries(scenes)){
  const refs=[];
  for(let turn=0;turn<8;turn++)for(const compact of turn%2?[true,false]:[false,true]){
   const {s,build,partition}=newScene(data,compact),before=counts(s);
   if(turn===0){
    refs.push(dump(s));overlays[name]??=[];overlays[name].push(refs.at(-1));
    profile.push({name,compact,error:shapeError(s)})
   }
   // First step from the exact same saved pose. Subsequent motion can diverge.
   const t=now();s.integrate();const rigid=now()-t,after=counts(s);
   if(turn)profile.push({name,compact,turn,build,partition,rigid,n:before.n,parts:before.parts,pairs:after.pairs,sub:s.lastSubsteps})
  }
  for(const [i,b] of refs[0].entries()){
   const p=refs[1][i];for(const k of ['x','y','angle','mass','I'])assert(Math.abs(p[k]-b[k])<1e-6*Math.max(1,Math.abs(b[k])),k)
  }
  fs.writeFileSync(file,JSON.stringify(profile));console.log(name,data.length,profile.at(-1))
 }
 fs.writeFileSync(__dirname+'/raw/overlay.json',JSON.stringify(overlays))
}
if(require.main===module)test();
module.exports={E,A,B,newScene,make,solid,cells}
