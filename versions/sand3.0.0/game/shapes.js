
'use strict';
// Material masks stay in body coordinates for editing, heat and fluids.
// Deformable solids use continuous outlines and independent contact proxies.
(function(root,Runtime){
const {Sleeping}=typeof require==='function'?require('./contacts.js'):root.Contacts;
const {Body,Bodies,Vertices}=typeof require==='function'?require('./bodies.js'):root.RigidBodies;
const Fracture=typeof require==="function"?require("./fracture.js"):root.Fracture;
const Iron=typeof require==="function"?require("./iron.js"):root.Iron;
const Flex=typeof require==="function"?require("./flex.js"):root.Flex;
const Surface=typeof require==="function"?require("./surface.js"):root.Surface;
// Test harness can replay cumulative stages in a separate JS realm.
const tuning=root.__K144||{},stage=tuning.stages??7;
const opt149_4=true;
const opt149_6=true;
const coordinate=stage>=1&&!tuning.no1;
const separated=new WeakMap();
// History retains immutable sheet sources, seam trees and material masks.
// Mutating solvers detach shared storage before the first write.
const retained=new WeakSet();
function holdFields(art,memo){
 for(const obj of [art.sheet,art.carbon?.node,art.embers,art.charred,art.mesh?.cells]){
  if(!obj||obj.columns)continue;
  retained.add(obj);memo.set(obj,obj)
 }
}
function writable(o,key){
 if(retained.has(o[key]))o[key]=new Map(o[key])
}
const N=18, stride=65536, key=(x,y)=>x+y*stride;
const Y=i=>Math.round(i/stride), X=i=>i-Y(i)*stride;
const neighbours=[1,-1,stride,-stride];
const sq=x=>x*x;
// Speeds in multiples of sqrt(block size). Apply the threshold to
// transferred normal motion, never tangential speed or cursor distance.
const failureSpeed={wood:1.88,coal:.79,brick:1.53,ice:1.55,stone:1.85,glass:1.14,soil:1.04};
const flexible={plastic:[.34,.33,0],mud:[.52,.23,0],
 rubber:[.31,.19,.19],jelly:[.42,.29,.45],slime:[.52,.24,.52],sponge:[.29,.24,.32],cube:[1.05,.14,.26]};
const pens=new Set(['cube','wood','ice','iron','rubber','glass','brick','sponge','slime','coal','stone','plastic','jelly']);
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
 return {cells,cx,cy,left:0,top:0,right:w,bottom:h}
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
 // These runs are already pairwise maximal: touching with equal width
 // would have extended the same run, a partial seam is non-convex.
 return {cells,rects,left,top,right,bottom,cx:sx/cells.size,cy:sy/cells.size}
}
function split(cells,consume=false){
 const rest=consume?cells:new Set(cells),groups=[];
 for(const start of rest){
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
 const metric=b.art.mesh.metric;
 if(metric&&Number.isFinite(metric.r2)){
  Body.setInertia(b,Math.max(.001,Body.inertiaScale*b.mass*metric.r2*sq(b.art.s/N)));return
 }
 let inertia=0,total=0;
 for(let i=1;i<b.parts.length;i++){
  const p=b.parts[i];total+=p.mass;
  inertia+=p.inertia+4*p.mass*(sq(p.position.x-b.position.x)+sq(p.position.y-b.position.y))
 }
 Body.setInertia(b,b.label==='spring'?Infinity:Math.max(.001,inertia*b.mass/(total||1)))
}
// A refit replaces every local vertex. Rotating and translating the old
// compound back to the origin first would visit all those vertices twice.
// Keep the previous local centres solely for contact id invalidation.
function resetIron(b){
 const a=b.angle,co=Math.cos(a),si=Math.sin(a),pos=b.position;
 for(let i=1;i<b.parts.length;i++){
  const p=b.parts[i].position,x=p.x-pos.x,y=p.y-pos.y;
  p.x=x*co+y*si;p.y=y*co-x*si
 }
 b.anglePrev-=a;b.angle=0;
 b.positionPrev.x-=pos.x;b.positionPrev.y-=pos.y;
 pos.x=pos.y=0
}
// A fracture is synchronous. Borrow only the old parent's surplus
// collision parts, never a body from another break, frame or world.
// A live (including sleeping) pair or a pending collisionEnd still owns
// its supports. Reserve the matching first-piece slots used by v98 too.
function fractureParts(sim,b,first){
 sim.origin150?.refit(b);
 const free=[],pairs=sim.engine.pairs;
 // A donor can change vertex count before its old slot is visited.
 // Decide which slots will be refitted before mutating any donor.
 const reserved=first.sheetCut?new Uint8Array(b.parts.length):null;
 const held=b.parts.length>1?pairs.protectedParts():null;
 for(let i=1;i<b.parts.length;i++){
  const p=b.parts[i],span=first.sheetCut&&first.rects[i-1]?.points;
  if(span&&span.length===p.vertices.length){reserved[i]=1;continue}
  if(p.parent!==b||p.label!==b.label||p.isStatic||p.isSleeping||p.events||p.art||
     p.parts.length!==1||p.parts[0]!==p||p.vertices.length>4||held?.has(p)||hasPluginState(p.plugin))continue;
  free.push(p)
 }
 return {free,held,reserved,points:[]}
}
function hasPluginState(plugin){
 for(const key in plugin)return true;
 return false
}
// Only passive compound children qualify. Only the parent is integrated.
// Preserve the allocated vectors, reset contact state and mint a new id.
function renewIron(p,opts){
 p.id=Runtime.nextId();p.parent=p;
 p.angle=p.anglePrev=p.angularVelocity=p.angularSpeed=p.speed=p.motion=0;
 p.positionImpulse.x=p.positionImpulse.y=p.force.x=p.force.y=p.torque=0;
 p.constraintImpulse.x=p.constraintImpulse.y=p.constraintImpulse.angle=0;
 p.velocity.x=p.velocity.y=p.totalContacts=p.sleepCounter=0;
 p.isSensor=opts.isSensor;p.friction=opts.friction;p.restitution=opts.restitution;
 p.density=opts.density;p.frictionStatic=.5;p.frictionAir=.01;
 p.collisionFilter.category=1;p.collisionFilter.mask=0xffffffff;p.collisionFilter.group=0;
 p.timeScale=1;p.deltaTime=1000/60;p.slop=.05;p.sleepThreshold=60;
 return p
}
// Retain the density measured by the factory for the current stock size,
// including its area/mass rounding. No rigid body survives in this cache.
let blankSize,blankDensity;
function spawnPiece(sim,b,p,a,o,pool){
 const options={stage:o.stage,strength:o.strength,fragment:true};
 if(pool&&b.label==='iron'&&blankSize===sim.size&&pool.free.length){
  const shell=renewIron(pool.free.pop(),b);
  shell.density=blankDensity;
  shell.position.x=shell.position.y=shell.positionPrev.x=shell.positionPrev.y=0;
  shell.isSensor=false;options.ironShell=shell
 }
 const body=sim.add(b.label,p.x,p.y,o.color,a,options);
 if(pool&&b.label==='iron'&&body&&!options.ironShell){blankDensity=body.density;blankSize=sim.size}
 return body
}
function refitIron(part,points,mesh,d,density,fresh,recycle){
 // Keep the previous vertex objects intact while the solver owns them.
 const vertices=recycle?part.vertices:[];
 let cx=0,cy=0;
 for(let i=0;i<points.length;i++){
  const p=points[i];
  const v=vertices[i]??={x:0,y:0,index:i,body:part,isInternal:false};
  v.x=(p[0]-mesh.cx)*d;v.y=(p[1]-mesh.cy)*d;v.isInternal=false
 }
 vertices.length=points.length;
 const area=Vertices.area(vertices,true);
 for(let i=0;i<vertices.length;i++){
  const a=vertices[i],b=vertices[(i+1)%vertices.length],cross=a.x*b.y-a.y*b.x;
  cx+=(a.x+b.x)*cross;cy+=(a.y+b.y)*cross
 }
 cx/=6*area;cy/=6*area;
 if(!fresh&&sq(part.position.x-cx)+sq(part.position.y-cy)>d*d*16)part.id=Runtime.nextId();
 part.position.x=part.positionPrev.x=cx;part.position.y=part.positionPrev.y=cy;
 part.angle=part.anglePrev=0;part.vertices=vertices;
 Vertices.axes(part.axes,vertices);
 part.area=Math.abs(area);Body.setMass(part,density*part.area);
 Vertices.translate(vertices,part.position,-1);
 Body.setInertia(part,Body.inertiaScale*Vertices.inertia(vertices,part.mass));
 Vertices.translate(vertices,part.position);
 // Body.setParts updates bounds after all parts have been refitted.
 return part
}
// Rebuild outside the solver. Keep the parent identity for constraints,
// object selection, magnets, timers and existing achievements.
function phase161(d,key){
 const t=performance.now(),prior=d.phase;
 if(prior)d[prior]+=t-d.mark;
 d.phase=key;d.mark=t;return prior
}
function rebuild(sim,b,mesh,pos,angle,velocity,spin,flex=false,pool=null){
 const d=sim.p2?.publishing?null:sim.profile?.detail161;
 if(!d)return rebuild161(sim,b,mesh,pos,angle,velocity,spin,flex,pool);
 const prev=phase161(d,"mesh");
 try{return rebuild161(sim,b,mesh,pos,angle,velocity,spin,flex,pool)}finally{phase161(d,prev)}
}
function rebuild161(sim,b,mesh,pos,angle,velocity,spin,flex,pool){
 sim.origin150?.refit(b);
 if(!flex){delete b.art.flex;delete b.art.strikes}
 const pin=b.isStatic,o=b.art,d=o.s/N;
 if(pin)Body.setStatic(b,false);
 const opts={density:b.density,friction:b.friction,restitution:b.restitution,label:b.label,isSensor:b.isSensor};
 // The mask already has numeric rectangles. Skip creating and
 // parsing an SVG path per part when a dissolving edge changes.
 const reuse=flex?o.flex?.cloud:mesh.sheetCut&&b.parts.length>1;
 const refit=(reuse||mesh.sheetCut)&&deformable(b)&&mesh.rim;
 if(refit)resetIron(b);
 else if(reuse){Body.setAngle(b,0);Body.setPosition(b,{x:0,y:0})}
 // Reset the old transform before a strip donates any local vertices.
 if(pool&&!reuse&&!refit){Body.setAngle(b,0);Body.setPosition(b,{x:0,y:0})}
 // Outside a fracture, a detached vertex is reusable only when the solver
 // owns no live or retired collision supports. Never reuse the parent.
 const freeWood=refit&&flex&&b.label==='wood'&&!sim.engine.pairs.list.length&&!sim.engine.pairs.collisionEnd.length;
 let parts=mesh.rects.map((r,index)=>{
  if(r.points){
   const prior=refit&&(!pool||pool.reserved?.[index+1])&&b.parts[index+1];
   // Strips used to construct every child trapezoid through Body.create.
   // They need fresh ids, even if the old parent had matching spans.
   if((refit||pool)&&r.points.length<=4){
    const fresh=!prior||prior.vertices.length!==r.points.length;
    const donor=fresh&&pool?.free.pop();
    const part=donor?renewIron(donor,opts):fresh?Body.blank(opts):prior;
    const recycle=donor||(!fresh&&(freeWood||pool&&!pool.held?.has(part)));
    return refitIron(part,r.points,mesh,d,opts.density,fresh,recycle)
   }
   const vertices=r.points.map(([x,y])=>({x:(x-mesh.cx)*d,y:(y-mesh.cy)*d}));
   const center=Vertices.centre(vertices);
   const part=reuse&&b.parts[index+1];
   if(part&&part.vertices.length===vertices.length){
    // Refit an existing hull. Never carry cached contact impulses across
    // unrelated pieces after the adaptive spans have moved far apart.
    if(sq(part.position.x-center.x)+sq(part.position.y-center.y)>d*d*16)part.id=Runtime.nextId();
    part.position.x=part.positionPrev.x=center.x;part.position.y=part.positionPrev.y=center.y;
    part.angle=part.anglePrev=0;part.density=opts.density;
    Body.setVertices(part,vertices);return part
   }
   return Body.part({...opts,position:center,vertices})
  }
  const w=r.w*d,h=r.h*d;
  return Bodies.rectangle((r.x+r.w/2-mesh.cx)*d,(r.y+r.h/2-mesh.cy)*d,w,h,opts,true)
 });
 if(mesh.primitive==='ellipse'){
  const oval=Bodies.polygon(0,0,40,(mesh.right-mesh.left)*d/2,opts,true);
  Body.scale(oval,1,(mesh.bottom-mesh.top)/(mesh.right-mesh.left));parts=[oval]
 }
 if(!pool&&!reuse&&!refit){Body.setAngle(b,0);Body.setPosition(b,{x:0,y:0})}b.circleRadius=0;
 const continuous=(reuse||mesh.sheetCut)&&mesh.rim;
 if(continuous||pool){
  // Only the live rim contributes to a sheet's enclosing hull.
  const points=pool?pool.points:[];points.length=0;
  if(!continuous){
   for(const part of parts)for(const vertex of part.vertices)points.push(vertex)
  }else if(mesh.loops){
   for(const path of mesh.loops)for(const p of path)points.push({x:(p[0]-mesh.cx)*d,y:(p[1]-mesh.cy)*d})
  }else for(const p of mesh.rim)points.push({x:(p[0]-mesh.cx)*d,y:(p[1]-mesh.cy)*d});
  const hull=Vertices.hull(points);
  if(continuous&&parts.length&&hull.length<=96&&
     (b.label==='wood'||b.label==='iron'&&b.position.x===0&&b.position.y===0)){
   // The compound takes its mass and inertia from the child
   // trapezoids in setParts. Keep the very same hull, normals and centre
   // rounding, without constructing a second copy as a temporary body.
   const centre=Vertices.centre(hull);
   b.vertices=hull;
   for(let i=0;i<hull.length;i++){
    const v=hull[i];v.index=i;v.body=b;v.isInternal=false
   }
   Vertices.axes(b.axes,hull);
   Vertices.translate(hull,centre,-1);Vertices.translate(hull,centre)
  }else{
   Body.setVertices(b,hull);Vertices.translate(b.vertices,Vertices.centre(hull))
  }
  Body.setParts(b,parts,false,true)
 }else Body.setParts(b,parts,true,true);
 o.mesh=mesh;o.width=(mesh.right-mesh.left)/N;o.height=(mesh.bottom-mesh.top)/N;
 if(mesh.metric){
  // Geometry is already expressed around the true material centroid.
  b.position.x=b.position.y=b.positionPrev.x=b.positionPrev.y=0;
  b.area=mesh.metric.area*d*d;Body.setDensity(b,opts.density)
 }
 if(!reuse||mesh.metric)inertia(b);
 Body.place(b,angle,pos);
 Sleeping.set(b,false);
 Body.setVelocity(b,velocity);Body.setAngularVelocity(b,spin);
 if(pin)Body.setStatic(b,true);
 sim.contain(b);sim.areas?.refit(b)
}
function wakeNearby(sim,parts){
 // Geometry edits invalidate their registered supports in Store.reshape.
 // Engine-originated cuts already did so before dispatching the event.
 if(!sim.p2.publishing)for(const b of parts)if(b.art&&sim.hasBody(b))Sleeping.set(b,false)
}
// A cursor point uses the very same material interpolation as the skin.
// Invert the deformed point only on pickup, keep the binding off the body.
function bindHandle(part){
 const b=part.b,r=b.art.flex;
 if(!r?.cloud)return;
 const q=local(b,{x:b.position.x-part.dx,y:b.position.y-part.dy}),m=b.art.mesh||r.base;
 const x=q.x+m.cx,y=q.y+m.cy;
 let u=x,v=y;
 for(let i=0;i<5;i++){
  const sheet={xy:[u,v]},pos=Surface.project(sheet,r,Iron,Flex,part);
  part.rest=sheet;part.flex=r;
  if(Math.abs(x-pos[0])+Math.abs(y-pos[1])<.001)break;
  u+=x-pos[0];v+=y-pos[1]
 }
}
function followHandle(part){
 const b=part.b,r=b.art.flex;
 if(!r?.cloud)return;
 if(part.flex!==r){bindHandle(part);return}
 const m=b.art.mesh||r.base,xy=Surface.project(part.rest,r,Iron,Flex,part);
 const p=world(b,xy[0]-m.cx,xy[1]-m.cy);
 part.joint.pointB.x=-(part.dx=b.position.x-p.x);
 part.joint.pointB.y=-(part.dy=b.position.y-p.y)
}
function replace(sim,b,source,groups,mode,contours,splitEmbers,unionTarget){
 const d=sim.p2?.publishing?null:sim.profile?.detail161;
 if(!d)return replace161(sim,b,source,groups,mode,contours,splitEmbers,unionTarget);
 const prev=phase161(d,"breaks");
 try{return replace161(sim,b,source,groups,mode,contours,splitEmbers,unionTarget)}finally{phase161(d,prev)}
}
function replace161(sim,b,source,groups,mode,contours,splitEmbers,unionTarget){
 // Retain only the actual old footprint, without velocity padding.
 const prior={bounds:{min:{x:Infinity,y:Infinity},max:{x:-Infinity,y:-Infinity}}};
 for(const p of b.vertices){
  const {min,max}=prior.bounds;
  min.x=Math.min(min.x,p.x);min.y=Math.min(min.y,p.y);
  max.x=Math.max(max.x,p.x);max.y=Math.max(max.y,p.y)
 }
 const o=b.art,a=b.angle,v={...b.velocity},spin=b.angularVelocity,ratio=source.cells.size;
 if(mode==='edit'&&o.chipAge!=null){delete o.chipAge;delete o.fade}
 if(!groups.length){sim.remove(b);return []}
 // Keep the pivot on the side that still owns its material after editing.
 const hinges=[];
 if(b.label==='wood')for(const j of sim.lab.joints){
  if(!j.fibre||j.bodyA!==b&&j.bodyB!==b)continue;
  const side=j.bodyA===b?'A':'B',v=j['point'+side];
  hinges.push({j,side,p:{x:b.position.x+v.x,y:b.position.y+v.y}})
 }
 const grip=sim.grab||sim.finalSweep,part=grip?.members.get(b);
 if(part)followHandle(part);
 const mark=part&&{x:b.position.x-part.dx,y:b.position.y-part.dy};
 const anchors=sim.lab.nails(b).map(j=>{
  const q=local(b,j.pointA),at=key(Math.floor(q.x+source.cx),Math.floor(q.y+source.cy));
  let index=groups.findIndex(part=>part.has(at));
  // The continuous contact edge can be half a cell away from its mask.
  if(contours&&index<0){
   const nearest=nearCell(source,q.x+source.cx,q.y+source.cy);
   index=groups.findIndex(part=>part.has(nearest))
  }
  return {j,index}
 });
 const meshes=contours||groups.map(geometry);
 const pool=contours&&deformable(b)?fractureParts(sim,b,meshes[0]):null;
 const places=unionTarget?[unionTarget]:meshes.map(m=>world(b,m.cx-source.cx,m.cy-source.cy));
 if(o.sheet){
  if(b.label==='wood')grainAngle(b);
  // Erasing or burning a still bent part also retires its solver.
  if(o.flex)o.sheet=Surface.commit(o.sheet,o.flex,Iron,Flex)
 }
 if(meshes.length===1)writable(o,'embers');
 const old={...o},result=[];
 // One stable partition per sparse map. Skip non-material front entries
 // exactly as the general edit path does.
 let split;
 if(!tuning.undo2&&meshes.length===2&&meshes[0].carbonCut&&meshes[1].carbonCut){
  split={};
  for(const k of ['damp','front','quenched','charred'])if(old[k]){
   const maps=split[k]=[new Map(),new Map()];
   for(const [id,value] of old[k]){
    if(groups[0].has(id))maps[0].set(id,value);
    else if(groups[1].has(id))maps[1].set(id,value)
   }
  }
 }
 for(let i=0;i<meshes.length;i++){
  const m=meshes[i],p=places[i];
  const body=i?spawnPiece(sim,b,p,a,o,pool):b;
  if(!body)continue;
  if(i)Object.assign(body.art,old,{pin:null,jet:null,bubble:false,motor:0,targets:old.targets&&new Set(old.targets)});
  const art=body.art;
  if(i&&b.label==='wood'&&old.settings)art.settings={...old.settings};
  if(mode==='edit'){
   if(old.temper){
    art.temper=new Map();art.heat=0;
    for(const [cell,h] of old.temper)if(m.cells.has(cell)){
     art.temper.set(cell,h);art.heat=Math.max(art.heat,h)
    }
   }
   if(pens.has(b.label)){
    // A tear passes only the moving contour. Keep finite texture bounds
    // from the original mesh even when it breaks on the first step.
    const skin=contours&&old.mesh||source;
    art.skin=old.skin||{stock:!old.mesh&&!contours,cx:skin.cx,cy:skin.cy,
     left:skin.left??m.left,top:skin.top??m.top,right:skin.right??m.right,bottom:skin.bottom??m.bottom};
    if(m.cells.size>ratio&&(!contours||!old.sheet)){
     art.skin=null;
     if(b.label==='wood'&&!art.torn)delete art.grainAngle;
     art.edgeSources=null
    }
   }
   if(['wood','coal','stone','brick','ice'].includes(b.label)){
    for(const field of ['damp','front','quenched','charred']){
     if(split?.[field])art[field]=split[field][i];
     else if(old[field]){
      art[field]=new Map();
      for(const [id,value] of old[field])if(m.cells.has(id))art[field].set(id,value)
     }
    }
    if(old.embers)art.edgeSources=null;
    if(old.spots)art.spots=old.spots.filter(p=>m.cells.has(p.i));
    art.splashes=null;art.wetFrame=-1;
    if(old.embers){
     // A single remnant keeps its map. Splitting needs independent maps.
     if(meshes.length===1){
      for(const cell of old.embers.keys())if(!m.cells.has(cell))old.embers.delete(cell)
     }else if(splitEmbers){
      art.embers=splitEmbers[i]
     }else{
      art.embers=new Map();
      for(const [cell,age] of old.embers)if(m.cells.has(cell))art.embers.set(cell,age)
     }
     if(!art.embers.size){art.fire=false;art.heat=0;art.embers=null}
    }
    if(old.focus)art.focus={x:old.focus.x+source.cx-m.cx,y:old.focus.y+source.cy-m.cy}
   }
   art.relax=null;art.impact=null;art.custom=true;
   delete art.carbon;delete art.crush;delete art.coalBlow;
   const f=m.cells.size/ratio;
   if(old.units)art.units=old.units*f;
   if(old.water)art.water=Math.floor(old.water*Math.min(1,f));
   if(old.released)art.released=Math.floor(old.released*f);
   if(old.capacity)art.capacity=Math.max(1,Math.round(old.capacity*f));
   if(['wood','coal'].includes(art.kind))art.fuelArea=m.cells.size/(N*N);
  }
  rebuild(sim,body,m,p,a,v,spin,false,pool);
  if(art.fuelBase){
   Ash.properties(body,m)
  }
  if(old.sheet&&!contours&&m.cells.size>ratio&&!art.torn)initSurface(body,old.sheet.source.seed);
  if(coordinate&&meshes.length>1)separated.set(body,sim.t);
  if(meshes.length>1)body.origin='fragment';
  result.push(body)
 }
 if(mark){
  const piece=sim.p2.publishing&&sim.p2.rt.grip.handle===sim.p2.records.get(b)?.id?b:result.find(body=>materialPick(body,mark))||
   result.find(body=>reaches(body,mark,0))||(splitEmbers&&result.reduce((a,b)=>
    sq(a.position.x-mark.x)+sq(a.position.y-mark.y)<sq(b.position.x-mark.x)+sq(b.position.y-mark.y)?a:b));
  sim.rebindGrip(grip,part,piece,mark)
 }
 for(const {j,index} of anchors){
  if(result[index])sim.lab.bind(j,result[index]);else sim.lab.unhook(j)
 }
 for(const {j,side,p} of hinges){
  const part=result.find(q=>reaches(q,p,q.art.s*.08));
  if(!part){sim.lab.unhook(j);continue}
  j['body'+side]=part;j['angle'+side]=part.angle;
  j['point'+side]={x:p.x-part.position.x,y:p.y-part.position.y}
 }
 wakeNearby(sim,[prior,...result]);return result
}
// A union is associative for cells but not for floating-point mass,
// pose and velocity. Update only the touched scanlines. Replay the small
// scalar sums in setParts order without making intermediate bodies,
// vertices, hulls, contacts or spatial trees. Preserve the rounded pose
// used by the next donor even after hundreds of successive additions.
function strokeMass(b,base,initial){
 const lines=new Map(),dirty=new Set(),cols=new Map(),ordered=[];
 const state={art:b.art,angle:b.angle,position:{...b.position},cx:base.cx,cy:base.cy,
  density:b.density,mass:0,target:null};
 let leftY=Infinity,rightY=-Infinity,sx=0,sy=0,count=0;
 function add(id){
  const x=X(id),y=Y(id);
  let row=lines.get(y);
  if(!row)lines.set(y,row={cells:[],runs:[]});
  row.cells.push(x);dirty.add(row);
  leftY=Math.min(leftY,y);rightY=Math.max(rightY,y);
  count++;sx+=x+.5;sy+=y+.5
 }
 for(const id of initial)add(id);
 function update(){
  for(const row of dirty){
   const xs=row.cells;
   xs.sort((a,b)=>a-b);
   let k=0;
   for(let j=0;j<xs.length;j++){
    const x=xs[j];
    while(xs[j+1]===xs[j]+1)j++;
    const run=row.runs[k++]??={};
    run.x=x;run.w=xs[j]+1-x;run.id=key(x,run.w)
   }
   row.runs.length=k
  }
  dirty.clear();ordered.length=0;cols.clear();
  for(let y=leftY;y<=rightY;y++){
   const line=lines.get(y);if(!line)continue;
   for(const run of line.runs){
    const old=cols.get(run.id);
    if(old&&old.y+old.h===y)old.h++;
    else{run.y=y;run.h=1;cols.set(run.id,run);ordered.push(run)}
   }
  }
  const d=b.art.s/N,cx=sx/count,cy=sy/count;
  let mass=0,area=0,x=0,y=0;
  for(const r of ordered){
   const a=(r.w*d)*(r.h*d),m=a*state.density;
   x+=(r.x+r.w/2-cx)*d*m;y+=(r.y+r.h/2-cy)*d*m;
   mass+=m;area+=a
  }
  const target=world(state,cx-state.cx,cy-state.cy);
  x/=mass;y/=mass;
  state.position.x=x+(target.x-x);state.position.y=y+(target.y-y);
  state.inputDensity=state.density;state.target=target;
  state.mass=mass;state.density=mass/area;state.cx=cx;state.cy=cy
 }
 state.add=add;state.update=update;
 return state
}
// Gather ordinary pencil unions before constructing any collider. Sample
// into the original receiver grid exactly once per donor, in scene order.
// Wall relocation, live thermal maps and pinned/linked material use join()
// so that their intermediate effects are processed in the original order.
function collectStrokes(sim,b,m,initial,extend){
 const cold=o=>!o.fire&&!o.heat&&!o.charring&&!o.embers?.size&&!o.damp?.size&&
  !o.temper?.size&&!o.front?.size&&!o.charred?.size&&!o.quenched?.size&&!o.flex&&!o.fuelBase;
 if(b.isStatic||sim.bodies.some(a=>a.events?.sleepEnd?.length)||!cold(b.art)||b.label==='sponge'||sim.lab.joints.length||sim.balloons.length)return;
 const scale=b.art.s/N,c=Math.cos(b.angle)*scale,s=Math.sin(b.angle)*scale;
 const edge=(Math.abs(c)+Math.abs(s))*.5;
 let l=Infinity,r=-Infinity,t=Infinity,d=-Infinity;
 function include(set){
  for(const i of set){
   const u=X(i)+.5-m.cx,v=Y(i)+.5-m.cy;
   const x=b.position.x+c*u-s*v,y=b.position.y+s*u+c*v;
   l=Math.min(l,x-edge);r=Math.max(r,x+edge);t=Math.min(t,y-edge);d=Math.max(d,y+edge)
  }
  return l>1e-6&&r<sim.w-1e-6&&t>1e-6&&d<sim.h-1e-6
 }
 if(!include(initial))return;
 let cells=initial,vx=extend?b.velocity.x:0,vy=extend?b.velocity.y:0;
 const donors=[],fields=[];
 const k=b.deltaTime/Runtime.delta;
 let state=null;
 for(const a of sim.bodies){
  if(a===b||a.label!==b.label)continue;
  const {min,max}=a.bounds;
  if(min.x>r+1e-7||max.x<l-1e-7||min.y>d+1e-7||max.y<t-1e-7)continue;
  if(!state){
   state=strokeMass(b,m,initial);state.update()
  }
  if(state.pending){state.update();state.pending=false}
  const part=project(a.art.mesh||stock(a),a,state,state,null,sim,fields);
  let shared=false;
  for(const id of part)if(cells.has(id)){shared=true;break}
  if(!shared)continue;
  if(a.isStatic||!cold(a.art)||!include(part))return;
  const mass=state.mass;
  vx=(state.position.x-(state.position.x-vx*k))/k;
  vy=(state.position.y-(state.position.y-vy*k))/k;
  vx=(vx*mass+a.velocity.x*a.mass)/(mass+a.mass);
  vy=(vy*mass+a.velocity.y*a.mass)/(mass+a.mass);
  if(!donors.length)cells=new Set(initial);
  for(const id of part)if(!cells.has(id)){state.add(id);cells.add(id)}
  state.pending=true;donors.push(a)
 }
 if(!donors.length)return {cells,donors};
 if(state.pending)state.update();
 return {cells,donors,vx,vy,density:state.inputDensity,target:state.target}
}
function draw(sim,kind,points,width,solid=true,settings={}){
 if(!pens.has(kind)||!points.length)return;
 let b=sim.pick(points[0]);
 const extend=b?.label===kind;
 if(!extend)b=sim.add(kind,points[0].x,points[0].y,0,0,{...settings,drawing:true});
 if(!b)return;
 const m=extend?(b.art.mesh||stock(b)):{cx:0,cy:0,cells:new Set()};
 const cells=new Set(m.cells),r=Math.max(1.25,width*N/(2*b.art.s));
 const pts=points.map(p=>{const q=local(b,p);return {x:q.x+m.cx,y:q.y+m.cy}});
 for(let i=0;i<pts.length;i++)stamp(cells,pts[i-1]||pts[i],pts[i],r,false);
 if(solid&&pts.length>2&&Math.hypot(pts[0].x-pts.at(-1).x,pts[0].y-pts.at(-1).y)<r*2.35)fill(cells,pts);
 const batch=collectStrokes(sim,b,m,cells,extend);
 const union=batch?.cells||cells;
 if(batch?.donors.length)b.density=batch.density;
 // replace() constructs the sole final mesh on the extension path.
 const mesh=extend?null:geometry(union);
 // Keep the pen segment for a later resize. Any edit or fracture
 // replaces this mask, at which point its true outline takes priority.
 if(!extend&&pts.length<=2&&!batch?.donors.length)mesh.segment={a:pts[0],b:pts.at(-1),r};
 if(!extend){
  if(kind==='sponge')b.art.capacity=Math.max(1,Math.round(216*cells.size/(N*N)));
  b.art.fuelArea=union.size/(N*N);
  b.art.custom=true;
  rebuild(sim,b,mesh,batch?.target||world(b,mesh.cx,mesh.cy),0,{x:0,y:0},0);
  if(kind==='wood'||kind==='stone')initSurface(b,settings.seed)
 }else replace(sim,b,m,[union],'edit',null,null,batch?.target);
 if(batch?.donors.length){
  for(const a of batch.donors){sim.lab.transfer(a,b);sim.remove(a,true)}
  Body.setVelocity(b,{x:batch.vx,y:batch.vy});
  sim.wakeUnion(b,batch.donors)
 }
 if((cells.size-(extend?m.cells.size:0))*(b.art.s/N)**2>sim.w*sim.h*.5)sim.earn('artist');
 return batch?b:overlap(sim,b)
}
function erase(sim,a,z,r){
 const ax=Math.min(a.x,z.x)-r,bx=Math.max(a.x,z.x)+r,ay=Math.min(a.y,z.y)-r,by=Math.max(a.y,z.y)+r;
 const dx=z.x-a.x,dy=z.y-a.y,len=dx*dx+dy*dy||1;
 function touches(p,extra=0){
  const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/len));
  return sq(p.x-a.x-dx*t)+sq(p.y-a.y-dy*t)<=sq(r+extra)
 }
 for(const arr of [sim.water.drops,sim.pbd.items,sim.particles]){
  let count=0;for(const p of arr)if(!touches(p))arr[count++]=p;arr.length=count
 }
 for(const f of [...sim.balloons])if(touches(f.orb.position,f.orb.circleRadius))sim.pop(f);
 for(const j of [...sim.lab.joints]){
  if(j.fibre){
   if(touches({x:j.bodyA.position.x+j.pointA.x,y:j.bodyA.position.y+j.pointA.y}))sim.lab.unhook(j);
   continue
  }
  if(!j.bodyA){
   if(touches(j.pointA,sim.size*.1))sim.lab.unhook(j);
   continue
  }
  const a=j.bodyA.position,b=j.bodyB.position;
  const bow=Math.min(sim.size,Math.max(0,j.length-Math.hypot(a.x-b.x,a.y-b.y))*.65);
  const steps=Math.ceil(Math.hypot(a.x-b.x,a.y-b.y)/r)+1;
  for(let n=0;n<=steps;n++){
   const t=n/steps;
   if(touches({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t+2*t*(1-t)*bow},sim.size*.05)){sim.lab.unhook(j);break}
  }
 }

 for(const b of [...sim.bodies]){
  if(b.art.bubble&&touches(b.position,b.art.s*.74))b.art.bubble=false;
  if(b.art.motor&&touches(b.position,b.art.s*.22))b.art.motor=0;
  if(b.art.jet){
   const angle=b.angle+b.art.jet.angle*Math.PI/180;
   if(touches({x:b.position.x-Math.cos(angle)*b.art.s*.4,y:b.position.y-Math.sin(angle)*b.art.s*.4},b.art.s*.25))b.art.jet=null
  }
  if(b.bounds.min.x>bx||b.bounds.max.x<ax||b.bounds.min.y>by||b.bounds.max.y<ay)continue;
  if(!pens.has(b.label)&&!['mud','soil'].includes(b.label)){
   const count=1+Math.ceil(Math.hypot(dx,dy)/r);
   for(let i=0;i<=count;i++){
    const q=local(b,{x:a.x+dx*i/count,y:a.y+dy*i/count});
    const half=b.art.s/2,rx=half*b.art.width,ry=half*b.art.height,u=Math.abs(q.x*b.art.s/N),v=Math.abs(q.y*b.art.s/N);
    const hit=b.label==='bomb'||b.isSensor?Math.hypot(u/(rx*.91+r),v/(ry*.91+r))<=1:
     Math.hypot(Math.max(0,u-rx),Math.max(0,v-ry))<=r;
    if(hit){sim.remove(b);break}
   }
   continue
  }
  const m=b.art.mesh||stock(b),cells=new Set(m.cells),p=local(b,a),q=local(b,z);
  for(const v of [p,q]){v.x+=m.cx;v.y+=m.cy}
  if(!stamp(cells,p,q,Math.max(1,r*N/b.art.s),true))continue;
  let groups=split(cells).filter(g=>g.size>=4);


  const pieces=replace(sim,b,m,groups,'edit');
  if(b.label==='wood')for(const p of pieces)p.art.inspectNeck=true
 }
 return false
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
 Object.defineProperty(m,'edges',{value:edges});return edges
}
// A full rectangle has four faces even if its mask has thousands of cells.
function rectangleHit(u,v,hw,hh,r){
 const x=Math.abs(u)-hw,y=Math.abs(v)-hh;
 const sx=u<0?-1:1,sy=v<0?-1:1;
 if(x>=r||y>=r)return;
 if(x>0&&y>0){
  const n=Math.sqrt(x*x+y*y);
  if(n<r)return {nx:sx*x/n,ny:sy*y/n,depth:r-n};
  return
 }
 return x>y?{nx:sx,ny:0,depth:r-x}:{nx:0,ny:sy,depth:r-y}
}
// The solvent repeatedly queries a narrow band of a changing boundary.
// Index unit edges by 3x3 patches in local space, with two cells of padding.
// Cache per mesh, so a change of position or angle needs no rebuild.
function localEdges(m,x,y){
 let grid=m.edgeBuckets;
 if(!grid){
  const pitch=Math.ceil((m.right-m.left+5)/3),buckets=[];
  for(const edge of boundary(m)){
   const x0=edge[0]-m.left,y0=edge[1]-m.top;
   const x1=edge[2]-m.left,y1=edge[3]-m.top;
   const left=Math.floor(Math.min(x0,x1)/3),right=Math.floor((Math.max(x0,x1)+4)/3);
   const top=Math.floor(Math.min(y0,y1)/3),bottom=Math.floor((Math.max(y0,y1)+4)/3);
   for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++)
    (buckets[j*pitch+i]??=[]).push(edge)
  }
  grid={pitch,buckets};
  Object.defineProperty(m,'edgeBuckets',{value:grid})
 }
 return grid.buckets[Math.floor((y-m.top+2)/3)*grid.pitch+Math.floor((x-m.left+2)/3)]
}
function contains(b,u,v){
 const m=b.art.mesh,scale=N/b.art.s;
 if(m.primitive==='ellipse')return sq(2*u*scale/(m.right-m.left))+sq(2*v*scale/(m.bottom-m.top))<=1;
 return m.cells.has(key(Math.floor(u*scale+m.cx),Math.floor(v*scale+m.cy)))
}
// Cache an exact shortlist in the local coordinates of the edited mask.
// A unit edge farther from this whole cell than another edge's farthest
// point can never win. Keep ties in contour order, including at a corner.
// Deep penetrations still use the full outline in probe().
function sandEdges(m,x,y){
 const i=Math.floor(x),j=Math.floor(y),width=m.right-m.left+5;
 const k=(j-m.top+2)*width+i-m.left+2;
 if(!m.sandEdges)Object.defineProperty(m,'sandEdges',{value:[]});
 const cached=m.sandEdges[k];
 if(cached!==undefined)return cached;
 const candidates=localEdges(m,x,y);
 if(!candidates)return m.sandEdges[k]=null;
 const keep=[];
 let max=Infinity;
 for(const e of candidates){
  const u=Math.max(i+1-Math.max(e[0],e[2]),Math.min(e[0],e[2])-i);
  const v=Math.max(j+1-Math.max(e[1],e[3]),Math.min(e[1],e[3])-j);
  max=Math.min(max,u*u+v*v)
 }
 for(const e of candidates){
  const u=Math.max(0,i-Math.max(e[0],e[2]),Math.min(e[0],e[2])-i-1);
  const v=Math.max(0,j-Math.max(e[1],e[3]),Math.min(e[1],e[3])-j-1);
  if(u*u+v*v<=max)keep.push(e)
 }
 return m.sandEdges[k]=keep.length?keep:null
}
// Occupancy asks a yes/no question. Outside the mask a disc can
// only touch a cell whose closed unit box intersects its own box.
// An immutable bitmap is shared by every pose. Edges and their order
// remain authoritative for resolved contact normals and deep overlaps.
const ashMasks=new WeakMap();
const use151_1=true;
// Two empty cells on each side include centres just outside the mask.
// No pose or grain references are retained by a mask.
function ashField(m){
 let field=ashMasks.get(m);
 if(field&&field.cells===m.cells&&field.count===m.cells.size)return field;
 const width=m.right-m.left,height=m.bottom-m.top;
 if(width*height>Math.max(8192,6*m.cells.size))return null;
 const w=width+4,bits=new Uint8Array(w*(height+4));
 for(const id of m.cells){
  const j=Y(id);
  bits[(j-m.top+2)*w+id-j*stride-m.left+2]=1
 }
 field={w,bits,cells:m.cells,count:m.cells.size};
 ashMasks.set(m,field);return field
}
// Call only after the outer AABB check. At distance exactly one cell
// the next column can only be tangent. Preserve strict inequality.
function smallDisc(field,i,j,x,y,r,k){
 const {bits,w}=field,r2=r*r;
 const l=x-(i-1)-1,h=i+1-x,t=y-(j-1)-1,b=j+1-y;
 // Match floor(x-r) and floor(y-r) before squaring. For a tangent,
 // subtraction can round to the integer even when l or t rounds down.
 const ll=x-r<i?l*l:r2,hh=x+r>=i+1?h*h:r2;
 const tt=y-r<j?t*t:r2,bb=y+r>=j+1?b*b:r2;
 return bits[k-1]&&ll<r2||bits[k+1]&&hh<r2||
  bits[k-w]&&tt<r2||bits[k+w]&&bb<r2||
  bits[k-w-1]&&ll+tt<r2||bits[k-w+1]&&hh+tt<r2||
  bits[k+w-1]&&ll+bb<r2||bits[k+w+1]&&hh+bb<r2
}
function touchesCell(m,x,y,r){
 const field=ashField(m);if(!field)return null;
 const {w,bits}=field;
 const l=Math.max(m.left,Math.floor(x-r)),right=Math.min(m.right-1,Math.floor(x+r));
 const t=Math.max(m.top,Math.floor(y-r)),end=Math.min(m.bottom-1,Math.floor(y+r));
 for(let j=t;j<=end;j++){
  const dy=Math.max(0,j-y,y-j-1),k=(j-m.top+2)*w-m.left+2;
  for(let i=l;i<=right;i++)if(bits[k+i]){
   const dx=Math.max(0,i-x,x-i-1);
   if(dx*dx+dy*dy<r*r)return true
  }
 }
 return false
}
// Exact small-disc occupancy for the pressure lattice. This is the
// same raster and strict tangent rule as the full contact query.
function pressureMask162(b,r){
 const m=b.art.mesh;
 if(tuning.undo3||!m?.carbonCut||r>b.art.s/N||m.rects.length===1&&!m.rim)return;
 const f=ashField(m);
 if(f)f.pitch=b.art.s/N;
 return f
}
function occupied162(field,u,v,r,m){
 const d=field.pitch,x=u/d+m.cx,y=v/d+m.cy;
 if(x<m.left-r/d||y<m.top-r/d||x>m.right+r/d||y>m.bottom+r/d)return false;
 const i=Math.floor(x),j=Math.floor(y),k=(j-m.top+2)*field.w+i-m.left+2;
 return field.bits[k]||smallDisc(field,i,j,x,y,r/d,k)
}
function deepEdges162(m,i,j,edges){
 const cache=m.deepEdges162||Object.defineProperty(m,'deepEdges162',{value:new Map()}).deepEdges162;
 const id=key(i,j),saved=cache.get(id);
 if(saved)return saved;
 // Any fixed endpoint supplies a bound for the whole unit cell.
 let upper=Infinity;
 for(const e of edges){
  const x=e[0]-i,y=e[1]-j;
  upper=Math.min(upper,Math.max(x*x,(x-1)*(x-1))+Math.max(y*y,(y-1)*(y-1)))
 }
 const list=[];
 for(const e of edges){
  const x=Math.max(0,i-Math.max(e[0],e[2]),Math.min(e[0],e[2])-i-1);
  const y=Math.max(0,j-Math.max(e[1],e[3]),Math.min(e[1],e[3])-j-1);
  if(x*x+y*y<=upper)list.push(e)
 }
 cache.set(id,list);return list
}
function probe(b,u,v,r,sand=false,out){
 const m=b.art.mesh,d=b.art.s/N,x=u/d+m.cx,y=v/d+m.cy;
 if(x<m.left-r/d||y<m.top-r/d||x>m.right+r/d||y>m.bottom+r/d)return;
 if(m.rects.length===1&&!m.rim)return rectangleHit(u,v,(m.right-m.left)*d/2,(m.bottom-m.top)*d/2,r);
 const fast=sand&&!tuning.undo3&&m.carbonCut&&r<=2*d;
 const field=use151_1&&sand&&r<=d&&ashField(m);
 const i=Math.floor(x),j=Math.floor(y);
 const k=field?(j-m.top+2)*field.w+i-m.left+2:0;
 const inside=field?field.bits[k]:m.cells.has(key(i,j));
 if(inside&&sand==="occupancy")return true;
 if(field&&!inside&&!fast){
  // Disjoint 3x3 neighbourhood proves clearance for all r <= one cell.
  const a=field.bits,w=field.w;
  if(!(a[k-1]|a[k+1]|a[k-w]|a[k+w]|a[k-w-1]|a[k-w+1]|a[k+w-1]|a[k+w+1]))return
 }
 if(!inside&&fast){
  const touching=field?smallDisc(field,i,j,x,y,r/d,k):touchesCell(m,x,y,r/d);
  if(touching!==null&&(sand==="occupancy"||!touching))return touching||undefined
 }
 const edges=boundary(m);
 const nearby=r<=2*d&&edges.length>48?(sand?sandEdges(m,x,y):localEdges(m,x,y)):edges;
 if(!nearby&&!inside)return;
 let candidates=nearby||edges,best=inside?Infinity:sq(r/d),hit,hx,hy;
 const deep=inside&&sand&&edges.length>48&&r<=2*d;
 if(deep&&!nearby)candidates=deepEdges162(m,i,j,edges);
 // Most drops touch just the outermost cells. Only a deep penetration
 // requires looking beyond the two-cell margin of a spatial bucket.
 for(;;){
  for(let i=0;i<candidates.length;i++){
   const e=candidates[i],a=e[2]-e[0],c=e[3]-e[1],u=x-e[0],v=y-e[1];
   const t=Math.min(1,Math.max(0,u*a+v*c));
   const dx=u-a*t,dy=v-c*t,d2=dx*dx+dy*dy;
   if(d2>=best)continue;
   best=d2;hit=e;hx=dx;hy=dy
  }
  if(!inside||candidates===edges||candidates!==nearby||best<4)break;
  candidates=deep?deepEdges162(m,i,j,edges):edges
 }
 if(!hit)return;
 const n=Math.sqrt(best);
 const result=out||{};
 result.nx=inside||!n?hit[3]-hit[1]:hx/n;result.ny=inside||!n?hit[0]-hit[2]:hy/n;
 result.depth=r+(inside?n:-n)*d;
 return result
}
// Look for the first solid cell entered, not the closest face at the end
// of the step. The two can be on opposite sides of a thin or hollow shape.
// Traverse the same mask as probe(), so cut-outs and open rims stay open.
function traceWall(b,x0,y0,x1,y1,r,out){
 const {min,max}=b.bounds;
 if((x0<min.x&&x1<min.x)||(x0>max.x&&x1>max.x)||
    (y0<min.y&&y1<min.y)||(y0>max.y&&y1>max.y))return false;
 const m=b.art.mesh,co=Math.cos(b.angle),si=Math.sin(b.angle),k=N/b.art.s;
 const px=x0-b.position.x,py=y0-b.position.y;
 const x=(px*co+py*si)*k+m.cx,y=(py*co-px*si)*k+m.cy;
 const dx=((x1-x0)*co+(y1-y0)*si)*k,dy=((y1-y0)*co-(x1-x0)*si)*k;
 let i=Math.floor(x),j=Math.floor(y);
 if(m.cells.has(key(i,j)))return false; // Newly drawn over a particle: use probe.
 const sx=dx<0?-1:1,sy=dy<0?-1:1;
 const tx=dx?1/Math.abs(dx):Infinity,ty=dy?1/Math.abs(dy):Infinity;
 let a=dx?(i+(sx>0)-x)/dx:Infinity,c=dy?(j+(sy>0)-y)/dy:Infinity;
 while(a<=1||c<=1){
  const alongX=a<c,t=alongX?a:c;
  if(alongX){i+=sx;a+=tx}else{j+=sy;c+=ty}
  if(!m.cells.has(key(i,j)))continue;
  const nx=alongX?-sx*co:sy*si,ny=alongX?-sx*si:-sy*co;
  // Leave the last fraction of contact to the usual impulse, wetting
  // and friction code. Do not bounce the particle a second time here.
  out.x=x0+(x1-x0)*t+nx*r*.999;
  out.y=y0+(y1-y0)*t+ny*r*.999;
  return true
 }
 return false
}
// One temporary parcel per occupied patch. In the frame of a moving
// wall every member undergoes the SAME rigid change of coordinates.
// Transform the enclosing square once. Split before contact, where the
// individual radii, velocities and the order of the walls matter.
class MotionPatches {
 prepare(sim,group,walls){
  const pitch=this.pitch=sim.size*.46;
  const cols=this.cols=Math.ceil(sim.w/pitch)+1,n=cols*(Math.ceil(sim.h/pitch)+1);
  // Cohesive grains share a 2x2 swept footprint in a dense bed. Keep
  // the original grid for the narrow phase and for loose/dry grains.
  const merge=sim.pbd.mergeWet!==false&&sim.pbd.wet&&walls.list.length>=4&&group.length>=n*3;
  const slots=merge?n*2:n;
  if(!this.head||this.head.length<slots){
   this.head=new Int32Array(slots);this.keys=new Int32Array(slots);
   this.near=new Uint8Array(slots)
  }
  if(!this.next||this.next.length<group.length)this.next=new Int32Array(group.length*2);
  this.near.fill(0,0,n);
  const {near}=this;
  let moving=false;
  // Also share an exclusion margin for the four subsequent projections.
  // A grain travelling further than that margin gets a full sweep.
  for(const b of walls.list){
   const {min,max}=b.bounds;
   const l=Math.max(0,Math.floor(min.x/pitch)-1),r=Math.min(cols-1,Math.floor(max.x/pitch)+1);
   const t=Math.max(0,Math.floor(min.y/pitch)-1),u=Math.min(n/cols-1,Math.floor(max.y/pitch)+1);
   const prev=walls.old.get(b);
   if(!moving&&prev.mesh===b.art.mesh&&Math.abs(b.position.x-prev.x)+Math.abs(b.position.y-prev.y)+
      Math.abs(b.angle-prev.angle)*b.art.s*(b.art.width+b.art.height)>=sim.size*.012)moving=true;
   for(let j=t;j<=u;j++)near.fill(1,j*cols+l,j*cols+r+1)
  }
  this.coarseStart=n;this.large=0;
  if(!moving){this.length=0;return true}
  this.head.fill(-1,0,slots);
  const {head,next,keys}=this;
  let length=0;
  for(let i=0;i<group.length;i++){
   const p=group[i];
   if(!(p.x>=0&&p.x<=sim.w&&p.y>=0&&p.y<=sim.h))return false;
   const u=Math.floor(p.x/pitch),v=Math.floor(p.y/pitch);
   const k=merge&&p.bond>=.5?n+(u&~1)+(v&~1)*cols:u+v*cols;
   if(head[k]<0){keys[length++]=k;if(k>=n)this.large++}
   else sim.pbd.grouped+=next[head[k]]<0?2:1;
   next[i]=head[k];head[k]=i
  }
  this.length=length;
  return true
 }
 sweep(sim,group,walls){
  const {head,next,keys,cols,pitch,length,coarseStart}=this;
  if(!length)return;
  // After any hit, retain the original parcel membership but never
  // reject that parcel by its old footprint against subsequent walls.
  const split=this.split?.length>=length?this.split:(this.split=new Uint8Array(head.length));
  split.fill(0,0,length);
  for(const b of walls.list){
   const prev=walls.old.get(b);
   if(prev.mesh!==b.art.mesh||!(sim.liveBodies?sim.liveBodies.has(b):sim.bodies.includes(b)))continue;
   const dx=b.position.x-prev.x,dy=b.position.y-prev.y,angle=b.angle-prev.angle;
   if(Math.abs(dx)+Math.abs(dy)+Math.abs(angle)*b.art.s*(b.art.width+b.art.height)<sim.size*.012)continue;
   const co=Math.cos(angle),si=Math.sin(angle),{min,max}=b.bounds;
   const extent=Math.abs(co)+Math.abs(si);
   for(let a=0;a<length;a++){
    const k=keys[a];
    if(!split[a]){
     const large=k>=coarseStart,key=large?k-coarseStart:k;
     const half=large?pitch:pitch*.5,pad=extent*half+1e-6;
     const cx=key%cols*pitch+half,cy=Math.floor(key/cols)*pitch+half;
     const x=cx-prev.x,y=cy-prev.y;
     const tx=b.position.x+co*x-si*y,ty=b.position.y+si*x+co*y;
     if(cx+half<min.x&&tx+pad<min.x||cx-half>max.x&&tx-pad>max.x||
        cy+half<min.y&&ty+pad<min.y||cy-half>max.y&&ty-pad>max.y)continue
    }
    for(let i=head[k];i>=0;i=next[i]){
     const p=group[i],x=p.x-prev.x,y=p.y-prev.y;
     const x0=b.position.x+co*x-si*y,y0=b.position.y+si*x+co*y;
     const vx=x0-p.x,vy=y0-p.y;
     if(!traceWall(b,x0,y0,p.x,p.y,p.r,p))continue;
     split[a]=1;
     sim.pbd.launch(sim,p,vx,vy);
     walls.edge(sim,b,p,p.r);
     p.rest=false;p.support=0
    }
   }
  }
 }
}
class ParticleWalls{
 constructor(){this.list=[];this.old=new WeakMap();this.frame=this.castId=0}
 begin(sim){
  this.indexed=false;this.list.length=0;this.frame++;
  if(!sim.water.drops.length)return;
  for(const b of sim.bodies){
   const o=b.art,m=o.mesh;
   // Thin strokes and compound outlines can have a wall narrower than
   // a single position correction. Keep the existing plow for solid blocks.
   if(!m||b.isSensor||b.pocket||(m.rects.length===1||m.primitive==='ellipse')&&Math.min(o.width,o.height)>.45)continue;
   let pose=this.old.get(b);
   if(!pose)this.old.set(b,pose={});
   pose.frame=this.frame;pose.x=b.position.x;
   pose.y=b.position.y;
   pose.angle=b.angle;pose.mesh=m;
   this.list.push(b)
  }
 }
 // A held blade must not squeeze the last layer through the viewport or
 // a fixed shelf. Let it drain sideways, or reserve the particles' area
 // between two faces that span the whole field.
 limit(sim,g){
  let dx=g.target.x-g.fromX,dy=g.target.y-g.fromY;
  if(!dx&&!dy)return;
  for(const {b,ex,ey,offsetX=0,offsetY=0} of g.parts){
   if(!this.list.includes(b))continue;
   const old=this.old.get(b);
   for(const axis of ['x','y']){
    const alongX=axis==='x',side=alongX?'y':'x',travel=alongX?dx:dy;
    if(!travel)continue;
    const pose=g.steps>1?b.position:old;
    const sign=Math.sign(travel),front=pose[axis]+(alongX?offsetX:offsetY)+sign*(alongX?ex:ey);
    const half=alongX?ey:ex,center=pose[side]+(alongX?offsetY+dy:offsetX+dx);
    const extent=alongX?sim.h:sim.w;
    let allowed=Math.abs(travel);
    const stop=(edge,low,high)=>{
     const room=(edge-front)*sign;
     const left=Math.max(low,center-half),right=Math.min(high,center+half);
     const sealed=left<.01&&right>extent-.01;
     if(room<=0||left>=right||(!sealed&&room-allowed>sim.size*.13))return;
     let gap=0,area=0;
     for(const group of [sim.water.drops,sim.pbd.items]){
      const water=group===sim.water.drops;
      for(const p of group){
       if(p[side]<left||p[side]>right||(p[axis]-front)*sign<0||(edge-p[axis])*sign<0)continue;
       const r=water?sim.size*.135*.46:p.r;
       gap=Math.max(gap,2*r+.02);
       if(sealed){area+=4*r*r;continue}
       if(room-allowed>=2*r)continue;
       const v=alongX?'vy':'vx',direction=p[side]<(left+right)/2?-1:1;
       p[v]+=direction*Math.max(0,Math.min(r,allowed)-direction*p[v]);
       if(!water)p.rest=false
      }
     }
     allowed=Math.min(allowed,Math.max(0,room-Math.max(gap,area/extent)))
    };
    stop(sign>0?(alongX?sim.w:sim.h):0,0,extent);
    for(const other of sim.bodies){
     if(g.members.has(other)||other.isSensor||other.pocket||!(other.isStatic||sim.lab.nails(other).length))continue;
     // Only planar stops normal to the stroke. Don't close an open
     // container or an angled passage with its bounding box.
     if(Math.abs(Math.sin(2*other.angle))>.0001)continue;
     for(let i=other.parts.length===1?0:1;i<other.parts.length;i++){
      const {min,max}=other.parts[i].bounds;
      stop(sign>0?min[axis]:max[axis],min[side],max[side])
     }
    }
    if(allowed>=Math.abs(travel))continue;
    if(alongX){dx=sign*allowed;g.vx=0}else{dy=sign*allowed;g.vy=0}
   }
  }
  g.target.x=g.fromX+dx;g.target.y=g.fromY+dy
 }
 // Liquid uses the exposed Physics boundary, including the inside of a
 // hole. Index old positions once; a moved parcel may also hit a later wall.
 sweepWater(sim,water){
  const r=sim.size*.135*.46,moved=this.moved??=[];
  let indexed=false;
  moved.length=0;
  for(const b of this.list){
   const old=this.old.get(b);
   if(old.mesh!==b.art.mesh||!sim.p2.records.has(b))continue;
   const dx=b.position.x-old.x,dy=b.position.y-old.y,da=b.angle-old.angle;
   const {min,max}=b.bounds;
   const radius=Math.hypot(Math.max(max.x-b.position.x,b.position.x-min.x),Math.max(max.y-b.position.y,b.position.y-min.y));
   const arc=Math.abs(da)*radius;
   if(Math.abs(dx)+Math.abs(dy)+arc<r*.19)continue;
   if(!indexed){water.indexContacts();indexed=true}
   const pad=Math.min(arc,2*radius)+r;
   const l=min.x-pad-Math.max(0,dx),t=min.y-pad-Math.max(0,dy);
   const right=max.x+pad-Math.min(0,dx),bottom=max.y+pad-Math.min(0,dy);
   const parts=Math.max(1,Math.ceil(Math.abs(da)/.22),Math.ceil(Math.sqrt(arc*Math.abs(da)/r)));
   const co=Math.cos(da),si=Math.sin(da);
   const test=p=>{
    if(p.lastWall===b&&p.wallTime===sim.t)return;
    const px=p.x-old.x,py=p.y-old.y;
    let x=b.position.x+co*px-si*py,y=b.position.y+si*px+co*py;
    for(let i=1;i<=parts;i++){
     const u=i/parts,c=Math.cos((1-u)*da),s=Math.sin((1-u)*da);
     const tx=i===parts?p.x:b.position.x+c*(px-u*dx)-s*(py-u*dy);
     const ty=i===parts?p.y:b.position.y+s*(px-u*dx)+c*(py-u*dy);
     if(sim.p2.liquid.cast(b,x,y,tx,ty,r,p)){
      this.edge(sim,b,p,r);
      if(p.wallTime!==sim.t)moved.push(p);
      p.lastWall=b;p.wallTime=sim.t;
      break
     }
     x=tx;y=ty
    }
   };
   const n=moved.length;
   water.grid.query(water.drops,l,t,right,bottom,test);
   for(let j=0;j<n;j++){
    const p=moved[j];
    if(p.x>=l&&p.x<=right&&p.y>=t&&p.y<=bottom)test(p)
   }
  }
  for(const p of moved)p.lastWall=null;
  moved.length=0
 }
 clipWater(sim,p,x,y,r,w){
  if(Math.abs(p.x-x)+Math.abs(p.y-y)<r*.7)return;
  const s=sim.size,stride=w.stride;
  const left=Math.max(0,Math.floor(Math.min(p.x,x)/s)+1),right=Math.floor(Math.max(p.x,x)/s)+1;
  const top=Math.max(0,Math.floor(Math.min(p.y,y)/s)+1),bottom=Math.floor(Math.max(p.y,y)/s)+1;
  const tag=++this.castId;
  for(let j=top;j<=bottom;j++)for(let k=j*stride+left;k<=j*stride+right;k++){
   const bodies=w.bins[k];if(!bodies)continue;
   for(const b of bodies){
    const pose=this.old.get(b);
    if(!pose||pose.frame!==this.frame||pose.cast===tag||!b.art.mesh)continue;
    pose.cast=tag;
    sim.p2.liquid.cast(b,x,y,p.x,p.y,r,p)
   }
  }
 }
 // Test motion relative to the wall, including the full displacement
 // of a dragged object (its reported velocity can be zero or capped).
 sweep(sim,group){
  if(!group.length)return;
  if(group===sim.water.drops)return this.sweepWater(sim,sim.water);
  if(group===sim.pbd.items&&sim.pbd.movingGroups&&group.length>=1024&&
     (this.list.length>1||this.list.length===1&&this.list[0].art.mesh.rects.length>1)){
   const packets=this.packets??=new MotionPatches();
   if(packets.prepare(sim,group,this)){
    sim.pbd.packets=packets;
    return packets.sweep(sim,group,this)
   }
   sim.pbd.grouped=0
  }
  for(const b of this.list){
   const prev=this.old.get(b);
   if(prev.mesh!==b.art.mesh)continue;
   const dx=b.position.x-prev.x,dy=b.position.y-prev.y,angle=b.angle-prev.angle;
   if(Math.abs(dx)+Math.abs(dy)+Math.abs(angle)*b.art.s*(b.art.width+b.art.height)<sim.size*.012)continue;
   if(!(sim.liveBodies?sim.liveBodies.has(b):sim.bodies.includes(b)))continue;
   const co=Math.cos(angle),si=Math.sin(angle);
   // Exact relative path stays within the chord between current and old
   // transforms. Bound its rotation for every point in the world.
   const coarse=stage>=5&&!tuning.no5&&sim.pbd.ashOnly;
   const arc=coarse?2*Math.abs(Math.sin(angle*.5))*Math.hypot(sim.w,sim.h):0;
   const {min,max}=b.bounds,pad=arc+sim.size*.2;
   for(const p of group){
    if(coarse&&(p.x<min.x-pad-Math.max(0,dx)||p.x>max.x+pad-Math.min(0,dx)||
      p.y<min.y-pad-Math.max(0,dy)||p.y>max.y+pad-Math.min(0,dy)))continue;
    const x=p.x-prev.x,y=p.y-prev.y,r=p.r;
    const x0=b.position.x+co*x-si*y,y0=b.position.y+si*x+co*y;
    const vx=x0-p.x,vy=y0-p.y;
    if(!traceWall(b,x0,y0,p.x,p.y,r,p))continue;
    if(group===sim.pbd.items)sim.pbd.launch(sim,p,vx,vy);
    this.edge(sim,b,p,r);
    p.rest=false;p.support=0
   }
  }
 }
 // A free-falling wall can pinch a parcel against the viewport. Find
 // the nearest clearance along that edge instead of clamping into metal.
 edge(sim,b,p,r){
  const w=sim.w,h=sim.h,vertical=p.x<r||p.x>w-r;
  if(!vertical&&p.y>=r&&p.y<=h-r)return;
  const x=Math.min(w-r,Math.max(r,p.x)),y=Math.min(h-r,Math.max(r,p.y));
  const co=Math.cos(b.angle),si=Math.sin(b.angle);
  const reach=vertical?b.bounds.max.y-b.bounds.min.y:b.bounds.max.x-b.bounds.min.x;
  for(let offset=0;offset<=reach+3*r;offset+=r){
   for(let sign=1;sign>=-1;sign-=2){
    const u=vertical?x:x+sign*offset,v=vertical?y+sign*offset:y;
    if(u<r||u>w-r||v<r||v>h-r)continue;
    const dx=u-b.position.x,dy=v-b.position.y;
    if(probe(b,co*dx+si*dy,co*dy-si*dx,r*.99))continue;
    p.x=u;p.y=v;return
   }
  }
  p.x=x;p.y=y
 }
 // Index current wall bounds only for repeated PBD projections. The
 // preceding moving-wall sweep always uses both original and final poses.
 lanes149(sim){
  this.indexed=false;
  if(!opt149_6||this.list.length<4||sim.pbd.items.length<16)return;
  const bins=this.lanes??=[],pitch=this.pitch149=sim.size*.84;
  const width=this.width149=Math.ceil(sim.w/pitch),height=this.height162=Math.ceil(sim.h/pitch);
  const used=this.used162??=[];
  for(const a of used)a.length=0;
  used.length=0;
  for(let i=0;i<this.list.length;i++){
   const {min,max}=this.list[i].bounds;
   const lo=Math.max(0,Math.floor(min.x/pitch)),hi=Math.min(width-1,Math.floor(max.x/pitch));
   const top=Math.max(0,Math.floor(min.y/pitch)),bottom=Math.min(height-1,Math.floor(max.y/pitch));
   for(let y=top;y<=bottom;y++)for(let j=y*width+lo;j<=y*width+hi;j++){
    const a=bins[j]??=[];
    if(!a.length)used.push(a);
    a.push(i)
   }
  }
  this.indexed=true
 }
 clip(p,x0,y0,r){
  if(Math.abs(p.x-x0)+Math.abs(p.y-y0)<r*.7)return;
  if(this.indexed){
   const lane=Math.floor(x0/this.pitch149),row=Math.floor(y0/this.pitch149);
   if(lane>=0&&lane<this.width149&&lane===Math.floor(p.x/this.pitch149)&&
      row>=0&&row<this.height162&&row===Math.floor(p.y/this.pitch149)){
    const bin=this.lanes[row*this.width149+lane];
    if(!bin)return;
    for(const i of bin)if(traceWall(this.list[i],x0,y0,p.x,p.y,r,p)){
     // The first correction can cross the edge of this lane.
     for(let j=i+1;j<this.list.length;j++)traceWall(this.list[j],x0,y0,p.x,p.y,r,p);
     break
    }
    return
   }
  }
  for(const b of this.list)traceWall(b,x0,y0,p.x,p.y,r,p)
 }
}
function reaches(b,p,r){
 if(p.x<b.bounds.min.x-r||p.x>b.bounds.max.x+r||p.y<b.bounds.min.y-r||p.y>b.bounds.max.y+r)return false;
 const q=local(b,p),m=b.art.mesh,d=b.art.s/N;
 return m.cells.has(key(Math.floor(q.x+m.cx),Math.floor(q.y+m.cy)))||!!probe(b,q.x*d,q.y*d,r)
}
// Drop sub-cell stair steps along diagonals without joining separate loops.
function simplify(points,tolerance=1.04){
 if(points.length<10)return points;
 const path=points.concat([points[0]]),n=points.length,keep=new Set([0,n]);
 const stack=[[0,n]];
 while(stack.length){
  const [a,b]=stack.pop(),[x,y]=path[a],dx=path[b][0]-x,dy=path[b][1]-y,len=dx*dx+dy*dy||1;
  let idx=0,best=tolerance*tolerance;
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
 if(m.loops){
  for(const loop of m.faces||m.loops){
   if(m.carbonCut||m.exact){
    path.moveTo(loop[0][0]-m.cx,loop[0][1]-m.cy);
    for(let i=1;i<loop.length;i++)path.lineTo(loop[i][0]-m.cx,loop[i][1]-m.cy);
    path.closePath();continue
   }
   // Join the skin samples tangentially. Keep the corners of a cut
   // and the ends of a sheet sharp.
   const last=loop.at(-1),first=loop[0];
   path.moveTo((last[0]+first[0])/2-m.cx,(last[1]+first[1])/2-m.cy);
   for(let i=0;i<loop.length;i++){
    const a=loop[i?i-1:loop.length-1],p=loop[i],z=loop[(i+1)%loop.length];
    const x=(p[0]+z[0])/2-m.cx,y=(p[1]+z[1])/2-m.cy;
    const u=p[0]-m.cx,v=p[1]-m.cy;
    if((p[0]-a[0])*(z[0]-p[0])+(p[1]-a[1])*(z[1]-p[1])<=0){
     path.lineTo(u,v);path.lineTo(x,y)
    }else path.quadraticCurveTo(u,v,x,y)
   }
   path.closePath()
  }
  Object.defineProperty(m,'path',{value:path,configurable:true});return path
 }
 if(m.rim){
  path.moveTo(m.rim[0][0]-m.cx,m.rim[0][1]-m.cy);
  for(const [x,y] of m.rim.slice(1))path.lineTo(x-m.cx,y-m.cy);
  path.closePath();Object.defineProperty(m,'path',{value:path,configurable:true});return path
 }
 if(m.primitive==='ring'){
  const rx=(m.right-m.left)/2,ry=(m.bottom-m.top)/2;
  path.ellipse(0,0,rx,ry,0,0,Math.PI*2);
  path.moveTo(rx*m.inner,0);path.ellipse(0,0,rx*m.inner,ry*m.inner,0,0,Math.PI*2,true);
  Object.defineProperty(m,'path',{value:path,configurable:true});return path
 }
 if(m.primitive==='ellipse'){
  path.ellipse(0,0,(m.right-m.left)/2,(m.bottom-m.top)/2,0,0,Math.PI*2);Object.defineProperty(m,'path',{value:path,configurable:true});return path
 }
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
 Object.defineProperty(m,'path',{value:path,configurable:true});return path
}
// The stencil is immutable for a given mask and stays out of undo snapshots.
// Missing neighbours reflect heat, including along slots cut by the eraser.
const grids=new WeakMap();
function stencil(m){
 let grid=grids.get(m);if(grid)return grid;
 const ids=Array.from(m.cells),n=ids.length,index=new Map();
 ids.forEach((v,i)=>index.set(v,i));
 // Factor the two tridiagonal diffusion operators once per contour.
 // Each uninterrupted row or column is an independent insulated strip.
 const k=4.5;
 const axes=[1,stride].map(step=>{
  const order=new Int32Array(n),inv=new Float32Array(n),link=new Float32Array(n);
  let t=0;
  for(const start of ids){
   if(index.has(start-step))continue;
   for(let v=start;index.has(v);v+=step){
    const l=v!==start,r=index.has(v+step);
    order[t]=index.get(v);
    inv[t]=1/(1+k*(l+r)-(l?k*link[t-1]:0));
    link[t]=r?k*inv[t]:0;t++
   }
  }
  return {order,inv,link}
 });
 grid={ids,index,axes,k,a:new Float32Array(n),input:new Float32Array(n),cool:new Float32Array(n)};
 grids.set(m,grid);return grid
}
function metalAt(b,p){
 const o=b.art;if(!o.temper)return o.heat||0;
 const m=fuelMask(b),q=local(b,p);
 return o.temper.get(nearCell(m,q.x+m.cx,q.y+m.cy))||0
}
function thermalContact(b,p,power,cold=false){
 const o=b.art;
 if(cold&&!o.heat&&!o.input)return;
 const m=fuelMask(b),q=local(b,p);
 const i=nearCell(m,q.x+m.cx,q.y+m.cy);if(i==null)return;
 const patches=cold?(o.sinks??=new Map()):(o.sources??=new Map());
 const k=key(Math.floor(X(i)/5),Math.floor(Y(i)/5));
 const hit=patches.get(k);
 if(hit)hit.power=Math.min(1,hit.power+power);
 else patches.set(k,{i,power:Math.min(1,power)});
 if(cold)o.coolant=1;
 else o.input=Math.min(1,(o.input||0)+power)
}
function conduct(b){
 const o=b.art,m=fuelMask(b),{ids,index,axes,k,a,input,cool}=stencil(m),n=ids.length;
 const field=o.temper??=new Map(o.heat?ids.map(i=>[i,o.heat]):[]);
 input.fill(0);cool.fill(0);
 function stamp(sources,values,r){
  if(!sources?.size)return;
  // Four-connected flood, stopped at gaps and holes in the metal.
  const queue=[];
  for(const {i,power} of sources.values()){
   const j=index.get(i);
   if(j!==undefined&&power>values[j]){values[j]=power;queue.push(i)}
  }
  for(let t=0;t<queue.length;t++){
   const i=queue[t],next=values[index.get(i)]-1/r;
   if(next<=0)continue;
   for(const d of neighbours){
    const j=index.get(i+d);
    if(j!==undefined&&next>values[j]+.0001){values[j]=next;queue.push(i+d)}
   }
  }
  for(let i=0;i<n;i++)values[i]=Math.min(1,values[i]*2.3);
  sources.clear()
 }
 stamp(o.sources,input,16);stamp(o.sinks,cool,22);
 for(let i=0;i<n;i++){
  const h=field.get(ids[i])||0;
  const big=n>400;
  const flux=input[i]*(big?1.06:.68)*(1-.55*cool[i])-(input[i]?0:big?.012+.083*h:.095)-cool[i]*(input[i]?.14:1.75);
  a[i]=Math.max(0,Math.min(1,h+flux/60))
 }
 for(const {order,inv,link} of axes){
  let prev=0;
  for(let j=0;j<n;j++){
   const i=order[j];
   a[i]=(a[i]+prev)*inv[j];prev=link[j]?k*a[i]:0
  }
  for(let j=n-2;j>=0;j--)a[order[j]]+=link[j]*a[order[j+1]]
 }
 let peak=0;
 for(let i=0;i<n;i++){
  const v=Math.min(1,a[i]);
  if(v>.0001){field.set(ids[i],v);if(v>peak)peak=v}
  else field.delete(ids[i])
 }
 if(!peak)o.temper=null;
 return peak
}

// Between cuts one rigid parent owns the pose. Flex owns relative
// displacement in the material frame. A section cannot span a hole.
function deformable(b){
 return !!(b?.art&&Object.hasOwn(Fracture.laws,b.label))
}
function beam(b,impactSheet=false){
 if(b.art.brittle||!deformable(b)||b.isStatic||b.pocket)return;
 const o=b.art;
 if(o.flex?.kind===b.label)return o.flex;
 const state=materialState(b,null,impactSheet);
 if(state&&o.relax)delete o.relax;
 return state
}
function ironPaths(r,tolerance,rectangle=false){
 const {base:m,start,vertical}=r;
 const point=(x,y)=>vertical?[y-start,x]:[x-start,y];
 const loops=[];
 if(m.primitive==='ring'||m.primitive==='ellipse'){
  const n=Math.max(28,Math.min(88,Math.ceil(r.width*.93)));
  for(const k of m.inner?[1,m.inner]:[1]){
   const loop=[];
   for(let i=0;i<n;i++){
    const a=2*Math.PI*i/n;
    loop.push(point(m.cx+Math.cos(a)*(m.right-m.left)*k*.5,m.cy+Math.sin(a)*(m.bottom-m.top)*k*.5))
   }
   loops.push(k===1?loop:loop.reverse())
  }
  return loops
 }
 if(rectangle){
  loops.push([point(0,0),point(m.right,0),point(m.right,m.bottom),point(0,m.bottom)])
 }else if(m.rim||m.loops){
  for(const loop of m.loops||[m.rim])loops.push(loop.map(([x,y])=>point(x,y)))
 }else{
  const edges=new Map();
  for(const [x,y,u,v] of boundary(m)){
   const k=key(x,y);if(!edges.has(k))edges.set(k,[]);edges.get(k).push(key(u,v))
  }
  for(const [first,stack] of edges)while(stack.length){
   const points=[];let i=first;
   do{points.push(point(X(i),Y(i)));i=edges.get(i).pop()}while(i!==first);
   const p=simplify(points,tolerance);
   if(p.length>2)loops.push(p)
  }
 }
 return loops.map(loop=>{
  const out=[];
  if(!m.primitive&&!m.rim){
   const curve=[];
   for(let j=0;j<loop.length;j++){
    const a=loop[(j+loop.length-1)%loop.length],b=loop[j],c=loop[(j+1)%loop.length];
    const to=p=>{
     const h=Math.min(.48,1.3/(Math.hypot(p[0]-b[0],p[1]-b[1])||1));
     return [b[0]+h*(p[0]-b[0]),b[1]+h*(p[1]-b[1])]
    };
    const f=to(a),t=to(c);
    curve.push(f,[(f[0]+t[0]+2*b[0])*.25,(f[1]+t[1]+2*b[1])*.25],t)
   }
   loop=curve
  }
  for(let j=0;j<loop.length;j++){
   const a=loop[j],b=loop[(j+1)%loop.length];
   const k=Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])/Math.max(1.7,r.width/56));
   for(let i=0;i<k;i++)out.push([a[0]+(b[0]-a[0])*i/k,a[1]+(b[1]-a[1])*i/k])
  }
  return out
 })
}
// Display and contact geometry are two samplings of the same continuous
// displacement field. Only heat, sand and editing need a cell mask.
function contourArea(loops){
 let total=0;
 for(const path of loops)for(let i=0;i<path.length;i++){
  const a=path[i],b=path[(i+1)%path.length];total+=a[0]*b[1]-a[1]*b[0]
 }
 return Math.abs(total)*.5
}
function materialSkin(r){
 const {cloud:c,vertical:v,start}=r;
 let k=0;
 const loops=r.paths.map(path=>path.map(([x,y])=>{
  const u=x+start+(r.strip?0:c.u[k]),a=y+(r.strip?Flex.at(r,x):c.v[k++]);
  return v?[a,u]:[u,a]
 }));
 if(!r.strip){
  // Correct uniform dilation after skinning. The inner contour of a
  // hole has the opposite winding. Do not fill the hole to keep mass.
  const area=contourArea(loops);
  const scale=r.scale=Math.min(1.3,Math.max(.78,Math.sqrt(r.restArea/Math.max(.01,area))));
  for(const path of loops)for(const p of path){
   p[0]=r.base.cx+(p[0]-r.base.cx)*scale;
   p[1]=r.base.cy+(p[1]-r.base.cy)*scale
  }
 }
 return loops
}
// Reduce the collision outline to a subpixel tolerance independently of
// the painted silhouette. Trapezoids are only a Matter collision proxy.
// A proxy is a partition of one body's local outline. No collision part
// owns fuel, lifetime, or a grip. Use exact scan conversion for holes,
// self-touching paths and thin walls. Never bridge two loops.
const proxyOn=stage>=2&&!tuning.no2;
const orient=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function ringMass(ring){
 let a=0,x=0,y=0;
 for(let i=0;i<ring.length;i++){
  const p=ring[i],q=ring[(i+1)%ring.length],k=p[0]*q[1]-q[0]*p[1];
  a+=k;x+=k*(p[0]+q[0]);y+=k*(p[1]+q[1])
 }
 if(Math.abs(a)<1e-6)return;
 const cx=x/(3*a),cy=y/(3*a);
 let polar=0;
 for(let i=0;i<ring.length;i++){
  const p=ring[i],q=ring[(i+1)%ring.length],u=p[0]-cx,v=p[1]-cy,w=q[0]-cx,z=q[1]-cy;
  polar+=(u*z-v*w)*(u*u+u*w+w*w+v*v+v*z+z*z)
 }
 return {area:Math.abs(a)/2,cx,cy,r2:polar/(6*a),sign:Math.sign(a)}
}
// Simplify in material units, then reuse the existing sweep. Unlike
// long triangular fans, parallel spans do not multiply contact pairs
// on a deeply compressed interface. Reject a crossing or narrow channel.
function contactRim(ring,metric,tolerance){
 if(!tolerance)return ring;
 const candidate=simplify(ring,tolerance);
 if(candidate.length===ring.length)return ring;
 const approx=ringMass(candidate);
 if(!approx||metric.sign!==approx.sign||Math.abs(approx.area/metric.area-1)>.006)return ring;
 const n=candidate.length;
 for(let i=0;i<n;i++){
  const a=candidate[i],b=candidate[(i+1)%n];
  for(let j=i+2;j<n;j++){
   if(!i&&j===n-1)continue;
   const c=candidate[j],d=candidate[(j+1)%n];
   if(orient(a,b,c)*orient(a,b,d)<=0&&orient(c,d,a)*orient(c,d,b)<=0&&
      Math.max(a[0],b[0])>=Math.min(c[0],d[0])&&Math.max(c[0],d[0])>=Math.min(a[0],b[0])&&
      Math.max(a[1],b[1])>=Math.min(c[1],d[1])&&Math.max(c[1],d[1])>=Math.min(a[1],b[1]))return ring
  }
 }
 return candidate
}
function woodContact(loops,vertical=false,compact=proxyOn){
 const ring=loops[0];
 if(loops.length!==1||ring.length>512)return contactSkin(loops,vertical,true,true);
 const metric=ringMass(ring);
 if(!metric)return;
 const {cx,cy,area}=metric;
 let convex=true,perimeter=0;
 for(let i=0;i<ring.length;i++){
  const a=ring[i],b=ring[(i+1)%ring.length];
  if(orient(a,b,ring[(i+2)%ring.length])*metric.sign< -1e-8)convex=false;
  perimeter+=Math.hypot(a[0]-b[0],a[1]-b[1])
 }
 if(convex)return contactSkin(loops,vertical,true,true);
 const tol=!compact||2*area/perimeter<2.4?0:area>1150?.012:area>165?.055:.10;
 const path=contactRim(ring,metric,tol);
 const m=contactSkin([path],vertical,true,true);
 if(m)Object.assign(m,{metric,cx,cy,loops,rim:ring,tol:path===ring?0:tol});
 return m
}
// A simplified concave cut normally needs no extra spans. Resolve a
// loaded support chain against its true contour before the next solve.
// Replacement is outside the detector and never changes the render mask.
function refineSupport(sim,g){
 if(!g.pending||!g.parts.length||!g.parts.some(p=>p.b.label==='wood'))return;
 const pairs=sim.engine.pairs.list;
 if(!pairs.length)return;
 let need=false;
 for(const pair of pairs)if(pair.isActive&&!pair.isSensor){
  const c=pair.collision;
  if((c.parentA.art?.mesh?.tol||c.parentB.art?.mesh?.tol)&&c.depth>sim.size*.025){need=true;break}
 }
 if(!need)return;
 const chain=new Set(g.members.keys());
 for(let prior=-1;prior!==chain.size;){
  prior=chain.size;
  for(const pair of pairs){
   if(!pair.isActive||pair.isSensor)continue;
   const {parentA:a,parentB:b}=pair.collision;
   if(a.isStatic||b.isStatic||a.label!=='wood'||b.label!=='wood')continue;
   if(chain.has(a))chain.add(b);
   if(chain.has(b))chain.add(a)
  }
 }
 let changed=false;
 for(const body of chain){
  const o=body.art,m=o.mesh;
  if(!m?.tol||!m.carbonCut||o.flex||body.isStatic||body.isSensor)continue;
  const exact=woodContact(m.loops,false,false);
  if(!exact?.rects.length)continue;
  const mesh={...m,rects:exact.rects,tol:0};
  const mass=body.mass,I=body.inertia;
  rebuild(sim,body,mesh,{...body.position},body.angle,{...body.velocity},body.angularVelocity);
  Body.setMass(body,mass);Body.setInertia(body,I);changed=true
 }
 return changed
}
function cutContact(loops,vertical,wood){
 return wood?woodContact(loops,vertical):contactSkin(loops,vertical)
}
// Even/odd ray test against the same straight segments and quadratic
// arcs as outline(). Split any arc at its vertical extremum.
function materialPick(b,p){
 const m=b.art.mesh,loops=m?.faces||m?.loops;
 if(!loops||b.label!=='wood')return null;
 const q=local(b,p),x=q.x+m.cx,y=q.y+m.cy;
 let inside=false;
 function line(a,h,u,v){
  if((h>y)!==(v>y)&&a+(y-h)*(u-a)/(v-h)>x)inside=!inside
 }
 for(const loop of loops){
  for(let j=0;j<loop.length;j++){
   const a=loop[(j+loop.length-1)%loop.length],z=loop[j],d=loop[(j+1)%loop.length];
   if(m.carbonCut||m.exact){line(a[0],a[1],z[0],z[1]);continue}
   const x0=(a[0]+z[0])/2,y0=(a[1]+z[1])/2,x2=(z[0]+d[0])/2,y2=(z[1]+d[1])/2;
   if((z[0]-a[0])*(d[0]-z[0])+(z[1]-a[1])*(d[1]-z[1])<=0){
    line(x0,y0,z[0],z[1]);line(z[0],z[1],x2,y2);continue
   }
   const A=y0-2*z[1]+y2,B=2*(z[1]-y0),C=y0-y;
   const check=t=>{
    if((t>0&&t<1||t===0&&B>0||t===1&&2*A+B<0)&&
     (1-t)*(1-t)*x0+2*(1-t)*t*z[0]+t*t*x2>x)inside=!inside
   };
   if(Math.abs(A)<1e-12){if(B)check(-C/B)}
   else if(B*B>4*A*C){const v=Math.sqrt(B*B-4*A*C);check((-B-v)/(2*A));check((-B+v)/(2*A))}
  }
 }
 return inside
}
function contactLoop(points){
 const out=[];
 for(const p of points){
  while(out.length>1){
   const a=out.at(-2),b=out.at(-1),x=p[0]-a[0],y=p[1]-a[1];
   const u=b[0]-a[0],v=b[1]-a[1];
   if(u*x+v*y<0||u*x+v*y>x*x+y*y||sq(x*v-y*u)>.0144*(x*x+y*y))break;
   out.pop()
  }
  out.push(p)
 }
 return out.length<3?points:out
}
// Merge only complete reversed seams between successive scan slabs.
// A partial seam would create a reflex corner. At both ends require
// exact nonnegative turns. Never approximate nearly matching coordinates.
function coalesce(rects,vertical,edge=null){
 if(rects.length<2)return rects;
 const axis=vertical?1:0,cross=1-axis,ends=new Map(),out=[];
 for(const rect of rects){
  let row=rect,poly=row.points;
  const start=vertical?row.y:row.x;
  let slot=out.length;
  for(let j=0;j<poly.length;j++){
   const a=poly[j],b=poly[(j+1)%poly.length];
   if(a[axis]!==start||b[axis]!==start)continue;
   const key=start+'/'+b[cross]+'/'+a[cross],match=ends.get(key);
   if(!match)break;
   const before=out[match.slot],prior=before.points,i=match.edge;
   const m=prior.length,n=poly.length;
   const prev=prior[(i+m-1)%m],next=prior[(i+2)%m];
   // An interior cut through one source edge has exactly zero turn.
   // Test provenance instead of accepting arbitrary nearly-convex seams.
   const ta=edge?.has(b)&&edge.get(b)===edge.get(prior[i])?0:orient(prev,b,poly[(j+2)%n]);
   const tb=edge?.has(a)&&edge.get(a)===edge.get(prior[(i+1)%m])?0:orient(poly[(j+n-1)%n],a,next);
   if(ta<0||tb<0)break;
   const joined=[];
   for(let k=1+(tb===0);k<m;k++)joined.push(prior[(i+k)%m]);
   if(ta!==0)joined.push(b);
   for(let k=2;k<n;k++)joined.push(poly[(j+k)%n]);
   if(joined.length<3)break;
   const x=Math.min(before.x,row.x),y=Math.min(before.y,row.y);
   row={x,y,w:Math.max(before.x+before.w,row.x+row.w)-x,
    h:Math.max(before.y+before.h,row.y+row.h)-y,points:joined};
   poly=joined;slot=match.slot;ends.delete(key);break
  }
  out[slot]=row;
  for(let j=0;j<poly.length;j++){
   const a=poly[j],b=poly[(j+1)%poly.length];
   if(a[axis]>start&&a[axis]===b[axis])
    ends.set(a[axis]+'/'+a[cross]+'/'+b[cross],{slot,edge:j})
  }
 }
 return out
}
function contactSkin(loops,vertical,wood=false,exact=false){
 // The fracture solver keeps every material sample. The collision
 // contour uses exactly the same vertices as the v160 slab builder.
 const direct=!exact&&loops.length===1?contactLoop(loops[0]):null;
 if(loops.length===1){
  const ring=direct||loops[0];
  let x=Infinity,y=Infinity,right=-Infinity,bottom=-Infinity,rises=0;
  let sign=0,convex=true,sx=0,sy=0,area=0;
  for(let i=0;i<ring.length;i++){
   const a=ring[i],b=ring[(i+1)%ring.length],c=ring[(i+2)%ring.length];
   const k=a[0]*b[1]-b[0]*a[1];
   area+=k;sx+=(a[0]+b[0])*k;sy+=(a[1]+b[1])*k;
   const turn=(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]);
   if(direct){
    x=Math.min(x,a[0]);y=Math.min(y,a[1]);right=Math.max(right,a[0]);bottom=Math.max(bottom,a[1]);
    if(a[1]<=b[1]&&b[1]>c[1])rises++;
    if(!turn){
     if((b[0]-a[0])*(c[0]-b[0])+(b[1]-a[1])*(c[1]-b[1])<=0){convex=false;break}
     continue
    }
   }else if(Math.abs(turn)<1e-8)continue;
   if(turn*sign<0){convex=false;break}
   sign=turn
  }
  if(convex&&Math.abs(area)>1e-6&&(!direct||rises===1)){
   if(direct)return {loops,rim:loops[0],cx:sx/(3*area),cy:sy/(3*area),
    rects:[{x,y,w:right-x,h:bottom-y,points:area>0?ring:ring.slice().reverse()}]};
   return {loops,rim:ring,cx:sx/(3*area),cy:sy/(3*area),rects:[{points:ring}]}
  }
 }
 const edges=[],xs=new Set(),rects=[];
 const point=(x,y)=>vertical?[y,x]:[x,y];
 for(const p of loops){
  const ring=direct||(exact?p:contactLoop(p));
  for(let i=0;i<ring.length;i++){
   const left=ring[i],right=ring[(i+1)%ring.length];
   let a=left[vertical?1:0],b=left[vertical?0:1],x=right[vertical?1:0],y=right[vertical?0:1];
   if(x===a)continue;
   if(a>x){[x,a]=[a,x];[y,b]=[b,y]}
   xs.add(x);xs.add(a);edges.push({a,b,x,end:y,k:(y-b)/(x-a)})
  }
 }
 const sorted=[...xs].sort((a,b)=>a-b),walls=[];
 const edge=exact?null:new Map();
 const at=(e,x)=>x===e.a?e.b:x===e.x?e.end:e.b+(x-e.a)*e.k;
 // A curved wooden outline can have hundreds of spans. Sweep its edges
 // once, sorting only the crossings of the current open interval.
 const sweep=wood&&edges.length>16;
 if(sweep)edges.sort((a,b)=>a.a-b.a);
 let cursor=0;
 let size=0,sx=0,sy=0;
 for(let i=1;i<sorted.length;i++){
  const l=sorted[i-1],z=sorted[i],w=z-l,mid=(l+z)/2;
  if(w<1e-6)continue;
  if(sweep){
   while(cursor<edges.length&&edges[cursor].a<mid)walls.push(edges[cursor++]);
   let count=0;
   for(let j=0;j<walls.length;j++){
    const e=walls[j];if(e.x<=mid)continue;
    e.at=e.b+(mid-e.a)*e.k;
    let k=count++;
    while(k&&walls[k-1].at>e.at){walls[k]=walls[k-1];k--}
    walls[k]=e
   }
   walls.length=count
  }else{
   walls.length=0;
   for(const e of edges)if(e.a<mid&&e.x>mid){
    e.at=e.b+(mid-e.a)*e.k;walls.push(e)
   }
   walls.sort((a,b)=>a.at-b.at)
  }
  for(let j=1;j<walls.length;j+=2){
   const u=walls[j-1],d=walls[j];
   let a,b,c,f;
   if(exact){a=u.at-w*.5*u.k;b=u.at+w*.5*u.k;c=d.at+w*.5*d.k;f=d.at-w*.5*d.k}
   else{a=at(u,l);b=at(u,z);c=at(d,z);f=at(d,l)}
   if(f<a)f=a;if(c<b)c=b;
   const h=f-a,H=c-b,area=w*(h+H)*.5;
   if(area<1e-6)continue;
   const p=[point(l,a),point(z,b)];
   if(H>1e-6)p.push(point(z,c));
   if(h>1e-6)p.push(point(l,f));
   if(edge&&p.length===4){
    if(l>u.a)edge.set(p[0],u);
    if(z<u.x)edge.set(p[1],u);
    if(z<d.x)edge.set(p[2],d);
    if(l>d.a)edge.set(p[3],d)
   }
   if(vertical)p.reverse();
   const low=Math.min(a,b),high=Math.max(c,f);
   rects.push(vertical?{x:low,y:l,w:high-low,h:w,points:p}:{x:l,y:low,w,h:high-low,points:p});
   const t=(h+2*H)/(3*(h+H));
   sx+=area*(l+t*w);sy+=area*((1-t)*(a+f)+t*(b+c))*.5;size+=area
  }
 }
 if(!size)return;
 const [cx,cy]=point(sx/size,sy/size);
 return {cx,cy,rects:coalesce(rects,vertical,edge),loops,rim:loops[0]}
}
// Compute the intersections once per scanline, including hole boundaries.
// Used for both coverage and assigning iron to either side of a new seam.
function ironRows(loops){
 const rows=new Map();
 for(const path of loops)for(let i=0;i<path.length;i++){
  let [x,y]=path[i],[u,v]=path[(i+1)%path.length];
  if(v<y){[v,y]=[y,v];[x,u]=[u,x]}
  for(let j=Math.ceil(y-.5);j<v-.5;j++){
   if(!rows.has(j))rows.set(j,[]);
   rows.get(j).push(x+(u-x)*(j+.5-y)/(v-y))
  }
 }
 return rows
}
// Resolve partial boundary cells on the scanline spans themselves. The
// previous runs are transient: undo, cutting or cloning can start cold.
const previousRows=new WeakMap();
function coverageRows(loops,total,wood=false,iron=false){
 const rows=ironRows(loops),changes=[];
 let count=0;
 for(const row of rows.values()){
  row.sort((a,b)=>a-b);
  let n=0;
  for(let i=1;i<row.length;i+=2){
   const a=row[i-1],b=row[i],l=Math.ceil(a-.5),h=Math.ceil(b-.5);
   if(l>=h)continue;
   // One record per boundary, with both possible rounding costs.
   changes.push([l+.5-a,a-l+.5,row,n],[b-h+.5,h+.5-b,row,n+1]);
   row[n++]=l;row[n++]=h;
   count+=h-l
  }
  row.length=n
 }
 if(count!==total){
  const grow=count<total,cost=grow?1:0;
  if(wood&&Math.abs(total-count)<=6){
   while(count!==total){
    let best=Infinity,index=-1;
    for(let i=0;i<changes.length;i++){
     if(changes[i][cost]<best){best=changes[i][cost];index=i}
    }
    if(index===-1)return;
    const change=changes[index],row=change[2],k=change[3],dir=k%2?1:-1;
    change[cost]=Infinity;
    if(grow?row[k]===row[k+dir]:row[k]===row[k-dir])continue;
    row[k]+=grow?dir:-dir;
    count+=grow?1:-1
   }
   return rows
  }
  changes.sort((a,b)=>a[cost]-b[cost]);
  // A folded iron edge can be more than one cell away from its
  // rounded mask. Try a second boundary layer in the same cost order
  // before rejecting it. Never alter the continuous collision outline.
  for(let pass=0;pass<(iron?2:1)&&count!==total;pass++)for(const [,,row,k] of changes){
   // Contiguous spans must not add the same boundary cell twice.
   const dir=k%2?1:-1;
   if(grow?row[k]===row[k+dir]:row[k]===row[k-dir])continue;
   row[k]+=grow?dir:-dir;
   count+=grow?1:-1;
   if(count===total)break
  }
  if(count!==total)return
 }
 return rows
}
function sampleMask(loops,total,target,wood=false,iron=false){
 const rows=coverageRows(loops,total,wood,iron);
 return rows&&fillMask(rows,target)
}
function fillMask(rows,target){
 if(target)ashMasks.delete(target);
 const prev=target&&previousRows.get(target.cells),cells=prev?(retained.has(target.cells)?new Set(target.cells):target.cells):new Set();
 if(prev)for(const [y,old] of prev){
  const next=rows.get(y);
  if(next?.length===2&&old.length===2){
   for(let x=old[0];x<Math.min(old[1],next[0]);x++)cells.delete(key(x,y));
   for(let x=Math.max(old[0],next[1]);x<old[1];x++)cells.delete(key(x,y))
  }else if(!next||next.length!==old.length||old.some((v,i)=>v!==next[i])){
   for(let i=1;i<old.length;i+=2)for(let x=old[i-1];x<old[i];x++)cells.delete(key(x,y))
  }
 }
 let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
 for(const [y,row] of rows){
  const old=prev?.get(y);
  const same=old?.length===row.length&&row.every((v,i)=>v===old[i]);
  for(let i=1;i<row.length;i+=2){
   const l=row[i-1],h=row[i];
   if(l>=h)continue;
   left=Math.min(left,l);right=Math.max(right,h);top=Math.min(top,y);bottom=Math.max(bottom,y+1);
   if(same)continue;
   if(old?.length===2&&row.length===2){
    for(let x=l;x<Math.min(h,old[0]);x++)cells.add(key(x,y));
    for(let x=Math.max(l,old[1]);x<h;x++)cells.add(key(x,y))
   }else for(let x=l;x<h;x++)cells.add(key(x,y))
  }
 }
 if(target){
  previousRows.set(cells,rows);
  Object.assign(target,{left,top,right,bottom})
 }
 return cells
}
// A cut needs only membership for transferring heat and pins.
// Never store this transient view on a body. A blocked or rejected cut
// materialises the original mask, successful pieces get independent Sets.
function cutMask(loops,size,iron=false){
 const rows=coverageRows(loops,size,false,iron);
 if(!rows)return;
 return {rows,size,has(id){
  const y=Y(id),row=rows.get(y),x=id-y*stride;
  if(row)for(let i=1;i<row.length;i+=2)if(x>=row[i-1]&&x<row[i])return true;
  return false
 }}
}
// Walk the parent spans and sorted seam crossings together, in the same
// order as the material mask. Equal crossings cancel (even-odd rule).
function splitMask(mask,first){
 const edges=ironRows(first);
 const out=[0,1].map(()=>({cells:new Set(),left:Infinity,right:-Infinity,top:Infinity,bottom:-Infinity}));
 for(const [y,row] of mask.rows){
  const cut=edges.get(y);
  if(cut){
   // First integer x for which x + .5 >= edge, including negative
   // coordinates within one rounding unit of a half-cell boundary.
   for(let j=0;j<cut.length;j++){
    const base=Math.floor(cut[j]);
    cut[j]=cut[j]>base+.5?base+1:base
   }
   cut.sort((a,b)=>a-b)
  }
  const n=cut?cut.length:0;
  let j=0;
  for(let i=1;i<row.length;i+=2){
   let x=row[i-1];
   while(x<row[i]){
    while(j<n&&cut[j]<=x)j++;
    const limit=j<n?Math.min(row[i],cut[j]):row[i];
    const part=out[(n-j)%2?0:1];
    // Match maskBounds even at the origin (Y rounds small negatives to -0).
    const id=key(x,y),low=Y(id);
    part.left=Math.min(part.left,id-low*stride);part.right=Math.max(part.right,limit+0);
    part.top=Math.min(part.top,low);part.bottom=Math.max(part.bottom,y+1);
    for(;x<limit;x++)part.cells.add(key(x,y))
   }
  }
 }
 return out
}
function crackMotion(r,commit=false){
 let change=0;
 if(r.fronts)for(const f of r.fronts){
  if(!!f.opening!==!!f.fitted)change=Math.max(change,.18);
  else change=Math.max(change,Math.abs((f.opening||0)-(f.fitted||0)));
  if(f.fork){
   const g=f.fork;
   change=Math.max(change,(!!g.opening!==!!g.fitted) ? .18 : Math.abs((g.opening||0)-(g.fitted||0)));
   if(commit)g.fitted=g.opening
  }
  if(commit)f.fitted=f.opening
 }
 return change
}
// A cut already has its continuous collision spans. It needs the bounds
// of the conserved material, not another discarded set of block colliders.
function maskBounds(m,cells){
 let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
 for(const id of cells){
  const y=Y(id),x=id-y*stride;
  left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y)
 }
 return Object.assign(m,{cells,left,top,right:right+1,bottom:bottom+1})
}
function sameCollider(a,b){
 if(a.cx!==b.cx||a.cy!==b.cy||a.metric||b.metric||a.rects?.length!==b.rects.length)return false;
 for(let i=0;i<b.rects.length;i++){
  const p=a.rects[i].points,q=b.rects[i].points;
  if(!p||!q||p.length!==q.length)return false;
  for(let j=0;j<p.length;j++)if(p[j][0]!==q[j][0]||p[j][1]!==q[j][1])return false
 }
 return true
}
function moveIron(sim,b,r,cutting,surface,faces){
 const d=sim.p2?.publishing?null:sim.profile?.detail161;
 if(!d)return moveIron161(sim,b,r,cutting,surface,faces);
 const prev=phase161(d,"mesh");
 try{return moveIron161(sim,b,r,cutting,surface,faces)}finally{phase161(d,prev)}
}
function moveIron161(sim,b,r,cutting,surface,faces){
 const c=r.cloud,o=b.art,old=o.mesh||r.base;
 let change=0;
 if(r.strip){
  for(let i=0;i<r.q.length;i++)change=Math.max(change,Math.abs(r.q[i]-r.painted[i]))
 }else for(let i=0;i<c.u.length;i++)change=Math.max(change,Math.abs(c.u[i]-c.lastX[i]),Math.abs(c.v[i]-c.lastY[i]));
 change=Math.max(change,crackMotion(r));
 if(!cutting&&change<(r.cloud?.18:.105)&&!(r.idle===4&&change>.012)){
  if(change>.002&&o.mesh?.loops)setSkin(o.mesh,surface||materialSkin(r),faces);return
 }
 const loops=surface||materialSkin(r);
 // A failed sheet goes straight to the new contours. Avoid building a
 // full set of temporary collision parts for an already cracked object.
 const tearing=cutting&&!r.strip;
 // A bending cold board still follows its original fracture solver.
 // Only detached pieces and heat-weakened sheets use the rigid proxy.
 const skinBuilder=o.torn||o.fuelBase||o.charPiece?cutContact:contactSkin;
 const m=tearing?{loops,cx:old.cx,cy:old.cy}:skinBuilder(faces||loops,r.vertical,r.kind==='wood');
 if(!m)return;
 if(faces&&faces!==loops)setSkin(m,loops,faces);
 crackMotion(r,true);
 if(r.strip){
  const delta=new Int32Array(r.width);
  m.cells=new Set();
  for(let u=0;u<r.width;u++){
   const off=Math.round(Flex.at(r,u+.5)),x=u+r.start;
   delta[u]=off-r.offset[u];r.offset[u]=off;
   for(let y=r.lo[u];y<r.hi[u];y++)m.cells.add(r.vertical?key(y+off,x):key(x,y+off))
  }
  rekeyFields(o,r,delta);r.painted.set(r.q)
 }else{
  if(tearing)m.cells=cutMask(loops,r.base.cells.size,r.kind==='iron');
  else{
   m.cells=old.cells;
   m.cells=sampleMask(loops,r.base.cells.size,m,r.kind==='wood',r.kind==='iron')
  }
  if(!m.cells)return;
  if(o.temper?.size||o.damp?.size||o.embers?.size||o.front?.size||o.quenched?.size||o.charred?.size||o.spots?.length){
   const relocate=id=>{
    const u=(r.vertical?Y(id):X(id))+.5-r.start,v=(r.vertical?X(id):Y(id))+.5;
    const i=Iron.coordinate(r,u,v);
    const x=Math.floor(u+r.start+c.dx[i]-c.wasX[i]),y=Math.floor(v+c.dy[i]-c.wasY[i]);
    return nearCell(m,r.vertical?y:x,r.vertical?x:y)
   };
   for(const name of ['temper','damp','embers','front','quenched','charred'])if(o[name]?.size){
    const field=new Map();
    for(const [id,value] of o[name]){
     const cell=relocate(id);
     if(cell!=null)field.set(cell,combineField(name,value,field.get(cell)))
    }
    o[name]=field
   }
   reconcileBurn(o);
   if(o.damp?.size&&o.charred?.size)for(const i of o.damp.keys()){
    if(o.charred.has(i))o.charred.set(i,Math.min(o.charred.get(i),sim.t-Ash.config.glow-.01))
   }
   if(o.spots)for(const p of o.spots)p.i=relocate(p.i)??p.i
  }
  c.wasX.set(c.dx);c.wasY.set(c.dy);c.lastX.set(c.u);c.lastY.set(c.v);
  if(tearing){
   if(tearSheet(sim,b,r,m))return true;
   const intact=skinBuilder(loops,r.vertical,r.kind==='wood');
   if(!intact)return;
   m.cells=fillMask(m.cells.rows);
   Object.assign(m,intact)
  }
 }
 if(m.left==null)maskBounds(m,m.cells);
 // Visual and cell revisions can change without moving any support.
 if(!cutting&&o.mesh&&sameCollider(old,m)){
  o.mesh=m;o.width=(m.right-m.left)/N;o.height=(m.bottom-m.top)/N;
  return
 }
 const pins=sim.lab.nails(b),mass=b.mass,pos=world(b,m.cx-old.cx,m.cy-old.cy);
 rebuild(sim,b,m,pos,b.angle,{...b.velocity},b.angularVelocity,true);
 Body.setMass(b,mass);inertia(b);
 for(const j of pins)sim.lab.bind(j,b);
 if(change>.15)wakeNearby(sim,[b])
}
function setSkin(m,loops,faces){
 m.loops=loops;m.rim=loops[0];
 if(faces&&faces!==loops)m.faces=faces;
 else if(m.faces)delete m.faces;
 delete m.path
}
// Keep one private continuous rim per bar. Adjacent steps update the
// ordinates only, even when Matter can keep the previous collision hull.
function stripSkin(r){
 const n=r.n,side=r.vertical?0:1;
 if(!r.skinLoop){
  const ring=[];
  for(let i=0;i<2*n+2;i++){
   const x=r.start+Math.min(i,2*n+1-i)*r.pitch;
   ring.push(r.vertical?[0,x]:[x,0])
  }
  r.skinLoop=[ring]
 }
 const path=r.skinLoop[0];
 for(let i=0;i<=n;i++){
  const y=r.lo[0]+r.q[i];
  path[i][side]=y;path[2*n+1-i][side]=y+r.thickness
 }
 return r.skinLoop
}

