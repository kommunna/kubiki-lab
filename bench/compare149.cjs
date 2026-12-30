'use strict';
// node bench/compare149.cjs 11 0 (mode, zero-based trial), same on both builds.
// Run the output in a fresh tab in the main world of the matching archived
// index.html after loading the game. It uses the actual canvas, game and GL.
const fs=require('node:fs');
const replay=fs.readFileSync(__dirname+'/variant.cjs','utf8');
const variant=replay.slice(replay.indexOf('function seed()'),replay.indexOf('module.exports='))+fs.readFileSync(__dirname+'/dense149.cjs','utf8').split('module.exports=')[0];
// 00probe and 00probecanvas run the same replay with archive/reference
// readbacks and frequent mode changes, entirely outside the timed runs.
async function compare(mode,rep){
 const raf=window.requestAnimationFrame.bind(window);
 const next=()=>new Promise(resolve=>raf(()=>resolve(performance.now())));
 const now=()=>performance.now();
 window.requestAnimationFrame=fn=>fn===frame?0:raf(fn);
 await next();await next();
 const info=x=>{
  // Store full records even when the host truncates a long title.
  (window.kubikiFrames??=[]).push(x);
  document.title=JSON.stringify(x)
 };
 const d=compute148;
 if(d)await d.ready;
 const canvas=mode.includes('canvas');
 const gl=woodDevice?.gl;
 if(!canvas&&!woodRenderer)throw Error('WebGL 2 unavailable');
 if(canvas&&woodRenderer)switchRenderer(false,true);
 if(d&&(Number(d.vector)!==+mode[0]||Number(d.threaded)!==+mode[1]))throw Error(d.label+' '+d.status);
 info([innerWidth,innerHeight,devicePixelRatio,!!gl,d?.label]);
 const view=world;view.width=1280;view.height=720;
 let s,motion;
 function mixed(){
  seed();const s=new Sandbox(1280,720,65);s.gravity(9.81,0);
  for(let i=0;i<32;i++)s.add(['wood','iron','stone','ice','glass','cube','jelly','brick'][i%8],570+i%8*60,520-Math.floor(i/8)*61,0,i*.05);
  for(let i=0;i<36;i++)s.lab.pour(i%6?'sand':'powder',165+(i%6)*16,78+(i>>2)*16,3,(i%4)/4);
  for(let i=0;i<20;i++)s.water.pour(400+i%4*29,75+i*13,65,13,i%4?null:'acid');
  return s
 }
 function move(i,mix){
  if(!mix)steer(s,i,motion);
  else{
   s.water.stream(450,48,65,s.engine.gravity);
   if(i%3===0)s.lab.pour('sand',213,110,3,.4);
   if(i%4===0)s.flame(762,342,4,.2);
  }
  s.tick();
  if(mix){
   s.ashFx=Array.from({length:280},(_,j)=>({x:530+j*31%640,y:200+(j*67+i*2)%335,life:.8,total:1,angle:j*.19,r:1+j%4,shade:j%4,phase:j*.5,k:j%5}));
   for(let j=0;j<90;j++){
    s.particle(779+j%17*12,217+j%9*13,2,4,2+j%3,.12,['sawdust','splinter','dust','spark','steam','shard'][j%6]);
    const p=s.particles.at(-1);
    if(p.type==='splinter'||p.type==='sawdust'){p.angle=j*.37;p.spin=j%5-2;p.stretch=1+j%4*.25}
   }
  }
 }
 if(mode.includes('probe')){
  // Independent pages (00probe on v148 and v149) use a digest to compare
  // identical state and full RGBA buffers without a second draw.
  const hash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
   v=>v.toString(16).padStart(2,'0')).join('');

  s=setup({Sandbox,Shapes});motion=controller(s);
  let index=0;
  const pixels=()=>ctx.getImageData(0,0,1280,720).data;
  for(const at of [1056,1585,1916,50]){
   const mix=at===50;
   if(mix){s=mixed();index=0}
   while(index<at-4){move(index++,mix);if(index%100===0)await new Promise(r=>setTimeout(r,0))}
   for(let i=at-4;i<at+4;i++){
    move(index++,mix);
    const id=(i-at+4)%4,held=s.grab;
    const before=state148(s);
    if(d){
     if(mode.includes('probe')){
      const toggle=k=>window.dispatchEvent(new KeyboardEvent('keydown',{code:'Key'+k,key:k.toLowerCase()}));
      if(d.simd!==!!(id&1))toggle('I');
      if(d.worker!==!!(id&2))toggle('T');
      toggle('W');toggle('W');await d.ready
     }else await d.set(!!(id&1),!!(id&2));
     if(+d.vector!==(id&1)||+d.threaded!==(id>>1))throw Error(d.label+' '+d.status)
    }
    for(const z of i<at?[1]:[1,2]){
     ctx.setTransform(z,0,0,z,z===1?0:-650,z===1?0:-640);
     await d.draw(ctx,s,null,null,woodRenderer);
     if(!canvas&&(woodRenderer.fireFault||woodRenderer.failed))throw Error('GPU fallback');
     if(s.grab!==held||state148(s)!==before)throw Error('State at '+i);
     if(i>=at){
      info({i,z,mode:d.label,frame:await hash(pixels()),state:await hash(new TextEncoder().encode(before))});
      await new Promise(r=>setTimeout(r,6))
     }
    }
   }
  }
  document.title='DONE '+mode+' '+JSON.stringify(d?.stats||{});return
 }
 const long=mode.includes('long'),pile=mode.includes('dense');
 const regions=pile?[130]:long?[1900]:[1056,1585,1916,50],N=long?60:6;
 const run=pile?dense({setup,seed,controller},{Sandbox,Shapes}):null;
 if(run)s=run.s;else{s=setup({Sandbox,Shapes});motion=controller(s)}
 let index=0;
 for(let at of regions){
   const mix=at===50;
   if(mix){s=mixed();index=0}
   const advance=()=>{if(run){run.input(index++);s.tick()}else move(index++,mix)};
   while(index<at-4){advance();if(index%100===0)await new Promise(r=>setTimeout(r,0))}
   const rows=[];
   let t0=await next();
   for(let i=at-4;i<at+N;i++){
    const calls=d?.stats.calls||0,ts=now();advance();const te=now();
    ctx.setTransform(1,0,0,1,0,0);
    const result=d.draw(ctx,s,null,null,woodRenderer);
    if(result)await result;
    const b=now(),v=d?.sample||{},t1=await next();
    if(!canvas&&(!woodRenderer||woodRenderer.failed||woodRenderer.fireFault))throw Error('GPU fallback at '+i);
    if(d?.stats.fallback)throw Error(d.status);
    if(i>=at)rows.push({mode,rep,at,i,dt:t1-t0,main:b-ts-(v.wait||0),sim:te-ts,draw:b-te,after:t1-b,
     input:s.grab?b-ts:null,drag:!!s.grab,bodies:s.bodies.length,active:s.bodies.filter(b=>!b.isSleeping).length,
     grains:s.pbd.items.length,drops:s.water.drops.length,fire:woodRenderer?.fireDrawn,
     calls:(d?.stats.calls||0)-calls,...v});
    t0=t1
   }
   for(const row of rows){info(row);await new Promise(r=>setTimeout(r,2))}
  }
 document.title='DONE '+mode+' '+JSON.stringify(d?.stats||{})
}
const mode=process.argv[2]||'00';
const rep=Number(process.argv[3]||0);
process.stdout.write('(()=>{'+variant+';('+compare.toString()+')('+JSON.stringify(mode)+','+rep+').catch(e=>{document.title="DONE Error "+e+" "+e.stack})})()');
