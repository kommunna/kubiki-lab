'use strict';
// Collision search for Kubiki. The solver still owns pairs, contact impulses
// and supporting vertices. Never install a second physics step or a second set
// of bodies. Unregistered Matter worlds keep their original detector.
(function(root,M){
const {Detector,Collision}=M;
const original=Detector.collisions;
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
function windowEdges(edges,box,out){
 const l=box.min.x-eps,t=box.min.y-eps,r=box.max.x+eps,b=box.max.y+eps;
 let n=0;
 for(let i=0;i<edges.length;i+=2){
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
 const nx=windowEdges(x,b.bounds,left),ny=windowEdges(y,a.bounds,right);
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
// Supply Matter's existing resolver with its exact supports in the same
// order as v115. Only visit spans in the common window of the two bodies.
function contacts(a,b,det,work,n,trim){
 const left=a.parts,right=b.parts,out=det.collisions;
 const candidates=work.spans;
 let start=right.length>1?1:0,count=right.length;
 if(trim){
  count=0;
  for(let j=start;j<right.length;j++){
   const p=right[j];
   if(!separated(a.bounds,p.bounds))candidates[count++]=j
  }
  if(!count)return n;
  start=0
 }
 for(let i=left.length>1?1:0;i<left.length;i++){
  const p=left[i],box=p.bounds;
  if(trim&&separated(box,b.bounds))continue;
  for(let j=start;j<count;j++){
   const q=right[trim?candidates[j]:j];
   if(separated(box,q.bounds))continue;
   const contact=Collision.collides(p,q,det.pairs);
   if(contact)out[n++]=contact
  }
 }
 return n
}
function stable(b){
 return b.art&&(!b.art.flex||b.art.flex.idle>=4)
}
function search(det){
 const work=det.contours;
 if(!work)return original(det);
 const bodies=det.bodies,out=det.collisions;
 // For simple shapes Matter already has a cheaper direct convex test.
 let complexScene=false;
 for(let i=0;i<bodies.length;i++)if(bodies[i].parts.length>work.limit&&stable(bodies[i])){complexScene=true;break}
 if(!complexScene)return original(det);
 let n=0;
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
    const c=Collision.collides(a,b,det.pairs);
    if(c)out[n++]=c;
    continue
   }
   // Refitting a live flex on every stroke would rebuild the topology
   // every time. Keep that short-lived shape on the direct contact path.
   const complex=(x>work.limit||y>work.limit)&&stable(a)&&stable(b);
   if(complex&&!overlaps(a,b,work))continue;
   n=contacts(a,b,det,work,n,complex)
  }
 }
 out.length=n;
 return out
}
function attach(det,limit=threshold){
 det.contours={limit,left:[],right:[],spans:[],hints:new WeakMap()}
}
// Matter exposes a single static entry point. Register per detector so a
// reference world and the prototype can coexist in the same process.
Detector.collisions=search;
const api={attach,boundary,overlaps};
if(typeof module!=='undefined')module.exports=api;else root.Contours=api
})(globalThis,typeof require==='function'?require('./vendor/matter.min.js'):globalThis.Matter);