// Stock blocks share only their undeformed reference measurements.
const restShapes=new Map();
// A material axis, in local coordinates. Estimate it once from the rest
// shape, so rotating, bending or cutting a board never rotates its fibres.
function grainAngle(b){
 const o=b.art,m=o.mesh,value=o.settings?.grain;
 if(o.grainAngle!=null)return o.grainAngle;
 if(Number.isFinite(value))return o.grainAngle=value*Math.PI/180;
 let angle=o.height>o.width?Math.PI/2:0;
 if(m&&!m.primitive&&m.cells.size){
  let xx=0,xy=0,yy=0;
  for(const id of m.cells){
   const x=X(id)+.5-m.cx,y=Y(id)+.5-m.cy;
   xx+=x*x;xy+=x*y;yy+=y*y
  }
  // Near-isotropic silhouettes have no reliable principal direction.
  if(Math.hypot(xx-yy,2*xy)>.08*(xx+yy))angle=.5*Math.atan2(2*xy,xx-yy)
 }
 return o.grainAngle=angle
}
function initSurface(b,seed,frame){
 const o=b.art;
 frame??=o.mesh||{left:0,top:0,right:o.width*N,bottom:o.height*N};
 o.sheet=b.label==='stone'?Surface.stone(seed??Surface.nextStoneSeed(),frame):
  Surface.wood(seed??Surface.nextSeed(),frame,grainAngle(b))
}
function orientWood(b,r){
 const a=grainAngle(b),x=Math.cos(a),y=Math.sin(a);
 r.timber=b.art.sheet;
 r.grain=r.vertical?{x:y,y:x}:{x,y}
}
function setGrain(b,value){
 if(b.label!=='wood')return;
 const o=b.art,previous=grainAngle(b);
 o.settings={...o.settings,grain:value};delete o.grainAngle;
 if(grainAngle(b)!==previous){
  const old=o.sheet;
  const m=o.skin||o.flex?.base||o.mesh;
  if(old.source.resized&&m){
   // Changing grain after an enlargement must keep the original pitch.
   initSurface(b,old.source.seed,old.source.box);
   o.sheet=Surface.resize(o.sheet,m,m.right-m.left,m.bottom-m.top,1,1,new Map());
   if(m.left||m.top){
    o.sheet=Surface.transform(o.sheet,(xy,j)=>{xy[j]+=m.left;xy[j+1]+=m.top});
    o.sheet.source.box=old.source.box
   }
  }else initSurface(b,old.source.seed,m);
  if(old.cuts.length){
   const edges=old.cuts.map(({start,end})=>{
    const points=[];
    for(let i=start;i<end;i+=2)points.push([old.xy[i],old.xy[i+1]]);
    return points
   });
   o.sheet=Surface.commit(o.sheet,null,Iron,Flex,edges)
  }
 }
 if(o.flex)orientWood(b,o.flex)
}
function materialState(b,rest,impactSheet=false){
 const o=b.art,id=!o.mesh&&[b.label,o.width,o.height].join('/');
 const ref=id&&restShapes.get(id);
 const m=rest||o.mesh||ref?.base||stock(b),vertical=m.bottom-m.top>m.right-m.left;
 const start=vertical?m.top:m.left,width=(vertical?m.bottom:m.right)-start;
 const bottom=vertical?m.left:m.top,depth=(vertical?m.right:m.bottom)-bottom;
 if(width<8||m.cells.size<24)return;
 let lo,hi,single,strip;
 // Fresh editor rectangles have a full row-major mask. Their rest
 // sections and simplified perimeter are exact without walking cells,
 // constructing unit edges or tracing them back into a four-point loop.
 const rectangle=!ref&&m.primitive==='rectangle'&&m.rects?.length===1&&!m.rim&&!m.loops&&
  m.left===0&&m.top===0&&depth>=3&&m.cells.size===width*depth&&m.cells.values().next().value===0;
 if(rectangle){
  lo=new Int32Array(width);hi=new Int32Array(width).fill(depth);
  single=true;strip=!m.sheetCut&&!m.scars&&width>=2.2*m.cells.size/width
 }else if(ref)({lo,hi,single,strip}=ref);
 else{
  lo=new Int32Array(width).fill(1e8),hi=new Int32Array(width).fill(-1e8);
  for(const id of m.cells){
   const u=(vertical?Y(id):X(id))-start,v=vertical?X(id):Y(id);
   lo[u]=Math.min(lo[u],v);hi[u]=Math.max(hi[u],v+1)
  }
  let count=0,thickest=0;single=true;
  for(let u=0;u<width;u++){
   if(hi[u]<=lo[u]||u&&Math.min(hi[u],hi[u-1])<=Math.max(lo[u],lo[u-1]))single=false;
   count+=hi[u]-lo[u];thickest=Math.max(thickest,hi[u]-lo[u])
  }
  single=single&&count===m.cells.size;
  // Avoid treating long branches or a U with tall legs as one narrow bar.
  strip=single&&!m.sheetCut&&!m.scars&&width>=2.2*m.cells.size/width&&thickest<2.5*m.cells.size/width&&!['ring','ellipse'].includes(m.primitive);
 }
 // A strip has just one displacement across its width. End splits and
 // surface chips need independent faces. Keep the beam for bending and
 // simultaneous supported loads, and never discard a live damage field.
 const promote=impactSheet&&strip&&depth>=3;
 if(promote)strip=false;
 const r={kind:b.label,thickness:m.cells.size/width,idle:0,peak:0};
 const n=Math.max(6,Math.min(96,Math.round(width/2.5)));
 const samples=new Float64Array(4*(n+1));
 Object.assign(r,{vertical,start,width,depth,bottom,lo,hi,strip,single,n,pitch:width/n,
  q:samples.subarray(0,n+1),strain:samples.subarray(n+1,2*(n+1)),v:samples.subarray(2*(n+1),3*(n+1)),
  offset:new Int32Array(width),flat:strip&&m.rects?.length===1&&!m.rim,base:m,painted:samples.subarray(3*(n+1))});
 if(!r.flat){r.paths=ref?.paths||ironPaths(r,undefined,rectangle);r.restArea=ref?.restArea||contourArea(r.paths)}
 if(id&&!ref&&!promote){
  if(restShapes.size>=24)restShapes.delete(restShapes.keys().next().value);
  restShapes.set(id,{base:m,lo,hi,single,strip,paths:r.paths,restArea:r.restArea})
 }
 const inside=(x,y)=>m.cells.has(vertical?key(Math.floor(y),Math.floor(x)+start):key(Math.floor(x)+start,Math.floor(y)));
 // Do not edit a saved reference shape in place on the next refit.
 if(b.label!=='iron'){
  previousRows.delete(m.cells);
  if(!o.mesh){
   r.stock={w:o.width,h:o.height,vertices:b.vertices.map(p=>local(b,p))}
  }
 }
 if(b.label==='wood')orientWood(b,r);
 const flex=Iron.create(r,inside);
 if(flex&&b.label==='stone')Fracture.stoneSites(r,o.sheet);
 if(flex&&m.scars)Fracture.reattach(r);
 return b.art.flex=flex
}
function ironPoint(b,r,p){
 const m=b.art.mesh||r.base;
 return {x:station(b,r,p),y:r.vertical?p.x+m.cx:p.y+m.cy}
}
function station(b,r,p){
 const m=b.art.mesh||r.base;
 return (r.vertical?p.y+m.cy:p.x+m.cx)-r.start
}
// Keep one undo record per gesture and refit the collider only on the
// last sample (or fracture). Coordinates and the brush radius are in px.
function displace(sim,b,from,to,radius){
 if(!deformable(b)||b.isStatic||b.pocket||!(sim.liveBodies?sim.liveBodies.has(b):sim.bodies.includes(b)))return;
 const dist=Math.hypot(to.x-from.x,to.y-from.y);
 if(dist<.01)return;
 const existed=b.art.flex;
 const start=local(b,from),end=local(b,to);
 const axial=Math.abs(end.x-start.x)>Math.abs(end.y-start.y);
 const sheet=b.label==='wood'&&axial===(b.art.width>=b.art.height);
 const r=beam(b,sheet);
 if(!r?.cloud)return;
 const a=ironPoint(b,r,start),z=ironPoint(b,r,end);
 const size=radius*N/b.art.s,steps=Math.min(48,Math.ceil(dist/Math.max(1,radius*.068)));
 const du=(z.x-a.x)/steps,dv=(z.y-a.y)/steps;
 let moved=false;
 for(let i=0;i<steps;i++){
  const g=Iron.brush(r,a.x+i*du,a.y+i*dv,size,du,dv);
  if(!g){
   if(moved)break;
   continue
  }
  moved=true;
  const last=i===steps-1;
  if(stepIron(sim,b,r,g,!last))return 'torn';
  if(r.blocked)return 'blocked';
  if(last)return 'moved'
 }
 if(!moved){if(!existed)delete b.art.flex;return}
 // The pointer left the outline mid-event. Commit the last valid pose.
 fitIron(sim,b,r,[],false,true);
 return 'moved'
}
function bendHandle(sim,b,point){
 const existed=!!b.art.flex,r=beam(b);
 if(!r)return;
 if(r.cloud){
  const p=ironPoint(b,r,local(b,point));
  return {b,r,existed,start:{...point},...Iron.handle(r,p.x,p.y)}
 }
 const x=station(b,r,local(b,point)),i=Math.max(1,Math.min(r.n-1,Math.round(x/r.pitch)));
 return {b,r,existed,x:i*r.pitch,origin:r.q[i],start:{...point},target:r.q[i]}
}
function pullHandle(sim,g,p){
 if(!g||g.b.art.flex!==g.r||!sim.bodies.includes(g.b))return false;
 let {r,b}=g;
 const a=local(b,g.start),z=local(b,p);
 // A fresh lengthwise pull has no transverse component in a strip.
 // Select the full sheet once before any strain or history exists.
 if(r.strip&&r.kind==='wood'&&!g.existed&&!r.revision&&!r.front&&!g.target&&
    Math.abs(r.vertical?z.y-a.y:z.x-a.x)>Math.abs(r.vertical?z.x-a.x:z.y-a.y)){
  const sheet=materialState(b,r.base,true);
  if(sheet){
   r=g.r=sheet;
   const at=ironPoint(b,r,a);
   Object.assign(g,Iron.handle(r,at.x,at.y))
  }else b.art.flex=r
 }
 if(r.cloud&&!r.strip){
  const u=r.vertical?z.y-a.y:z.x-a.x,v=r.vertical?z.x-a.x:z.y-a.y;
  g.target=Math.hypot(u,v);
  if(g.target){g.ux=u/g.target;g.uy=v/g.target}
  return true
 }
 if(r.cloud){g.ux=0;g.uy=1}
 g.target=g.origin+(r.vertical?z.x-a.x:z.y-a.y);
 return true
}
// A heavy body can bend a small tongue even while the whole part rotates.
// Probe contiguous material across the load, stopping at the first void.
// The cross section on either side rejects glancing corner contacts.
function localGauge(b,r,hit){
 const m=b.art.mesh||r.base,t=r.thickness;
 if(r.flat||t<6)return t;
 const nx=hit.x,ny=hit.y,x=hit.p.x+m.cx,y=hit.p.y+m.cy;
 const spans=[];
 for(const a of [-2,0,2]){
  const u=x-ny*a,v=y+nx*a;
  const inside=h=>m.cells.has(key(Math.floor(u+h*nx),Math.floor(v+h*ny)));
  let start=0;
  while(start<5&&!inside(start)&&!inside(-start))start++;
  if(start>=5)continue;
  if(!inside(start))start=-start;
  let i=start,j=start;
  while(j-i+1<t&&inside(i-1))i--;
  while(j-i+1<t&&inside(j+1))j++;
  spans.push(j-i+1)
 }
 return spans.length>1?Math.min(t,Math.max(2,spans.sort((a,b)=>a-b)[1])):t
}
function onBeamImpact(sim,b,hit,blast=false){
 const d=sim.p2?.publishing?null:sim.profile?.detail161;
 if(!d)return onBeamImpact161(sim,b,hit,blast);
 const prev=phase161(d,"bend");
 try{return onBeamImpact161(sim,b,hit,blast)}finally{phase161(d,prev)}
}
function onBeamImpact161(sim,b,hit,blast){
 const r=beam(b);
 if(!r)return false;
 const x=station(b,r,hit.p),normal=r.vertical?hit.x:hit.y;
 if((!r.cloud||r.strip)&&Math.abs(normal)<.22)return true;
 const heat=b.label==='iron'?metalAt(b,world(b,hit.p.x,hit.p.y)):0;
 const gauge=r.cloud&&(blast||hit.heavy)?localGauge(b,r,hit):r.thickness;
 const t=gauge+.18*(r.thickness-gauge);
 const slender=Math.max(0,1-t/r.thickness);
 const force=hit.intensity*(blast?1.26:1)+(hit.spinLoss||0)*slender*.26;
 const drive=force*(b.label==='iron'?4.8:3.3)*normal*(1+.78*heat)/(1+(t/8)**1.6);
 const cap=42;
 if(r.cloud){
  const p=ironPoint(b,r,hit.p),u=r.vertical?hit.y:hit.x;
  let power=r.strip?Math.min(42,1.18*Math.abs(drive/normal)):Math.min(r.cloud.step*(blast?5:2.7),force*(blast?3.5:1.14)*(1+heat)/(1+t/18));
  const law=Fracture.laws[b.label];
  if(b.label!=='iron'){
   if(!r.strip&&!law.brittle)power*=law.ductile?5:3;
   power=Math.min(power*law.impact,law.elastic?Math.min(r.width*.19,8):law.brittle?law.limit*5.2:10)
  }
  let pressure=0;
  if(law.brittle){
   const section=Math.max(.82,Math.min(1.35,.86+(t-4)*.013));
   const speed=blast?Math.sqrt(force*.52):hit.speed;
   pressure=speed/(failureSpeed[b.label]*section);
   if(b.label==='glass'&&!blast)pressure=Math.min(.91,pressure);
   power=Math.min(power,law.limit*2.7*pressure)
  }
  Iron.hit(r,p.x,p.y,u,normal,power,slender,pressure,!blast);
  if(r.strip&&(hit.heavy||blast))r.follow=3
 }else Flex.hit(r,x,Math.max(-cap,Math.min(cap,drive)));
 b.art.nextImpact=sim.t+.16;
 if(heat>=.7)b.art.forged=true;
 if(blast)stepBeam(sim,b,r);
 return true
}
// Find temporary supports in one contact pass for all damaged boards.
// Only a third, opposing load between them drives local bending. A full
// bottom face on the ground is not a span between two distinct piers.
function restingSpans(sim,candidates,supported){
 const g=sim.engine.gravity,mag=Math.hypot(g.x,g.y);
 if(!mag)return;
 for(const pair of sim.engine.pairs.list){
  if(!pair.isActive||pair.isSensor)continue;
  const {parentA:a,parentB:b,normal:n}=pair.collision;
  for(let k=0;k<2;k++){
   const body=k?b:a,span=candidates.get(body);
   if(!span)continue;
   const up=(k?1:-1)*(n.x*g.x+n.y*g.y)/mag;
   if(up<-.6){
    // Sleeping piers have no live pair. A new load wakes just this
    // board, so both reactions are available on the following tick.
    if(body.isSleeping&&pair.timeCreated===pair.timeUpdated)Sleeping.set(body,false);
    span.loaded=true;continue
   }
   if(up<.6)continue;
   const other=k?a:b;
   for(let i=0;i<pair.contactCount;i++){
    const p=local(body,pair.contacts[i].vertex),x=span.vertical?p.y:p.x;
    if(x<span.left){span.left=x;span.first=other}
    if(x>span.right){span.right=x;span.last=other}
   }
  }
 }
 for(const [b,z] of candidates){
  const o=b.art;
  if(!z.loaded||z.first===z.last||supported.has(b)||z.right-z.left<Math.max(o.width,o.height)*N*.28)continue;
  const r=beam(b);
  if(!r?.strip||z.vertical!==r.vertical)continue;
  const origin=(z.vertical?o.mesh.cy:o.mesh.cx)-r.start,y=r.bottom+r.thickness*.5;
  r.piers=[{x:origin+z.left,y},{x:origin+z.right,y}];
  supported.add(b)
 }
}
function pressBeams(sim){
 let candidates;
 for(const b of sim.bodies){
  if(b.label!=='wood')continue;
  const o=b.art;
  if(o.flex?.piers)o.flex.piers=null;
  if(o.brittle||!o.mesh||b.isStatic||b.pocket||
     !o.quenched?.size&&!o.embers?.size&&!o.charred?.size||
     Math.max(o.width,o.height)<2.2*Math.min(o.width,o.height)||sim.grab?.members?.has(b))continue;
  (candidates??=new Map()).set(b,{vertical:o.height>o.width,left:Infinity,right:-Infinity,loaded:false})
 }
 if(!candidates&&sim.lab.joints.length<2)return;
 const supported=new Set(),seen=new Set();
 for(const j of sim.lab.joints){
  const b=j.bodyB;
  if(j.bodyA||!deformable(b)||!b.art.mesh||b.isStatic)continue;
  if(seen.has(b))supported.add(b);
  seen.add(b)
 }
 if(candidates)restingSpans(sim,candidates,supported);
 if(!supported.size)return;
 for(const pair of sim.engine.pairs.list){
  if(!pair.isActive||pair.isSensor)continue;
  const {parentA:a,parentB:b,normal:n}=pair.collision;
  for(let k=0;k<2;k++){
   const body=k?b:a;
   if(!supported.has(body))continue;
   // Apply the original impulse test before materialising a pinned sheet.
   let j=0;
   while(j<pair.contactCount&&!(Math.abs(pair.contacts[j].normalImpulse)>.001))j++;
   if(j===pair.contactCount)continue;
   const r=beam(body);if(!r)continue;
   const c=Math.cos(body.angle),s=Math.sin(body.angle);
   const v=(k?-1:1)*(r.vertical?c*n.x+s*n.y:c*n.y-s*n.x);
   if(Math.abs(v)<.2)continue;
   for(let i=0;i<pair.contactCount;i++){
    const p=pair.contacts[i],impulse=Math.abs(p.normalImpulse);
    if(!(impulse>.001))continue;
    let drive=v*Math.min(.58,impulse*.024*(60/sim.size)**3)*Math.min(2,6/r.thickness);
    if(body.label!=='iron')drive*=Fracture.laws[body.label].compliance;
    // A long thin board sags more under a sustained transverse load.
    // Bound the lever gain to keep extreme aspect ratios stable.
    if(body.label==='wood'&&r.strip)drive*=Math.min(5,Math.max(1,r.width/(6*r.thickness)));
    if(r.cloud){
     const at=ironPoint(body,r,local(body,p.vertex));
     if(r.piers){
      const g=sim.engine.gravity;
      if((k?-1:1)*(n.x*g.x+n.y*g.y)<=0||at.x<=r.piers[0].x||at.x>=r.piers[1].x)continue
     }
     Iron.load(r,at.x,at.y,0,drive)
    }else Flex.load(r,station(body,r,local(body,p.vertex)),drive)
   }
  }
 }
}
function rekeyFields(o,r,delta){
 if(o.spots)for(const p of o.spots){
  const u=(r.vertical?Y(p.i):X(p.i))-r.start;
  if(u>=0&&u<r.width)p.i+=delta[u]*(r.vertical?1:stride)
 }
 for(const prop of ['temper','damp','embers','front','quenched','charred']){
  const field=o[prop];if(!field?.size)continue;
  const copy=new Map();
  for(const [id,value] of field){
   const u=(r.vertical?Y(id):X(id))-r.start;
   if(u>=0&&u<r.width)copy.set(id+delta[u]*(r.vertical?1:stride),value)
  }
  o[prop]=copy
 }
}
// Exact piecewise-affine image of a solid rectangle. Preserve area and
// avoid stair-step contacts. Compact spans whose deviation is sub-pixel.
// These indices and interpolated samples are read synchronously. Only
// copied coordinates escape to the child masks. The solver caps n at 96.
const stripSpans=[],cutProfile=new Float64Array(97);
function stripMesh(r,cells,opened=false){
 const {width:w,vertical:v,start:u,thickness:t,q,pitch:h,n}=r;
 let avg=0,lo=Infinity,hi=-Infinity;
 const spans=stripSpans;spans.length=1;spans[0]=0;
 for(let i=0;i<n;){
  let j=i+1;
  for(;j<n;j++){
   let ok=true;
   for(let k=i+1;k<=j;k++){
    const y=q[i]+(q[j+1]-q[i])*(k-i)/(j+1-i);
    if(Math.abs(y-q[k])>(r.cloud?.205:.07)){ok=false;break}
   }
   if(!ok)break
  }
  spans.push(j);avg+=(q[i]+q[j])*(j-i)/(2*n);i=j
 }
 // Insert two lip stations and a tip only in the affected span.
 // The collision proxy retains the original compact spans everywhere
 // else. The more detailed curved flanks remain on the painted skin.
 let gaps;
 if(opened){
  gaps=new Map();
  for(const f of r.fronts){
   if(!f.opening)continue;
   const x=f.x,dx=Math.min(x*.85,(w-x)*.85,f.opening*.5/Math.hypot(1,(Flex.at(r,x+.5)-Flex.at(r,x-.5))));
   if(dx<.025)continue;
   const a=(x-dx)/h,b=(x+dx)/h;
   for(let j=spans.length-2;j>0;j--)if(spans[j]>=a-.01&&spans[j]<=b+.01)spans.splice(j,1);
   const k=x/h;
   spans.push(a,k,b);gaps.set(k,f)
  }
  spans.sort((a,b)=>a-b)
 }
 const mid=r.lo[0]+t/2+avg;
 // Fill the two sides in opposite directions directly in the final rim.
 const count=spans.length,rects=new Array(count-1),rim=new Array(count*2);
 for(let k=0;k<count;k++){
  const i=spans[k],last=2*count-1-k;
  const gap=gaps?.get(i),depth=gap?gap.advance*t:0;
  const y=r.lo[0]+(q[i]??Flex.at(r,i*h)),lower=gap&&gap.a[1]>gap.b[1];
  const x=u+i*h,top=y+(lower?0:depth),bottom=y+t-(lower?depth:0);
  const p=rim[k]=v?[top,x]:[x,top],z=rim[last]=v?[bottom,x]:[x,bottom];
  lo=Math.min(lo,y);hi=Math.max(hi,y+t);
  if(k){
   const a=rim[k-1],d=rim[last+1],points=v?[a,d,z,p]:[a,p,z,d];
   const x0=Math.min(a[0],p[0]),y0=Math.min(a[1],p[1]);
   rects[k-1]={x:x0,y:y0,w:Math.max(d[0],z[0])-x0,h:Math.max(d[1],z[1])-y0,points}
  }
 }
 const low=Math.floor(lo+.5),high=Math.ceil(hi-.5),center=u+w/2;
 return {cells,rects:coalesce(rects,v),left:v?low:u,top:v?u:low,right:v?high:u+w,bottom:v?u+w:high,cx:v?mid:center,cy:v?center:mid,rim}
}
// A first-stroke break in flat iron has ordered, solid columns.
// They remain readable through the split (notably for pin ownership),
// without building a temporary Set just to enumerate it again.
function breakingColumns(r){
 return {columns:true,size:r.base.cells.size,has(id){
  const u=(r.vertical?Y(id):X(id))-r.start;
  if(u<0||u>=r.width)return false;
  const y=(r.vertical?X(id):Y(id))-r.offset[u];
  return y>=r.lo[u]&&y<r.hi[u]
 }}
}
function moveBeam(sim,b,r,cutting,faces){
 const d=sim.p2?.publishing?null:sim.profile?.detail161;
 if(!d)return moveBeam161(sim,b,r,cutting,faces);
 const prev=phase161(d,"mesh");
 try{return moveBeam161(sim,b,r,cutting,faces)}finally{phase161(d,prev)}
}
function moveBeam161(sim,b,r,cutting,faces){
 const o=b.art,old=o.mesh||r.base;
 let changed=false,change=0;
 for(let i=0;i<=r.n;i++)change=Math.max(change,Math.abs(r.q[i]-r.painted[i]));
 if(r.fronts)change=Math.max(change,crackMotion(r));
 if(!cutting&&change<(r.cloud?.18:.105)&&!(r.idle===4&&change>.015))return;
 const delta=r.cloud?(r.delta??=new Int32Array(r.width)):new Int32Array(r.width);
 for(let u=0;u<r.width;u++){
  delta[u]=Math.round(Flex.at(r,u+.5))-r.offset[u];
  if(delta[u])changed=true
 }
 if(!changed&&!r.flat)return;
 let cells=old.cells;
 if(changed){
  // Only the entering and leaving rows change in a translated column.
  // Never update the reference mask or any other material in place.
  if(r.cloud&&r.flat&&cells!==r.base.cells){
   for(let u=0;u<r.width;u++)if(delta[u]){
    const from=r.lo[u]+r.offset[u],end=r.hi[u]+r.offset[u],x=r.start+u;
    const start=delta[u]>0?from:Math.max(from,end+delta[u]);
    const stop=delta[u]>0?Math.min(end,from+delta[u]):end;
    const move=delta[u]>0?end+delta[u]-stop:from+delta[u]-start;
    for(let y=start;y<stop;y++){
     cells.delete(r.vertical?key(y,x):key(x,y));
     cells.add(r.vertical?key(y+move,x):key(x,y+move))
    }
   }
  }else if(cutting&&r.cloud&&r.flat&&!r.front?.tool){
   cells=breakingColumns(r)
  }else{
   cells=new Set();
   for(let u=0;u<r.width;u++){
    const off=r.offset[u]+delta[u],x=u+r.start;
    for(let y=r.lo[u];y<r.hi[u];y++)cells.add(r.vertical?key(y+off,x):key(x,y+off))
   }
  }
  rekeyFields(o,r,delta);
  for(let u=0;u<r.width;u++)r.offset[u]+=delta[u]
 }
 r.painted.set(r.q);
 const straight=r.flat&&r.q.every(x=>Math.abs(x)<.04);
 const forked=faces&&r.fronts?.some(f=>f.fork?.opening);
 const proxy=forked&&contactSkin(faces,r.vertical);
 const m=straight&&!faces?r.base:r.flat?stripMesh(r,cells,!!faces):geometry(cells);
 if(proxy)Object.assign(m,proxy);
 if(r.fronts)crackMotion(r,true);
 const pins=sim.lab.nails(b),mass=b.mass;
 const pos=world(b,m.cx-old.cx,m.cy-old.cy);
 rebuild(sim,b,m,pos,b.angle,{...b.velocity},b.angularVelocity,true);
 Body.setMass(b,mass);inertia(b);
 for(const j of pins)sim.lab.bind(j,b);
 if(change>.15)wakeNearby(sim,[b])
}
// Chips are visual only. Use a deterministic fan and the local velocity
// at the lip. Do not consume the random sequence of the simulation.
// v158.1: suppress decorative wood flecks at the source. Keep all
// fracture decisions, physical pieces, joints and ash production intact.
const woodChipEffects=false;
function splinters(sim,point,angle,s,velocity,count,fibre){
 if(!woodChipEffects)return;
 const size=count>5?1:.64;
 const speed=Math.hypot(velocity.x,velocity.y),carry=Math.min(60,s*5/(speed||1));
 const seed=point.x*.031+point.y*.013;
 for(let i=0;i<count&&sim.particles.length<2100;i++){
  const t=(i*.61803399+.21)%1,h=Math.sin(seed+4.16*i);
  const a=angle+(t-.5)*(count>5?5.4:2.55);
  const v=(2.1+1.25*h+1.35*t)*size*s;
  const radius=(.038+.043*t)*s*size;
  sim.particle(point.x,point.y,Math.cos(a)*v+velocity.x*carry,Math.sin(a)*v+velocity.y*carry,
   radius,(.44+.4*t)*size,'splinter');
  const p=sim.particles.at(-1);
  p.stretch=1+Math.cos(angle-fibre)**2*(.46+.33*t);
  p.angle=fibre+h*.24;p.spin=(i%2?1:-1)*(6+13*t)
 }
}
// A bend in a snapped board is still elastic. Give each sufficiently long
// piece its own unloaded contour and transfer the local displacement into
// the same solver. Keep the actual torn edge and the current world pose.
function springBack(part,parent){
 const m=part.art.mesh,v=parent.vertical;
 if(m.scars||!m.loops||m.cells.size<24)return;
 const start=v?m.top:m.left,width=(v?m.bottom:m.right)-start;
 if(width<8||width*width<2.2*m.cells.size)return;
 const shift=start-parent.start;
 const at=x=>Flex.at(parent,x-parent.start);
 let peak=0;
 for(let i=0;i<width;i++)peak=Math.max(peak,Math.abs(at(start+i+.5)));
 if(peak<1.25)return;
 const paths=m.loops.map(loop=>loop.map(([x,y])=>v?[x-at(y),y]:[x,y-at(x)]));
 const rest=cutContact(paths,v,parent.kind==='wood');
 if(!rest)return;
 const cells=new Set();
 for(const id of m.cells){
  const u=(v?Y(id):X(id))-parent.start;
  cells.add(id-parent.offset[u]*(v?1:stride))
 }
 // Rebase the drawing with the same inverse bend as the unloaded
 // contour. Otherwise a newly detached board bends twice on release.
 const bent=part.art.sheet;
 part.art.sheet=Surface.transform(bent,(xy,i)=>{xy[i+(v?0:1)]-=at(xy[i+(v?1:0)])});
 const r=materialState(part,maskBounds(rest,cells));
 if(!r?.strip||v!==r.vertical){delete part.art.flex;part.art.sheet=bent;return}
 for(let i=0;i<r.cloud.n;i++)r.cloud.dy[i]=at(start+r.cloud.x[i]);
 for(let i=0;i<=r.n;i++)r.painted[i]=r.q[i]=at(start+r.pitch*i);
 r.offset.set(parent.offset.subarray(shift,shift+r.width));
 r.cloud.release=5
}
// Retain the same material frame on all fragments, without keeping the
// old solver, sample arrays or collision paths alive.
function detachSkin(o,r,lips){
 if(o.sheet)o.sheet=Surface.commit(o.sheet,r,Iron,Flex,lips);
 const {left,right,top,bottom,cx,cy}=r.base;
 o.skin??={left,right,top,bottom,cx,cy};
 delete o.flex;o.impact=null
}
function tear(sim,b,r,cuts){
 const d=sim.p2?.publishing?null:sim.profile?.detail161;
 if(!d)return tear161(sim,b,r,cuts);
 const prev=phase161(d,"breaks");
 try{return tear161(sim,b,r,cuts)}finally{phase161(d,prev)}
}
function tear161(sim,b,r,cuts){
 const o=b.art,m=o.mesh||r.base;
 const bins=Array.from({length:cuts.length+1},()=>new Set());
 // For a flat iron strip each bin already is a connected fragment.
 // Accumulate the kick in original cell order, without a second scan.
 const sums=r.cloud&&r.flat?bins.map(()=>({x:0,y:0})):null;
 if(m.cells.columns){
  let i=0;
  for(let u=0;u<r.width;u++){
   while(i<cuts.length&&u>=cuts[i])i++;
   const x=r.start+u,off=r.offset[u],v=r.v[Math.round((u+.5)/r.pitch)]||0;
   for(let y=r.lo[u];y<r.hi[u];y++){
    bins[i].add(r.vertical?key(y+off,x):key(x,y+off));
    sums[i].x+=u+.5;sums[i].y+=v
   }
  }
 }else for(const id of m.cells){
  const u=(r.vertical?Y(id):X(id))-r.start;
  let i=0;while(i<cuts.length&&u>=cuts[i])i++;
  bins[i].add(id);
  if(sums){sums[i].x+=u+.5;sums[i].y+=r.v[Math.round((u+.5)/r.pitch)]||0}
 }
 // Rectangular stock remains continuous between section boundaries.
 // Retain its smooth collision surfaces on each side of the break.
 const groups=r.flat?bins:bins.flatMap(g=>split(g)).filter(g=>g.size);
 if(groups.length<2)return false;
 const a=b.angle,c=Math.cos(a),s=Math.sin(a),mass=b.mass;
 const center={...b.position},vel={...b.velocity},spin=b.angularVelocity;
 const speed=groups.map((g,i)=>{
  let u=0,v=0;
  if(sums){u=sums[i].x;v=sums[i].y}
  else for(const k of g){const x=(r.vertical?Y(k):X(k))-r.start;u+=x+.5;v+=r.v[Math.round((x+.5)/r.pitch)]||0}
  return {x:u/g.size,y:Math.max(-5,Math.min(5,v/g.size))}
 });
 const mean=speed.reduce((n,p,i)=>n+p.y*groups[i].size/m.cells.size,0);
 const along=speed.reduce((n,p,i)=>n+p.x*groups[i].size/m.cells.size,0);
 const edges=[0,...cuts,r.width];
 let contours,lips;
 if(r.cloud&&r.front&&cuts.length===1&&groups.length===2&&m.loops){
  const cut=Fracture.finish(r,m.loops);
  if(cut?.parts.length===2){
   const skins=cut.parts.map(p=>cutContact(p,r.vertical,r.kind==='wood'));
   if(skins.every(Boolean)){
    lips=cut.lips;
    const axis=r.vertical?'cy':'cx';
    skins.sort((a,b)=>a[axis]-b[axis]);
    contours=groups.map((cells,i)=>maskBounds(skins[i],cells))
   }
  }
 }
 if(!contours&&r.flat)contours=groups.map((cells,i)=>{
  const start=edges[i],width=edges[i+1]-start;
  const n=Math.max(1,Math.round(width/r.pitch)),pitch=width/n;
  const q=n<cutProfile.length?cutProfile:new Float64Array(n+1);
  for(let k=0;k<=n;k++)q[k]=Flex.at(r,start+k*pitch);
  return stripMesh({start:r.start+start,width,n,pitch,q,vertical:r.vertical,thickness:r.thickness,
   cloud:r.cloud,lo:r.lo},cells)
 });
 if(!contours&&r.cloud&&!r.flat&&groups.length===bins.length&&m.loops?.length===1){
  const axis=r.vertical?1:0;
  const clip=(poly,x,side)=>{
   const out=[];
   for(let i=0;i<poly.length;i++){
    const a=poly[i],z=poly[(i+1)%poly.length],u=(a[axis]-x)*side>=0,v=(z[axis]-x)*side>=0;
    if(u)out.push(a);
    if(u!==v){
     const t=(x-a[axis])/(z[axis]-a[axis]);
     out.push([a[0]+t*(z[0]-a[0]),a[1]+t*(z[1]-a[1])])
    }
   }
   return out
  };
  contours=groups.map((cells,i)=>{
   let poly=m.loops[0];
   if(i)poly=clip(poly,r.start+edges[i],1);
   if(i<cuts.length)poly=clip(poly,r.start+edges[i+1],-1);
   const skin=contactSkin([poly],r.vertical);
   return skin?maskBounds(skin,cells):geometry(cells)
  })
 }
 if((r.fronts?.length>1||r.front?.fork)&&contours)Fracture.carry(r,m.loops,contours);
 if(o.sheet&&!lips)lips=cuts.map(u=>{
  const x=r.start+u,y=Flex.at(r,u),i=Math.min(r.width-1,u);
  return [r.lo[i]+y,r.hi[i]+y].map(v=>r.vertical?[v,x]:[x,v])
 });
 detachSkin(o,r,lips);
 const parts=replace(sim,b,m,groups,'edit',contours);
 for(let i=0;i<parts.length;i++){
  const part=parts[i],p=part.art;
  p.fractures=(p.fractures||0)+1;if(p.kind==='brick')p.stage=p.fractures;p.torn=true;p.ready=p.nextImpact=sim.t+.28;afterCut(part);
  if(p.kind==='iron'&&!o.temper)p.heat=o.heat;
  if(p.kind==='wood')springBack(part,r);
  if(!part.art.fuelBase)Body.setMass(part,mass*groups[i].size/m.cells.size);inertia(part);
  const out=((speed[i].x-along)/r.width)*b.art.s*.08;
  const transverse=(speed[i].y-mean)*b.art.s/N*.5;
  const u=r.vertical?transverse:out,v=r.vertical?out:transverse;
  Body.setVelocity(part,{x:vel.x-spin*(part.position.y-center.y)+c*u-s*v,y:vel.y+spin*(part.position.x-center.x)+s*u+c*v})
 }
 for(const x of cuts){
  const u=x+r.start,v=r.lo[x]+r.offset[x]+r.thickness*.5;
  const dx=(r.vertical?v:u)-m.cx,dy=(r.vertical?u:v)-m.cy;
  if(r.kind==='wood'){
   const point={x:center.x+(dx*c-dy*s)*o.s/N,y:center.y+(dx*s+dy*c)*o.s/N};
   const angle=a+(r.vertical?0:Math.PI*.5)+(Flex.at(r,x)<0?Math.PI:0);
   splinters(sim,point,angle,o.s,{x:vel.x-spin*(point.y-center.y),y:vel.y+spin*(point.x-center.x)},12,a+grainAngle(b));
   continue
  }
  for(let i=-2;i<=2;i++){
   const vx=i*.86,vy=-(1.4+Math.sin(i*8)*1.3);
   sim.particle(center.x+(dx*c-dy*s)*o.s/N,center.y+(dx*s+dy*c)*o.s/N,
    (vx*c-vy*s)*o.s,(vx*s+vy*c)*o.s,o.s*.034,.21,'dust')
  }
 }
 return true
}
// The material cloud uses major/minor axes. Map the critical neighbourhood
// onto the same continuous surface used by the renderer and contact solver.
// A curved chip can pass the continuous area test in divide(),
// then lose one or two cells when centres are rounded. Transfer the
// most covered adjacent cells without changing either physical outline,
// total mass, or the minimum size of a viable piece.
function roundChip(masks,parts,minimum){
 const small=masks[0].cells.size<minimum?0:1;
 const chip=masks[small].cells,rest=masks[1-small].cells;
 if(!chip.size||rest.size+chip.size<2*minimum)return;
 const loops=parts[small];
 while(chip.size<minimum){
  let best=0,cell;
  for(const id of chip)for(const d of neighbours){
   const next=id+d;
   if(!rest.has(next))continue;
   const x=X(next),y=Y(next);
   let score=0;
   for(let u=1;u<8;u+=2)for(let v=1;v<8;v+=2){
    let inside=false;
    for(const ring of loops)if(Fracture.inside(ring,x+u/8,y+v/8))inside=!inside;
    if(inside)score++
   }
   if(score>best){best=score;cell=next}
  }
  if(!best)return;
  rest.delete(cell);chip.add(cell)
 }
 for(const m of masks)maskBounds(m,m.cells)
}
// A beam is an exact shear of its rest columns. Classify their centres
// before rounding vertical offsets. Re-rasterising a curved 1-cell sliver
// can leave isolated cells, preventing the next elastic springback.
function stripMasks(r,first){
 const edges=ironRows(r.vertical?first:first.map(path=>path.map(([x,y])=>[y,x])));
 const sets=[new Set(),new Set()];
 for(let u=0;u<r.width;u++){
  const x=r.start+u,off=Flex.at(r,u+.5),row=edges.get(x);
  for(let y=r.lo[u];y<r.hi[u];y++){
   let odd=false;
   if(row)for(const cut of row)if(cut>y+.5+off)odd=!odd;
   const v=y+r.offset[u];
   sets[odd?0:1].add(r.vertical?key(v,x):key(x,v))
  }
 }
 return sets.map(cells=>maskBounds({},cells))
}
// Only a detached surface flake can be crushed. A small board broken
// into two comparable pieces still needs two load-bearing bodies.
function crushedChip(sim,b,m,masks){
 const i=masks[0].cells.size<masks[1].cells.size?0:1,chip=masks[i];
 if(!smallChip(chip)||chip.cells.size*5>m.cells.size)return -1;
 // Keep the material supporting a nail or a flexible joint.
 for(const j of sim.lab.joints){
  if(j.bodyA!==b&&j.bodyB!==b)continue;
  const offset=j.bodyA===b?j.pointA:j.pointB;
  const q=local(b,j.bodyA?{x:b.position.x+offset.x,y:b.position.y+offset.y}:j.pointA);
  const x=q.x+m.cx,y=q.y+m.cy;
  if(chip.cells.has(nearCell(m,x,y)))return -1
 }
 return i
}
// Sample the missing material itself. A fan of light, short-lived grains
// carries its mass and local motion without adding any rigid contacts.
function sawdust(sim,chip,hit,m,center,velocity,spin,angle,size,mass){
 if(!woodChipEffects)return;
 const n=Math.min(2100-sim.particles.length,Math.round(9+chip.cells.size*.5));
 if(n<=0)return;
 const co=Math.cos(angle),si=Math.sin(angle),d=size/N;
 const nx=si*hit.y-co*hit.x,ny=-si*hit.x-co*hit.y;
 const cells=Array.from(chip.cells),power=size*Math.min(1.7,Math.sqrt(hit.strength));
 for(let j=0;j<n;j++){
  const id=cells[Math.floor((j+.5)*cells.length/n)];
  const t=(.23+j*.61803399)%1,h=(.72+j*.41421356)%1;
  const u=(X(id)+t-m.cx)*d,v=(Y(id)+h-m.cy)*d;
  const dx=co*u-si*v,dy=si*u+co*v;
  const vx=velocity.x-spin*dy,vy=velocity.y+spin*dx;
  const carry=Math.min(60,6*size/(Math.hypot(vx,vy)||1));
  const out=power*(.9+2.9*h),side=power*(t-.5)*8;
  const r=size*(.014+.021*((j*.754878+.31)%1));
  sim.particle(center.x+dx,center.y+dy,vx*carry+nx*out-ny*side,vy*carry+ny*out+nx*side,
   r,1.05+.6*t,'sawdust');
  const p=sim.particles.at(-1);
  p.mass=mass/n;p.angle=angle+t*Math.PI;p.spin=22*(h-.5)
 }
}
function tearSheet(sim,b,r,m){
 const d=sim.p2?.publishing?null:sim.profile?.detail161;
 if(!d)return tearSheet161(sim,b,r,m);
 const prev=phase161(d,"breaks");
 try{return tearSheet161(sim,b,r,m)}finally{phase161(d,prev)}
}
function tearSheet161(sim,b,r,m){
 const o=b.art;
 const law=Fracture.laws[r.kind],cut=Fracture.finish(r,m.loops);
 if(!cut)return;
 const {parts,from,to}=cut;
 const crush=parts.length===2&&!r.front.bridge&&r.front.crush;
 let masks;
 if(parts.length===1){
  // Opening a cycle changes the outline but keeps all the material.
  const cells=sampleMask(parts[0],m.cells.size,null,false,r.kind==='iron');
  if(!cells)return;
  masks=[maskBounds({},cells)]
 }else{
  masks=r.strip?stripMasks(r,parts[0]):splitMask(m.cells,parts[0]);
  if(masks.some(g=>g.cells.size<law.minArea)){
   if(law.timber||r.kind==='stone'||r.kind==='iron')roundChip(masks,parts,law.minArea);
   if(masks.some(g=>g.cells.size<law.minArea))return
  }
 }
 // Decide before constructing the collision geometry or allocating a
 // body slot. The surviving side always retains the original rigid body.
 const dust=crush?crushedChip(sim,b,m,masks):-1;
 const groups=[],contours=[];
 for(let h=0;h<parts.length;h++){
  if(h===dust)continue;
  groups.push(masks[h].cells);
  const skin=cutContact(parts[h],r.vertical,r.kind==='wood');
  if(!skin)return;
  contours.push(Object.assign(skin,masks[h],r.strip?{}:{sheetCut:true}))
 }
 const a=b.angle,co=Math.cos(a),si=Math.sin(a),mass=b.mass;
 const center={...b.position},velocity={...b.velocity},spin=b.angularVelocity;
 const mid=world(b,(from[0]+to[0])*.5-m.cx,(from[1]+to[1])*.5-m.cy);
 const nx=to[1]-from[1],ny=from[0]-to[0],d=Math.hypot(nx,ny);
 if(parts.length===1)for(const name of ['temper','damp','embers','front','quenched','charred'])if(o[name]?.size){
  // Move heat from the opening only to the nearest surviving lip.
  const field=new Map(),newMask=contours[0];
  for(const [id,value] of o[name]){
   const target=groups[0].has(id)?id:nearCell(newMask,X(id)+.5,Y(id)+.5);
   if(target!=null)field.set(target,combineField(name,value,field.get(target)))
  }
  o[name]=field
 }
 reconcileBurn(o);
 if(r.fronts?.length>1||r.front?.fork)Fracture.carry(r,m.loops,contours);
 detachSkin(o,r,cut.lips);
 const bridge=r.front.bridge;
 const pivot=bridge&&(bridge.end?to:from);
 const pin=bridge&&world(b,pivot[0]-m.cx,pivot[1]-m.cy);
 const pieces=replace(sim,b,m,groups,'edit',contours);
 let kick=0;
 if(!bridge&&pieces.length===2){
  const [a,z]=contours;
  kick=Math.sign((a.cx-z.cx)*nx+(a.cy-z.cy)*ny)*o.s*.035/d
 }
 for(let h=0;h<pieces.length;h++){
  const part=pieces[h],p=part.art,f=groups[h].size/m.cells.size;
  p.fractures=(p.fractures||0)+1;if(p.kind==='brick')p.stage=p.fractures;p.torn=true;p.ready=p.nextImpact=sim.t+.28;afterCut(part);
  if(!part.art.fuelBase)Body.setMass(part,mass*f);inertia(part);
  if(r.strip)springBack(part,r);
  // A reused parent may now be a very small flake. Matter's cached
  // correction for the unsplit face would push it back into the cut.
  if(r.front.guide)part.positionImpulse.x=part.positionImpulse.y=0;
  // Opposing impulses are mass-weighted. A newly opened loop gets none.
  const dv=kick*(h?-1:1)*(1-f);
  Body.setVelocity(part,{x:velocity.x-spin*(part.position.y-center.y)+(co*nx-si*ny)*dv,
   y:velocity.y+spin*(part.position.x-center.x)+(si*nx+co*ny)*dv})
 }
 if(bridge&&pieces.length===2){
  sim.lab.fibre(pieces[0],pieces[1],pin,bridge.width)
 }else if(dust>=0){
  sawdust(sim,masks[dust],crush,m,center,velocity,spin,a,o.s,mass*masks[dust].cells.size/m.cells.size)
 }else if(r.kind==='wood'){
  const angle=a+Math.atan2(from[1]-to[1],from[0]-to[0]);
  for(const [p,dir] of [[from,angle],[to,angle+Math.PI]]){
   const u=(p[0]-m.cx)*o.s/N,v=(p[1]-m.cy)*o.s/N;
   const dx=co*u-si*v,dy=si*u+co*v;
   splinters(sim,{x:center.x+dx,y:center.y+dy},dir,o.s,
    {x:velocity.x-spin*dy,y:velocity.y+spin*dx},7,a+grainAngle(b))
  }
 }else for(let k=-2;k<=2;k++)sim.particle(mid.x,mid.y,k*o.s*.7,-o.s*1.35,o.s*.034,.21,'dust');
 return true
}
// Releasing a reversible material restores its actual collision shape,
// including a stock block's chamfer and the holes of a drawn object.
// Keep the original rigid parent so pins, pockets and bonds stay attached.
function recover(sim,b,r){
 const o=b.art,m=o.mesh;
 delete o.flex;
 if(!m||m===r.base)return;
 if(r.strip&&r.offset.some(Boolean))rekeyFields(o,r,r.offset.map(x=>-x));
 const mass=b.mass,pins=sim.lab.nails(b),pos=world(b,r.base.cx-m.cx,r.base.cy-m.cy);
 if(r.stock){
  const angle=b.angle,d=o.s/N,velocity={...b.velocity},spin=b.angularVelocity;
  Body.setParts(b,[]);Body.setAngle(b,0);
  Body.setVertices(b,r.stock.vertices.map(v=>({x:d*v.x,y:d*v.y})));
  Body.setAngle(b,angle);Body.setPosition(b,pos);
  Body.setVelocity(b,velocity);Body.setAngularVelocity(b,spin);
  o.width=r.stock.w;o.height=r.stock.h;delete o.mesh;
  sim.contain(b)
 }else rebuild(sim,b,r.base,pos,b.angle,{...b.velocity},b.angularVelocity);
 Body.setMass(b,mass);inertia(b);
 for(const j of pins)sim.lab.bind(j,b)
}
// Retain the reference, plastic offsets, front history and render data.
// Only transient load scratch can be dropped. A changed load or tool
// un-parks the same graph synchronously before the next projection.
function park161(r){
 if(r.idle<4||r.loaded||r.pulse||r.follow||r.cloud.impact||r.cloud.release)return;
 r.resting161=true;r.quiet=null
}
function stepIron(sim,b,r,handle,defer){
 const d=sim.p2?.publishing?null:sim.profile?.detail161;
 if(!d)return stepIron161(sim,b,r,handle,defer);
 const prev=phase161(d,"bend");
 try{return stepIron161(sim,b,r,handle,defer)}finally{phase161(d,prev)}
}
function stepIron161(sim,b,r,handle,defer){
 if(handle&&r.resting161){r.resting161=false;r.idle=0}
 const o=b.art,c=r.cloud,loaded=c.fy.some(Boolean);
 if(!handle&&!r.pulse&&r.idle>=4&&loaded===r.loaded){
  if(!loaded){park161(r);return}
  if(r.quiet&&c.fy.every((x,i)=>Math.abs(x-r.quiet[i])<.009)){c.fy.fill(0);if(r.kind==='wood')r.focus=null;return}
  r.idle=0
 }
 if(loaded){r.quiet??=new Float64Array(c.n);r.quiet.set(c.fy)}
 if(r.loaded!==loaded){r.idle=0;r.loaded=loaded}
 r.blocked=false;
 const pins=r.piers||sim.lab.nails(b).map(j=>ironPoint(b,r,local(b,j.pointA)));
 if(r.kind==='wood'||r.kind==='coal')Ash.weaken(b,r);
 else c.hot.fill(o.temper?0:o.heat||0);
 if(o.temper?.size){
  const m=o.mesh||r.base;
  for(let i=0;i<c.n;i++){
   const x=Math.floor(c.x[i]+r.start+c.dx[i]),y=Math.floor(c.y[i]+c.dy[i]);
   const id=r.vertical?key(y,x):key(x,y);
   c.hot[i]=o.temper.get(id)??0
  }
 }
 const cuts=Iron.solve(r,pins,handle);
 if(c.pressure)c.pressure.fill(0);
 if(r.kind!=='iron'&&!handle&&!loaded&&r.idle>=4&&!c.permanent&&!r.fronts?.length&&!r.pulse){
  recover(sim,b,r);return
 }
 const shock=c.impact,driven=handle||loaded||shock||r.follow;
 if(r.follow)r.follow--;
 c.impact=false;
 let surface;
 if(r.pulse){
  Fracture.propagate(r)
 }else if(driven&&(r.strip?r.station!=null&&(!cuts.length||r.fronts||r.focus?.tool):r.peak>Fracture.laws[r.kind].onset)){
  if(r.strip)surface=r.flat?stripSkin(r):materialSkin(r);
  const source=r.strip?{station:r.station,offset:Flex.at(r,r.station)}:null;
  const front=Fracture.advance(r,surface,source,shock);
  if(r.strip&&front&&cuts.length===1&&!front.tool)cuts[0]=front.x
 }
 if(r.kind==='wood'){
  r.focus=null;
  if(!driven&&!r.pulse&&r.idle>=4&&r.fronts){
   for(const f of r.fronts)f.loss=.42*f.advance;
   if(!r.strip)Fracture.ligament(r)
  }
 }
 if(!r.strip||r.front?.tool){
  // The actual front must reach the far face before opening the contour.
  cuts.length=r.front?.advance===1?1:0
 }else if(!driven&&r.front&&r.front.advance<1)cuts.length=0;
 else if(!cuts.length&&r.front?.advance===1&&Fracture.laws[r.kind].brittle)cuts.push(r.front.x);
 const torn=fitIron(sim,b,r,cuts,defer,driven,surface);
 if(!torn&&!handle&&!driven&&!cuts.length&&!defer&&o.flex===r)park161(r);
 if(!torn&&cuts.length&&!r.blocked&&r.front?.advance===1)Fracture.reject(r);
 return torn
}
function fitIron(sim,b,r,cuts,defer,driven,surface){
 const o=b.art;
 if(!defer||cuts.length){
  r.revision=(r.revision||0)+1;
  let faces;
  if(r.fronts&&r.kind==='wood'&&r.fronts.some(f=>f.tool)){
   surface??=r.flat?stripSkin(r):materialSkin(r);
   Fracture.placeTools(r,surface,Iron,Flex)
  }
  if(r.fronts&&!cuts.length){
   surface??=r.flat?stripSkin(r):materialSkin(r);
   const open=Fracture.open(r,surface,driven||r.pulse);
   if(open!==surface)faces=open;
   if(r.kind==='wood'&&r.front){
    const f=r.front,stage=f.advance>.55?2:f.advance>.09?1:0;
    if(stage>(f.chips||0)){
     f.chips=stage;
     const trail=r.lines[r.fronts.indexOf(f)],p=trail[0],z=trail.at(-1);
     const m=o.mesh||r.base,point=world(b,p[0]-m.cx,p[1]-m.cy);
     splinters(sim,point,b.angle+Math.atan2(p[1]-z[1],p[0]-z[0]),o.s,b.velocity,stage+2,b.angle+grainAngle(b))
    }
   }
  }
  if(r.flat){
   moveBeam(sim,b,r,cuts.length,faces);
   // On a direct multi-cut the transient column mask will immediately
   // be replaced with individual rims. No shared skin can reach a frame.
   if(o.mesh&&o.mesh!==r.base&&!(o.mesh.cells.columns&&cuts.length>1&&!r.fronts&&!o.sheet))
    setSkin(o.mesh,surface||stripSkin(r),faces)
  }
  else if(driven?.weight||o.mesh||r.cloud.permanent||cuts.length||r.kind!=='iron'){
   if(moveIron(sim,b,r,cuts.length,surface,faces))return true
  }
 }
 if(cuts.length&&r.strip){
  if(r.front?.tool){
   // A longitudinal split divides rows within sections. Use the actual
   // deformed seam rather than the beam's transverse cut bins.
   const m=o.mesh||r.base;
   return tearSheet(sim,b,r,{loops:surface,cells:m.cells,cx:m.cx,cy:m.cy})
  }
  return tear(sim,b,r,cuts)
 }
}
function stepBeam(sim,b,r,handle,defer=false){
 const d=sim.p2?.publishing?null:sim.profile?.detail161;
 if(!d)return stepBeam161(sim,b,r,handle,defer);
 const prev=phase161(d,"bend");
 try{return stepBeam161(sim,b,r,handle,defer)}finally{phase161(d,prev)}
}
function stepBeam161(sim,b,r,handle,defer){
 const o=b.art;
 if(!handle&&(b.isStatic||b.pocket||sim.grab?.members?.has(b)))return;
 if(r.cloud)return stepIron(sim,b,r,handle,defer);
 const loaded=r.force.some(Boolean);
 if(!handle&&r.idle>=4&&loaded===r.loaded){
  if(!loaded)return;
  // A settled load should not burn a full solve every frame.
  if(r.quiet&&r.force.every((x,i)=>Math.abs(x-r.quiet[i])<.009)){
   r.force.fill(0);return
  }
  r.idle=0
 }
 if(loaded)r.quiet=r.force.slice();
 if(r.loaded!==loaded){r.idle=0;r.loaded=loaded}
 const pins=sim.lab.nails(b).map(j=>station(b,r,local(b,j.pointA)));
 if(o.kind==='iron'){
  r.heat.fill(o.temper?0:o.heat||0);
  if(o.temper)for(const [id,h] of o.temper){
   const i=Math.round(((r.vertical?Y(id):X(id))+.5-r.start)/r.pitch);
   if(i>=0&&i<=r.n)r.heat[i]=Math.max(r.heat[i],h)
  }
 }
 r.blocked=false;
 const cuts=Flex.solve(r,pins,handle);
 // Long elastic modes can move less than the sleep tolerance per tick
 // before they have straightened. Return an unloaded, undamaged beam
 // to its rest contour instead of freezing a false dent into its hull.
 if(!handle&&!loaded&&r.idle>=4&&!r.rest.some(Boolean)&&!cuts.length){
  r.q.fill(0);r.v.fill(0);r.peak=0;r.strain.fill(0)
 }
 if(!defer||cuts.length)moveBeam(sim,b,r,cuts.length);
 if(cuts.length&&tear(sim,b,r,cuts))return true;
}

