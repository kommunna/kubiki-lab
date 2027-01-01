
'use strict';
// Extra passes share WoodGL's context, VAO, quad, instance storage and
// premultiplied blend function. A pass either commits the whole layer or
// returns false before touching the destination, for ordinary Canvas replay.
class EffectBatch {
 constructor(device){
  this.d=device;
  this.program=device.program(EffectBatch.vertex,EffectBatch.fragment)
 }
 start(c,n){
  const m=c.getTransform();
  if(m.a!==m.d||m.b||m.c||m.a<=0||c.globalAlpha!==1||c.globalCompositeOperation!=='source-over')return false;
  this.m=m;this.a=this.d.reserve(n);this.count=0;
  this.l=this.width=c.canvas.width;this.t=this.height=c.canvas.height;this.r=this.b=0;
  return true
 }
 add(kind,x,y,rx,ry,angle,color,alpha,param=0){
  const m=this.m,z=m.a,cs=Math.cos(angle),sn=Math.sin(angle);
  x=x*z+m.e;y=y*z+m.f;rx*=z;ry*=z;
  if(rx<=0||ry<=0||alpha<=0)return;
  // Include the longest glass mitre, ring stroke and all coverage samples.
  if(kind===5||kind===6)param*=z;
  const pad=kind===5?param*2+1:kind===6?param+1:1;
  const ex=Math.abs(cs)*rx+Math.abs(sn)*ry+pad,ey=Math.abs(sn)*rx+Math.abs(cs)*ry+pad;
  if(x+ex<0||x-ex>this.width||y+ey<0||y-ey>this.height)return;
  this.l=Math.min(this.l,x-ex);this.r=Math.max(this.r,x+ex);
  this.t=Math.min(this.t,y-ey);this.b=Math.max(this.b,y+ey);
  const a=this.a;
  let i=this.count++*12;
  a[i++]=x;a[i++]=y;a[i++]=rx;a[i++]=ry;
  a[i++]=cs;a[i++]=sn;a[i++]=kind;a[i++]=param;
  a[i++]=(color>>16&255)/255;a[i++]=(color>>8&255)/255;
  a[i++]=(color&255)/255;a[i]=Math.min(1,alpha)
 }
 finish(c,stat,stamp){
  const d=this.d,n=this.count;
  if(!n)return true;
  const l=Math.max(0,Math.floor(this.l)),t=Math.max(0,Math.floor(this.t));
  const w=Math.min(c.canvas.width,Math.ceil(this.r))-l,h=Math.min(c.canvas.height,Math.ceil(this.b))-t;
  if(w<=0||h<=0)return true;
  if(!d.begin(this.program,w,h))return false;
  const g=d.gl;
  if(!this.atlas){
   const image=new OffscreenCanvas(64,32),ctx=image.getContext('2d');
   {const cpu157=globalThis.paint157;cpu157?.push('copy');ctx.drawImage(stamp(0),0,0);cpu157?.pop()};{const cpu157=globalThis.paint157;cpu157?.push('copy');ctx.drawImage(stamp(1),32,0);cpu157?.pop()};
   this.atlas=g.createTexture();g.bindTexture(g.TEXTURE_2D,this.atlas);
   g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR);
   g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.LINEAR);
   g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,image);
   if(d.probe155)d.probe155.row.bytes+=4*image.width*image.height
  }else g.bindTexture(g.TEXTURE_2D,this.atlas);
  for(let i=0;i<n*12;i+=12){this.a[i]-=l;this.a[i+1]-=t}
  d.submit(n);d.blit(c,l,t,w,h);d.stats[stat]+=n;
  return true
 }
 static run(d,c,n,key,stamp,fill){
  if(!d||d.failed||!n)return false;
  try{
   const pass=d.effects??=new EffectBatch(d);
   return pass.start(c,n)&&fill(pass)!==false&&pass.finish(c,key,stamp)
  }catch(e){d.fail(e.message);return false}
 }
}
EffectBatch.vertex=`#version 300 es
layout(location=0) in vec4 box;
layout(location=1) in vec4 spec;
layout(location=2) in vec4 paint;
layout(location=3) in vec2 corner;
uniform vec2 size;
out vec2 point;
flat out vec4 geometry;
flat out vec4 ink;
flat out mat2 inversePose;
void main(){
 float border=spec.z==5.?2.*spec.w:spec.z==6.?spec.w:0.;
 mat2 pose=mat2(spec.x,spec.y,-spec.y,spec.x);
 inversePose=transpose(pose);
 point=(2.*corner-1.)*(box.zw+1.+border);
 ink=paint;geometry=vec4(box.zw,spec.zw);
 gl_Position=vec4((2.*(box.xy+pose*point)/size-1.)*vec2(1.,-1.),0.,1.);
}`;
EffectBatch.fragment=`#version 300 es
precision highp float;
in vec2 point;
flat in vec4 geometry;
flat in vec4 ink;
flat in mat2 inversePose;
uniform sampler2D sparks;
out vec4 color;
float side(vec2 a,vec2 b,vec2 v){
 vec2 edge=b-a;
 return dot(v-a,vec2(-edge.y,edge.x))/length(edge);
}
void main(){
 vec2 s=geometry.xy,q=point/s;
 int k=int(geometry.z);float p=geometry.w;
 float a=ink.a;
 if(k==7){
  vec2 uv=clamp(.5+.5*q,vec2(.5/32.),vec2(31.5/32.));
  color=texture(sparks,vec2((uv.x+p)*.5,uv.y))*a;return;
 }
 if(k==1){a*=max(0.,1.-length(q));color=vec4(ink.rgb*a,a);return;}
 // Integrate in device space, including rotated subpixel flecks. Each
 // polygon has the same vertices as its Canvas path. Highlights follow
 // their own source-over operation, even at partially covered edges.
 float base=0.,shine=0.;
 for(int y=0;y<4;y++)for(int x=0;x<4;x++){
  vec2 pos=point+inversePose*((vec2(x,y)-1.5)*.25),v=pos/s;
  if(k==0)base+=float(dot(v,v)<=1.);
  else if(k==6)base+=float(abs(length(pos)-s.x)<=p);
  else if(k==5){
   vec2 A=s*vec2(-1.,-.625),B=s*vec2(1.,-.25),C=vec2(0.,s.y);
   float d=min(side(A,B,pos),min(side(B,C,pos),side(C,A,pos)));
   base+=float(d>=0.);shine+=float(abs(d)<=.5*p);
  }else if(k==4){
   vec2 A=vec2(-1.,.7),B=vec2(-.69,-1.),C=vec2(.5,-.74),D=vec2(1.,0.),E=vec2(-.24,1.);
   base+=float(min(min(side(A,B,v),side(B,C,v)),min(side(C,D,v),min(side(D,E,v),side(E,A,v))))>=0.);
   shine+=float(min(side(A,B,v),min(side(B,D,v),side(D,A,v)))>=0.);
  }else{
   vec2 A=vec2(-1.,-.38),B=vec2(-.12,-1.),C=vec2(1.,-.42),D=vec2(.79,.46),E=vec2(p*.21-.56,1.),F=vec2(-.94,.28);
   base+=float(min(min(side(A,B,v),side(B,C,v)),min(min(side(C,D,v),side(D,E,v)),min(side(E,F,v),side(F,A,v))))>=0.);
   vec2 G=vec2(.73,-.52),H=vec2(-.12,-.49);
   if(k==2)shine+=float(min(min(side(A,B,v),side(B,G,v)),min(side(G,H,v),side(H,A,v)))>=0.);
  }
 }
 a*=base/16.;color=vec4(ink.rgb*a,a);
 vec3 light=k==5?vec3(114,175,196):k==4?(p<0.?vec3(255,191,87):vec3(255,221,138)):vec3(255.);
 a=ink.a*shine/16.*(k==2?46./255.:1.);
 color=vec4(light/255.*a,a)+color*(1.-a);
}`;

