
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
  this.max=Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
  this.highW=this.highH=this.underused=0;
  this.configure(new URLSearchParams(location.search).get('gpu'));
  this.pages=new WeakMap();
  this.entries=[];this.faces=[];this.tiles=new Map();this.jobs=[];this.jobPool=[];this.projected=[];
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
 configure(option){
  const flags=new Set((option||'').split(','));
  const test=k=>flags.has('all')||flags.has(k);
  // A/B control for the pre-batching renderer. Independent of hot/solids.
  this.multi=!flags.has('single');
  this.stage=!flags.has('direct');
  this.tight=!flags.has('square');
  // The comparison runs cut traffic dramatically but didn't show a
  // repeatable frame-time win for the CPU diff on the software driver.
  this.sparse=test('sparse')&&!flags.has('full');
  this.fx=test('fx');this.shadows=false;
  this.projectGL=test('project');this.hot=test('hot');this.solids=test('solids');
  this.vapour=test('smoke');this.fields=test('fields')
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
  this.probe155?.timer.open();
  this.highW=Math.max(w,this.highW);this.highH=Math.max(h,this.highH);
  if(w>c.width||h>c.height){
   // Setting even an unchanged dimension can discard the drawing buffer.
   const unit=this.multi?32:128;
   if(w>c.width)c.width=Math.min(this.max,Math.ceil(w/unit)*unit);
   if(h>c.height)c.height=Math.min(this.max,Math.ceil(h/unit)*unit);
   this.check();
   if(g.drawingBufferWidth!==c.width||g.drawingBufferHeight!==c.height)throw Error('Размер буфера WebGL 2')
  }
  g.viewport(0,c.height-h,w,h);g.scissor(0,c.height-h,w,h);
  g.clear(g.COLOR_BUFFER_BIT);
  g.useProgram(program.p);g.uniform2f(program.size,w,h);this.current=program;
  return true
 }
 submit(n,offset=0){
  const g=this.gl;
  if(!(this.allocated>=n)){
   this.allocated=this.data.length/12;
   g.bufferData(g.ARRAY_BUFFER,this.data.byteLength,g.DYNAMIC_DRAW)
  }
  g.bufferSubData(g.ARRAY_BUFFER,0,this.data,offset,12*n);
  g.drawArraysInstanced(g.TRIANGLE_STRIP,0,4,n);
  if(this.probe155)this.probe155.row.calls++;
  if(!this.current.checked){this.check();this.current.checked=true}
 }
 // Source pixels, in device units. Count the glow staging copy separately
 // from its 2D deliveries, even when both refer to the same body.
 copied(w,h,fromGL=true){
  const p=this.probe155?.row;
  if(!p)return;
  p.copies++;p.copyPixels+=w*h;
  if(fromGL){p.glCopies++;p.glPixels+=w*h}
 }
 blit(c,x,y,w,h,u=0,v=0,image=this.canvas){
  this.probe155?.timer.close();
  if(this.gl.isContextLost())throw Error('Потерян контекст WebGL 2');
  const rect=this.damage;
  if(rect){
   const dx=Math.max(0,rect.l-x),dy=Math.max(0,rect.t-y);
   w=Math.min(w,rect.r-x)-dx;h=Math.min(h,rect.d-y)-dy;
   if(w<=0||h<=0)return;
   x+=dx;y+=dy;u+=dx;v+=dy
  }
  const row=this.probe155?.row;
  if(row&&image!==this.sheet)row.glBox=(row.glBox||0)+w*h;
  const boxes=rect&&image===this.canvas?rect.split(x,y,w,h):null;
  const cpu=globalThis.paint157;
  c.save();cpu?.push('copy');
  try{
   c.resetTransform();c.globalAlpha=1;
   if(boxes){
    for(let i=0;i<8;i+=4){
     const l=boxes[i],t=boxes[i+1],a=boxes[i+2],b=boxes[i+3];
     c.drawImage(image,u+l-x,v+t-y,a,b,l,t,a,b);this.copied(a,b,true)
    }
   }else{
    c.drawImage(image,u,v,w,h,x,y,w,h);this.copied(w,h,image!==this.sheet)
   }
  }finally{cpu?.pop();c.restore()}
 }
 // The v146 stamp already contains the grain, border and baked cracks.
 // Tickets change on every paint, even if a slot is reused in place.
 upload(w,h){
  if(this.probe155){this.probe155.row.bytes+=4*w*h;this.probe155.row.uploads++}
 }
 bind(page){
  const p=this.probe155?.row;
  if(p){
   p.pageBinds++;
   if(this.lastPage&&this.lastPage!==page)p.pageSwitches++;
   this.lastPage=page
  }
  const g=this.gl;
  if(page.device&&page.device!==this)page.device.releasePage(page);
  page.device=this;page.uploaded=page.used;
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
   const slots=page.regions;
   let dirty=0,count=0,l=Infinity,r=0,t0=Infinity,b=0;
   if(t.version>=0&&slots&&!this.fullPages){
    for(const rect of slots)if(rect.version>t.version){
     dirty+=rect.w*rect.h;count++;
     l=Math.min(l,rect.x);r=Math.max(r,rect.x+rect.w);
     t0=Math.min(t0,rect.y);b=Math.max(b,rect.y+rect.h)
    }
   }
   let partial=dirty>0&&dirty*3<page.canvas.width*page.canvas.height;
   if(partial){
    try{
     // Import nearby cuts together. Each canvas source import can force
     // a raster flush even when the changed slot is tiny.
     const batch=count>1&&(r-l)*(b-t0)<dirty+65536*(count-1);
     if(batch){
      g.pixelStorei(g.UNPACK_SKIP_PIXELS,l);g.pixelStorei(g.UNPACK_SKIP_ROWS,t0);
      g.texSubImage2D(g.TEXTURE_2D,0,l,t0,r-l,b-t0,g.RGBA,g.UNSIGNED_BYTE,page.canvas);
      this.upload(r-l,b-t0)
     }else for(const rect of slots)if(rect.version>t.version){
      const {x,y,w,h}=rect;
      g.pixelStorei(g.UNPACK_SKIP_PIXELS,x);g.pixelStorei(g.UNPACK_SKIP_ROWS,y);
      g.texSubImage2D(g.TEXTURE_2D,0,x,y,w,h,g.RGBA,g.UNSIGNED_BYTE,page.canvas);
      this.upload(w,h)
     }
     if(!this.partialVerified){
      if(g.getError()!==g.NO_ERROR)partial=false;
      else this.partialVerified=true
     }
    }catch{partial=false}
    finally{
     g.pixelStorei(g.UNPACK_SKIP_PIXELS,0);g.pixelStorei(g.UNPACK_SKIP_ROWS,0)
    }
    if(!partial)this.fullPages=true
   }
   if(!partial){
    if(t.version<0){
     g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,page.canvas);
     this.check()
    }else g.texSubImage2D(g.TEXTURE_2D,0,0,0,g.RGBA,g.UNSIGNED_BYTE,page.canvas);
    this.upload(page.canvas.width,page.canvas.height)
   }
   t.version=page.version
  }
 }
 finishFace(c,body,time,draw){
  if(!this.faces.length||this.failed||this.faces[this.faces.length-1].body!==body)return false;
  if(!this.hot&&!(this.multi&&body.label==='wood'&&body.art.damp?.size))return false;
  try{
   this.surfaces??=new SurfaceBatch(this);
   return this.surfaces.overlay(c,body,time,draw)
  }catch(e){this.fail(e.message);return false}
 }
 block(c,entry,body,half){
  const image=entry.image;
  const page=entry.page??={canvas:image,version:1};
  page.used=entry.used;
  const item={canvas:image,x:0,y:0,sw:image.width,sh:image.height,
   u:-half,v:-half,dw:half*2,dh:half*2,tx:0,ty:0,tw:1024,th:1024};
  this.enqueue(c,item,page,body)
 }
 enqueue(c,item,page,body,m=c.getTransform()){
  const q=this.faces;
  if(q.length&&q[q.length-1].page!==page){
   if(this.probe155)this.probe155.row.pageBreaks++;
   if(!this.multi&&!this.hot&&!this.solids)this.flush(c);
   else this.mixedPages=true
  }
  const a=this.entries[q.length]??={};
  a.m=m;a.item=item;a.page=page;a.body=body;a.overlay=null;
  q.push(a)
 }
 flush(c){
  const q=this.faces;
  if(!q.length)return;
  const size=q.length;
  try{this.submitFaces(c,q)}
  finally{
   for(let i=0;i<size;i++){
    const a=this.entries[i];a.m=a.item=a.page=a.body=a.overlay=null
   }
   q.length=0
  }
 }
 submitFaces(c,q){
  const multi=this.mixedPages;
  this.mixedPages=false;
  const cpu=globalThis.paint157;cpu?.push('gl');
  try{
   if(!this.failed){
    if(multi||this.hot||this.solids||this.surfaces?.right){
     this.surfaces??=new SurfaceBatch(this);
     if(this.surfaces.draw(c,q))return
    }else if(this.batch(c,q))return
   }
  }catch(e){this.fail(e.message)}
  finally{this.surfaces?.reset();cpu?.pop()}
  // A lost context, an oversized target or an unsupported texture can
  // always be replayed from the same stamps in the original order.
  c.save();c.globalAlpha=1;
  for(const {m,item:p,overlay:o} of q){
   c.setTransform(m.a,m.b,m.c,m.d,m.e,m.f);
   {const cpu157=globalThis.paint157;cpu157?.push('copy');c.drawImage(p.canvas,p.x,p.y,p.sw,p.sh,p.u,p.v,p.dw,p.dh);cpu157?.pop()}
   if(o){c.resetTransform();{const cpu157=globalThis.paint157;cpu157?.push('copy');c.drawImage(this.surfaces.sheet,o.u,o.v,o.w,o.h,o.l,o.t,o.w,o.h);cpu157?.pop()}}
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
   a[i++]=p.tx;a[i++]=p.ty;a[i++]=p.tw;a[i++]=p.th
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
   this.probe155?.faces(q);this.batched+=q.length
  }
  q.length=0;
  return true
 }
 // The original pigment image and the set of glowing marks are built
 // once per hot body. Place their *projected* extents side by side, so
 // overlapping shards cannot paint into a neighbour's clip. Sorting only
 // affects placement in scratch space, never order on the world canvas.
 prepare(c,bodies,filled,shapes,early=false,skip=null){
  this.materialHits=this.batched=this.marks=0;this.tiles.clear();
  this.lastPage=null;
  // Include all passes, including fire after end(). Shrink only after a
  // sustained fall in demand. Never resize while a snapshot is in use.
  const a=this.canvas;
  if(this.multi&&this.highW*this.highH*3<a.width*a.height){
   if(++this.underused>=90){
    const w=Math.min(a.width,Math.max(64,Math.ceil(this.highW/32)*32));
    const h=Math.min(a.height,Math.max(64,Math.ceil(this.highH/32)*32));
    if(w<a.width)a.width=w;
    if(h<a.height)a.height=h;
    this.underused=0
   }
  }else this.underused=0;
  this.highW=this.highH=0;
  if(this.failed||c.globalAlpha!==1||c.globalCompositeOperation!=='source-over')return;
  const view=c.getTransform();
  if(view.a!==view.d||view.b||view.c||view.a<=0)return;
  const jobs=this.jobs;
  let capacity=0;
  for(const body of bodies){
   if(skip?.has(body))continue;
   const o=body.art;
   if((body.label!=='wood'&&body.label!=='coal')||!o.fire||!o.embers?.size||
      o.fade!=null||filled.has(body)||o.relax?.elastic)continue;
   const scale=view.a*o.s/shapes.N;
   if(scale<.6||scale>32)continue;
   const cpu=globalThis.paint157;
   cpu?.push('heat');const heat=shapes.prepareGlow(body,this);cpu?.pop();
   if(!heat?.marks?.length)continue;
   capacity+=heat.marks.length;
   const job=this.jobPool[jobs.length]??={};
   job.body=body;job.heat=heat;job.scale=scale;
   jobs.push(job)
  }
  if(!capacity)return;
  this.reserve(capacity);
  const tiles=this.projected;
  let n=0,area=0,widest=0;
  for(const job of jobs){
   job.id=tiles.length;
   const count=this.project(c,view,job,n);
   if(!count)continue;
   job.first=n;job.count=count;n+=count;tiles.push(job);
   area+=job.w*job.h;widest=Math.max(widest,job.w)
  }
  if(!n)return;
  tiles.sort((a,b)=>b.h-a.h);
  const width=Math.min(this.max,Math.max(widest,Math.ceil(Math.sqrt(area*1.6))));
  let x=0,y=0,row=0,usedWidth=0;
  for(const tile of tiles){
   if(x+tile.w>width){y+=row;x=0;row=0}
   tile.u=x;tile.v=y;x+=tile.w;row=Math.max(row,tile.h);usedWidth=Math.max(usedWidth,x);
   if(this.projectGL)continue;
   const end=(tile.first+tile.count)*12;
   for(let i=tile.first*12;i<end;i+=12){
    this.data[i]+=tile.u-tile.l;this.data[i+1]+=tile.v-tile.t
   }
  }
  // With unusually large projections use the original vector path.
  // Never rescale the atlas or drop marks to fit a hardware limit.
  try{
   if(widest>width||y+row>this.max)return;
   const prog=this.projectGL?(this.localProgram??=this.program(WoodGL.localVertex,WoodGL.fibreFragment)):this.fibreProgram;
   if(!this.begin(prog,width,y+row))return;
   const gl=this.gl;
   prog.tight??=gl.getUniformLocation(prog.p,'tight');
   gl.uniform1i(prog.tight,this.tight?1:0);
   if(this.projectGL)this.poses(tiles);
   this.submit(n);
   if(this.probe155){
    if(this.projectGL)this.probe155.row.usedMask|=2;
    this.probe155.timer.close()
   }
   // One WebGL source import for the entire sheet. Keep integer device
   // coordinates and the original per-body even-odd clips on the receiver.
   // Import only occupied columns. Keep one Canvas import for many
   // receivers. gpu=direct remains available for driver comparisons.
   if(this.stage&&(tiles.length>1||early)){
    const sheet=this.sheet??=new OffscreenCanvas(usedWidth,y+row);
    if(sheet.width<usedWidth)sheet.width=Math.ceil(usedWidth/64)*64;
    if(sheet.height<y+row)sheet.height=Math.ceil((y+row)/64)*64;
    const g=sheet.getContext('2d');
    if(g){
     g.globalCompositeOperation='copy';
     {const cpu157=globalThis.paint157;cpu157?.push('copy');g.drawImage(this.canvas,0,0,usedWidth,y+row,0,0,usedWidth,y+row);cpu157?.pop();this.copied(usedWidth,y+row)};
     this.snapshot=sheet
    }else if(early)this.snapshot=this.canvas.transferToImageBitmap()
   }
   for(const tile of tiles)this.tiles.set(tile.body,tile)
  }catch(e){this.fail(e.message)}
 }
 poses(tiles){
  const g=this.gl,w=256,h=Math.ceil(tiles.length/w);
  if(!this.poseTex){
   this.poseTex=g.createTexture();
   g.bindTexture(g.TEXTURE_2D,this.poseTex);
   g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.NEAREST);
   g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.NEAREST)
  }else g.bindTexture(g.TEXTURE_2D,this.poseTex);
  if(!this.transforms||this.transforms.length<4*w*h){
   this.transforms=new Float32Array(4*w*h);
   g.texImage2D(g.TEXTURE_2D,0,g.RGBA32F,w,h,0,g.RGBA,g.FLOAT,null)
  }
  const p=this.transforms;
  for(const tile of tiles){
   const i=4*tile.id;
   p[i]=tile.x+tile.u-tile.l;p[i+1]=tile.y+tile.v-tile.t;p[i+2]=tile.a;p[i+3]=tile.b
  }
  // These are affine coefficients, not RGBA image samples.
  g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
  try{g.texSubImage2D(g.TEXTURE_2D,0,0,0,w,h,g.RGBA,g.FLOAT,this.transforms);
   if(this.probe155)this.probe155.row.bytes+=w*h*16
  }
  finally{g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true)}
 }
 project(c,view,job,start){
  const {scale,body,heat:{co,si,marks,m}}=job;
  const a=scale*Math.cos(body.angle),b=scale*Math.sin(body.angle);
  const e=view.a*body.position.x+view.e,f=view.d*body.position.y+view.f;
  if(this.projectGL){
   job.x=e;job.y=f;job.a=a;job.b=b;
   let u0=Infinity,v0=Infinity,u1=-Infinity,v1=-Infinity,marg=0,n=0;
   const data=this.data;
   for(const p of marks){
    if(!p.dark&&!p.strength)continue;
    const u=p.localX157,v=p.localY157;
    const radius=scale*p.radius157+1;
    marg=Math.max(marg,radius);u0=Math.min(u0,u);v0=Math.min(v0,v);u1=Math.max(u1,u);v1=Math.max(v1,v);
    let i=12*(start+n++);
    data[i++]=u;data[i++]=v;data[i++]=co;data[i++]=si;
    data[i++]=scale;data[i++]=radius;data[i++]=p.span||0;data[i++]=p.bend||0;
    data[i++]=p.dark?p.z:-1;data[i++]=p.strength;data[i++]=p.kind;data[i]=job.id
   }
   if(!n)return 0;
   const x=e+a*(u0+u1)/2-b*(v0+v1)/2,y=f+b*(u0+u1)/2+a*(v0+v1)/2;
   const dx=Math.abs(a)*(u1-u0)/2+Math.abs(b)*(v1-v0)/2+marg+1;
   const dy=Math.abs(b)*(u1-u0)/2+Math.abs(a)*(v1-v0)/2+marg+1;
   if(x+dx<0||y+dy<0||x-dx>c.canvas.width||y-dy>c.canvas.height)return 0;
   job.l=Math.floor(x-dx);job.t=Math.floor(y-dy);job.w=Math.ceil(x+dx)-job.l;job.h=Math.ceil(y+dy)-job.t;
   return n
  }
  const axisX=(a*co-b*si)/scale,axisY=(b*co+a*si)/scale;
  const data=this.data;
  let l=Infinity,t=Infinity,r=-Infinity,bottom=-Infinity,n=0;
  for(const p of marks){
   if(!p.dark&&!p.strength)continue;
   const u=p.localX157,v=p.localY157;
   const x=a*u-b*v+e,y=b*u+a*v+f;
   const radius=scale*p.radius157+1;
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
  {const cpu157=globalThis.paint157;cpu157?.push('copy');c.drawImage(heat.layer,m.left-m.cx,m.top-m.cy,m.right-m.left,m.bottom-m.top);cpu157?.pop()};
  try{
   this.blit(c,l+(this.shiftX||0),t+(this.shiftY||0),w,h,u,v,this.snapshot||this.canvas);
   this.probe155?.piece(body);this.marks+=tile.count
  }catch(e){
   this.fail(e.message);heat.replay(c)
  }
  return true
 }
 releasePage(page){
  const t=this.pages.get(page);
  if(t){this.gl.deleteTexture(t.texture);this.pages.delete(page)}
  if(this.lastPage===page)this.lastPage=null;
  page.device=null
 }
 releaseScene(){
  // Art releases live pages and block sprites before clearing the scene.
  this.end();this.faces.length=this.entries.length=this.jobPool.length=0;
  const g=this.gl;
  this.pages=new WeakMap();
  if(this.poseTex){g.deleteTexture(this.poseTex);this.poseTex=null}
  this.transforms=null;
  const fields=this.fieldsGL;
  if(fields){
   // Detach attachments before deleting the field textures. The same
   // shader programs can be reused by the next scene.
   g.bindFramebuffer(g.FRAMEBUFFER,fields.fb);
   g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,null,0);
   g.bindFramebuffer(g.FRAMEBUFFER,null);
   for(const a of fields.textures.values())g.deleteTexture(a.tex);
   fields.textures.clear();
   if(fields.grain){fields.grain.reset();fields.grain.lastRamp=fields.grain.tmp=null}
  }
  if(this.sheet){this.sheet.width=this.sheet.height=1;this.sheet=null}
  if(this.surfaces)this.surfaces.reset();
  if(this.effects)this.effects.a=null;
  this.data=new Float32Array(12*256);this.allocated=256;
  g.bindBuffer(g.ARRAY_BUFFER,this.buffer);g.bufferData(g.ARRAY_BUFFER,this.data.byteLength,g.DYNAMIC_DRAW);
  this.lastPage=null;this.highW=this.highH=this.underused=0;
  this.canvas.width=this.canvas.height=1
 }
 end(){
  for(const job of this.jobs)job.heat=job.body=null;
  this.jobs.length=this.projected.length=0;
  this.tiles.clear();
  this.snapshot?.close?.();this.snapshot=null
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
uniform bool tight;
out vec2 point;
flat out vec4 geometry;
flat out vec3 pigment;
flat out vec2 axis;
void main(){
 vec2 center=pose.xy;
 axis=pose.zw;
 // Conservative extents. Cubic transverse control points are -b,+b,
 // hence max |y| = sqrt(3)/6 * |b|. Include the two pens, the pore
 // and every AA sample, intersecting with the original square.
 vec2 bounds=vec2(shape.y);
 if(tight){
  vec2 extent=ink.x>=0.?shape.x*vec2(.31,.17)+1.2:vec2(0.);
  if(ink.y>0.)extent=max(extent,(vec2(max(.47,shape.z),.289*abs(shape.w))+.175)*shape.x+.55);
  vec2 dir=abs(axis);
  bounds=min(bounds,dir*extent.x+dir.yx*extent.y);
 }
 vec2 offset=(2.*corner-1.)*bounds;
 point=offset;
 geometry=shape;
 pigment=ink.xyz;
 gl_Position=vec4((2.*(center+offset)/size-1.)*vec2(1.,-1.),0.,1.);
}`;
WoodGL.localVertex=WoodGL.fibreVertex
 .replace('uniform bool tight;', 'uniform bool tight; uniform highp sampler2D poses;')
 .replace('vec2 center=pose.xy;\n axis=pose.zw;',`int idx=int(ink.w);
 vec4 m=texelFetch(poses,ivec2(idx&255,idx>>8),0);
 mat2 transform=mat2(m.z,m.w,-m.w,m.z);
 vec2 center=m.xy+transform*pose.xy;
 axis=transform*pose.zw/shape.x;`);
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
 if(z>=0.&&all(lessThanEqual(abs(p),s*vec2(.31,.17)+1.2))){
  vec2 radii=s*vec2(.18+.13*z,.09+.08*z);
  float mask=0.;
  for(int j=0;j<4;j++)for(int i=0;i<4;i++){
   vec2 q=(p+basis*((vec2(i,j)-1.5)*.25))/radii;
   mask+=clamp(.5+(1.-length(q))*min(radii.x,radii.y)*4.,0.,1.);
  }
  result=over(result,vec3(16,14,25),.66*mask/16.);
 }
 if(pigment.y>0.&&abs(p.y)<=(.289*abs(geometry.w)+.175)*s+.55){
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

