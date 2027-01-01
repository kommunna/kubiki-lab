'use strict';
// Renderer 2.0.1. The drawing buffer is the visible surface. Only atlas
// pages and the sand field cross the CPU/GPU boundary. No frame texture.
class InstanceStream {
 constructor(gl,width){
  this.buffer=gl.createBuffer();this.width=width;
  this.data=new Float32Array(0)
 }
 begin(gl,count){
  const n=this.width*count;
  this.first=Infinity;this.end=0;
  if(this.data.length>=n)return;
  this.data=new Float32Array(this.width*2**Math.ceil(Math.log2(Math.max(count,64))));
  gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
  gl.bufferData(gl.ARRAY_BUFFER,this.data.byteLength,gl.DYNAMIC_DRAW);
  this.first=0;this.end=n
 }
 four(i,a,b,c,d){
  const v=this.data;
  if(v[i]===Math.fround(a)&&v[i+1]===Math.fround(b)&&v[i+2]===Math.fround(c)&&v[i+3]===Math.fround(d))return;
  v[i]=a;v[i+1]=b;v[i+2]=c;v[i+3]=d;
  this.first=Math.min(this.first,i);this.end=Math.max(this.end,i+4)
 }
 upload(gl){
  if(!this.end)return 0;
  gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
  gl.bufferSubData(gl.ARRAY_BUFFER,this.first*4,this.data,this.first,this.end-this.first);
  return (this.end-this.first)*4
 }
 point(gl,attr,index){
  gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
  for(let i=0;i<this.width/4;i++)
   gl.vertexAttribPointer(attr+i,4,gl.FLOAT,false,this.width*4,index*this.width*4+i*16)
 }
}
// Device-pixel tiles for faces whose final appearance is a Canvas operation.
// A sheet lives across frames. Pack in painter order and never recycle
// anything already queued in the current submission.
class LocalSheets {
 constructor(device){this.device=device;this.pages=[];this.index=0}
 begin(){this.index=0;this.bytes=0}
 allocate(w,h){
  const d=this.device,a=this.pages;
  for(;;){
   let p=a[this.index];
   if(!p||w>p.side||h>p.side){
    if(p&&p.frame===d.serial){this.index++;continue}
    const side=Math.min(d.max,2**Math.ceil(Math.log2(Math.max(w,h,256))));
    if(w>side||h>side)throw Error('Размер локальной поверхности');
    if(p)this.dispose(p);
    const canvas=new OffscreenCanvas(side,side),ctx=canvas.getContext('2d');
    if(!ctx)throw Error('Нет холста для материала');
    p=a[this.index]={side,canvas,ctx,version:0,regions:[{}]}
   }
   if(p.frame!==d.serial){
    p.frame=p.used=d.serial;
    p.x=p.y=p.row=0;
    const rect=p.regions[0];
    rect.x=rect.y=rect.w=rect.h=0;
    rect.version=++p.version;
    this.bytes+=8*p.side*p.side
   }
   if(p.x+w>p.side){p.y+=p.row;p.x=p.row=0}
   if(p.y+h>p.side){this.index++;continue}
   p.u=p.x;p.v=p.y;p.x+=w;p.row=Math.max(p.row,h);
   const rect=p.regions[0];
   rect.w=Math.max(rect.w,p.x);rect.h=Math.max(rect.h,p.y+h);
   return p
  }
 }
 dispose(p){
  p.device?.releasePage(p);p.canvas.width=p.canvas.height=1
 }
 trim(all=false){
  const a=this.pages;
  while(a.length&&(all||this.device.serial-a[a.length-1].frame>45))this.dispose(a.pop())
 }
}

