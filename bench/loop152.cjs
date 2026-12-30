'use strict';
// Run once in each freshly loaded archived game at 1280x720, DPR 1,
// ?renderer=webgl2&simd=0&worker=1. Only the fixture setup bypasses rAF.
const source=require('node:fs').readFileSync(__dirname+'/variant.cjs','utf8');
const lib=source.slice(source.indexOf('function seed()'),source.indexOf('function state148('));
async function compare(){
 const raf=()=>new Promise(resolve=>requestAnimationFrame(resolve));
 await compute148.ready;await raf();
 const out={view:[innerWidth,innerHeight,devicePixelRatio],gl:!!woodRenderer,compute:compute148.label};
 if(typeof timing.spend==='function'&&!window.skipPause152){
  toggle();const before=sim.t;
  await new Promise(resolve=>setTimeout(resolve,200));
  const held=sim.t===before;
  const debt=timing.credit;toggle();
  await raf();await raf();
  out.pause={held,debt,advanced:(sim.t-before)*60}
 }
 // Join at the end of a complete frame. A bare rAF may land between
 // two cooperative slices of a previous scene, even after resuming.
 if(typeof timing.spend==='function')await new Promise(resolve=>{
  const sample=timing.sample.bind(timing);
  timing.sample=(...args)=>{timing.sample=sample;sample(...args);resolve()}
 });
 sim=setup({Sandbox,Shapes});
 let i=0;
 const grip=controller(sim),tick=sim.tick.bind(sim);
 const first=1848,stop=1974;
 for(;i<first;i++){steer(sim,i,grip);tick()}
 out.start=counts(sim);
 const rows=out.rows=[],targets=out.targets=[],delays=out.commandToDraw=[],waits=out.eventLoop=[];
 // Submit a task during each step. This measures when the browser can
 // service another command, independently of the deterministic replay.
 const channel=new MessageChannel();
 channel.port1.onmessage=e=>waits.push(performance.now()-e.data);
 const submitted=[];
 const move=grip.move;
 grip.move=(p,t)=>{submitted.push(performance.now());move(p,t)};
 sim.tick=()=>{
  if(i<stop){
   channel.port2.postMessage(performance.now());
   steer(sim,i,grip);
   if([1860,1865,1964,1965].includes(i))targets.push([i,sim.grab?.parts[0]?.b.id??null,sim.pbd.items.length])
  }
  tick();i++;if(i===stop)out.atRelease=counts(sim)
 };
 const sample=timing.sample.bind(timing);
 let start=performance.now(),previous=start;
 timing.reset();last=start;
 await new Promise(resolve=>{
  timing.sample=(s,k,physics,paint)=>{
   sample(s,k,physics,paint);
   const end=performance.now(),cost=compute148.sample;
   for(const at of submitted)delays.push(end-at);
   submitted.length=0;
   rows.push([i-1,end-previous,k,physics,paint,(end-start)-(i-first)*1000/60,cost?.used||0,cost?.wait||0,cost?.overlap||0]);
   previous=end;
   if(i>=stop){timing.sample=sample;sim.tick=tick;resolve()}
  }
 });
 out.end=counts(sim);out.worker={...compute148.stats};
 // Deliver outstanding task probes before exporting the small result.
 await new Promise(resolve=>{
  channel.port1.onmessage=e=>{if(e.data===null)resolve();else waits.push(performance.now()-e.data)};
  channel.port2.postMessage(null)
 });
 channel.port1.close();channel.port2.close();
 window.kubiki152=out;
 const data=encodeURIComponent(JSON.stringify(out));
 for(let j=0;j<data.length;j+=450){
  document.title='PART '+j+' '+data.slice(j,j+450);
  await new Promise(r=>setTimeout(r,45))
 }
 document.title='DONE ok'
}
process.stdout.write('(()=>{'+lib+';('+compare.toString()+')().catch(e=>{document.title="DONE Error "+e+" "+e.stack})})();void 0')
