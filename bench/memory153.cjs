'use strict';
// Run from the repository root with Node. Open the generated local copy at
// 1280x720, ?renderer=webgl2&worker=1&simd=0. One ordinary rAF run per page.
// The only archive instrumentation exposes existing WeakMaps to the counter.
const fs=require('node:fs'),v=process.argv[2];
if(!['152','153'].includes(v))throw Error('version');
const text=fs.readFileSync(__dirname+'/variant.cjs','utf8');
const lib=text.slice(text.indexOf('function seed()'),text.indexOf('function state148('));
let page=fs.readFileSync(__dirname+'/../versions/v'+v+'/index.html','utf8');
page=page.replace('const Shapes={Ash,','globalThis.thermal153={layers,heatBuffers,materialBoards};const Shapes={Ash,')
 .replace('return {badge,draw,range,','globalThis.raster153={flames,grainLayers,mixedLayers};return {badge,draw,range,');
function buffers(){
 const seen=new Set(),sizes={heat:0,physics:0,fire:0,grains:0,device:0,worker:0};
 function add(k,a){
  if(ArrayBuffer.isView(a))a=a.buffer;
  if(a instanceof ArrayBuffer&&!seen.has(a)){seen.add(a);sizes[k]+=a.byteLength}
 }
 function scan(k,o){if(o)for(const key in o)add(k,o[key])}
 const q=sim.pbd,e=sim.engine,r=raster153,t=thermal153;
 for(const b of sim.bodies){
  const buf=t.heatBuffers.get(t.layers.get(b));
  if(buf){scan('heat',buf);add('heat',buf.image.data);scan('heat',t.materialBoards.get(buf.grain))}
  scan('physics',b.art.sheet);scan('physics',b.art.fracturing?.cloud);
  scan('worker',compute148.packet.keys.get(b))
 }
 for(const o of [sim,sim.barriers,sim.water,sim.buoyancy,q,q.queries,q.flow,q.cache,q.core,q.slopes,e.region,e.region?.solver,e.detector.contours,e.detector.contours?.solver,e.pairs])scan('physics',o);
 function grain(o){
  const a=r.grainLayers.get(o);scan('grains',a);scan('grains',a?.heat);
  if(a?.patches)for(const v of a.patches.values())scan('grains',v)
 }
 grain(q);
 const group=r.mixedLayers.get(q);if(group)for(const layer of group.layers.values())grain(layer);
 const f=r.flames.get(sim);scan('fire',f);scan('fire',f?.gpu);
 scan('device',woodDevice);scan('device',woodDevice?.effects);scan('worker',compute148.packet);
 return {...sizes,total:Object.values(sizes).reduce((a,b)=>a+b,0),heap:performance.memory?.usedJSHeapSize??null}
}
async function run(){
 await compute148.ready;
 const sample=timing.sample.bind(timing);
 function frames(n){
  return new Promise(resolve=>{timing.sample=(...args)=>{
   sample(...args);if(!--n){timing.sample=sample;resolve()}
  }})
 }
 await frames(1);
 const result={view:[innerWidth,innerHeight,devicePixelRatio],gl:!!woodRenderer,compute:compute148.label};
 sim=setup({Sandbox,Shapes});
 const hand=controller(sim),tick=sim.tick.bind(sim);
 let i=0;
 for(;i<1848;i++){steer(sim,i,hand);tick()}
 result.start=counts(sim);result.grip=[];
 sim.tick=()=>{
  if(i<=1965)steer(sim,i,hand);
  if([1860,1865,1964,1965].includes(i))result.grip.push([i,sim.grab?.parts[0]?.b.id??null,sim.pbd.items.length]);
  tick();i++;
  if(i===1974)result.control=counts(sim)
 };
 const rows=result.rows=[];
 document.title='MEASURE';
 timing.reset();let start=last=performance.now();
 await new Promise(resolve=>{
  timing.sample=(s,k,physics,paint)=>{
   sample(s,k,physics,paint);
   const now=performance.now(),b=buffers();
   rows.push([i-1,now-start,k,b.total]);
   if(!result.peak||b.total>result.peak.total)result.peak=b;
   start=now;
   if(i>=1974){timing.sample=sample;sim.tick=tick;resolve()}
  }
 });
 result.jobs=compute148.stats.applied;
 const old=new Set(sim.bodies.map(b=>b.id));
 document.title='CLEAR';
 $('emptyField').click();
 await frames(3);
 result.empty=counts(sim);result.buffersEmpty=buffers();
 document.title='EMPTY';
 await frames(4);
 document.title='NEW';
 const b=sim.add('wood',380,240),p={...b.position};
 const seed=b.art.sheet?.source.seed;
 selection.clear();selection.add(b);
 beginGrab(72,b,p,100);
 dragSelection(gesture,{x:490,y:250},120);
 await frames(2);
 result.moved=b.position.x-p.x;
 result.beforeRelease=[b.id,seed,sim.bodies.length,sim.grab?.members.has(b)];
 end({type:'pointerup',pointerId:72,timeStamp:150,clientX:view.left+490*view.width/world.clientWidth,clientY:view.top+250*view.height/world.clientHeight});
 await frames(4);
 const items=sim.bodies.map(q=>[q.id,q.label,q.art.sheet?.source.seed,q.art.stage,q.art.fire,old.has(q.id)]);
 result.newObject={...counts(sim),items,fx:[...new Set(sim.particles.map(p=>p.type))],
  ok:sim.bodies.length>0&&sim.bodies.every(q=>!old.has(q.id)&&q.label==='wood'&&!q.art.fire&&(q===b||q.art.sheet?.source.seed===seed))&&!sim.grab&&!sim.pbd.items.length&&!sim.ashFx.length&&result.moved!==0};
 result.after=buffers();
 window.kubiki153=result;
 const data=encodeURIComponent(JSON.stringify(result));
 for(let j=0;j<data.length;j+=450){
  document.title='PART '+j+' '+data.slice(j,j+450);
  await new Promise(r=>setTimeout(r,60))
 }
 document.title='DONE ok'
}
const script='(()=>{'+lib+buffers.toString()+';('+run.toString()+')().catch(e=>{document.title="DONE Error "+e+" "+e.stack})})();';
process.stdout.write(page.replace('</body>',()=>'<script>'+script+'</script></body>'))
