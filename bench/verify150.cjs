'use strict';
// Validation only. Duplicate the UI picks and movement threshold for a
// bitwise comparison on the same path as the route benchmark.
const V=require('./variant.cjs'),dense=require('./dense149.cjs'),assert=require('node:assert/strict');
const version=+process.argv[2],hash=()=>require('node:crypto').createHash('sha256');
for(const scene of [500,1000,'fire']){
 const trace={splits:0,extra:0};
 const E=V.engine(version,{trace,probe(src){
  const at='wakeNearby(sim,[prior,...result]);return result';
  assert(src.includes(at));
  return src.replace(at,'if(result.length>1){globalThis.__K144.trace.splits++;globalThis.__K144.trace.extra+=result.length-1}'+at)
 }});
 const hot=scene==='fire',run=hot?null:dense(V,E,scene),s=hot?V.setup(E):run.s;
 const steps=hot?2380:200,hits=hot?[1000,1550,1865]:[90];
 const hold=s.hold.bind(s),move=s.move.bind(s),release=s.release.bind(s);
 let press,drag=false,history=[];
 s.hold=(b,p,group,time)=>{
  if(!hits.includes(Math.round(time*.06)))return hold(b,p,group,time);
  b=s.pick(p);assert(b);press={...p};drag=false;
  if(version===149)history.push(s.snapshot());
  hold(b,p,[b],time,version===150);
  if(version===150)s.remember150(new Set([b]))
 };
 s.move=(p,time)=>{
  if(press&&!drag&&Math.hypot(p.x-press.x,p.y-press.y)<=.5)return;
  drag=true;move(p,time)
 };
 s.release=time=>{
  const ui=press&&Number.isFinite(time);
  release(time);
  if(ui){press=null;s.carry();s.pack()}
 };
 const c=V.controller(s),digest=hash(),changes=[];
 let peak=0,pairs=0,last=0;
 for(let i=0;i<steps;i++){
  if(hot)V.steer(s,i,c);else run.input(i);
  s.tick();
  if(trace.splits!==last){changes.push([i,trace.splits-last]);last=trace.splits}
  const a=V.counts(s);peak=Math.max(peak,a.n);pairs+=a.pairs;
  digest.update(V.state148(s));
  digest.update(JSON.stringify(s.engine.pairs.list.map(p=>[p.left,p.right,p.isActive,p.contactCount,p.separation,...p.contacts.flatMap(q=>[q.vertex?.index,q.normalImpulse,q.tangentImpulse])])));
  digest.update(JSON.stringify(s.pbd.items.map(p=>[p.x,p.y,p.vx,p.vy,p.r,p.rest,p.heat])));
 }
 assert(!s.origin150);
 console.log(JSON.stringify({scene,steps,peak,pairs,...trace,changes,digest:digest.digest('hex')}))
}
