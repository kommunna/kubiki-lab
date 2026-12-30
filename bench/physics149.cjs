'use strict';
// Each invocation owns its RNG, engine counters, particle and contact pools.
const V=require('./variant.cjs'),dense=require('./dense149.cjs');
const [version='148',scene='1000',kind='time',variant='all']=process.argv.slice(2);
const fire=scene==='fire',end=fire?2380:200;
const profile=kind==='profile',verify=kind==='state';
const trace={
 begin(){
  this.data={};this.pairs=new Set();this.flight=1;this.bodies=[];this.active=[];
 },
 time(k,t){this.add(k,performance.now()-t);this.add('n'+k,1)},
 add(k,n){this.data[k]=(this.data[k]||0)+n},
 slice(bs,grip,z){
  const n=bs.filter(b=>!b.isStatic);
  this.bodies.push(n.length);this.active.push(n.filter(b=>!b.isSleeping).length);
  if(z)this.add('localSlices',1)
 },
 reason(drive,incoming,refined){Object.assign(this.data,{drive,incoming,refined})},
 pair(a,b){this.pairs.add(Math.min(a.id,b.id)*4294967296+Math.max(a.id,b.id))},
 result(s){
  const d=this.data;
  const info=V.counts(s);return {...info,contactsActive:info.pairs,...d,unique:this.pairs.size,retests:(d.nnarrow||0)-this.pairs.size,flight:this.flight,
   sub:s.lastSubsteps,processed:this.bodies,moving:this.active,local:this.local}
 }
};
trace.begin();
function probe(src){
 if(variant!=='all')src=src.replace(/const opt149_(\d)=true;/g,(_,n)=>'const opt149_'+n+'='+variant.includes(n)+';');
 return profile?require('./trace149.cjs')(src):src
}
const E=V.engine(version,{probe,trace}),{s,input}=fire?flame():+scene>=500?dense(V,E,+scene):small();
function flame(){const s=V.setup(E),c=V.controller(s);return {s,input:i=>V.steer(s,i,c)}}
function small(){
 V.seed();const s=new E.Sandbox(1280,720,65);s.gravity(9.81,0);
 for(let i=0;i<+scene;i++)s.add('wood',450+i*60,330);
 return {s,input:()=>{}}
}
const rows=[];
const digest=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
function checkpoint(){
 const ids=new Map(s.bodies.map((b,i)=>[b,i]));
 const pairs=s.engine.pairs.list.map(p=>[p.left,p.right,p.isActive,p.isSensor,p.contactCount,p.separation,
  p.collision.normal.x,p.collision.normal.y,...p.contacts.flatMap(q=>[q.vertex?.index,q.normalImpulse,q.tangentImpulse])]);
 const ash=s.pbd.items.map(p=>[p.kind,p.cinder,p.x,p.y,p.vx,p.vy,p.r,p.rest,p.support,p.heat,p.moisture]);
 const hand=s.grab&&[s.grab.target,s.grab.fromX,s.grab.fromY,s.grab.parts.map(p=>[ids.get(p.b),p.dx,p.dy,p.joint?.pointB])];
 return [digest(V.state148(s)),...[pairs,ash,hand].map(x=>digest(JSON.stringify(x??null)))]
}
for(let i=0;i<end;i++){
 if(profile)trace.begin();
 input(i);
 const t=performance.now();s.tick();const ms=performance.now()-t;
 if(profile){
  const a=trace.result(s);
  if([1056,1585,1916,1965,2100,2250].includes(i)||i===100){
   const parts={},vertices={};
   for(const b of s.bodies){
    const n=b.parts.length;parts[n]=(parts[n]||0)+1;
    for(const p of n===1?b.parts:b.parts.slice(1))vertices[p.vertices.length]=(vertices[p.vertices.length]||0)+1
   }
   Object.assign(a,{partsHistogram:parts,vertices})
  }
  rows.push([i,ms,a])
 }else if(verify)rows.push([i,...checkpoint()]);else rows.push([i,ms,s.bodies.length])
}
console.log(JSON.stringify({version,scene,kind,variant,rows}));