// Preserve draw order across atlas pages. Each hot instance consists of
// the local material stamp followed immediately by its own clipped finish.
// A finish uses device pixels, integer origins and the actual even-odd
// contour, so a moving hole cannot pick up a neighbour's glow.
class SurfaceBatch {
 constructor(d){
  this.d=d;
  this.side=Math.min(d.max,1024);
  // Dry wood needs neither a CPU heat atlas nor a 4 MiB GPU finish map.
  this.pages=[];this.starts=[];this.reset()
 }
 reset(){
  this.x=this.y=this.row=this.right=0;
  this.pages.length=this.starts.length=0
 }
 overlay(c,b,time,heat){
  const d=this.d,q=d.faces,last=q[q.length-1];
  if(!last||last.body!==b||d.failed)return false;
  const {m,item:p}=last;
  const x=m.e+m.a*p.u+m.c*p.v,y=m.f+m.b*p.u+m.d*p.v;
  const ux=m.a*p.dw,uy=m.b*p.dw,vx=m.c*p.dh,vy=m.d*p.dh;
  const l=Math.floor(Math.min(x,x+ux,x+vx,x+ux+vx))-2;
  const t=Math.floor(Math.min(y,y+uy,y+vy,y+uy+vy))-2;
  const w=Math.ceil(Math.max(x,x+ux,x+vx,x+ux+vx))+2-l;
  const h=Math.ceil(Math.max(y,y+uy,y+vy,y+uy+vy))+2-t;
  if(this.x+w>this.side){this.y+=this.row;this.x=0;this.row=0}
  if(w>this.side||this.y+h>this.side){
   // A storage boundary is an ordering barrier, never a body limit.
   q.pop();
   const index=q.length;
   d.flush(c);this.reset();
   // This entry was removed before flushing. Move it to slot zero so
   // the next enqueue cannot reuse its live matrix or body reference.
   d.entries[index]=d.entries[0];d.entries[0]=last;q.push(last);
   if(w>this.side||h>this.side||d.failed)return false
  }
  if(!this.ctx){
   this.sheet=new OffscreenCanvas(this.side,this.side);
   this.ctx=this.sheet.getContext('2d');
   if(!this.ctx)throw Error('Недоступен слой материала')
  }
  const u=this.x,v=this.y,a=this.ctx,pose=c.getTransform();
  this.x+=w;this.row=Math.max(this.row,h);this.right=Math.max(this.right,this.x);
  const dx=u-l,dy=v-t;
  a.save();
  try{
   a.resetTransform();a.clearRect(u,v,w,h);a.beginPath();a.rect(u,v,w,h);a.clip();
   a.setTransform(pose.a,pose.b,pose.c,pose.d,pose.e+dx,pose.f+dy);
   d.shiftX=dx;d.shiftY=dy;
   heat(a,b,time,d)
  }finally{a.restore();d.shiftX=d.shiftY=0}
  last.overlay={u,v,l,t,w,h};return true
 }
 init(){
  const d=this.d,g=d.gl;
  const program=this.program=d.program(SurfaceBatch.vertex,SurfaceBatch.fragment);
  g.useProgram(program.p);
  for(let i=0;i<8;i++)g.uniform1i(g.getUniformLocation(program.p,'page'+i),i);
  g.uniform1i(g.getUniformLocation(program.p,'finishMap'),8);
  d.check()
 }
 initFinish(){
  const d=this.d,g=d.gl;
  g.activeTexture(g.TEXTURE8);
  this.texture=g.createTexture();g.bindTexture(g.TEXTURE_2D,this.texture);
  g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.NEAREST);
  g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.NEAREST);
  g.texStorage2D(g.TEXTURE_2D,1,g.RGBA8,this.side,this.side);
  g.activeTexture(g.TEXTURE0);d.check()
 }
 draw(c,q){
  const d=this.d,g=d.gl,a=d.reserve(q.length*2),pages=this.pages;
  let l=c.canvas.width,t=c.canvas.height,r=0,b=0,i=0,hot=0;
  for(const entry of q){
   const {m,item:p,overlay:o,page}=entry;
   // Consecutive runs of up to eight textures share one render target.
   // Preserve the order of every face and its overlay, even on overflow.
   let start=this.starts.length*8,id=pages.indexOf(page,start);
   if(id<0){
    if(pages.length===start+8){this.starts.push(i);start+=8}
    id=pages.push(page)-1
   }
   id-=start;
   const x=m.e+m.a*p.u+m.c*p.v,y=m.f+m.b*p.u+m.d*p.v;
   const ux=m.a*p.dw,uy=m.b*p.dw,vx=m.c*p.dh,vy=m.d*p.dh;
   l=Math.min(l,x,x+ux,x+vx,x+ux+vx);r=Math.max(r,x,x+ux,x+vx,x+ux+vx);
   t=Math.min(t,y,y+uy,y+vy,y+uy+vy);b=Math.max(b,y,y+uy,y+vy,y+uy+vy);
   a[i++]=x;a[i++]=y;a[i++]=ux;a[i++]=uy;
   a[i++]=vx;a[i++]=vy;a[i++]=id;a[i++]=0;
   a[i++]=p.tx;a[i++]=p.ty;a[i++]=p.tw;a[i++]=p.th;
   if(o){
    l=Math.min(l,o.l);r=Math.max(r,o.l+o.w);t=Math.min(t,o.t);b=Math.max(b,o.t+o.h);
    a[i++]=o.l;a[i++]=o.t;a[i++]=o.w;a[i++]=0;
    a[i++]=0;a[i++]=o.h;a[i++]=8;a[i++]=0;
    a[i++]=o.u;a[i++]=o.v;a[i++]=o.w;a[i++]=o.h;hot++
   }
  }
  l=Math.max(0,Math.floor(l));t=Math.max(0,Math.floor(t));
  const w=Math.min(c.canvas.width,Math.ceil(r))-l,h=Math.min(c.canvas.height,Math.ceil(b))-t;
  if(w>0&&h>0){
   if(d.tiles.size&&!d.snapshot)d.snapshot=d.canvas.transferToImageBitmap();
   if(!this.program)this.init();
   if(hot&&!this.texture)this.initFinish();
   if(!d.begin(this.program,w,h))return false;
   for(let j=0;j<i;j+=12){a[j]-=l;a[j+1]-=t}
   try{
    if(hot){
     g.activeTexture(g.TEXTURE8);g.bindTexture(g.TEXTURE_2D,this.texture);
     g.texSubImage2D(g.TEXTURE_2D,0,0,0,this.right,this.y+this.row,g.RGBA,g.UNSIGNED_BYTE,this.sheet);
     if(d.probe155)d.probe155.row.bytes+=4*this.right*(this.y+this.row)
    }
    let from=0;
    for(let run=0;run<=this.starts.length;run++){
     const base=8*run,count=Math.min(8,pages.length-base);
     for(let j=0;j<count;j++){
      g.activeTexture(g.TEXTURE0+j);d.bind(pages[base+j])
     }
     // Complete unused samplers without allocating dummy textures.
     const first=d.pages.get(pages[base]).texture;
     for(let j=count;j<(hot?8:9);j++){
      g.activeTexture(g.TEXTURE0+j);g.bindTexture(g.TEXTURE_2D,first)
     }
     const end=this.starts[run]??i;
     d.submit((end-from)/12,from);from=end
    }
   }finally{g.activeTexture(g.TEXTURE0)}
   d.blit(c,l,t,w,h);d.batched+=q.length;d.stats.hot+=hot;d.probe155?.faces(q)
  }
  q.length=0;return true
 }
}
SurfaceBatch.vertex=WoodGL.faceVertex
 .replace('out vec2 uv;', 'out vec2 uv;flat out int slot;')
 .replace('uv=(source.xy+corner*source.zw)/1024.;','slot=int(stepY.z);uv=source.xy+corner*source.zw;');
