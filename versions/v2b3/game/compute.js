
'use strict';
// The same kernel runs on either side of the message boundary. Never
// transfer a view into wasm memory, an engine buffer or the visible field.
function makeSkin148(encoded){
 const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
 if(typeof WebAssembly==='undefined'||!WebAssembly.validate(bytes))throw Error('SIMD не поддерживается');
 const {memory,skin,project}=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
 // Exercise the vector body and the odd tail on the actual execution lane.
 const probe=new Float64Array(memory.buffer,16,8);
 probe.set([1,0,.25,1,0,2,0,0]);skin(16,1,3,0);
 const test=new Float32Array(memory.buffer,0,3);
 if(test[0]!==.5625||test[1]!==1||test[2]!==.5625)throw Error('Самопроверка SIMD');
 return {
  calls:0,cells:0,used:0,
  reserve(field,n){
   // Two independent destinations (world and one reusable tile scratch),
   // fixed transform scratch and a growable ordered stream of splats.
   const length=field.length,offset=Math.ceil(field.byteLength/16)*16,base=2*offset,records=base+128+15*2048;
   const need=records+n*64;
   if(need>memory.buffer.byteLength){
    memory.grow(Math.ceil((need*1.125-memory.buffer.byteLength)/65536))
   }
   if(this.buffer!==memory.buffer||this.pixels.length!==length){
    this.buffer=memory.buffer;
    this.pixels=new Float32Array(this.buffer,0,length);
    this.tile=new Float32Array(this.buffer,offset,length);
    this.params=new Float64Array(this.buffer,base,16);
    this.block=new Float64Array(this.buffer,base+128,15*256);
    this.data=new Float64Array(this.buffer,records)
   }
   this.used=0
  },
  transform(o,start,n){
   const a=this.block,x=o.localX,y=o.localY,age=o.ages;
   for(let j=0;j<n;j++){a[j]=x[start+j];a[256+j]=y[start+j];a[512+j]=age[start+j]}
   project(this.params.byteOffset,a.byteOffset,(n+1)>>1);
   this.calls++
  },
  flush(field,w){
   if(!this.used)return;
   const direct=field.buffer===this.buffer;
   if(!direct)this.pixels.set(field);
   skin(this.data.byteOffset,this.used/8,w,direct?field.byteOffset:0);
   if(!direct)field.set(this.pixels);
   this.calls++;this.cells+=this.used/8;this.used=0
  }
 }
}

