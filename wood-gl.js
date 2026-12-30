'use strict';
// v147.1. A transparent scratch surface, never the game's visible canvas.
// World coordinates, clips, layer order and the physical bodies stay with
// the game. Every blit below is 1:1 in device pixels, including at 2x zoom.
class WoodGL {
 constructor(lost){
  this.canvas=new OffscreenCanvas(1,1);
  const gl=this.gl=this.canvas.getContext('webgl2',{alpha:true,antialias:false,
   premultipliedAlpha:true,depth:false,stencil:false,preserveDrawingBuffer:false});
  if(!gl)throw Error('WebGL 2 недоступен');
  this.lost=lost;
  this.canvas.addEventListener('webglcontextlost',e=>{
   e.preventDefault();this.fail('Потерян контекст WebGL 2')
  });
  this.max=Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
  this.pages=new WeakMap();
  this.faces=[];this.tiles=new Map();
  this.data=new Float32Array(12*256);
  // Use one conventional per-vertex stream as well as the instances.
  // Some browser backends reject a VAO with only divisors of one.
  this.quad=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,this.quad);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([0,0,1,0,0,1,1,1]),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(3);gl.vertexAttribPointer(3,2,gl.FLOAT,false,0,0);
  this.buffer=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
  for(let i=0;i<3;i++){
   gl.enableVertexAttribArray(i);
   gl.vertexAttribPointer(i,4,gl.FLOAT,false,48,16*i);
   gl.vertexAttribDivisor(i,1)
  }
  this.faceProgram=this.program(WoodGL.faceVertex,WoodGL.faceFragment);
  this.fibreProgram=this.program(WoodGL.fibreVertex,WoodGL.fibreFragment);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  gl.enable(gl.SCISSOR_TEST);
  this.check()
 }
 program(vertex,fragment){
  const g=this.gl,p=g.createProgram();
  for(const [kind,src] of [[g.VERTEX_SHADER,vertex],[g.FRAGMENT_SHADER,fragment]]){
   const shader=g.createShader(kind);
   g.shaderSource(shader,src);g.compileShader(shader);
   if(!g.getShaderParameter(shader,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(shader));
   g.attachShader(p,shader);g.deleteShader(shader)
  }
  g.linkProgram(p);
  if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error(g.getProgramInfoLog(p));
  return {p,size:g.getUniformLocation(p,'size')}
 }
 check(){
  if(this.gl.isContextLost()||this.gl.getError()!==this.gl.NO_ERROR)throw Error('WebGL 2 недоступен')
 }
 fail(message){
  if(this.failed)return;
  this.failed=true;this.lost(message,this)
 }
 reserve(n){
  if(this.data.length<12*n)this.data=new Float32Array(12*2**Math.ceil(Math.log2(n)));
  return this.data
 }
 // No readback. Use a tightly scissored part of a grow-only work surface.
 begin(program,w,h){
  const g=this.gl,c=this.canvas;
  if(this.failed||w>this.max||h>this.max)return false;
  if(w>c.width||h>c.height){
   c.width=Math.min(this.max,Math.max(c.width,Math.ceil(w/128)*128));
   c.height=Math.min(this.max,Math.max(c.height,Math.ceil(h/128)*128));
   this.check();
   if(g.drawingBufferWidth!==c.width||g.drawingBufferHeight!==c.height)throw Error('Размер буфера WebGL 2')
  }
  g.viewport(0,c.height-h,w,h);g.scissor(0,c.height-h,w,h);
  g.clear(g.COLOR_BUFFER_BIT);
  g.useProgram(program.p);g.uniform2f(program.size,w,h);this.current=program;
  return true
 }
 submit(n){
  const g=this.gl;
  g.bufferData(g.ARRAY_BUFFER,this.data,g.STREAM_DRAW,0,12*n);
  g.drawArraysInstanced(g.TRIANGLE_STRIP,0,4,n);
  if(!this.current.checked){this.check();this.current.checked=true}
 }
 blit(c,x,y,w,h,u=0,v=0,image=this.canvas){
  if(this.gl.isContextLost())throw Error('Потерян контекст WebGL 2');
  c.save();
  try{
   c.resetTransform();c.globalAlpha=1;
   c.drawImage(image,u,v,w,h,x,y,w,h)
  }finally{c.restore()}
 }
 // The v146 stamp already contains the grain, border and baked cracks.
 // Tickets change on every paint, even if a slot is reused in place.
 bind(page){
  const g=this.gl;
  let t=this.pages.get(page);
  if(!t){
   t={texture:g.createTexture(),version:-1};
   this.pages.set(page,t);g.bindTexture(g.TEXTURE_2D,t.texture);
   g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR);
   g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.LINEAR);
   g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);
   g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE)
  }else g.bindTexture(g.TEXTURE_2D,t.texture);
  if(t.version!==page.version){
   // A cut usually changes a few slots. Leave other material samples
   // resident. All intervening updates are kept even across Canvas mode.
   const slots=page.updates,w=1024/page.cols,h=1024/page.rows;
   let dirty=0;
   if(t.version>=0&&slots&&!this.fullPages){
    for(const stamp of slots)if(stamp>t.version)dirty++
   }
   let partial=dirty>0&&dirty*3<slots.length;
   if(partial){
    try{
     for(let i=0;i<slots.length;i++)if(slots[i]>t.version){
      const x=i%page.cols*w,y=Math.floor(i/page.cols)*h;
      g.pixelStorei(g.UNPACK_SKIP_PIXELS,x);g.pixelStorei(g.UNPACK_SKIP_ROWS,y);
      g.texSubImage2D(g.TEXTURE_2D,0,x,y,w,h,g.RGBA,g.UNSIGNED_BYTE,page.canvas)
     }
     if(g.getError()!==g.NO_ERROR)partial=false
    }catch{partial=false}
    finally{
     g.pixelStorei(g.UNPACK_SKIP_PIXELS,0);g.pixelStorei(g.UNPACK_SKIP_ROWS,0)
    }
    if(!partial)this.fullPages=true
   }
   if(!partial){
    g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,page.canvas);
    this.check()
   }
   t.version=page.version
  }
 }
 enqueue(c,item,page){
  const m=c.getTransform(),q=this.faces;
  if(q.length&&q[0].page!==page)this.flush(c);
  q.push({m,item,page})
 }
 flush(c){
  const q=this.faces;
  if(!q.length)return;
  try{
   if(!this.failed&&this.batch(c,q))return
  }catch(e){this.fail(e.message)}
  finally{if(this.failed)this.capture=false}
  // A lost context, an oversized target or an unsupported texture can
  // always be replayed from the same stamps in the original order.
  c.save();c.globalAlpha=1;
  for(const {m,item:p} of q){
   c.setTransform(m.a,m.b,m.c,m.d,m.e,m.f);
   c.drawImage(p.canvas,p.x,p.y,p.sw,p.sh,p.u,p.v,p.dw,p.dh)
  }
  c.restore();q.length=0
 }
 batch(c,q){
  const a=this.reserve(q.length);
  let l=c.canvas.width,t=c.canvas.height,r=0,b=0,i=0;
  for(const {m,item:p} of q){
   const x=m.e+m.a*p.u+m.c*p.v,y=m.f+m.b*p.u+m.d*p.v;
   const ux=m.a*p.dw,uy=m.b*p.dw,vx=m.c*p.dh,vy=m.d*p.dh;
   l=Math.min(l,x,x+ux,x+vx,x+ux+vx);r=Math.max(r,x,x+ux,x+vx,x+ux+vx);
   t=Math.min(t,y,y+uy,y+vy,y+uy+vy);b=Math.max(b,y,y+uy,y+vy,y+uy+vy);
   a[i++]=x;a[i++]=y;a[i++]=ux;a[i++]=uy;
   a[i++]=vx;a[i++]=vy;a[i++]=0;a[i++]=0;
   a[i++]=p.x;a[i++]=p.y;a[i++]=p.sw;a[i++]=p.sh
  }
  l=Math.max(0,Math.floor(l));t=Math.max(0,Math.floor(t));
  const w=Math.min(c.canvas.width,Math.ceil(r))-l,h=Math.min(c.canvas.height,Math.ceil(b))-t;
  if(w>0&&h>0){
   // Keep the single hot sheet alive if a dry group needs the target.
   if(this.tiles.size&&!this.snapshot)this.snapshot=this.canvas.transferToImageBitmap();
   if(!this.begin(this.faceProgram,w,h))return false;
   for(i=0;i<q.length*12;i+=12){a[i]-=l;a[i+1]-=t}
   this.bind(q[0].page);
   this.submit(q.length);this.blit(c,l,t,w,h);
   this.batched+=q.length
  }
  q.length=0;
  return true
 }
 // The original pigment image and the set of glowing marks are built
 // once per hot body. Place their *projected* extents side by side, so
 // overlapping shards cannot paint into a neighbour's clip. Sorting only
 // affects placement in scratch space, never order on the world canvas.
 prepare(c,bodies,filled,shapes){
  this.materialHits=this.batched=this.marks=0;this.tiles.clear();
  if(this.failed||c.globalAlpha!==1||c.globalCompositeOperation!=='source-over')return;
  const view=c.getTransform();
  if(view.a!==view.d||view.b||view.c||view.a<=0)return;
  const jobs=[];
  let capacity=0;
  for(const body of bodies){
   const o=body.art;
   if((body.label!=='wood'&&body.label!=='coal')||!o.fire||!o.embers?.size||
      o.fade!=null||filled.has(body)||o.relax?.elastic)continue;
   const scale=view.a*o.s/shapes.N;
   if(scale<.6||scale>32)continue;
   const heat=shapes.prepareGlow(body,this);
   if(!heat?.marks?.length)continue;
   capacity+=heat.marks.length;
   jobs.push({body,heat,scale})
  }
  if(!capacity)return;
  this.reserve(capacity);
  const tiles=[];
  let n=0,area=0,widest=0;
  for(const job of jobs){
   const count=this.project(c,view,job,n);
   if(!count)continue;
   job.first=n;job.count=count;n+=count;tiles.push(job);
   area+=job.w*job.h;widest=Math.max(widest,job.w)
  }
  if(!n)return;
  tiles.sort((a,b)=>b.h-a.h);
  const width=Math.min(this.max,Math.max(widest,Math.ceil(Math.sqrt(area*1.6))));
  let x=0,y=0,row=0;
  for(const tile of tiles){
   if(x+tile.w>width){y+=row;x=0;row=0}
   tile.u=x;tile.v=y;x+=tile.w;row=Math.max(row,tile.h);
   const end=(tile.first+tile.count)*12;
   for(let i=tile.first*12;i<end;i+=12){
    this.data[i]+=tile.u-tile.l;this.data[i+1]+=tile.v-tile.t
   }
  }
  // With unusually large projections use the original vector path.
  // Never rescale the atlas or drop marks to fit a hardware limit.
  try{
   if(widest>width||!this.begin(this.fibreProgram,width,y+row))return;
   this.submit(n);
   for(const tile of tiles)this.tiles.set(tile.body,tile)
  }catch(e){this.fail(e.message)}
 }
 project(c,view,job,start){
  const {scale,body,heat:{co,si,marks,m}}=job;
  const a=scale*Math.cos(body.angle),b=scale*Math.sin(body.angle);
  const e=view.a*body.position.x+view.e,f=view.d*body.position.y+view.f;
  const axisX=(a*co-b*si)/scale,axisY=(b*co+a*si)/scale;
  const data=this.data;
  let l=Infinity,t=Infinity,r=-Infinity,bottom=-Infinity,n=0;
  for(const p of marks){
   if(!p.dark&&!p.strength)continue;
   const u=p.u+.5-m.cx,v=p.v+.5-m.cy;
   const x=a*u-b*v+e,y=b*u+a*v+f;
   const radius=scale*(p.strength?Math.max(p.span,.72)+.18:.32)+1;
   if(x+radius<0||y+radius<0||x-radius>c.canvas.width||y-radius>c.canvas.height)continue;
   l=Math.min(l,x-radius);r=Math.max(r,x+radius);
   t=Math.min(t,y-radius);bottom=Math.max(bottom,y+radius);
   let i=12*(start+n++);
   data[i++]=x;data[i++]=y;data[i++]=axisX;data[i++]=axisY;
   data[i++]=scale;data[i++]=radius;data[i++]=p.span||0;data[i++]=p.bend||0;
   data[i++]=p.dark?p.z:-1;data[i++]=p.strength;data[i++]=p.kind;data[i]=0
  }
  if(n){
   job.l=Math.floor(l);job.t=Math.floor(t);
   job.w=Math.ceil(r)-job.l;job.h=Math.ceil(bottom)-job.t
  }
  return n
 }
 glow(c,body,m){
  const tile=this.tiles.get(body);
  if(this.failed||!tile||m!==tile.heat.m)return false;
  this.tiles.delete(body);
  const {heat,l,t,w,h,u,v}=tile;
  c.imageSmoothingEnabled=true;
  c.drawImage(heat.layer,m.left-m.cx,m.top-m.cy,m.right-m.left,m.bottom-m.top);
  try{
   this.blit(c,l,t,w,h,u,v,this.snapshot||this.canvas);
   this.marks+=tile.count
  }catch(e){
   this.fail(e.message);heat.replay(c)
  }
  return true
 }
 end(){
  this.tiles.clear();
  this.snapshot?.close();this.snapshot=null
 }
}
WoodGL.faceVertex=`#version 300 es
layout(location=3) in vec2 corner;
layout(location=0) in vec4 base;
layout(location=1) in vec4 stepY;
layout(location=2) in vec4 source;
uniform vec2 size;
out vec2 uv;
void main(){
 vec2 p=base.xy+base.zw*corner.x+stepY.xy*corner.y;
 uv=(source.xy+corner*source.zw)/1024.;
 gl_Position=vec4((2.*p/size-1.)*vec2(1.,-1.),0.,1.);
}`;
WoodGL.faceFragment=`#version 300 es
precision highp float;
uniform sampler2D atlas;
in vec2 uv;
out vec4 color;
void main(){color=texture(atlas,uv);}`;
WoodGL.fibreVertex=`#version 300 es
layout(location=3) in vec2 corner;
layout(location=0) in vec4 pose;
layout(location=1) in vec4 shape;
layout(location=2) in vec4 ink;
uniform vec2 size;
out vec2 point;
flat out vec4 geometry;
flat out vec3 pigment;
flat out vec2 axis;
void main(){
 vec2 offset=(2.*corner-1.)*shape.y;
 axis=pose.zw;
 point=offset;
 geometry=shape;
 pigment=ink.xyz;
 gl_Position=vec4((2.*(pose.xy+offset)/size-1.)*vec2(1.,-1.),0.,1.);
}`;
WoodGL.fibreFragment=`#version 300 es
precision highp float;
in vec2 point;
flat in vec4 geometry;
flat in vec3 pigment;
flat in vec2 axis;
out vec4 color;
// The two round pens share the same centreline. Project onto its
// segments once and integrate coverage of both widths in device pixels.
vec4 over(vec4 dst,vec3 rgb,float a){return vec4(rgb*a/255.,a)+dst*(1.-a);}
float coverage(float d,float r){
 return clamp(r+.5-d,0.,1.)-clamp(.5-r-d,0.,1.);
}
void main(){
 mat2 basis=mat2(axis.x,-axis.y,axis.y,axis.x);
 vec2 p=basis*point;
 float s=geometry.x,z=pigment.x;
 vec4 result=vec4(0.);
 if(z>=0.){
  vec2 radii=s*vec2(.18+.13*z,.09+.08*z);
  float mask=0.;
  for(int j=0;j<4;j++)for(int i=0;i<4;i++){
   vec2 q=(p+basis*((vec2(i,j)-1.5)*.25))/radii;
   mask+=clamp(.5+(1.-length(q))*min(radii.x,radii.y)*4.,0.,1.);
  }
  result=over(result,vec3(16,14,25),.66*mask/16.);
 }
 if(pigment.y>0.){
  float a=geometry.z*s,b=geometry.w*s;
  vec2 start=vec2(-a,0.),end=vec2(a,0.);
  vec2 left=vec2(-.47*s,-b),right=vec2(.39*s,b);
  vec2 previous=start;
  float best=1.e10;
  int steps=int(ceil(5.*sqrt(s)));
  for(int i=1;i<=steps;i++){
   float t=float(i)/float(steps),u=1.-t;
   vec2 next=u*u*(u*start+3.*t*left)+t*t*(3.*u*right+t*end);
   vec2 v=next-previous,q=p-previous;
   vec2 delta=q-v*clamp(dot(q,v)/max(dot(v,v),1.e-12),0.,1.);
   best=min(best,dot(delta,delta));
   previous=next;
  }
  float d=sqrt(best);
  result=over(result,vec3(213,65,39),pigment.y*coverage(d,.175*s));
  vec3 core=pigment.z>1.5?vec3(255,210,134):vec3(255,136,69);
  result=over(result,core,pigment.y*coverage(d,.065*s));
 }
 color=result;
}`;
