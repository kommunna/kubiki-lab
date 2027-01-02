
'use strict';
// World-space convex geometry for Kubiki. Bodies are keys, never part IDs:
// pieces can be donated to other bodies and undo can restore old IDs.
// No typed arrays become part of a clipboard or history snapshot.
(function(root){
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
function invalidate(body){
 const parent=body.parent||body;
 trees.delete(parent);
 parent.shapeRevision=(parent.shapeRevision||0)+1;
 if(watching150)writing150.get(body)?.moving(body);
}
// Solver corrections are pure translations. There is no new query in
// this pass. Do not fetch axes, compute angles, or repack for a search.
// Keep velocity padding separate from the exact endpoints of each span.
function translate(body,dx,dy){
 moved(body);
 if(watching150)writing150.get(body)?.moving(body);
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
// Transform conventions adapted from Matter.js 0.20.0 (MIT, vendor/Matter-LICENSE.txt).
// Integration translates before rotating about the new centre. A freshly
// assembled local shape rotates first and is then placed in the world.
function transform(body,dx,dy,angle,editing=false){
 if(!angle)return translate(body,dx,dy);
 moved(body);
 if(watching150)writing150.get(body)?.moving(body);
 const c=Math.cos(angle),s=Math.sin(angle),v=body.velocity;
 const cx=body.position.x,cy=body.position.y,parts=body.parts;
 const preX=editing?0:dx,preY=editing?0:dy,postX=editing?dx:0,postY=editing?dy:0;
 for(let i=0;i<parts.length;i++){
  const p=parts[i],vertices=p.vertices,box=p.bounds;
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(let j=0;j<vertices.length;j++){
   const q=vertices[j];
   let x=q.x+preX,y=q.y+preY;
   const u=x-cx,w=y-cy;
   x=cx+(u*c-w*s);y=cy+(u*s+w*c)
   x+=postX;y+=postY;
   q.x=x;q.y=y;
   if(x<left)left=x;if(x>right)right=x;
   if(y<top)top=y;if(y>bottom)bottom=y
  }
  if(editing)p.angle+=angle;
  if(i){
   const pos=p.position;
   if(!editing){pos.x+=dx;pos.y+=dy}
   const x=pos.x-cx,y=pos.y-cy;
   pos.x=cx+(x*c-y*s);pos.y=cy+(x*s+y*c)
   if(editing){pos.x+=dx;pos.y+=dy}
  }
  for(let j=0;j<p.axes.length;j++){
   const n=p.axes[j],x=n.x;
   n.x=x*c-n.y*s;n.y=x*s+n.y*c
  }
  if(v.x>0)right+=v.x;else left+=v.x;
  if(v.y>0)bottom+=v.y;else top+=v.y;
  box.min.x=left;box.min.y=top;box.max.x=right;box.max.y=bottom
 }
}
const api={trees,watch150,transform,translate,invalidate};
if(typeof module!=='undefined')module.exports=api;else root.Geometry=api
})(globalThis);