// A collision may touch several sections in one tick. Keep one peak per
// striker, so two simultaneous blows can tear different parts of the beam.
// Full-size stock has a known sheet frame. Accumulate contacts in it
// without constructing a particle graph in the collision callback.
// Nonstandard masks and live damage always supply their own frame.
const stockFrame161={cloud:true,base:{cx:N/2,cy:N/2},width:N,start:0,vertical:false};
function impactFrame(b,sheet){
 const o=b.art;
 return !o.mesh&&!o.flex&&!o.relax&&!b.pocket&&!o.brittle&&!b.isStatic&&
  o.width===1&&o.height===1&&
  (b.label==='wood'||b.label==='iron'||b.label==='cube')?stockFrame161:beam(b,sheet)
}
function constrainHit(b,hit,pair,r=b.art.flex){
  const {parentA}=pair.collision;
  // With deep penetration SAT can return a fallback support at the remote
  // end of the beam. A load must stay inside the other part's projection.
  const axis=r.vertical?'y':'x';
  const otherPart=parentA===b?pair.collision.bodyB:pair.collision.bodyA;
  let min=Infinity,max=-Infinity;
  const vs=otherPart.vertices,co=Math.cos(b.angle),si=Math.sin(b.angle);
  for(let i=0;i<vs.length;i++){
   const v=vs[i],x=(v.x-b.position.x)*N/b.art.s,y=(v.y-b.position.y)*N/b.art.s;
   const u=r.vertical?co*y-si*x:co*x+si*y;
   min=Math.min(min,u);max=Math.max(max,u)
  }
  if(r.cloud&&!r.strip){
   const m=b.art.mesh||r.base;
   const offset=(r.vertical?m.cy:m.cx)-r.start;
   const a=Math.max(min,-offset),z=Math.min(max,r.width-offset);
   if(hit.p[axis]<a-.05||hit.p[axis]>z+.05)hit.p[axis]=(a+z)/2;
  }else if(hit.p[axis]<min-.05||hit.p[axis]>max+.05)hit.p[axis]=(min+max)/2;
}
function loadImpact(sim,b,other,pair){
 const {normal:n,parentA,supports,supportCount}=pair.collision;
 const dir=parentA===b?1:-1,nx=dir*n.x,ny=dir*n.y;
 const mass=1/(b.inverseMass+other.inverseMass);
 if(!Number.isFinite(mass))return;
 const label=other.label,soft=label==='slime'||label==='jelly'||label==='sponge'||label==='rubber';
 let peak=0,point=null;
 for(let j=0;j<supportCount;j++){
  const p=supports[j];
  const armA=(p.x-b.position.x)*ny-(p.y-b.position.y)*nx;
  const armB=(p.x-other.position.x)*ny-(p.y-other.position.y)*nx;
  const speed=(other.velocity.x-b.velocity.x)*nx+(other.velocity.y-b.velocity.y)*ny+
   other.angularVelocity*armB-b.angularVelocity*armA;
  if(speed<=0)continue;
  if(peak&&Math.abs(speed-peak)<peak*.035){
   point={x:(point.x+p.x)/2,y:(point.y+p.y)/2}
  }else if(speed>peak){peak=speed;point=p}
 }
 const units=mass/(sim.size**2*.0028);
 const heavy=b.label==='iron'&&!soft&&units>2.5;
 // Let effective mass grow sublinearly above the old cap. A finite
 // ceiling prevents huge or fixed objects injecting unbounded energy.
 const inertia=heavy?Math.min(5.5,2.5+Math.sqrt(units-2.5)*.84):Math.min(2.5,units);
 const energy=inertia*peak**2/sim.size*(soft?.12:1);
 const intensity=b.label==='iron'&&!soft?energy+.22*Math.max(0,energy-32):energy;
 if(!point||intensity<.24)return;
 // Resting contacts and gentle taps on solid blocks should stay rigid.
 if(Iron&&b.label==='iron'&&!b.art.flex&&!b.art.strikes&&(!b.art.mesh||Math.max(b.art.width,b.art.height)<2.2*Math.min(b.art.width,b.art.height))&&intensity<3.25/(1+2*(b.art.heat||0)))return;
 const co=Math.cos(b.angle),si=Math.sin(b.angle);
 const hit={p:local(b,point),x:co*nx+si*ny,y:co*ny-si*nx,intensity};
 const frame=impactFrame(b);
 if(frame){
  constrainHit(b,hit,pair,frame);
  // A free beam turns when struck off-centre. Include its rotational
  // inverse mass at contact. Matter scales polygon inertia by four.
  if(!sim.lab.nails(b).length){
   const arm=(hit.p.x*hit.y-hit.p.y*hit.x)*b.art.s/N;
   hit.intensity/=1+4*mass*arm*arm*b.inverseInertia
  }
  if(heavy||b.label==='iron'&&intensity>32){hit.heavy=true;hit.spinLoss=intensity-hit.intensity}
  const hits=b.art.strikes??=new Map();
  if(!(hits.get(other.id)?.intensity>=(hit.heavy?hit.intensity:intensity)))hits.set(other.id,hit)
 }else if(!(b.art.impact?.intensity>=intensity))b.art.impact=hit
}
// Move continuous strips of material along the load axis. A section ends
// at the first void, so a second wall across a gap does not bend with it.
function bendMetal(sim,b,m,force){
 const o=b.art,vertical=Math.abs(force.y)>=Math.abs(force.x);
 const sign=Math.sign(vertical?force.y:force.x);
 const along=vertical?stride:1,transverse=vertical?1:stride;
 const x=force.p.x+m.cx,y=force.p.y+m.cy;
 const start=nearCell(m,x,y);
 if(start==null)return false;
 const u0=vertical?X(start):Y(start);
 const v0=vertical?Y(start):X(start);
 function section(u,v){
  let i=u*transverse+v*along;
  if(!m.cells.has(i)){
   let j=1;
   while(j<=3&&!m.cells.has(i+j*along)&&!m.cells.has(i-j*along))j++;
   if(j>3)return;
   i+=m.cells.has(i+j*along)?j*along:-j*along
  }
  let a=i,z=i;
  while(m.cells.has(a-along))a-=along;
  while(m.cells.has(z+along))z+=along;
  return {a,z,mid:((a+z)/2-u*transverse)/along,size:1+(z-a)/along}
 }
 const center=section(u0,v0);
 const thickness=center.size/N;
 const temp=i=>o.temper?.get(i)??(o.temper?0:o.heat||0);
 const peak=temp(start);
 const load=force.intensity*(1+2.35*peak);
 const excess=load-(.36+1.72*thickness**1.5);
 if(excess<=0)return false;
 const depth=Math.min(13,2.4*Math.sqrt(excess)/(.32+thickness));
 const radius=Math.max(5,Math.min(26,depth*1.65+3));
 const pins=sim.lab.nails(b).map(j=>local(b,j.pointA)).map(q=>vertical?q.x+m.cx:q.y+m.cy);
 const sections=[];
 for(const side of [-1,1]){
  let v=center.mid;
  for(let j=side<0?0:1;j<radius;j++){
   const u=u0+side*j,line=section(u,Math.floor(v));
   if(!line)break;
   v=line.mid;
   let shift=depth*sq(1-sq(j/radius))*Math.min(1.13,Math.sqrt(center.size/line.size));
   const warmth=temp(sign>0?line.a:line.z);
   shift*=(1+1.5*warmth)/(1+1.5*peak);
   for(const pin of pins)shift*=Math.max(0,Math.min(1,(Math.abs(pin-u-.5)-1)/5));
   sections.push({...line,shift})
  }
 }
 // Limit the shear between neighbouring strips to prevent tearing thin foil.
 for(let pass=0;pass<4;pass++){
  const cells=new Set(m.cells);
  let moved=0;
  for(const {a,z,shift} of sections){
   const delta=sign*Math.round(shift*2**(-pass))*along;
   if(!delta)continue;
   moved++;
   for(let i=a;i<=z;i+=along)cells.delete(i);
   for(let i=a;i<=z;i+=along)cells.add(i+delta)
  }
  if(!moved)return false;
  if(cells.size!==m.cells.size||split(cells).length!==1)continue;
  if(o.temper){
   const heat=new Map(o.temper);
   for(const {a,z,shift} of sections){
    const delta=sign*Math.round(shift*2**(-pass))*along;
    if(!delta)continue;
    for(let i=a;i<=z;i+=along)heat.delete(i);
    for(let i=a;i<=z;i+=along)if(o.temper.has(i))heat.set(i+delta,o.temper.get(i))
   }
   o.temper=heat
  }
  const mass=b.mass;
  replace(sim,b,m,[cells],'deform');
  if(!b.isStatic){Body.setMass(b,mass);inertia(b)}
  if(peak>=.7)o.forged=true;
  o.nextImpact=sim.t+.16;o.custom=true;
  return true
 }
 return false
}
function impact(sim,b,other,speed,pair){
 const o=b.art;
 if(!o||o.brittle||b.isStatic||o.nextImpact>sim.t||o.relax||other.label==='balloon'||sim.grab?.parts.some(p=>p.b===b))return;
 if(b.label==='iron')return loadImpact(sim,b,other,pair);
 if(!deformable(b)||o.broken)return;
 if((b.label==='brick'||b.label==='wood')&&(other.label==='glass'||other.label==='spring'))return;
 const law=Fracture.laws[b.label],kind=b.label;
 const crush=(kind==='stone'||kind==='brick')&&(o.fractures||0)>=2;
 // Keep the terminal glass shatter, mineral pulverisation and small
 // fragments on their existing paths. A normal rebound on a stock
 // rubber block or sponge does not need a new collision hull.
 const rebound=(kind==='rubber'||kind==='sponge')&&!o.mesh&&!o.flex;
 const light=['slime','jelly','sponge','rubber'].includes(other.label);
 const transfer=other.isStatic?1:Math.min(1,2*other.mass/(b.mass+other.mass));
 const load=speed*Math.sqrt(transfer/sim.size)*(light?.38:1);
 const threshold=law.brittle?failureSpeed[kind]*.36:kind==='cube'?1.85:law.ductile?.34:.53;
 if(!crush&&load>=threshold*(o.fuelBase?Ash.resistance(b,pair):1)&&(!rebound||load>=2.1)){
  const p=strike(b,pair);
  if(coordinate&&kind==='wood'&&o.fuelBase&&Ash.route(sim,b,p,load))return true;
  const wood=kind==='wood'&&!o.flex;
  const axial=wood&&Math.abs(o.height>o.width?p.ny:p.nx)>.78;
  const sheet=wood&&(axial||!sim.lab.nails(b).length);
  const r=impactFrame(b,sheet);
  if(r){
   const mass=Math.min(2.5,1/(b.inverseMass+other.inverseMass)/(sim.size**2*.0028));
   constrainHit(b,{p},pair,r);
   const intensity=law.brittle?load*load:Math.max(load*.55,mass*speed*speed/sim.size*(light?.12:1));
   const hits=o.strikes??=new Map();
   if(!(hits.get(other.id)?.intensity>=intensity)){
    hits.set(other.id,{p,x:p.nx,y:p.ny,intensity,speed:load,heavy:mass>1.3})
   }
   return true
  }
 }
 if(!rebound&&(o.flex||o.strikes||load<threshold||crush))return;
 const profile=flexible[b.label];
 const hard=b.label==='ice'&&o.custom;
 if(!profile&&!hard)return;
 const intensity=speed/Math.sqrt(sim.size)*(other.isStatic?1:Math.min(1,Math.sqrt(2*other.mass/(other.mass+(b.isStatic?sim.size**2*.001:b.mass)))));
 if(intensity<(profile?.[0]??1.55)||o.impact?.intensity>=intensity)return;
 const c=pair.collision,pts=c.supports.slice(0,c.supportCount||1).filter(Boolean);
 if(!pts.length)return;
 const p={x:0,y:0};
 for(const q of pts){p.x+=q.x/pts.length;p.y+=q.y/pts.length}
 const sign=c.parentA===b?1:-1,co=Math.cos(b.angle),si=Math.sin(b.angle);
 const x=sign*(co*c.normal.x+si*c.normal.y),y=sign*(co*c.normal.y-si*c.normal.x);
 if(b.label==='rubber'||b.label==='sponge'){
  // Keep the contact hull stable while the skin compresses along the normal.
  const foam=b.label==='sponge',duration=profile[2];
  o.relax={elastic:true,at:sim.t+duration,duration,x,y,
   amount:Math.min(1,intensity*.67)*(foam?.34:.24),spread:foam?.28:.65};
  return
 }
 o.impact={p:local(b,p),x,y,intensity,profile,hard}
}
// Coordinates are attached to the material, independent of body rotation.
function strike(b,pair){
 const c=pair.collision,pts=c.supports.slice(0,c.supportCount||1).filter(Boolean);
 const point=pts.length?{x:0,y:0}:b.position;
 for(const v of pts){point.x+=v.x/pts.length;point.y+=v.y/pts.length}
 const dir=c.parentA===b?1:-1;
 const co=Math.cos(b.angle),si=Math.sin(b.angle);
 return {...local(b,point),nx:dir*(co*c.normal.x+si*c.normal.y),ny:dir*(co*c.normal.y-si*c.normal.x)}
}
function crack(b,hit,sheet){
 const m=b.art.mesh||stock(b),p={x:hit.x+m.cx,y:hit.y+m.cy};
 const vertical=Math.abs(hit.ny)>=Math.abs(hit.nx);
 const start=vertical?p.x:p.y,depth=vertical?p.y:p.x;
 const direction=Math.sign(vertical?hit.ny:hit.nx)||1;
 const width=vertical?m.right-m.left:m.bottom-m.top;
 const length=vertical?m.bottom-m.top:m.right-m.left;
 const center=vertical?m.cx:m.cy;
 const lean=(center-start)*.48+(Math.random()-.5)*Math.min(width*.32,length*.5);
 const points=[];
 let bias=0;
 for(let i=0;i<length+3;i++){
  let across=start+lean*i/length+(i?Math.sin(i*1.6)*.6+(Math.random()-.5)*1.45:0);
  if(sheet&&i){
   const last=points[i-1];
   const bend=Surface.rim(sheet,last.x,last.y,1.3,vertical?0:direction,vertical?direction:0,m.cells);
   bias=.62*bias+(vertical?-direction:direction)*bend;
   across+=bias
  }
  points.push(vertical?{x:across,y:depth+i*direction}:{x:depth+i*direction,y:across})
 }
 return {points,vertical,depth,direction}
}
// Two generations of fragments. A further hard impact pulverises each
// fragment independently. Sample the actual mask, including rotated shapes.
function crumble(sim,b,m){
 const s=sim.size,stone=b.label==='stone';
 const cells=[...m.cells],count=Math.max(2,Math.min(stone?320:42,Math.round(cells.length*(stone?.26:.12))));
 for(let i=0;i<count;i++){
  const id=cells[Math.floor((i+Math.random())*cells.length/count)];
  const p=world(b,X(id)+.5-m.cx,Y(id)+.5-m.cy);
  const vx=b.velocity.x*.34+s*(Math.random()-.5)*.064;
  const vy=b.velocity.y*.17-s*Math.random()*.055;
  if(stone)sim.grains.put(sim,'sand',p.x,p.y,vx,vy);
  else sim.particle(p.x,p.y,vx*52,vy*42,s*(.025+Math.random()*.055),.32+Math.random()*.26,'dust')
 }
 sim.remove(b)
}
function fracture(sim,b,hit){
 const d=sim.p2?.publishing?null:sim.profile?.detail161;
 if(!d)return fracture161(sim,b,hit);
 const prev=phase161(d,"breaks");
 try{return fracture161(sim,b,hit)}finally{phase161(d,prev)}
}
function fracture161(sim,b,hit){
 const o=b.art,k=b.label,m=o.mesh||stock(b);
 const stage=o.stage||0;
 if(sim.t<o.ready||sim.t<o.nextImpact||b.isStatic)return;
 // Area is expressed in material cells, so camera zoom never changes brittleness.
 const minArea=({coal:18,stone:40,brick:46})[k]||18;
 const mineral=k==='brick'||k==='stone';
 if(mineral&&((o.fractures||0)>=2||m.cells.size<minArea))return crumble(sim,b,m);
 if(m.cells.size<minArea)return;
 const q=world(b,hit.x,hit.y),s=sim.size;
 const rock=k==='stone'&&o.sheet&&Surface.commit(o.sheet,o.flex,Iron,Flex);
 const cut=crack(b,hit,rock),{points,vertical,depth,direction}=cut;
 const halves=[new Set(),new Set()];
 for(const i of m.cells){
  const u=X(i)+.5,v=Y(i)+.5;
  const j=Math.max(0,Math.min(points.length-1,Math.floor(((vertical?v:u)-depth)*direction)));
  const f=points[j];
  halves[(vertical?u-f.x:v-f.y)<0?0:1].add(i)
 }
 if(halves.some(g=>g.size<4)){
  if(mineral)crumble(sim,b,m);
  return
 }
 // A jagged second strike can cross a previous cut twice. Attach small
 // islands to the neighbouring face rather than spawning disconnected dust.
 const groups=halves.map(side=>split(side)[0]);
 if(groups[0].size+groups[1].size!==m.cells.size){
  const unseen=new Set(m.cells);
  for(const g of groups)for(const i of g)unseen.delete(i);
  while(unseen.size){
   const before=unseen.size;
   for(const i of unseen){
    const owner=groups.find(g=>neighbours.some(d=>g.has(i+d)));
    if(owner){owner.add(i);unseen.delete(i)}
   }
   if(unseen.size===before)break
  }
  if(unseen.size)groups.push(...split(unseen))
 }
 const axis=b.angle+(vertical?0:Math.PI/2),vx=Math.cos(axis),vy=Math.sin(axis);
 if(rock){
  const edge=points.map(p=>[p.x,p.y]);
  o.sheet=Surface.commit(rock,null,Iron,Flex,[edge]);delete o.flex
 }
 for(const part of replace(sim,b,m,groups,'edit')){
  const art=part.art;
  if(rock)art.torn=true;
  art.fractures=(art.fractures||0)+1;art.nextImpact=art.ready=sim.t+.25;
  if(k!=='coal')art.stage=stage+1;
  if(sim.lab.nails(part).length)continue;
  const sign=(vertical?art.mesh.cx-m.cx:art.mesh.cy-m.cy)<0?-1:1;
  const push=sign*s*.029;
  Body.setVelocity(part,{x:part.velocity.x*.74+vx*push,y:part.velocity.y*.74+vy*push});
  Body.setAngularVelocity(part,part.angularVelocity*.5+sign*.043)
 }
 for(let i=0;i<6;i++)sim.particle(q.x,q.y,(Math.random()-.5)*s*4,-Math.random()*s*2,s*.046,.38,'dust')
}
// Moisture and heat live in the same integer coordinates as the shape mask.
// A stock block needs only one immutable mask, even under a continuous stream.
const fuelMasks=new WeakMap();
function fuelMask(b){
 if(b.art.mesh)return b.art.mesh;
 let m=fuelMasks.get(b);
 if(!m){m=stock(b);fuelMasks.set(b,m)}
 return m
}
function nearCell(m,x,y){
 const u=Math.floor(x),v=Math.floor(y);
 if(m.cells.has(key(u,v)))return key(u,v);
 // Contact points may be just outside a rounded edge or in a gap.
 let best=Infinity,cell;
 for(let r=1;r<=6;r++){
  for(let i=-r;i<=r;i++)for(let j=-r;j<=r;j++){
   if(Math.max(Math.abs(i),Math.abs(j))!==r)continue;
   const k=key(u+i,v+j);
   if(!m.cells.has(k))continue;
   const d=sq(u+i+.5-x)+sq(v+j+.5-y);
   if(d<best){best=d;cell=k}
  }
  if(best<r*r)break
 }
 return cell
}
function steam(sim,b,m,i){
 const o=b.art;
 if(o.steamAt>sim.t)return;
 o.steamAt=sim.t+.095;
 const p=world(b,X(i)+.5-m.cx,Y(i)+.5-m.cy);
 sim.particle(p.x,p.y,(Math.random()-.5)*o.s,-o.s*.88,o.s*.11,.48,'steam')
}
// Burn fraction and temperature have independent lifetimes. Spent cells
// use their charred timestamp as the terminal state, including cold ash.
function combineField(name,a,b){
 return b==null?a:Math.max(a,b)
}
function noise(i,seed){
 let v=i^Math.imul(seed,0x9e3779b1);
 v=Math.imul(v^(v>>>16),0x7feb352d);v=Math.imul(v^(v>>>15),0x846ca68b);
 return ((v^(v>>>16))>>>0)/4294967296
}
// Quenched fuel stores the fraction already consumed, never live heat.
// Fully spent fuel stays in charred and is the only source of loose ash.
function fuelLife(o){
 return Ash.lifetime(o)
}
function quench(o,i){
 writable(o,'embers');
 const age=o.embers?.get(i);
 if(age==null)return false;
 if(age>0&&!o.charred?.has(i)){
  const q=o.quenched??=new Map();
  q.set(i,Math.max(q.get(i)||0,Math.min(1,age/fuelLife(o))))
 }
 o.embers.delete(i);
 return true
}
function resumeBurn(o,i){
 const used=o.quenched?.get(i);
 if(!used)return 0;
 o.quenched.delete(i);
 return Math.round(used*fuelLife(o))
}
// Compression or merging can map multiple source cells onto one target.
function reconcileBurn(o){
 writable(o,'embers');
 if(o.embers?.size){
  for(const i of o.embers.keys()){
   if(o.charred?.has(i))o.embers.delete(i);
   else if(o.damp?.has(i))quench(o,i);
   else if(o.quenched?.has(i))o.embers.set(i,Math.max(o.embers.get(i),resumeBurn(o,i)))
  }
  o.fire=!!(o.charring||o.embers.size);
  o.edgeSources=null
 }
 if(o.quenched?.size&&o.charred?.size)for(const i of o.quenched.keys()){
  if(o.charred.has(i))o.quenched.delete(i)
 }
}
function damageAt(o,i){
 return o.charred?.has(i)?1:o.quenched?.get(i)??(o.embers?.get(i)||0)/fuelLife(o)
}
function wetFuel(sim,b,point,fromIce=false){
 writable(b.art,'charred');
 const o=b.art,m=fuelMask(b),q=local(b,point);
 const x=Math.floor(m.cx+q.x),y=Math.floor(m.cy+q.y);
 // Several pressure passes can report the same splash. Treat each small
 // contact patch once per 50 ms; a drop cannot cool a distant tip.
 const stamp=Math.floor(sim.t*20);
 if(o.wetFrame!==stamp){o.wetFrame=stamp;(o.splashes??=new Set()).clear()}
 const patch=key(Math.floor(x/3),Math.floor(y/3));
 if(o.splashes.has(patch))return;
 o.splashes.add(patch);
 const wet=o.damp??=new Map();
 for(let u=-5;u<=5;u++)for(let v=-5;v<=5;v++){
  const r2=u*u+v*v;if(r2>27)continue;
  const i=key(x+u,y+v);
  if(!m.cells.has(i))continue;
  wet.set(i,Math.max(wet.get(i)||0,1-r2*.019));
  if(o.charred?.has(i)){
   const cold=sim.t-Ash.config.glow-.01;
   if(o.charred.get(i)>cold){
    o.charred.set(i,cold);
    steam(sim,b,m,i)
   }
  }
  if(quench(o,i)){
   o.wicking=sim.t+.65;
   if(fromIce&&b.label==='wood')sim.earn('snowman');
   o.edgeSources=null;steam(sim,b,m,i)}
  o.front?.delete(i)
 }
 if(o.spots)for(const p of o.spots)if(wet.has(p.i)){
  if(p.heat>.12)steam(sim,b,m,p.i);
  p.input=p.heat=p.hold=0
 }
 if(o.charring&&o.focus&&sq(q.x-o.focus.x)+sq(q.y-o.focus.y)<28)o.charring=false;
 if(!o.charring&&!o.embers?.size){
  o.fire=false;o.front=null;
  if(!o.spots?.some(p=>p.heat)){o.heat=0;o.focus=null}
 }
}
// Merge neighbouring flame particles into independent local hot spots.
// Heater input is capped per step, so an intense stream still takes time.
function warmFuel(b,point,amount,cap=1,hold=0){
 const o=b.art;
 if(o.charring||o.brittle)return;
 const m=fuelMask(b),q=local(b,point),x=q.x+m.cx,y=q.y+m.cy;
 const spots=o.spots??=[];
 let spot,dist=42;
 for(const p of spots){
  const d=sq(X(p.i)+.5-x)+sq(Y(p.i)+.5-y);
  if(d<dist){dist=d;spot=p}
 }
 if(!spot){
  if(spots.length>=48)return;
  const i=nearCell(m,x,y);
  if(i==null||o.embers?.has(i)||o.charred?.has(i))return;
  spot={i,heat:0,input:0,hold:0};spots.push(spot)
 }
 spot.input=Math.max(spot.input,Math.min(cap,spot.input+amount));
 spot.hold=Math.max(spot.hold,hold);return spot
}
function heatFuel(sim,b){
 const o=b.art,wet=o.damp;
 if(!o.spots?.length&&!wet?.size&&!o.fire&&!o.heat)return;
 const m=fuelMask(b),coal=b.label==='coal';
 // Moisture wicks through connected burning pores. Spend a finite
 // moisture budget per crossing, never bridge a slot or soak a dry end.
 if(o.wicking>sim.t&&wet?.size&&o.embers?.size){
  const next=[];
  for(const id of o.embers.keys()){
   let w=0;
   for(const d of neighbours)w=Math.max(w,wet.get(id+d)||0);
   if(w>Ash.config.wick+.09)next.push(id,w-Ash.config.wick)
  }
  for(let k=0;k<next.length;k+=2){
   const id=next[k];quench(o,id);wet.set(id,next[k+1]);o.front?.delete(id);
   if(!k)steam(sim,b,m,id)
  }
  if(!o.embers.size){o.fire=false;o.front=o.edgeSources=null;o.heat=0;o.focus=null}
 }
 let peak=0,kept=0;
 // Stagger passive evaporation across bodies. Direct heat dries the
 // contact immediately; dormant wet surfaces only need ten updates a second.
 if(wet?.size&&(Math.round(sim.t*60)+b.id)%6===0){
  for(const [i,w] of wet){
   const left=w-6*(o.wicking>sim.t?.0008:coal?.008:.0017);
   if(left<=0)wet.delete(i);else wet.set(i,left)
  }
 }
 if(o.spots)for(const p of o.spots){
  const i=p.i;
  if(!m.cells.has(i)||o.embers?.has(i)||o.charred?.has(i))continue;
  const energy=Math.max(p.input,p.hold>0?.76:0);
  p.input=0;p.hold=Math.max(0,p.hold-1/60);
  if(wet?.has(i)){
   // Latent heat is spent on drying before ignition is possible.
   p.heat=0;
   if(energy>.04){
    steam(sim,b,m,i);
    for(let dx=-3;dx<=3;dx++)for(let dy=-3;dy<=3;dy++){
     const j=i+key(dx,dy),w=wet.get(j);if(!w)continue;
     const left=w-energy*(coal?.024:.009)/(1+.19*(dx*dx+dy*dy));
     if(left<=0)wet.delete(j);else wet.set(j,left)
    }
   }
  }else p.heat=Math.max(0,p.heat+(energy?energy*(coal?Ash.config.coalIgnition:Ash.config.ignition):-.19)/60);
  if(p.heat>=.62&&!o.charring){
   o.focus={x:X(i)+.5-m.cx,y:Y(i)+.5-m.cy};
   if(!o.fire)sim.ignite(b);
   else if(o.embers){writable(o,'embers');o.embers.set(i,resumeBurn(o,i));o.edgeSources=null}
   if(o.fire&&p.conducted>=sim.t-.05)sim.earn('telephone');

   continue
  }
  if(p.heat>peak){peak=p.heat;o.focus={x:X(i)+.5-m.cx,y:Y(i)+.5-m.cy}}
  if(p.heat||energy)o.spots[kept++]=p
 }
 if(o.spots)o.spots.length=kept;
 o.heat=o.fire?1:peak;
 if(!o.fire&&!peak)o.focus=null
}
function kindle(b){
 const o=b.art,m=fuelMask(b),q=o.focus||{x:0,y:0};
 const seed=nearCell(m,q.x+m.cx,q.y+m.cy)??m.cells.values().next().value;
 if(o.damp?.has(seed)||o.charred?.has(seed)){o.fire=false;return}
 // A firebreak must be wet before ignition, between a lit and a dry end.
 o.breakLine=null;
 if(o.kind==='wood'&&o.damp?.size&&Math.max(o.width,o.height)>=1.7){
  const horizontal=o.width>=o.height;
  const axis=horizontal?X:Y,lo=horizontal?m.left:m.top,hi=horizontal?m.right:m.bottom;
  const side=Math.sign((lo+hi)/2-axis(seed));
  const band=new Set();
  for(const i of o.damp.keys())if(axis(i)>lo+.22*(hi-lo)&&axis(i)<hi-.22*(hi-lo)&&side*(axis(i)-axis(seed))>2)band.add(i);
  if(band.size>=4){
   let far=-Infinity;
   for(const i of band)far=Math.max(far,axis(i)*side);
   o.breakLine={horizontal,side,band,far,end:side>0?hi-1:lo,steps:0}
  }
 }
 o.embers=new Map([[seed,resumeBurn(o,seed)]]);o.edgeSources=null;o.front=null;o.burnWait=0;o.ashRemainder=0
}
// Each frontier cell gets a single temperature-weighted trial per burn
// step. Orthogonal bridges prevent diagonal jumps across air gaps.
const spreadDirs=[...neighbours,stride+1,stride-1,1-stride,-1-stride];
// Once every site is burning the frontier is empty. Age the same Map
// in insertion order, collecting mass, emitters and surface samples in
// one pass. Water, edits and the last cooling cells use the general path.
// Burn, radiation and smoulder consume one body synchronously. A second
// spread pass must not overwrite the primary pass's list of live sites.
// Packed cell keys may be negative or wider than a signed 32-bit integer.
function burnScratch(sim,n){
 const a=sim.burnScratch??={spent:[],weights:new Float64Array(8),point:{x:0,y:0}};
 if(!sim.burnSites||sim.burnSites.length<n)sim.burnSites=new Float64Array(2**Math.ceil(Math.log2(Math.max(32,n))));
 a.active=sim.burnSites;a.count=a.spent.length=0;
 a.full=false;a.used=a.smoke=a.flake=undefined;
 return a
}
function fullFire(sim,b,m,life){
 const o=b.art,embers=o.embers,c=Ash.config,step=Ash.fuelStep(sim,b);
 const sample=burnScratch(sim,embers.size),{active,spent}=sample;
 let used=0,smoke,flake;
 embers.forEach((age,i)=>{
  const next=age+step;
  if(next/(life+1)>=c.brittleAt){spent.push(i);return}
  embers.set(i,next);
  if(age>1&&age<life-2)active[sample.count++]=i;
  const t=next/life;
  used+=c.partialLoss*Math.min(1,t);
  if(smoke==null&&t>=c.stages[1]&&t<c.stages[2])smoke=i;
  if(flake==null&&t>=c.stages[3]&&neighbours.some(d=>!m.cells.has(i+d)))flake=i
 });
 for(const i of spent)embers.delete(i);
 o.fire=embers.size>0;
 // Preserve floating-point accumulation order when a site burns out.
 if(!spent.length)sample.used=used;
 sample.smoke=smoke;sample.flake=flake;sample.full=true;
 return sample
}
function advanceFire(sim,b,m,life,interval,ageFuel=true){
 const o=b.art,embers=o.embers,sample=ageFuel?burnScratch(sim,embers.size):sim.burnScratch;
 const {active,spent,weights}=sample,front=new Map(),edges=new Set();
 const step=ageFuel?Ash.fuelStep(sim,b):0;
 const g=sim.engine.gravity,len=Math.hypot(g.x,g.y)||1;
 const gx=(g.x*Math.cos(b.angle)+g.y*Math.sin(b.angle))/len;
 const gy=(g.y*Math.cos(b.angle)-g.x*Math.sin(b.angle))/len;
 for(let n=0;n<8;n++){
  const d=spreadDirs[n],x=X(d),y=Y(d),diag=x&&y;
  weights[n]=(diag?.54:1)*(1-.24*(gx*x+gy*y)*(diag?.707:1))
 }
 // Extra ignition passes do not age fuel. Visit only the previous
 // frontier, including newborn sites in the original Map insertion order.
 const fringe=!ageFuel&&o.edgeSources;
 for(const i of fringe||embers.keys()){
  const age=embers.get(i);
  if(!m.cells.has(i)){embers.delete(i);continue}
  if(ageFuel&&(age+step)/(life+1)>=Ash.config.brittleAt){spent.push(i);continue}
  if(ageFuel)embers.set(i,age+step);
  if(ageFuel&&age>1&&age<life-2)active[sample.count++]=i;
  // Enclosed embers keep ageing, but cannot spread. Reopen the edge
  // when a splash extinguishes a neighbour or the player adds material.
  if(age&&o.edgeSources&&!o.edgeSources.has(i))continue;
  const energy=Math.min(1,.52+age*.18,(life-age)*.29);
  let edge=false;
  for(let n=0;n<8;n++){
   const d=spreadDirs[n],j=i+d;
   if(embers.has(j)||o.charred?.has(j)||!m.cells.has(j))continue;
   if(n>=4&&!m.cells.has(i+X(d))&&!m.cells.has(i+Y(d)*stride))continue;
   edge=true;
   front.set(j,(front.get(j)||0)+weights[n]*energy)
  }
  if(edge)edges.add(i)
 }
 // Only mutate the membership once every hot neighbour has contributed.
 // A newly lit cell must wait one full tick before it can spread again.
 if(ageFuel)for(const i of spent)embers.delete(i);
 // Include preheating from a flame or a hot plate at the advancing edge.
 if(o.spots)for(const p of o.spots){
  if(p.heat>0&&front.has(p.i))front.set(p.i,front.get(p.i)+p.heat)
 }
 let blocked=false;
 for(const [j,flux] of front){
  const w=o.damp?.get(j);
  if(w){
   if(o.breakLine?.band.has(j))blocked=true;
   const left=w-interval*(o.wicking>sim.t?.028:.19)*Math.min(2,flux);
   if(left<.01)o.damp.delete(j);else o.damp.set(j,left);
   if(ageFuel&&flux>.75)steam(sim,b,m,j);
   front.delete(j);continue
  }
  const heat=Math.min(1,(o.front?.get(j)||0)*.84+flux*Ash.config.spread);
  const chance=heat*(.55+.45*heat);
  if(noise(j,(o.sheet?.source.seed??o.fireSource)+(o.burnRevision||0))<chance){
   const age=resumeBurn(o,j);
   embers.set(j,age);edges.add(j);
   front.delete(j)
  }
  else front.set(j,heat)
 }
 if(ageFuel&&o.breakLine){
  const line=o.breakLine,axis=line.horizontal?X:Y;
  line.steps=blocked?line.steps+1:0;
  if(line.steps>=9){
   if(![...embers.keys()].some(i=>axis(i)*line.side>line.far)&&
      [...m.cells].some(i=>axis(i)===line.end))sim.earn('firebreak');
   o.breakLine=null
  }
 }
 o.edgeSources=edges;o.front=front;o.fire=embers.size>0;
 return sample
}
// Combustion, deformation and the crack graph share material coordinates.
// Only numbers and Maps on art are persistent. Transient draw caches are weak.
const Ash=(()=>{
 const config={
  // Fuel ages at 30 Hz. Calibrated against v135 ignition-to-last-ember
  // times, including the initial spread that still runs at full speed.
  woodLife:960,coalLife:1300,woodInterval:2/60,coalInterval:2/60,
  ignition:3.08,coalIgnition:1.55,spread:.55,wick:.014,
  stages:[0,.15,.45,.75,.95,1],partialLoss:.82,brittleAt:.95,smokeRate:.55,flakeRate:.23,
  localSoftening:.88,sectionLoss:.94,crackAt:.14,openAt:.34,lastCut:.92,splitDelay:.088,
  // Projected area in standard cube units. Only detached chips burn
  // faster. Keep the material's common age scale across cuts and edits.
  crackSeconds:.80,fastArea:.15,autoArea:.105,chipRate:12,ashDelay:3.2,ashJitter:1.4,ashFade:.95,chipShock:1.32,
  largeArea:3,spentFraction:.98,
  shock:4.7,shatter:8.6,crush:1.42,
  burnout:1, residualStrength:.045, density:.19, restitution:.08,
  glow:3.2,
  // Diameters at a 60 px world unit. Only the fine residue enters PBD.
  sizes:[[4,9],[2,5],[1,2.7],[.9,2.3],[4,9]],
  rates:[.028,.065,.092,.029], ashFraction:.055,
  scatter:1, drag:[.012,.086,.056,.032,.031], gravity:[.21,.026,-.017,-.047,-.021], swirl:.046, dustLife:[.55,1.82]
 };
 const sat=x=>Math.max(0,Math.min(1,x));
 const rand=(a,b)=>a+(b-a)*Math.random();
 function lifetime(o){
  return Math.max(3,Math.round((o.kind==='coal'?config.coalLife:config.woodLife)*config.burnout))
 }
 function chipArea(sim,b){
  const o=b.art;
  return o.charPiece||o.torn||o.chipAge!=null?b.area/sq(sim.size):Infinity
 }
 function fuelStep(sim,b){
  const area=chipArea(sim,b);
  if(area>=config.fastArea)return 1;
  return 1+(config.chipRate-1)*sat(1.5*(1-area/config.fastArea))
 }
 function properties(b,m,loss){
  const o=b.art,base=b._original||b;
  if(!o.fuelBase)o.fuelBase={density:base.density,bounce:base.restitution};
  let used=loss??(o.charred?.size||0);
  const life=fuelLife(o);
  if(loss==null&&o.embers)for(const age of o.embers.values())used+=config.partialLoss*sat(age/life);
  if(o.quenched)for(const fraction of o.quenched.values())used+=config.partialLoss*fraction;
  const f=sat(used/m.cells.size),density=o.fuelBase.density*(1-(1-config.density)*f);
  o.strength=1-(1-config.residualStrength)*f;
  o.brittle=!!o.charred?.size&&o.charred.size===m.cells.size;
  if(base===b)Body.setDensity(b,density);
  else{
   const ratio=density/base.density;
   base.density=density;base.mass*=ratio;base.inertia*=ratio;
   base.inverseMass=1/base.mass;base.inverseInertia=1/base.inertia
  }
  base.restitution=o.fuelBase.bounce*(1-(1-config.restitution)*f);
  if(o.brittle){o.fracturing=o.impact=o.relax=null;delete o.chipAge;delete o.fade}
 }
 function spent(sim,b,m,ids,loss){
  const o=b.art;
  if(ids.length||ids.size){
   writable(o,'charred');
   const map=o.charred??=new Map();
   for(const i of ids){
    o.quenched?.delete(i);
    if(!map.has(i))map.set(i,sim.t)
   }
   o.lastGlow=sim.t;
   delete o.chipAge;delete o.fade
  }
  o.burnRevision=(o.burnRevision||0)+1;
  if(o.flex&&o.flex.loaded)o.flex.idle=0;
  properties(b,m,loss);
  if(!o.fire){o.heat=0;o.focus=null;o.front=o.edgeSources=null}
 }
 // Map the irreversible burn field onto the existing mechanical samples.
 // Thin sections integrate across both faces. Sheets use only the local
 // neighbourhood of each sample. Rest coordinates move with the grain.
 function weaken(b,r){
  const o=b.art,c=r.cloud;
  if(!o.quenched?.size&&!o.embers?.size&&!o.charred?.size){c.hot.fill(0);c.loss=null;return}
  if(c.loss&&r.strip&&c.burnRevision===o.burnRevision)return;
  c.burnRevision=o.burnRevision;
  c.loss??=new Float32Array(c.n);
  const m=o.mesh||r.base;
  for(let k=0;k<c.n;k++){
   let f=0;
   if(r.strip){
    const from=Math.max(0,Math.floor(c.x[k]-c.step*.55)),to=Math.min(r.width,Math.ceil(c.x[k]+c.step*.55));
    for(let u=from;u<to;u++){
     const x=r.start+u,off=r.offset[u];
     let sum=0;
     for(let v=r.lo[u]+off;v<r.hi[u]+off;v++)sum+=damageAt(o,r.vertical?key(v,x):key(x,v));
     const w=1-.33*Math.min(1,Math.abs(u+.5-c.x[k])/c.step);
     f=Math.max(f,w*sum/Math.max(1,r.hi[u]-r.lo[u]))
    }
   }else{
    const u=Math.floor(c.x[k]+r.start+c.dx[k]),v=Math.floor(c.y[k]+c.dy[k]);
    const cell=nearCell(m,r.vertical?v:u,r.vertical?u:v);
    if(cell!=null){
     f=damageAt(o,cell);
     for(const d of neighbours)f=Math.max(f,.62*damageAt(o,cell+d))
    }
   }
   c.loss[k]=config.sectionLoss*f;
   c.hot[k]=f*config.localSoftening/.38
  }
 }
 // Remote scorching leaves the contact threshold of sound timber intact.
 function incoming(sim,pair,speed,ra,rb){
  const c=pair.collision,{parentA:a,parentB:b,normal:n}=c;
  let peak=0;
  const g=sim.grab||sim.finalSweep;
  for(let i=0;i<c.supportCount;i++){
   const p=c.supports[i];
   const rate=(o,r)=>{
    if(o.isStatic)return 0;
    const spin=((p.x-o.position.x)*n.y-(p.y-o.position.y)*n.x)*o.angularVelocity*r;
    const v=(o.velocity.x*n.x+o.velocity.y*n.y)*r;
    if(!g?.members.has(o))return v+spin;
    // A held body's constraint lag can be large on a stalled pointer.
    const d=g.pending?g.vx*n.x+g.vy*n.y:0;
    return Math.sign(d)*Math.min(Math.max(0,Math.sign(d)*v),Math.abs(d),sim.size*.25)
   };
   peak=Math.max(peak,rate(b,rb)-rate(a,ra))
  }
  return peak
 }
 // Only the root seam is currently load bearing. Children receive the
 // same local crack plan on separation, never a speculative second cut.
 function route(sim,b,p,load){
  const o=b.art,m=fuelMask(b),x=p.x+m.cx,y=p.y+m.cy;
  const loss=damageAt(o,nearCell(m,x,y));
  if(loss<config.crackAt||o.flex?.pulse||o.strikes?.size)return false;
  const a=o.carbon||prepare(sim,b,m);
  let node=a.node;
  if(!node){
   if(m.cells.size<16)return false;
   node=secondary(b,m,a);
   if(!node)return false
  }
  let d2=Infinity;
  for(const [u,v] of node.seams){
   const dx=v[0]-u[0],dy=v[1]-u[1];
   const k=sat(((x-u[0])*dx+(y-u[1])*dy)/(dx*dx+dy*dy||1));
   d2=Math.min(d2,sq(x-u[0]-k*dx)+sq(y-u[1]-k*dy))
  }
  const span=Math.sqrt(m.cells.size),reach=Math.max(4,span*.82);
  // Nonlocal stress decays continuously along a weak section.
  const impulse=load*load*(.23+loss*.74)/(1+Math.sqrt(d2)/reach);
  if(!a.blow||a.blow.impulse<impulse)a.blow={node,impulse};
  return true
 }
 function resistance(b,pair){
  const o=b.art,p=pair.collision.supports[0];
  if(!p)return o.strength;
  const m=fuelMask(b),v=local(b,p);
  const i=nearCell(m,v.x+m.cx,v.y+m.cy);
  return Math.max(.25,1-damageAt(o,i)*(1-config.residualStrength))
 }
 // 0 charcoal, 1 airborne flakes, 2 dust, 3 sparks, 4 smoke. The free list only
 // holds scalar records, never references to bodies, canvases or contacts.
 function emit(sim,k,x,y,vx,vy,scale=1,tag){

  const a=sim.ashPool.pop()||{},u=sim.size/60;
  a.k=k;a.x=x;a.y=y;a.vx=vx;a.vy=vy;
  const pick=tag==null?rand:(lo,hi)=>lo+(hi-lo)*noise(tag++,39);
  a.r=pick(...config.sizes[k])*u*.5*scale;
  a.angle=pick(0,6.28);a.spin=pick(-.16,.16)*(k===1?.34:1);a.phase=pick(0,6.28);
  a.life=a.total=k===2?pick(...config.dustLife):k===3?pick(.32,.86):k===4?pick(.72,1.26):k?pick(1.05,2.1):pick(.42,.91);
  a.shade=Math.floor(pick(0,4));
  sim.ashFx.push(a)
 }
 // A sparse local state: cold, untouched sites cost no storage. Ignition
 // and cooling may change without rolling back irreversible fuel loss.
 function state(b,i,t){
  const o=b.art,burnProgress=damageAt(o,i),ignition=!!o.embers?.has(i);
  const moisture=o.damp?.get(i)||0;
  const glow=moisture?0:sat(1-(t-(o.charred?.get(i)??-Infinity))/config.glow);
  const temperature=ignition?1:Math.max(glow*.52,o.front?.get(i)||0,o.spots?.find(s=>s.i===i)?.heat||0);
  return {temperature,ignition,burnProgress,moisture,integrity:1-(1-config.residualStrength)*burnProgress,glow}
 }
 // Bipartition the actual boundary, including inner loops. Every crossing
 // belongs to both children. Sorted pairs delimit solid spans, not voids.
 // Refuse cuts producing a disconnected child and try another line.
 function bisect(loops,nx,ny,d){
  const sides=[new Map(),new Map()],cross=[],seams=[];
  for(const path of loops){
   let a=path.at(-1),u=a[0]*nx+a[1]*ny-d;
   for(const b of path){
    const v=b[0]*nx+b[1]*ny-d;
    if(Math.abs(v)<1e-6)return;
    const side=+(u>0);
    if(u*v<0){
     const f=u/(u-v),p=[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];
     sides[side].set(a,p);sides[1-side].set(p,b);cross.push(p)
    }else sides[side].set(a,b);
    a=b;u=v
   }
  }
  if(!cross.length||cross.length%2)return;
  cross.sort((p,q)=>(p[1]-q[1])*nx-(p[0]-q[0])*ny);
  for(let i=0;i<cross.length;i+=2){
   const a=cross[i],b=cross[i+1];
   if(Math.hypot(a[0]-b[0],a[1]-b[1])<.44)return;
   seams.push([a,b]);
   for(const next of sides){
    if(next.has(a)===next.has(b))return;
    if(next.has(a))next.set(b,a);else next.set(a,b)
   }
  }
  const halves=[];
  for(const next of sides){
   const paths=[];let total=0,positive=0,negative=0;
   for(const start of next.keys()){
    let p=start,sum=0;
    const ring=[];
    do{
     const q=next.get(p);if(!q)return;
     sum+=p[0]*q[1]-p[1]*q[0];ring.push(p);next.delete(p);p=q
    }while(p!==start);
    if(Math.abs(sum)<.001)return;
    total+=sum;sum>0?positive++:negative++;paths.push(ring)
   }
   if((total>0?positive:negative)!==1)return;
   halves.push(paths)
  }
  return {halves,seams}
 }
 function skin(b,m){
  if(m.faces||m.loops||m.rim)return m.faces||m.loops||[m.rim];
  if(!b.art.mesh)return [b.vertices.map(v=>{
   const p=local(b,v);return [p.x+m.cx,p.y+m.cy]
  })];
  if(m.primitive==='rectangle')return [[[m.left,m.top],[m.right,m.top],[m.right,m.bottom],[m.left,m.bottom]]];
  return ironPaths({base:m,width:Math.max(m.right-m.left,m.bottom-m.top),start:0,vertical:false},.26)
 }
 // Internal nodes are load-bearing bonds between connected subtrees.
 // No collision geometry is allocated until a bond is actually severed.
 function plan(paths,count,seed,start=config.crackAt){
  if(count<2)return null;
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(const loop of paths)for(const [x,y] of loop){
   left=Math.min(x,left);right=Math.max(x,right);top=Math.min(y,top);bottom=Math.max(y,bottom)
  }
  const area=contourArea(paths);
  if(area<14)return null;
  const w=right-left,h=bottom-top;
  for(let k=0;k<14;k++){
   const a=(h>w?Math.PI/2:0)+(noise(seed,k+1)-.5)*(k<7?1.52:3.14);
   const nx=Math.cos(a),ny=Math.sin(a);
   const d=(left+w*.5)*nx+(top+h*.5)*ny+(noise(seed,31+k)-.5)*.37*(Math.abs(nx)*w+Math.abs(ny)*h);
   const cut=bisect(paths,nx,ny,d);
   if(!cut)continue;
   const f=contourArea(cut.halves[0])/area;
   if(Math.min(f,1-f)<Math.max(.16,6/area))continue;
   const n=Math.max(1,Math.min(count-1,Math.round(count*f)));
   // Each new seam starts growing as its parent opens. Reserve some
   // of the remaining fuel for deeper cuts, even on an asymmetric board.
   const jitter=noise(seed,97);
   const at=start===config.crackAt?config.openAt+.065*jitter:
    start+(config.lastCut-start)*(.61+.38*jitter)/Math.log2(count);
   return {count,nx,ny,d,seams:cut.seams,start,at,
    children:[plan(cut.halves[0],n,seed*33+17|0,at),plan(cut.halves[1],count-n,seed*33+51|0,at)]}
  }
  return null
 }
 function prepare(sim,b,m){
  const o=b.art,seed=(o.sheet?.source.seed??o.fireSource??b.id)|0;
  const span=Math.max(m.right-m.left,m.bottom-m.top);
  // Characteristic seam spacing grows with stock size. Unbounded
  // with length and area, independent of all other bodies and FPS.
  const extent=span*.133+Math.sqrt(m.cells.size)*(.31+noise(seed,74)*.115);
  const count=Math.max(1,Math.round(Math.min(extent,3.8*Math.sqrt(extent))));
  const node=plan(skin(b,m),count,seed);
  return o.carbon={node,seed,after:sim.t+.07,score:0,revision:-1}
 }
 // The fracture front crosses a seam at the old, short timescale.
 // Its opening still waits for the local loss of strength. Tie the
 // front to fuel age so dousing, pausing and undo freeze it in place.
 function trace(o,node=o.carbon.node,score=o.carbon.score){
  const dt=o.kind==='coal'?config.coalInterval:config.woodInterval;
  const run=Math.min(node.at-node.start,config.crackSeconds/(dt*lifetime(o)));
  return sat((score-node.start)/run+(node.start===config.crackAt?0:.22))
 }
 function cracks(c,b,m){
  const o=b.art,{node}=o.carbon,fade=trace(o);
  if(!fade)return;
  c.save();c.lineJoin='round';c.lineCap='round';c.globalAlpha*=Math.min(1,fade*2);
  c.beginPath();
  const draw=(seam,f)=>{
   for(const [p,q] of seam.seams){
    const x=p[0]-m.cx,y=p[1]-m.cy;
    c.moveTo(x,y);c.lineTo(x+(q[0]-p[0])*f,y+(q[1]-p[1])*f)
   }
  };
  draw(node,fade);
  // Preview only the leading tip of the next seam as its parent
  // separates. The detached piece resumes from the same material point.
  if(fade===1)for(const child of node.children)if(child){
   const f=trace(o,child);
   if(f>0)draw(child,f)
  }
  c.lineWidth=.11+fade*.52;c.strokeStyle='#ff793c87';c.stroke();
  c.lineWidth=.085+fade*.32;c.strokeStyle='#19151c';c.stroke();c.restore()
 }
 // Several convex supports and substeps can ask for the same seam.
 // Reuse even a failed plan. A new mask or a deformed sheet must miss.
 const fallback=new WeakMap(),prepared=new WeakMap();
 function secondary(b,m,a){
  if(tuning.undo2||b.art.flex||!b.art.mesh)return plan(skin(b,m),2,a.seed+29);
  let p=fallback.get(m);
  if(!p||p.seed!==a.seed){
   p={seed:a.seed,node:plan(skin(b,m),2,a.seed+29)};
   fallback.set(m,p)
  }
  return p.node
 }
 // Stable, ordered material partition. Fuel age and wetness remain live
 // until the instant of fracture. Never clone the sheet or reserve IDs.
 function cutCells149(m,node,meshes){
  const {nx,ny,d}=node;
  const sets=[new Set(),new Set()];
  for(const z of meshes){z.left=z.top=Infinity;z.right=z.bottom=-Infinity}
  for(const id of m.cells){
   const y=Y(id),x=id-y*stride,j=+((x+.5)*nx+(y+.5)*ny>d),z=meshes[j];
   sets[j].add(id);
   if(x<z.left)z.left=x;if(x>=z.right)z.right=x+1;
   if(y<z.top)z.top=y;if(y>=z.bottom)z.bottom=y+1
  }
  if(!sets[0].size||!sets[1].size)return null;
  meshes[0].cells=sets[0];meshes[1].cells=sets[1];
  return sets
 }
 function cutGeometry(b,m,node,ahead=false){
  const found=!tuning.undo2&&prepared.get(node);
  if(found&&found.mask===m&&!b.art.flex)return found;
  const {nx,ny,d}=node,cut=bisect(skin(b,m),nx,ny,d);
  if(!cut)return;
  const meshes=cut.halves.map(r=>woodContact(r));
  if(!meshes.every(z=>z?.rects.length))return;
  for(const z of meshes)z.sheetCut=z.carbonCut=true;
  const value={mask:m,meshes};
  if(ahead&&b.art.mesh){
   if(opt149_4&&!b.art.flex)value.sets=cutCells149(m,node,meshes);
   prepared.set(node,value)
  }
  return value
 }
 function divide(sim,b,m,node,mechanical=false){
  if(!node)return false;
  const geo=cutGeometry(b,m,node);
  if(!geo)return false;
  prepared.delete(node);
  const {nx,ny,d}=node,{meshes}=geo;
  const sets=geo.sets||cutCells149(m,node,meshes),embers=b.art.embers;
  if(!sets)return false;
  const {x,y}=b.position,vx=b.velocity.x,vy=b.velocity.y,omega=b.angularVelocity,mass=b.mass;
  const a=b.art.carbon,seed=a.seed;
  const hot=embers&&[new Map(),new Map()];
  if(embers){
   // Move entries to a fresh child in insertion order. When there is no
   // shared history, retain the first map instead of rebuilding both.
   if(opt149_4&&!retained.has(embers)){
    hot[0]=embers;
    for(const [id,age] of embers)if(!sets[0].has(id)){hot[1].set(id,age);embers.delete(id)}
   }else for(const [id,age] of embers)hot[sets[0].has(id)?0:1].set(id,age)
  }
  const large=b.label==='wood'&&(b.art.largeFire||b.area>=config.largeArea*sq(sim.size));
  const parts=replace(sim,b,m,sets,'edit',meshes,hot);
  sim.cutCells+=m.cells.size;
  const total=parts.reduce((sum,p)=>sum+p.mass,0);
  // The rigid parent has one density and one geometric centroid.
  // Partition that instantaneous mass by true area. Keep the original
  // per-cell fuel law for the next temperature update.
  const area=parts[0].area+parts[1].area;
  for(let j=0;j<parts.length;j++){
   const p=parts[j],o=p.art;
   const wait=config.splitDelay*(.68+noise(seed,137+j)*1.75);
   o.carbon={node:node.children[j],seed:seed*33+17+j*34|0,after:sim.t+wait,revision:-1,score:a.score};
   if(large)o.largeFire=true;
   o.charPiece=true;delete o.flameCarry;o.readyImpact=sim.t+(mechanical?.085:.049);
   o.breakLine=null;delete o.inspectNeck;delete o.chipAge;delete o.fade;
   delete o.fracturing;o.nextImpact=sim.t+.12;
   if(Number.isFinite(mass)&&area>0&&Number.isFinite(area)){
    Body.setMass(p,mass*(p.area/area))
   }
   Body.setVelocity(p,{x:vx-omega*(p.position.y-y),y:vy+omega*(p.position.x-x)});
   Body.setAngularVelocity(p,omega)
  }
  return true
 }
 // Read pre-solve velocities, never the displacement from depenetration.
 // Every callback records at most one blow. Editing the world here would
 // invalidate support vertices currently in use by the solver.
 function freeChip(sim,b){
  const o=b.art;
  return o.brittle&&!o.fire&&!o.carbon?.node&&chipArea(sim,b)<=config.autoArea&&
   !b.isStatic&&!b.pocket&&!b.isSensor&&!sim.grab?.members.has(b)&&!sim.finalSweep?.members.has(b)&&
   !o.jet&&!o.motor&&!o.bubble&&!sim.lab.joints.some(j=>j.bodyA===b||j.bodyB===b)&&
   !sim.balloons.some(f=>f.owner===b)&&!linked(sim,b)
 }
 function hit(sim,b,other,pair,speed,rate,otherRate){
  const o=b.art;
  if(o.readyImpact>sim.t||b.isStatic||b.pocket)return true;
  const c=pair.collision,n=c.normal,sign=b===c.parentA?1:-1;
  // A weak hit can pulverise a free spent chip, but a resting stack,
  // cursor motion and the brief separation of fresh cuts do not count.
  const fragile=freeChip(sim,b);
  let peak=0;
  for(let k=0;k<c.supportCount;k++){
   const p=c.supports[k];
   const r=(p.x-b.position.x)*n.y-(p.y-b.position.y)*n.x;
   const q=(p.x-other.position.x)*n.y-(p.y-other.position.y)*n.x;
   const rotation=other.angularVelocity*q*otherRate-b.angularVelocity*r*rate;
   const approach=sign*((other.velocity.x*n.x+other.velocity.y*n.y)*otherRate-
    (b.velocity.x*n.x+b.velocity.y*n.y)*rate+rotation);
   // An incoming blow can still break the held chip. Do not count
   // the handle's correction against a yielding sibling as a throw.
   const guided=o.charPiece&&other.art?.charPiece&&!other.isStatic&&sim.grab?.members.has(b)&&!sim.grab.pins.has(other);
   const inbound=sign*((other.velocity.x*n.x+other.velocity.y*n.y)*otherRate+other.angularVelocity*q*otherRate);
   const v=Math.min(approach,speed+Math.abs(rotation),guided?Math.max(0,inbound):Infinity);
   if(v<sim.size*(fragile?.014:.041))continue;
   const inv=b.inverseMass+other.inverseMass+r*r*b.inverseInertia+q*q*other.inverseInertia;
   const impulse=v*(1+pair.restitution)/Math.max(inv,1e-8);
   const strength=.82+.29*resistance(b,pair)+.18*noise(o.carbon?.seed||b.id,17);
   peak=Math.max(peak,Math.sqrt(v*impulse/b.mass)*60/sim.size/strength)
  }
  if(fragile&&peak>=config.chipShock)peak=Math.max(peak,config.shatter);
  if(peak>=config.shock)o.coalBlow=Math.max(o.coalBlow||0,peak);
  return true
 }
 function blast(sim,b,x,y,reach){
  if(!reaches(b,{x,y},reach))return false;
  const d=Math.hypot(x-b.position.x,y-b.position.y)/reach;
  b.art.coalBlow=Math.max(b.art.coalBlow||0,config.shatter*(1.9-1.1*sat(d)));
  return true
 }
 // Reuse a tiny contact fan. Opposite faces must be loaded at once.
 // A passive stack cannot integrate its weight into an infinite impulse.
 const pressure=new WeakMap();
 function face(sim,b,other,x,y,impulse,drag){
  const o=b.art;
  const hot=coordinate&&o?.kind==='wood'&&!o.brittle&&o.carbon?.node&&o.fire;
  if(!(o?.brittle||hot)||o.readyImpact>sim.t||b.isStatic||b.isSleeping)return;
  if(o.charPiece&&other.art?.charPiece&&!other.isStatic&&sim.grab?.members.has(b)&&
     !sim.lab.nails(other).length&&other.velocity.x*x+other.velocity.y*y<sim.size*.025)return;
  let f=pressure.get(b);
  if(!f){f={t:-1,r:new Float64Array(32)};pressure.set(b,f)}
  if(f.t!==sim.t){f.t=sim.t;f.n=0;f.load=0}
  // A cursor command is not a second press on the gripped chip.
  // Keep the actual solver reaction, and the drive on the pushed chips.
  const move=drag&&(drag.members.has(other)?1:drag.members.has(b)&&!o.charPiece?-1:0);
  // The target may be behind a hard stop. Bound the drive by actual
  // handle travel. Keep the solver impulse from a stationary support.
  const inward=move?Math.max(0,Math.min(move*(x*drag.vx+y*drag.vy),
   tuning.undo6?Infinity:move*(x*drag.pressX+y*drag.pressY))):0;
  const load=(impulse/b.mass+inward*.74)*60/sim.size;
  if(load<.035)return;
  // The held chip's commanded motion against free neighbours isn't
  // an external squeeze. Keep supports and actual incoming pressure.
  const held=sim.grab?.members.has(b)&&o.charPiece;
  const active=held?other.velocity.x*x+other.velocity.y*y:
   Math.max(inward,(other.velocity.x-b.velocity.x)*x+(other.velocity.y-b.velocity.y)*y);
  const r=f.r;
  let slot=f.n;
  for(let i=0;i<f.n;i+=4){
   const dot=r[i]*x+r[i+1]*y;
   if(dot>.9){slot=i;continue}
   if(dot>-.56||Math.max(active,r[i+3])<.14*sim.size/60)continue;
   // On a trapped fragment, the fixed support reacts to the moving face.
   const opposing=Math.min(load,r[i+2]),drive=Math.max(r[i+3],active)*60/sim.size;
   const stress=(-dot)*(opposing+.48*Math.min(drive,Math.max(load,r[i+2])));
   if(stress>config.crush&&stress>f.load){
    const c=o.crush??={last:0,damage:0};
    if(sim.t-c.last>.085)c.damage=0;
    c.last=sim.t;
    c.damage+=(stress-Math.max(f.load,config.crush))*.39;
    f.load=stress;
    if(c.damage>=1){
     if(!hot)o.coalBlow=Math.max(o.coalBlow||0,config.shatter+1);
     // loads receives the handle captured BEFORE integrate clears
     // pending. Require real opposing load and fresh motion, once per tick.
     else if(o.carbon.score>=config.crackAt&&drag&&(!tuning.undo6||drag.pending)&&drive>.35){
      if(!(o.carbon.blow?.impulse>=stress))o.carbon.blow={node:o.carbon.node,impulse:stress};
      c.damage=0
     }
    }
   }
  }
  if(slot===f.n){if(f.n>=r.length)return;f.n+=4}
  else if(r[slot+2]>load)return;
  r[slot]=x;r[slot+1]=y;r[slot+2]=load;r[slot+3]=active
 }
 function loads(sim,drag){
  let spent=0,burning=0;
  sim.cutCells=sim.coalCuts=sim.deposits=0;
  for(const b of sim.bodies){
   if(b.art.brittle)spent++;
   if(b.art.fire)burning++;
  }
  sim.burning=burning;
  if(!spent&&!(coordinate&&burning&&drag))return;
  for(const pair of sim.engine.pairs.list){
   if(!pair.isActive||pair.isSensor)continue;
   const {parentA:a,parentB:b,normal:n}=pair.collision;
   if(!a.art?.brittle&&!b.art?.brittle&&!(coordinate&&drag&&(a.art?.carbon||b.art?.carbon)))continue;
   let impulse=0;
   for(let j=0;j<pair.contactCount;j++)impulse+=Math.abs(pair.contacts[j].normalImpulse);
   face(sim,a,b,n.x,n.y,impulse,drag);
   face(sim,b,a,-n.x,-n.y,impulse,drag)
  }
 }
 // Deposit into the existing solver. A single spatial index per burst
 // excludes overlaps with old powder, neighbouring deposits and the floor.
 const beds=new WeakMap(),seamCells=new WeakMap();
 // Cell heads store one-based indices into the live grain array. A
 // generation lives for one simulation tick, including sibling deposits.
 function deposit(sim,b,m,quiet=false){
  const stats=sim.profile?.sand,start=stats&&performance.now();
  const o=b.art,s=sim.size,u=s/60,pitch=s*.112;
  let bed=beds.get(sim);
  if(!bed){
   bed={bins:new Map(),next:new Int32Array(128),ids:[]};
   beds.set(sim,bed)
  }
  const items=sim.pbd.items,bins=bed.bins;
  if(bed.time!==sim.t||bed.items!==items||bed.pitch!==pitch||bed.count>items.length){
   bins.clear();bed.time=sim.t;bed.count=0;bed.items=items;bed.pitch=pitch
  }
  if(bed.next.length<items.length){
   const bigger=new Int32Array(items.length*2);bigger.set(bed.next);bed.next=bigger
  }
  let next=bed.next;
  for(let i=bed.count;i<items.length;i++){
   const p=items[i],id=key(Math.floor(p.x/pitch),Math.floor(p.y/pitch));
   next[i]=bins.get(id)||0;bins.set(id,i+1)
  }
  bed.count=items.length;
  const area=(o.mesh?contourArea(o.mesh.loops||skin(b,m)):m.cells.size)*sq(o.s/N);
  const amount=area*config.ashFraction/(Math.PI*sq(.05*s))+sim.ashCarry;
  // Give the first small impact a grain. Carry its fractional cost to
  // later impacts so many tiny chips cannot each inflate the pile.
  const quota=Math.ceil(amount);
  let goal=quota;
  sim.ashCarry=amount-quota;
  const ids=bed.ids;ids.length=0;
  if(!quiet||goal>0)for(const id of m.cells)ids.push(id);
  const offset=Math.floor(noise(o.carbon.seed,62)*ids.length);
  const co=Math.cos(b.angle)*o.s/N,si=Math.sin(b.angle)*o.s/N;
  const spread=u*config.scatter,limit=s*.042;
  const p=bed.point??={};
  // Fading chips have already shed visible specks. Impact dust still
  // gets a short burst even when the fractional PBD quota is zero.
  if(!quiet&&chipArea(sim,b)<=config.autoArea){
   const g=sim.engine.gravity,len=Math.hypot(g.x,g.y)||1;
   for(let j=-2;j<=2;j++){
    const d=(j+.21)*.33;
    emit(sim,2,b.position.x,b.position.y,(d*g.y-.8*g.x)*u/len,(d*-g.x-.8*g.y)*u/len,1.8,o.carbon.seed+j*29)
   }
  }
  for(let j=0;j<ids.length&&(!quiet||goal>0);j++){
   const id=ids[(j+offset)%ids.length],x=X(id)+.5-m.cx,y=Y(id)+.5-m.cy;
   p.x=b.position.x+co*x-si*y;p.y=b.position.y+si*x+co*y;
   const heat=o.damp?.has(id)?0:sat(1-(sim.t-o.charred.get(id))/config.glow);
   const vx=Math.tanh((b.velocity.x-(p.y-b.position.y)*b.angularVelocity)*.13)*limit+rand(-.52,.52)*spread;
   const vy=Math.tanh((b.velocity.y+(p.x-b.position.x)*b.angularVelocity)*.13)*limit+rand(-.52,.52)*spread;
   if(!quiet)for(let type=0;type<4;type++){
    if(Math.random()<config.rates[type]*(type===3?heat:1))emit(sim,type,p.x,p.y,vx,vy)
   }
   if(goal<=0||Math.random()>Math.min(1,3.8*goal/(ids.length-j)))continue;
   if(p.x<pitch*.5||p.y<pitch*.5||p.x>sim.w-pitch*.5||p.y>sim.h-pitch*.5)continue;
   const at=key(Math.floor(p.x/pitch),Math.floor(p.y/pitch));
   let free=true;
   for(let dy=-1;dy<=1&&free;dy++)for(let dx=-1;dx<=1;dx++){
    for(let i=bins.get(at+key(dx,dy));i;i=next[i-1]){
     const q=items[i-1];
     if(sq(q.x-p.x)+sq(q.y-p.y)<sq(q.r+.056*s)){free=false;break}
    }
    if(!free)break
   }
   if(!free)continue;
   const grain=sim.pbd.put(sim,'ash',p.x,p.y,vx,vy);
   grain.cinder=true;grain.coalAsh=b.label==='coal';
   if(next.length<=bed.count){
    bed.next=new Int32Array(next.length*2);bed.next.set(next);next=bed.next
   }
   next[bed.count]=bins.get(at)||0;bins.set(at,++bed.count);goal--;
   if(stats)stats.created=(stats.created||0)+1
  }
  if(stats)stats.birth=(stats.birth||0)+performance.now()-start;
  sim.ashVolume+=m.cells.size;
  sim.remove(b,true);wakeNearby(sim,[b])
 }
 function linked(sim,b){
  for(const link of sim.links.values())if(link.a===b||link.b===b)return true;
  return false
 }
 function advance(sim,b){
  const o=b.art;
  if(o.charring||b.pocket||b.isSensor||separated.get(b)===sim.t)return;
  if(!o.brittle&&!o.carbon&&(!o.fuelBase||o.strength>1-config.crackAt*.55))return;
  const m=fuelMask(b);
  if(!o.carbon||o.carbon.mesh!==m&&o.mesh&&o.flex){
   const prior=o.carbon?.after;
   prepare(sim,b,m);
   if(prior)o.carbon.after=prior;
   if(o.flex)o.carbon.mesh=m
  }
  const a=o.carbon;
  if(a.blow){
   const {node,impulse}=a.blow;delete a.blow;
   a.stress=(a.stress||0)*Math.exp(-5*(sim.t-(a.loaded||0)))+impulse;a.loaded=sim.t;
   if(a.stress>=Math.max(.18,1.15*(1-a.score))&&!o.brittle){
    if(divide(sim,b,m,node,true)){sim.coalCuts++;return}
   }
  }
  if(o.coalBlow&&o.brittle){
   const impact=o.coalBlow;delete o.coalBlow;
   if(impact>=config.shatter){sim.deposits++;deposit(sim,b,m);return}
   if(m.cells.size>=16){
    const node=a.node||secondary(b,m,a);
    if(divide(sim,b,m,node,true))sim.coalCuts++
   }
   return
  }
  // Finishing isolated fuel only changes brittleness. A large parent
  // never exempts a fragment from the usual ash size limit.
  if(o.charPiece&&o.largeFire&&!o.fire&&!o.brittle&&o.charred?.size&&
     o.charred.size>=m.cells.size*config.spentFraction&&!o.quenched?.size&&!o.damp?.size&&
     !(o.wetUntil>sim.t)&&
     sim.t-(o.lastGlow??sim.t)>config.glow){
   // A diagonal cut can isolate a few dry cells from the old frontier.
   // Finish the residual fuel locally, never override a quenched site.
   const rest=[];
   for(const i of m.cells)if(!o.charred.has(i))rest.push(i);
   if(rest.length)spent(sim,b,m,rest)
  }
  // Use simulation time and store the deadline on the fragment. The
  // deadline survives sleep, pause and undo. Grabbing restarts the wait.
  if(!a.node){
   if(!freeChip(sim,b)){
    if(a.vanish!=null){delete a.vanish;delete a.progress;delete o.fade}
    return
   }
   a.vanish??=Math.max(sim.t,a.after,o.lastGlow||0)+config.ashDelay+config.ashJitter*noise(a.seed,92);
   if(sim.t<=a.vanish)return;
   const t=a.progress=sat((sim.t-a.vanish)/config.ashFade);
   o.fade=1-t*t*(3-2*t);
   if(t>=1){sim.deposits++;deposit(sim,b,m,true)}
   return
  }
  if(!o.fire&&!o.brittle&&!o.charred?.size)return;
  if(a.revision!==o.burnRevision){
   a.revision=o.burnRevision;
   // The cut path is fixed in material coordinates. Resolve its sample
   // IDs once per mesh, keeping repeats and the integration order.
   let cells=seamCells.get(a.node);
   if(!cells||cells.mesh!==m){
    const ids=[];
    for(const [p,q] of a.node.seams){
     const k=Math.max(2,Math.ceil(Math.hypot(q[0]-p[0],q[1]-p[1])));
     for(let i=0;i<k;i++){
      const x=p[0]+(q[0]-p[0])*(i+.5)/k,y=p[1]+(q[1]-p[1])*(i+.5)/k;
      const id=nearCell(m,x,y);
      if(id!=null)ids.push(id)
     }
    }
    cells={mesh:m,ids};seamCells.set(a.node,cells)
   }
   let total=0;
   for(const id of cells.ids)total+=damageAt(o,id);
   a.score=o.brittle?1:total/Math.max(1,cells.ids.length)
  }
  // Prepare both collider descriptions before the seam opens. Never
  // advance heat, allocate a body or reserve a solver id speculatively.
  if(a.score<a.node.at||sim.t<a.after){
   if(!tuning.undo2&&!o.flex&&a.score>=a.node.at-.045&&!prepared.has(a.node))
    cutGeometry(b,m,a.node,true);
   return
  }
  if(divide(sim,b,m,a.node))sim.coalCuts++;
  else a.node=null
 }

 // Sample an exposed ember without touching the collision mask. Keep
 // purely visual effects independent of the fire spread random stream.
 function smoulder(sim,b,m,sample){
  const o=b.art;
  if(!o.embers?.size)return;
  const tag=(o.carbon?.seed??o.sheet?.source.seed??b.id)+Math.floor(sim.t*60);
  if(o.charPiece&&noise(tag,209)>Math.max(.15,o.embers.size/72))return;
  const life=lifetime(o),g=sim.engine.gravity,len=Math.hypot(g.x,g.y)||1;
  let smoke=sample?.smoke,flake=sample?.flake;
  if(noise(tag,211)<.21){
   const id=o.embers.keys().next().value,p=world(b,X(id)+.5-m.cx,Y(id)+.5-m.cy);
   emit(sim,3,p.x,p.y,.41*b.velocity.x-g.x*.85,.41*b.velocity.y-g.y*.85,.81,tag)
  }
  if(!sample?.full)for(const [i,age] of o.embers){
   const f=age/life;
   if(f<config.stages[1])continue;
   if(f<config.stages[2]&&smoke==null)smoke=i;
   if(f>=config.stages[3]&&flake==null&&neighbours.some(d=>!m.cells.has(i+d)))flake=i;
   if(smoke!=null&&flake!=null)break
  }
  for(let k=0;k<2;k++){
   const i=k?flake:smoke;
   if(i==null||noise(i,tag)>=(k?config.flakeRate:config.smokeRate))continue;
   const p=world(b,X(i)+.5-m.cx,Y(i)+.5-m.cy),u=sim.size/60;
   const speed=(k?.6:1.04)*u,lateral=(noise(i,tag+5)-.5)*u;
   emit(sim,k?1:4,p.x,p.y,.35*b.velocity.x+(g.y*lateral-g.x*speed)/len,
    .35*b.velocity.y-(g.x*lateral+g.y*speed)/len,k?.78:1,tag+i)
  }
 }
 function disturb(sim,p,vx,vy){
  if(!p.cinder||Math.random()>.19)return;
  emit(sim,2,p.x,p.y,vx*.18,vy*.16-sim.size*.011)
 }
 function animate(sim){
  beds.delete(sim);
  if(sim.ashVolume){sim.ashSound?.(sim.ashVolume);sim.ashVolume=0}
  const fx=sim.ashFx;
  if(!fx.length)return;
  const g=sim.engine.gravity,u=sim.size/60,gravity=Math.hypot(g.x,g.y)||1;
  let n=0;
  const end=fx.length;
  for(let j=0;j<end;j++){
   const p=fx[j],k=p.k,age=p.total-p.life;
   p.life-=1/60;
   const swirl=Math.sin(p.phase+age*(k===1?7:5))*u*config.swirl*(k===1?1.46:k===2?.71:.55);
   const a=config.gravity[k];
   p.vx=p.vx*(1-config.drag[k])+g.x*u*a+(k?swirl*g.y/gravity:0);
   p.vy=p.vy*(1-config.drag[k])+g.y*u*a-(k?swirl*g.x/gravity:0);
   p.x+=p.vx;p.y+=p.vy;p.angle+=p.spin+(k===1?.45*swirl/u:0);
   if(k<2&&p.life>0){
    const wall=p.y>=sim.h-p.r||p.x<p.r||p.x>sim.w-p.r||p.y<p.r;
    if(wall||age>.08&&((j+Math.round(sim.t*60))&1)===0&&sim.pick(p)){
     p.life=0;
     if(!k&&Math.random()<.54){
      emit(sim,1,p.x,p.y,p.vx*.33,-u*.35,.7);
      emit(sim,2,p.x,p.y,p.vx*.14,-u*.52)
     }
    }
   }
   if(p.life>0)fx[n++]=p;else sim.ashPool.push(p)
  }
  for(let j=end;j<fx.length;j++)fx[n++]=fx[j];
  fx.length=n
 }
 function finish(sim,b){
  const o=b.art,m=fuelMask(b);
  o.fire=false;o.embers=o.quenched=null;
  spent(sim,b,m,m.cells)
 }
 return {coordinate,incoming,route,config,properties,spent,weaken,lifetime,fuelStep,trace,damageAt,state,hit,loads,resistance,blast,advance,animate,smoulder,disturb,cracks,finish}
})();