SurfaceBatch.fragment=`#version 300 es
precision highp float;
in vec2 uv;
flat in int slot;
out vec4 color;
uniform sampler2D finishMap;
${Array.from({length:8},(_,i)=>'uniform sampler2D page'+i+';').join('\n')}
void main(){
 if(slot==8){color=texelFetch(finishMap,ivec2(uv),0);return;}
 ${Array.from({length:8},(_,i)=>'if(slot=='+i+'){color=textureLod(page'+i+',uv/1024.,0.);return;}').join('\n')}
 color=vec4(0.);
}`;

// Linear accumulation is optional. No reduced precision or normalized
// fallback for additive fields. Keep the CPU implementation if either
// capability is absent, including on mobile WebGL 2 implementations.
class FieldPass {
 static supported(d){
  if(!d||d.failed)return false;
  const g=d.gl;
  return d.floatFields??=!!(g.getExtension('EXT_color_buffer_float')&&g.getExtension('EXT_float_blend'))
 }
 constructor(d){
  this.d=d;this.g=d.gl;this.textures=new Map();
  this.add=d.program(FieldPass.quad,FieldPass.splat);
  this.fb=this.g.createFramebuffer()
 }
 texture(key,unit,w,h,format){
  const g=this.g;
  let a=this.textures.get(key);
  g.activeTexture(g.TEXTURE0+unit);
  if(!a||a.w<w||a.h<h){
   if(a)g.deleteTexture(a.tex);
   const tex=g.createTexture();
   g.bindTexture(g.TEXTURE_2D,tex);
   w=Math.max(w,a?.w||0);h=Math.max(h,a?.h||0);
   g.texStorage2D(g.TEXTURE_2D,1,format,w,h);
   g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.NEAREST);
   g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.NEAREST);
   a={tex,w,h};this.textures.set(key,a);
   this.d.check()
  }else g.bindTexture(g.TEXTURE_2D,a.tex);
  return a
 }
 start(w,h,program=this.add){
  this.d.probe155?.timer.open();
  const g=this.g;
  const field=this.texture('field',0,w,h,g.RGBA32F);
  g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
  g.bindFramebuffer(g.FRAMEBUFFER,this.fb);
  if(this.target!==field){
   g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,field.tex,0);
   if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw Error('Формат накопления поля');
   this.target=field
  }
  g.viewport(0,0,w,h);g.scissor(0,0,w,h);
  g.clear(g.COLOR_BUFFER_BIT);g.blendFunc(g.ONE,g.ONE);
  g.useProgram(program.p);g.uniform2f(program.size,w,h);this.d.current=program;
  return field
 }
 display(prog,w,h){
  const g=this.g;
  g.bindFramebuffer(g.FRAMEBUFFER,null);g.activeTexture(g.TEXTURE0);
  g.bindTexture(g.TEXTURE_2D,this.target.tex);
  g.disable(g.BLEND);
  if(!this.d.begin(prog,w,h))throw Error('Размер слоя');
  g.drawArrays(g.TRIANGLE_STRIP,0,4);
  if(this.d.probe155)this.d.probe155.row.calls++;
  if(!prog.checked){this.d.check();prog.checked=true}
 }
 finish(){
  const g=this.g;
  g.activeTexture(g.TEXTURE0);g.bindFramebuffer(g.FRAMEBUFFER,null);g.enable(g.BLEND);
  g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  g.blendFunc(g.ONE,g.ONE_MINUS_SRC_ALPHA);
  this.d.probe155?.timer.close()
 }
 static run(d,w,h,fn){
  if(w>d.max||h>d.max||!FieldPass.supported(d))return false;
  let fields;
  try{
   fields=d.fieldsGL??=new FieldPass(d);
   return fn(fields)
  }catch(e){d.fail(e.message);return false}
  finally{fields?.finish()}
 }
 // The smoke target must outlive the intervening fire passes. The next
 // accumulation (water or sand) happens only after paint has consumed it.
 static cloud(d,f,records,count){
  return this.run(d,f.W,f.H,pass=>{
   const field=pass.start(f.W,f.H),a=d.reserve(count);
   for(let j=0;j<count;j++){
    const i=j*12;
    a[i]=records[j*4]+.5;a[i+1]=records[j*4+1]+.5;
    a[i+2]=a[i+3]=records[j*4+2];
    a[i+4]=records[j*4+3];a[i+5]=a[i+6]=a[i+7]=0;
    a[i+8]=0
   }
   d.submit(count);d.stats.smoke=count;
   return field
  })
 }
}
FieldPass.quad=`#version 300 es
layout(location=0) in vec4 box;
layout(location=1) in vec4 attr;
layout(location=2) in vec4 meta;
layout(location=3) in vec2 corner;
uniform vec2 size;
flat out vec4 paint;
flat out vec4 info;
flat out vec4 bounds;
void main(){
 vec2 pos=box.xy+(2.*corner-1.)*box.zw;
 gl_Position=vec4(2.*pos/size-1.,0.,1.);
 paint=attr;info=meta;bounds=box;
}`;
FieldPass.splat=`#version 300 es
precision highp float;
flat in vec4 bounds;
flat in vec4 paint;
flat in vec4 info;
out vec4 color;
void main(){
 vec2 p=(gl_FragCoord.xy-bounds.xy)/bounds.zw;
 float f=max(0.,1.-dot(p,p));
 color=paint*(info.x>0.?f*f*f:f*f);
}`;
FieldPass.screen=`#version 300 es
layout(location=3) in vec2 corner;
uniform vec2 size;
out vec2 pos;
void main(){
 pos=corner*size;
 gl_Position=vec4(2.*corner.x-1.,1.-2.*corner.y,0.,1.);
}`;
FieldPass.wash=`#version 300 es
precision highp float;
uniform highp sampler2D field,density;
uniform vec4 transform;
uniform vec3 dim;
in vec2 pos;
out vec4 color;
void main(){
 vec4 patchColor=texelFetch(field,ivec2(pos),0);
 vec2 p=floor((floor(pos)+transform.xy)*dim.z-transform.zw+.5);
 color=vec4(0.);
 if(patchColor.a<=0.||any(lessThan(p,vec2(0.)))||any(greaterThanEqual(p,dim.xy)))return;
 float d=texelFetch(density,ivec2(p),0).r;
 float a=round(102.*clamp(d-1.,0.,1.)*patchColor.a/(1.45+patchColor.a))/255.;
 color=vec4(round(patchColor.rgb/patchColor.a)*a/255.,a);
}`;

