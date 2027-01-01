
'use strict';
// World-space convex geometry for Kubiki. Bodies are keys, never part IDs:
// pieces can be donated to other bodies and undo can restore old IDs.
// No typed arrays become part of a clipboard or history snapshot.
(function(root){
const stores=new WeakMap();
// Local vertex edits invalidate topology. Rigid transforms need only refit
// the existing BVH, once on the next query, even after many solver writes.
const trees=new WeakMap();
function moved(body){
 if(body.parts.length<=2)return;
 const t=trees.get(body);
 if(t)t.dirty=true
}
const writing150=new WeakMap();
let watching150=0;
function watch150(body,origin){
 if(origin){
  if(!writing150.has(body))watching150++;
  writing150.set(body,origin)
 }else if(writing150.delete(body))watching150--
}
let stamp=0;
function begin(){return ++stamp}
// Each record contains tight [left,right,top,bottom], vertex count,
// vertex coordinates (at least four lanes), then the axes in solver order.
// offsets[n] is the end of the last record. Padding a triangle with its
// last corner leaves extrema unchanged. Polygon size is not limited.
function reserve(body,frame){
 const parts=body.parts,n=parts.length;
 let g=stores.get(body);
 if(!g){
  g={offsets:null,data:null,frame:0,used:0,requested:false};
  stores.set(body,g)
 }
 if(!g.offsets||g.offsets.length<n+1||g.offsets.length>Math.max(64,n*8)){
  g.offsets=new Uint32Array(n+1);
  g.data=null
 }
 g.used=n;g.frame=frame;
 // Many spans have two or three distinct axes. Count their exact
 // capacity once, rather than reserving space for four on every span.
 if(!g.data)g.data=new Float64Array(required(parts));
 return g
}
function required(parts){
 let count=0;
 for(let i=0;i<parts.length;i++){
  const p=parts[i];count+=5+2*(Math.max(4,p.vertices.length)+p.axes.length)
 }
 return count
}
function invalidate(body,poseOnly=false){
 if(!poseOnly){
  const parent=body.parent||body;
  trees.delete(parent);
  parent.shapeRevision=(parent.shapeRevision||0)+1
 }
 if(watching150)writing150.get(body)?.moving(body);
 const g=stores.get(body.parent||body);
 if(g)g.frame=0
}
function record(g,i,k,p,parts){
 const v=p.vertices,a=p.axes,n=v.length,end=k+5+2*(Math.max(4,n)+a.length);
 if(end>g.data.length){
  // Shape edited in place. Grow with some headroom for the next stroke.
  const next=new Float64Array(Math.max(required(parts),Math.ceil(g.data.length*1.25)));
  next.set(g.data);g.data=next
 }
 g.offsets[i]=k;g.offsets[i+1]=end;
 g.data[k+4]=n;
 return g.data
}
function finish(d,k,p,l,r,t,b){
 d[k]=l;d[k+1]=r;d[k+2]=t;d[k+3]=b;
 const n=p.vertices.length;
 k+=5+2*n;
 if(n===3){d[k]=d[k-2];d[k+1]=d[k-1];k+=2}
 return k
}
// Import stationary bodies, edits and standalone queries once per search.
// No equality heuristic on positions: a refit may change only the interior.
function read(body,frame=begin()){
 const old=stores.get(body);
 if(old&&old.frame===frame){old.requested=true;return old}
 const g=reserve(body,frame),parts=body.parts;
 g.requested=true;
 let k=0;
 for(let i=0;i<parts.length;i++){
  const p=parts[i],v=p.vertices,d=record(g,i,k,p,parts);
  let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
  for(let j=0;j<v.length;j++){
   const q=v[j];d[k+5+2*j]=q.x;d[k+6+2*j]=q.y;
   if(q.x<l)l=q.x;if(q.x>r)r=q.x;
   if(q.y<t)t=q.y;if(q.y>b)b=q.y
  }
  k=finish(d,k,p,l,r,t,b);
  for(let j=0;j<p.axes.length;j++){
   const h=p.axes[j];d[k++]=h.x;d[k++]=h.y
  }
 }
 return g
}
// Solver corrections are pure translations. There is no new query in
// this pass. Do not fetch axes, compute angles, or repack for a search.
// Keep velocity padding separate from the exact endpoints of each span.
function translate(body,dx,dy,frame){
 moved(body);
 if(watching150)writing150.get(body)?.moving(body);
 const g=frame&&stores.get(body);
 if(g&&g.frame===frame){
  // During position correction all corners get exactly the same shift.
  // The unpadded extrema from this search can be shifted in the same
  // order as the corners. Never subtract velocity from rounded bounds.
  const v=body.velocity,parts=body.parts,data=g.data,index=g.offsets;
  const l=v.x>0?0:v.x,r=v.x>0?v.x:0,t=v.y>0?0:v.y,d=v.y>0?v.y:0;
  g.frame=0;
  for(let i=0;i<parts.length;i++){
   const p=parts[i],vertices=p.vertices,box=p.bounds,k=index[i];
   if(i){p.position.x+=dx;p.position.y+=dy}
   for(let j=0;j<vertices.length;j++){
    const q=vertices[j];q.x+=dx;q.y+=dy
   }
   box.min.x=data[k]+dx+l;box.max.x=data[k+1]+dx+r;
   box.min.y=data[k+2]+dy+t;box.max.y=data[k+3]+dy+d
  }
  return
 }
 const v=body.velocity;
 const l=v.x>0?0:v.x,r=v.x>0?v.x:0,t=v.y>0?0:v.y,d=v.y>0?v.y:0;
 const parts=body.parts;
 for(let i=0;i<parts.length;i++){
  const p=parts[i],vertices=p.vertices,box=p.bounds;
  if(i){p.position.x+=dx;p.position.y+=dy}
  const a=vertices[0],b=vertices[1],c=vertices[2];
  const ax=a.x+=dx,ay=a.y+=dy,bx=b.x+=dx,by=b.y+=dy,cx=c.x+=dx,cy=c.y+=dy;
  let left=Math.min(ax,bx,cx),right=Math.max(ax,bx,cx);
  let top=Math.min(ay,by,cy),bottom=Math.max(ay,by,cy);
  for(let j=3;j<vertices.length;j++){
   const h=vertices[j],x=h.x+=dx,y=h.y+=dy;
   if(x<left)left=x;if(x>right)right=x;
   if(y<top)top=y;if(y>bottom)bottom=y
  }
  box.min.x=left+l;box.min.y=top+t;box.max.x=right+r;box.max.y=bottom+d
 }
}
// Keep live support objects stable for events, joints, drawing and tools.
// When a compound has needed narrow phase, produce the next geometry while
// moving it. Free bodies need no allocation. Later solver passes write the
// live view only: no new search can use that frame after the impulse pass.
// Transform conventions adapted from Matter.js 0.20.0 (MIT, vendor/Matter-LICENSE.txt).
// Integration translates before rotating about the new centre. A freshly
// assembled local shape rotates first and is then placed in the world.
function transform(body,dx,dy,angle,frame,editing=false){
 moved(body);
 if(watching150)writing150.get(body)?.moving(body);
 const c=Math.cos(angle),s=Math.sin(angle),v=body.velocity;
 const cx=body.position.x,cy=body.position.y,parts=body.parts;
 const preX=editing?0:dx,preY=editing?0:dy,postX=editing?dx:0,postY=editing?dy:0;
 const prior=frame&&parts.length>2&&stores.get(body);
 // A joint can move a body again before this same search.
 const g=prior&&(prior.requested||prior.frame===frame)?reserve(body,frame):null;
 if(g)g.requested=false;
 if(!angle&&!editing&&!g)return translate(body,dx,dy);
 let k=0;
 for(let i=0;i<parts.length;i++){
  const p=parts[i],vertices=p.vertices,box=p.bounds;
  const d=g?record(g,i,k,p,parts):null;
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(let j=0;j<vertices.length;j++){
   const q=vertices[j];
   let x=q.x+preX,y=q.y+preY;
   if(angle){
    const u=x-cx,w=y-cy;
    x=cx+(u*c-w*s);y=cy+(u*s+w*c)
   }
   x+=postX;y+=postY;
   q.x=x;q.y=y;
   if(d){d[k+5+2*j]=x;d[k+6+2*j]=y}
   if(x<left)left=x;if(x>right)right=x;
   if(y<top)top=y;if(y>bottom)bottom=y
  }
  if(editing)p.angle+=angle;
  if(i){
   const pos=p.position;
   if(!editing){pos.x+=dx;pos.y+=dy}
   if(angle||editing){
    const x=pos.x-cx,y=pos.y-cy;
    pos.x=cx+(x*c-y*s);pos.y=cy+(x*s+y*c)
   }
   if(editing){pos.x+=dx;pos.y+=dy}
  }
  if(d)k=finish(d,k,p,left,right,top,bottom);
  if(angle||d)for(let j=0;j<p.axes.length;j++){
   const n=p.axes[j];
   if(angle){
    const x=n.x;n.x=x*c-n.y*s;n.y=x*s+n.y*c
   }
   if(d){d[k++]=n.x;d[k++]=n.y}
  }
  if(v.x>0)right+=v.x;else left+=v.x;
  if(v.y>0)bottom+=v.y;else top+=v.y;
  box.min.x=left;box.min.y=top;box.max.x=right;box.max.y=bottom
 }
}
const api={trees,watch150,begin,read,transform,translate,invalidate};
if(typeof module!=='undefined')module.exports=api;else root.Geometry=api
})(globalThis);