function burn(sim,b){
 const o=b.art,coal=b.label==='coal',interval=coal?Ash.config.coalInterval:Ash.config.woodInterval;
 if(!o.embers?.size)kindle(b);
 if(!o.fire)return;
 o.burnWait-=1/60;if(o.burnWait>0)return;
 o.burnWait+=interval;writable(o,'embers');
 const m=fuelMask(b),life=Ash.lifetime(o);
 const full=o.embers.size===m.cells.size&&o.edgeSources?.size===0&&!o.front?.size&&
  !o.damp?.size&&!o.breakLine&&!o.quenched?.size&&!o.charred?.size;
 const sample=full?fullFire(sim,b,m,life):advanceFire(sim,b,m,life,interval);
 const {spent,active}=sample;
 // A thick cross-section gains extra ignition passes, never extra
 // fuel ticks. Long thin strips still propagate along their length.
 const thickness=Math.min(m.right-m.left,m.bottom-m.top)/N;
 if(thickness>1.3&&o.fire&&o.edgeSources?.size){
  const extra=Math.min(5,Math.round(thickness)-1);
  for(let k=0;k<extra&&o.edgeSources.size;k++)advanceFire(sim,b,m,Ash.lifetime(o),0,false)
 }
 // Sleeping pairs may disappear from the solver. Radiate only from the
 // currently glowing band, never from the unburnt tip of a long plank.
 if(sample.count){
  const reach=o.s*.21,c=Math.cos(b.angle)*o.s/N,s=Math.sin(b.angle)*o.s/N;
  const targets=sim.areas?.radiation(b,reach)??sim.bodies;
  for(const other of targets){
   const f=other.art;
   if(other===b||f.fire||f.brittle||f.wetUntil>sim.t||!['wood','coal'].includes(f.kind))continue;
   const box=other.bounds;
   if(box.min.x>b.bounds.max.x+reach||box.max.x<b.bounds.min.x-reach||
      box.min.y>b.bounds.max.y+reach||box.max.y<b.bounds.min.y-reach)continue;
   for(let n=0;n<sample.count;n++){
    const i=active[n],x=X(i)+.5-m.cx,y=Y(i)+.5-m.cy,p=sample.point;
    p.x=b.position.x+c*x-s*y;p.y=b.position.y+s*x+c*y;
    if(p.x<box.min.x-reach||p.x>box.max.x+reach||p.y<box.min.y-reach||p.y>box.max.y+reach)continue;
    const q=local(other,p);
    if(f.mesh?!reaches(other,p,reach):Math.max(Math.abs(q.x),Math.abs(q.y))>N*(.5+reach/f.s))continue;
    warmFuel(other,p,.76,.76,interval*1.35);break
   }
  }
 }
 // Fracturing one burning surface into ten must not multiply its
 // flame count by ten. Stagger the fractional emissions across chips.
 let jets=Math.min(coal?2:3,Math.ceil(sample.count/85));
 if(o.charPiece&&sample.count<85){
  const budget=(o.flameCarry??noise(o.carbon?.seed??b.id,53))+Math.max(.1,sample.count/85);
  jets=sample.count?Math.floor(budget):0;
  o.flameCarry=sample.count?budget-jets:0
 }
 for(let j=0;j<jets;j++){
  const i=active[Math.floor(Math.random()*sample.count)];
  const p=world(b,X(i)+.5-m.cx,Y(i)+.5-m.cy);
  sim.flame(p.x,p.y,1,.05,true,b,o.embers.get(i)/Ash.lifetime(o))
 }
 Ash.spent(sim,b,m,spent,sample.used);
 Ash.smoulder(sim,b,m,sample)
}
// Render a small, interpolated colour field clipped to the actual silhouette.
// No per-cell edges are drawn at display resolution.
const scorchInks=[[89,45,20,0],[104,51,23,68],[79,36,22,180],[47,32,34,237],[45,42,49,248],[72,69,76,250]];
const layers=new WeakMap(),dryBurnLayers=new WeakMap();
const heatBuffers=new WeakMap(),grainBoards=new WeakMap();
// A fibre extends at most 1.28 cells from its centre, plus .175 for
// the round pen. At >= 3 device pixels/cell two marks separated by
// four cells on either axis leave > 3 device pixels between them.
// Keep every closer pair in insertion order, including across layers.
// Each curve still uses its own stroke so Canvas applies the same AA.
let fibreLevels=new Uint32Array(0);
function fibrePasses(buf,m,w,h){
 // Scratch space is only needed during planning. Share it across shards.
 if(fibreLevels.length<w*h)fibreLevels=new Uint32Array(Math.max(w*h,2*fibreLevels.length));
 const levels=fibreLevels;
 levels.fill(0,0,w*h);
 const passes=buf.passes??=[];
 for(const p of passes)p.length=0;
 for(const mark of buf.live){
  const u=mark.u-m.left,v=mark.v-m.top;
  let next=0;
  const left=Math.max(0,u-3),right=Math.min(w-1,u+3);
  const end=Math.min(h-1,v+3)*w;
  for(let off=Math.max(0,v-3)*w;off<=end;off+=w){
   for(let j=off+left;j<=off+right;j++)if(levels[j]>next)next=levels[j]
  }
  levels[v*w+u]=next+1;
  (passes[next]??=[]).push(mark)
 }
 buf.planned=true
}
function drawFibres(c,buf,m,w,h,alpha){
 const marks=buf.live;
 if(!marks.length)return;
 // Use the smallest singular value, including any zoom, nonuniform
 // stretch or rotation. Unknown transforms retain the serial order.
 let separate=false;
 if(marks.length>=128&&w*h<=262144&&m.carbonCut&&c.getTransform&&
    c.globalCompositeOperation==='source-over'&&(!c.filter||c.filter==='none')&&
    !c.shadowBlur&&!c.shadowOffsetX&&!c.shadowOffsetY){
  const {a,b,c:y,d}=c.getTransform();
  separate=Math.abs(Math.hypot(a+d,b-y)-Math.hypot(a-d,b+y))>=6
 }
 c.lineCap='round';
 if(separate&&!buf.planned)fibrePasses(buf,m,w,h);
 // For short runs the original ordering is cheaper than three pen changes.
 if(separate&&buf.passes.length*3<marks.length){
  c.fillStyle='#100e19';
  for(const pass of buf.passes){
   if(!pass.length)continue;
   c.globalAlpha=alpha*.66;
   for(const p of pass)if(p.dark)c.fill(p.dot);
   for(let kind=0;kind<3;kind++){
    c.strokeStyle=kind===0?'#d54127':kind===1?'#ff8845':'#ffd286';
    c.lineWidth=kind===0?.35:.13;
    let last=-1;
    for(const p of pass){
     if(!p.strength||kind&&kind!==p.kind)continue;
     if(p.strength!==last){last=p.strength;c.globalAlpha=alpha*last}
     c.stroke(p.line)
    }
   }
  }
 }else{
  c.fillStyle='#100e19';
  for(const p of marks){
   if(p.dark){c.globalAlpha=alpha*.66;c.fill(p.dot)}
   if(!p.strength)continue;
   c.globalAlpha=alpha*p.strength;
   c.strokeStyle='#d54127';c.lineWidth=.35;c.stroke(p.line);
   c.strokeStyle=p.kind===2?'#ffd286':'#ff8845';c.lineWidth=.13;c.stroke(p.line)
  }
 }
 c.globalAlpha=alpha
}
function recordFibre(buf,i,u,v,z,t,angle,co,si,seed,m,stages,index){
 let item=buf.glyphs.get(i);
 if(!item){
  item={u,v,z,dot:null,line:null,kind:z>.92?2:1,dark:false,strength:0};
  buf.glyphs.set(i,item)
 }
 item.dark=t>=stages[3];item.strength=Math.max(0,1-sq((t-.685)/.25));
 // A new fragment may never reach the pore stage, or may already
 // have cooled beyond the glowing phase. Build only visible paths.
 if(item.dark&&!item.dot){
  item.dot=new Path2D();
  item.dot.ellipse(u+.5-m.cx,v+.5-m.cy,.18+z*.13,.09+z*.08,angle,0,Math.PI*2)
 }
 if(item.strength&&!item.line){
  const x=u+.5-m.cx,y=v+.5-m.cy;
  const a=.43+noise(i,seed+7)*.85,bend=noise(i,seed+11)-.5;
  item.span=a;item.bend=bend;
  item.line=new Path2D();
  item.line.moveTo(x-co*a,y-si*a);
  item.line.bezierCurveTo(x-.47*co+si*bend,y-.47*si-co*bend,
   x+.39*co-si*bend,y+.39*si+co*bend,x+co*a,y+si*a)
 }
 item.localX157=u+.5-m.cx;item.localY157=v+.5-m.cy;
 item.radius157=item.strength?Math.max(item.span,.72)+.18:.32;
 if(buf.live[index]!==item){buf.live[index]=item;buf.planned=false}
}
function prepareGlow(b,renderer){
 return thermalLayer(null,b,fuelMask(b),false,renderer)
}
// Cache material samples, never a bitmap of the moving piece. Descendants
// using the same grain board may share a sample at the same source cell.
// Exact float64 heat and moisture keys keep gradual drying continuous.
const materialBoards=new WeakMap();
function materialBoard(grain,stages){
 let a=materialBoards.get(grain);
 if(!a||stages.some((v,i)=>v!==a.stages[i])){
  const n=grain.length/2;
  a={stages:stages.slice(),age:new Float64Array(n),wet:new Float64Array(n),
   kind:new Uint8Array(n),ink:new Uint32Array(n)};
  materialBoards.set(grain,a)
 }
 return a
}
function thermalLayer(c,b,m,compact,renderer){
 const o=b.art,w=m.right-m.left,h=m.bottom-m.top;
 if(!w||!h)return;
 const keySeed=o.sheet?.source.seed??o.fireSource??0,stages=Ash.config.stages;
 const dry=o.quenched?.size&&!o.temper&&!o.damp?.size&&!o.fire;
 const saved=dry&&dryBurnLayers.get(b);
 if(saved&&saved.seed===keySeed&&saved.stages.every((v,i)=>stages[i]===v)&&saved.mesh===m&&saved.map===o.quenched&&saved.count===o.quenched.size&&saved.wetFrame===o.wetFrame&&saved.angle===(o.kind==='wood'?grainAngle(b):.57)){
  c.imageSmoothingEnabled=true;
  {const cpu157=globalThis.paint157;cpu157?.push('copy');c.drawImage(saved.layer,m.left-m.cx,m.top-m.cy,w,h);cpu157?.pop()};
  return
 }
 dryBurnLayers.delete(b);
 let layer=layers.get(b);
 if(!layer){
  layer=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(w,h):document.createElement('canvas');
  layers.set(b,layer)
 }
 if(layer.width!==w||layer.height!==h){layer.width=w;layer.height=h}
 const g=layer.getContext('2d');
 if(!g.createImageData)return;
 let buf=heatBuffers.get(layer);
 if(!buf||buf.image.width!==w||buf.image.height!==h){
  buf={image:g.createImageData(w,h)};heatBuffers.set(layer,buf)
 }
 const image=buf.image,pixels=image.data,life=fuelLife(o);
 const angle=o.kind==='wood'?grainAngle(b):.57;
 const seed=keySeed;
 const co=buf.angle===angle?buf.co:Math.cos(angle),si=buf.angle===angle?buf.si:Math.sin(angle);
 // Only a dry, unchanged burn revision may replay its exact pixels.
 // A fresh map (including undo), wetness or a cut invalidates it.
 const cache=!tuning.undo1&&o.fire&&o.embers&&!o.damp?.size&&!o.temper&&!o.quenched?.size;
 const same=cache&&buf.mesh===m&&buf.lit===o.embers&&buf.wet===o.wetFrame&&buf.rev===o.burnRevision&&
  buf.count===o.embers.size&&buf.angle===angle&&buf.seed===seed&&buf.life===life&&buf.stages.every((v,i)=>v===stages[i]);
 const fibres=!tuning.undo1&&o.fire&&o.embers&&typeof Path2D!=='undefined';
 if(!same||fibres&&!buf.live){
 if(fibres&&(buf.pathMesh!==m||buf.inkSeed!==seed||buf.inkAngle!==angle)){
  buf.pathMesh=m;buf.inkSeed=seed;buf.inkAngle=angle;
  buf.glyphs=new Map();buf.live=[];buf.planned=false;buf.passes=null
 }
 let count=0;
 Object.assign(buf,{mesh:m,lit:cache?o.embers:null,wet:o.wetFrame,rev:o.burnRevision,count:o.embers?.size,life,angle,seed,co,si});
 if(!buf.stages||buf.stages.some((v,i)=>v!==stages[i]))buf.stages=stages.slice();
 if(buf.last>=buf.first)pixels.fill(0,buf.first*w*4,(buf.last+1)*w*4);
 let first=h,last=-1;
 function set(i,r,g,b,a){
  const row=Y(i)-m.top;
  if(row<first)first=row;if(row>last)last=row;
  const k=4*(row*w+X(i)-m.left);
  pixels[k]=r;pixels[k+1]=g;pixels[k+2]=b;pixels[k+3]=a
 }
 if(compact&&o.charred)for(const i of o.charred.keys()){
  const tone=42+noise(i,o.fireSource||0)*25;
  set(i,tone,tone-3,tone+3,248)
 }
 if(o.temper)for(const [i,t] of o.temper){
  set(i,212+90*t,41+43*t+163*t**4,24+83*t**5,Math.min(246,370*t))
 }
 if(o.damp)for(const [i,v] of o.damp)set(i,50,66,87,115*v);
 // Six paint stops, with independent wet and incandescent components.
 // Offset the stage continuously along strands instead of colour-banding
 // whole cells. The pattern is stable under camera or rigid-body motion.
 // The wood grain and phase are immutable in material space. Reuse
 // those samples even as the frontier spreads and the body rotates.
 const reuse=!tuning.undo1&&w*h>=48&&w*h<=262144;
 // All descendants of a rigid cut share the same strand samples.
 const root=o.sheet?.source||m;
 const box=o.sheet?.source.box;
 const shared=box&&m.left>=box.left&&m.right<=box.right&&m.top>=box.top&&m.bottom<=box.bottom&&
  Number.isInteger(box.left)&&Number.isInteger(box.top)&&(box.right-box.left)*(box.bottom-box.top)<=262144;
 const rect=shared?box:m,gw=Math.ceil(rect.right-rect.left);
 if(reuse&&(!buf.grain||buf.grainMesh!==m||buf.grainSeed!==seed||buf.grainAngle!==angle)){
  buf.grainMesh=m;buf.grainSeed=seed;buf.grainAngle=angle;
  const key=shared?root:m;
  let board=grainBoards.get(key);
  if(!board||board.angle!==angle||board.seed!==seed||board.left!==rect.left||
     board.top!==rect.top||board.width!==gw||board.bottom!==rect.bottom){
   board={angle,seed,left:rect.left,top:rect.top,width:gw,bottom:rect.bottom,values:new Float64Array(2*gw*Math.ceil(rect.bottom-rect.top))};
   grainBoards.set(key,board)
  }
  buf.grain=board.values
 }
 // Layers are cleared above even on a partial hit. A removed cell, a
 // hole or a quenched edge cannot leave its old pigment in the image.
 const board=renderer&&reuse&&pixels.buffer?materialBoard(buf.grain,stages):null;
 const words=board?(buf.words??=new Uint32Array(pixels.buffer,pixels.byteOffset,w*h)):null;
 function pigment(i,t,lit){
  const j=Y(i),col=i-j*stride;
  const k=reuse?2*((j-rect.top)*gw+col-rect.left):0;
  let z,strand;
  if(reuse&&buf.grain[k]){
   z=buf.grain[k];strand=buf.grain[k+1]
  }else{
   const u=col*co+j*si,v=j*co-col*si;
   z=noise(i,seed);strand=Math.sin(v*2.7+.46*Math.sin(u*.75)+seed%11);
   if(reuse){buf.grain[k]=z;buf.grain[k+1]=strand}
  }
  if(lit&&fibres&&t>=stages[2]&&z>=.77)recordFibre(buf,i,col,j,z,t,angle,co,si,seed,m,stages,count++);
  const wet=o.damp?.get(i)||0;
  const row=j-m.top;
  if(row<first)first=row;if(row>last)last=row;
  const at=4*(row*w+col-m.left);
  const cell=k>>1,kind=lit?2:1;
  if(board&&board.kind[cell]===kind&&board.age[cell]===t&&board.wet[cell]===wet){
   words[at>>2]=board.ink[cell];renderer.materialHits++;return
  }
  const x=Math.min(1,Math.max(0,t+.21*t*(1-t)*(strand+z-.5)));
  let n=0;
  while(n<4&&x>stages[n+1])n++;
  const f=(x-stages[n])/(stages[n+1]-stages[n]),a=scorchInks[n],b=scorchInks[n+1];
  const glow=lit?Math.max(0,1-sq((t-.62)/.33))*(.21+.53*z+.18*strand):0;
  pixels[at]=a[0]+(b[0]-a[0])*f+glow*134;
  pixels[at+1]=a[1]+(b[1]-a[1])*f+glow*27+wet*8;
  pixels[at+2]=a[2]+(b[2]-a[2])*f+wet*20;
  pixels[at+3]=a[3]+(b[3]-a[3])*f+wet*66;
  if(board){
   board.age[cell]=t;board.wet[cell]=wet;board.kind[cell]=kind;board.ink[cell]=words[at>>2]
  }
 }
 if(o.quenched)o.quenched.forEach((t,i)=>pigment(i,t,false));
 if(o.fire&&o.embers)o.embers.forEach((age,i)=>pigment(i,age/life,true));
 if(fibres&&buf.live.length!==count){buf.live.length=count;buf.planned=false}
 // Compare only the union of the previous and current occupied rows.
 // One dirty upload covers both disappearing and newly lit pixels.
 if(w*h>=128&&pixels.buffer){
  const a=buf.words??=new Uint32Array(pixels.buffer,pixels.byteOffset,w*h);
  const old=buf.upload??=new Uint32Array(w*h);
  let l=w,r=-1,t=h,bottom=-1;
  for(let y=Math.min(first,buf.first??h),stop=Math.max(last,buf.last??-1);y<=stop;y++){
   const off=y*w;
   for(let x=0;x<w;x++){
    const k=off+x;
    if(a[k]===old[k])continue;
    old[k]=a[k];if(x<l)l=x;if(x>r)r=x;if(y<t)t=y;bottom=y
   }
  }
  if(r>=0){const cpu157=globalThis.paint157;cpu157?.push('copy');g.putImageData(image,0,0,l,t,r-l+1,bottom-t+1);cpu157?.pop()}
 }else {const cpu157=globalThis.paint157;cpu157?.push('copy');g.putImageData(image,0,0);cpu157?.pop()};
 buf.first=first;buf.last=last;
 }
 if(!c){
  if(fibres){
   if(!buf.prepared||buf.prepared.m!==m||buf.prepared.marks!==buf.live)
    buf.prepared={layer,m,co,si,marks:buf.live,replay:ctx=>drawFibres(ctx,buf,m,w,h,ctx.globalAlpha)};
   return buf.prepared
  }
  return
 }
 if(dry)dryBurnLayers.set(b,{seed,stages:buf.stages,mesh:m,map:o.quenched,count:o.quenched.size,wetFrame:o.wetFrame,angle,layer});
 c.imageSmoothingEnabled=true;
 {const cpu157=globalThis.paint157;cpu157?.push('copy');c.drawImage(layer,m.left-m.cx,m.top-m.cy,w,h);cpu157?.pop()};
 if(fibres){
  drawFibres(c,buf,m,w,h,c.globalAlpha)
 }else if(!compact&&o.fire&&o.embers){
  const alpha=c.globalAlpha;
  c.lineCap='round';
  for(const [i,age] of o.embers){
   const t=age/life,z=noise(i,seed);
   if(t<stages[2]||z<.77)continue;
   const x=X(i)+.5-m.cx,y=Y(i)+.5-m.cy;
   if(t>=stages[3]){
    c.fillStyle='#100e19';c.globalAlpha=alpha*.66;
    c.beginPath();c.ellipse(x,y,.18+z*.13,.09+z*.08,angle,0,Math.PI*2);c.fill()
   }
   const strength=Math.max(0,1-sq((t-.685)/.25));
   if(!strength)continue;
   const a=.43+noise(i,seed+7)*.85;
   c.globalAlpha=alpha*strength;
   c.beginPath();c.moveTo(x-co*a,y-si*a);
   const bend=noise(i,seed+11)-.5;
   c.bezierCurveTo(x-.47*co+si*bend,y-.47*si-co*bend,
    x+.39*co-si*bend,y+.39*si+co*bend,x+co*a,y+si*a);
   c.strokeStyle='#d54127';c.lineWidth=.35;c.stroke();
   c.strokeStyle=z>.92?'#ffd286':'#ff8845';c.lineWidth=.13;c.stroke()
  }
  c.globalAlpha=alpha
 }
}

