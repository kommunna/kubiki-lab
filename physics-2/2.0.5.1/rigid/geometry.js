import {contours,decompose} from './contour.js';

// Prepared leaf normals and the exposed intervals of cut faces. A single
// long face may be partly hidden under several neighbouring convex pieces.
const hidden=new Float64Array(0);
function cutFaces(p,edges){
  if(!edges)return null;
  const cuts=[];
  for(let i=0;i<p.length;i+=2){
    const j=(i+2)%p.length,x=p[i],y=p[i+1],dx=p[j]-x;
    if(p[j+1]!==y)continue;
    const lo=Math.min(x,p[j]),hi=Math.max(x,p[j]),exposed=[];
    for(const edge of edges.get(y)||[]){
      if(Math.sign(dx)!==edge.sign||edge.end<=lo||edge.start>=hi)continue;
      // Distances along the directed edge survive the inverse rotation.
      const a=Math.abs(Math.max(lo,edge.start)-x),b=Math.abs(Math.min(hi,edge.end)-x);
      exposed.push(Math.min(a,b),Math.max(a,b));
    }
    if(exposed.length!==2||exposed[0]!==0||exposed[1]!==Math.abs(dx))
      cuts[i/2]=exposed.length?new Float64Array(exposed):hidden;
  }
  return cuts.length?cuts:null;
}
function leaf(p,id,edges,c,s){
  const cuts=cutFaces(p,edges),norm=new Float64Array(p.length);
  if(s)for(let i=0;i<p.length;i+=2){
    const x=p[i],y=p[i+1];
    p[i]=x*c-y*s;p[i+1]=x*s+y*c;
  }
  let l=Infinity,t=l,h=-l,d=h,half=Infinity,radius=0;
  for(let i=0;i<p.length;i+=2){
    const j=(i+2)%p.length,x=p[i],y=p[i+1],dx=p[j]-x,dy=p[j+1]-y;
    const len=Math.hypot(dx,dy),nx=norm[i]=dy/len,ny=norm[i+1]=-dx/len;
    l=Math.min(l,x);h=Math.max(h,x);t=Math.min(t,y);d=Math.max(d,y);
    radius=Math.max(radius,Math.hypot(x,y));
    let width=0;
    for(let k=0;k<p.length;k+=2)width=Math.max(width,(x-p[k])*nx+(y-p[k+1])*ny);
    half=Math.min(half,width*.5);
  }
  if(!(half>0))throw Error('Вырожденный элемент');
  return {part:p,norm,cuts,l,t,h,d,half,radius,id,
    x:(l+h)*.5,y:(t+d)*.5,w:(h-l)*.5,v:(d-t)*.5};
}
function build(parts,serial){
  if(parts.length===1)return parts[0];
  let l=Infinity,t=l,h=-l,d=h;
  for(const p of parts){
    l=Math.min(l,p.l);h=Math.max(h,p.h);t=Math.min(t,p.t);d=Math.max(d,p.d);
  }
  const m=parts.length>>1;
  parts.sort(h-l>=d-t?(a,b)=>a.x-b.x:(a,b)=>a.y-b.y);
  const left=build(parts.slice(0,m),serial),right=build(parts.slice(m),serial);
  return {left,right,l,t,h,d,half:Math.min(left.half,right.half),id:serial.next++,
    x:(l+h)*.5,y:(t+d)*.5,w:(h-l)*.5,v:(d-t)*.5,radius:Math.max(left.radius,right.radius)};
}
export function compile(points,holes=[]){
  const g=contours(points,holes),{parts,rings,c,s}=decompose(g.rings);
  const edges=parts.length>1?new Map():null;
  if(edges)for(const p of rings)for(let i=0;i<p.length;i+=2){
    const j=(i+2)%p.length,y=p[i+1];
    if(p[j+1]!==y)continue;
    if(!edges.has(y))edges.set(y,[]);
    edges.get(y).push({start:Math.min(p[i],p[j]),end:Math.max(p[i],p[j]),sign:Math.sign(p[j]-p[i])});
  }
  const leaves=parts.map((p,id)=>leaf(p,id,edges,c,s));
  const root=build(leaves.slice(),{next:leaves.length});
  let bytes=0,maxVertices=0;
  for(const p of [...g.visual,...g.rings])bytes+=p.byteLength;
  for(const leaf of leaves){
    bytes+=leaf.part.byteLength+leaf.norm.byteLength;
    maxVertices=Math.max(maxVertices,leaf.part.length/2);
    if(leaf.cuts)for(const p of leaf.cuts)bytes+=p?.byteLength||0;
  }
  return {...g,leaves,root,bytes,maxVertices,nodes:2*leaves.length-1,
    x:Math.max(-root.l,root.h),y:Math.max(-root.t,root.d)};
}
export function mass(s,i){
  const b=s.rigid,x=b.r[i],y=b.halfY[i],g=s.shapes[b.geometry[i]],disc=b.shape[i]===2;
  const area=g?g.area:disc?Math.PI*x*x:4*x*y;
  const inertia=g?g.inertia:disc?.5*x*x:(x*x+y*y)/3;
  b.im[i]=1/(area*(b.material[i]===2?.7:1));b.ii[i]=b.im[i]/inertia;
  b.radius[i]=disc?x:Math.hypot(x,y);
  b.revision[i]=++s.stamp;
}

// Owned by a stable body slot, not by the shape. Two instances may share
// immutable leaves without overwriting each other's transformed vertices.
// Only leaves reached by the narrow phase are transformed.
export function poses(g){
  let bytes=0;
  const leaves=g.leaves.map(node=>{
    const n=node.part.length/2,block=new Float64Array(4*n);
    bytes+=block.byteLength;
    return {tx:NaN,ty:NaN,c:NaN,s:NaN,x:block.subarray(0,n),y:block.subarray(n,2*n),
      nx:block.subarray(2*n,3*n),ny:block.subarray(3*n)};
  });
  return {bytes,leaves};
}
