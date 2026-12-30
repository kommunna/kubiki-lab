'use strict';
// Run from the repository root with Node and @napi-rs/canvas.
const V=require('./variant.cjs'),assert=require('node:assert/strict');
function create(v,scene='fire',profile=false,variant=''){
 const sample={};
 function probe(src){
  src=src.replace('return {badge,draw,range','return {drawMixture,grains,badge,draw,range');
  if(variant)src=src.replace(/const use151_(\d)=true;/g,(_,n)=>'const use151_'+n+'='+variant.includes(n)+';');
  if(!profile)return src;
  for(const name of ['geometry(sim,solids','bounds(sim,solids','neighbours(n,pitch','project(count,gx','assign(items,','guard(sim)','distances(reuse','transfer(a,budget)','commitStep(sim,moving','predict(size,full','selectTiles(n,moving','trackSolids(solids)']){
   const p=src.indexOf('\n '+name),i=src.indexOf('\n',p+1),j=src.indexOf('\n }',i);
   if(p<0||!src.slice(p,i).endsWith('{'))throw Error(name);
   const k=name.split('(')[0];
   src=src.slice(0,i)+'const t151start=performance.now();try{'+src.slice(i,j)+'}finally{const d=globalThis.__K144.sample;d.'+k+'=(d.'+k+'||0)+performance.now()-t151start}'+src.slice(j)
  }
  return src
 }
 const E=V.engine(v,{sample,probe}),fire=['fire','far','inside','freeFire'].includes(scene);
 V.seed();
 const s=fire?V.setup(E):new E.Sandbox(1280,720,65),q=s.pbd,c=V.controller(s);
 if(!fire){
  s.gravity(9.81,0);
  if(scene!=='free'){
   const b=E.Shapes.create(s,'wood','rectangle',{x:480,y:225,w:250,h:52},{seed:349});
   c.start(b,{x:605,y:251},0)
  }
  for(let i=0;i<(scene==='fine'?512:3072);i++){
   const x=283+i%96*7.4+(Math.random()-.5)*.2,y=714-Math.floor(i/96)*7.4+(Math.random()-.5)*.2;
   const powder=scene==='mix'&&i%7===1;
   q.put(s,powder?'powder':'sand',x,y,0,0,scene==='wet'?.65:scene==='mix'&&!powder?.4:0)
  }
 }
 const random=Math.random;
 function input(i){
  Math.random=random;
  if(fire){
   if(scene!=='freeFire'||i<1000)V.steer(s,i,c);
   if(i===1800&&(scene==='far'||scene==='inside')){
    const p=scene==='far'?{x:20,y:715}:q.items.find(p=>p.cinder);
    assert(p);const n=q.items.length;
    try{Math.random=()=>.475;q.put(s,'sand',p.x,p.y,0,0,0)}finally{Math.random=random}
    assert(q.items.length===n+1&&!q.items[n].cinder)
   }
  }else if(scene!=='free'){
   if(i>=90&&i<145){const a=(i-90)/54;c.move({x:605+50*a,y:251+372*a},i*1000/60)}
   if(i>=145&&i<180)c.move({x:655+115*(i-145)/35,y:623},i*1000/60);
   if(i===180)c.stop(3000)
  }
 }
 function advance(i){
  if(profile)for(const k in sample)sample[k]=0;
  const p=s.profile={pbd:0,water:0,grains:0};
  const b=performance.now();input(i);const t=performance.now();s.tick();const end=performance.now();s.profile=null;
  const r={i,ms:end-t,input:t-b,pbd:p.pbd,react:p.grains,n:q.items.length,bodies:s.bodies.length,work:q.workCount,hold:s.grab?.parts[0]?.b.id??null};
  if(profile||i%60===0){
   r.active=q.items.filter(p=>Math.hypot(p.vx,p.vy)>.001).length;
   r.locked=q.locked?.subarray(0,r.n).reduce((a,b)=>a+b,0)||0;
   r.ash=q.items.filter(p=>p.cinder).length;
   r.backlog=q.flow?.backlog||0;r.steps=q.fast?2:1;
   Object.assign(r,sample)
  }
  return r
 }
 return {s,q,E,advance,input,fire}
}
module.exports={create};
if(require.main===module){
 const [v,scene='fire',mode='time',length,variant]=process.argv.slice(2);
 const w=create(+v,scene,mode==='profile',variant),rows=[];
 for(let i=0;i<(+length||(w.fire?2380:220));i++)rows.push(w.advance(i));
 console.log(JSON.stringify({v,scene,mode,variant,rows}))
}