// One stamped layer per live shape. Cache even after the residual heat
// has faded. The pores and fissures are anchored to material coordinates.
const charcoalLayers=new WeakMap();
function charcoal(c,b,m,time){
 const o=b.art,chars=o.charred,seed=o.sheet?.source.seed??o.fireSource??0;
 let tile=charcoalLayers.get(b);
 if(!tile||tile.mesh!==m||tile.map!==chars||tile.count!==chars.size||
    tile.seed!==seed||tile.brittle!==o.brittle||tile.rev!==o.burnRevision){
  const w=m.right-m.left,h=m.bottom-m.top,scale=Math.min(6,1100/Math.max(w,h));
  const step=Math.max(1,Math.floor(chars.size/4500));
  let retain=tile&&tile.mesh===m&&tile.seed===seed&&tile.brittle===o.brittle&&
   tile.step===step&&tile.count<=chars.size;
  if(retain){
   let i=0;
   for(const key of chars.keys()){
    if(i===tile.count)break;
    if(tile.ids[i++]!==key){retain=false;break}
   }
  }
  if(!retain){
   const canvas=tile?.canvas||(typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(1,1):document.createElement('canvas'));
   canvas.width=Math.ceil(w*scale);canvas.height=Math.ceil(h*scale);
   const a=canvas.getContext('2d'),mask=new Path2D();
   a.scale(canvas.width/w,canvas.height/h);a.translate(-m.left,-m.top);
   const gradient=a.createLinearGradient(0,m.top,0,m.bottom);
   gradient.addColorStop(0,'#89868a');gradient.addColorStop(.14,'#534f58');
   gradient.addColorStop(.75,'#39363d');gradient.addColorStop(1,'#29262e');
   if(o.brittle)mask.rect(m.left,m.top,w,h);
   tile={canvas,a,mask,gradient,seed,step,mesh:m,ids:[],samples:[],count:0,glints:[],brittle:o.brittle};
   charcoalLayers.set(b,tile)
  }
  const {a,canvas,gradient,mask,ids,glints,samples}=tile;
  let l=m.right,r=m.left,t=m.bottom,bottom=m.top;
  const noise=(id,n)=>{
   let v=id^Math.imul(n,0x9e3779b1)^seed;
   v=Math.imul(v^(v>>>16),0x7feb352d);v=Math.imul(v^(v>>>15),0x846ca68b);
   return ((v^(v>>>16))>>>0)/4294967296
  };
  if(chars.size!==tile.count){
   let j=0;
   for(const i of chars.keys()){
    if(j++<tile.count)continue;
    ids.push(i);
    const x=X(i)+.5,y=Y(i)+.5;
    l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);bottom=Math.max(bottom,y);
    if(!o.brittle){mask.moveTo(x+.78,y);mask.ellipse(x,y,.78,.76,0,0,Math.PI*2)}
    if((j-1)%step)continue;
    const z=noise(i,7),q=noise(i,13);
    const p={i,x,y,z,r:q};
    if(q<.32){
     p.stain=new Path2D();p.stain.ellipse(x,y,.6+z*1.6,.24+.63*q,z-.45,0,Math.PI*2)
    }
    if(z<.19){
     const radius=.08+.27*q;
     p.rim=new Path2D();p.rim.ellipse(x,y+.10,radius,radius*.78,q,0,6.29);
     p.pore=new Path2D();p.pore.ellipse(x,y,radius,radius*.78,q,0,6.29)
    }
    if(z>.976){
     const d=q<.5?-1:1,path=p.crack=new Path2D();
     path.moveTo(x-.84*d,y-1.6);path.lineTo(x+.26*d,y-.46);
     path.lineTo(x-.21*d,y+.09);path.lineTo(x+.58*d,y+1.35);
     path.moveTo(x+.26*d,y-.46);path.lineTo(x+1.12*d,y-.7)
    }
    if(q>.959&&glints.length<80)glints.push(p);
    samples.push(p)
   }
   // Repaint old edges too. Clear in device pixels, then replay all
   // overlapping pigment in insertion order under the complete mask.
   const sx=canvas.width/w,sy=canvas.height/h;
   a.save();
   if(retain){
    const x=Math.max(0,Math.floor((l-m.left-4)*sx)-2),y=Math.max(0,Math.floor((t-m.top-4)*sy)-2);
    const x1=Math.min(canvas.width,Math.ceil((r-m.left+4)*sx)+2),y1=Math.min(canvas.height,Math.ceil((bottom-m.top+4)*sy)+2);
    a.resetTransform();a.clearRect(x,y,x1-x,y1-y);
    a.beginPath();a.rect(x,y,x1-x,y1-y);a.clip();
    a.scale(sx,sy);a.translate(-m.left,-m.top);
    l=m.left+x/sx-3-2/sx;r=m.left+x1/sx+3+2/sx;t=m.top+y/sy-3-2/sy;bottom=m.top+y1/sy+3+2/sy
   }
   a.clip(mask);a.fillStyle=gradient;a.fillRect(m.left,m.top,w,h);
   for(const p of samples){
    const {x,y,z,i,r:q}=p;
    if(retain&&(x<l||x>r||y<t||y>bottom))continue;
    if(p.stain){a.fillStyle=z<.5?'#dedad524':'#14121e31';a.fill(p.stain)}
    if(p.pore){a.fillStyle='#cac3c42a';a.fill(p.rim);a.fillStyle='#16141d9c';a.fill(p.pore)}
    if(p.crack){
     a.lineJoin=a.lineCap='round';a.lineWidth=.21;a.strokeStyle='#12111acd';a.stroke(p.crack)
    }
    if(!chars.has(i-stride)||!chars.has(i+1)||!chars.has(i+stride)||!chars.has(i-1)){
     a.fillStyle=!chars.has(i-stride)?'#c7c3ca45':'#16152066';
     a.beginPath();a.ellipse(x,y-.22,.35+.55*z,.1+.32*q,z-.5,0,Math.PI*2);a.fill()
    }
   }
   a.restore()
  }
  tile.map=chars;tile.count=chars.size;tile.rev=o.burnRevision
 }
 const alpha=c.globalAlpha;
 c.globalAlpha=alpha*.966;c.imageSmoothingEnabled=true;
 {const cpu157=globalThis.paint157;cpu157?.push('copy');c.drawImage(tile.canvas,m.left-m.cx,m.top-m.cy,m.right-m.left,m.bottom-m.top);cpu157?.pop()};
 if(time-o.lastGlow<Ash.config.glow)for(const p of tile.glints){
  const life=1-(time-(chars.get(p.i)??-Infinity))/(Ash.config.glow*(.66+.34*p.z));
  if(life<=0)continue;
  const x=p.x-m.cx,y=p.y-m.cy;
  c.globalAlpha=alpha*life*(.69+.22*Math.sin(7*time+p.x+p.z*6));
  c.fillStyle='#de4e254e';c.beginPath();c.ellipse(x,y,.98,.69,p.z,0,6.29);c.fill();
  c.fillStyle=p.z<.4?'#fc8c45':'#ff542b';c.beginPath();c.ellipse(x,y,.31+p.z*.21,.19,p.z,0,6.29);c.fill()
 }
 c.globalAlpha=alpha
}
function scorch(c,b,time=0,materialSpace=false,crowded=false,renderer=null){
 const o=b.art,d=materialSpace?1:o.s/N,m=fuelMask(b);
 c.save();c.scale(d,d);
 if(o.mesh)c.clip(outline(m),'evenodd');
 else{c.beginPath();c.roundRect(-m.cx,-m.cy,m.right,m.bottom,3);c.clip()}
 const compact=false; // Always retain pores, glowing strokes and charcoal.
 if(o.charred?.size&&!compact){
  const cpu=root.paint157;cpu?.push('char');charcoal(c,b,m,time);cpu?.pop()
 }
 if(o.temper||o.damp?.size||o.quenched?.size||o.fire&&o.embers){
  if(!renderer?.glow(c,b,m))thermalLayer(c,b,m,compact,renderer)
 }
 if(o.carbon?.node)Ash.cracks(c,b,m);
 if(!o.fire&&o.focus&&o.heat>.01){
  const {x,y}=o.focus;
  const g=c.createRadialGradient(x,y,0,x,y,6);
  g.addColorStop(0,'#a2380d');g.addColorStop(1,'#aa431500');
  c.globalAlpha*=Math.min(.9,o.heat*1.6);c.fillStyle=g;c.fillRect(x-6,y-6,12,12)
 }
 c.restore()
}
function smallChip(m){
 return m.cells.size<=54&&Math.max(m.right-m.left,m.bottom-m.top)<=N*1.25
}
// Only pieces produced by a physical fracture are candidates. A timer
// lives on the body so pause, cloning, undo and sleeping share one clock.
function looseChip(sim,b){
 const o=b.art;
 if(!o.mesh||!smallChip(o.mesh)){
  delete o.chipAge;delete o.fade;return false
 }
 if(sim.links.size)for(const link of sim.links.values()){
  if(link.a===b||link.b===b){o.chipAge=0;delete o.fade;return false}
 }
 if(b.isStatic||b.pocket||o.fire||o.jet||o.motor||o.bubble||o.strikes||o.flex?.pulse||
    sim.grab?.members?.has(b)||sim.lab.joints.some(j=>j.bodyA===b||j.bodyB===b)||
    sim.balloons.some(f=>f.owner===b)){
  o.chipAge=0;delete o.fade;return false
 }
 // Preserve the existing cleanup of tiny, dry mechanical chips.
 // Charred material always uses its own fuel and ash deadlines.
 const wait=240+(b.id%37);
 if(o.fade!=null||++o.chipAge>wait){
  o.fade=Math.max(0,(o.fade??1)-1/72);
  if(o.fade<.0001){sim.remove(b,true);wakeNearby(sim,[b]);return true}
 }
 return false
}
// Look for a neck only after a cut. Index the outline, not the area of
// the body. Projecting a vertex onto the opposite edge gives a continuous
// cutting direction, even when the narrowest span ends between vertices.
function findNeck(loops){
 if(!loops.length)return;
 // A raster edit can enumerate a hole before the outside boundary.
 if(loops.length>1)loops=loops.slice().sort((a,b)=>Math.abs(Fracture.area(b))-Math.abs(Fracture.area(a)));
 const path=loops[0],n=path.length,limit=3.1;
 if(n<4)return;
 const sign=Fracture.area(path)>0?1:-1,grid=new Map(),edges=[];
 let length=0;
 for(const ring of loops)for(let i=0;i<ring.length;i++){
  const [x,y]=ring[i],[p,q]=ring[(i+1)%ring.length],u=p-x,v=q-y;
  const len=Math.hypot(u,v),e={x,y,u,v,len,s:length,outer:ring===path};
  if(e.outer){edges.push(e);length+=len}
  if(!len)continue;
  // Split long edges only for indexing, never for the final cut.
  const parts=Math.ceil(len/limit);
  for(let k=0;k<parts;k++){
   const j=key(Math.floor((x+u*(k+.5)/parts)/6),Math.floor((y+v*(k+.5)/parts)/6));
   let list=grid.get(j);
   if(!list)grid.set(j,list=[]);
   if(list.at(-1)!==e)list.push(e)
  }
 }
 if(length<16)return;
 // Sample the two banks by walking opposite ways along the outline.
 // A thick bank must actually contain a disk of material. In particular
 // a bent strip, the tip of a wedge and the air in a slot do not count.
 function at(s){
  if(s<0)s+=length;
  if(s>=length)s-=length;
  let lo=0,hi=n;
  while(hi-lo>1){
   const mid=(lo+hi)>>1;
   if(edges[mid].s<=s)lo=mid;else hi=mid
  }
  const e=edges[lo],t=(s-e.s)/(e.len||1);
  return [e.x+e.u*t,e.y+e.v*t]
 }
 function clear(x,y,r){
  const id=key(Math.floor(x/6),Math.floor(y/6));
  for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){
   const block=grid.get(id+key(a,b));
   if(!block)continue;
   for(const e of block){
    const u=x-e.x,v=y-e.y,t=Math.max(0,Math.min(1,(u*e.u+v*e.v)/(e.len*e.len)));
    if(sq(u-t*e.u)+sq(v-t*e.v)<r*r)return false
   }
  }
  return true
 }
 function thick(x,y,r){
  if(!clear(x,y,r)||!Fracture.inside(path,x,y))return false;
  for(let i=1;i<loops.length;i++)if(Fracture.inside(loops[i],x,y))return false;
  return true
 }
 function bank(a,b,span,r,q,dir){
  // First follow the local tangent. The contour walk below handles
  // a bend where a straight ray would run out of material.
  let straight=true;
  const end=Math.min(25,span*.5-1);
  for(let i=2;i<=end;i+=1.25){
   if(straight){
    const x=q.x+sign*dir*q.v*i,y=q.y-sign*dir*q.u*i;
    if(thick(x,y,r))return i
    straight=clear(x,y,.65)
   }
   const l=at(a+i),h=at(b-i);
   if(sq(l[0]-h[0])+sq(l[1]-h[1])<4*r*r)continue;
   const x=(l[0]+h[0])*.5,y=(l[1]+h[1])*.5;
   if(thick(x,y,r))return i
  }
 }
 const choices=[];
 for(const a of edges){
  const {x,y,s}=a,id=key(Math.floor(x/6),Math.floor(y/6));
  let best=limit*limit,other,along,u,v;
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
   const list=grid.get(id+key(i,j));
   if(!list)continue;
   for(const e of list){
    if(!e.outer)continue;
    const dx=e.x-x,dy=e.y-y;
    const t=Math.max(0,Math.min(1,-(dx*e.u+dy*e.v)/(e.len*e.len)));
    const h=dx+t*e.u,k=dy+t*e.v,d=h*h+k*k;
    if(d>best||d<.18*.18)continue;
    const b=e.s+t*e.len,arc=b>=s?b-s:length+b-s;
    if(arc<8||length-arc<8)continue;
    if(sign*(e.u*k-e.v*h)>0)continue;
    other=b;along=arc;best=d;u=h;v=k
   }
  }
  if(other==null)continue;
  const w=Math.sqrt(best),l=at(s-1.25),r=at(s+1.25);
  if(sign*((r[0]-l[0])*v-(r[1]-l[1])*u)<w)continue;
  choices.push({x:x+u*.5,y:y+v*.5,u:u/w,v:v/w,w,s,other,along})
 }
 choices.sort((a,b)=>a.w-b.w);
 let best;
 for(const q of choices){
  if(best&&q.w>=best.cost)break;
  const radius=Math.max(1.675,q.w*.76);
  const a=bank(q.s,q.other,q.along,radius,q,1);
  if(!a)continue;
  const b=bank(q.other,q.s,length-q.along,radius,q,-1);
  if(!b)continue;
  const cost=q.w+.035*Math.abs(a-b);
  if(best&&cost>=best.cost)continue;
  // Move off an exact vertex so its two incident edges cannot both
  // count as crossings because of roundoff.
  const cut=Fracture.neck(loops,{x:q.x+q.v*1e-7,y:q.y-q.u*1e-7,u:q.u,v:q.v});
  if(cut&&Math.abs(cut.width-q.w)<.01)best={cost,cut}
 }
 return best?.cut
}
function inspectNeck(sim,b){
 const o=b.art,m=o.mesh;
 if(o.flex||o.strikes||b.pocket||b.isStatic||sim.grab?.members?.has(b) )return;
 delete o.inspectNeck;
 if(!m||m.cells.size<48||m.scars||sim.lab.joints.some(j=>j.fibre&&(j.bodyA===b||j.bodyB===b)))return;
 // Preserve the lips of a narrow eraser cut, but still smooth the
 // half-diagonal staircase of a 45 degree edge. Never re-fit a torn rim.
 const loops=m.loops||ironPaths({base:m,start:0,vertical:false,width:m.right-m.left},.72);
 const cut=findNeck(loops);
 if(!cut)return;
 const mask=cutMask(loops,m.cells.size);
 if(!mask)return;
 const masks=splitMask(mask,cut.parts[0]);
 if(masks.some(q=>q.cells.size<12))return;
 const shapes=cut.parts.map(p=>woodContact(p));
 if(shapes.some(p=>!p))return;
 const {cx,cy}=m,at=world(b,cut.x-cx,cut.y-cy),mass=b.mass;
 const {x,y}=b.position,{x:vx,y:vy}=b.velocity,spin=b.angularVelocity;
 o.sheet=Surface.commit(o.sheet,null,Iron,Flex,cut.lips);
 const parts=replace(sim,b,m,masks.map(q=>q.cells),'edit',shapes.map((q,i)=>Object.assign(q,masks[i])));
 for(let i=0;i<parts.length;i++){
  const p=parts[i];
  if(!p.art.fuelBase)Body.setMass(p,mass*masks[i].cells.size/m.cells.size);inertia(p);
  p.positionImpulse.x=p.positionImpulse.y=0;
  Body.setVelocity(p,{x:vx-spin*(p.position.y-y),y:vy+spin*(p.position.x-x)});
  p.art.nextImpact=sim.t+.18;
  p.art.torn=true;
  if(p.art.mesh.cells.size<=54)p.art.chipAge=0
 }
 sim.lab.fibre(parts[0],parts[1],at,cut.width)
}
function afterCut(part){
 const o=part.art;
 delete o.fade;
 if(o.kind==='wood'){
  o.inspectNeck=true;
  if(smallChip(o.mesh))o.chipAge=0;
  else delete o.chipAge
 }
}
function step(sim,b){
 const o=b.art;
 if(o.broken||o.brittle)return;
 if(o.kind==='wood'&&o.chipAge!=null){delete o.chipAge;delete o.fade}
 else if(o.chipAge!=null&&looseChip(sim,b))return;
 if(o.inspectNeck&&b.label==='wood')delete o.inspectNeck;
 if(o.flex&&o.flex.kind!==b.label){delete o.flex;delete o.strikes}
 if(o.fracturing){
  const hit=o.fracturing;o.fracturing=null;
  if(b.label==='coal'||b.label==='brick'||b.label==='stone')fracture(sim,b,hit);
  if(!(sim.liveBodies?sim.liveBodies.has(b):sim.bodies.includes(b)))return
 }
 if(o.relax?.elastic){
  if(sim.t>=o.relax.at)o.relax=null;
  return
 }
 if(o.relax&&o.relax.at<=sim.t&&!sim.grab?.parts.some(p=>p.b===b)){
  const info=o.relax;
  o.relax=info.next;
  const mass=b.mass;
  if(info.primitive){
   const m=geometry(info.cells);m.primitive=info.primitive;if(info.inner)m.inner=info.inner;
   rebuild(sim,b,m,world(b,m.cx-o.mesh.cx,m.cy-o.mesh.cy),b.angle,{...b.velocity},b.angularVelocity);
   for(const j of sim.lab.nails(b))sim.lab.bind(j,b)
  }else replace(sim,b,o.mesh,[info.cells],'recover');
  if(!b.isStatic){Body.setMass(b,mass);inertia(b)}
  if(!o.relax)o.nextImpact=sim.t+.07;
  return
 }
 if(o.strikes){
  if(o.flex||!o.mesh)for(const hit of o.strikes.values())onBeamImpact(sim,b,hit);
  o.strikes=null
 }
 const force=o.impact;
 if(!force){
  const r=o.flex;
  if(r&&(!r.resting161||r.idle<4||r.pulse||r.follow)){
   r.resting161=false;stepBeam(sim,b,r)
  }
  return
 }
 o.impact=null;
 if(sim.grab?.parts.some(p=>p.b===b))return;
 const m=o.mesh||stock(b),{x,y,p,intensity,profile,hard}=force;
 if(b.label==='iron'){bendMetal(sim,b,m,force);return}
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
  replace(sim,b,m,groups,'edit');
  return
 }
 if(changed.size<m.cells.size*.5||split(changed).length!==1)return;
 if(profile[2]){
  const mid=new Set(changed);
  for(const i of removed)if((X(i)+.5-cx)*x+(Y(i)+.5-cy)*y>depth*.32)mid.add(i);
  o.relax={cells:mid,at:sim.t+profile[2]*.55,next:{cells:m.cells,primitive:m.primitive,inner:m.inner,at:sim.t+profile[2],next:null}}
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
// Editor primitives and material unions use the same local coordinates as
// the eraser. A pure ellipse gets a smooth convex collider until edited.
function primitive(type,w,h){
 const cells=new Set(),ellipse=type==='ellipse'||type==='ring';
 if(type==='ring'){w=Math.max(9,w);h=Math.max(9,h)}
 const inner=type==='ring'?Math.min(.7,1-4/Math.min(w,h)):0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const r2=ellipse?sq((x+.5)*2/w-1)+sq((y+.5)*2/h-1):0;
  if(r2<=1&&r2>=inner*inner)cells.add(key(x,y))
 }
 const m=geometry(cells);m.primitive=type;if(inner)m.inner=inner;
 return m
}
function create(sim,kind,type,box,settings={}){
 if(!pens.has(kind))return;
 const {x,y,w,h}=box;
 const b=sim.add(kind,x+w/2,y+h/2,0,0,{...settings,drawing:true});
 if(!b)return;
 const m=primitive(type,Math.max(3,Math.round(w*N/sim.size)),Math.max(3,Math.round(h*N/sim.size)));
 const area=m.cells.size/(N*N);
 Object.assign(b.art,{custom:true,fuelArea:area});
 if(kind==='sponge')b.art.capacity=Math.max(1,Math.round(area*216));
 rebuild(sim,b,m,{x:x+w/2,y:y+h/2},0,{x:0,y:0},0);
 if(kind==='wood'||kind==='stone')initSurface(b,settings.seed);
 return overlap(sim,b)
}
function project(m,b,a,base,contact,sim,fields){
 // Resample the incoming mask in the receiving body's local grid. Sampling
 // backwards keeps solid areas filled even when the objects are rotated.
 const d=b.art.s/a.art.s,c=Math.cos(b.angle-a.angle)*d,s=Math.sin(b.angle-a.angle)*d;
 const off=local(a,b.position),ox=base.cx+off.x,oy=base.cy+off.y;
 const out=new Set();
 // Plastic flows sideways as it is pressed into the contact. Keep the
 // contact stationary, and skip distortion of parts pinned to the world.
 let press=1,nx=0,ny=0,px=0,py=0;
 if(contact?.nx!=null&&!sim.lab.nails(b).length){
  const co=Math.cos(a.angle),si=Math.sin(a.angle);
  nx=co*contact.nx+si*contact.ny;
  ny=co*contact.ny-si*contact.nx;
  const speed=Math.abs((a.velocity.x-b.velocity.x)*contact.nx+(a.velocity.y-b.velocity.y)*contact.ny);
  press=1-Math.min(.31,speed/sim.size*1.35);
  const p=local(a,contact);px=p.x+base.cx;py=p.y+base.cy
 }
 function warp(x,y,k){
  if(k===1)return [x,y];
  const along=((x-px)*nx+(y-py)*ny)*k,side=((y-py)*nx-(x-px)*ny)/k;
  return [px+along*nx-side*ny,py+along*ny+side*nx]
 }
 const pts=[[m.left,m.top],[m.right,m.top],[m.left,m.bottom],[m.right,m.bottom]].map(([x,y])=>
  warp(ox+(x-m.cx)*c-(y-m.cy)*s,oy+(x-m.cx)*s+(y-m.cy)*c,press));
 const xx=pts.map(p=>p[0]),yy=pts.map(p=>p[1]);
 const x0=Math.floor(Math.min(...xx)),x1=Math.ceil(Math.max(...xx)),y0=Math.floor(Math.min(...yy)),y1=Math.ceil(Math.max(...yy));
 for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
  const [rx,ry]=warp(x+.5,y+.5,1/press),u=rx-ox,v=ry-oy;
  const i=key(Math.floor(m.cx+(u*c+v*s)/(d*d)),Math.floor(m.cy+(v*c-u*s)/(d*d)));
  if(!m.cells.has(i))continue;
  const j=key(x,y);out.add(j);
  for(const {source,mapped} of fields)if(source.has(i))mapped.set(j,source.get(i))
 }
 return out
}
function join(sim,a,b,contact){
 if(a===b||!sim.bodies.includes(a)||!(sim.liveBodies?sim.liveBodies.has(b):sim.bodies.includes(b))||a.label!==b.label)return false;
 // Carry wet patches and combustion through the very same transform as
 // their material. In particular, never ignite the centre of a new stroke.
 const fields=[];
 for(const name of ['damp','embers','front','temper','quenched','charred']){
  const source=b.art[name];
  if(source?.size)fields.push({name,source,mapped:new Map()})
 }
 const base=a.art.mesh||stock(a),other=b.art.mesh||stock(b),part=project(other,b,a,base,contact,sim,fields);
 let shared=false;
 for(const i of part)if(base.cells.has(i)){shared=true;break}
 if(!shared&&!contact)return false;
 const cells=new Set(base.cells);
 for(const i of part)cells.add(i);
 if(contact){
  const p=local(a,contact),center={x:p.x+base.cx,y:p.y+base.cy};
  stamp(cells,center,center,2.1,false)
 }
 const v={x:(a.velocity.x*a.mass+b.velocity.x*b.mass)/(a.mass+b.mass),
          y:(a.velocity.y*a.mass+b.velocity.y*b.mass)/(a.mass+b.mass)};
 const water=(a.art.water||0)+(b.art.water||0),heat=Math.max(a.art.heat,b.art.heat);
 const wasLit=a.art.fire;
 replace(sim,a,base,[cells],'edit');
 if(fields.length)a.art.edgeSources=null;
 if(a.art.capacity)a.art.water=Math.min(a.art.capacity,water);
 for(const {name,mapped} of fields){
  const dest=a.art[name]??=new Map();
  for(const [i,value] of mapped)dest.set(i,combineField(name,value,dest.get(i)))
 }
 if(fields.length||a.art.embers?.size){
  const o=a.art;
  if(o.damp?.size)for(const i of o.damp.keys()){
   quench(o,i);o.front?.delete(i);
   if(o.charred?.has(i))o.charred.set(i,Math.min(o.charred.get(i),sim.t-Ash.config.glow-.01))
  }
  reconcileBurn(o);
  o.fire=!!(o.charring||o.embers?.size);
  if(!wasLit&&o.fire){o.burnWait=b.art.burnWait||0;o.fireSource=b.art.fireSource}
 }
 if(b.art.charring&&!a.art.fire)sim.ignite(a);
 a.art.heat=heat;
 if(a.art.charred?.size||a.art.quenched?.size||a.art.embers?.size){
  const o=a.art;
  if(o.charred?.size)o.lastGlow=Math.max(o.lastGlow??-Infinity,b.art.lastGlow??-Infinity);
  Ash.properties(a,a.art.mesh)
 }
 sim.lab.transfer(b,a);
 sim.remove(b);
 Body.setVelocity(a,v);
 return true
}
function overlap(sim,b){
 if(!b||!pens.has(b.label))return b;
 for(const a of [...sim.bodies]){
  if(a===b||a.label!==b.label||a.bounds.min.x>b.bounds.max.x||a.bounds.max.x<b.bounds.min.x||
   a.bounds.min.y>b.bounds.max.y||a.bounds.max.y<b.bounds.min.y)continue;
  join(sim,b,a)
 }
 return b
}
function bounds(b){
 const o=b.art,m=o.mesh,d=o.s/N;
 if(m)return {x:(m.left-m.cx)*d,y:(m.top-m.cy)*d,w:(m.right-m.left)*d,h:(m.bottom-m.top)*d};
 const k=b.label==='bomb'?.89:1;
 const w=o.width*o.s*k,h=o.height*o.s*k;
 return {x:-w/2,y:-h/2,w,h}
}
// Resize the material outline, never a magnified stencil. Capture a drawn
// edge at its native resolution once, before the first pointer movement.
function resizeFrame(b,m){
 if(m.primitive)return m;
 let loops=m.loops||(m.rim&&[m.rim]),convex=m.convexResize;
 if(!b.art.mesh){
  convex=true;
  const w=m.right,h=m.bottom;
  const r=Math.min(w,h)*(b.label==='brick'?.14:b.label==='glass'?.1:.196);
  const arc=[];
  for(let i=0;i<=8;i++)arc.push(r*(1-Math.cos(i*Math.PI/16)));
  const loop=[];
  for(let j=0;j<4;j++)for(let i=0;i<=8;i++){
   const x=arc[i],y=arc[8-i];
   loop.push([[w-y,x],[w-x,h-y],[y,h-x],[x,y]][j])
  }
  loops=[loop]
 }else if(m.segment){
  const {a,b,r}=m.segment,theta=Math.atan2(b.y-a.y,b.x-a.x)-Math.PI/2;
  const loop=[];
  for(const [centre,start] of [[b,theta],[a,theta+Math.PI]]){
   for(let j=0;j<=16;j++){
    if(a.x===b.x&&a.y===b.y&&j===16)continue;
    const t=start+Math.PI*j/16;
    loop.push([centre.x+r*Math.cos(t),centre.y+r*Math.sin(t)])
   }
  }
  convex=true;loops=[loop]
 }else if(!loops){
  loops=ironPaths({base:m,start:0,vertical:false,width:m.right-m.left},.96)
 }
 let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
 for(const loop of loops)for(const [x,y] of loop){
  left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y)
 }
 return {loops,left,top,right,bottom,convex}
}
function resizeSkin(m,frame,w,h,ax,ay){
 const point=([x,y])=>[(x-frame.left)*ax,(y-frame.top)*ay];
 const paths=loops=>loops.map(loop=>loop.map(point));
 const loops=paths(frame.loops),faces=m.faces&&paths(m.faces);
 // A resized block or straight stroke is convex. A single contact
 // polygon avoids dozens of narrow bodies and their internal seams.
 const skin=frame.convex?{loops,rim:loops[0],cx:w/2,cy:h/2,convexResize:true,
  rects:[{x:0,y:0,w,h,points:loops[0]}]}:woodContact(faces||loops,h>w);
 if(!skin)return;
 // Sample the continuous geometry at the destination resolution for the
 // eraser, thermal fields, fracture solver and granular contacts.
 const cells=new Set();
 for(const [y,row] of ironRows(faces||loops)){
  row.sort((a,b)=>a-b);
  for(let j=1;j<row.length;j+=2){
   for(let x=Math.ceil(row[j-1]-.5);x<row[j]-.5;x++)cells.add(key(x,y))
  }
 }
 if(!cells.size)return;
 if(faces)setSkin(skin,loops,faces);
 if(m.sheetCut)skin.sheetCut=true;
 const lines=frame.lines||m.lines,scars=frame.scars||m.scars;
 if(lines)skin.lines=paths(lines);
 if(scars)skin.scars=scars.map(s=>{
  const scar={...s,a:point(s.a),b:point(s.b)};
  if(s.tool&&s.rest)scar.rest=Surface.transform(s.rest,(xy,j)=>{
   xy[j]=(xy[j]-frame.left)*ax;xy[j+1]=(xy[j+1]-frame.top)*ay
  });
  return scar
 });
 return Object.assign(skin,{cells,left:0,top:0,right:w,bottom:h})
}
function startResize(sim,b,sx,sy){
 const box=bounds(b),o=b.art;
 const fixed={x:box.x+(sx<0?box.w:0),y:box.y+(sy<0?box.h:0)};
 const anchor=world(b,fixed.x*N/o.s,fixed.y*N/o.s);
 const pins=sim.lab.nails(b).map(j=>({j,p:local(b,j.pointA)}));
 const mask=o.mesh||stock(b);
 const frame=(pens.has(b.label)||['soil','mud'].includes(b.label))?resizeFrame(b,mask):null;
 if(o.flex?.fronts?.length&&o.mesh?.loops&&frame?.loops){
  // Keep the live crack anchors when freezing a flexed body.
  const snapshot={loops:frame.loops};
  // carry normally drops the through-cut. Resizing keeps every partial front.
  const fronts=o.flex.fronts.map(f=>f.tool&&f.rest?
   {...f,fixed:{xy:Surface.project(f.rest,o.flex,Iron,Flex,f).slice()}}:f);
  Fracture.carry({fronts},frame.loops,[snapshot]);
  if(snapshot.scars)Object.assign(frame,{scars:snapshot.scars,lines:snapshot.lines})
 }
 const part=sim.grab?.members.get(b);
 const handle=part&&local(b,{x:b.position.x-part.dx,y:b.position.y-part.dy});
 return {b,sx,sy,box,anchor,fixed,pins,handle,angle:b.angle,
  art:{...o},mask,frame,patches:new Map(),
  surface:o.sheet&&Surface.commit(o.sheet,o.flex,Iron,Flex)}
}
function resize(sim,session,p,locked){
 const {b,sx,sy,box,anchor,fixed,pins,angle,art,mask}=session;
 if(b.art.chipAge!=null){delete b.art.chipAge;delete b.art.fade}
 const co=Math.cos(angle),si=Math.sin(angle),dx=p.x-anchor.x,dy=p.y-anchor.y;
 const min=sim.size*.17;
 let w=Math.max(min,Math.min(sim.w,sx*(dx*co+dy*si))),h=Math.max(min,Math.min(sim.h,sy*(dy*co-dx*si)));
 if(locked){
  const f=Math.min(Math.max(w/box.w,h/box.h),sim.w/box.w,sim.h/box.h);
  w=box.w*f;h=box.h*f
 }
 let kx=w/box.w,ky=h/box.h;
 const at=(x,y)=>({x:anchor.x+x*co-y*si,y:anchor.y+x*si+y*co});
 const o=b.art;
 if(session.frame){
  const {frame}=session,limit=mask.primitive==='ring'?9:3;
  const nx=Math.max(limit,Math.round(w*N/o.s)),ny=Math.max(limit,Math.round(h*N/o.s));
  if(nx===session.nx&&ny===session.ny)return;
  const ax=nx/(frame.right-frame.left),ay=ny/(frame.bottom-frame.top);
  const mesh=mask.primitive?primitive(mask.primitive,nx,ny):resizeSkin(mask,frame,nx,ny,ax,ay);
  if(!mesh)return;
  session.nx=nx;session.ny=ny;
  kx=nx*o.s/(N*box.w);ky=ny*o.s/(N*box.h);
  const pos=at((mesh.cx-(sx<0?nx:0))*o.s/N,(mesh.cy-(sy<0?ny:0))*o.s/N);
  if(session.surface){
   o.sheet=Surface.resize(session.surface,frame,nx,ny,sx,sy,session.patches)
  }else o.patternSize=art.patternSize||[mask.right-mask.left,mask.bottom-mask.top];
  o.custom=true;o.relax=o.impact=null;o.skin=o.embers=null;delete o.carbon;
  if(art.damp||art.embers||art.temper||art.quenched||art.charred){
   for(const field of ['damp','embers','front','temper','quenched','charred']){
    if(!art[field]?.size)continue;
    const remap=new Map();
    for(const i of mesh.cells){
     const old=key(mask.left+Math.floor((X(i)+.5)*(mask.right-mask.left)/nx),
      mask.top+Math.floor((Y(i)+.5)*(mask.bottom-mask.top)/ny));
     if(art[field].has(old))remap.set(i,art[field].get(old))
    }
    o[field]=remap
   }
   o.fire=!!(o.charring||o.embers?.size)
  }
  o.edgeSources=o.spots=null;
  o.fuelArea=mesh.cells.size/(N*N);
  for(const k of ['units','capacity','released'])if(art[k])o[k]=Math.max(1,Math.round(art[k]*kx*ky));
  if(o.capacity)o.water=Math.min(art.water,o.capacity);
  rebuild(sim,b,mesh,pos,angle,{x:0,y:0},0);
  if(o.fuelBase)Ash.properties(b,mesh)
 }else{
  const pin=b.isStatic;
  if(pin)Body.setStatic(b,false);
  Body.setAngle(b,0);Body.scale(b,art.width*kx/o.width,art.height*ky/o.height);
  o.width=art.width*kx;o.height=art.height*ky;
  Body.setAngle(b,angle);Body.setPosition(b,at(sx*w/2,sy*h/2));
  Body.setVelocity(b,{x:0,y:0});Body.setAngularVelocity(b,0);
  if(b.label==='spring')Body.setInertia(b,Infinity);
  if(pin)Body.setStatic(b,true);
  sim.contain(b)
 }
 const held=sim.grab?.members.get(b);
 if(held&&session.handle){
  const q=session.handle;
  sim.rebindGrip(sim.grab,held,b,at((q.x*o.s/N-fixed.x)*kx,(q.y*o.s/N-fixed.y)*ky))
 }
 for(const {j,p:q} of pins){
  const goal=at((q.x*o.s/N-fixed.x)*kx,(q.y*o.s/N-fixed.y)*ky);
  sim.lab.bind(j,b,goal)
 }
 sim.wakeStack()
}
// A wide face can lose several patches in one tick. For compact masks
// mark the remaining cells in a padded bitmap, avoiding a second Set of
// the whole body and four hash deletes per cell in the flood fill.
let scratch=new Uint8Array(0);
function remnants(m,cuts){
 const pitch=m.right-m.left+2,n=pitch*(m.bottom-m.top+2);
 if(m.cells.size<128||n>m.cells.size*5||n>1e6){
  const cells=new Set(m.cells);
  for(const id of cuts)cells.delete(id);
  return cells.size===m.cells.size?null:split(cells,true)
 }
 if(scratch.length<n)scratch=new Uint8Array(n);
 const map=scratch,base=key(m.left-1,m.top-1);
 const offset=id=>id-base-(Y(id)-m.top+1)*(stride-pitch);
 map.fill(0,0,n);
 for(const id of m.cells)map[offset(id)]=1;
 let changed=false;
 for(const id of cuts)if(m.cells.has(id)){map[offset(id)]=0;changed=true}
 if(!changed)return null;
 const groups=[];
 for(const start of m.cells){
  const k=offset(start);
  if(!map[k])continue;
  map[k]=0;
  const group=new Set([start]);
  // Preserve the usual component order, including ties at corners.
  for(const id of group){
   const j=offset(id);
   if(map[j+1]){map[j+1]=0;group.add(id+1)}
   if(map[j-1]){map[j-1]=0;group.add(id-1)}
   if(map[j+pitch]){map[j+pitch]=0;group.add(id+stride)}
   if(map[j-pitch]){map[j-pitch]=0;group.add(id-stride)}
  }
  groups.push(group)
 }
 return groups.sort((a,b)=>b.size-a.size)
}
function corrode(sim,b,hits){
 if(b.label==='glass')return;
 const m=b.art.mesh||stock(b),cuts=new Set();
 for(const p of hits){
  const q=local(b,p);q.x+=m.cx;q.y+=m.cy;
  stamp(cuts,q,q,1.42,false)
 }
 const parts=remnants(m,cuts);
 if(!parts)return;
 const groups=parts.filter(g=>g.size>=4);
 replace(sim,b,m,groups,'edit')
}
function blastDamage(sim,b,center,small){
 const m=b.art.mesh||stock(b),p=local(b,center),s=b.art.s;
 const cx=p.x+m.cx,cy=p.y+m.cy;
 let min=Infinity,hit;
 for(const [x,y,u,v] of boundary(m)){
  const a=(x+u)/2,b=(y+v)/2,d=sq(a-cx)+sq(b-cy);
  if(d<min){min=d;hit={x:a,y:b,nx:y-v,ny:u-x}}
 }
 const distance=Math.sqrt(min)*s/N,range=sim.size*(small?1.12:2.55);
 if(distance>range)return false;
 const power=1-distance/range;
 if(deformable(b)&&!b.isStatic&&power>0){
  const at=world(b,hit.x-m.cx,hit.y-m.cy),dx=at.x-center.x,dy=at.y-center.y;
  const length=Math.hypot(dx,dy)||1;
  sim.p2.pulse(b,at,dx/length,dy/length,power*(small?1700:3800))
 }
 return false
}

