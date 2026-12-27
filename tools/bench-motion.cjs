'use strict';
// node tools/bench-motion.cjs ../v81/physics.js [--once] [scenes...]
// --pressure also times PressFlow and compares its state, --relaxed sets
// the same overload mode on both sides after ten steps. --settle
// compares 120 extra steps with a stationary tool, outside timings.
// Compare clean, separately loaded builds. Timers exclude state checks.
const assert=require('node:assert/strict'),path=require('node:path');
const Trial=require('../tests/avalanche.js');
const [file,...options]=process.argv.slice(2);
// --wet compares both builds on a bed at 60% initial saturation.
const versions=[require(path.resolve(file)),require('../physics.js')];
// --rigid isolates the discarded pressure-patch model on v81.
// --groups isolates only the moving-wall packet path on v82.
if(options.includes('--rigid'))versions[1]=versions[0];
if(options.includes('--groups'))versions[0]=versions[1];
const scenes=options.filter(k=>!k.startsWith('--'));
if(!scenes.length)scenes.push('blocks','paddle','comb','wide','paddle+blocks');
const once=options.includes('--once'),n=10000;
const pressure=options.includes('--pressure'),relaxed=options.includes('--relaxed');
const meter=()=>({ms:0,maps:0,full:0});
let active;
function observe(S){
 const sim=new S(1280,720,60),q=sim.pbd;
 q.put(sim,'sand2',200,200);q.overload=true;sim.tick();
 const proto=Object.getPrototypeOf(q.flow),{move,distances,flood}=proto;
 proto.move=function(...args){
  if(!active)return move.apply(this,args);
  const start=performance.now(),ret=move.apply(this,args);
  active.ms+=performance.now()-start;
  return ret
 };
 proto.distances=function(...args){
  if(active){active.maps++;if(!flood)active.full++}
  return distances.apply(this,args)
 };
 if(flood)proto.flood=function(){
  if(active)active.full++;
  return flood.call(this)
 }
}
if(pressure)for(const S of new Set(versions))observe(S);
function compareFlow(a,b,kind,f){
 assert.equal(!!a,!!b);
 if(!a)return;
 for(const key of ['count','transfers','backlog','pending','time'])assert.equal(a[key],b[key],key);
 for(const key of ['owner','at','moved','links','mouth','dist','dx','dy','load','cost','free']){
  const view=v=>Buffer.from(v.buffer,v.byteOffset,v.byteLength);
  if(!view(a[key]).equals(view(b[key])))assert.fail(kind+' step '+f+' pressure '+key)
 }
}
function setup(S,kind,test){
 const t=new Trial(S,7,n,21),{sim:s,q}=t;
 if(!test&&options.includes('--groups'))q.movingGroups=false;
 if(test&&options.includes('--rigid'))require('../tests/rigid-patches.js')(q);
 let f=0;while(!q.idle&&f++<800)s.tick();assert.ok(q.idle);
 if(options.includes('--wet'))for(const p of q.items)q.setMoisture(p,.6,s.t);
 if(kind!=='blocks'){
  let paddle;
  if(kind==='comb'||kind==='wide'){
   const teeth=kind==='wide'?40:10,right=640+10*teeth;
   const pts=[{x:640-10*teeth,y:155},{x:right,y:155}];
   for(let i=0;i<teeth;i++)pts.push({x:right-5-i*20,y:290},{x:right-15-i*20,y:165});
   paddle=s.shapes.draw(s,'iron',pts,10,false);
   assert.equal(paddle.art.mesh.rects.length,teeth===40?203:53)
  }else paddle=s.shapes.create(s,'iron','rectangle',{x:535,y:150,w:210,h:145});
  s.hold(paddle,paddle.position,[paddle],0)
 }
 if(kind.includes('blocks'))t.withSeed(()=>{
  for(let j=0;j<3;j++)for(let i=0;i<12;i++)
   s.add('cube',80+78*i+(i>=6?260:0),58+76*j,0,(Math.random()-.5)*.24)
 });
 s.profile={pbd:0,grains:0,water:0};
 return t
}
const pct=(a,p=.5)=>a.slice().sort((x,y)=>x-y)[Math.ceil(a.length*p)-1];
function compare([a,b],kind,f){
 const x=a.q,y=b.q;
 if(pressure)compareFlow(x.flow,y.flow,kind,f);
 assert.equal(x.items.length,n);assert.equal(y.items.length,n);
 for(let i=0;i<n;i++){
  const p=x.items[i],q=y.items[i];
  if(p.x!==q.x||p.y!==q.y||p.vx!==q.vx||p.vy!==q.vy||p.rest!==q.rest||
     p.seated!==q.seated||p.moisture!==q.moisture||
     p.launched!==q.launched||!!p.support!==!!q.support||x.locked[i]!==y.locked[i]||
     x.quiet[i]!==y.quiet[i]||x.degree[i]!==y.degree[i]||x.seat[i]!==y.seat[i])
   assert.fail(kind+' step '+f+' grain '+i+' '+[p.x,p.y,q.x,q.y])
 }
 assert.equal(x.idle,y.idle);assert.equal(x.overload,y.overload);
 assert.equal(a.sim.bodies.length,b.sim.bodies.length);
 for(let i=0;i<a.sim.bodies.length;i++){
  const p=a.sim.bodies[i],q=b.sim.bodies[i];
  if(p.position.x!==q.position.x||p.position.y!==q.position.y||p.angle!==q.angle||
     p.velocity.x!==q.velocity.x||p.velocity.y!==q.velocity.y||p.angularVelocity!==q.angularVelocity||
     p.isSleeping!==q.isSleeping)assert.fail(kind+' step '+f+' body '+i)
 }
}
const data=new Map();
for(let rep=0;rep<(once?1:4);rep++)for(const kind of rep%2?scenes.slice().reverse():scenes){
 const pair=versions.map((S,i)=>setup(S,kind,i)),ms=[[],[]],all=[[],[]];
 const totals=[meter(),meter()];
 let total=0,peak=0,err=0,steps=0;
 for(let f=0;f<180;f++){
  const angle=(f+1)*Math.PI*2/72,progress=Math.min(1,(f+1)/20);
  const x=640+(kind==='wide'?220:455)*Math.sin(angle),y=progress*480+(1-progress)*222-85*Math.cos(2*angle);
  for(let j=0;j<2;j++){
   const ix=(f+j+rep)%2,{sim:s}=pair[ix];
   if(relaxed)s.pbd.relaxed=f>=10;
   if(pressure&&f>=36)active=totals[ix];
   const start=performance.now();
   if(kind!=='blocks')s.move({x,y},(f+1)*1000/60);
   s.tick();
   const time=performance.now()-start;
   active=null;
   all[ix].push(time);if(f>=36)ms[ix].push(time)
  }
  if(options.includes('--rigid')){
   assert.equal(pair[1].q.items.length,n);
   for(let i=0;i<n;i++){
    const p=pair[0].q.items[i],q=pair[1].q.items[i];
    assert.ok(q.x>=0&&q.x<=1280&&q.y>=0&&q.y<=720&&Number.isFinite(q.vx+q.vy));
    if(f===179)err+=Math.hypot(p.x-q.x,p.y-q.y)/n
   }
  }else compare(pair,kind,f);
  if(f>=36){
   const q=pair[1].q,m=q.grouped||0;
   total+=m;peak=Math.max(peak,m);if(m)steps++
  }
 }
 function row(key,set){
  const values=[pct(set[0]),pct(set[1]),pct(set[0],.95),pct(set[1],.95),total/144,peak,steps,err];
  console.log(rep,key,...values.map(x=>x.toFixed(3)));
  if(once||rep){
   if(!data.has(key))data.set(key,[]);
   data.get(key).push(values)
  }
 }
 if(options.includes('--settle')){
  for(let f=0;f<=120;f++){
   if(f)for(const {sim} of pair)sim.tick();
   compare(pair,kind,179+f);
   if(f===0||f===30||f===120)console.log('settle',kind,f,...pair.map(t=>t.q.measureDensity(t.sim).peak.toFixed(4)))
  }
 }
 if(pressure){
  assert.equal(totals[0].maps,totals[1].maps);
  const key='pressure-'+kind;
  const values=[...totals.map(t=>t.ms/144),totals[0].maps,...totals.map(t=>t.full)];
  console.log(rep,key,...values.map(x=>+x.toFixed(4)));
  if(once||rep){
   if(!data.has(key))data.set(key,[]);
   data.get(key).push(values)
  }
 }
 row(kind,ms);if(kind==='blocks')row('impact',all)
}
for(const [key,r] of data){
 const summary=r[0].map((_,i)=>pct(r.map(v=>v[i])));
 console.log('total',key,...summary.map(x=>x.toFixed(3)),summary[0]?((summary[1]/summary[0]-1)*100).toFixed(1)+'%':'n/a')
}
