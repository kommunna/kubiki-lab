'use strict';
const fs=require('fs'),{engine,setup,controller,steer,counts,Canvas}=require('./variant.cjs');
const [version='143',name='trial',...modes]=process.argv.slice(2),has=x=>modes.includes(x),v=+version;
const flags={diag:has('diag'),stages:+modes.find(x=>/^\d+$/.test(x))||7};
for(const m of modes)if(m.startsWith('no'))flags[m]=true;
const prefix=__dirname+'/raw/'+name;
const now=()=>performance.now();let row;
const prev=has('resume')?JSON.parse(fs.readFileSync(prefix+'.partial')):null;
const resume=prev?.rows.length||0;
if(prev)console.log('Resume at',resume);
function wrap(o,k,label=k){
 const f=o[k]; if(!f)throw Error('Undefined '+k);
 o[k]=function(...args){
  const t=now();try{return f.apply(this,args)}finally{row[label]=(row[label]||0)+(now()-t);if(label==='rigid')row.sub++}
 }
}
flags.probe=src=>src.replace('else root.PBDSand=PBDSand','else {root.PBDSand=PBDSand;root.PressFlow=PressFlow;root.PressureIndex=PressureIndex}')
 .replace('const passes=this.relaxed','const passes=this.testPass??(this.relaxed').replace('?2:PASSES;','?2:PASSES);');
const E=engine(v,flags);
const meter=Array.from(fs.readFileSync(__dirname+'/../versions/v'+v+'/test.html','utf8').matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]).find(x=>x.includes('class FrameBudget'));
E.FrameBudget=new Function('globalThis',meter+';return FrameBudget;')(E);
if(has('profile')){
 const P=E.PBDSand.prototype;
 for(const k of ['support','environment','trackSolids','bounds','predict','neighbours','project','syncRest','commitStep','beforeStep'])wrap(P,k);
 wrap(E.PressFlow.prototype,'move','pressFlow');wrap(E.PressureIndex.prototype,'build','pressGrid');
 for(const k of ['burn','impact','scorch','step'])wrap(E.Shapes,k,'shape_'+k);
 for(const k of ['hit','advance','loads'])wrap(E.Shapes.Ash,k,'ash_'+k);
 wrap(E.Contacts.Sleeping,'update','sleepTime');
 wrap(E.Sandbox.prototype,'flightSteps');wrap(E.Sandbox.prototype,'guide');
 wrap(E.Shapes.ParticleWalls.prototype,'sweep','walls');
}
wrap(E.Rigid,'step','rigid');wrap(E.PBDSand.prototype,'step','pbd');
const paint=has('paint'),free=has('free'),c=paint&&new Canvas(1280,720).getContext('2d');
const meta={v,name,modes,flags,grabs:[],cuts:[],peak:0,last:0,restarts:[...(prev?.meta.restarts||[]),...(prev?[resume]:[])]},rows=[];
function run(warm){
 const s=setup(E);let i=0;
 const ctrl=controller(s,{start(b,p,t){
    let a=now();const state=s.snapshot();let u=now();
    s.hold(b,p,[b],t);let w=now();if(!warm)meta.grabs.push({i,id:b.id,p,area:b.area,n:s.bodies.length,snapshot:u-a,hold:w-u,total:w-a})
   },stop(t){let a=now();s.release(t);if(!warm)Object.assign(meta.grabs.at(-1),{end:i,release:now()-a})}});
 const budget=E.FrameBudget?new E.FrameBudget():null;
 let last=0;
 for(;i<(warm?245:12000);i++){
  row={i,sub:0,rigid:0,pbd:0};
  if(!free||i<80)steer(s,i,ctrl);
  if(has('two')&&i>=1970&&i<=2279)s.pbd.testPass=2;else s.pbd.testPass=undefined;
  if(!warm&&prev&&i===resume){
   for(let j=0;j<meta.grabs.length;j++)Object.assign(meta.grabs[j],prev.meta.grabs[j]);
  }
  if(paint&&!warm&&global.gc&&i%120===0)global.gc();
  const drawNow=paint&&(warm||i>=resume-30);
  if(drawNow){if(has('reset'))c.reset();budget?.apply(s)}
  const a=now();s.tick();const b=now();
  if(drawNow){E.Art.draw(c,s);c.getImageData(0,0,1,1)}
  const d=now();
  if(warm)continue;
  if(drawNow)budget?.sample(s,1,b-a,d-b);
  const count=counts(s);
  if(count.cells||count.fire)last=meta.last=i;
  if(count.ash&&!meta.firstAsh)meta.firstAsh=i;
  if(s.coalCuts)meta.cuts.push([i,s.coalCuts]);
  if(count.n>1&&!meta.firstCut)meta.firstCut=i;
  if(i===2379)meta.slice=count;
  meta.peak=Math.max(meta.peak,count.n);
  Object.assign(row,count,{tick:b-a,draw:d-b,total:d-a,cuts:s.coalCuts,work:s.pbd.workCount,level:s.visualLevel||0});
  for(const key in row)if(!Number.isInteger(row[key]))row[key]=+row[key].toFixed(5);
  if(i<resume){
   const old=prev.rows[i];
   for(const k of ['n','parts','sub','pairs','cells','ash'])if(row[k]!==old[k])throw Error('state diverged at '+i+' '+k);
   rows.push(old);continue
  }
  rows.push(row);
  if(i%100===0){
   fs.writeFileSync(prefix+'.status',JSON.stringify({...row,rss:process.memoryUsage().rss}));
   if(paint&&!warm)fs.writeFileSync(prefix+'.partial',JSON.stringify({meta,rows}))
  }
  if(has('first')&&i===1089)break;
  if(has('main')&&i===2379)break;
  if(i>=100&&i>=last+60&&(free||i>=2379))break
 }
}
run(true);run(false);
meta.end=rows.at(-1);fs.writeFileSync(prefix+'.json',JSON.stringify({meta,rows}));
fs.unlinkSync(prefix+'.status');if(paint)fs.unlinkSync(prefix+'.partial');console.log(name,meta.peak,meta.last,meta.end.i,meta.end.n,meta.end.ash);
