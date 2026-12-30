'use strict';
// Print a console snippet for a fresh archived game. Use ?renderer=webgl2&simd=0&worker=0.
// Warm the exact route with physics only, then let the real game own rAF and its debt.
const text=require('node:fs').readFileSync(__dirname+'/variant.cjs','utf8');
const lib=text.slice(text.indexOf('function seed()'),text.indexOf('function state148('));
async function compare(){
 await compute148.ready;
 sim=setup({Sandbox,Shapes});
 const hand=controller(sim);
 let index=0,interval=0;
 const tick=sim.tick.bind(sim),begin=timing.begin.bind(timing),sample=timing.sample.bind(timing);
 for(;index<1965;index++){steer(sim,index,hand);tick()}
 const rows=[],moves=[];
 sim.tick=()=>{
  const t=performance.now();steer(sim,index,hand);
  moves.push([index++,performance.now()-t,sim.grab?.parts[0]?.b.id]);tick()
 };
 timing.begin=(ms,...args)=>{interval=ms;return begin(ms,...args)};
 timing.reset();last=performance.now();
 const result={width:innerWidth,height:innerHeight,dpr:devicePixelRatio,webgl:!!woodRenderer,mode:compute148.label,rows};
 await new Promise(resolve=>{
  timing.sample=(s,k,physics,paint)=>{
   sample(s,k,physics,paint);
   rows.push([index-1,interval,k,physics,paint,timing.credit,s.pbd.items.length]);
   if(rows.length>=26){timing.sample=sample;resolve()}
  }
 });
 result.moves=moves.slice();result.final=counts(sim);result.fallback=compute148.stats.fallback;
 const raf=window.requestAnimationFrame.bind(window);
 window.requestAnimationFrame=fn=>fn===frame?0:raf(fn);
 await new Promise(raf);
 if($('sandDetail')){
  $('sandDetail').open=true;meter.toggle(true);
  const t=await new Promise(raf);await renderFrame150(t);
  const p=meter.pending;p.interval=(await new Promise(raf))-t;
  meter.sandReadout(p);result.details=$('sandNumbers').textContent;
  meter.toggle(false)
 }
 switchRenderer(false,true);await compute148.draw(ctx,sim,null,null,null);
 result.canvas=!woodRenderer;
 switchRenderer(true,true);
 if(woodRenderer){
  const old=woodRenderer.fields;
  woodRenderer.fields=true;sim.pbd.revision++;
  await compute148.draw(ctx,sim,null,null,woodRenderer);
  result.fields=woodRenderer?.stats.fields||0;
  if(woodRenderer)woodRenderer.fields=old
 }
 result.modes=[];
 for(const a of [[true,false],[false,true],[true,true],[false,false]]){
  compute148.set(...a);await compute148.ready;await compute148.draw(ctx,sim,null,null,woodRenderer);
  result.modes.push([compute148.vector,compute148.threaded,compute148.status])
 }
 window.requestAnimationFrame=raf;
 window.kubiki151=result;
 const data=encodeURIComponent(JSON.stringify(result));
 for(let j=0;j<data.length;j+=450){
  document.title='PART '+j+' '+data.slice(j,j+450);
  await new Promise(r=>setTimeout(r,60))
 }
 document.title='DONE ok'
}
process.stdout.write('(()=>{'+lib+';('+compare.toString()+')().catch(e=>{document.title="DONE Error "+e+" "+e.stack})})();void 0')