// Only rigid poses, lighting parameters and sparse fuel samples cross the
// boundary. Geometry is keyed by identity AND the ordered cell sequence.
// An edit can replace one cell without changing the map's length.
class FirePacket148 {
 constructor(){this.keys=new WeakMap();this.next=0;this.serial=0;this.list=[]}
 reset(){
  // A new receiver needs the full cell order. Retain attached buffers.
  this.serial+=2;this.list.length=0;
  if(this.output&&!this.output.byteLength)this.output=null
 }
 pack(sim,plan,prepared=false){
  const list=this.list;
  if(!prepared){
   list.length=0;
   for(const body of sim.bodies){
    const o=body.art;
    if(!o.fire||body.pocket)continue;
    if(o.charring||!o.embers?.size){list.length=0;return null}
    list.push(body)
   }
  }
  let length=0;
  for(const b of list)length+=25+2*b.art.embers.size+(b.art.damp?.size||0);
  if(!list.length)return null;
  if(!this.input||this.input.byteLength<length*8)
   this.input=new ArrayBuffer(Math.ceil(length*1.12/4096)*32768);
  const a=new Float64Array(this.input);
  let i=0;
  for(const b of list){
   const o=b.art,map=o.embers,m=o.mesh,n=map.size,wet=o.damp?.size||0;
   let key=this.keys.get(b);
   if(!key){key={id:++this.next,count:0,version:0,capacity:0};this.keys.set(b,key)}
   const reset=key.last!==this.serial||key.mesh!==m||key.map!==map;
   const prev=reset?0:key.count;
   key.last=this.serial+1;key.map=map;key.mesh=m;
   if(key.capacity<n||key.capacity>Math.max(128,n*4)){
    const size=key.capacity=Math.ceil(n*1.25/8)*8;
    const ids=new Float64Array(size),ages=new Float64Array(size);
    for(let j=0;j<Math.min(n,prev);j++){ids[j]=key.ids[j];ages[j]=key.ages[j]}
    key.ids=ids;key.ages=ages
   }
   const ids=key.ids,ages=key.ages;
   let prefix=Math.min(n,prev),j=0,lo=n,hi=0,delta=0;
   // Compare the actual ordered values. A revision or size alone misses
   // edits and wet/reignite cycles. Encode uniform ageing only if adding
   // the delta reconstructs exactly the same double at every kept index.
   map.forEach((age,id)=>{
    if(!j&&prev)delta=age-ages[0];
    if(j<prefix&&ids[j]!==id)prefix=j;
    if(j>=prev||ages[j]+delta!==age){if(j<lo)lo=j;hi=j+1}
    ids[j]=id;ages[j]=age;j++
   });
   if(!hi)lo=0;
   if(reset||prefix<n||prev!==n)key.version++;
   key.count=n;
   a[i++]=key.id;a[i++]=key.version;
   a[i++]=b.position.x;a[i++]=b.position.y;a[i++]=b.angle;
   a[i++]=b.velocity.x;a[i++]=b.velocity.y;a[i++]=b.angularVelocity;
   a[i++]=b.timeScale??1;a[i++]=o.s;
   a[i++]=m?.cx??Math.round(o.width*Shapes.N)/2;
   a[i++]=m?.cy??Math.round(o.height*Shapes.N)/2;
   a[i++]=Shapes.Ash.lifetime(o);a[i++]=Shapes.Ash.fuelStep(sim,b);
   a[i++]=o.kind==='coal'?1:0;a[i++]=+!!o.charPiece;
   a[i++]=o.charred?.size||0;a[i++]=o.burnRevision??0;a[i++]=o.wetFrame??0;
   a[i++]=n;a[i++]=wet;a[i++]=prefix;a[i++]=delta;a[i++]=lo;a[i++]=hi;
   for(j=prefix;j<n;j++)a[i++]=ids[j];
   for(j=lo;j<hi;j++)a[i++]=ages[j];
   if(wet)for(const id of o.damp.keys())a[i++]=id
  }
  this.serial++;
  const count=list.length;list.length=0;
  return {input:this.input,output:this.output,bytes:i*8,count,size:sim.size,burning:sim.burning,
   scale:sim.engine.timing.timeScale??1,time:sim.t,plan}
 }
}

// Exchange layout: source intensity, coverage, mask, tile flags, wind,
// weights, zones and just the two core values consumed during transport.
function fields148(plan,buffer,groups){
 const {W,H,nx,ny,tw,th}=plan,n=W*H,m=nx*ny;
 const start=8*Math.ceil((9*n+tw*th)/8);
 const size=start+16*m+16*(groups+1);
 if(!buffer||buffer.byteLength<size)buffer=new ArrayBuffer(Math.ceil(size/65536)*65536);
 return {buffer,size,next:new Float32Array(buffer,0,n),skin:new Float32Array(buffer,4*n,n),
  mask:new Uint8Array(buffer,8*n,n),fed:new Uint8Array(buffer,9*n,tw*th),
  fx:new Float32Array(buffer,start,m),fy:new Float32Array(buffer,start+4*m,m),
  weight:new Float32Array(buffer,start+8*m,m),zones:new Int32Array(buffer,start+12*m,m),
  cores:new Float64Array(buffer,start+16*m,2*(groups+1))}
}

