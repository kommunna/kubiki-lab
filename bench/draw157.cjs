'use strict';
// Generate a local page. Use ?renderer=webgl2&worker=1&simd=1 at 1280x720.
// Exactly three steps per presentation in this replay only, identical
// sampled poses even on software GL. The shipped scheduler is untouched.
const fs=require('fs'),v=process.argv[2];
if(!['156','157'].includes(v))throw Error('version');
const text=fs.readFileSync(__dirname+'/variant.cjs','utf8');
const lib=text.slice(text.indexOf('function seed()'),text.indexOf('module.exports='));
let page=fs.readFileSync(__dirname+'/../versions/v'+v+'/index.html','utf8');
page=page.replace('compute148.set(option148','globalThis.boot156=performance.now();compute148.set(option148')
 .replace('this.running=true;this.remoteSIMD','globalThis.ready156=performance.now()-boot156;this.running=true;this.remoteSIMD');
page=page.replace('const Shapes={Ash,','globalThis.heat157=b=>heatBuffers.get(layers.get(b));const Shapes={Ash,').replace('return {badge,draw,range,','return {effects,drawParticles,sparkStamp,badge,draw,range,')
 .replace('</head>','<style>#world{height:720px!important;width:1280px!important}</style></head>');
async function run(){
 await compute148.ready;
 if(!woodRenderer||!compute148.threaded||!compute148.vector)throw Error(compute148.label+' '+compute148.status+' gl='+!!woodRenderer);
 document.title='PREPARE '+compute148.label;
 const sample=timing.sample.bind(timing);
 await new Promise(resolve=>{timing.sample=(...args)=>{sample(...args);timing.sample=sample;resolve()}});
 const result={view:[innerWidth,innerHeight],boot:ready156,mode:compute148.label,gl:true,rows:[]};
 // Independent counters in both versions, only while replaying. Save the
 // checkpoint bytes after the timer and encode them after all 42 frames.
 const images=[],probe={copy:0,stage:0,atlas:0,n:0},d=woodRenderer;
 for(const proto of new Set([Object.getPrototypeOf(ctx),Object.getPrototypeOf(new OffscreenCanvas(2,2).getContext('2d'))])){
  const draw=proto.drawImage;
  proto.drawImage=function(...args){
   const t=performance.now(),ret=draw.apply(this,args),dt=performance.now()-t;
   if(args[0]===compute148.stage?.canvas)probe.stage+=dt;
   if(args[0]===d.canvas&&this.canvas===d.sheet)probe.atlas+=dt;
   probe.copy+=dt;probe.n++;return ret
  }
 }
 const transfer=d.canvas.transferToImageBitmap;
 if(transfer)d.canvas.transferToImageBitmap=function(){
  const t=performance.now(),image=transfer.call(this),dt=performance.now()-t;
  probe.atlas+=dt;probe.copy+=dt;return image
 };
 result.pixels=[];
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
 probe.stage=probe.copy=probe.atlas=probe.n=0;
 timing.reset();let start=last=performance.now();
 await new Promise(resolve=>{timing.sample=(s,k,physics,paint)=>{
  sample(s,k,physics,paint);
  const m=compute148.sample,now=performance.now();
  result.rows.push([i-1,now-start,m.workerMs,m.wait,m.pack,input,m.used,digest,cells,physics,paint,probe.copy,probe.stage,probe.atlas,probe.n]);
  probe.stage=probe.copy=probe.atlas=probe.n=0;
  if([1850,1904,1958].includes(i-1)){
   const img=ctx.getImageData(0,0,1280,720);
   images.push([i-1,img]);result.pixels.push([i-1,hash(img.data),ctx.canvas.width,ctx.canvas.height])
  }
  start=performance.now();digest=null;
  if(i>=1974){timing.sample=sample;sim.tick=tick;resolve()}
 }});
 result.end=snapshot();result.stats={...compute148.stats};result.gl=!!woodRenderer&&!woodRenderer.fireFault;
 sim.paused=true;window.result156=result;
 // One isolated final-state comparison, outside the timed interval.
 const aux=document.createElement('canvas');aux.width=1280;aux.height=720;
 const g=aux.getContext('2d'),deltas=[];
 for(const direct of [false,true]){
  d.stage=!direct;
  const t=performance.now();
  Art.drawBase(g,sim,null,d,compute148);
  deltas.push([direct,performance.now()-t,d.marks,hash(g.getImageData(0,0,1280,720).data)])
 }
 result.atlas=deltas;
 d.stage=true;
 result.fx=[];
 for(const fx of [false,true]){
  g.resetTransform();g.globalAlpha=1;g.clearRect(0,0,1280,720);
  const t=performance.now();
  if(fx)EffectBatch.run(d,g,sim.particles.length+sim.ashFx.length+11*sim.bodies.length,'fx',Art.sparkStamp,pass=>Art.effects(pass,g,sim));
  else Art.drawParticles(g,sim);
  result.fx.push([fx,performance.now()-t,d.stats.fx,hash(g.getImageData(0,0,1280,720).data)])
 }
 for(const [step,img] of images){
  g.putImageData(img,0,0);
  const png=aux.toDataURL().split(',')[1];
  for(let j=0;j<png.length;j+=2048)console.log('IMG157_'+step+'_'+j+'_'+png.slice(j,j+2048))
 }
 if($('cpuOpen157')){
  const source=sim.bodies.find(b=>b.art.fire&&b.label==='wood'&&b.art.embers?.size&&b.art.sheet);
  if(source){
   const b={...source,art:{...source.art,grainAngle:.5,damp:null,quenched:null,temper:null}};
   const o=b.art,prep=()=>Shapes.prepareGlow(b,d);
   const one=prep(),two=prep();
   o.grainAngle=.7;const turned=prep();
   const seed=o.sheet.source.seed+1;
   o.sheet={...o.sheet,source:{...o.sheet.source,seed}};
   const changed=prep();
   o.burnRevision=(o.burnRevision||0)+1;prep();
   result.cache=[one===two,one!==turned,turned!==changed,heat157(b).angle===.7,heat157(b).seed===seed,heat157(b).rev===o.burnRevision];
   Shapes.releaseHeat(b)
  }
  $('cpuOpen157').open=true;meter.toggle(true);
  await new Promise(resolve=>{let left=3;timing.sample=(...args)=>{
   sample(...args);if(!--left){timing.sample=sample;resolve()}
  }});
  result.profile=[$('cpu157').children.length,meter.gpu.report().includes('Обугливание'),meter.data.at(-1)?.cpu?.stack===null];
  meter.toggle(false)
 }
 const data=encodeURIComponent(JSON.stringify(result));
 for(let j=0;j<data.length;j+=900){
  document.title='PART '+j+' '+data.slice(j,j+900);
  await new Promise(r=>setTimeout(r,175))
 }
 document.title='DONE ok'
}
const script='(()=>{'+lib+';('+run.toString()+')().catch(e=>{document.title="DONE Error "+e+" "+e.stack})})();';
process.stdout.write(page.replace('</body>',()=>'<script>'+script+'</script></body>'))
