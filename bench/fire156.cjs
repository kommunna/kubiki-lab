'use strict';
// Generate a local page. Use ?renderer=webgl2&worker=1&simd=1 at 1280x720.
// Exactly three steps per presentation in this replay only, identical
// sampled poses even on software GL. The shipped scheduler is untouched.
const fs=require('fs'),v=process.argv[2];
if(!['155','156'].includes(v))throw Error('version');
const text=fs.readFileSync(__dirname+'/variant.cjs','utf8');
const lib=text.slice(text.indexOf('function seed()'),text.indexOf('module.exports='));
let page=fs.readFileSync(__dirname+'/../versions/v'+v+'/index.html','utf8');
page=page.replace('compute148.set(option148','globalThis.boot156=performance.now();compute148.set(option148')
 .replace('this.running=true;this.remoteSIMD','globalThis.ready156=performance.now()-boot156;this.running=true;this.remoteSIMD');
async function run(){
 await compute148.ready;
 if(!woodRenderer||!compute148.threaded||!compute148.vector)throw Error(compute148.label+' '+compute148.status+' gl='+!!woodRenderer);
 document.title='PREPARE '+compute148.label;
 const sample=timing.sample.bind(timing);
 await new Promise(resolve=>{timing.sample=(...args)=>{sample(...args);timing.sample=sample;resolve()}});
 const result={view:[innerWidth,innerHeight],boot:ready156,mode:compute148.label,gl:true,rows:[]};
 sim=setup({Sandbox,Shapes});
 const hand=controller(sim),tick=sim.tick.bind(sim);
 let i=0;
 for(;i<1848;i++){steer(sim,i,hand);tick()}
 function hash(a){
  let h=2166136261;
  for(let j=0;j<a.length;j++)h=Math.imul(h^a[j],16777619);
  return h>>>0
 }
 const snapshot=()=>[counts(sim),hash(new TextEncoder().encode(state148(sim)))];
 result.start=snapshot();
 sim.tick=()=>{steer(sim,i++,hand);tick()};
 timing.begin=()=>3;timing.present=()=>false;
 const send=compute148.send.bind(compute148);
 let digest,input,cells;
 compute148.send=(job,step)=>{
  input=job.bytes;cells=job.plan.cells;
  return send(job,step)
 };
 const sources=compute148.sources.bind(compute148);
 compute148.sources=(...args)=>{
  const d=compute148.result?.data;
  if(d)digest=hash(new Uint32Array(d.output,0,(d.bytes-input)/4));
  return sources(...args)
 };
 document.title='MEASURE';
 timing.reset();let start=last=performance.now();
 await new Promise(resolve=>{timing.sample=(s,k,physics,paint)=>{
  sample(s,k,physics,paint);
  const m=compute148.sample,now=performance.now();
  result.rows.push([i-1,now-start,m.workerMs,m.wait,m.pack,input,m.used,digest,cells,physics,paint]);
  start=now;digest=null;
  if(i>=1974){timing.sample=sample;sim.tick=tick;resolve()}
 }});
 result.end=snapshot();result.stats={...compute148.stats};result.gl=!!woodRenderer&&!woodRenderer.fireFault;
 sim.paused=true;window.result156=result;
 const data=encodeURIComponent(JSON.stringify(result));
 for(let j=0;j<data.length;j+=900){
  document.title='PART '+j+' '+data.slice(j,j+900);
  await new Promise(r=>setTimeout(r,45))
 }
 document.title='DONE ok'
}
const script='(()=>{'+lib+';('+run.toString()+')().catch(e=>{document.title="DONE Error "+e+" "+e.stack})})();';
process.stdout.write(page.replace('</body>',()=>'<script>'+script+'</script></body>'))
