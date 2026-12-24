'use strict';
// A mask lives in body coordinates. Geometry, picking, fluids, and the painted
// contour all use the same cells. Interior cells never become individual bodies.
(function(root,M){
const {Body,Bodies,Sleeping}=M;
const N=18, stride=65536, key=(x,y)=>x+y*stride;
const Y=i=>Math.round(i/stride), X=i=>i-Y(i)*stride;
const neighbours=[1,-1,stride,-stride];
const sq=x=>x*x;
const flexible={plastic:[.34,.33,0],clay:[.55,.23,0],mud:[.52,.23,0],
 rubber:[.68,.19,.23],jelly:[.42,.29,.45],slime:[.52,.24,.52],sponge:[.72,.24,.58],cube:[1.05,.14,.26]};
const pens=new Set(['cube','wood','ice','iron','rubber','glass','brick','clay','sponge','slime','coal','stone','plastic','jelly']);
function local(b,p){
 const dx=(p.x-b.position.x)*N/b.art.s,dy=(p.y-b.position.y)*N/b.art.s,c=Math.cos(b.angle),s=Math.sin(b.angle);
 return {x:c*dx+s*dy,y:c*dy-s*dx}
}
function world(b,x,y){
 const c=Math.cos(b.angle)*b.art.s/N,s=Math.sin(b.angle)*b.art.s/N;
 return {x:b.position.x+c*x-s*y,y:b.position.y+s*x+c*y}
}
function stock(b){
 const o=b.art,w=Math.round(o.width*N),h=Math.round(o.height*N),cells=new Set();
 const cx=w/2,cy=h/2,r=Math.min(cx,cy,N*(['glass','brick'].includes(b.label)?.09:.196));
 for(let x=0;x<w;x++)for(let y=0;y<h;y++){
  const u=Math.abs(x+.5-cx),v=Math.abs(y+.5-cy);
  if(b.label==='bomb'?u*u+v*v<sq(N*.445):sq(Math.max(0,u-cx+r))+sq(Math.max(0,v-cy+r))<=r*r)cells.add(key(x,y))
 }
 return {cells,cx,cy}
}
function geometry(cells){
 const rows=new Map(),rects=[];
 let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity,sx=0,sy=0;
 for(const i of cells){
  const x=X(i),y=Y(i);
  if(!rows.has(y))rows.set(y,[]);
  rows.get(y).push(x);
  left=Math.min(left,x);right=Math.max(right,x+1);top=Math.min(top,y);bottom=Math.max(bottom,y+1);
  sx+=x+.5;sy+=y+.5
 }
 // Combine identical spans in consecutive rows. Straight beams use one collider.
 const spans=new Map();
 for(let y=top;y<bottom;y++){
  const row=rows.get(y);if(!row)continue;
  row.sort((a,b)=>a-b);
  for(let i=0;i<row.length;i++){
   const x=row[i];
   while(row[i+1]===row[i]+1)i++;
   const w=row[i]+1-x,id=key(x,w),old=spans.get(id);
   if(old&&old.y+old.h===y)old.h++;
   else{const r={x,y,w,h:1};rects.push(r);spans.set(id,r)}
  }
 }
 return {cells,rects,left,top,right,bottom,cx:sx/cells.size,cy:sy/cells.size}
}
function split(cells){
 const rest=new Set(cells),groups=[];
 for(const start of cells){
  if(!rest.delete(start))continue;
  const group=new Set([start]);
  for(const i of group)for(const d of neighbours)if(rest.delete(i+d))group.add(i+d);
  groups.push(group)
 }
 return groups.sort((a,b)=>b.size-a.size)
}
function stamp(cells,a,b,r,erase){
 const n=Math.max(1,Math.ceil(Math.hypot(a.x-b.x,a.y-b.y)*1.5));
 let hit=false;
 for(let j=0;j<=n;j++){
  const x=a.x+(b.x-a.x)*j/n,y=a.y+(b.y-a.y)*j/n;
  for(let u=Math.floor(x-r);u<=x+r;u++)for(let v=Math.floor(y-r);v<=y+r;v++){
   if(sq(u+.5-x)+sq(v+.5-y)>r*r)continue;
   if(erase)hit=cells.delete(key(u,v))||hit;else cells.add(key(u,v))
  }
 }
 return hit
}
function fill(cells,pts){
 let low=Infinity,high=-Infinity;
 for(const p of pts){low=Math.min(low,p.y);high=Math.max(high,p.y)}
 for(let y=Math.floor(low);y<high;y++){
  const xs=[];
  for(let i=0,j=pts.length-1;i<pts.length;j=i++){
   const a=pts[i],b=pts[j];
   if((a.y>y+.5)!==(b.y>y+.5))xs.push(a.x+(y+.5-a.y)*(b.x-a.x)/(b.y-a.y))
  }
  xs.sort((a,b)=>a-b);
  for(let j=1;j<xs.length;j+=2)for(let x=Math.ceil(xs[j-1]-.5);x<xs[j];x++)cells.add(key(x,y))
 }
}
function inertia(b){
 if(!b.art.mesh||b.isStatic)return;
 let inertia=0,total=0;
 for(let i=1;i<b.parts.length;i++){
  const p=b.parts[i];total+=p.mass;
  inertia+=p.inertia+4*p.mass*(sq(p.position.x-b.position.x)+sq(p.position.y-b.position.y))
 }
 Body.setInertia(b,b.label==='spring'?Infinity:Math.max(.001,inertia*b.mass/(total||1)))
}
// Rebuild outside the solver. Keep the parent identity for constraints,
// object selection, magnets, timers and existing achievements.
function rebuild(sim,b,mesh,pos,angle,velocity,spin){
 const pin=b.isStatic,o=b.art,d=o.s/N;
 if(pin)Body.setStatic(b,false);
 const parts=mesh.rects.map(r=>Bodies.rectangle((r.x+r.w/2-mesh.cx)*d,(r.y+r.h/2-mesh.cy)*d,r.w*d,r.h*d,
  {density:b.density,friction:b.friction,restitution:b.restitution,label:b.label,isSensor:b.isSensor}));
 Body.setAngle(b,0);Body.setPosition(b,{x:0,y:0});b.circleRadius=0;
 Body.setParts(b,parts);
 o.mesh=mesh;o.width=(mesh.right-mesh.left)/N;o.height=(mesh.bottom-mesh.top)/N;
 inertia(b);
 Body.setAngle(b,angle);Body.setPosition(b,pos);
 Sleeping.set(b,false);
 Body.setVelocity(b,velocity);Body.setAngularVelocity(b,spin);
 if(pin)Body.setStatic(b,true);
 sim.contain(b)
}
function replace(sim,b,source,groups,mode){
 const o=b.art,a=b.angle,v={...b.velocity},spin=b.angularVelocity,ratio=source.cells.size;
 const pin=o.pin,where=pin&&key(Math.floor(source.cx+pin.x*N),Math.floor(source.cy+pin.y*N));
 if(!groups.length){sim.remove(b);return []}
 if(pin){
  const index=groups.findIndex(group=>group.has(where));
  if(index<0)sim.nail(b);else if(index>0)groups.unshift(...groups.splice(index,1))
 }
 const meshes=groups.map(geometry);
 const places=meshes.map(m=>world(b,m.cx-source.cx,m.cy-source.cy));
 const old={...o},result=[];
 for(let i=0;i<meshes.length;i++){
  const m=meshes[i],p=places[i];
  const body=i?sim.add(b.label,p.x,p.y,o.color,a,{stage:o.stage,strength:o.strength}):b;
  if(!body)continue;
  if(i)Object.assign(body.art,old,{pin:null,jet:null,bubble:false,motor:0,targets:old.targets&&new Set(old.targets)});
  const art=body.art;
  if(!i&&art.pin){
   art.pin.x+=(source.cx-m.cx)/N;art.pin.y+=(source.cy-m.cy)/N
  }
  if(!i)for(const j of sim.lab.joints){
   if(!j.bodyA&&j.bodyB===b){
    j.pointB.x+=b.position.x-p.x;
    j.pointB.y+=b.position.y-p.y
   }
  }
  if(mode==='edit'){
   art.relax=null;art.impact=null;art.custom=true;
   const f=m.cells.size/ratio;
   if(old.units)art.units=old.units*f;
   if(old.water)art.water=Math.floor(old.water*Math.min(1,f));
   if(old.released)art.released=Math.floor(old.released*f);
   if(old.capacity)art.capacity=Math.max(1,Math.round(old.capacity*f));
   if(['wood','coal'].includes(art.kind))art.fuelArea=m.cells.size/(N*N);
  }
  rebuild(sim,body,m,p,a,v,spin);result.push(body)
 }
 sim.wakeStack();return result
}
function draw(sim,kind,points,width,solid=true,settings={}){
 if(!pens.has(kind)||!points.length)return;
 let b=sim.pick(points[0]);
 const extend=b?.label===kind;
 if(!extend)b=sim.add(kind,points[0].x,points[0].y,0,0,settings);
 if(!b)return;
 const m=extend?(b.art.mesh||stock(b)):{cx:0,cy:0,cells:new Set()};
 const cells=new Set(m.cells),r=Math.max(1.25,width*N/(2*b.art.s));
 const pts=points.map(p=>{const q=local(b,p);return {x:q.x+m.cx,y:q.y+m.cy}});
 for(let i=0;i<pts.length;i++)stamp(cells,pts[i-1]||pts[i],pts[i],r,false);
 if(solid&&pts.length>2&&Math.hypot(pts[0].x-pts.at(-1).x,pts[0].y-pts.at(-1).y)<r*2.35)fill(cells,pts);
 const mesh=geometry(cells);
 if(!extend){
  if(kind==='clay')b.art.units=8*cells.size/(N*N);
  if(kind==='sponge')b.art.capacity=Math.max(1,Math.round(216*cells.size/(N*N)));
  b.art.fuelArea=cells.size/(N*N);
  b.art.custom=true;
  rebuild(sim,b,mesh,world(b,mesh.cx,mesh.cy),0,{x:0,y:0},0)
 }else replace(sim,b,m,[cells],'edit');
 return b
}
function erase(sim,a,z,r){
 const ax=Math.min(a.x,z.x)-r,bx=Math.max(a.x,z.x)+r,ay=Math.min(a.y,z.y)-r,by=Math.max(a.y,z.y)+r;
 const dx=z.x-a.x,dy=z.y-a.y,len=dx*dx+dy*dy||1;
 function touches(p,extra=0){
  const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/len));
  return sq(p.x-a.x-dx*t)+sq(p.y-a.y-dy*t)<=sq(r+extra)
 }
 for(const arr of [sim.water.drops,sim.grains.items,sim.particles]){
  let count=0;for(const p of arr)if(!touches(p))arr[count++]=p;arr.length=count
 }
 for(const f of [...sim.balloons])if(touches(f.orb.position,f.orb.circleRadius))sim.pop(f);
 let limited=false;
 for(const b of [...sim.bodies]){
  if(b.bounds.min.x>bx||b.bounds.max.x<ax||b.bounds.min.y>by||b.bounds.max.y<ay)continue;
  if(b.isSensor){if(touches(b.position,b.art.s*.46))sim.remove(b);continue}
  const m=b.art.mesh||stock(b),cells=new Set(m.cells),p=local(b,a),q=local(b,z);
  for(const v of [p,q]){v.x+=m.cx;v.y+=m.cy}
  if(!stamp(cells,p,q,Math.max(1,r*N/b.art.s),true))continue;
  let groups=split(cells).filter(g=>g.size>=4);
  if(!pens.has(b.label)&&!['mud','soil'].includes(b.label))groups=groups.slice(0,1);
  if(groups.length+sim.bodies.length>301){limited=true;continue}
  replace(sim,b,m,groups,'edit')
 }
 return limited
}
// Resolve a local contact against the closest exposed face, even inside
// concave outlines. Used by heat, droplets and grains, including through holes.
function boundary(m){
 if(m.edges)return m.edges;
 const edges=[];
 for(const i of m.cells){
  const x=X(i),y=Y(i);
  if(!m.cells.has(i-stride))edges.push([x,y,x+1,y]);
  if(!m.cells.has(i+1))edges.push([x+1,y,x+1,y+1]);
  if(!m.cells.has(i+stride))edges.push([x+1,y+1,x,y+1]);
  if(!m.cells.has(i-1))edges.push([x,y+1,x,y])
 }
 return m.edges=edges
}
function probe(b,u,v,r){
 const m=b.art.mesh,d=b.art.s/N,x=u/d+m.cx,y=v/d+m.cy;
 if(x<m.left-r/d||y<m.top-r/d||x>m.right+r/d||y>m.bottom+r/d)return;
 const inside=m.cells.has(key(Math.floor(x),Math.floor(y)));
 let best=inside?Infinity:sq(r/d),hit;
 // Only test nearby cell edges for exterior particles in a large bounding box.
 if(!inside){
  let close=false;
  for(let i=Math.floor(x-r/d);i<=x+r/d&&!close;i++)
   for(let j=Math.floor(y-r/d);j<=y+r/d;j++)if(m.cells.has(key(i,j))){close=true;break}
  if(!close)return
 }
 for(const [x0,y0,x1,y1] of boundary(m)){
  const a=x1-x0,c=y1-y0,t=Math.min(1,Math.max(0,(x-x0)*a+(y-y0)*c));
  const dx=x-x0-a*t,dy=y-y0-c*t,d2=dx*dx+dy*dy;
  if(d2>=best)continue;
  best=d2;const n=Math.sqrt(best);
  hit={nx:inside||!n?c:dx/n,ny:inside||!n?-a:dy/n,depth:r+(inside?n:-n)*d}
 }
 return hit
}
function reaches(b,p,r){
 if(p.x<b.bounds.min.x-r||p.x>b.bounds.max.x+r||p.y<b.bounds.min.y-r||p.y>b.bounds.max.y+r)return false;
 const q=local(b,p),m=b.art.mesh,d=b.art.s/N;
 return m.cells.has(key(Math.floor(q.x+m.cx),Math.floor(q.y+m.cy)))||!!probe(b,q.x*d,q.y*d,r)
}
// Drop sub-cell stair steps along diagonals without joining separate loops.
function simplify(points){
 if(points.length<10)return points;
 const path=points.concat([points[0]]),n=points.length,keep=new Set([0,n]);
 const stack=[[0,n]];
 while(stack.length){
  const [a,b]=stack.pop(),[x,y]=path[a],dx=path[b][0]-x,dy=path[b][1]-y,len=dx*dx+dy*dy||1;
  let idx=0,best=1.04*1.04;
  for(let i=a+1;i<b;i++){
   const u=path[i][0]-x,v=path[i][1]-y,t=Math.min(1,Math.max(0,(u*dx+v*dy)/len));
   const d=sq(u-dx*t)+sq(v-dy*t);
   if(d>best){best=d;idx=i}
  }
  if(idx){keep.add(idx);stack.push([a,idx],[idx,b])}
 }
 return keep.size<4?points:points.filter((p,i)=>keep.has(i))
}
function outline(m){
 if(m.path)return m.path;
 const edges=new Map(),path=new Path2D();
 for(const [x,y,u,v] of boundary(m)){
  const k=key(x,y);if(!edges.has(k))edges.set(k,[]);edges.get(k).push(key(u,v))
 }
 for(const [start,stack] of edges)while(stack.length){
  const points=[];let i=start;
  do{points.push([X(i)-m.cx,Y(i)-m.cy]);i=edges.get(i).pop()}while(i!==start);
  const pts=simplify(points);
  for(let j=0;j<pts.length;j++){
   const [x,y]=pts[j];
   const corner=q=>{
    const dx=q[0]-x,dy=q[1]-y,k=Math.min(.5,1.45/(Math.hypot(dx,dy)||1));
    return [x+dx*k,y+dy*k]
   };
   const from=corner(pts[(j+pts.length-1)%pts.length]),to=corner(pts[(j+1)%pts.length]);
   if(!j)path.moveTo(...from);else path.lineTo(...from);
   path.quadraticCurveTo(x,y,...to)
  }
  path.closePath()
 }
 return m.path=path
}
function impact(sim,b,other,speed,pair){
 const o=b.art;
 if(!o||b.isStatic||o.nextImpact>sim.t||o.relax||other.label==='balloon'||sim.grab?.parts.some(p=>p.b===b))return;
 let profile=flexible[b.label];
 if(b.label==='iron'&&o.heat>.55)profile=[.85,.2,0];
 const hard=['wood','brick','glass','stone','ice','coal'].includes(b.label)&&o.custom;
 if(!profile&&!hard)return;
 const intensity=speed/Math.sqrt(sim.size)*(other.isStatic?1:Math.min(1,Math.sqrt(2*other.mass/(other.mass+(b.isStatic?sim.size**2*.001:b.mass)))));
 if(intensity<(profile?.[0]??(b.label==='glass'?.85:1.55))||o.impact?.intensity>=intensity)return;
 const c=pair.collision,pts=c.supports.slice(0,c.supportCount||1).filter(Boolean);
 if(!pts.length)return;
 const p={x:0,y:0};
 for(const q of pts){p.x+=q.x/pts.length;p.y+=q.y/pts.length}
 const sign=c.parentA===b?1:-1,co=Math.cos(b.angle),si=Math.sin(b.angle);
 const x=sign*(co*c.normal.x+si*c.normal.y),y=sign*(co*c.normal.y-si*c.normal.x);
 o.impact={p:local(b,p),x,y,intensity,profile,hard}
}
function step(sim,b){
 const o=b.art;
 if(o.relax&&o.relax.at<=sim.t&&!sim.grab?.parts.some(p=>p.b===b)){
  const info=o.relax;
  o.relax=info.next;
  const mass=b.mass;
  replace(sim,b,o.mesh,[info.cells],'recover');
  if(!b.isStatic){Body.setMass(b,mass);inertia(b)}
  if(!o.relax)o.nextImpact=sim.t+.07;
  return
 }
 const force=o.impact;if(!force)return;
 o.impact=null;
 if(sim.grab?.parts.some(p=>p.b===b))return;
 const m=o.mesh||stock(b),{x,y,p,intensity,profile,hard}=force;
 const radius=(profile?.[1]??.22)*N;
 const depth=Math.max(2,Math.round(radius*Math.min(1.05,.46+.32*intensity)));
 const cx=p.x+m.cx,cy=p.y+m.cy;
 const changed=new Set(m.cells),removed=[];
 // Pressure falls off across the contact patch. A rigid drawing can chip at
 // its edge. Compliant material compresses and eventually regains its shape.
 for(const i of m.cells){
  const u=X(i)+.5-cx,v=Y(i)+.5-cy,across=u*y-v*x,along=u*x+v*y;
  if(Math.abs(across)<radius&&along> -radius&&along<depth*(1-sq(across/radius))){
   changed.delete(i);removed.push(i)
  }
 }
 if(!removed.length)return;
 o.nextImpact=sim.t+.28;
 if(hard){
  const groups=split(changed).filter(g=>g.size>=5);
  if(groups.length+sim.bodies.length<=301)replace(sim,b,m,groups,'edit');
  return
 }
 if(changed.size<m.cells.size*.5||split(changed).length!==1)return;
 if(profile[2]){
  const mid=new Set(changed);
  for(const i of removed)if((X(i)+.5-cx)*x+(Y(i)+.5-cy)*y>depth*.32)mid.add(i);
  o.relax={cells:mid,at:sim.t+profile[2]*.55,next:{cells:m.cells,at:sim.t+profile[2],next:null}}
 }else{
  // Displace plastic material into two short ridges beside the indent.
  for(let pass=0,left=removed.length;pass<4&&left;pass++){
   const candidates=new Set();
   for(const i of changed){
    const u=X(i)+.5-cx,v=Y(i)+.5-cy,d=u*x+v*y,s=Math.abs(u*y-v*x);
    if(d<0||d>radius*1.6||s<radius*.88||s>radius*1.9)continue;
    for(const delta of neighbours)if(!changed.has(i+delta)&&!m.cells.has(i+delta))candidates.add(i+delta)
   }
   for(const i of candidates){changed.add(i);if(!--left)break}
  }
 }
 const mass=b.mass;
 replace(sim,b,m,[changed],'deform');
 if(!b.isStatic){Body.setMass(b,mass);inertia(b)}
}
const Shapes={draw,erase,step,impact,probe,reaches,world,local,outline,inertia,pens,N};
if(typeof module!=='undefined')module.exports=Shapes;else root.Shapes=Shapes
})(globalThis,typeof require==='function'?require('./vendor/matter.min.js'):globalThis.Matter);
