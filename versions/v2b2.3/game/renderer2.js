'use strict';
// Renderer 2.0.0. The drawing buffer is the visible surface. Only atlas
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
class Renderer2 {
 constructor(host,notify){
  this.direct=true;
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
  for(const p of this.textures)if(p.device===this)this.releasePage(p);
  this.textures.length=0;this.pages=new WeakMap();
  this.dropSand();this.force=true;this.lastPage=null
 }
 dropSand(){
  if(this.bed){this.gl.deleteTexture(this.bed.texture);this.bed=null}
 }
 releaseScene(){
  this.resetPages();this.poses=new WeakMap();this.runs.length=0;this.retry=0;
  this.canvas.width=this.canvas.height=1;
  for(const s of [this.pose,this.uv]){
   s.data=new Float32Array(0);
   this.gl.bindBuffer(this.gl.ARRAY_BUFFER,s.buffer);
   this.gl.bufferData(this.gl.ARRAY_BUFFER,0,this.gl.DYNAMIC_DRAW)
  }
 }
 start(width,height,z,count){
  const c=this.canvas;
  if(width>this.max||height>this.max)throw Error('Размер поля превышает возможности WebGL');
  if(c.width!==width||c.height!==height){
   c.width=width;c.height=height;this.force=true;
   if(this.gl.drawingBufferWidth!==width||this.gl.drawingBufferHeight!==height)
    throw Error('Размер буфера WebGL')
  }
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
  const o=b.art,z=this.z,x=b.position.x*z,y=b.position.y*z;
  const a=b.angle,k=o.s*z/18;
  let m=this.poses.get(b);
  if(!m){m={};this.poses.set(b,m)}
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
   l+Math.min(0,m.ax)+Math.min(0,m.bx)>this.canvas.width||
   t+Math.min(0,m.ay)+Math.min(0,m.by)>this.canvas.height)return;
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
    this.check();p.rev=rev
   }finally{g.pixelStorei(g.UNPACK_SKIP_PIXELS,0);g.pixelStorei(g.UNPACK_SKIP_ROWS,0)}
  }
  const id=this.slot(p),i=this.i++,z=this.z;
  this.pose.four(i*8,l*z,t*z,width*z,0);
  this.pose.four(i*8+4,0,height*z,id,1);
  this.uv.four(i*4,x*1024/layer.w,y*1024/layer.h,w*1024/layer.w,h*1024/layer.h);
  this.hasSand=true
 }
 patch(layer,x,y,w,h){
  const g=this.gl;
  g.pixelStorei(g.UNPACK_SKIP_PIXELS,x);g.pixelStorei(g.UNPACK_SKIP_ROWS,y);
  g.texSubImage2D(g.TEXTURE_2D,0,x,y,w,h,g.RGBA,g.UNSIGNED_BYTE,layer.canvas);
  if(this.probe155)this.probe155.row.bytes+=w*h*4
 }
 draw(){
  const g=this.gl,c=this.canvas;
  if(!this.hasSand)this.dropSand();
  this.textures.length=this.pageCount;this.runs[this.run]=this.i;
  if(this.rebuild){this.pose.first=this.uv.first=0;this.pose.end=this.i*8;this.uv.end=this.i*4}
  this.updated=this.dirty||this.count!==this.i||!!this.pose.end||!!this.uv.end;
  this.count=this.i;this.streamBytes=0;
  if(!this.updated){this.force=false;return}
  this.probe155?.timer.open();
  g.viewport(0,0,c.width,c.height);g.clear(g.COLOR_BUFFER_BIT);
  g.uniform2f(this.shader.size,c.width,c.height);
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