// Identical signed tone and unsigned coverage words to sand.wat. Cache
// the actual deterministic disk footprints, including damp and flying
// patterns. A full table is submitted before the next page is reused.
class GrainPass {
 constructor(pass){
  this.p=pass;this.d=pass.d;this.g=pass.g;
  this.accumulate=this.d.program(FieldPass.quad,GrainPass.stamp);
  this.paint=this.d.program(FieldPass.screen,GrainPass.shade);
  this.side=Math.min(1024,this.d.max);
  const g=this.g;
  g.useProgram(this.paint.p);
  for(const name of ['seal','origin','thermal','heatBox'])this[name]=g.getUniformLocation(this.paint.p,name);
  g.uniform1i(g.getUniformLocation(this.paint.p,'ramp'),1);
  g.uniform1i(g.getUniformLocation(this.paint.p,'heat'),2);
  g.useProgram(this.accumulate.p);
  g.uniform1i(g.getUniformLocation(this.accumulate.p,'disks'),1);
  this.reset()
 }
 reset(){
  this.x=this.y=this.row=0;
  this.entries=new WeakMap()
 }
 add(disk,width){
  const n=disk.span*2+1;
  if(this.x+n>this.side){this.y+=this.row;this.x=this.row=0}
  if(this.y+n>this.side)return;
  const g=this.g;
  if(!this.tmp||this.tmp.length<n*n)this.tmp=new Int32Array(n*n);
  this.tmp.fill(0,0,n*n);
  for(let i=0;i<disk.offsets.length;i++){
   const off=disk.offsets[i],y=Math.round(off/width),x=off-y*width;
   this.tmp[(disk.span+y)*n+disk.span+x]=disk.values[i]
  }
  g.texSubImage2D(g.TEXTURE_2D,0,this.x,this.y,n,n,g.RED_INTEGER,g.INT,this.tmp);
  if(this.d.probe155)this.d.probe155.row.bytes+=n*n*4;
  const record={x:this.x,y:this.y};
  this.entries.set(disk,record);this.x+=n;this.row=Math.max(this.row,n);
  return record
 }
 render(layer,grains,l,t,r,b,glowRamp){
  const g=this.g,d=this.d,p=this.p;
  for(const {disk} of grains)if(disk.span*2+1>Math.min(this.side,layer.w))return false;
  const w=r-l,h=b-t;
  p.start(w,h,this.accumulate);
  p.texture('disks',1,this.side,this.side,g.R32I);
  const data=d.reserve(grains.length);
  let i=0;
  for(const {disk,x,y} of grains){
   let src=this.entries.get(disk)||this.add(disk,layer.w);
   if(!src){
    if(i)d.submit(i/12);
    i=0;this.reset();src=this.add(disk,layer.w)
   }
   const radius=disk.span+.5;
   data[i++]=x-l+.5;data[i++]=y-t+.5;data[i++]=radius;data[i++]=radius;
   data[i++]=src.x;data[i++]=src.y;i+=6
  }
  if(i)d.submit(i/12);
  p.texture('ramp',1,256,2,g.RGBA8);
  if(this.lastRamp!==layer.ramp){
   for(const [j,colors] of [layer.ramp,glowRamp].entries()){
    g.texSubImage2D(g.TEXTURE_2D,0,0,j,256,1,g.RGBA,g.UNSIGNED_BYTE,new Uint8Array(colors.buffer,colors.byteOffset,1024));
    if(d.probe155)d.probe155.row.bytes+=1024
   }
   this.lastRamp=layer.ramp
  }
  const heat=layer.heat?.active?layer.heat:null;
  const cols=heat?heat.cols:1,rows=heat?Math.floor(heat.sum.length/cols):1;
  if(cols>d.max||rows>d.max)return false;
  p.texture('heat',2,cols,rows,g.R32F);
  g.useProgram(this.paint.p);
  g.uniform1i(this.seal,layer.seal);
  g.uniform3i(this.origin,l,t,layer.h);
  g.uniform1f(this.thermal,heat?heat.step:0);
  if(heat){
   g.texSubImage2D(g.TEXTURE_2D,0,0,0,cols,rows,g.RED,g.FLOAT,heat.sum);
   if(d.probe155)d.probe155.row.bytes+=cols*rows*4;
   g.uniform4i(this.heatBox,heat.l,heat.t,heat.r,heat.d)
  }
  p.display(this.paint,w,h);
  const ctx=layer.ctx;
  ctx.save();
  try{
   ctx.globalCompositeOperation='copy';
   {const cpu157=globalThis.paint157;cpu157?.push('copy');ctx.drawImage(d.canvas,0,0,w,h,l,t,w,h);cpu157?.pop();d.copied(w,h)}
  }finally{ctx.restore()}
  d.stats.fields=(d.stats.fields||0)+grains.length;
  return true
 }
}
GrainPass.stamp=`#version 300 es
precision highp float;
precision highp int;
uniform highp isampler2D disks;
flat in vec4 paint;
flat in vec4 bounds;
out vec4 color;
void main(){
 ivec2 uv=ivec2(paint.xy+gl_FragCoord.xy-bounds.xy+bounds.zw);
 int word=texelFetch(disks,uv,0).r;
 color=vec4(float(word&65535),float(word>>16),0.,0.);
}`;
GrainPass.shade=`#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D field,ramp,heat;
uniform vec2 size;
uniform ivec3 origin;
uniform ivec4 heatBox;
uniform int seal;
uniform float thermal;
in vec2 pos;
out vec4 color;
float coverage(ivec2 p){
 if(p.y<0||p.y>=int(size.y))return 0.;
 return mod(texelFetch(field,p,0).r,65536.);
}
void main(){
 ivec2 p=ivec2(pos),xy=p+origin.xy;
 vec2 raw=texelFetch(field,p,0).rg;
 int cover=int(raw.x)&65535;
 int tone=(int(raw.y)+(int(raw.x)>>16))<<16>>16;
 int light=48;bool closeAbove=false;
 for(int y=1;y<=16;y++){
  if(coverage(p-ivec2(0,y))>=42.){light-=3;if(y<=seal)closeAbove=true;}
 }
 bool below=xy.y+seal>=origin.z?cover>0:coverage(p+ivec2(0,seal))>=54.;
 float alpha=cover>=68||(closeAbove&&light<=24&&below)?1.:float(max(0,cover-36)*8)/255.;
 vec3 rgb=round(texelFetch(ramp,ivec2(clamp(173+tone,0,255),0),0).rgb*255.);
 if(thermal>0.&&all(greaterThanEqual(xy,heatBox.xy))&&all(lessThan(xy,heatBox.zw))){
  vec2 u=vec2(xy)/thermal,f=fract(u);ivec2 k=ivec2(u)+2;
  float v=mix(mix(texelFetch(heat,k,0).r,texelFetch(heat,k+ivec2(1,0),0).r,f.x),
              mix(texelFetch(heat,k+ivec2(0,1),0).r,texelFetch(heat,k+ivec2(1),0).r,f.x),f.y);
  if(v>.012){
   vec3 tint=round(texelFetch(ramp,ivec2(min(255,int(floor(v*255.+.5))),1),0).rgb*255.);
   rgb=trunc(mix(rgb,tint+(rgb.g-142.)*.24,min(.91,(v-.012)*2.1)));
  }
 }
 color=vec4(rgb*alpha/255.,alpha);
}`;