function sourceWorker148(){
 let kernel,binary,reason='',field,epoch=-1;
 const cache=new Map(),sim={bodies:[],engine:{timing:{}}};
 const Shapes={N:18,Ash:{config:{},lifetime:o=>o.life,fuelStep:(s,b)=>b.advance}};
 const tune={},lowCost=true;
 function unpack(job){
  // Exactly one in-flight job. Even a discarded presentation consumed
  // its deltas. Only an explicit clear or a new worker loses geometry.
  if(epoch!==job.epoch){
   if(field)field.until=0;
   epoch=job.epoch
  }
  const a=new Float64Array(job.input);
  sim.t=job.time;sim.size=job.size;sim.burning=job.burning;sim.engine.timing.timeScale=job.scale;
  sim.bodies.length=0;
  let i=0;
  for(let n=0;n<job.count;n++){
   const id=a[i++],rev=a[i++];
   let b=cache.get(id);
   if(!b){
    b={position:{},velocity:{},art:{fire:true,mesh:{},charred:{},embers:new Set(),cap:0}};
    cache.set(id,b)
   }
   const o=b.art,old=o.embers.size,oldX=o.mesh.cx,oldY=o.mesh.cy;
   b.last=job.id;b.position.x=a[i++];b.position.y=a[i++];b.angle=a[i++];
   b.velocity.x=a[i++];b.velocity.y=a[i++];b.angularVelocity=a[i++];
   b.timeScale=a[i++];o.s=a[i++];o.mesh.cx=a[i++];o.mesh.cy=a[i++];
   o.life=a[i++];b.advance=a[i++];o.kind=a[i++]?'coal':'wood';o.charPiece=a[i++];
   o.charred.size=a[i++];o.burnRevision=a[i++];o.wetFrame=a[i++];
   const count=a[i++],wet=a[i++],prefix=a[i++],delta=a[i++],lo=a[i++],hi=a[i++];
   if(prefix>old||prefix>count||lo>hi||hi>count||count>old&&hi<count)throw Error('Порядок ячеек');
   let ids=o.order148;
   if(b.rev!==rev){
    if(!prefix)o.embers.clear();
    else for(let j=prefix;j<old;j++)o.embers.delete(ids[j])
   }
   if(count>o.cap||o.cap>Math.max(count*4,128)){
    const cap=o.cap=Math.ceil(count*1.25/8)*8;
    const buf=new Float64Array(4*cap);
    const order=new Float64Array(buf.buffer,0,cap),ages=new Float64Array(buf.buffer,8*cap,cap);
    for(let j=0;j<prefix;j++)order[j]=ids[j];
    for(let j=0;j<Math.min(old,count);j++)ages[j]=o.ages[j];
    ids=o.order148=order;o.ages=ages;
    o.localX=new Float64Array(buf.buffer,16*cap,cap);o.localY=new Float64Array(buf.buffer,24*cap,cap);
    o.rim=new Uint8Array(cap);o.direction=null;o.recenter=true;o.memo=null
   }
   if(b.rev!==rev){
    for(let j=prefix;j<count;j++){ids[j]=a[i++];o.embers.add(ids[j])}
    b.rev=rev;o.direction=null;
    if(o.embers.size!==count)throw Error('Повтор ячейки')
   }
   const shifted=o.recenter||oldX!==o.mesh.cx||oldY!==o.mesh.cy;
   if(shifted||prefix<count){
    for(let j=shifted?0:prefix;j<count;j++){
     const y=Math.round(ids[j]/65536);
     o.localX[j]=ids[j]-65536*y+.5-o.mesh.cx;o.localY[j]=y+.5-o.mesh.cy
    }
    o.recenter=false
   }
   const ages=o.ages;
   if(delta){
    for(let j=0;j<lo;j++)ages[j]+=delta;
    for(let j=hi;j<count;j++)ages[j]+=delta
   }
   for(let j=lo;j<hi;j++)ages[j]=a[i++];
   if(hi||delta||shifted||o.geometry!==rev){o.changed=(o.changed||0)+1;o.geometry=rev}
   if(o.damp?.size)o.damp.clear();
   if(wet){
    const damp=o.damp??=new Set();
    for(let j=0;j<wet;j++)damp.add(a[i++])
   }
   sim.bodies.push(b)
  }
  if(i*8!==job.bytes)throw Error('Версия геометрии');
  if(cache.size!==job.count)cache.forEach((b,id)=>{if(b.last!==job.id)cache.delete(id)});
  const p=job.plan;
  if(!field||field.W!==p.W||field.H!==p.H||field.step!==p.step||field.unit!==p.unit||p.reset){
   field=sourceField148(p,true)
  }
  if(field.gx!==p.gx||field.gy!==p.gy)field.until=0;
  Object.assign(field,p);Shapes.Ash.config=p.config;
  return field
 }
 // Compile the actual projection and skin loops on a tiny private field.
 // No real scene, RNG, transferable storage or timer is touched here.
 function warm(){
  const p={W:56,H:48,tw:14,th:12,nx:17,ny:15,grid:4,unit:10,step:4,bx:0,by:-1};
  const f=sourceField148(p),n=256,ids=new Float64Array(n),o={
   embers:new Set(),order148:ids,ages:new Float64Array(n),localX:new Float64Array(n),
   localY:new Float64Array(n),rim:new Uint8Array(n),charred:{size:0},
   life:100,s:40,kind:'wood',fire:true,mesh:{cx:8,cy:8}
  };
  for(let j=0;j<n;j++){
   ids[j]=(j>>4)*65536+(j&15);o.embers.add(ids[j]);
   o.localX[j]=(j&15)-7.5;o.localY[j]=(j>>4)-7.5;o.ages[j]=5
  }
  const b={art:o,velocity:{x:1,y:0},advance:1,angle:.1,position:{x:80,y:96},angularVelocity:.1};
  const scene={bodies:[b],engine:{timing:{}},t:0,size:40,burning:1};
  Shapes.Ash.config={brittleAt:1,woodInterval:.1};
  for(let j=0;j<3;j++){
   if(kernel){kernel.reserve(f.skin,n);f.skin=kernel.pixels}
   f.next.fill(0);scene.t=j/60;b.position.x++;
   fireSources(f,scene,null,0,-1,scene.t,kernel,1)
  }
 }
 self.onmessage=({data:j})=>{
  if(j.clear){
   cache.clear();sim.bodies.length=0;field=null;
   // A large WebAssembly.Memory cannot shrink in place. Drop the
   // instance on scene clear, not on normal edits or pointer motion.
   if(kernel?.buffer?.byteLength>4194304){
    try{kernel=makeSkin148(binary)}catch{kernel=null}
   }
   return
  }
  if(j.init){
   binary=j.binary;try{kernel=makeSkin148(binary)}catch(e){reason=e.message}
   try{if(j.warm&&kernel)warm()}catch(e){kernel=null;reason=e.message}
   self.postMessage({ready:true,simd:!!kernel,reason});return
  }
  const start=performance.timeOrigin+performance.now();
  try{
   let f=unpack(j),k=j.simd?kernel:null;
   // next, fed and velocity fields are completely overwritten each pass.
   // Write them straight into the transferable block. Keep coverage and
   // zones separate: steady() must still own them after transfer.
   const out=fields148(f,j.output,f.nx*f.ny);
   try{
    f.next=out.next;f.fed=out.fed;f.fx=out.fx;f.fy=out.fy;f.weight=out.weight;
    if(k){
     k.reserve(f.skin,j.cells);k.calls=k.cells=0;
     if(f.skin!==k.pixels){f.skin=k.pixels;f.until=0}
    }
    f.next.fill(0);
    fireSources(f,sim,null,f.gx,f.gy,j.time,k,1)
   }catch(e){
    if(!k)throw e;
    // A SIMD trap (e.g. failure to grow memory) must not disable the
    // worker. A partial projection and all its stamps are invalid.
    k=kernel=null;
    f=field=sourceField148(j.plan);
    fireSources(f,sim,null,f.gx,f.gy,j.time,null,1)
   }
   if(f.next!==out.next){
    out.next.set(f.next);out.fed.set(f.fed);out.fx.set(f.fx);out.fy.set(f.fy);out.weight.set(f.weight)
   }
   out.skin.set(f.skin);out.mask.set(f.mask);out.zones.set(f.zones);
   out.size=out.cores.byteOffset+16*(f.groups+1);
   for(let i=1;i<=f.groups;i++){
    out.cores[2*i]=f.cores[i].focus;out.cores[2*i+1]=f.cores[i].w
   }
   const end=performance.timeOrigin+performance.now();
   self.postMessage({id:j.id,epoch,step:j.step,input:j.input,output:out.buffer,groups:f.groups,
    bytes:j.bytes+out.size,start,end,lostSIMD:j.simd&&!k,calls:k?.calls||0,cells:k?.cells||0},[j.input,out.buffer])
  }catch(e){self.postMessage({error:String(e),simd:!!j.simd})}
 }
}