// Rasterise connected drops in world space, including the thin bridges
// between adjacent drops. Build a single editable body at the melt's pose.
function castGlass(sim,batch){
 const d=sim.size/N,cells=new Set();
 let vx=0,vy=0;
 for(const {p,parent} of batch){
  const a={x:p.x/d,y:p.y/d},b=parent?{x:parent.x/d,y:parent.y/d}:a;
  stamp(cells,a,b,1.42,false);
  vx+=p.vx;vy+=p.vy
 }
 const mesh=geometry(cells),pos={x:mesh.cx*d,y:mesh.cy*d};
 const body=sim.add('glass',pos.x,pos.y,0,0,{generated:true});
 if(!body)return false;
 body.art.fromSand=true;body.art.custom=true;body.art.heat=.24;
 rebuild(sim,body,mesh,pos,0,{x:vx/batch.length,y:vy/batch.length},0);
 return true
}
// A bite removes only cells inside the visible mouth, in order of distance.
// Limit the rate even if the hole appears directly on top of a small object.
function consume(sim,b,hole){
 const p=local(b,hole.position),o=b.art,h=hole.art;
 const r=h.s*.48*N/o.s,angle=b.angle-hole.angle;
 const co=Math.cos(angle),si=Math.sin(angle);
 const metric=(u,v)=>sq((u*co-v*si)/h.width)+sq((u*si+v*co)/h.height);
 if(!pens.has(b.label)&&!['soil','mud'].includes(b.label)){
  const dx=Math.max(0,Math.abs(p.x)-o.width*N*.46)*Math.sign(p.x);
  const dy=Math.max(0,Math.abs(p.y)-o.height*N*.46)*Math.sign(p.y);
  if(metric(dx,dy)>r*r)return false;
  o.consumed=(o.consumed||0)+1;
  if(o.consumed>=12)sim.remove(b);
  else sim.scaleSolid(b,.865);
  return true
 }
 const m=o.mesh||stock(b),cx=p.x+m.cx,cy=p.y+m.cy;
 // Process shells inside out: cells at the rim fill vacancies left by
 // the preceding shell. This moves real material into a hollow centre.
 const mobile=!b.isStatic&&!sim.lab.nails(b).length;
 const shells=[],reach=r+N*sim.size/o.s*.85;
 const inside=p.x+m.cx>=m.left&&p.x+m.cx<=m.right&&p.y+m.cy>=m.top&&p.y+m.cy<=m.bottom;
 let nearest=Infinity;
 for(const i of m.cells){
  const d=metric(X(i)+.5-cx,Y(i)+.5-cy);
  if(!inside&&d>reach*reach)continue;
  const band=Math.floor(Math.sqrt(d)*2);
  (shells[band]??=[]).push(i);
  nearest=Math.min(nearest,d)
 }
 if(!Number.isFinite(nearest)||(!mobile&&nearest>r*r))return false;
 const cells=new Set(m.cells);
 let quota=Math.max(3,Math.min(Math.ceil(m.cells.size*.24),
  Math.round((18+Math.min(64,m.cells.size/100))*h.width*h.height)));
 let changed=false;
 for(const layer of shells){
  if(!layer)continue;
  for(const i of layer){
   const dx=cx-X(i)-.5,dy=cy-Y(i)-.5,d=metric(dx,dy);
   if(d<=r*r&&quota>0){
    cells.delete(i);quota--;changed=true;continue
   }
   if(!mobile||d<1)continue;
   const sx=Math.sign(dx),sy=Math.sign(dy)*stride;
   const major=Math.abs(dx)>Math.abs(dy)?sx:sy,minor=major===sx?sy:sx;
   // Prefer axial moves to keep the surface connected. A diagonal move
   // is useful at an oblique edge when both axial neighbours are full.
   const delta=!cells.has(i+major)?major:
    Math.min(Math.abs(dx),Math.abs(dy))>.5&&!cells.has(i+minor)?minor:
    Math.min(Math.abs(dx),Math.abs(dy))>.5&&!cells.has(i+sx+sy)?sx+sy:0;
   if(!delta)continue;
   cells.delete(i);cells.add(i+delta);changed=true
  }
 }
 if(!changed)return false;
 const groups=split(cells).filter(g=>g.size>=4);
 replace(sim,b,m,groups,'edit');
 return true
}

