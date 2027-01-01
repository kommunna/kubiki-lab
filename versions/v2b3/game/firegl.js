
'use strict';
// v147.2. The visual plume is independent of the thermal solver. World-space
// field coordinates start at the top left. Only the final display pass flips Y.
// Unsigned render targets store float32 bit patterns without quantisation or
// a dependency on floating-point framebuffer extensions.
class FireGL {
 constructor(device,f,tables){
  this.device=device;this.g=device.gl;
  const g=this.g,{W,H,tw,th,nx,ny}=f;
  this.textures=[];this.targets=[];
  this.grid=new Float32Array(nx*ny*4);
  if(W*2>device.max||H*2>device.max)throw Error('Размер поля огня превышает размер буфера WebGL 2');
  try{
   this.enter();
   this.programs=device.firePrograms??=this.compile();
   this.table=device.fireTables??=this.makeTables(tables);
   this.field=this.texture(W,H,g.RGBA32UI,true);
   this.spare=this.texture(W,H,g.RGBA32UI,true);
   this.tiles=this.texture(tw,th,g.R8UI,true);
   this.work=this.texture(tw,th,g.RG8UI,true);
   this.fed=this.texture(tw,th,g.R8UI);
   this.burn=this.texture(W,H,g.R32F);
   this.skin=this.texture(W,H,g.R32F);
   this.cloud=this.texture(W,H,g.R32F);
   this.mask=this.texture(W,H,g.R8UI);
   this.flow=this.texture(nx,ny,g.RGBA32F);
   const data=new Uint32Array(4*W*H),floats=new Float32Array(data.buffer);
   for(let i=0;i<W*H;i++){
    floats[4*i]=f.prev[i];floats[4*i+1]=f.light[i]
   }
   this.upload(this.field,data);this.upload(this.tiles,f.live);
   device.check()
  }catch(e){this.dispose();throw e}
  finally{this.leave()}
 }
 enter(){
  this.device.probe155?.timer.open();
  const g=this.g;
  g.activeTexture(g.TEXTURE0);
  g.pixelStorei(g.UNPACK_ALIGNMENT,1);
  g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
  g.disable(g.BLEND);g.disable(g.SCISSOR_TEST);
  if(!this.device.fireVAO){
   const vao=this.device.fireVAO=g.createVertexArray();
   g.bindVertexArray(vao);g.bindBuffer(g.ARRAY_BUFFER,this.device.quad);
   g.enableVertexAttribArray(3);g.vertexAttribPointer(3,2,g.FLOAT,false,0,0);
   g.bindBuffer(g.ARRAY_BUFFER,this.device.buffer)
  }else g.bindVertexArray(this.device.fireVAO)
 }
 leave(){
  const g=this.g;
  g.bindFramebuffer(g.FRAMEBUFFER,null);
  g.bindVertexArray(null);g.activeTexture(g.TEXTURE0);
  g.pixelStorei(g.UNPACK_ALIGNMENT,4);
  g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  g.enable(g.BLEND);g.enable(g.SCISSOR_TEST);
  this.device.probe155?.timer.close()
 }
 compile(){
  const g=this.g;
  function link(device,src,samplers,uniforms=[]){
   const prog=device.program(FireGL.vertex,src);
   g.useProgram(prog.p);
   samplers.forEach((name,i)=>g.uniform1i(g.getUniformLocation(prog.p,name),i));
   for(const name of uniforms)prog[name]=g.getUniformLocation(prog.p,name);
   return prog
  }
  return {
   grow:link(this.device,FireGL.grow,['liveTiles','fedTiles'],['pad']),
   move:link(this.device,FireGL.move,['lastField','workTiles','burnMap','skinMap','wallMap',
    'smokeMap','currents','noiseMap','sineMap'],['motion','params','gravity','timePhase','waves','profile','smoke']),
   reduce:link(this.device,FireGL.reduce,['newField']),
   paint:link(this.device,FireGL.paint,['newField','palette'],['edge'])
  }
 }
 texture(w,h,format,target=false){
  const g=this.g,tex=g.createTexture();
  this.textures.push(tex);
  g.bindTexture(g.TEXTURE_2D,tex);
  g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.NEAREST);
  g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.NEAREST);
  g.texStorage2D(g.TEXTURE_2D,1,format,w,h);
  const a={w,h,tex,format};
  if(target){
   a.fb=g.createFramebuffer();this.targets.push(a.fb);
   g.bindFramebuffer(g.FRAMEBUFFER,a.fb);
   g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,tex,0);
   if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw Error('Формат поля огня не поддерживается')
  }
  return a
 }
 // Last *uploaded* values, including the zeros left behind by a moving
 // source. No hashing, float epsilon, readback or per-frame slice/copy.
 update(a,data){
  if(!this.device.sparse){
   a.previous=null;return this.upload(a,data)
  }
  // A full upload with tracking disabled leaves unknown old contents.
  if(a.previous===null){a.previous=data.slice();return this.upload(a,data)}
  if(this.device.probe155)this.device.probe155.row.usedMask|=128;
  const stride=a===this.flow?4:1,w=a.w*stride;
  const prev=a.previous??=new data.constructor(data.length);
  let l=w,r=0,t=a.h,b=0;
  for(let y=0,k=0;y<a.h;y++,k+=w){
   let i=0;
   while(i<w&&prev[k+i]===data[k+i])i++;
   if(i===w)continue;
   let j=w;
   while(j>i&&prev[k+j-1]===data[k+j-1])j--;
   if(i<l)l=i;if(j>r)r=j;
   if(y<t)t=y;b=y+1
  }
  if(!r)return;
  prev.set(data);
  l=Math.floor(l/stride);r=Math.ceil(r/stride);
  if((b-t)*(r-l)>.68*a.w*a.h)return this.upload(a,data);
  this.upload(a,data,l,t,r-l,b-t,stride)
 }
 upload(a,data,x=0,y=0,w=a.w,h=a.h,stride=1){
  const g=this.g,t=a.format;
  const format=t===g.R32F?g.RED:t===g.R8UI?g.RED_INTEGER:t===g.RGBA32UI?g.RGBA_INTEGER:g.RGBA;
  const type=t===g.R32F||t===g.RGBA32F?g.FLOAT:t===g.RGBA32UI?g.UNSIGNED_INT:g.UNSIGNED_BYTE;
  g.bindTexture(g.TEXTURE_2D,a.tex);
  if(w!==a.w)g.pixelStorei(g.UNPACK_ROW_LENGTH,a.w);
  try{
   g.texSubImage2D(g.TEXTURE_2D,0,x,y,w,h,format,type,data,(x+y*a.w)*stride);
   const bytes=w*h*(format===g.RGBA_INTEGER||format===g.RGBA?4:1)*data.BYTES_PER_ELEMENT;
   if(this.device.stats)this.device.stats.bytes+=bytes;
   if(this.device.probe155)this.device.probe155.row.bytes+=bytes
  }finally{if(w!==a.w)g.pixelStorei(g.UNPACK_ROW_LENGTH,0)}
 }
 makeTables({eddies,fireSine,fireLUT,smokeLUT}){
  const g=this.g,first=this.textures.length;
  const noise=this.texture(128,128,g.R32F),sine=this.texture(1024,1,g.R32F);
  const palette=this.texture(256,2,g.RGBA8);
  const bytes=new Uint8Array(2048);
  bytes.set(new Uint8Array(fireLUT.buffer));bytes.set(new Uint8Array(smokeLUT.buffer),1024);
  this.upload(noise,eddies);this.upload(sine,fireSine);this.upload(palette,bytes);
  this.device.check();
  // These immutable lookup tables belong to the context across resizes.
  this.textures.length=first;
  return {noise,sine,palette}
 }
 pass(prog,to,...sources){
  const g=this.g;
  if(to){
   g.bindFramebuffer(g.FRAMEBUFFER,to.fb);
   g.viewport(0,0,to.w,to.h);g.useProgram(prog.p)
  }
  for(let i=0;i<sources.length;i++){
   g.activeTexture(g.TEXTURE0+i);g.bindTexture(g.TEXTURE_2D,sources[i].tex)
  }
 }
 draw(prog){
  this.g.drawArrays(this.g.TRIANGLE_STRIP,0,4);
  if(this.device.probe155)this.device.probe155.row.calls++;
  if(!prog.checked){this.device.check();prog.checked=true}
 }
 // No waiting for a GPU fence in the animation loop. The tile pass asks
 // whether a wake still exists once emitters stop adding new light.
 expired(){
  const g=this.g,q=this.query;
  if(!q||!g.getQueryParameter(q,g.QUERY_RESULT_AVAILABLE))return false;
  const empty=!g.getQueryParameter(q,g.QUERY_RESULT);
  g.deleteQuery(q);this.query=null;
  return empty
 }
 step(f,dt,smoke,pad,heatGain,drift,plume){
  const g=this.g,{grow,move,reduce}=this.programs;
  const {bx,by,gx,gy,grid,unit,fx,fy,cores,zones,t}=f;
  try{
   this.enter();
   const v=this.grid;
   for(let k=0;k<fx.length;k++){
    const p=cores[zones[k]];
    v[k*4]=fx[k];v[k*4+1]=fy[k];
    v[k*4+2]=p?p.focus:0;v[k*4+3]=p?.w||0
   }
   this.update(this.flow,v);this.update(this.fed,f.fed);
   this.update(this.burn,f.next);this.update(this.skin,f.skin);
   this.update(this.mask,f.mask);
   if(smoke&&!f.cloudGPU)this.update(this.cloud,f.cloud);
   this.pass(grow,this.work,this.tiles,this.fed);
   g.uniform1i(grow.pad,pad);this.draw(grow);
   this.pass(move,this.spare,this.field,this.work,this.burn,this.skin,this.mask,
    f.cloudGPU||this.cloud,this.flow,this.table.noise,this.table.sine);
   g.uniform4f(move.motion,bx,by,dt,drift);
   g.uniform4f(move.params,unit,grid,heatGain,f.slab?.55:1.23);
   g.uniform2f(move.gravity,gx,gy);
   // Wrap periodic terms before converting to float32 during long sessions.
   const T=t*1024;
   g.uniform4f(move.timePhase,T*.00034%128,T*.00245%128,T*.00415%128,T*4.85%1024);
   g.uniform2f(move.waves,T*1.33%1024,T*4.85);
   g.uniform3f(move.profile,plume.lift,plume.cooling,plume.softSides?1:0);
   g.uniform1i(move.smoke,smoke?1:0);
   this.draw(move);
   this.pass(reduce,this.tiles,this.spare);
   g.clearBufferuiv(g.COLOR,0,FireGL.zero);
   const fed=f.fed.includes(1);
   if(fed&&this.query){g.deleteQuery(this.query);this.query=null}
   const probe=!fed&&!this.query;
   if(probe){
    this.query=g.createQuery();g.beginQuery(g.ANY_SAMPLES_PASSED,this.query)
   }
   try{this.draw(reduce)}finally{if(probe)g.endQuery(g.ANY_SAMPLES_PASSED)}
   const old=this.field;this.field=this.spare;this.spare=old;
   f.on=true
  }finally{this.leave()}
 }
 paint(c,f){
  const g=this.g,device=this.device,{paint}=this.programs;
  const w=2*f.W,h=2*f.H,d=f.step*.5;
  try{
   this.enter();
   if(!device.begin(paint,w,h))throw Error('Размер слоя огня не поддерживается');
   this.pass(paint,null,this.field,this.table.palette);
   g.uniform1i(paint.edge,device.canvas.height);
   this.draw(paint);
   if(g.isContextLost())throw Error('Потерян контекст WebGL 2')
  }finally{this.leave()}
  c.save();
  try{
   c.imageSmoothingEnabled=true;c.globalAlpha=1;
   {const cpu157=globalThis.paint157;cpu157?.push('copy');c.drawImage(device.canvas,0,0,w-2,h-2,-1.5*d,-1.5*d,(w-2)*d,(h-2)*d);cpu157?.pop();device.copied(w-2,h-2)}
  }finally{c.restore()}
  device.fireDrawn=true
 }
 // The only readback is a one-off handoff to Canvas or to a resized field.
 // Transfer density as well as heat so a switch on pause retains the smoke.
 restore(f){
  const g=this.g;
  if(g.isContextLost())return false;
  const data=new Uint32Array(4*f.W*f.H),floats=new Float32Array(data.buffer);
  g.bindFramebuffer(g.FRAMEBUFFER,this.field.fb);
  try{
   g.readPixels(0,0,f.W,f.H,g.RGBA_INTEGER,g.UNSIGNED_INT,data);
   this.device.check()
  }finally{g.bindFramebuffer(g.FRAMEBUFFER,null)}
  f.live.fill(0);f.on=false;
  for(let y=0,k=0;y<f.H;y++)for(let x=0;x<f.W;x++,k++){
   f.prev[k]=floats[4*k];f.light[k]=floats[4*k+1];
   if(data[4*k+2]||f.prev[k]||f.light[k]){
    f.live[(y>>2)*f.tw+(x>>2)]=1;f.on=true
   }
  }
  return true
 }
 dispose(){
  const g=this.g;
  if(this.query)g.deleteQuery(this.query);
  for(const fb of this.targets)g.deleteFramebuffer(fb);
  for(const tex of this.textures)g.deleteTexture(tex)
 }
}
FireGL.zero=new Uint32Array(4);
FireGL.vertex=`#version 300 es
layout(location=3) in vec2 corner;
void main(){gl_Position=vec4(corner*2.-1.,0.,1.);}`;
FireGL.grow=`#version 300 es
precision highp float;
precision highp int;
uniform highp usampler2D liveTiles,fedTiles;
uniform int pad;
layout(location=0) out uvec2 flags;
void main(){
 ivec2 ij=ivec2(gl_FragCoord.xy),lo=max(ij-pad,ivec2(0));
 ivec2 hi=min(ij+pad,textureSize(liveTiles,0)-1);
 flags=uvec2(0u,texelFetch(fedTiles,ij,0).r);
 for(int j=lo.y;j<=hi.y;j++)for(int i=lo.x;i<=hi.x;i++){
  if(texelFetch(liveTiles,ivec2(i,j),0).r!=0u){flags.x=1u;return;}
 }
}`;
FireGL.reduce=`#version 300 es
precision highp float;
precision highp int;
uniform highp usampler2D newField;
layout(location=0) out uint alive;
void main(){
 ivec2 lo=ivec2(gl_FragCoord.xy)*4,hi=min(lo+4,textureSize(newField,0));
 for(int y=lo.y;y<hi.y;y++)for(int x=lo.x;x<hi.x;x++){
  if(texelFetch(newField,ivec2(x,y),0).b!=0u){alive=1u;return;}
 }
 discard;
}`;
FireGL.paint=`#version 300 es
precision highp float;
precision highp int;
uniform highp usampler2D newField;
uniform highp sampler2D palette;
uniform int edge;
out vec4 color;
float light(ivec2 p){return uintBitsToFloat(texelFetch(newField,p,0).g);}
void main(){
 ivec2 pixel=ivec2(int(gl_FragCoord.x),edge-1-int(gl_FragCoord.y));
 ivec2 ij=pixel/2;
 if(any(greaterThanEqual(ij,textureSize(newField,0)-1))){color=vec4(0.);return;}
 // Interpolate density first, then apply the same steep colour ramp.
 ivec2 delta=pixel&1;
 float a=light(ij),b=light(ij+ivec2(delta.x,0));
 float c=light(ij+ivec2(0,delta.y)),d=light(ij+delta);
 float v=(a+b+c+d)*.25;
 int i=int(v<0.?min(112.,-216.*v):min(255.,240.*v));
 vec4 ink=texelFetch(palette,ivec2(i,v<0.?1:0),0);
 color=vec4(ink.rgb*ink.a,ink.a);
}`;
FireGL.move=`#version 300 es
precision highp float;
precision highp int;
uniform highp usampler2D lastField,workTiles,wallMap;
uniform highp sampler2D burnMap,skinMap,smokeMap,currents,noiseMap,sineMap;
uniform vec4 motion,params,timePhase;
uniform vec2 gravity,waves;
uniform vec3 profile;
uniform bool smoke;
layout(location=0) out uvec4 state;

float eddy(ivec2 p){return texelFetch(noiseMap,p&127,0).r;}
float swirl(vec2 p){
 ivec2 at=ivec2(floor(p));
 vec2 f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(eddy(at),eddy(at+ivec2(1,0)),f.x),
            mix(eddy(at+ivec2(0,1)),eddy(at+ivec2(1)),f.x),f.y);
}
float sine(int x){return texelFetch(sineMap,ivec2(x&1023,0),0).r;}
float old(ivec2 p){return uintBitsToFloat(texelFetch(lastField,p,0).r);}
vec2 flow(ivec2 p){return texelFetch(currents,p,0).xy;}
float tone(vec2 ij,float skin,float value){
 if(profile.z==0.||value<=.65||skin<=.025||all(equal(gravity,vec2(0.))))return value;
 vec2 core=texelFetch(currents,ivec2(floor(ij/params.y+.5)),0).zw;
 if(core.y==0.)return value;
 float d=((gravity.x*ij.y-gravity.y*ij.x)/params.x-core.x)/(.12+.18*core.y);
 float side=min(1.,d*d)*min(1.,skin*1.4);
 float excess=value-.65;
 return value-side*excess*(1.-1./(1.+3.1*excess));
}
float transport(ivec2 ij,float burn,float contact){
 float unit=params.x,dt=motion.z;
 float d=float(ij.x)*(1024./unit),h=-float(ij.y)*(1024./unit);
 float roll=swirl(vec2(d*.00113+timePhase.x,h*.00112-timePhase.y));
 float wave=swirl(vec2(d*.00207+.82*roll,h*.00193-timePhase.z));
 // JS casts to int towards zero, even when the periodic index is negative.
 float raw=d*2.35+h*1.74+wave*190.;
 float phase=raw-timePhase.w;
 float ripple=sine(int(raw<waves.y?ceil(phase):floor(phase)));
 float fast=sine(int(d*3.16-h*.64+waves.x+roll*204.));
 float speed=profile.x+1.04*roll+.59*fast+.46*ripple+1.59*old(ij)-params.w*contact;
 float bend=(1.28+.58*contact)*wave+1.31*roll+.25*ripple;
 vec2 pos=vec2(ij)/params.y,frac=fract(pos);
 ivec2 q=ivec2(pos);
 vec2 breeze=mix(mix(flow(q),flow(q+ivec2(1,0)),frac.x),
                  mix(flow(q+ivec2(0,1)),flow(q+ivec2(1)),frac.x),frac.y);
 vec2 dv=unit*dt*(motion.xy*speed+vec2(-motion.y,motion.x)*bend+motion.w*vec2(fast,ripple)+breeze);
 // Compare the local displacement before adding the integer cell.
 // A rounded world coordinate can land exactly on the far boundary.
 vec2 p=-dv;
 if(any(lessThanEqual(p,-vec2(ij)))||any(greaterThanEqual(p,vec2(textureSize(lastField,0)-1-ij))))return burn;
 ivec2 m=ij+ivec2(floor(p));
 vec2 uv=fract(p);
 float energy=mix(mix(old(m),old(m+ivec2(1,0)),uv.x),
                  mix(old(m+ivec2(0,1)),old(m+ivec2(1)),uv.x),uv.y);
 if(energy<=.03)return contact>.025?burn*max(.26,params.z):burn;
 float cool=profile.y+.49*wave+.46*fast+.24*roll+.44*energy;
 float support=min(1.,contact*1.18)*(1.-.32*motion.w);
 float value=min(1.23,energy+dt*(support*(cool+1.64*(.28-energy)+2.21*burn+.5*roll+.38*wave)-cool));
 if(value<=burn&&contact<=.025)return burn;
 // Test every crossing of a thin or moving shield, including fast gusts.
 int n=int(ceil(max(abs(dv.x),abs(dv.y))));
 for(int i=1;i<n;i++){
  ivec2 cell=ij+ivec2(floor(-dv*float(i)/float(n)+.5));
  if((texelFetch(wallMap,cell,0).r&1u)!=0u)return burn;
 }
 return value>=burn?value:value+(burn-value)*params.z;
}
void main(){
 state=uvec4(0u);
 ivec2 ij=ivec2(gl_FragCoord.xy);
 if(any(lessThan(ij,ivec2(1)))||any(greaterThanEqual(ij,textureSize(lastField,0)-1)))return;
 uvec2 flags=texelFetch(workTiles,ij/4,0).rg;
 if((flags.x|flags.y)==0u)return;
 uint wall=texelFetch(wallMap,ij,0).r;
 float value=texelFetch(burnMap,ij,0).r;
 if(wall==3u){state=uvec4(0u,floatBitsToUint(value),1u,0u);return;}
 if((wall&1u)==0u){
  float skin=texelFetch(skinMap,ij,0).r;
  if(flags.x!=0u)value=transport(ij,value,min(1.,skin));
  else if(skin>.025)value*=max(.26,params.z);
  if(value>=.031){
   state=uvec4(floatBitsToUint(value),floatBitsToUint(tone(vec2(ij),skin,value)),1u,0u);
   return;
  }
 }
 if(smoke){
  float density=texelFetch(smokeMap,ij,0).r;
  if(density>.005)state=uvec4(0u,floatBitsToUint(-density),1u,0u);
 }
}`;