function sourceField148(p,direct=false){
 const n=p.W*p.H,m=p.nx*p.ny;
 return {...p,next:direct?null:new Float32Array(n),skin:new Float32Array(n),mask:new Uint8Array(n),
  fed:direct?null:new Uint8Array(p.tw*p.th),fx:direct?null:new Float32Array(m),fy:direct?null:new Float32Array(m),
  weight:direct?null:new Float32Array(m),area:new Float32Array(m),zones:new Int32Array(m),
  queue:new Int32Array(m),cores:[],stamps:new WeakMap(),epoch:0,roots:new Float32Array(512)}
}

class Compute148 {
 constructor(update=()=>{}){
  this.update=update;
  this.epoch=0;this.sequence=0;this.simd=this.worker=false;
  this.stats={calls:0,cells:0,sent:0,done:0,applied:0,dropped:0,fallback:0};
  this.packet=new FirePacket148();this.sample={};this.stage=null;
  this.saved={};this.fieldKeys=['next','skin','mask','fed','fx','fy','weight','zones'];
  this.hidden=!!document.hidden;
  this.reason='';this.ready=Promise.resolve()
 }
 get threaded(){return !!(this.worker&&this.running&&!this.hidden)}
 get vector(){return !!(this.simd&&(this.threaded?this.remoteSIMD:this.kernel))}
 get label(){return this.threaded?(this.vector?'SIMD + Worker':'Worker'):(this.vector?'SIMD':'База')}
 get status(){
  if(this.hidden)return 'Фон';
  if(this.worker&&this.thread&&!this.running)return 'Запуск Worker…';
  return [this.reason,this.simd&&!this.vector?(this.threaded?this.remoteReason:this.localReason):''].filter(Boolean).join(' · ')
 }
 invalidate(release=false){
  this.epoch++;
  if(release||!this.thread)this.packet.reset();
  if(this.pending){
   this.pending.invalid=true;
   // An edit may cancel the presentation immediately. Keep ownership of
   // the transfer until the late reply returns or the worker is stopped.
   if(this.pending.drawing)this.pending.resolve(null)
  }
  if(release&&this.thread){
   try{this.thread.postMessage({clear:true})}catch{this.fail('Ошибка обмена')}
  }
 }
 clearScene(sim,device){
  this.invalidate(true);
  this.packet=new FirePacket148();
  if(this.stage){this.stage.canvas.width=this.stage.canvas.height=1;this.stage=null}
  this.hosts?.clear();if(this.layerOrder)this.layerOrder.length=0;
  Art.releaseScene(sim,device)
 }
 set(simd,worker){
  this.invalidate();this.reason='';
  this.simd=!!simd;this.worker=!!worker;
  if(this.simd&&!this.kernel&&!this.localReason){
   try{this.kernel=makeSkin148(skin148Binary)}
   catch(e){this.localReason='SIMD недоступен';this.stats.fallback++}
  }
  if(!this.worker||this.hidden)this.stop();
  else if(!this.thread)this.start();
  this.update(this);
  return this.ready
 }
 visibility(hidden){
  if(this.hidden===hidden)return;
  this.hidden=hidden;this.invalidate();
  if(hidden)this.stop();
  else if(this.worker)this.start();
  this.update(this)
 }
 stop(){
  this.packet.reset();clearTimeout(this.timer);
  this.stage=null;this.running=false;
  if(this.thread){this.thread.terminate();this.thread=null}
  if(this.pending){this.stats.dropped++;this.pending.resolve(null);this.pending=null}
  this.started?.();this.started=null;
  this.ready=Promise.resolve()
 }
 fail(why){
  this.worker=false;this.reason=why;this.stats.fallback++;
  this.invalidate();this.stop();this.update(this)
 }
 start(){
  if(this.thread||this.hidden)return;
  let url;
  try{
   // A local Blob keeps both archived pages usable offline and on Pages.
   // Shared routines are copied from their declarations, never via eval.
   const script=this.workerScript??="'use strict';\n"+[makeSkin148,sourceField148,fields148].map(f=>f.toString()).join('\n')+
    '\n('+sourceWorker148.toString().replace('function sourceWorker148(){',
      'function sourceWorker148(){\n'+Art.workerSource148()+'\n')+')();';
   url=URL.createObjectURL(new Blob([script],{type:'text/javascript'}));
   const w=this.thread=new Worker(url,{name:'kubiki-fire'});
   this.ready=new Promise(r=>this.started=r);
   w.onerror=e=>{if(this.thread===w){e.preventDefault();this.fail('Ошибка Worker')}};
   w.onmessageerror=()=>{if(this.thread===w)this.fail('Ошибка обмена')};
   w.onmessage=({data})=>{
    if(this.thread!==w)return;
    clearTimeout(this.timer);
    if(data.ready){
     this.running=true;this.remoteSIMD=data.simd;this.remoteReason=data.reason?'SIMD в Worker недоступен':'';
     if(this.simd&&!data.simd)this.stats.fallback++;
     this.started?.();this.started=null;this.update(this);return
    }
    const job=this.pending;
    if(data.error||!job||data.id!==job.id){this.fail('Сбой расчёта Worker');return}
    this.pending=null;
    if(data.lostSIMD){
     this.remoteSIMD=false;this.remoteReason='Ошибка SIMD в Worker';this.stats.fallback++;this.update(this)
    }
    this.stats.done++;this.stats.calls+=data.calls;this.stats.cells+=data.cells;
    // A cancelled job may return storage, never the stale projection.
    if(job.packet===this.packet){this.packet.input=data.input;this.packet.output=data.output}
    if(job.invalid||data.epoch!==this.epoch||data.step!==job.step){
     this.stats.dropped++;job.resolve(null);return
    }
    job.resolve(data)
   };
   w.postMessage({init:true,binary:skin148Binary,warm:this.simd});
   this.timer=setTimeout(()=>this.fail('Worker не запустился'),5000)
  }catch{this.fail('Worker недоступен')}
  finally{if(url)URL.revokeObjectURL(url)}
 }
 // No queue. A frame owns its plan until completion. All simulation
 // mutation remains on the main thread, before drawing starts.
 send(job,step){
  job.step=step;job.epoch=this.epoch;job.id=++this.sequence;job.cells=job.plan.cells;
  job.simd=this.vector;
  const transfers=this.transfers??=[];
  transfers[0]=job.input;
  if(job.output)transfers[1]=job.output;else transfers.length=1;
  this.sample.transfer=job.input.byteLength+(job.output?.byteLength||0);
  return new Promise(resolve=>{
   this.pending={id:job.id,step,resolve,packet:this.packet};
   try{
    this.thread.postMessage(job,transfers);transfers.length=0;
    this.stats.sent++;
    this.timer=setTimeout(()=>this.fail('Worker не ответил'),4000)
   }catch{this.fail('Ошибка передачи в Worker')}
  })
 }
 // One reusable bitmap at the actual backing size. The visible canvas
 // keeps the previous complete frame while the task crosses a turn.
 surface(w,h){
  if(!w||!h||typeof document==='undefined')return null;
  let c=this.stage;
  if(!c){
   const canvas=document.createElement('canvas');
   canvas.width=w;canvas.height=h;
   this.stage=c=canvas.getContext('2d')
  }else if(c.canvas.width!==w||c.canvas.height!==h){
   c.canvas.width=w;c.canvas.height=h
  }
  return c
 }
 immediate(c,sim,preview,metal,renderer){
  if(!renderer?.direct)return Art.draw(c,sim,preview,metal,renderer,this);
  Art.collectWorld(c,sim,renderer,this);
  Art.commitWorld(c,sim,renderer,this)
 }
 draw(c,sim,preview,metal,renderer,current){
  const sample=this.sample;
  sample.workerMs=sample.wait=sample.overlap=sample.pack=sample.transfer=sample.used=sample.bytes=0;
  sample.cancelled=false;
  if(this.hidden)return;
  if(this.owner!==sim){this.invalidate();this.owner=sim}
  if(!this.threaded||sim.paused||this.pending)
   return this.immediate(c,sim,preview,metal,renderer);
  const ts=performance.now();
  const plan=Art.firePlan148(sim,this.packet.list);
  if(!plan){this.packet.list.length=0;return this.immediate(c,sim,preview,metal,renderer)}
  const w=c.canvas.width,h=c.canvas.height;
  const direct=renderer?.direct;
  let job,stage;
  try{
   if(!direct)stage=this.surface(w,h);
   if(direct||stage)job=this.packet.pack(sim,plan,true)
  }catch{this.fail('Не удалось подготовить данные')}
  if(!job)return this.immediate(c,sim,preview,metal,renderer);
  const time=sim.t,epoch=this.epoch,bodies=sim.bodies,count=bodies.length,m=c.getTransform();
  const reply=this.send(job,Math.round(time*60));
  if(this.pending)this.pending.drawing=true;
  const start=performance.now();sample.pack=start-ts;
  if(direct)Art.collectWorld(c,sim,renderer,this);
  else{
   stage.setTransform(1,0,0,1,0,0);
   stage.clearRect(0,0,w,h);
   stage.setTransform(m.a,m.b,m.c,m.d,m.e,m.f);
   Art.drawBase(stage,sim,metal,renderer,this);
  }
  const end=performance.now();
  const cpu=globalThis.paint157;
  cpu?.pause();
  return reply.then(data=>{
   const done=performance.now(),origin=performance.timeOrigin;
   sample.wait=done-end;cpu?.resume();
   const view=c.getTransform();
   if(!data||this.hidden||epoch!==this.epoch||sim!==this.owner||sim.t!==time||
      sim.bodies!==bodies||bodies.length!==count||sim.paused||(current&&renderer!==current())||
      w!==c.canvas.width||h!==c.canvas.height||view.a!==m.a||view.b!==m.b||
      view.c!==m.c||view.d!==m.d||view.e!==m.e||view.f!==m.f){
    if(data){this.stats.dropped++;this.invalidate()}
    sample.cancelled=true;
    return
   }
   sample.workerMs=data.end-data.start;sample.bytes=data.bytes;
   sample.overlap=Math.max(0,Math.min(end,data.end-origin)-Math.max(start,data.start-origin));
   sample.transfer+=data.input.byteLength+data.output.byteLength;
   this.result={data,plan};
   try{
    if(direct){
     Art.commitWorld(c,sim,renderer,this);
     return
    }
    // Publish atomically after validation. The old complete frame stays
    // on screen during the wait. Keep exact integer premultiplied pixels.
    c.save();cpu?.push('copy');
    try{
     c.setTransform(1,0,0,1,0,0);
     c.globalCompositeOperation='copy';c.drawImage(stage.canvas,0,0)
    }finally{cpu?.pop();c.restore()}
    Art.drawFire(c,sim,preview,renderer,this)
   }finally{this.releaseFields157();this.result=null}
  })
 }
 // Only the synchronous fire pass borrows these views. The Worker cannot
 // own the block again until all field references have been restored.
 releaseFields157(){
  const f=this.borrowed;
  if(!f)return;
  const s=this.saved;
  if(f.prev===this.borrowNext){
   // CPU transport swapped next and prev. Its history has to survive
   // even when a WebGL context is lost in the middle of this draw.
   s.next.set(f.prev);f.prev=s.next
  }else f.next=s.next;
  f.skin=s.skin;f.mask=s.mask;f.fed=s.fed;f.fx=s.fx;f.fy=s.fy;
  f.weight=s.weight;f.zones=s.zones;
  this.borrowed=this.borrowNext=null;
  for(const key of this.fieldKeys)s[key]=null
 }
 sources(f,sim,particles,gx,gy,time,run){
  const r=this.result,p=r?.plan;
  if(p&&f.W===p.W&&f.H===p.H&&f.step===p.step&&f.bx===p.bx&&f.by===p.by&&gx===p.gx&&gy===p.gy){
   const cpu=globalThis.paint157;cpu?.push('reply');
   const {data}=r,v=fields148(p,data.output,data.groups);
   this.borrowed=f;this.borrowNext=v.next;
   for(const key of this.fieldKeys){this.saved[key]=f[key];f[key]=v[key]}
   f.gx=gx;f.gy=gy;f.groups=data.groups;
   // A local steady cache predating this job no longer owns these arrays.
   f.until=0;
   for(let i=1;i<=data.groups;i++){
    const a=f.cores[i]??={};a.focus=v.cores[2*i];a.w=v.cores[2*i+1]
   }
   cpu?.pop();run(f,sim,particles,gx,gy,time,null,2);this.stats.applied++;this.sample.used=1;
   return true
  }
  if(r){this.stats.dropped++;this.stats.fallback++}
  if(!this.vector||!this.kernel||sim.paused||this.hidden)return false;
  let count=0;
  for(const b of sim.bodies)if(b.art.fire&&!b.pocket)count+=b.art.embers?.size||0;
  if(!count)return false;
  const k=this.kernel;
  try{
   k.reserve(f.skin,count);k.calls=k.cells=0;
   f.next.fill(0);run(f,sim,particles,gx,gy,time,k);
   this.stats.calls+=k.calls;this.stats.cells+=k.cells;return true
  }catch{
   this.kernel=null;this.localReason='Ошибка SIMD';this.stats.fallback++;
   f.until=0;f.staticSources=null;this.update(this);return false
  }
 }
}

