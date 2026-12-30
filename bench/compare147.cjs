'use strict';
// Print a local browser test driver. Run it in the main world of an archived
// index.html after loading the game. It uses the actual canvas, game and GL.
const fs=require('node:fs');
const replay=fs.readFileSync(__dirname+'/variant.cjs','utf8');
const variant=replay.slice(replay.indexOf('function seed()'),replay.indexOf('module.exports='));
async function compare(mode,detail){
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
 const profile=mode.includes('profile');
 const canvas=mode.split(',').includes('canvas');
 const gl=woodDevice?.gl;
 const adapter=gl?.getExtension('WEBGL_debug_renderer_info');
 const timer=gl?.getExtension('EXT_disjoint_timer_query_webgl2');
 info([innerWidth,innerHeight,devicePixelRatio,!!gl,!!timer,adapter&&gl.getParameter(adapter.UNMASKED_RENDERER_WEBGL)]);
 console.warn=(...args)=>info(['warn',...args.map(String)]);
 if(!canvas&&!gl)throw Error('WebGL 2 unavailable');
 switchRenderer(!canvas,true);
 if(woodRenderer?.configure)woodRenderer.configure(mode);
 let row={};
 const add=(k,n=1)=>row[k]=(row[k]||0)+n;
 function wrap(obj,key,label,observe){
  const original=obj[key];
  if(!original)return;
  obj[key]=function(...args){
   const start=now(),out=original.apply(this,args);
   const elapsed=now()-start;
   add(label,elapsed);add('#'+label);
   if(observe)observe.call(this,args,elapsed);
   return out
  }
 }
 if(profile||detail){
  // Observe the offscreen sheet import as well as visible world draws.
  const offscreen=Object.getPrototypeOf(new OffscreenCanvas(2,2).getContext('2d'));
  wrap(offscreen,'drawImage','offscreen',([img],dt)=>{if(img===woodDevice?.canvas){add('import');add('importMs',dt)}});
  for(const name of ['prepare','project','batch','flush','glow','blit','bind','submit','begin'])wrap(WoodGL.prototype,name,name);
  for(const name of ['step','paint'])wrap(FireGL.prototype,name,'fire'+name);
  wrap(FireGL.prototype,'upload','upload',function([a,data,x,y,w=a.w,h=a.h],dt){
   const key=['flow','fed','burn','mask','skin','cloud'].find(k=>a===this[k])||'init';
   add('bytes.'+key,w*h*data.byteLength/(a.w*a.h));add('ms.'+key,dt)
  });
  for(const name of ['scorch','prepareGlow'])wrap(Shapes,name,name);
  wrap(ctx,'drawImage','image',([img],dt)=>{if(img===woodDevice?.canvas||img instanceof ImageBitmap){add('cross');add('crossMs',dt)}});
  if(gl){
   for(const name of ['drawArrays','drawArraysInstanced','texImage2D','texSubImage2D','bufferData','bufferSubData'])wrap(gl,name,'gl.'+name,([a,b,c,d,e,f,g,h,i])=>{
    if(name==='bufferData')add('buffer',e?e*b.BYTES_PER_ELEMENT:b.byteLength||b);
    if(name==='bufferSubData')add('buffer',e?e*c.BYTES_PER_ELEMENT:c.byteLength);
    if(name==='texImage2D'&&f?.width)add('texture',4*f.width*f.height);
    if(name==='texSubImage2D')add('texture',e*f*(h===gl.FLOAT?4:1)*(g===gl.RGBA?4:1))
   })
  }
 }
 const query=()=>{if(!timer||canvas)return;const q=gl.createQuery();gl.beginQuery(timer.TIME_ELAPSED_EXT,q);return q};
 const finish=q=>{if(q)gl.endQuery(timer.TIME_ELAPSED_EXT)};
 const read=q=>{if(!q)return;let v;if(gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE)&&!gl.getParameter(timer.GPU_DISJOINT_EXT))v=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6;gl.deleteQuery(q);return v};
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
 const regions=mode.includes('mix')?[50]:[1056,1585,1916,50],reps=profile||mode.includes('short')?1:3,N=profile?4:6;
 for(let rep=0;rep<reps;rep++){
  s=setup({Sandbox,Shapes});motion=controller(s);
  let index=0;
  for(let at of regions){
   const mix=at===50;
   if(mix){s=mixed();index=0}
   while(index<at-4){move(index++,mix);if(index%100===0)await new Promise(r=>setTimeout(r,0))}
   const rows=[],queries=[];
   let t0=await next();
   for(let i=at-4;i<at+N;i++){
    row={};let ts=now();move(index++,mix);let te=now();
    if(profile||detail){
     for(const b of s.bodies){
      const o=b.art;add(!['wood','coal'].includes(b.label)?'other':o.flex||o.relax?.elastic?'flex':o.fade!=null?'fade':o.fire?'lit':o.charred?.size?'char':o.damp?.size?'wet':o.quenched?.size?'quenched':o.temper||o.focus||o.heat>.02?'heat':'dry')
     }
    }
    const q=query();ctx.setTransform(1,0,0,1,0,0);const a=now();
    Art.draw(ctx,s,null,null,woodRenderer);
    const b=now();finish(q);
    if(!canvas&&(!woodRenderer||woodRenderer.failed||woodRenderer.fireFault))throw Error('GPU fallback at '+i);
    const t1=await next();
    if(i>=at){
     queries.push(q);
     rows.push({...row,i,dt:t1-t0,wall:t1-ts,sim:te-ts,draw:b-a,wait:t1-b,bodies:s.bodies.length,active:s.bodies.filter(b=>!b.isSleeping).length,grains:s.pbd.items.length,drops:s.water.drops.length,
      drag:!!s.grab,faces:woodRenderer?.batched,marks:woodRenderer?.marks,fire:woodRenderer?.fireDrawn,acc:Art.sandAccelerated(s.pbd),diag:woodRenderer?.stats&&{...woodRenderer.stats}})
    }else if(q)gl.deleteQuery(q);
    t0=t1
   }
   for(let i=0;i<rows.length;i++){rows[i].gpu=read(queries[i]);info({mode,rep,at,...rows[i]});await new Promise(r=>setTimeout(r,1))}
  }
 }
 document.title='DONE '+mode
}
const mode=process.argv[2]||'profile';
process.stdout.write('(()=>{'+variant+';('+compare.toString()+')('+JSON.stringify(mode)+','+process.argv.includes('--detail')+').catch(e=>{document.title="DONE Error "+e+" "+e.stack})})()');