class Renderer2 {
 constructor(host,notify){
  this.direct=true;this.host=host;this.consecutive=0;
  this.localSheets=new LocalSheets(this);
  this.reasons=new Map();this.hosts=new Set();this.order=[];
  const canvas=this.canvas=document.createElement('canvas');
  canvas.id='worldGL';canvas.hidden=true;canvas.setAttribute('aria-hidden','true');
  const g=this.gl=canvas.getContext('webgl2',{alpha:true,antialias:false,depth:false,
   stencil:false,premultipliedAlpha:true,preserveDrawingBuffer:false});
  if(!g)throw Error('WebGL 2 недоступен');
  this.pages=new WeakMap();this.runs=[];this.textures=[];this.stats={};
  this.poses=new WeakMap();this.serial=0;
  this.init();
  canvas.addEventListener('webglcontextlost',event=>{
   event.preventDefault();this.failed=true;this.resetPages();notify('Потерян контекст')
  });
  canvas.addEventListener('webglcontextrestored',()=>{
   try{this.init();notify('')}catch(e){this.failed=true;notify(e.message)}
  });
  host.before(canvas)
 }
 program(v,f){return WoodGL.prototype.program.call(this,v,f)}
 check(){WoodGL.prototype.check.call(this)}
 releasePage(p){WoodGL.prototype.releasePage.call(this,p)}
 init(){
  const g=this.gl;
  this.failed=false;this.force=true;this.retry=0;this.checked=false;this.partialVerified=false;
  this.max=Math.min(g.getParameter(g.MAX_TEXTURE_SIZE),g.getParameter(g.MAX_RENDERBUFFER_SIZE),...g.getParameter(g.MAX_VIEWPORT_DIMS));
  this.shader=this.program(Renderer2.vertex,Renderer2.fragment);
  g.useProgram(this.shader.p);
  for(let i=0;i<8;i++)g.uniform1i(g.getUniformLocation(this.shader.p,'page'+i),i);
  this.pose=new InstanceStream(g,8);this.uv=new InstanceStream(g,4);
  this.quad=g.createBuffer();
  g.bindBuffer(g.ARRAY_BUFFER,this.quad);
  g.bufferData(g.ARRAY_BUFFER,new Float32Array([0,0,1,0,0,1,1,1]),g.STATIC_DRAW);
  g.enableVertexAttribArray(3);g.vertexAttribPointer(3,2,g.FLOAT,false,0,0);
  for(let i=0;i<3;i++){g.enableVertexAttribArray(i);g.vertexAttribDivisor(i,1)}
  g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  g.enable(g.BLEND);g.blendFunc(g.ONE,g.ONE_MINUS_SRC_ALPHA);
  this.check()
 }
 resetPages(){
  this.localSheets.trim(true);this.dropBack();
  for(const p of this.textures)if(p.device===this)this.releasePage(p);
  this.textures.length=0;this.pages=new WeakMap();
  this.dropSand();this.force=true;this.lastPage=null
 }
 dropSand(){
  if(this.bed){this.gl.deleteTexture(this.bed.texture);this.bed=null}
 }
 releaseScene(){
  this.resetPages();this.poses=new WeakMap();this.runs.length=0;this.retry=0;
  this.W=this.H=0;this.canvas.width=this.canvas.height=1;
  for(const s of [this.pose,this.uv]){
   s.data=new Float32Array(0);
   this.gl.bindBuffer(this.gl.ARRAY_BUFFER,s.buffer);
   this.gl.bufferData(this.gl.ARRAY_BUFFER,0,this.gl.DYNAMIC_DRAW)
  }
 }
 start(width,height,z,count){
  const c=this.canvas;
  if(width>this.max||height>this.max)throw Error('Размер поля превышает возможности WebGL');
  this.resize=this.W!==width||this.H!==height||this.dpr!==devicePixelRatio;
  if(this.resize){
   this.dpr=devicePixelRatio;this.W=width;this.H=height;this.force=true;
   this.sx=this.host.clientWidth/width;this.sy=this.host.clientHeight/height;
   this.integral=Number.isInteger(1/this.sx)&&Number.isInteger(1/this.sy)
  }
  this.l=width;this.t=height;this.r=this.b=0;
  this.localSheets.begin();this.reasons.clear();this.localCount=0;this.passes='';
  this.uploads=this.uploadBytes=0;
  this.serial++;this.z=z;this.i=0;this.pageCount=0;this.run=0;this.calls=0;
  this.surfaceCount=0;this.hits=0;this.skipped=0;this.lastPage=null;
  this.pose.begin(this.gl,count);this.uv.begin(this.gl,count);
  this.rebuild=this.force;this.dirty=this.force;this.force=true;this.hasSand=false
 }
 // No sorting by material. Start another draw only when all eight
 // samplers are occupied. An atlas slot never identifies a body.
 slot(page){
  const a=this.textures;
  let base=this.run*8;
  for(let i=base;i<this.pageCount;i++)if(a[i]===page)return i-base;
  if(this.pageCount===base+8){this.runs[this.run++]=this.i;base+=8}
  if(a[this.pageCount]!==page)this.dirty=true;
  const index=this.pageCount++;
  a[index]=page;
  if(page!==this.bed&&this.pages.get(page)?.version!==page.version)this.dirty=true;
  return index-base
 }
 // Atlas builder callback. The template is shared, the transform belongs
 // to the body. Spring deformation uses the same local axis as Canvas.
 enqueue(c,p,page,b){
  const o=b.art,z=this.z,k=o.s*z/18;
  let x=b.position.x*z,y=b.position.y*z,a=b.angle;
  let m=this.poses.get(b);
  if(!m){m={};this.poses.set(b,m)}
  // Measure from the last submitted pose, not the preceding tick.
  // Never suppress a grabbed, newly cut or finally sleeping pose.
  if(m.p===p&&m.serial===this.serial-1&&m.scale===k&&o.torn&&!o.spring2&&!m.spring&&
     !o.wobble&&!b.isSleeping&&!this.selected?.has(b)&&b.speed*z<.45){
   const radius=m.radius,drift=Math.hypot(x-m.x,y-m.y)+Math.abs(a-m.angle)*radius;
   if(drift>0&&drift<=.4&&Math.abs(b.angularVelocity)*radius<.45){
    const i=this.sim.p2.row(b),mover=this.sim.p2.world.matter;
    if(i>=0&&mover.settled[i]>=6&&mover.support[i]&&!mover.control[i]){
     x=m.x;y=m.y;a=m.angle;this.skipped++
    }
   }
  }
  m.serial=this.serial;m.x=x;m.y=y;
  if(m.p!==p||m.scale!==k)m.radius=k*Math.hypot(Math.max(-p.u,p.u+p.dw),Math.max(-p.v,p.v+p.dh));
  if(m.p!==p||m.angle!==a||m.scale!==k||m.spring!==o.spring2||m.dir!==o.springAngle||m.wobble!==o.wobble||o.wobble){
   m.p=p;m.angle=a;m.scale=k;m.spring=o.spring2;m.dir=o.springAngle;m.wobble=o.wobble;
   let A=k*Math.cos(a),B=k*Math.sin(a),C=-B,D=A;
   if(o.spring2){
    const u=o.springAngle-a,s=1-Math.min(.08,Math.abs(o.spring2)*.02);
    const co=Math.cos(u),si=Math.sin(u),v=co*si*(s-1/s);
    const l=co*co*s+si*si/s,h=si*si*s+co*co/s;
    C=A*v-B*h;D=B*v+A*h;const t=A*l-B*v;B=B*l+A*v;A=t
   }
   if(!o.mesh&&o.wobble){
    const f=o.wobble*Math.cos(this.time*25);A*=1+f;B*=1+f;C*=1-f;D*=1-f
   }
   m.dx=A*p.u+C*p.v;m.dy=B*p.u+D*p.v;
   m.ax=A*p.dw;m.ay=B*p.dw;m.bx=C*p.dh;m.by=D*p.dh
  }else this.hits++;
  const l=x+m.dx,t=y+m.dy;
  if(l+Math.max(0,m.ax)+Math.max(0,m.bx)<0||t+Math.max(0,m.ay)+Math.max(0,m.by)<0||
   l+Math.min(0,m.ax)+Math.min(0,m.bx)>this.W||
   t+Math.min(0,m.ay)+Math.min(0,m.by)>this.H)return;
  this.include(l,t,m.ax,m.ay,m.bx,m.by);
  const id=this.slot(page),i=this.i++;
  this.pose.four(i*8,l,t,m.ax,m.ay);
  this.pose.four(i*8+4,m.bx,m.by,id,b.label==='ice'?1-o.heat*.14:1);
  this.uv.four(i*4,p.tx,p.ty,p.tw,p.th);
  this.probe155?.piece(b);this.surfaceCount++
 }
 // The sand texture has its own generation. On a renderer/LOD change
 // upload the occupied crop. Otherwise send only modified density tiles.
 sand(layer,region){
  const g=this.gl,[x,y,w,h,l,t,width,height]=region;
  if(!(w>0&&h>0))return;
  if(!this.bed||this.bed.layer!==layer){
   this.dropSand();
   const texture=g.createTexture();
   g.bindTexture(g.TEXTURE_2D,texture);
   g.texStorage2D(g.TEXTURE_2D,1,g.RGBA8,layer.w,layer.h);
   for(const f of [g.TEXTURE_MIN_FILTER,g.TEXTURE_MAG_FILTER])g.texParameteri(g.TEXTURE_2D,f,g.LINEAR);
   for(const f of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T])g.texParameteri(g.TEXTURE_2D,f,g.CLAMP_TO_EDGE);
   this.check();this.bed={texture,layer,rev:-1}
  }
  const p=this.bed,rev=layer.revision2||0;
  if(p.rev!==rev){
   this.dirty=true;
   g.bindTexture(g.TEXTURE_2D,p.texture);
   try{
    if(p.rev>=0&&rev===p.rev+1&&layer.regions?.length){
     for(const a of layer.regions)this.patch(layer,a.l,a.t,a.r-a.l,a.d-a.t)
    }else this.patch(layer,x,y,w,h);
    if(p.rev<0)this.check();p.rev=rev
   }finally{g.pixelStorei(g.UNPACK_SKIP_PIXELS,0);g.pixelStorei(g.UNPACK_SKIP_ROWS,0)}
  }
  const id=this.slot(p),i=this.i++,z=this.z;
  this.pose.four(i*8,l*z,t*z,width*z,0);
  this.pose.four(i*8+4,0,height*z,id,1);
  this.uv.four(i*4,x*1024/layer.w,y*1024/layer.h,w*1024/layer.w,h*1024/layer.h);
  this.include(l*z,t*z,width*z,0,0,height*z);
  this.hasSand=true
 }
 patch(layer,x,y,w,h){
  const g=this.gl;
  g.pixelStorei(g.UNPACK_SKIP_PIXELS,x);g.pixelStorei(g.UNPACK_SKIP_ROWS,y);
  g.texSubImage2D(g.TEXTURE_2D,0,x,y,w,h,g.RGBA,g.UNSIGNED_BYTE,layer.canvas);
  this.upload(w,h)
 }
 upload(w,h){
  this.uploads++;this.uploadBytes+=4*w*h;
  if(this.probe155)this.probe155.row.bytes+=4*w*h
 }
 // Framebuffer pixels stay at the original DPR. Move the viewport rather
 // than resampling the world. Hysteresis avoids resizing as a pile jitters.
 include(x,y,ax,ay,bx,by){
  this.l=Math.min(this.l,x+Math.min(0,ax)+Math.min(0,bx));
  this.t=Math.min(this.t,y+Math.min(0,ay)+Math.min(0,by));
  this.r=Math.max(this.r,x+Math.max(0,ax)+Math.max(0,bx));
  this.b=Math.max(this.b,y+Math.max(0,ay)+Math.max(0,by))
 }
 fit(){
  const c=this.canvas,W=this.W,H=this.H;
  const unit=64;
  let l=Math.max(0,Math.floor((this.l-3)/unit)*unit);
  let t=Math.max(0,Math.floor((this.t-3)/unit)*unit);
  let r=Math.min(W,Math.ceil((this.r+3)/unit)*unit);
  let b=Math.min(H,Math.ceil((this.b+3)/unit)*unit);
  if(!this.i){l=t=0;r=b=1}
  if((r-l)*(b-t)>.78*W*H||!this.integral){l=t=0;r=W;b=H}
  const x=this.left,y=this.top;
  if(!this.resize&&l>=x&&t>=y&&r<=x+c.width&&b<=y+c.height){
   if((r-l)*(b-t)>.68*c.width*c.height){this.under=0;return}
   if(++this.under<12)return
  }else if(!this.resize&&this.count){
   // Grow outwards immediately, shrink only after a stable interval.
   l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x+c.width);b=Math.max(b,y+c.height)
  }
  this.under=0;this.left=l;this.top=t;
  const w=r-l,h=b-t;
  if(c.width!==w)c.width=w;
  if(c.height!==h)c.height=h;
  if(this.gl.drawingBufferWidth!==w||this.gl.drawingBufferHeight!==h)throw Error('Размер буфера WebGL');
  this.place(c,l,t,w,h);
  this.dirty=true
 }
 place(c,x,y,w,h){
  const s=c.style;
  s.left=x*this.sx+'px';s.top=y*this.sy+'px';
  s.width=w*this.sx+'px';s.height=h*this.sy+'px'
 }
 // Water and rear links are below every face, including translucent
 // panes. Keep the 2D layer separate, tightly sized and lazily allocated.
 background(l,t,r,b){
  if(!(l<r&&t<b)){
   if(this.back){
    this.back.hidden=true;
    if(++this.backIdle>45)this.dropBack()
   }
   return null
  }
  let a=this.back;
  if(!a){
   a=this.back=document.createElement('canvas');
   a.style.cssText='position:absolute;pointer-events:none';
   a.setAttribute('aria-hidden','true');this.canvas.before(a)
  }
  const x=Math.max(0,Math.floor(l/8)*8),y=Math.max(0,Math.floor(t/8)*8);
  const w=Math.min(this.W-x,Math.ceil((r-x+8)/64)*64);
  const h=Math.min(this.H-y,Math.ceil((b-y+8)/64)*64);
  if(w<=0||h<=0)return this.background(0,0,0,0);
  this.backIdle=0;
  if(a.width!==w)a.width=w;
  if(a.height!==h)a.height=h;
  if(a.hidden)a.hidden=false;
  this.place(a,x,y,w,h);
  const c=a.getContext('2d');
  c.resetTransform();c.clearRect(0,0,w,h);c.setTransform(this.z,0,0,this.z,-x,-y);
  return c
 }
 dropBack(){
  if(!this.back)return;
  this.back.remove();this.back.width=this.back.height=1;this.back=null
 }
 local(b,reason,l,t,w,h,paint,sim,filled){
  if(w<=0||h<=0)return;
  const p=this.localSheets.allocate(w,h),c=p.ctx,u=p.u,v=p.v;
  c.save();
  try{
   c.beginPath();c.rect(u,v,w,h);c.clip();c.clearRect(u,v,w,h);
   c.setTransform(this.z,0,0,this.z,u-l,v-t);
   paint(c,b,sim,null,null,filled,null,c.getTransform())
  }finally{c.restore()}
  const id=this.slot(p),i=this.i++,k=1024/p.side;
  this.pose.four(i*8,l,t,w,0);this.pose.four(i*8+4,0,h,id,1);
  this.uv.four(i*4,u*k,v*k,w*k,h*k);
  this.include(l,t,w,0,0,h);this.surfaceCount++;this.localCount++;
  this.probe155?.piece(b);
  this.reasons.set(reason,(this.reasons.get(reason)||0)+1)
 }
 draw(){
  this.localSheets.trim();this.fit();
  const g=this.gl,c=this.canvas;
  if(!this.hasSand)this.dropSand();
  this.textures.length=this.pageCount;this.runs[this.run]=this.i;
  if(this.rebuild){this.pose.first=this.uv.first=0;this.pose.end=this.i*8;this.uv.end=this.i*4}
  // A later sprite may change a page already queued this frame.
  if(!this.dirty)for(const p of this.textures){
   if(p!==this.bed&&this.pages.get(p)?.version!==p.version){this.dirty=true;break}
  }
  this.updated=this.dirty||this.count!==this.i||!!this.pose.end||!!this.uv.end;
  this.count=this.i;this.streamBytes=0;
  if(!this.updated){this.force=false;return}
  this.probe155?.timer.open();
  g.viewport(-this.left,this.top+c.height-this.H,this.W,this.H);g.clear(g.COLOR_BUFFER_BIT);
  g.uniform2f(this.shader.size,this.W,this.H);
  this.streamBytes=this.pose.upload(g)+this.uv.upload(g);
  let start=0;
  for(let r=0;r<=this.run&&start<this.i;r++){
   const base=r*8,n=Math.min(this.pageCount-base,8);
   for(let j=0;j<n;j++){
    const p=this.textures[base+j];g.activeTexture(g.TEXTURE0+j);
    if(p===this.bed)g.bindTexture(g.TEXTURE_2D,p.texture);
    else WoodGL.prototype.bind.call(this,p)
   }
   const first=this.textures[base];
   for(let j=n;j<8;j++){
    g.activeTexture(g.TEXTURE0+j);
    g.bindTexture(g.TEXTURE_2D,first===this.bed?first.texture:this.pages.get(first).texture)
   }
   this.pose.point(g,0,start);this.uv.point(g,2,start);
   g.drawArraysInstanced(g.TRIANGLE_STRIP,0,4,this.runs[r]-start);
   start=this.runs[r];this.calls++
  }
  g.activeTexture(g.TEXTURE0);
  if(this.probe155)this.probe155.row.calls+=this.calls;
  this.probe155?.timer.close(true);
  if(!this.checked){this.check();this.checked=true}
  this.force=false
 }
}
Renderer2.vertex=SurfaceBatch.vertex
 .replace('out vec2 uv;','out vec2 uv;flat out float opacity;')
 .replace('slot=int(stepY.z);','opacity=stepY.w;slot=int(stepY.z);');
Renderer2.fragment=SurfaceBatch.fragment
 .replace('uniform sampler2D finishMap;','flat in float opacity;')
 .replace('if(slot==8){color=texelFetch(finishMap,ivec2(uv),0);return;}','')
 .replace(/color=textureLod/g,'color=opacity*textureLod');
