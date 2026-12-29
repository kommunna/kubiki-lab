'use strict';
// World-space convex geometry for Kubiki. Bodies are keys, never part IDs:
// pieces can be donated to other bodies and undo can restore old IDs.
// No typed arrays become part of a clipboard or history snapshot.
(function(root){
const stores=new WeakMap();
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
 // Reserve enough for ordinary quads. Larger polygons grow on demand.
 if(!g.data||g.data.length<21*n){
  const root=parts[0];
  g.data=new Float64Array(21*n+2*(root.vertices.length+root.axes.length))
 }
 return g
}
function record(g,i,k,p){
 const v=p.vertices,a=p.axes,n=v.length,end=k+5+2*(Math.max(4,n)+a.length);
 if(end>g.data.length){
  const next=new Float64Array(Math.max(end,g.data.length*2));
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
  const p=parts[i],v=p.vertices,d=record(g,i,k,p);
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
// Keep live support objects stable for events, joints, drawing and tools.
// When a compound has needed narrow phase, produce the next geometry while
// moving it. Free bodies need no allocation. Later solver passes write the
// live view only: no new search can use that frame after the impulse pass.
// Transform conventions adapted from Matter.js 0.20.0 (MIT, vendor/Matter-LICENSE.txt).
function transform(body,dx,dy,angle,frame){
 const c=Math.cos(angle),s=Math.sin(angle),v=body.velocity;
 const cx=body.position.x,cy=body.position.y,parts=body.parts;
 const prior=frame&&parts.length>2&&stores.get(body);
 // A joint can move a body again before this same search.
 const g=prior&&(prior.requested||prior.frame===frame)?reserve(body,frame):null;
 if(g)g.requested=false;
 let k=0;
 for(let i=0;i<parts.length;i++){
  const p=parts[i],vertices=p.vertices,box=p.bounds;
  const d=g?record(g,i,k,p):null;
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(let j=0;j<vertices.length;j++){
   const q=vertices[j];
   let x=q.x+dx,y=q.y+dy;
   if(angle){
    const u=x-cx,w=y-cy;
    x=cx+(u*c-w*s);y=cy+(u*s+w*c)
   }
   q.x=x;q.y=y;
   if(d){d[k+5+2*j]=x;d[k+6+2*j]=y}
   if(x<left)left=x;if(x>right)right=x;
   if(y<top)top=y;if(y>bottom)bottom=y
  }
  if(i){
   const pos=p.position;
   pos.x+=dx;pos.y+=dy;
   if(angle){
    const x=pos.x-cx,y=pos.y-cy;
    pos.x=cx+(x*c-y*s);pos.y=cy+(x*s+y*c)
   }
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
const api={begin,read,transform};
if(typeof module!=='undefined')module.exports=api;else root.Geometry=api
})(globalThis);
