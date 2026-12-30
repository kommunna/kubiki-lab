'use strict';
// Material boundaries, convex contacts and continuous translation tests.
// Operate on the same live geometry as the tools and deformation system.
(function(root,Runtime){
const byLeftEdge=(a,b)=>a.bounds.min.x-b.bounds.min.x;
const Geometry=typeof require==='function'?require('./geometry.js'):root.Geometry;
const skins=new WeakMap();
// Small convex decompositions cost less to test directly. A forced pass
// is useful on the comparison bench for inspecting small cut pieces.
const threshold=20,eps=1e-7;

// The render path can move before the collider is refitted. Reconstruct the
// physical boundary from its material spans instead. Interior seams in the
// span decomposition are axis-aligned in material space. XOR of the endpoints
// along each line removes shared edges, including partial joins at a T.
// Keep references to the actual live vertices, so translations, rotations
// and changes of world scale need no per-frame contour transformation.
function boundary(b){
 const parts=b.parts,first=parts[parts.length>1?1:0].vertices;
 const rects=b.art?.mesh?.rects;
 const cached=skins.get(b);
 if(cached&&cached.rects===rects&&cached.first===first&&cached.count===parts.length)return cached.edges;
 const edges=[];
 if(parts.length<=2){
  for(let i=0;i<first.length;i++)edges.push(first[i],first[(i+1)%first.length])
 }else{
  if(rects?.length!==parts.length-1)return null;
  const vertical=new Map(),horizontal=new Map();
  function line(map,key,lo,hi,a,z){
   let group=map.get(key);
   if(!group)map.set(key,group=[]);
   group.push({at:lo,p:a},{at:hi,p:z})
  }
  for(let i=0;i<rects.length;i++){
   const r=rects[i],v=parts[i+1].vertices;
   if(!r.points){
    if(v.length!==4)return null;
    line(horizontal,r.y,r.x,r.x+r.w,v[0],v[1]);
    line(horizontal,r.y+r.h,r.x,r.x+r.w,v[3],v[2]);
    line(vertical,r.x,r.y,r.y+r.h,v[0],v[3]);
    line(vertical,r.x+r.w,r.y,r.y+r.h,v[1],v[2]);
    continue
   }
   if(v.length!==r.points.length)return null;
   for(let j=0;j<v.length;j++){
    const k=(j+1)%v.length,a=r.points[j],z=r.points[k];
    if(a[0]===z[0])line(vertical,a[0],a[1],z[1],v[j],v[k]);
    else if(a[1]===z[1])line(horizontal,a[1],a[0],z[0],v[j],v[k]);
    else edges.push(v[j],v[k])
   }
  }
  for(const map of [horizontal,vertical])for(const group of map.values()){
   group.sort((a,b)=>a.at-b.at);
   for(let j=0;j<group.length;j+=2){
    const a=group[j],z=group[j+1];
    if(z.at-a.at>1e-10)edges.push(a.p,z.p)
   }
  }
 }
 skins.set(b,{rects,first,count:parts.length,edges});
 return edges
}

// World-space, median split over the real convex parts, including live
// deformations. A single part points directly at its current bounds.
const trees=Geometry.trees;
const first=b=>b.parts.length>1?1:0;
const size=b=>b.parts.length-first(b);
const order=(i,j)=>i-j;
const stats={checks:0,possible:0,culled:0};
function reset(){stats.checks=stats.possible=stats.culled=0}
function fit(node){
 const a=node.left.box,b=node.right.box,z=node.box;
 z.min.x=Math.min(a.min.x,b.min.x);z.min.y=Math.min(a.min.y,b.min.y);
 z.max.x=Math.max(a.max.x,b.max.x);z.max.y=Math.max(a.max.y,b.max.y)
}
function build(parts,ids,inner){
 if(ids.length===1)return {index:ids[0],box:parts[ids[0]].bounds,count:1};
 let l=Infinity,r=-Infinity,t=Infinity,d=-Infinity;
 for(const i of ids){
  const b=parts[i].bounds;
  l=Math.min(l,b.min.x);r=Math.max(r,b.max.x);
  t=Math.min(t,b.min.y);d=Math.max(d,b.max.y)
 }
 const axis=r-l>=d-t?'x':'y';
 ids.sort((i,j)=>{
  const a=parts[i].bounds,b=parts[j].bounds;
  return (a.min[axis]+a.max[axis])-(b.min[axis]+b.max[axis])||i-j
 });
 const mid=Math.floor(ids.length/2);
 const node={left:build(parts,ids.slice(0,mid),inner),right:build(parts,ids.slice(mid),inner),
  box:{min:{x:0,y:0},max:{x:0,y:0}},count:ids.length};
 inner.push(node);fit(node);return node
}
function tree(b){
 let t=trees.get(b);
 if(!t||t.n!==b.parts.length||t.mesh!==b.art?.mesh){
  const inner=[],ids=[];
  for(let i=first(b);i<b.parts.length;i++)ids.push(i);
  t={n:b.parts.length,mesh:b.art?.mesh,root:build(b.parts,ids,inner),inner,dirty:false};
  trees.set(b,t)
 }else if(t.dirty){
  for(let i=0;i<t.inner.length;i++)fit(t.inner[i]);
  t.dirty=false
 }
 return t.root
}
// Intersect A's swept nodes with B. Descending A is equivalent to
// querying it with B's reverse motion. Neither party needs to be rigid
// across frames. Sort only the survivors for exact solver/TOI tie order.
function visit(a,b,l,u,r,d,stride,out){
 const x=a.box,y=b.box;
 if(x.max.x+r<y.min.x||x.min.x+l>y.max.x||x.max.y+d<y.min.y||x.min.y+u>y.max.y)return;
 if(a.count>=b.count&&a.count>1){
  visit(a.left,b,l,u,r,d,stride,out);visit(a.right,b,l,u,r,d,stride,out)
 }else if(b.count>1){
  visit(a,b.left,l,u,r,d,stride,out);visit(a,b.right,l,u,r,d,stride,out)
 }else out.push(a.index*stride+b.index)
}
function candidates(a,b,x,y,dx,dy,pad,out){
 const stride=b.parts.length,possible=size(a)*size(b);
 const l=x+Math.min(0,dx)-pad,u=y+Math.min(0,dy)-pad;
 const r=x+Math.max(0,dx)+pad,d=y+Math.max(0,dy)+pad;
 out.length=0;
 if(possible<24){
  for(let i=first(a);i<a.parts.length;i++){
   const p=a.parts[i].bounds;
   for(let j=first(b);j<stride;j++){
    const q=b.parts[j].bounds;
    if(p.max.x+r<q.min.x||p.min.x+l>q.max.x||p.max.y+d<q.min.y||p.min.y+u>q.max.y)continue;
    out.push(i*stride+j)
   }
  }
 }else{
  visit(tree(a),tree(b),l,u,r,d,stride,out);
  if(out.length>1)out.sort(order)
 }
 stats.possible+=possible;stats.culled+=possible-out.length;
 return out
}
function intersects(a,b,l,u,r,d){
 const x=a.box,y=b.box;
 if(x.max.x+r<y.min.x||x.min.x+l>y.max.x||x.max.y+d<y.min.y||x.min.y+u>y.max.y)return false;
 if(a.count>=b.count&&a.count>1)
  return intersects(a.left,b,l,u,r,d)||intersects(a.right,b,l,u,r,d);
 if(b.count>1)return intersects(a,b.left,l,u,r,d)||intersects(a,b.right,l,u,r,d);
 return true
}
function corridors(a,b){
 return intersects(tree(a.b),tree(b.b),a.dx0-b.dx1,a.dy0-b.dy1,a.dx1-b.dx0,a.dy1-b.dy0)
}
function windowParts(node,l,u,r,d,out){
 const b=node.box;
 if(b.max.x<l||b.min.x>r||b.max.y<u||b.min.y>d)return;
 if(node.count===1){out.push(node.index);return}
 windowParts(node.left,l,u,r,d,out);windowParts(node.right,l,u,r,d,out)
}
const selected=[];
function range(body,l,u,r,d){
 selected.length=0;
 windowParts(tree(body),l,u,r,d,selected);
 if(selected.length>1)selected.sort(order);
 return selected
}
// A negative BVH result is conclusive. During search the caller performs
// exact SAT on the survivors once. A standalone query also tests SAT here.
function overlaps(a,b,work,out){
 if(!out)return near(a,b,0);
 return candidates(a,b,0,0,0,0,0,out).length!==0
}
function separated(a,b){
 return a.min.x>b.max.x||a.max.x<b.min.x||a.min.y>b.max.y||a.max.y<b.min.y
}
// Separating axes for all convex contacts and proximity tests. Triangles
// and four-corner spans dominate a fracture. Project their first three
// vertices directly, without allocating per-axis vectors or intervals.
// Keep the axis order, ties and support convention of Matter.js 0.20
// (Liam Brummitt, MIT, vendor/Matter-LICENSE.txt) for its impulse cache.
const opt149_2=true;
const opt149_3=true;
// Self intervals are valid only during this search. A refit or restore
// can reuse IDs (or even part objects), so no interval crosses a frame.
const own149=new WeakMap();
// Exact support on strictly convex, consistently ordered outlines. The
// previous extremum is only a starting point. Validate both neighbours
// on each new axis. Nonconvex/degenerate or edited paths use the full scan.
function ordered(p){
 const v=p.vertices,n=v.length;
 if(n<12)return false;
 let sum=0;
 for(let i=0;i<n;i++){
  const a=v[i],b=v[(i+1)%n],c=v[(i+2)%n];
  if((b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x)<=1e-10)return false;
  if(a.y<=b.y&&b.y>c.y)sum++
 }
 return sum===1
}
function extreme(v,x,y,i){
 const n=v.length;
 let top=i,t=x*v[i].x+y*v[i].y;
 const next=i+1===n?0:i+1;
 const right=x*v[next].x+y*v[next].y;
 const dir=right>t?1:-1;
 if(right===t){
  const j=next+1===n?0:next+1;
  if(x*v[j].x+y*v[j].y>t)return extreme(v,x,y,j)
 }
 for(let k=0;k<n;k++){
  i=top+dir;if(i===n)i=0;else if(i<0)i=n-1;
  const z=x*v[i].x+y*v[i].y;
  if(z<=t)break;
  t=z;top=i
 }
 return top
}
function range149(p,frame){
 let entry=own149.get(p);
 const axes=p.axes,n=axes.length;
 if(!entry||entry.data.length<n*2){
  entry={frame:-1,data:new Float64Array(n*2)};own149.set(p,entry)
 }
 if(entry.frame!==frame){
  entry.frame=frame;
  const rev=p.parent.shapeRevision;
  if(entry.path!==p.vertices||entry.rev!==rev){
   entry.path=p.vertices;entry.rev=rev;
   entry.ordered=ordered(p);
   if(entry.ordered)entry.indices=new Uint32Array(2*n)
  }
  if(entry.ordered){
   const v=p.vertices,ids=entry.indices;
   for(let i=0;i<n;i++){
    const {x,y}=axes[i];
    const a=v[ids[2*i]=extreme(v,-x,-y,ids[2*i])];
    const b=v[ids[2*i+1]=extreme(v,x,y,ids[2*i+1])];
    entry.data[i*2]=x*a.x+y*a.y;entry.data[i*2+1]=x*b.x+y*b.y
   }
   return entry
  }
  for(let i=0;i<n;i++){
   const h=axes[i],v=p.vertices;
   let lo=Infinity,hi=-Infinity;
   for(let j=0;j<v.length;j++){
    const t=h.x*v[j].x+h.y*v[j].y;
    if(t<lo)lo=t;if(t>hi)hi=t
   }
   entry.data[i*2]=lo;entry.data[i*2+1]=hi
  }
 }
 return entry
}
function span149(interval,i,h,v){
 let lo=Infinity,hi=-Infinity;
 for(let j=0;j<v.length;j++){
  const t=h.x*v[j].x+h.y*v[j].y;
  if(t<lo)lo=t;if(t>hi)hi=t
 }
 return Math.min(interval[2*i+1]-lo,hi-interval[2*i])
}
function hinted149(p,q,w){
 const P=range149(p,w.frame),Q=range149(q,w.frame);
 const left=P.data,right=Q.data;
 // Remember just an ordinal. Always test it on a current axis and
 // current vertices. Even a stale hint cannot eliminate a live contact.
 const map=w.separation??=new WeakMap();
 let hints=map.get(p);
 const last=hints?.get(q);
 if(last){
  const side=last<0,i=Math.abs(last)-1,h=(side?q:p).axes[i];
  if(h&&span149(side?right:left,i,h,(side?p:q).vertices)<=0){w.cached++;return 0}
 }
 let depth=Infinity,normal;
 for(let side=0;side<2;side++){
  const axes=(side?q:p).axes,other=(side?p:q).vertices,own=side?right:left;
  const fast=side?P.ordered:Q.ordered;
  let best=Infinity,axis,imin=0,imax=0;
  for(let j=0;j<axes.length;j++){
   let overlap;
   if(fast){
    const x=axes[j].x,y=axes[j].y;
    const a=other[imin=extreme(other,-x,-y,imin)],b=other[imax=extreme(other,x,y,imax)];
    overlap=Math.min(own[j*2+1]-(a.x*x+a.y*y),(b.x*x+b.y*y)-own[j*2])
   }else overlap=span149(own,j,axes[j],other);
   if(overlap<=0){
    if(!hints)map.set(p,hints=new WeakMap());
    hints.set(q,side?-1-j:j+1);return 0
   }
   if(overlap<best){best=overlap;axis=axes[j]}
  }
  if(best<=depth){depth=best;normal=axis}
 }
 w.axis=normal;
 return depth
}
// The common one-piece fracture has a triangular or quadrilateral
// contact proxy. Use its packed record and the original support objects.
function shard149(a,b,det){
 const p=a.parts[1],q=b.parts[1],w=det.contours;
 if(separated(p.bounds,q.bounds))return;
 // The original tri/quad kernel reads live corners directly. Packing
 // these tiny pairs costs more than skipping the compound traversal.
 return collide(p,q,det,measure(p,q,w))
}
// The stock shape has 16 vertices and 8 axes. Only independent
// projections run in SIMD. Resolve supports, events and impulses in order.
const capacity149=512;
function make149(){
 try{
  if(!root.sat149)return null;
  const bytes=Uint8Array.from(atob(root.sat149),c=>c.charCodeAt(0));
  const {sat,memory}=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
  memory.grow(Math.ceil((capacity149*(24+2*512))/65536)-1);
  return {sat,f:new Float64Array(memory.buffer),i:new Int32Array(memory.buffer),
   poses:new WeakMap(),a:[],b:[],n:0,stamp:0,calls:0,pairs:0}
 }catch{return null}
}
function address149(batch,p){
 let item=batch.poses.get(p);
 if(!item){item={stamp:-1,offset:0};batch.poses.set(p,item)}
 if(item.stamp!==batch.stamp){
  const f=batch.f,d=batch.pos;batch.pos+=64;
  item.offset=d*8;item.stamp=batch.stamp;
  for(let j=0;j<16;j++){
   const v=p.vertices[j];f[d+j]=v.x;f[d+16+j]=v.y
  }
  for(let j=0,k=d+32;j<8;j++,k+=4){
   const h=p.axes[j];f[k]=h.x;f[k+1]=h.y;f[k+2]=Infinity
  }
 }
 return item.offset
}
function push149(batch,p,q){
 const k=batch.n++;
 if(!k){batch.pos=capacity149*3;batch.stamp++}
 batch.a[k]=p;batch.b[k]=q;
 batch.i[k*6]=address149(batch,p);batch.i[k*6+1]=address149(batch,q)
}
function flush149(batch,det,n){
 const w=det.contours,out=det.collisions;
 try{batch.sat(batch.n);batch.calls++;batch.pairs+=batch.n}
 catch{batch.failed=true;w.batch149=null}
 for(let k=0;k<batch.n;k++){
  const p=batch.a[k],q=batch.b[k],depth=batch.f[k*3+1];
  batch.a[k]=batch.b[k]=null;
  if(!depth&&!batch.failed){stats.checks++;continue}
  const axis=batch.i[k*6+4];
  w.axis=(axis<8?p:q).axes[axis&7];
  const c=batch.failed?collide(p,q,det):collide(p,q,det,depth);
  if(c){c.face=n;out[n++]=c}
 }
 batch.n=0;return n
}

function measure(p,q,hit,gap=0){
 const a=p.vertices,b=q.vertices,an=a.length,bn=b.length;
 const a0=a[0],a1=a[1],a2=a[2],b0=b[0],b1=b[1],b2=b[2];
 let depth=Infinity,normal=null;
 for(let side=0;side<2;side++){
  const axes=side?q.axes:p.axes;
  let best=Infinity,axis;
  for(let i=0;i<axes.length;i++){
   const h=axes[i],x=h.x,y=h.y;
   const u=a0.x*x+a0.y*y,v=a1.x*x+a1.y*y,w=a2.x*x+a2.y*y;
   let lo=Math.min(u,v,w),hi=Math.max(u,v,w);
   for(let j=3;j<an;j++){
    const z=a[j].x*x+a[j].y*y;
    if(z<lo)lo=z;else if(z>hi)hi=z
   }
   const r=b0.x*x+b0.y*y,s=b1.x*x+b1.y*y,t=b2.x*x+b2.y*y;
   let low=Math.min(r,s,t),high=Math.max(r,s,t);
   for(let j=3;j<bn;j++){
    const z=b[j].x*x+b[j].y*y;
    if(z<low)low=z;else if(z>high)high=z
   }
   if(gap){
    if(hi+gap<low||high+gap<lo)return 0;
    continue
   }
   const overlap=Math.min(hi-low,high-lo);
   if(overlap<=0)return 0;
   if(overlap<best){best=overlap;axis=h}
  }
  if(best<=depth){depth=best;normal=axis}
 }
 if(hit)hit.axis=normal;
 return gap?1:depth
}
function insideConvex(vertices,p){
 let u=vertices[vertices.length-1];
 for(let i=0;i<vertices.length;i++){
  const v=vertices[i];
  if((p.x-u.x)*(v.y-u.y)+(p.y-u.y)*(u.x-v.x)>0)return false;
  u=v
 }
 return true
}
// Put up to two features in the solver's live support array. On a
// crossing without enclosed vertices, use the last tested face’s deepest vertex.
function supports(a,b,nx,ny,out,count){
 const vertices=b.vertices,c=a.position,len=vertices.length;
 let top=0,best=Infinity;
 // A cached corner is a hint, never a bound. Validate ties in original
 // order and leave tiny polygons on their tight straight scan.
 const old=opt149_2&&len>=8&&out[count];
 if(old&&vertices[old.index]===old){
  top=old.index;best=nx*(c.x-old.x)+ny*(c.y-old.y)
 }
 for(let i=0;i<len;i++){
  const v=vertices[i],d=nx*(c.x-v.x)+ny*(c.y-v.y);
  if(d<best||d===best&&i<top){best=d;top=i}
 }
 const first=vertices[top],prev=vertices[top?top-1:len-1],next=vertices[top+1===len?0:top+1];
 const neighbour=nx*(c.x-next.x)+ny*(c.y-next.y)<nx*(c.x-prev.x)+ny*(c.y-prev.y)?next:prev;
 if(!count)out[0]=first;
 if(insideConvex(a.vertices,first))out[count++]=first;
 if(count<2&&insideConvex(a.vertices,neighbour))out[count++]=neighbour;
 return count
}
// Pick support indices in packed coordinates. Only the chosen corners
// need their original live identities for friction and warm starts.
function insideRecord(a,k,x,y){
 const start=k+5,end=start+2*a[k+4];
 let u=a[end-2],v=a[end-1];
 for(let i=start;i<end;i+=2){
  const px=a[i],py=a[i+1];
  if((x-u)*(py-v)+(y-v)*(u-px)>0)return false;
  u=px;v=py
 }
 return true
}
function pick(a,i,b,j,c,vertices,nx,ny,out,count){
 const start=j+5,end=start+2*b[j+4];
 let top=start,best=Infinity;
 for(let k=start;k<end;k+=2){
  const d=nx*(c.x-b[k])+ny*(c.y-b[k+1]);
  if(d<best){best=d;top=k}
 }
 const prev=top===start?end-2:top-2,next=top+2===end?start:top+2;
 const other=nx*(c.x-b[next])+ny*(c.y-b[next+1])<nx*(c.x-b[prev])+ny*(c.y-b[prev+1])?next:prev;
 const first=vertices[(top-start)/2];
 if(!count)out[0]=first;
 if(insideRecord(a,i,b[top],b[top+1]))out[count++]=first;
 if(count<2&&insideRecord(a,i,b[other],b[other+1]))out[count++]=vertices[(other-start)/2];
 return count
}
function collide(p,q,det,depth=opt149_2&&p.vertices.length>=8&&q.vertices.length>=8?hinted149(p,q,det.contours):measure(p,q,det.contours),u,i,v,j){
 const work=det.contours;
 if(!u)stats.checks++;
 if(!depth)return null;
 const a=p.id<q.id?p:q,b=p.id<q.id?q:p;
 const pair=det.pairs?.find(a.id,b.id);
 let c=pair?.collision;
 if(!c){
  c=det.pairs?.freeHits?.pop();
  if(c){
   c.bodyA=a;c.bodyB=b;c.parentA=a.parent;c.parentB=b.parent;
   c.collided=true;c.face=0
  }else c={pair:null,bodyA:a,bodyB:b,parentA:a.parent,parentB:b.parent,
  collided:true,depth:0,face:0,normal:{x:0,y:0},tangent:{x:0,y:0},penetration:{x:0,y:0},
  supports:[null,null],supportCount:0}
 }
 let {x,y}=work.axis;
 if(x*(b.position.x-a.position.x)+y*(b.position.y-a.position.y)>=0){x=-x;y=-y}
 c.depth=depth;c.interior=false;c.patch=-1;
 c.normal.x=x;c.normal.y=y;
 c.tangent.x=-y;c.tangent.y=x;
 c.penetration.x=x*depth;c.penetration.y=y*depth;
 let count;
 if(u){
  if(a!==p){const d=u,k=i;u=v;i=j;v=d;j=k}
  count=pick(u,i,v,j,a.position,b.vertices,x,y,c.supports,0);
  if(count<2)count=pick(v,j,u,i,b.position,a.vertices,-x,-y,c.supports,count)
 }else{
  count=supports(a,b,x,y,c.supports,0);
  if(count<2)count=supports(b,a,-x,-y,c.supports,count)
 }
 c.supportCount=count||1;
 return c
}
function contains(b,p){
 const {x,y}=p,box=b.bounds;
 if(x<box.min.x||x>box.max.x||y<box.min.y||y>box.max.y)return false;
 const ids=b.parts.length>20?range(b,x,y,x,y):null;
 for(let k=ids?0:first(b);k<(ids?ids.length:b.parts.length);k++){
  const part=b.parts[ids?ids[k]:k],r=part.bounds;
  if(x>=r.min.x&&x<=r.max.x&&y>=r.min.y&&y<=r.max.y&&insideConvex(part.vertices,p))return true
 }
 return false
}
// Picking and jelly packing use the same material tests. For a hinge
// return the first intersecting span per obstacle, in its original order.
function firstDepth(part,b){
 if(separated(part.bounds,b.bounds))return 0;
 const {min,max}=part.bounds;
 const ids=b.parts.length>20?range(b,min.x,min.y,max.x,max.y):null;
 for(let k=ids?0:first(b);k<(ids?ids.length:b.parts.length);k++){
  const q=b.parts[ids?ids[k]:k];
  if(separated(part.bounds,q.bounds))continue;
  const depth=measure(q,part,null);
  if(depth)return depth
 }
 return 0
}
// A gap is specified along SAT normals. At a sharp corner its Cartesian
// reach may exceed the gap. Bound the miter by two independent normals.
// Rectangle masks need sqrt(2), very thin wedges may need much more.
function reach(body){
 const t=trees.get(body);
 if(t?.reach)return t.reach;
 let factor=1;
 for(let i=first(body);i<body.parts.length;i++){
  const axes=body.parts[i].axes,h=axes[0];
  let sine=0;
  for(let j=1;j<axes.length;j++)sine=Math.max(sine,Math.abs(h.x*axes[j].y-h.y*axes[j].x));
  factor=Math.max(factor,2/sine)
 }
 if(t)t.reach=factor;
 return factor
}
const neighbours159=[];
function near(a,b,gap=0){
 if(a.parts.length<=2&&b.parts.length<=2){
  stats.checks++;return !!measure(a.parts[first(a)],b.parts[first(b)],null,gap)
 }
 const stride=b.parts.length;
 if(gap){
  tree(a);tree(b)
 }
 const pad=gap?gap*Math.min(reach(a),reach(b))+1e-7:0;
 const ids=candidates(a,b,0,0,0,0,pad,neighbours159);
 for(let k=0;k<ids.length;k++){
  const id=ids[k];
  stats.checks++;
  if(measure(a.parts[Math.floor(id/stride)],b.parts[id%stride],null,gap))return true
 }
 return false
}
// Project directly from compact records. Preserve both the within-face
// tie order and the preference for the second shape at equal depth.
// Triangles carry a duplicate last corner in the fourth lane. In
// this common case the data layout is fixed, including the first axis.
// Larger convex pieces keep the general projection in measure().
function packedDepth(a,i,ae,b,j,be,work,axes,pos){
 const ax0=a[i+5],ay0=a[i+6],ax1=a[i+7],ay1=a[i+8];
 const ax2=a[i+9],ay2=a[i+10],ax3=a[i+11],ay3=a[i+12];
 const bx0=b[j+5],by0=b[j+6],bx1=b[j+7],by1=b[j+8];
 const bx2=b[j+9],by2=b[j+10],bx3=b[j+11],by3=b[j+12];
 // The last separating axis is a hint, not a stored collision result.
 // Check it on the live geometry. If the part changed, the index is
 // either out of range or another valid axis of this same part.
 if(axes){
  const prior=axes[pos];
  if(prior){
   const h=prior<0?b:a,m=prior<0?j+11-prior*2:i+11+prior*2;
   if(m<(prior<0?be:ae)){
    const x=h[m],y=h[m+1];
    const u=ax0*x+ay0*y,v=ax1*x+ay1*y,w=ax2*x+ay2*y,z=ax3*x+ay3*y;
    const r=bx0*x+by0*y,s=bx1*x+by1*y,t=bx2*x+by2*y,o=bx3*x+by3*y;
    if(Math.max(u,v,w,z)<=Math.min(r,s,t,o)||Math.max(r,s,t,o)<=Math.min(u,v,w,z)){
     work.cached++;return 0
    }
   }
   axes[pos]=0
  }
 }
 let depth=Infinity,nx=0,ny=0;
 for(let side=0;side<2;side++){
  const h=side?b:a,end=side?be:ae;
  let best=Infinity,ax=0,ay=0;
  for(let m=side?j+13:i+13;m<end;m+=2){
   const x=h[m],y=h[m+1];
   const u=ax0*x+ay0*y,v=ax1*x+ay1*y,w=ax2*x+ay2*y,z=ax3*x+ay3*y;
   const r=bx0*x+by0*y,s=bx1*x+by1*y,t=bx2*x+by2*y,o=bx3*x+by3*y;
   // Compare each pair of finite projections once for both extrema.
   const hi0=u>v?u:v,lo0=u>v?v:u,hi1=w>z?w:z,lo1=w>z?z:w;
   const hi2=r>s?r:s,lo2=r>s?s:r,hi3=t>o?t:o,lo3=t>o?o:t;
   const left=(hi0>hi1?hi0:hi1)-(lo2<lo3?lo2:lo3);
   const right=(hi2>hi3?hi2:hi3)-(lo0<lo1?lo0:lo1);
   const overlap=left<right?left:right;
   if(overlap<=0){
    if(axes)axes[pos]=side?(j+11-m)/2:(m-i-11)/2;
    return 0
   }
   if(overlap<best){best=overlap;ax=x;ay=y}
  }
  if(best<=depth){depth=best;nx=ax;ny=ay}
 }
 work.vector.x=nx;work.vector.y=ny;work.axis=work.vector;
 return depth
}
// A short neighbour list for repeatedly touching, finely split contours.
// Validate every tight box once per live geometry frame. A change to an
// interior span can invalidate the list even with identical parent poses.
// The envelope is only a negative filter, never a cached contact or normal.
function envelope(g){
 let e=g.envelope;
 if(e&&e.frame===g.frame)return e;
 const n=g.used,data=g.data,offset=g.offsets;
 if(!e)e=g.envelope={links:new WeakMap(),version:0,size:0};
 e.frame=g.frame;
 let box=e.box;
 if(e.count===n){
  let i=1;
  for(;i<n;i++){
   const j=4*i,k=offset[i];
   if(data[k]<box[j]||data[k+1]>box[j+1]||data[k+2]<box[j+2]||data[k+3]>box[j+3])break
  }
  if(i===n)return e
 }else{
  e.count=n;e.box=box=new Float64Array(4*n)
 }
 e.version++;
 let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
 for(let i=1;i<n;i++){
  const j=4*i,k=offset[i];
  l=Math.min(l,box[j]=data[k]-.85);r=Math.max(r,box[j+1]=data[k+1]+.85);
  t=Math.min(t,box[j+2]=data[k+2]-.85);b=Math.max(b,box[j+3]=data[k+3]+.85)
 }
 box[0]=l;box[1]=r;box[2]=t;box[3]=b;
 return e
}
// A second, live hierarchy for packed convex spans. Unlike the outer
// boundary tree it must also see refits of an interior span. Index the
// padded boxes on demand, once per revision. Four consecutive strips per
// leaf, four leaves per branch. Walk in material order so equal contacts
// and friction impulses are resolved in exactly the original order.
function buildLevels(e){
 if(e.root===e.version)return;
 e.root=e.version;
 const x=e.box,count=Math.ceil((e.count-1)/4),end=4*count;
 if(!e.levels||e.levels.length<end+4*Math.ceil(count/4))e.levels=new Float64Array(end+4*Math.ceil(count/4));
 const q=e.levels;
 for(let level=0;level<2;level++){
  const src=level?q:x,limit=level?end:x.length;
  for(let i=level?0:4,k=level?end:0;i<limit;i+=16,k+=4){
   let l=src[i],r=src[i+1],u=src[i+2],d=src[i+3];
   for(let j=i+4;j<i+16&&j<limit;j+=4){
    l=Math.min(l,src[j]);r=Math.max(r,src[j+1]);
    u=Math.min(u,src[j+2]);d=Math.max(d,src[j+3])
   }
   q[k]=l;q[k+1]=r;q[k+2]=u;q[k+3]=d
  }
 }
 e.top=end;e.end=end+4*Math.ceil(count/4)
}
function clip(e,l,r,u,d,out,work){
 const q=e.levels,y=e.box;
 let m=0;
 for(let group=e.top;group<e.end;group+=4){
  if(l>q[group+1]||r<q[group]||u>q[group+3]||d<q[group+2])continue;
  const first=(group-e.top)*4,until=Math.min(e.top,first+16);
  for(let h=first;h<until;h+=4){
   if(l>q[h+1]||r<q[h]||u>q[h+3]||d<q[h+2])continue;
   const start=h*4+4,end=Math.min(y.length,start+16);
   for(let j=start;j<end;j+=4){
    if(l>y[j+1]||r<y[j]||u>y[j+3]||d<y[j+2])continue;
    out[m++]=j
   }
  }
 }
 work.indexed++;
 return m
}
function neighbours(a,b,work){
 const left=envelope(a),right=envelope(b);
 let pair=left.links.get(right);
 if(pair&&pair.l===left.version&&pair.r===right.version){
  work.reused++;
  return pair
 }
 const x=left.box,y=right.box,candidates=work.spans,out=work.nearby;
 let count=0,end=0;
 const tree=right.count>=17;
 if(tree){
  buildLevels(right);
  count=clip(right,x[0],x[1],x[2],x[3],candidates,work)
 }else for(let j=4;j<y.length;j+=4){
  if(y[j]>x[1]||y[j+1]<x[0]||y[j+2]>x[3]||y[j+3]<x[2])continue;
  candidates[count++]=j
 }
 let possible=0;
 const useLeft=left.count>=33;
 if(useLeft)buildLevels(left);
 const length=useLeft?clip(left,y[0],y[1],y[2],y[3],work.window,work):left.count-1;
 for(let h=0;h<length;h++){
  const i=useLeft?work.window[h]:4*(h+1);
  const l=x[i],r=x[i+1],u=x[i+2],d=x[i+3];
  if(l>y[1]||r<y[0]||u>y[3]||d<y[2])continue;
  possible+=count;
  const narrow=tree&&count>=12;
  const ids=narrow?work.local:candidates;
  const size=narrow?clip(right,l,r,u,d,ids,work):count;
  for(let k=0;k<size;k++){
   const j=ids[k];
   if(!narrow&&(l>y[j+1]||r<y[j]||u>y[j+3]||d<y[j+2]))continue;
   // Dense overlaps use the ordinary block walk. Cap both storage and
   // the cost of constructing a list for a deeply interlocked pair.
   if(end===out.length)return null;
   out[end++]=i/4;out[end++]=j/4
  }
 }
 if(!pair){
  // Keep the memory footprint bounded even when one fragment travels
  // through many different piles. Old records are only acceleration hints.
  if(left.size>=32){left.links=new WeakMap();left.size=0}
  left.size++;
  pair={indices:new Uint16Array(Math.max(8,end))};
  left.links.set(right,pair)
 }
 if(pair.indices.length<end)pair.indices=new Uint16Array(Math.min(out.length,2*end));
 for(let i=0;i<end;i++)pair.indices[i]=out[i];
 if(!pair.axes||pair.axes.length<end/2)pair.axes=new Int8Array(pair.indices.length/2);
 else pair.axes.fill(0,0,end/2);
 pair.length=end;pair.possible=possible;pair.l=left.version;pair.r=right.version;
 work.rebuilt++;
 return pair
}
function compound(a,b,det,work,n,ids159){
 const left=a.parts,right=b.parts,out=det.collisions,candidates=work.spans;
 const ga=Geometry.read(a,work.frame),gb=Geometry.read(b,work.frame);
 const x=ga.data,y=gb.data,aa=ga.offsets,bb=gb.offsets;
 if(ids159){
  const stride=right.length;
  work.tested+=ids159.length;work.possible+=size(a)*size(b);
  for(let h=0;h<ids159.length;h++){
   const id=ids159[h],i=Math.floor(id/stride),j=id%stride,k=aa[i],m=bb[j];
   if(x[k]>y[m+1]||x[k+1]<y[m]||x[k+2]>y[m+3]||x[k+3]<y[m+2])continue;
   work.exact++;
   const depth=x[k+4]<=4&&y[m+4]<=4?packedDepth(x,k,aa[i+1],y,m,bb[j+1],work)
    :measure(left[i],right[j],work);
   if(depth)out[n++]=collide(left[i],right[j],det,depth,x,k,y,m)
  }
  return n
 }
 const min=a.bounds.min,max=a.bounds.max;
 if(left.length*right.length>=196&&a.speed<1.5&&b.speed<1.5&&
    Math.abs(a.angularVelocity)<.035&&Math.abs(b.angularVelocity)<.035){
  const pair=neighbours(ga,gb,work);
  if(pair){
   const ids=pair.indices,lo=b.bounds.min,hi=b.bounds.max;
   work.possible+=pair.possible;work.tested+=pair.length/2;
   for(let h=0;h<pair.length;h+=2){
    const i=ids[h],j=ids[h+1],k=aa[i],m=bb[j];
    if(x[k]>y[m+1]||x[k+1]<y[m]||x[k+2]>y[m+3]||x[k+3]<y[m+2])continue;
    if(x[k]>hi.x||x[k+1]<lo.x||x[k+2]>hi.y||x[k+3]<lo.y||
       y[m]>max.x||y[m+1]<min.x||y[m+2]>max.y||y[m+3]<min.y)continue;
    work.exact++;
    const depth=x[k+4]<=4&&y[m+4]<=4?packedDepth(x,k,aa[i+1],y,m,bb[j+1],work,pair.axes,h/2)
     :measure(left[i],right[j],work);
    if(depth)out[n++]=collide(left[i],right[j],det,depth,x,k,y,m)
   }
   return n
  }
 }
 let count=0;
 for(let j=1;j<right.length;j++){
  const k=bb[j];
  if(y[k]>max.x||y[k+1]<min.x||y[k+2]>max.y||y[k+3]<min.y)continue;
  candidates[count++]=j
 }
 if(!count)return n;
 // Consecutive spans in a fracture usually occupy neighbouring strips.
 // Group only the candidates inside this pair's window. Never sort them:
 // the solver warm start depends on their original order.
 const blocks=work.blocks;
 const grouped=count>=8;
 if(grouped)for(let h=0;h<count;h+=4){
  const k=bb[candidates[h]],end=Math.min(h+4,count);
  let l=y[k],r=y[k+1],u=y[k+2],d=y[k+3];
  for(let t=h+1;t<end;t++){
   const j=bb[candidates[t]];
   if(y[j]<l)l=y[j];if(y[j+1]>r)r=y[j+1];
   if(y[j+2]<u)u=y[j+2];if(y[j+3]>d)d=y[j+3]
  }
  blocks[h]=l;blocks[h+1]=r;blocks[h+2]=u;blocks[h+3]=d
 }
 const lo=b.bounds.min,hi=b.bounds.max;
 for(let i=1;i<left.length;i++){
  const k=aa[i],l=x[k],r=x[k+1],u=x[k+2],d=x[k+3];
  if(l>hi.x||r<lo.x||u>hi.y||d<lo.y)continue;
  work.possible+=count;
  for(let first=0;first<count;){
   const end=grouped?Math.min(first+4,count):count;
   if(grouped&&(l>blocks[first+1]||r<blocks[first]||u>blocks[first+3]||d<blocks[first+2])){
    first=end;continue
   }
   work.tested+=end-first;
   for(let h=first;h<end;h++){
    const j=candidates[h],m=bb[j];
    if(l>y[m+1]||r<y[m]||u>y[m+3]||d<y[m+2])continue;
    work.exact++;
    const depth=x[k+4]<=4&&y[m+4]<=4?packedDepth(x,k,aa[i+1],y,m,bb[j+1],work)
     :measure(left[i],right[j],work);
    if(depth)out[n++]=collide(left[i],right[j],det,depth,x,k,y,m)
   }
   first=end
  }
 }
 return n
}
// Preserve support order for warm-starting the contact solver.
// Only visit spans in the common window of the two bodies.
function contacts(a,b,det,work,n,ids){
 const left=a.parts,right=b.parts,out=det.collisions,stride=right.length;
 if(ids){
  for(let k=0;k<ids.length;k++){
   const id=ids[k],p=left[Math.floor(id/stride)],q=right[id%stride];
   const contact=collide(p,q,det);
   if(contact)out[n++]=contact
  }
 }else for(let i=first(a);i<left.length;i++){
  const p=left[i];
  for(let j=first(b);j<stride;j++){
   const q=right[j];
   if(separated(p.bounds,q.bounds))continue;
   const contact=collide(p,q,det);
   if(contact)out[n++]=contact
  }
 }
 return n
}
function stable(b){
 return b.art&&(!b.art.flex||b.art.flex.idle>=4)
}
// A parent pair arrives contiguously from the sweep. Merge its parallel
// constraints before the solver reorders them by age. Distinct corners,
// penetration depths and source events remain available to the materials.
// Bound the per-hit scan even for a deeply interlocked complex outline.
function group(hits,first,end,work){
 const faces=work.faces;
 let n=0,reverse=-1;
 for(let i=first;i<end;i++){
  const c=hits[i],normal=c.normal;
  // Convex part IDs may interleave after a refit. Never share a
  // projected pressure with the reversed ordering of the same parents.
  if(c.parentA===hits[first].parentA)c.patch=first;
  else{
   if(reverse<0)reverse=i;
   c.patch=reverse
  }
  // Reuse a persistent face only when its leader is in this same
  // live run and still has the identical ordered parents and normal.
  const anchor=first+c.leader;
  if(anchor>=first&&anchor<i&&c.pair?.isActive){
   const h=hits[anchor];
   if(h.face===anchor&&h.parentA===c.parentA&&h.parentB===c.parentB&&
      h.normal.x===normal.x&&h.normal.y===normal.y){
    c.face=anchor;work.faceHits++;continue
   }
  }
  let j=0;
  for(;j<n;j++){
   const h=hits[faces[j]];
   if(h.parentA===c.parentA&&h.parentB===c.parentB&&
      h.normal.x===normal.x&&h.normal.y===normal.y)break
  }
  c.leader=j<n?faces[j]-first:-1;
  if(j<n)c.face=faces[j];
  else{
   c.face=i;
   if(n<16)faces[n++]=i
  }
 }
}
// A row of neighbouring cut cells can touch the same face several
// times. Keep the two outside levers and the deepest support on each
// normal. A row is a whole pair of convex parts, with up to two points.
// Only mark solver rows: the original supports still drive impact events.
function supportsOfFace(hits,first,end,work){
 const patches=work.patches;
 const {parentA:left,parentB:right}=hits[first];
 const unit=Math.min(left.art?.s||60,right.art?.s||60);
 for(let i=first;i<end;i++){
  const c=hits[i],key=c.face-first,n=c.normal,a=c.supports[0];
  if(c.bodyA.isSensor||c.bodyB.isSensor)return;
  const x=n.x*a.y-n.y*a.x,b=c.supportCount===2?c.supports[1]:a;
  const y=n.x*b.y-n.y*b.x,lo=Math.min(x,y),hi=Math.max(x,y);
  const p=patches[key]??={};
  if(c.face===i){
   p.low=p.high=p.deep=i;p.min=lo;p.max=hi;
   p.plane=n.x*a.x+n.y*a.y;
   p.count=Math.abs(n.x*b.x+n.y*b.y-p.plane)<=unit*.05?1:0;
   continue
  }
  // Don't bridge a notch or substitute a corner on a different ledge.
  if(!p.count||lo>p.max+unit*2/15||hi<p.min-unit*2/15||
     Math.abs(n.x*a.x+n.y*a.y-p.plane)>unit*.05||Math.abs(n.x*b.x+n.y*b.y-p.plane)>unit*.05){
   p.count=0;continue
  }
  p.count++;
  if(lo<p.min){p.min=lo;p.low=i}
  if(hi>p.max){p.max=hi;p.high=i}
  if(c.depth>hits[p.deep].depth)p.deep=i
 }
 for(let i=first;i<end;i++){
  const c=hits[i],p=patches[c.face-first];
  if(p&&p.count>=3&&p.low!==i&&p.high!==i&&p.deep!==i)c.interior=true
 }
}
// Two additional supporting intervals of the outside skin (8-DOP).
// Only extremal corners can contribute. A wall buried between two
// neighbouring strips cannot form a face of this outline. Derive it
// directly from live material (even if a tool has not refitted the rim).
function outline(b,frame){
 const g=Geometry.read(b,frame);
 if(g.skinFrame===frame)return g;
 const v=g.data,offset=g.offsets;
 let l=Infinity,r=-Infinity,t=Infinity,d=-Infinity;
 for(let i=1;i<g.used;i++){
  const k=offset[i],end=k+5+2*v[k+4];
  for(let j=k+5;j<end;j+=2){
   const u=v[j]+v[j+1],w=v[j]-v[j+1];
   if(u<l)l=u;if(u>r)r=u;if(w<t)t=w;if(w>d)d=w
  }
 }
 g.skinFrame=frame;g.l=l;g.r=r;g.t=t;g.d=d;
 return g
}
function outside(a,b,frame){
 const p=outline(a,frame),q=outline(b,frame);
 return p.l>q.r+eps||q.l>p.r+eps||p.t>q.d+eps||q.t>p.d+eps
}
function search(det,frame=Geometry.begin(),bodies=det.bodies){
 const work=det.contours;
 const out=det.collisions;
 let n=0;
 work.faceHits=work.indexed=work.cached=work.pruned=0;
 work.frame=frame;work.possible=work.tested=work.exact=work.reused=work.rebuilt=0;
 bodies.sort(byLeftEdge);
 // Preserve the stable sweep order (including ties). A stationary row
 // can jump directly to the next awake body. Keep every moving/fixed
 // and moving/moving combination, including contacts across cell edges.
 let next;
 if(bodies.length>=48){
  if(!(work.nextMoving?.length>=bodies.length+1))work.nextMoving=new Uint32Array(2*bodies.length+1);
  next=work.nextMoving;
  let j=bodies.length;next[j]=j;
  for(let i=j-1;i>=0;i--){
   const b=bodies[i];if(!b.isSleeping&&!b.isStatic)j=i;
   next[i]=j
  }
 }
 let batch=null;
 if(opt149_3&&bodies.length>=96){
  if(work.batch149===undefined)work.batch149=make149();
  batch=work.batch149
 }
 for(let i=0;i<bodies.length;i++){
  const a=bodies[i],box=a.bounds,fixed=a.isStatic||a.isSleeping;
  const jump=fixed&&next;
  for(let j=jump?jump[i+1]:i+1;j<bodies.length;j=jump?jump[j+1]:j+1){
   const b=bodies[j],other=b.bounds;
   if(other.min.x>box.max.x)break;
   if(box.max.y<other.min.y||box.min.y>other.max.y||fixed&&(b.isStatic||b.isSleeping)||
      !Runtime.canCollide(a.collisionFilter,b.collisionFilter))continue;
   const x=a.parts.length,y=b.parts.length;
   if(batch&&!batch.failed&&x===1&&y===1&&a.vertices.length===16&&b.vertices.length===16&&a.axes.length===8&&b.axes.length===8){
    push149(batch,a,b);
    if(batch.n===capacity149)n=flush149(batch,det,n);
    continue
   }
   if(batch?.n)n=flush149(batch,det,n);
   if(opt149_3&&x===2&&y===2&&a.parts[1].vertices.length<=4&&b.parts[1].vertices.length<=4){
    const c=shard149(a,b,det);
    if(c){c.face=n;out[n++]=c}
    continue
   }
   if(x===1&&y===1){
    const c=collide(a,b,det);
    if(c){c.face=n;out[n++]=c}
    continue
   }
   // Keep the temporal neighbour cache on small resting pairs. Large
   // pairs share one candidate list from broad phase through exact SAT.
   const complex=x>work.limit||y>work.limit||x*y>=256&&(a.speed>=1.5||b.speed>=1.5);
   if(x*y>=196&&x<=threshold&&y<=threshold&&a.art?.mesh?.rects&&b.art?.mesh?.rects&&outside(a,b,frame)){
    work.pruned++;continue
   }
   const ids=complex?work.candidates:null;
   if(ids&&!overlaps(a,b,work,ids))continue;
   const begin=n;
   n=x>2&&y>2&&x*y>=36&&x*y<40000?compound(a,b,det,work,n,ids):contacts(a,b,det,work,n,ids);
   if(n===begin+1)out[begin].face=begin;
   else if(n>begin){
    group(out,begin,n,work);
    if(n>=begin+3&&work.reduce&&!work.reduce.has(a)&&!work.reduce.has(b)&&!a.isStatic&&!b.isStatic&&!a.isSensor&&!b.isSensor)
     supportsOfFace(out,begin,n,work)
   }
  }
 }
 if(batch?.n)n=flush149(batch,det,n);
 stats.checks+=work.exact;
 out.length=n;
 return out
}
// Sweep one convex part along a translation. Each separating axis gives a
// time interval of overlap. Intersect them to catch even a thin moving edge.
// The offset is virtual so that testing a group never mutates its members.
function sweepPart(a,b,x,y,dx,dy,hit){
 stats.checks++;
 const left=a.bounds.min,right=a.bounds.max,lo=b.bounds.min,hi=b.bounds.max;
 // At zero TOI only initial overlaps can replace the winning normal.
 if(hit.t===0&&(right.x+x<lo.x||left.x+x>hi.x||right.y+y<lo.y||left.y+y>hi.y))return;
 if(right.x+x+Math.max(0,dx)<lo.x||left.x+x+Math.min(0,dx)>hi.x||
    right.y+y+Math.max(0,dy)<lo.y||left.y+y+Math.min(0,dy)>hi.y)return;
 let enter=-Infinity,exit=1,nx=0,ny=0,depth=Infinity,px=0,py=0,span=0,overlapSpan=0,width=0,overlapWidth=0;
 const av=a.vertices,bv=b.vertices;
 for(let i=0;i<2;i++){
  const axes=i?b.axes:a.axes;
  for(let j=0;j<axes.length;j++){
  const u=axes[j].x,v=axes[j].y,speed=dx*u+dy*v;
  const h=av[0].x*u+av[0].y*v,k=av[1].x*u+av[1].y*v,w=av[2].x*u+av[2].y*v;
  let amin=Math.min(h,k,w),amax=Math.max(h,k,w);
  const e=bv[0].x*u+bv[0].y*v,f=bv[1].x*u+bv[1].y*v,g=bv[2].x*u+bv[2].y*v;
  let bmin=Math.min(e,f,g),bmax=Math.max(e,f,g);
  for(let m=3;m<av.length;m++){
   const t=av[m].x*u+av[m].y*v;amin=Math.min(amin,t);amax=Math.max(amax,t)
  }
  for(let m=3;m<bv.length;m++){
   const t=bv[m].x*u+bv[m].y*v;bmin=Math.min(bmin,t);bmax=Math.max(bmax,t)
  }
  const shift=x*u+y*v,l=bmin-amax-shift,r=bmax-amin-shift;
  if(Math.abs(speed)<1e-8){
   if(l>=-1e-6||r<=1e-6)return
  }else{
   const t=(speed>0?l:r)/speed;
   exit=Math.min(exit,(speed>0?r:l)/speed);
   if(t>enter){
    width=amax-amin+bmax-bmin;span=Math.min(amax-amin,bmax-bmin);
    enter=t;nx=speed>0?-u:u;ny=speed>0?-v:v
   }
   if(enter>=exit||enter>=hit.t||exit<=0)return
  }
  if(-l<depth||r<depth){
   overlapWidth=amax-amin+bmax-bmin;overlapSpan=Math.min(amax-amin,bmax-bmin);
   if(-l<=r){depth=-l;px=-u;py=-v}else{depth=r;px=u;py=v}
  }
 }
 }
 // Allow a tiny initial overlap. Always allow separating motion.
 if(enter<0){
  if(dx*px+dy*py>=-1e-7)return;
  nx=px;ny=py;enter=0
 }
 hit.width=enter===0?overlapWidth:width;
 hit.span=enter===0?overlapSpan:span;
 hit.overlap=enter===0?Math.max(0,depth):0;hit.t=enter;hit.x=nx;hit.y=ny;hit.body=b.parent
}

// Sweep the same spans for a point joint and an actual throw.
// Only the flight test may stop at the first positive hit.
function sweep(a,b,x,y,dx,dy,hit,work,any=false){
 if(a.parts.length<=2&&b.parts.length<=2){
  sweepPart(a.parts[first(a)],b.parts[first(b)],x,y,dx,dy,hit);return
 }
 const horizon=Math.min(1,Math.max(0,hit.t));
 const ids=candidates(a,b,x,y,dx*horizon,dy*horizon,1e-7,work.swept),stride=b.parts.length;
 for(let k=0;k<ids.length;k++){
  const id=ids[k];
  sweepPart(a.parts[Math.floor(id/stride)],b.parts[id%stride],x,y,dx,dy,hit);
  // More than one initially overlapping span can yield t=0. The last
  // inward-facing one supplies the normal, width and compression.
  if(any&&hit.t<1)return
 }
}
// A velocity-padded bounding box is only a candidate. Project both shapes
// over the same time interval. Unlike a pointer sweep, keep initial overlap
// and grazing contact. Include uncertainty from turning and acceleration.
// Interpolate a vertex between its current pose and its rotated endpoint.
// The interpolation error of a circular arc is bounded by radius*w²/8.
// Extend the interval for torque, drag and forces we have not integrated yet.
function flightMargin(b,g,chord=false){
 if(b.isStatic)return 0;
 const h=Runtime.delta*b.timeScale,h2=h*h,r=b.bounds,p=b.positionImpulse,q=b.constraintImpulse;
 const angle=Math.abs(b.angularVelocity),drag=b.frictionAir+Math.abs(1-b.timeScale);
 const turn=(chord?angle*(angle/8+drag):angle)+Math.abs(b.torque*b.inverseInertia)*h2+2*Math.abs(q.angle);
 const spin=turn?Math.hypot(Math.max(b.position.x-r.min.x,r.max.x-b.position.x),
  Math.max(b.position.y-r.min.y,r.max.y-b.position.y))*Math.min(turn,2):0;
 return .05+spin+Math.hypot(p.x,p.y)+2*Math.hypot(q.x,q.y)+
  h2*Math.hypot(g.x*g.scale+b.force.x*b.inverseMass,g.y*g.scale+b.force.y*b.inverseMass)+
  Math.hypot(b.velocity.x,b.velocity.y)*drag
}
// Swept SAT on the actual convex pieces. For each fixed axis interpolate
// upper/lower supports, clipping a common time window across both bodies.
// Never discard initial overlap, tangency or a possible rotating-tip hit.
function possibleFlight(a,b,dx,dy,pad,ca,sa,cb,sb){
 stats.checks++;
 let enter=0,exit=1;
 const pa=a.parent.position,pb=b.parent.position;
 for(let side=0;side<2;side++)for(const axis of (side?b:a).axes){
  const u=axis.x,v=axis.y,speed=dx*u+dy*v;
  const ax=ca*u+sa*v,ay=ca*v-sa*u,bx=cb*u+sb*v,by=cb*v-sb*u;
  let al=Infinity,ar=-Infinity,bl=Infinity,br=-Infinity;
  let la=Infinity,ra=-Infinity,lb=Infinity,rb=-Infinity;
  for(const p of a.vertices){
   const x=p.x-pa.x,y=p.y-pa.y,s=x*u+y*v,t=x*ax+y*ay;
   if(s<al)al=s;if(s>ar)ar=s;if(t<la)la=t;if(t>ra)ra=t
  }
  for(const p of b.vertices){
   const x=p.x-pb.x,y=p.y-pb.y,s=x*u+y*v,t=x*bx+y*by;
   if(s<bl)bl=s;if(s>br)br=s;if(t<lb)lb=t;if(t>rb)rb=t
  }
  const offset=(pb.x-pa.x)*u+(pb.y-pa.y)*v;
  const left=offset+bl-ar-pad,right=al-offset-br-pad;
  const endL=offset+lb-ra-speed-pad,endR=la-offset-rb+speed-pad;
  if(left>0){
   if(endL>0)return false;
   enter=Math.max(enter,left/(left-endL))
  }else if(endL>0)exit=Math.min(exit,left/(left-endL));
  if(right>0){
   if(endR>0)return false;
   enter=Math.max(enter,right/(right-endR))
  }else if(endR>0)exit=Math.min(exit,right/(right-endR));
  if(enter>exit)return false
 }
 return true
}
function missesFlight(a,b,dx,dy,g){
 const pad=flightMargin(a,g,true)+flightMargin(b,g,true);
 const ca=Math.cos(a.angularVelocity),sa=Math.sin(a.angularVelocity);
 const cb=Math.cos(b.angularVelocity),sb=Math.sin(b.angularVelocity);
 if(!possibleFlight(a,b,dx,dy,pad,ca,sa,cb,sb))return true;
 const x=a.parts,y=b.parts;
 if(x.length===1&&y.length===1)return false;
 // The old product cutoff forced high-rate slices even for flights
 // through holes. Keep the same angular/force envelope for every size.
 const margin=flightMargin(a,g)+flightMargin(b,g);
 const ids=candidates(a,b,0,0,dx,dy,margin,flightIds);
 for(let k=0;k<ids.length;k++){
  const id=ids[k];
  if(possibleFlight(x[Math.floor(id/y.length)],y[id%y.length],dx,dy,pad,ca,sa,cb,sb))return false
 }
 return true
}
const flightIds=[];
// A free splinter may be well inside a hole in a stationary compound.
// Only reject if the entire padded corridor misses every solid span.
// Leave linked, driven and fluid-loaded scenes on the conservative path.
function clearFlight(a,b,dx,dy,engine){
 if(!stable(b)||a.timeScale!==1||engine.timing.timeScale!==1||b.velocity.x||b.velocity.y)return false;
 const box=a.bounds,g=engine.gravity,h2=Runtime.delta**2;
 const radius=Math.hypot(box.max.x-box.min.x,box.max.y-box.min.y);
 const margin=1+h2*(Math.hypot(g.x,g.y)*g.scale+Math.hypot(a.force.x,a.force.y)*a.inverseMass)
  +radius*(Math.abs(a.angularVelocity)+Math.abs(a.torque*a.inverseInertia)*h2)
  +Math.hypot(a.positionImpulse.x,a.positionImpulse.y);
 const l=box.min.x+Math.min(0,dx)-margin,u=box.min.y+Math.min(0,dy)-margin;
 const r=box.max.x+Math.max(0,dx)+margin,d=box.max.y+Math.max(0,dy)+margin;
 return !range(b,l,u,r,d).length
}
function attach(det,limit=threshold){
 det.contours={limit,axis:null,vector:{x:0,y:0},blocks:[],possible:0,tested:0,exact:0,frame:0,faces:[],candidates:[],swept:[],spans:[],local:[],flight:{t:1,body:null}}
 det.contours.nearby=new Uint16Array(512)
 det.contours.indexed=det.contours.pruned=det.contours.cached=0
 det.contours.window=[];
 det.contours.patches=[]
}
// An already detected contact on a compact solid can span many internal seams.
function compact(b){
 if(b.parts.length===1)return true;
 if(b.art?.mesh?.loops?.length>1)return false;
 const v=b.vertices;
 let area=0,p=v[v.length-1];
 for(const q of v){area+=p.x*q.y-p.y*q.x;p=q}
 // Require at least 83% material coverage of the enclosing hull.
 return b.area>=Math.abs(area)*.5*.83
}
const api={corridors,candidates,range,stats,reset,measure,compact,sweepPart,attach,search,boundary,overlaps,contains,insideConvex,near,firstDepth,sweep,clearFlight,flightMargin,missesFlight};
if(typeof module!=='undefined')module.exports=api;else root.Contours=api
})(globalThis,typeof require==='function'?require('./world.js'):globalThis.KubikiWorld);
