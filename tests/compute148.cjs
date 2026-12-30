'use strict';
// No canvas or third-party packages. Compare the archived v147.3 source pass
// byte-for-byte, including real transfers to a JS worker in another isolate.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {Worker:Thread}=require('node:worker_threads');
const Sandbox=require('../physics.js'),Shapes=require('../shapes.js');
const read=f=>fs.readFileSync(__dirname+'/../'+f,'utf8');
const expose=s=>s.replace('return {badge,draw,range','return {fireSources,badge,draw,range');
const old=Array.from(read('versions/v147.3/index.html').matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]).find(s=>s.includes('const Art='));
const reference=new Function('Shapes',expose(old)+';return Art.fireSources')(Shapes);
let live=0;
class Worker {
 constructor(src){
  this.w=new Thread(`const {parentPort:p}=require('node:worker_threads');
globalThis.self={postMessage:(v,list)=>p.postMessage(v,list)};
p.on('message',data=>self.onmessage({data}));`+src,{eval:true});
  live++;assert.equal(live,1);
  this.w.on('message',data=>{if(data.error)console.error(data.error);this.onmessage({data})});
  this.w.on('error',e=>{console.error(e);this.onerror({preventDefault(){}})})
 }
 postMessage(...a){this.w.postMessage(...a)}
 terminate(){live--;this.w.terminate()}
}
function tools(worker=Worker,wasm=WebAssembly){
 const src=expose(read('art.js'))+read('skin148.js')+'\n'+read('compute148.js');
 return new Function('Shapes','Worker','WebAssembly','document','Blob','URL',src+';return {Art,Compute148,sourceField148}')(
  Shapes,worker,wasm,{hidden:false},class{constructor(a){this.src=a.join('')}},
  {createObjectURL:b=>b.src,revokeObjectURL(){}})
}
const {Art,Compute148,sourceField148}=tools();
const d=new Compute148();
async function test(){
 const s=new Sandbox(1280,720,65);s.gravity(9.81,0);
 const parts=[];
 for(let i=0;i<3;i++){
  const b=Shapes.create(s,'wood','rectangle',{x:120+i*250,y:125,w:211,h:227},{seed:349+i});
  parts.push(b);
  const a=b.art;a.fire=true;a.embers=new Map();
  for(let y=1;y<=23;y++)for(let x=1;x<=29;x++)a.embers.set(y*65536+x,(x*y)%19);
 }
 s.burning=3;
 s.add('iron',331,385,0,0);
 s.particles.push({type:'air',life:1,total:1,x:320,y:220,vx:22,vy:9});
 s.particles.push({type:'flame',life:1,total:1,x:319,y:122,r:15});
 for(const [simd,worker] of [[false,false],[true,false],[false,true],[true,true]]){
  const keep=d.thread;
  await d.set(simd,worker);assert.equal(d.vector,simd);assert.equal(d.threaded,worker);
  if(keep)assert.equal(keep,d.thread);
  let ref,f;
  for(let i=0;i<9;i++){
   s.t+=1/60;
   const b=parts[0],o=b.art;
   b.angle+=.01;b.velocity.x=i<5?2.75:0;b.angularVelocity=i<5?-.07:0;
   o.damp=i===1?new Set([65538,65539]):null;
   if(i===2){o.embers.delete(o.embers.keys().next().value);o.embers.set(65536+41+Number(worker)+2*Number(simd),5)}
   parts[1].art.fire=i!==3;
   const p=Art.firePlan148(s);p.reset=!ref;
   ref??=sourceField148(p);f??=sourceField148(p);
   for(const v of [ref,f]){Object.assign(v,p);v.next.fill(0)}
   const args=[s,s.particles,p.gx,p.gy,s.t];
   reference(ref,...args);
   d.sample={};
   if(worker){
    const packet=d.packet.pack(s,p),reply=d.send(packet,i);
    assert.equal(packet.input.byteLength,0);
    const data=await reply;assert.ok(data,d.status);d.result={data,plan:p}
   }
   if(!d.sources(f,...args,Art.fireSources))Art.fireSources(f,...args);
   d.result=null;
   for(const name of ['skin','mask','fed','fx','fy','weight','zones','next']){
    const a=ref[name],b=f[name];
    assert.ok(Buffer.from(a.buffer).equals(Buffer.from(b.buffer)),name+' '+d.label+' step '+i+' index '+a.findIndex((v,j)=>v!==b[j]))
   }
   assert.equal(f.groups,ref.groups);
   for(let j=1;j<=ref.groups;j++)for(const k of ['w','focus'])assert.equal(f.cores[j][k],ref.cores[j][k])
  }
 }
 assert.equal(d.stats.done,18);assert.equal(d.stats.applied,18);assert.ok(d.stats.calls>0);
 assert.equal(d.stats.fallback,0);
 d.invalidate();
 const pending=d.send(d.packet.pack(s,Art.firePlan148(s)),66);
 d.invalidate();assert.equal(await pending,null);assert.equal(d.stats.dropped,1);
 d.visibility(true);assert.equal(live,0);d.visibility(false);await d.ready;assert.equal(live,1);
 d.thread.onerror({preventDefault(){}});assert.equal(d.label,'SIMD');assert.equal(live,0);
 const no=new (tools(class{constructor(){throw Error()}},null).Compute148)();
 await no.set(true,true);assert.equal(no.label,'База');assert.ok(no.status.length);
 class Scalar extends Worker{constructor(src){super('globalThis.WebAssembly=undefined;'+src)}}
 const remote=new (tools(Scalar).Compute148)();
 try{await remote.set(true,true);assert.equal(remote.label,'Worker');assert.ok(remote.status)}
 finally{remote.stop()}
 class Trap extends Worker{
  constructor(src){super(src.replace('this.pixels.set(field)',"throw Error('test trap')"))}
 }
 const trapped=new (tools(Trap).Compute148)();
 try{
  await trapped.set(true,true);assert.equal(trapped.label,'SIMD + Worker');
  trapped.sample={};
  const data=await trapped.send(trapped.packet.pack(s,Art.firePlan148(s)),71);
  assert.ok(data);assert.equal(trapped.label,'Worker');assert.equal(trapped.stats.fallback,1)
 }finally{trapped.stop()}
 assert.equal(live,0);
 console.log('OK: 36 source maps matched v147.3, switching, transfers, discard, hide, failures',d.stats)
}
test().finally(()=>d.stop()).catch(e=>{console.error(e);process.exitCode=1});