// Read-only diagnostics. Only the recoverable component appears on
// the stress map. A plastic dent remains part of the rest geometry.
const fieldScratch=new WeakMap();
function ironField(b,kind,visit){
 if(kind!=='stress'||!deformable(b))return 0;
 const r=b.art.flex,c=r?.cloud;
 if(!c)return 0;
 let peak=0;
 const law=Fracture.laws[r.kind];
 let values=fieldScratch.get(c);
 if(!values||values.length!==c.n){
  values=new Float32Array(c.n);fieldScratch.set(c,values)
 }else if(!r.strip)values.fill(0);
 if(r.strip){
  for(let i=0;i<c.n;i++){
   const elastic=Math.hypot(c.dx[i]-c.px[i],c.dy[i]-c.py[i]);
   values[i]=r.kind==='iron'?elastic/(1.38*(1-.68*c.hot[i])):
    Math.max(c.res[i]/law.limit,elastic/(law.limit*Math.max(4.5,c.step*.95)))/(c.rims?c.rims[i]:1)
  }
 }else{
  const {a,b:other,inv}=c.gauges;
  for(let k=0;k<a.length;k++){
   const i=a[k],j=other[k];
   const x=c.x[i]-c.x[j],y=c.y[i]-c.y[j];
   const u=x+c.dx[i]-c.dx[j],v=y+c.dy[i]-c.dy[j];
   const pu=x+c.px[i]-c.px[j],pv=y+c.py[i]-c.py[j];
   const yieldAt=law.yield*(c.rims?c.rims[k]:1)*(1-law.heat*.5*(c.hot[i]+c.hot[j]));
   const ref=c.permanent?Math.sqrt(pu*pu+pv*pv)*inv[k]:1;
   const value=Math.abs(Math.sqrt(u*u+v*v)*inv[k]-ref)/yieldAt;
   if(value>values[i])values[i]=value;
   if(value>values[j])values[j]=value
  }
 }
 const m=r.base,scale=r.scale||1;
 for(let i=0;i<c.n;i++){
  const value=values[i];
  peak=Math.max(peak,value);
  if(value<.003)continue;
  const u=c.x[i]+r.start+c.dx[i],v=c.y[i]+c.dy[i];
  const x=m.cx+((r.vertical?v:u)-m.cx)*scale,y=m.cy+((r.vertical?u:v)-m.cy)*scale;
  visit(x,y,Math.max(c.step*1.52,r.strip?r.thickness*.73:0),value)
 }
 return peak
}
function releaseHeat(b){
 const layer=layers.get(b),coal=charcoalLayers.get(b);
 if(layer){heatBuffers.delete(layer);layers.delete(b);layer.width=layer.height=1}
 if(coal){coal.canvas.width=coal.canvas.height=1;charcoalLayers.delete(b)}
 dryBurnLayers.delete(b)
}
function area2(b){
 const o=b.art;
 return o.mesh?.metric?.area*(o.s/N)**2||b.area||o.s*o.s*o.width*o.height
}
const Shapes={Ash,area2,boundary,replace,rebuild,fuelMask,pressureMask162,occupied162,releaseHeat,refineSupport,holdFields,materialPick,bindHandle,followHandle,splinters,initWood:initSurface,initSurface,grainAngle,setGrain,deformable,ironField,displace,bendHandle,pullHandle,stepBeam,pressBeams,ParticleWalls,thermalContact,conduct,metalAt,wetFuel,warmFuel,heatFuel,strike,burn,kindle,scorch,prepareGlow,castGlass,contains,consume,create,overlap,join,bounds,startResize,resize,corrode,blastDamage,draw,erase,step,impact,probe,reaches,world,local,outline,inertia,pens,N};
if(typeof module!=='undefined')module.exports=Shapes;else root.Shapes=Shapes
})(globalThis,typeof require==='function'?require('./world.js'):globalThis.KubikiWorld);

