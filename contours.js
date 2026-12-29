'use strict';
// Material boundaries, convex contacts and continuous translation tests.
// Operate on the same live geometry as the tools and deformation system.
(function(root,M){
const {Detector}=M;
const skins=new WeakMap();
// Small convex decompositions cost less to test directly. A forced pass
// is useful on the comparison bench for inspecting small cut pieces.
const threshold=20;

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

// Include near-touching edges conservatively. Only the contact adapter
// decides whether a tangency has positive penetration.
const eps=1e-7;
// A flat bounding volume hierarchy (BVH) over consecutive material
// spans or contour segments. Spans are already ordered by the material
// sweep. Visiting the left child first keeps identical solver tie breaks.
// Boxes are stored in the pose at construction. Transform the query once
// instead of refitting the entire tree for every rotation/substep.
const trees=new WeakMap();
const leafSize=6;
function hierarchy(body,edges){
 const parts=body.parts,key=edges||body;
 const n=edges?edges.length/2:parts.length-1;
 const rects=body.art.mesh?.rects,scale=body.art.s;
 let t=trees.get(key);
 if(t&&t.rects===rects&&t.first===parts[1].vertices&&t.n===n&&t.scale===scale)return t;
 let base=1;
 while(base*leafSize<n)base*=2;
 const box=new Float64Array(8*base);
 for(let j=base;j<2*base;j++){
  const start=(j-base)*leafSize,end=Math.min(n,start+leafSize);
  let l=Infinity,r=-Infinity,u=Infinity,d=-Infinity;
  for(let i=start;i<end;i++){
   const vs=edges||parts[i+1].vertices,lo=edges?2*i:0,hi=edges?lo+2:vs.length;
   for(let k=lo;k<hi;k++){
    const v=vs[k];l=Math.min(l,v.x);r=Math.max(r,v.x);
    u=Math.min(u,v.y);d=Math.max(d,v.y)
   }
  }
  box[4*j]=l;box[4*j+1]=u;box[4*j+2]=r;box[4*j+3]=d
 }
 for(let i=base-1;i>0;i--){
  const j=8*i;
  box[4*i]=Math.min(box[j],box[j+4]);box[4*i+1]=Math.min(box[j+1],box[j+5]);
  box[4*i+2]=Math.max(box[j+2],box[j+6]);box[4*i+3]=Math.max(box[j+3],box[j+7])
 }
 t={n,base,box,rects,scale,first:parts[1].vertices,x:body.position.x,y:body.position.y,angle:body.angle};
 trees.set(key,t);
 return t
}
function visit(t,node,l,u,r,d,out,count){
 const b=t.box,j=4*node;
 if(l>b[j+2]||r<b[j]||u>b[j+3]||d<b[j+1])return count;
 if(node<t.base){
  count=visit(t,node*2,l,u,r,d,out,count);
  return visit(t,node*2+1,l,u,r,d,out,count)
 }
 const start=(node-t.base)*leafSize,end=Math.min(start+leafSize,t.n);
 for(let i=start;i<end;i++)out[count++]=i;
 return count
}
function range(body,edges,l,u,r,d,out){
 const t=hierarchy(body,edges);
 const angle=t.angle-body.angle,c=Math.cos(angle),s=Math.sin(angle);
 const x=(l+r)*.5-body.position.x,y=(u+d)*.5-body.position.y;
 const cx=t.x+x*c-y*s,cy=t.y+x*s+y*c;
 const rx=(Math.abs(c)*(r-l)+Math.abs(s)*(d-u))*.5+1e-5;
 const ry=(Math.abs(c)*(d-u)+Math.abs(s)*(r-l))*.5+1e-5;
 return visit(t,1,cx-rx,cy-ry,cx+rx,cy+ry,out,0)
}
function windowEdges(body,edges,box,out){
 const l=box.min.x-eps,t=box.min.y-eps,r=box.max.x+eps,b=box.max.y+eps;
 const indexed=edges.length>=128&&body.parts.length>2;
 const count=indexed?range(body,edges,l,t,r,b,out):edges.length/2;
 let n=0;
 for(let k=0;k<count;k++){
  const i=2*(indexed?out[k]:k);
  const u=edges[i],v=edges[i+1];
  if(u.x<l&&v.x<l||u.x>r&&v.x>r||u.y<t&&v.y<t||u.y>b&&v.y>b)continue;
  out[n++]=i
 }
 return n
}
function inside(x,y,edges){
 let odd=false;
 for(let i=0;i<edges.length;i+=2){
  const a=edges[i],b=edges[i+1];
  if((a.y>y)!==(b.y>y)&&x<a.x+(y-a.y)*(b.x-a.x)/(b.y-a.y))odd=!odd
 }
 return odd
}
function contained(edges,indices,count,box,other){
 // Disconnected components can be fully immersed without any crossing.
 for(let i=0;i<count;i++){
  const j=indices[i];
  for(let k=j;k<=j+1;k++){
   const p=edges[k];
   if(p.x>=box.min.x&&p.x<=box.max.x&&p.y>=box.min.y&&p.y<=box.max.y&&inside(p.x,p.y,other))return true
  }
 }
 return false
}
function crosses(p,q,u,v){
 if(Math.max(p.x,q.x)+eps<Math.min(u.x,v.x)||Math.max(u.x,v.x)+eps<Math.min(p.x,q.x)||
    Math.max(p.y,q.y)+eps<Math.min(u.y,v.y)||Math.max(u.y,v.y)+eps<Math.min(p.y,q.y))return false;
 const dx=q.x-p.x,dy=q.y-p.y;
 const h=dx*(u.y-p.y)-dy*(u.x-p.x),k=dx*(v.y-p.y)-dy*(v.x-p.x);
 if(h>eps&&k>eps||h< -eps&&k< -eps)return false;
 const ex=v.x-u.x,ey=v.y-u.y;
 const m=ex*(p.y-u.y)-ey*(p.x-u.x),n=ex*(q.y-u.y)-ey*(q.x-u.x);
 return !(m>eps&&n>eps||m< -eps&&n< -eps)
}
function overlaps(a,b,work){
 const x=boundary(a),y=boundary(b);
 if(!x||!y)return true; // unfamiliar foreign compound, retain its contacts
 // A previous crossing is just a hint. Recheck the live edges, and never
 // cache a negative result or an impulse. The keys die with either skin.
 const prior=work.hints.get(x);
 const pair=prior?.get(y);
 if(pair&&crosses(x[pair.i],x[pair.i+1],y[pair.j],y[pair.j+1]))return true;
 const left=work.left,right=work.right;
 const nx=windowEdges(a,x,b.bounds,left),ny=windowEdges(b,y,a.bounds,right);
 // If no boundary enters a whole box, material occupancy is constant
 // throughout that box. One ray covers a fully nested body or a hole.
 if(!nx)return !!ny&&inside(y[0].x,y[0].y,x);
 if(!ny)return inside(x[0].x,x[0].y,y);
 for(let l=0;l<nx;l++){
  const i=left[l];
  for(let r=0;r<ny;r++){
   const j=right[r];
   if(!crosses(x[i],x[i+1],y[j],y[j+1]))continue;
   if(pair){pair.i=i;pair.j=j}
   else{
    const hints=prior||new WeakMap();
    if(!prior)work.hints.set(x,hints);
    hints.set(y,{i,j})
   }
   return true
  }
 }
 return contained(x,left,nx,b.bounds,y)||contained(y,right,ny,a.bounds,x)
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
// Put up to two features in the solver's live support array. On a
// crossing without enclosed vertices, use the last tested face’s deepest vertex.
function supports(a,b,nx,ny,out,count){
 const vertices=b.vertices,c=a.position,len=vertices.length;
 let top=0,best=Infinity;
 for(let i=0;i<len;i++){
  const v=vertices[i],d=nx*(c.x-v.x)+ny*(c.y-v.y);
  if(d<best){best=d;top=i}
 }
 const first=vertices[top],prev=vertices[top?top-1:len-1],next=vertices[top+1===len?0:top+1];
 const neighbour=nx*(c.x-next.x)+ny*(c.y-next.y)<nx*(c.x-prev.x)+ny*(c.y-prev.y)?next:prev;
 if(!count)out[0]=first;
 if(insideConvex(a.vertices,first))out[count++]=first;
 if(count<2&&insideConvex(a.vertices,neighbour))out[count++]=neighbour;
 return count
}
function collide(p,q,det,depth=measure(p,q,det.contours)){
 const work=det.contours;
 if(!depth)return null;
 const a=p.id<q.id?p:q,b=p.id<q.id?q:p;
 const pair=det.pairs?.find(a.id,b.id);
 const c=pair?pair.collision:{pair:null,bodyA:a,bodyB:b,parentA:a.parent,parentB:b.parent,
  collided:true,depth:0,face:0,normal:{x:0,y:0},tangent:{x:0,y:0},penetration:{x:0,y:0},
  supports:[null,null],supportCount:0};
 let {x,y}=work.axis;
 if(x*(b.position.x-a.position.x)+y*(b.position.y-a.position.y)>=0){x=-x;y=-y}
 c.depth=depth;
 c.normal.x=x;c.normal.y=y;
 c.tangent.x=-y;c.tangent.y=x;
 c.penetration.x=x*depth;c.penetration.y=y*depth;
 let count=supports(a,b,x,y,c.supports,0);
 if(count<2)count=supports(b,a,-x,-y,c.supports,count);
 c.supportCount=count||1;
 return c
}
function contains(b,p){
 const {x,y}=p,box=b.bounds;
 if(x<box.min.x||x>box.max.x||y<box.min.y||y>box.max.y)return false;
 for(let i=b.parts.length>1?1:0;i<b.parts.length;i++){
  const part=b.parts[i],r=part.bounds;
  if(x>=r.min.x&&x<=r.max.x&&y>=r.min.y&&y<=r.max.y&&insideConvex(part.vertices,p))return true
 }
 return false
}
// Picking and jelly packing use the same material tests. For a hinge
// return the first intersecting span per obstacle, in its original order.
function firstDepth(part,b){
 if(separated(part.bounds,b.bounds))return 0;
 for(let i=b.parts.length>1?1:0;i<b.parts.length;i++){
  const q=b.parts[i];
  if(separated(part.bounds,q.bounds))continue;
  const depth=measure(q,part,null);
  if(depth)return depth
 }
 return 0
}
function near(a,b,gap){
 for(let i=a.parts.length>1?1:0;i<a.parts.length;i++)
  for(let j=b.parts.length>1?1:0;j<b.parts.length;j++)
   if(measure(a.parts[i],b.parts[j],null,gap))return true;
 return false
}
// A compound can meet several neighbours at once. Cache the exact
// world boxes and vertices of its narrow-phase spans for this search
// only. Detector bounds include velocity padding; that padding is needed
// for sweeps, not for individual contact tests at the current pose.
function pack(body,work){
 let entry=work.packed.get(body);
 if(entry&&entry.frame===work.frame)return entry.data;
 const parts=body.parts;
 if(!entry||entry.data.length<12*parts.length){
  entry={data:new Float64Array(12*parts.length)};
  work.packed.set(body,entry)
 }
 entry.frame=work.frame;
 const d=entry.data;
 for(let i=1;i<parts.length;i++){
  const vertices=parts[i].vertices,k=12*i;
  const p=vertices[0],q=vertices[1],u=vertices[2],v=vertices[3]||u;
  let l=Math.min(p.x,q.x,u.x,v.x),r=Math.max(p.x,q.x,u.x,v.x);
  let t=Math.min(p.y,q.y,u.y,v.y),b=Math.max(p.y,q.y,u.y,v.y);
  for(let j=4;j<vertices.length;j++){
   const h=vertices[j];l=Math.min(l,h.x);r=Math.max(r,h.x);
   t=Math.min(t,h.y);b=Math.max(b,h.y)
  }
  d[k]=l;d[k+1]=r;d[k+2]=t;d[k+3]=b;
  d[k+4]=p.x;d[k+5]=p.y;d[k+6]=q.x;d[k+7]=q.y;
  d[k+8]=u.x;d[k+9]=u.y;d[k+10]=v.x;d[k+11]=v.y
 }
 return d
}
// Four lanes per projection. Duplicating the last vertex of a triangle
// preserves both extremal projections and tie ordering.
function packedDepth(p,q,a,i,b,j,work){
 if(p.vertices.length>4||q.vertices.length>4)return measure(p,q,work);
 let depth=Infinity,normal;
 for(let side=0;side<2;side++){
  const axes=side?q.axes:p.axes;
  let best=Infinity,axis;
  for(let m=0;m<axes.length;m++){
   const h=axes[m],x=h.x,y=h.y;
   const u=a[i+4]*x+a[i+5]*y,v=a[i+6]*x+a[i+7]*y,w=a[i+8]*x+a[i+9]*y,z=a[i+10]*x+a[i+11]*y;
   const r=b[j+4]*x+b[j+5]*y,s=b[j+6]*x+b[j+7]*y,t=b[j+8]*x+b[j+9]*y,o=b[j+10]*x+b[j+11]*y;
   const overlap=Math.min(Math.max(u,v,w,z)-Math.min(r,s,t,o),Math.max(r,s,t,o)-Math.min(u,v,w,z));
   if(overlap<=0)return 0;
   if(overlap<best){best=overlap;axis=h}
  }
  if(best<=depth){depth=best;normal=axis}
 }
 work.axis=normal;
 return depth
}
function compound(a,b,det,work,n){
 const left=a.parts,right=b.parts,out=det.collisions,candidates=work.spans;
 const x=pack(a,work),y=pack(b,work);
 const min=a.bounds.min,max=a.bounds.max;
 let count=0;
 for(let j=1;j<right.length;j++){
  const k=j*12;
  if(y[k]>max.x||y[k+1]<min.x||y[k+2]>max.y||y[k+3]<min.y)continue;
  candidates[count++]=j
 }
 if(!count)return n;
 const lo=b.bounds.min,hi=b.bounds.max;
 for(let i=1;i<left.length;i++){
  const k=i*12,l=x[k],r=x[k+1],u=x[k+2],d=x[k+3];
  if(l>hi.x||r<lo.x||u>hi.y||d<lo.y)continue;
  const p=left[i];
  for(let h=0;h<count;h++){
   const j=candidates[h],m=j*12;
   if(l>y[m+1]||r<y[m]||u>y[m+3]||d<y[m+2])continue;
   const q=right[j],depth=packedDepth(p,q,x,k,y,m,work);
   if(depth)out[n++]=collide(p,q,det,depth)
  }
 }
 return n
}
// Preserve support order for warm-starting the contact solver.
// Only visit spans in the common window of the two bodies.
function contacts(a,b,det,work,n,trim){
 const left=a.parts,right=b.parts,out=det.collisions;
 const candidates=work.spans;
 let start=right.length>1?1:0,count=right.length;
 if(trim){
  const tree=right.length>32&&stable(b);
  const win=a.bounds;
  const total=tree?range(b,null,win.min.x,win.min.y,win.max.x,win.max.y,candidates):right.length-start;
  count=0;
  for(let i=0;i<total;i++){
   const j=tree?candidates[i]+1:start+i;
   const p=right[j];
   if(!separated(a.bounds,p.bounds))candidates[count++]=j
  }
  if(!count)return n;
  start=0
 }
 for(let i=left.length>1?1:0;i<left.length;i++){
  const p=left[i],box=p.bounds;
  if(trim&&separated(box,b.bounds))continue;
  const narrow=trim&&count>18&&right.length>32&&stable(b);
  const end=narrow?range(b,null,box.min.x,box.min.y,box.max.x,box.max.y,work.local):count;
  for(let j=start;j<end;j++){
   const q=right[narrow?1+work.local[j]:trim?candidates[j]:j];
   if(separated(box,q.bounds))continue;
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
 let n=0;
 for(let i=first;i<end;i++){
  const c=hits[i],normal=c.normal;
  let j=0;
  for(;j<n;j++){
   const h=hits[faces[j]];
   if(h.parentA===c.parentA&&h.parentB===c.parentB&&
      h.normal.x===normal.x&&h.normal.y===normal.y)break
  }
  if(j<n)c.face=faces[j];
  else{
   c.face=i;
   if(n<16)faces[n++]=i
  }
 }
}
function search(det){
 const work=det.contours;
 const bodies=det.bodies,out=det.collisions;
 let n=0;
 work.frame++;
 bodies.sort(Detector._compareBoundsX);
 for(let i=0;i<bodies.length;i++){
  const a=bodies[i],box=a.bounds,fixed=a.isStatic||a.isSleeping;
  for(let j=i+1;j<bodies.length;j++){
   const b=bodies[j],other=b.bounds;
   if(other.min.x>box.max.x)break;
   if(box.max.y<other.min.y||box.min.y>other.max.y||fixed&&(b.isStatic||b.isSleeping)||
      !Detector.canCollide(a.collisionFilter,b.collisionFilter))continue;
   const x=a.parts.length,y=b.parts.length;
   if(x===1&&y===1){
    const c=collide(a,b,det);
    if(c){c.face=n;out[n++]=c}
    continue
   }
   // Refitting a live flex on every stroke would rebuild the topology
   // every time. Keep that short-lived shape on the direct contact path.
   const complex=(x>work.limit||y>work.limit)&&stable(a)&&stable(b);
   if(complex&&!overlaps(a,b,work))continue;
   const begin=n;
   n=x>2&&y>2&&x*y>=36&&x*y<40000?compound(a,b,det,work,n):contacts(a,b,det,work,n,x*y>=48);
   if(n===begin+1)out[begin].face=begin;
   else if(n>begin)group(out,begin,n,work)
  }
 }
 out.length=n;
 return out
}
// Sweep one convex part along a translation. Each separating axis gives a
// time interval of overlap. Intersect them to catch even a thin moving edge.
// The offset is virtual so that testing a group never mutates its members.
function sweepPart(a,b,x,y,dx,dy,hit){
 const left=a.bounds.min,right=a.bounds.max,lo=b.bounds.min,hi=b.bounds.max;
 if(right.x+x+Math.max(0,dx)<lo.x||left.x+x+Math.min(0,dx)>hi.x||
    right.y+y+Math.max(0,dy)<lo.y||left.y+y+Math.min(0,dy)>hi.y)return;
 let enter=-Infinity,exit=1,nx=0,ny=0,depth=Infinity,px=0,py=0;
 for(let i=0;i<2;i++)for(const axis of (i?b:a).axes){
  const u=axis.x,v=axis.y,speed=dx*u+dy*v;
  let amin=Infinity,amax=-Infinity,bmin=Infinity,bmax=-Infinity;
  for(const p of a.vertices){
   const q=p.x*u+p.y*v;amin=Math.min(amin,q);amax=Math.max(amax,q)
  }
  for(const p of b.vertices){
   const q=p.x*u+p.y*v;bmin=Math.min(bmin,q);bmax=Math.max(bmax,q)
  }
  const shift=x*u+y*v,l=bmin-amax-shift,r=bmax-amin-shift;
  if(Math.abs(speed)<1e-8){
   if(l>=-1e-6||r<=1e-6)return
  }else{
   const t=(speed>0?l:r)/speed;
   exit=Math.min(exit,(speed>0?r:l)/speed);
   if(t>enter){enter=t;nx=speed>0?-u:u;ny=speed>0?-v:v}
   if(enter>=exit||enter>=hit.t||exit<=0)return
  }
  if(-l<depth){depth=-l;px=-u;py=-v}
  if(r<depth){depth=r;px=u;py=v}
 }
 // Matter allows a tiny initial overlap. Always allow separating motion.
 if(enter<0){
  if(dx*px+dy*py>=-1e-7)return;
  nx=px;ny=py;enter=0
 }
 hit.overlap=enter===0?Math.max(0,depth):0;hit.t=enter;hit.x=nx;hit.y=ny;hit.body=b.parent
}

// Sweep the same spans for a pointer, a push chain and an actual throw.
// Only the flight test may stop at the first positive hit.
function sweep(a,b,x,y,dx,dy,hit,work,any=false){
 const tree=b.parts.length>32&&stable(b),first=b.parts.length>1?1:0;
 for(let i=a.parts.length>1?1:0;i<a.parts.length;i++){
  const p=a.parts[i],box=p.bounds;
  const n=tree?range(b,null,box.min.x+x+Math.min(0,dx),box.min.y+y+Math.min(0,dy),
    box.max.x+x+Math.max(0,dx),box.max.y+y+Math.max(0,dy),work.local):b.parts.length-first;
  for(let j=0;j<n;j++){
   sweepPart(p,b.parts[first+(tree?work.local[j]:j)],x,y,dx,dy,hit);
   if(any&&hit.t<1)return
  }
 }
}
// A free splinter may be well inside a hole in a stationary compound.
// Only reject if the entire padded corridor misses every solid span.
// Leave linked, driven and fluid-loaded scenes on the conservative path.
function clearFlight(a,b,dx,dy,engine){
 if(!stable(b)||a.timeScale!==1||engine.timing.timeScale!==1||b.velocity.x||b.velocity.y)return false;
 const box=a.bounds,g=engine.gravity,h2=M.Common._baseDelta**2;
 const radius=Math.hypot(box.max.x-box.min.x,box.max.y-box.min.y);
 const margin=1+h2*(Math.hypot(g.x,g.y)*g.scale+Math.hypot(a.force.x,a.force.y)*a.inverseMass)
  +radius*(Math.abs(a.angularVelocity)+Math.abs(a.torque*a.inverseInertia)*h2)
  +Math.hypot(a.positionImpulse.x,a.positionImpulse.y);
 const l=box.min.x+Math.min(0,dx)-margin,u=box.min.y+Math.min(0,dy)-margin;
 const r=box.max.x+Math.max(0,dx)+margin,d=box.max.y+Math.max(0,dy)+margin;
 const tree=b.parts.length>32,out=engine.detector.contours.local;
 const count=tree?range(b,null,l,u,r,d,out):b.parts.length-1;
 for(let i=0;i<count;i++){
  const bounds=b.parts[1+(tree?out[i]:i)].bounds;
  if(bounds.max.x>=l&&bounds.min.x<=r&&bounds.max.y>=u&&bounds.min.y<=d)return false
 }
 return true
}
function attach(det,limit=threshold){
 det.contours={limit,axis:null,packed:new WeakMap(),frame:0,faces:[],left:[],right:[],spans:[],local:[],flight:{t:1,body:null},hints:new WeakMap()}
}
const api={attach,search,boundary,overlaps,contains,insideConvex,near,firstDepth,sweep,clearFlight};
if(typeof module!=='undefined')module.exports=api;else root.Contours=api
})(globalThis,typeof require==='function'?require('./vendor/matter.min.js'):globalThis.Matter);
