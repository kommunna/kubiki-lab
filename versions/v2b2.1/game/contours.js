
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
const api={candidates,range,stats,reset,measure,boundary,overlaps,contains,insideConvex,near,firstDepth};
root.Contours=api;
})(globalThis,globalThis.KubikiWorld);
