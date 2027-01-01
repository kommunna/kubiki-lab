
'use strict';
// Local material frame: x along the longer axis, y across it. The particles
// carry displacement, velocity and plastic rest offsets. No element indices,
// grid springs or per-particle Matter bodies. q is an output for strip skins.
(function(root){
const Fracture=typeof require==="function"?require("./fracture.js"):root.Fracture;
const min=Math.min,max=Math.max,clamp=(x,a,b)=>min(b,max(a,x));
const vec=n=>new Float64Array(n);
function kernel(d){
 if(d>=1)return 0;
 const t=1-d;
 return t*t*t
}
// Precompute compact weights in the reference body, so a folded section
// cannot start sharing particles with its neighbour across a hole.
function weights(c,points,radius,visible){
 const index=[],mass=[],head=[0],s=1/(radius*radius);
 for(const [x,y] of points){
  let sum=0,best=Infinity,id=0;
  for(let i=0;i<c.n;i++){
   const d=(x-c.x[i])**2+(y-c.y[i])**2;
   if(d<best){best=d;id=i}
   if(d*s>=1||visible&&!visible(x,y,c.x[i],c.y[i]))continue;
   const w=kernel(d*s);index.push(i);mass.push(w);sum+=w
  }
  if(sum<1e-8){index.push(id);mass.push(1);sum++}
  for(let k=head.at(-1);k<index.length;k++)mass[k]/=sum;
  head.push(index.length)
 }
 return {id:Uint16Array.from(index),w:Float64Array.from(mass),to:Uint32Array.from(head)}
}
function skin(map,field,out){
 const {id,w,to}=map;
 for(let j=0;j<to.length-1;j++){
  let a=0;
  for(let k=to[j];k<to[j+1];k++)a+=field[id[k]]*w[k];
  out[j]=a
 }
}
// Cache immutable support indices and weights for equal primitives. The
// evolving displacements and history are always private to the body.
const templates=new Map();
function dynamic(r,ref){
 const {n,step,x,y,groups,skin,sum}=ref;
 // Rupture can initialise dozens of clouds on one tick. Keep one
 // allocation per cloud. None of these views overlap or escape to the
 // immutable template. A snapshot copies the same backing store once.
 const count=r.strip?0:skin.to.length-1;
 const data=vec((r.strip?10:12)*n+4*count);
 let offset=0;
 function field(size=n){const i=offset;offset+=size;return data.subarray(i,offset)}
 const c=r.cloud={n,step,x,y,groups,skin,sum,template161:!r.base.rects,sectionScale:ref.sectionScale,
  dx:field(),dy:field(),vx:field(),vy:field(),px:field(),py:field(),hot:field(),
  fx:field(),fy:field(),changed:0,permanent:false,res:field()};
 if(!r.strip){
  c.gauges=ref.gauges;
  c.wasX=field();c.wasY=field();c.u=field(count);c.v=field(count);
  c.lastX=field(count);c.lastY=field(count)
 }
 return r
}
// One ordinary block is 18 material units wide. A larger section needs
// more local strain to start and complete a crack. Thin tabs, strip ends
// and hollow walls must not inherit the full strength of a massive body.
// Sample in rest space once per template, independently of screen zoom.
function sectionScales(c,r,inside){
 if(r.kind!=='iron'||r.thickness<=18)return;
 const scale=t=>{
  const u=clamp((min(t,r.thickness)-18)/30,0,1);
  return 1+.30*u*u*(3-2*u)
 };
 const {a,b}=c.gauges||{},out=new Float32Array(a?a.length:c.n);
 if(r.base.rects?.length===1&&!r.base.rim)return out.fill(scale(r.depth));
 const widths=vec(c.n);
 for(let i=0;i<c.n;i++){
  const x=c.x[i],y=c.y[i],j=Math.floor(x);
  let t=r.hi[j]-r.lo[j];
  if(t>18){
   // Stop at the first void on each axis. A diagonal rib is narrow
   // along at least one of the two, even on a concave silhouette.
   for(let axis=0;axis<2;axis++){
    if(axis&&r.single)break;
    const dx=1-axis,dy=axis;
    let n=1;
    for(let d=1;n<48&&inside(x-d*dx,y-d*dy);d++)n++;
    for(let d=1;n<48&&inside(x+d*dx,y+d*dy);d++)n++;
    t=min(t,n)
   }
  }
  widths[i]=scale(t)
 }
 for(let k=0;k<out.length;k++)out[k]=a?min(widths[a[k]],widths[b[k]]):widths[k];
 return out
}
function create(r,inside){
 const {width:l,thickness:t,lo,hi}=r;
 const H=r.depth,slim=r.strip;
 const name=r.base.primitive||(!r.base.rects?'stock':null);
 const key=name&&[name,name==='stock'?r.kind:r.base.inner,l,H,r.bottom,r.vertical,r.strip,r.kind==='iron'].join('/');
 if(key&&templates.has(key))return dynamic(r,templates.get(key));
 const step=slim?max(3.2,min(6.6,l/19),l/44):max(r.single?2.6:min(2.6,H/14),1.05,Math.sqrt(r.base.cells.size/100),l/32);
 const points=[],centers=[];
 if(slim){
  // Stratify the two faces, staggered by different low-discrepancy offsets.
  // The sites are not joints and have no prescribed connectivity.
  const count=Math.ceil(l/step);
  for(let i=0;i<count;i++){
   const x=(i+.5+.19*Math.sin(i*2.4))*l/count,k=min(l-1,Math.floor(x)),h=hi[k]-lo[k];
   centers.push([x,(lo[k]+hi[k])*.5]);
   for(const a of [-1,1]){
    const u=clamp(x+a*.1*step*Math.cos(i*3.6),.2,l-.2),j=Math.floor(u);
    points.push([u,(lo[j]+hi[j])*.5+a*.38*(hi[j]-lo[j])])
   }
   if(h>12)points.push([x,centers.at(-1)[1]])
  }
 }else{
  // Disk sampling of surface and interior. Stable across replay and undo.
  function add(x,y,gap){
   if(points.length>=200||!inside(x,y))return;
   for(const [u,v] of points)if((x-u)**2+(y-v)**2<gap*gap)return;
   points.push([x,y])
  }
  for(const path of r.paths)for(const [x,y] of path){
   for(const [u,v] of [[0,0],[.6,0],[-.6,0],[0,.6],[0,-.6]])add(x+u,y+v,step*.84)
  }
  for(let j=1;j<=820&&points.length<160;j++)
   add(l*(j*.7548776662466927%1),r.bottom+H*(j*.5698402909980532%1),step*.78);
  if(points.length<5)return;
  centers.push(...points)
 }
 const n=points.length;
 const c={n,step,x:Float64Array.from(points,p=>p[0]),y:Float64Array.from(points,p=>p[1]),sum:vec(n)};
 function visible(x,y,u,v){
  const count=Math.ceil(Math.sqrt((x-u)**2+(y-v)**2)/1.3);
  for(let k=1;k<count;k++)if(!inside(x+(u-x)*k/count,y+(v-y)*k/count))return false;
  return true
 }
 const reach=slim?Math.sqrt((2.65*step)**2+(.47*t)**2):step*2.18;
 c.groups=weights(c,centers,reach,slim?null:visible);
 const {id,w}=c.groups;
 for(let k=0;k<id.length;k++)c.sum[id[k]]+=w[k];
 for(let i=0;i<n;i++)c.sum[i]=1/max(.0001,c.sum[i]);
 if(slim){
  const mid=Array.from({length:r.n+1},(_,i)=>{
   const x=i*r.pitch,j=min(l-1,Math.floor(x));return [x,(lo[j]+hi[j])*.5]
  });
  c.skin=weights(c,mid,Math.sqrt((step*2.18)**2+(.49*t)**2));
 }else{
  c.gauges=Fracture.gauges(c);
  const outline=r.paths.flat();
  c.skin=weights(c,outline,step*2.12,visible);
 }
 c.sectionScale=sectionScales(c,r,inside);
 if(key){
  if(templates.size>=48)templates.delete(templates.keys().next().value);
  templates.set(key,c)
 }
 return dynamic(r,c)
}
function nearest(x,y,X,Y,dx,dy){
 let d=Infinity,j=0;
 for(let i=0;i<X.length;i++){
  const t=(x-X[i]-dx[i])**2+(y-Y[i]-dy[i])**2;
  if(t<d){j=i;d=t}
 }
 return j
}
function coordinate(r,x,y){
 const c=r.cloud;
 return nearest(x,y,c.x,c.y,c.dx,c.dy)
}
// A finger near a slit must be able to move just one lip. Measure the
// shortest path through visible neighbours once per grip or impact. Only
// use the extra distance around a void, not the sub-sample finger offset.
function travel(c,seed,radius){
 // Consumers finish reading the path before the next synchronous query.
 const {n,x,y,groups:{id,to}}=c,{dist,seen}=work(c);
 dist.fill(Infinity);seen.fill(0);
 dist[seed]=0;
 for(let j=seed;j>=0;){
  seen[j]=1;
  for(let k=to[j];k<to[j+1];k++){
   const i=id[k];if(seen[i])continue;
   const d=dist[j]+Math.sqrt((x[j]-x[i])**2+(y[j]-y[i])**2);
   if(d<dist[i])dist[i]=d
  }
  j=-1;let best=radius*3.8;
  for(let i=0;i<n;i++)if(!seen[i]&&dist[i]<best){best=dist[i];j=i}
 }
 for(let i=0;i<n;i++){
  const direct=Math.sqrt((x[i]-x[seed])**2+(y[i]-y[seed])**2);
  dist[i]=max(0,dist[i]-direct*1.16)
 }
 return dist
}
function handle(r,x,y){
 const c=r.cloud,k=coordinate(r,x,y);
 const u=clamp(r.strip?x:x-c.dx[k],0,r.width),v=y-c.dy[k];
 const radius=r.strip?max(4,min(r.width*.19,max(8,r.thickness*.56))):max(c.step*2.15,r.depth*.18);
 const a=vec(c.n),around=r.strip?null:travel(c,k,radius);
 let peak=0;
 for(let i=0;i<c.n;i++){
  const d=((c.x[i]-u)**2+(r.strip?0:(c.y[i]-v)**2))/(radius*radius);
  a[i]=Math.exp(-.5*(around?d+(around[i]/radius)**2:d));peak=max(peak,a[i])
 }
 for(let i=0;i<c.n;i++)a[i]/=max(peak,.00001);
 return {x:u,y:v,origin:0,target:0,weight:a,baseX:c.dx.slice(),baseY:c.dy.slice(),ux:0,uy:1}
}
// A moving brush targets material currently under the cursor. Work in the
// deformed frame, so a return stroke can catch a different part of a fold.
function brush(r,x,y,radius,du,dv){
 const c=r.cloud,seed=coordinate(r,x,y);
 const span=max(radius,c.step*1.12);
 const reach=span+(r.strip?r.thickness*.5:0);
 if((c.x[seed]+c.dx[seed]-x)**2+(c.y[seed]+c.dy[seed]-y)**2>reach*reach)return;
 const around=r.strip?null:travel(c,seed,span);
 const weight=vec(c.n);
 let peak=0;
 for(let i=0;i<c.n;i++){
  const u=c.x[i]+c.dx[i]-x,v=r.strip?0:c.y[i]+c.dy[i]-y;
  const w=kernel((u*u+v*v+(around?around[i]**2:0))/(span*span));
  peak=max(peak,w);weight[i]=w
 }
 if(peak<.0001)return;
 // The strip solver only admits transverse motion.
 if(r.strip)du=0;
 const d=Math.hypot(du,dv);
 if(d<1e-6)return;
 const baseX=c.dx.slice(),baseY=c.dy.slice();
 for(let i=0;i<c.n;i++)weight[i]=Math.sqrt(weight[i]/max(.28,peak));
 return {x:r.strip?x:x-c.dx[seed],y:y-c.dy[seed],weight,baseX,baseY,ux:du/d,uy:dv/d,target:d*.56,brush:true}
}
// Routes depend on the material sites and adjacency, never the pose,
// the strain field or the force of the next hit. Only template stock
// shares cached distances. Changed groups get their own key.
const routes161=new WeakMap();
function impactDistances161(c,k,radius){
 if(c.intact||!c.template161)return travel(c,k,radius);
 let cache=routes161.get(c.groups);
 if(!cache||cache.radius!==radius){
  cache={radius,paths:[]};routes161.set(c.groups,cache)
 }
 return cache.paths[k]??=travel(c,k,radius).slice()
}
function hit(r,x,y,dx,dy,power,slender=0,pressure=0,collision=false){
 const c=r.cloud,k=coordinate(r,x,y);
 const u=r.strip?x:x-c.dx[k],v=y-c.dy[k];
 const radius=r.strip?max(5.8,min(14,r.thickness*.52)):c.step*1.38;
 if(slender>.42&&r.strip)c.weighted=true;
 if(r.kind==='wood'&&collision&&!r.strip){
  // Normal and unsigned grain axis are in the same material frame.
  // Cross-grain impacts compress a stiffer surface. End impacts more
  // readily open a split. The pressure term is applied only once.
  const along=min(1,(r.grain.x*dx+r.grain.y*dy)**2);
  power*=.58+.42*along;
  pressure*=.97+.22*along;
  if(!r.focus?.impact||r.focus.strength<pressure)r.focus={x:u,y:v,strength:pressure,impact:true,dx,dy,along}
 }
 const sx=r.strip?0:dx*power,sy=dy*power;
 const around=r.strip?null:impactDistances161(c,k,radius);
 c.impact=true;
 if(r.kind==='wood'&&(!r.focus||r.focus.strength<pressure))r.focus={x:u,y:v,strength:pressure};
 // Normalised shock in a brittle object is local even when the visible
 // displacement is tiny. Several simultaneous loads can seed several cuts.
 if(pressure)c.pressure??=vec(c.n);
 let highest=0;

 for(let i=0;i<c.n;i++){
  const d=((c.x[i]-u)**2+(r.strip?0:(c.y[i]-v)**2))/(radius*radius);
  if(d>14)continue;
  const w=Math.exp(-.5*(around?d+(around[i]/radius)**2:d));
  if(pressure){
   highest=max(highest,w);
   c.pressure[i]=max(c.pressure[i],pressure*w)
  }
  c.vx[i]+=sx*w;c.vy[i]+=sy*w
 }
 if(pressure&&highest>0)c.pressure[k]=max(c.pressure[k],pressure);
 r.resting161=false;r.idle=0
}
function load(r,x,y,fx,fy){
 if(r.resting161){r.resting161=false;r.idle=0}
 const c=r.cloud,k=coordinate(r,x,y),radius=c.step*1.6;
 if(r.kind==='wood'&&(!r.focus||r.focus.strength<Math.abs(fy)))r.focus={x:x-c.dx[k],y:y-c.dy[k],strength:Math.abs(fy)};
 for(let i=0;i<c.n;i++){
  const d=((c.x[i]-x)**2+(r.strip?0:(c.y[i]-c.y[k])**2))/(radius*radius);
  if(d>=1)continue;
  const w=kernel(d)*1.62;
  c.fx[i]+=fx*w;c.fy[i]+=fy*w
 }
}
// 2D orthogonal Procrustes fit per neighbourhood. The rotation comes
// directly from dot and cross sums (no SVD). Blend all votes together.
// A material neighbourhood keeps its rest centroid for all three
// projections. Undeformed templates also share it between bodies. Never
// cache mutable plastic displacements or retain a body through a template.
const centroids=new WeakMap();
function reference(c,tmp){
 const {n,x,y,px,py,groups}=c,{id,w,to}=groups;
 const {rx,ry}=tmp;
 // Fracture.weaken mutates the copied weights on every advance.
 const shared=!c.permanent&&!c.intact;
 let center=shared?centroids.get(groups):null;
 if(center)return center;
 if(c.permanent)for(let i=0;i<n;i++){rx[i]=x[i]+px[i];ry[i]=y[i]+py[i]}
 center=shared?vec(2*(to.length-1)):tmp.center;
 for(let g=0;g<to.length-1;g++){
  let ax=0,ay=0;
  for(let k=to[g];k<to[g+1];k++){
   const i=id[k],f=w[k];ax+=f*(c.permanent?rx[i]:x[i]);ay+=f*(c.permanent?ry[i]:y[i])
  }
  center[g*2]=ax;center[g*2+1]=ay
 }
 if(shared)centroids.set(groups,center);
 return center
}
// Keep the arithmetic kernel independent of the many optional body
// fields added by grips, cracks, heat and material-specific rules.
function project(id,w,to,center,rx,ry,tx,ty,x,y,u,v){
 for(let g=0;g<to.length-1;g++){
  const start=to[g],end=to[g+1],ax=center[2*g],ay=center[2*g+1];
  let bx=0,by=0,dot=0,cross=0;
  for(let k=start;k<end;k++){
   const i=id[k],f=w[k],X=rx[i],Y=ry[i],U=tx[i],V=ty[i];
   bx+=f*U;by+=f*V;
   dot+=f*(X*U+Y*V);cross+=f*(X*V-Y*U)
  }
  dot-=ax*bx+ay*by;cross-=ax*by-ay*bx;
  const norm=Math.sqrt(dot*dot+cross*cross);
  const a=norm>1e-8?dot/norm:1,b=norm>1e-8?cross/norm:0;
  for(let k=start;k<end;k++){
   const i=id[k],X=rx[i]-ax,Y=ry[i]-ay;
   u[i]+=w[k]*(bx+a*X-b*Y-x[i]);
   v[i]+=w[k]*(by+b*X+a*Y-y[i])
  }
 }
}
function blend(dx,dy,u,v,sum,hot,stiffness,stretch,res){
 for(let i=0;i<dx.length;i++){
  const x=u[i]*sum[i]-dx[i],y=v[i]*sum[i]-dy[i];
  if(res)res[i]=Math.sqrt(x*x+y*y);
  const alpha=stiffness*(1-.38*hot[i]);
  dx[i]+=alpha*x;dy[i]+=alpha*y;
  dx[i]*=stretch
 }
}
function match(c,tmp,center,stiffness,stretch,first){
 const {n,dx,dy,x,y,groups:{id,w,to},sum,hot}=c;
 const {u,v,rx,ry,tx,ty}=tmp;u.fill(0);v.fill(0);
 // A site usually contributes to several overlapping neighbourhoods.
 for(let i=0;i<n;i++){tx[i]=x[i]+dx[i];ty[i]=y[i]+dy[i]}
 project(id,w,to,center,c.permanent?rx:x,c.permanent?ry:y,tx,ty,x,y,u,v);
 blend(dx,dy,u,v,sum,hot,stiffness,stretch,first?c.res:null)
}
// A fit is synchronous. Only scratch data is shared: every lane is
// reset or overwritten before use, no references to a body or its skin
// are retained. The largest template has 200 sites.
const buffers=[];
function work(c){
 const n=c.n;
 let tmp=buffers[n];
 if(!tmp){
  const data=vec(12*n),slice=i=>data.subarray(i*n,(i+1)*n);
  tmp={u:slice(0),v:slice(1),a:slice(2),b:slice(3),rx:slice(4),ry:slice(5),
   tx:slice(6),ty:slice(7),dist:slice(8),ratios:slice(9),center:data.subarray(10*n),
   fixed:new Uint8Array(n),seen:new Uint8Array(n),order:new Uint16Array(n)};
  if(n<=200)buffers[n]=tmp
 }
 return tmp
}
// Only the parent integrates rigid translation and spin.
function rigid(c,r){
 if(c.weighted){
  let x=0,y=0,u=0,v=0,m=0,k=0,total=0;
  for(let i=0;i<c.n;i++){
   const j=Math.floor(c.x[i]),w=max(1,r.hi[j]-r.lo[j]);
   x+=w*c.x[i];y+=w*c.y[i];u+=w*c.dx[i];v+=w*c.dy[i];
   m+=w*(c.x[i]*c.dy[i]-c.y[i]*c.dx[i]);k+=w*(c.x[i]**2+c.y[i]**2);total+=w
  }
  x/=total;y/=total;u/=total;v/=total;
  const angular=(m-total*(x*v-y*u))/max(.01,k-total*(x*x+y*y));
  for(let i=0;i<c.n;i++){
   c.dx[i]-=u-angular*(c.y[i]-y);
   c.dy[i]-=v+angular*(c.x[i]-x)
  }
  return
 }
 let x=0,y=0,u=0,v=0,m=0,k=0;
 for(let i=0;i<c.n;i++){
  x+=c.x[i];y+=c.y[i];u+=c.dx[i];v+=c.dy[i];
  m+=c.x[i]*c.dy[i]-c.y[i]*c.dx[i];k+=c.x[i]**2+c.y[i]**2
 }
 x/=c.n;y/=c.n;u/=c.n;v/=c.n;
 const spin=(m-c.n*(x*v-y*u))/max(.01,k-c.n*(x*x+y*y));
 for(let i=0;i<c.n;i++){
  c.dx[i]-=u-spin*(c.y[i]-y);
  c.dy[i]-=v+spin*(c.x[i]-x)
 }
}
function soften(a,start,n,closed){
 let left=a[closed?start+n-1:start];
 const first=a[start];
 for(let i=start;i<start+n;i++){
  const right=i<start+n-1?a[i+1]:closed?first:a[i],v=a[i];
  a[i]=.25*(left+2*v+right);left=v
 }
}
// Shared mesh-free solver. Keep the iron calibration and its original
// arithmetic order. All other laws are selected once per body step.
function solve(r,pins,grip){
 const law=Fracture.laws[r.kind],metal=r.kind==='iron';
 const c=r.cloud,{n,x,y,dx,dy,vx,vy,px,py,hot}=c,tmp=work(c),{a,b,fixed}=tmp;
 const t=r.thickness,strip=r.strip;
 if(law.timber&&grip)r.focus={x:grip.x,y:grip.y,tool:true};
 a.set(dx);b.set(dy);fixed.fill(0);
 for(const p of pins){
  const j=coordinate(r,p.x,p.y);fixed[j]=1;
  if(strip)for(let i=0;i<n;i++)if(Math.abs(x[i]-x[j])<.38*c.step)fixed[i]=1
 }
 if(grip&&pins.length<2){
  if(strip){
   for(let i=0;i<n;i++)if(x[i]<c.step*.74||x[i]>r.width-c.step*.74)fixed[i]=1
  }else{
   const along=Math.abs(grip.ux)>Math.abs(grip.uy);
   for(let i=0;i<n;i++){
    const u=along?y[i]-r.bottom:x[i],l=along?r.depth:r.width;
    if(min(u,l-u)<c.step*.54&&grip.weight[i]<.18)fixed[i]=1
   }
  }
 }
 for(let i=0;i<n;i++){
  if(grip?.brush&&(metal||law.plasticity)&&!fixed[i]&&grip.weight[i]){
   // Move the plastic reference locally. The subsequent ordinary solve
   // supplies the elastic return, local strain and possible rupture.
   const shift=grip.target*grip.weight[i]*.54;
   px[i]+=grip.ux*shift;py[i]+=grip.uy*shift;
   c.permanent=true
  }
  const keep=metal?.65:law.damping;
  dx[i]+=keep*vx[i]+c.fx[i];dy[i]+=keep*vy[i]+c.fy[i];
 }
 c.fx.fill(0);c.fy.fill(0);
 const stiffness=metal?(strip?min(.95,.60+t*.013):.79):law.stiffness;
 let amount=grip&&(strip?grip.target:min(grip.target,max(c.step*4.4,.60*r.depth)));
 if(!metal&&grip){
  // The brush applies an incremental local push. A handle instead pulls
  // towards an absolute target, including when the pointer is stationary.
  const gain=grip.brush?(law.brittle?2.45:law.ductile?1:2):law.compliance;
  const cap=strip?max(6,r.width*.32):max(3,min(c.step*4,.55*r.depth));
  amount=clamp(amount*gain,-cap,cap)
 }
 const center=reference(c,tmp);
 for(let it=0;it<3;it++){
  if(grip)for(let i=0;i<n;i++){
   const w=grip.weight[i];
   if(w<.001)continue;
   dx[i]+=.72*w*(grip.baseX[i]+grip.ux*amount*w-dx[i]);
   dy[i]+=.72*w*(grip.baseY[i]+grip.uy*amount*w-dy[i])
  }
  match(c,tmp,center,stiffness,strip?.71:1,it===0);
  for(let i=0;i<n;i++)if(fixed[i]){dx[i]=a[i];dy[i]=b[i]}
 }
 if(!pins.length&&!grip)rigid(c,r);
 // The hand holds the ends. Releasing it changes the reference frame of a
 // free body. Ease into the unconstrained fit instead of removing the entire
 // rigid component of the held pose in a single tick.
 if(grip)c.release=9;
 else if(c.release){
  const gain=.18+.82*(1-c.release/9)**2;
  for(let i=0;i<n;i++){
   dx[i]=a[i]+(dx[i]-a[i])*gain;dy[i]=b[i]+(dy[i]-b[i])*gain
  }
  c.release--
 }
 let change=0,peak=0,site=0;
 // Creep is limited to the non-rigid part of the local displacement.
 // Permanent offsets become the reference configuration of the next fit.
 for(let i=0;i<n;i++){
  const du=dx[i]-px[i],dv=dy[i]-py[i],d=Math.sqrt(du*du+dv*dv);
  const yieldAt=metal?(strip?1.38:.48*c.step)*(1-.68*hot[i]):.082*c.step;
  if((metal||law.flow)&&d>yieldAt){
   const f=(1-yieldAt/d)*(metal?(grip?.115:.22):law.flow);
   px[i]+=du*f;py[i]+=dv*f;
   c.permanent=true
  }
  const memory=metal?(grip?.014:strip?.052:.105):grip?.012:law.returnRate;
  dx[i]-=memory*(dx[i]-px[i]);dy[i]-=memory*(dy[i]-py[i]);
  vx[i]=dx[i]-a[i];vy[i]=dy[i]-b[i];
  change=max(change,Math.abs(vx[i]),Math.abs(vy[i]));
 }
 c.changed=change;r.idle=!c.release&&change<.006?r.idle+1:0;
 const relaxed=r.idle>=4&&!grip&&!c.permanent&&!r.loaded;
 if(relaxed){dx.fill(0);dy.fill(0);vx.fill(0);vy.fill(0)}
 if(relaxed&&!strip){
  // The skinning and smoothing operators are linear. Still run all
  // damage gauges below, including the independent pressure channel.
  c.u.fill(0);c.v.fill(0)
 }else if(strip){
  skin(c.skin,dy,r.q);skin(c.skin,vy,r.v);
  soften(r.q,0,r.q.length,false);
 }else{
  skin(c.skin,dx,c.u);skin(c.skin,dy,c.v);
  let start=0;
  for(const path of r.paths){
   for(let k=0;k<3;k++){
    soften(c.u,start,path.length,true);soften(c.v,start,path.length,true)
   }
   start+=path.length
  }
 }
 if(!strip){
  let reach=0;
  for(let i=0;i<c.u.length;i++)reach=max(reach,Math.abs(c.u[i]),Math.abs(c.v[i]));
  r.q[0]=reach;
  if(law.elastic){
   r.peak=reach/max(1,.36*r.depth);return []
  }
  r.peak=Fracture.measure(c,law,r.grain);
  return r.peak>=1?[c.critical]:[]
 }
 // The fast path for strips supports several simultaneous transverse cuts.
 // Bending a narrow board stretches its long axis. Splitting between
 // fibres needs less work than breaking through them.
 const strength=r.grain?1-.33*r.grain.y*r.grain.y:1;
 let count=0;
 const {ratios,order}=tmp,radius=c.step,limit=metal?max(3.55,radius*.57):law.limit*strength;
 if(law.elastic){
  for(let i=0;i<n;i++)peak=max(peak,Math.hypot(dx[i],dy[i])/limit);
  r.peak=peak;return []
 }
 for(let i=0;i<n;i++){
  const d=Math.sqrt(dx[i]*dx[i]+dy[i]*dy[i]);
  const ratio=metal?max(c.res[i]/limit,d/max(18,radius*3.1))/(c.sectionScale?c.sectionScale[i]:1):
   max((c.pressure?.[i]||0)/strength,c.res[i]/limit,d/(limit*max(4.5,radius*.95)))/((c.rims?c.rims[i]:1)*(c.loss?1-c.loss[i]:1));
  if(ratio>peak){peak=ratio;site=i}
  if(ratio>=1&&x[i]>1&&x[i]<r.width-1){
   ratios[i]=ratio;order[count++]=i
  }
 }
 r.peak=peak;
 r.station=null;
 if(peak>law.stripOnset&&peak<1)order[count++]=site;
 const cuts=[];
 // Select the strongest remaining site in original order. Ties are
 // stable and the cut limit avoids sorting every site on a heavy hit.
 for(let step=0;step<count;step++){
  let best=step;
  for(let j=step+1;j<count;j++)if(ratios[order[j]]>ratios[order[best]])best=j;
  const i=order[best];
  for(let j=best;j>step;j--)order[j]=order[j-1];
  let total=0,local=0;
  // Refine the crack centre over the neighbouring moving material.
  for(let j=0;j<n;j++){
   const h=(x[j]-x[i])/(radius*1.62);
   if(Math.abs(h)>=1)continue;
   const w=(dx[j]**2+dy[j]**2)*(1-h*h);
   total+=w;local+=x[j]*w
  }
  let axis=total>1e-5?local/total:x[i];
  // At a held end the strain maximum can be a whole sample spacing
  // away from the contact. Retain a contribution from nearby bend
  // curvature, without drawing a second cut under the same grip.
  if(c.loss?.[i]>.1)axis=x[i]+.18*(axis-x[i]);
  else if(law.timber&&grip)axis=grip.x+clamp(.15*(axis-grip.x),-radius*.45,radius*.45);
  const pos=clamp(Math.round(axis),1,r.width-1);
  if(!cuts.length)r.station=pos;
  if(peak<1)break;
  let near=false;
  for(let k=0;k<cuts.length;k++)if(Math.abs(cuts[k]-pos)<max(3*radius,t)){near=true;break}
  if(!near)cuts.push(pos);
  if(cuts.length===5||law.timber&&grip)break
 }
 return cuts.sort((a,b)=>a-b)
}
const Iron={weights,skin,brush,create,coordinate,handle,hit,load,solve};
if(typeof module!=='undefined')module.exports=Iron;else root.Iron=Iron
})(globalThis);

