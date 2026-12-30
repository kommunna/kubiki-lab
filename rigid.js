'use strict';
// Kubiki rigid-body step. Owns contacts, joints and sleep.
// Reuses the world registry. No global overrides or parallel copies of the world.
// Integration, resolver conventions and event order adapted from Matter.js
// 0.20.0 by Liam Brummitt, MIT. See vendor/Matter-LICENSE.txt.
(function(root,Runtime,Contours){
const Joints=typeof require==='function'?require('./joints.js'):root.Joints;
const {Sleeping,PairStore}=typeof require==='function'?require('./contacts.js'):root.Contacts;
const {World,Events}=Runtime;
const now=()=>typeof performance!=='undefined'?performance.now():Date.now();
// Values tuned for one 60 Hz tick. Retain the thresholds used by saved scenes.
const positionDamping=.9,positionMemory=.8,frictionScale=5,restSpeed=2,slideSpeed=Math.sqrt(6);
const Geometry=typeof require==='function'?require('./geometry.js'):root.Geometry;
const {Body}=typeof require==='function'?require('./bodies.js'):root.RigidBodies;
const {transform}=Geometry;
function integrate(bodies,dt,g,frame){
 const scale=g.scale??.001,gravity=(g.x||g.y)&&scale;
 for(let i=0;i<bodies.length;i++){
  const b=bodies[i];
  if(b.isStatic||b.isSleeping)continue;
  if(gravity){b.force.y+=b.mass*g.y*scale;b.force.x+=b.mass*g.x*scale}
  if(dt<=0)continue;
  const h=dt*b.timeScale,h2=h*h,ratio=h/(b.deltaTime||h);
  const drag=1-b.frictionAir*(h/Runtime.delta);
  const p=b.position,prev=b.positionPrev,v=b.velocity;
  v.x=(p.x-prev.x)*ratio*drag+b.force.x/b.mass*h2;
  v.y=(p.y-prev.y)*ratio*drag+b.force.y/b.mass*h2;
  prev.x=p.x;prev.y=p.y;p.x+=v.x;p.y+=v.y;b.deltaTime=h;
  b.angularVelocity=(b.angle-b.anglePrev)*drag*ratio+b.torque/b.inertia*h2;
  b.anglePrev=b.angle;b.angle+=b.angularVelocity;
  transform(b,v.x,v.y,b.angularVelocity,frame)
 }
}
function applyPositions(bodies,frame){
 for(let i=0;i<bodies.length;i++){
  const b=bodies[i],p=b.positionImpulse,x=p.x,y=p.y;
  b.totalContacts=0;
  if(!x&&!y)continue;
  b.position.x+=x;b.position.y+=y;
  Geometry.translate(b,x,y,frame);
  b.positionPrev.x+=x;b.positionPrev.y+=y;
  if(x*b.velocity.x+y*b.velocity.y<0){p.x=0;p.y=0}
  else{p.x*=positionMemory;p.y*=positionMemory}
 }
}
// Fixed-tick contact solver. Geometry, inverse effective masses and
// contact counts are constant within *one* set of iterations. Position
// corrections change before the joint pass, so rebuild the lever arms
// after that pass. Keep the warm-start impulses on the actual contacts.
// Compatible with Matter.js 0.20 (MIT, vendor/Matter-LICENSE.txt).
// Velocity layout per pair: list index, normal (2), friction (2),
// restitution, separation, support count, then two sets of lever arms
// (4), inverse effective mass (1) and cached impulses (2). The first
// row of a batch stores its exclusive end at offset 22.
const stride=23;
// One pressure constraint per ordered pair of bodies and exact normal.
// The projection is identical for every contact on this manifold. Keep
// its two products separate to preserve the addition order at each depth.
// Per-point weights still apply in creation order, including multiple
// contacts on separated feet. Merging their arms would change torque.
function preparePositions(state,list,dt,grip,damping,faces=list.length){
 const scale=Math.min(1,Math.max(0,dt/Runtime.delta)),factor=positionDamping*(damping||1);
 if(state.data.length<list.length*stride){
  const n=Math.max(16,2**Math.ceil(Math.log2(list.length)));
  state.data=new Float64Array(stride*n);
  state.faces=new Float64Array(8*n);
  state.points=new Float64Array(4*n);
  state.runs=new Uint32Array(n);
  state.index=new Int32Array(n)
 }
 const r=state.points,f=state.faces;
 // Face numbers refer to the unpartitioned detector output.
 if(list.length){
  if(state.index.length<faces)state.index=new Int32Array(faces);
  state.index.fill(-1,0,faces)
 }
 const index=state.index,runs=state.runs;
 state.loaded=false;
 let ownerA,ownerB,drive=0,chips=false;
 let k=0,g=0,lastA,lastB,outerDepth,outerAxis,first=0,groups=0,duplicates=0;
 for(let i=0;i<list.length;i++){
  const p=list[i];
  if(!p.isActive||p.isSensor||p.collision.interior)continue;
  const c=p.collision,a=c.parentA,b=c.parentB;
  let depth=c.depth,axis=null;
  // Only after a real contact: the active triangles of the same solid
  // must not push the grip in opposite directions across an internal seam.
  // Cache a run of parent pairs, never a pose across solver steps.
  if(a!==ownerA||b!==ownerB){
   ownerA=a;ownerB=b;
   drive=grip&&!a.isStatic&&!b.isStatic&&!grip.pins.has(a)&&!grip.pins.has(b)
    ? Number(grip.members.has(a))-Number(grip.members.has(b)):0;
   chips=drive&&a.art?.charPiece&&b.art?.charPiece
  }
  // A pointer is a position constraint. Its correction can be large
  // even when the filtered velocity used by sleep is zero.
  // Detect excessive compression relative to the smaller solid. Never
  // use the area of a sliver of a compound as the size of its owner.
  if(grip&&!state.loaded&&a.parts.length<=2&&b.parts.length<=2&&
     !a.isStatic&&!b.isStatic&&depth*depth>.0169*Math.min(a.area,b.area))state.loaded=true;
  if(chips&&(grip.pending||depth>p.slop*2)){
   const pushed=drive>0?b:a;
   if(pushed.isSleeping||pushed.sleepCounter)Sleeping.set(pushed,false)
  }
  // A fast release can meet the same freshly deformed surface on the
  // next tick. Keep a single outward face for that impact as well.
  if((a.parts.length>1||b.parts.length>1)&&(drive||
     !a.isStatic&&!b.isStatic&&(a.art?.thrown||b.art?.thrown))){
   if(a!==lastA||b!==lastB){
    lastA=a;lastB=b;
    outerDepth=Contours.compact(a)&&Contours.compact(b)?Contours.measure(a,b,state):0;
    outerAxis=state.axis
   }
   if(outerDepth){depth=outerDepth;axis=outerAxis}
  }
  // Once projected onto the parent face, distinct part normals share
  // one pressure constraint. Its depth and both lever arms still reach
  // the velocity pass in the original order.
  const key=axis&&c.patch>=0?c.patch:c.face;
  let j=index[key];
  if(j===-1){
   j=index[key]=g;
   state.a[g/8]=a.positionImpulse;state.b[g/8]=b.positionImpulse;
   f[g]=c.normal.x;f[g+1]=c.normal.y;
   if(axis){
    const sign=axis.x*(b.position.x-a.position.x)+axis.y*(b.position.y-a.position.y)>=0?-1:1;
    f[g]=axis.x*sign;f[g+1]=axis.y*sign
   }
   f[g+2]=a.isStatic||a.isSleeping?0:factor/a.totalContacts;
   f[g+3]=b.isStatic||b.isSleeping?0:factor/b.totalContacts;
   if(drive&&!grip.sealed){
    // A row of parallel faces can only relieve lateral pressure by
    // sliding up. Leave narrow channels and fixed contacts untouched.
    const ratio=depth/grip.span;
    if(ratio>.21&&(a.parts.length===1&&b.parts.length===1||chips&&a.parts.length<=2&&b.parts.length<=2)){
     const u=grip.gravity.x,v=grip.gravity.y,L=Math.hypot(u,v);
     if(L&&Math.abs(f[g]*u+f[g+1]*v)<.5*L){
      const blend=Math.min(1.25,(ratio-.21)*4)*drive/L;
      const x=f[g]+u*blend,y=f[g+1]+v*blend,d=Math.hypot(x,y);
      f[g]=x/d;f[g+1]=y/d
     }
    }
    // A stiff handle will re-apply most of its correction in the next
    // joint pass. Let the movable partner absorb more of a deep overlap
    // now, without changing either body's mass, friction or throw speed.
    if(!grip.safe){
     // On a split stroke each smaller overlap is part of the same push.
     // Yield from the first slice, keeping a finite share on the handle.
     const weight=chips?Math.min(.86,.38+ratio):grip.steps>1?Math.min(.86,.28+ratio)
      :Math.min(.64,Math.max(0,(ratio-.18)*1.7));
     f[g+2]*=1-drive*weight;f[g+3]*=1+drive*weight
    }
   }
   f[g+4]=p.slop*scale;
   f[g+5]=a.isStatic||b.isStatic?2:1;
   g+=8
  }
  // Only fold adjacent rows of the very same face. A later support on
  // the other side of a joint must keep its place in the impulse order.
  if(!k||r[k-3]!==j){first=k>>2;groups++}
  else if(r[k-2]===depth)duplicates++;
  runs[first]=k+4;
  r[k]=i;r[k+1]=j;r[k+2]=depth;
  k+=4
 }
 state.a.length=state.b.length=g/8;
 state.rows=k/4;state.manifolds=g/8;state.batches=0;
 state.pressures=groups;state.duplicates=duplicates;
 state.end=state.rows*stride
}
function projectPressure(state){
 const f=state.faces,A=state.a,B=state.b;
 for(let i=0,j=0;j<state.manifolds*8;j+=8,i++){
  const a=A[i],b=B[i];
  f[j+6]=f[j]*(b.x-a.x);f[j+7]=f[j+1]*(b.y-a.y)
 }
}
function distributePressure(state){
 const r=state.points,f=state.faces,A=state.a,B=state.b,end=state.rows*4,runs=state.runs;
 let changed=false;
 for(let k=0;k<end;){
  const j=r[k+1],i=j/8,stop=runs[k>>2];
  const a=A[i],b=B[i],ma=f[j+2],mb=f[j+3];
  const nx=f[j],ny=f[j+1],slop=f[j+4],factor=f[j+5],dx=f[j+6],dy=f[j+7];
  // Share one pressure calculation for coincident seams. Do not multiply
  // by the count: the original floating-point addition order matters.
  do{
   const depth=r[k+2],gap=depth+dx+dy;
   const p=(gap-slop)*factor,x=nx*p,y=ny*p;
   if(!changed&&Math.abs(p)>1e-10&&(ma||mb))changed=true;
   const ax=x*ma,ay=y*ma,bx=x*mb,by=y*mb;
   do{
    r[k+3]=gap;
    if(ma){a.x+=ax;a.y+=ay}
    if(mb){b.x-=bx;b.y-=by}
    k+=4
   }while(k<stop&&r[k+2]===depth)
  }while(k<stop)
 }
 return changed
}
// Pressure propagation on deeply compressed solid contacts. The regular
// Jacobi pass divides correction by all supports; a wall can cancel most
// of it in a corner. Project positive residuals in both directions,
// sharing displacement with the handle. Never pull a separating pair
// together or use an enclosing hull across a hole.
// Limit the correction to available room at the world boundary now,
// before contain() could clamp two centres to the same corner.
function projectWall(body,imp,x,y,world){
 const bounds=body.bounds;
 if(bounds.min.x+imp.x+x<0||bounds.max.x+imp.x+x>world.w||
    bounds.min.y+imp.y+y<0||bounds.max.y+imp.y+y>world.h){
  let l=Infinity,r=-Infinity,t=Infinity,d=-Infinity;
  const vertices=body.vertices;
  for(let i=0;i<vertices.length;i++){
   const v=vertices[i];l=Math.min(l,v.x);r=Math.max(r,v.x);
   t=Math.min(t,v.y);d=Math.max(d,v.y)
  }
  imp.x=Math.min(world.w-r,Math.max(-l,imp.x+x));
  imp.y=Math.min(world.h-d,Math.max(-t,imp.y+y))
 }else{imp.x+=x;imp.y+=y}
}
function relieve(state,list,world){
 const rows=state.points,f=state.faces,A=state.a,B=state.b,end=state.rows*4;
 for(let pass=0;pass<2;pass++){
  let changed=false;
  for(let k=pass%2?end-4:0;k>=0&&k<end;k+=pass%2?-4:4){
   const j=rows[k+1],a=A[j/8],b=B[j/8],x=f[j],y=f[j+1];
   const gap=rows[k+2]+x*(b.x-a.x)+y*(b.y-a.y);
   rows[k+3]=gap;
   if(gap<=f[j+4])continue;
   const c=list[rows[k]].collision,l=c.parentA,r=c.parentB;
   if(l.parts.length>2||r.parts.length>2)continue;
   const ma=f[j+2]>0,mb=f[j+3]>0;
   if(!ma&&!mb)continue;
   const depth=gap-f[j+4];
   if(ma&&mb&&depth*depth<.0004*Math.min(l.area,r.area))continue;
   const d=ma&&mb?Math.min(depth*.42,.065*Math.sqrt(Math.min(l.area,r.area))):depth;
   if(ma&&mb&&world){
    projectWall(l,a,x*d,y*d,world);projectWall(r,b,-x*d,-y*d,world)
   }else{
    if(ma){a.x+=x*d;a.y+=y*d}
    if(mb){b.x-=x*d;b.y-=y*d}
   }
   changed=true
  }
  if(!changed)break
 }
}
function positions(state,list,iterations,world){
 for(let i=0;i<iterations;i++){
  projectPressure(state);
  if(!distributePressure(state))break
 }
 if(state.loaded&&iterations)relieve(state,list,world)
}
function prepareVelocities(state,list,dt){
 const ratio=dt/Runtime.delta,drag=ratio*ratio*ratio;
 const friction=frictionScale*ratio;
 const r=state.data,points=state.points,faces=state.faces;
 const left=state.left??=[],right=state.right??=[];
 let first=0,prevA,prevB,stick,dragScale,bounce;
 state.armHits=0;
 for(let k=0,m=0;k<state.end;k+=stride,m+=4){
  const pair=list[r[k]=points[m]],c=pair.collision,a=c.parentA,b=c.parentB;
  if(a!==prevA||b!==prevB){
   // Do the pair -> collision -> parent lookup only on this pass.
   // Later velocity iterations read consecutive runs of parent pairs.
   if(k)r[first+22]=k;
   first=k;prevA=left[state.batches]=a;prevB=right[state.batches]=b;state.batches++;
   stick=pair.friction*pair.frictionStatic*friction;
   dragScale=pair.friction*drag;bounce=1+pair.restitution
  }
  // Verlet impulses are displacements. Reduce the seed on a shorter
  // slice; never amplify an impact on return to a longer interval.
  // Keep the existing pressure seed for a distributed multi-span patch.
  // Rescaling every seam independently distorts the net torque on drag.
  const scale=pair.lastDt>dt&&pair.reused&&a.parts.length<=2&&b.parts.length<=2?dt/pair.lastDt:1;
  pair.lastDt=dt;
  r[k+6]=pair.separation=points[m+3];
  r[k+7]=pair.contactCount;
  const jFace=points[m+1];
  const nx=r[k+1]=faces[jFace],ny=r[k+2]=faces[jFace+1],share=1/pair.contactCount;
  r[k+3]=stick;r[k+4]=dragScale;r[k+5]=bounce;
  const cached=pair.reused&&pair.axisX===nx&&pair.axisY===ny;
  pair.axisX=nx;pair.axisY=ny;
  for(let i=0;i<pair.contactCount;i++){
   const j=k+8+7*i,contact=pair.contacts[i],v=contact.vertex;
   const ax=v.x-a.position.x,ay=v.y-a.position.y;
   const bx=v.x-b.position.x,by=v.y-b.position.y;
   const normal=contact.normalImpulse*scale,tangent=contact.tangentImpulse*scale;
   r[j+5]=normal;r[j+6]=tangent;
   if(normal||tangent){
    const x=nx*normal-ny*tangent,y=ny*normal+nx*tangent;
    if(!a.isStatic&&!a.isSleeping){
     a.positionPrev.x+=x*a.inverseMass;a.positionPrev.y+=y*a.inverseMass;
     a.anglePrev+=a.inverseInertia*(ax*y-ay*x)
    }
    if(!b.isStatic&&!b.isSleeping){
     b.positionPrev.x-=x*b.inverseMass;b.positionPrev.y-=y*b.inverseMass;
     b.anglePrev-=b.inverseInertia*(bx*y-by*x)
    }
   }
   // Live vertex references transport the anchor. Reuse its body-relative
   // lever only if both offsets and the actual solver axis agree exactly.
   let armA,armB;
   if(cached&&ax===contact.ax&&ay===contact.ay&&bx===contact.bx&&by===contact.by){
    armA=contact.armA;armB=contact.armB;state.armHits++
   }else{
    contact.ax=ax;contact.ay=ay;contact.bx=bx;contact.by=by;
    armA=contact.armA=ax*ny-ay*nx;armB=contact.armB=bx*ny-by*nx
   }
   r[j]=ax;r[j+1]=ay;r[j+2]=bx;r[j+3]=by;
   r[j+4]=share/(pair.inverseMass+a.inverseInertia*armA*armA+b.inverseInertia*armB*armB)
  }
 }
 r[first+22]=state.end;
 state.threshold=-restSpeed*ratio;
}
// Consecutive manifolds acting on the same ordered pair can share a
// single velocity update. Keep the two-corner sampling points and each
// incremental impulse in the original order, including warm starts.
function solveVelocity(state){
 const r=state.data,threshold=state.threshold,tangentLimit=slideSpeed;
 let k=0,changed=false;
 for(let h=0;h<state.batches;h++){
  const a=state.left[h],b=state.right[h],stop=r[k+22]|0;
  const moveA=!a.isStatic&&!a.isSleeping,moveB=!b.isStatic&&!b.isSleeping;
  const ma=a.inverseMass,mb=b.inverseMass,ia=a.inverseInertia,ib=b.inverseInertia;
  const xA=a.position.x,yA=a.position.y,xB=b.position.x,yB=b.position.y;
  let xa=a.positionPrev.x,ya=a.positionPrev.y,ra=a.anglePrev;
  let xb=b.positionPrev.x,yb=b.positionPrev.y,rb=b.anglePrev;
  for(;k<stop;k+=stride){
   const nx=r[k+1],ny=r[k+2],stickScale=r[k+3],drag=r[k+4],bounce=r[k+5],gap=r[k+6];
   const ax=xA-xa,ay=yA-ya,alpha=a.angle-ra;
   const bx=xB-xb,by=yB-yb,beta=b.angle-rb;
   const end=k+8+7*(r[k+7]|0);
   for(let j=k+8;j<end;j+=7){
    const u=ax-r[j+1]*alpha-(bx-r[j+3]*beta);
    const v=ay+r[j]*alpha-(by+r[j+2]*beta);
    const speed=nx*u+ny*v,slide=-ny*u+nx*v,abs=Math.abs(slide);
    const load=gap+speed;
    const slipping=abs>(load>1?1:load>0?load:0)*stickScale;
    const mass=r[j+4];
    let normal=bounce*speed*mass;
    let tangent=(slipping?(slide>0?1:-1)*Math.min(abs,drag):slide)*mass;
    if(speed<threshold)r[j+5]=0;
    else{
     const before=r[j+5];
     r[j+5]=Math.min(0,before+normal);
     normal=r[j+5]-before
    }
    if(abs>tangentLimit)r[j+6]=0;
    else{
     const before=r[j+6],sum=before+tangent;
     r[j+6]=slipping?Math.max(-abs,Math.min(abs,sum)):sum;
     tangent=r[j+6]-before
    }
    if(!normal&&!tangent)continue;
    changed=true;
    const x=nx*normal-ny*tangent,y=ny*normal+nx*tangent;
    if(moveA){
     xa+=x*ma;ya+=y*ma;ra+=(r[j]*y-r[j+1]*x)*ia
    }
    if(moveB){
     xb-=x*mb;yb-=y*mb;rb-=(r[j+2]*y-r[j+3]*x)*ib
    }
   }
  }
  if(moveA){a.positionPrev.x=xa;a.positionPrev.y=ya;a.anglePrev=ra}
  if(moveB){b.positionPrev.x=xb;b.positionPrev.y=yb;b.anglePrev=rb}
 }
 return changed
}
function storeImpulses(state,list){
 // Drop strong references to destroyed bodies, keep the slots.
 state.left.fill(null,0,state.batches);state.right.fill(null,0,state.batches);
 const r=state.data;
 for(let k=0;k<state.end;k+=stride){
  const pair=list[r[k]];
  for(let i=0;i<pair.contactCount;i++){
   const j=k+8+7*i,contact=pair.contacts[i];
   contact.normalImpulse=r[j+5];contact.tangentImpulse=r[j+6]
  }
 }
}
function notify(engine,name,pairs,event){
 if(pairs.length)Events.emit(engine,name,{pairs,timestamp:event.timestamp,delta:event.delta})
}
// Grow the swept neighbourhood by one layer of load-bearing contacts.
// Both the normal and the centre line must face into the push. Flooding
// every resting contact (including the floor) would take the whole pile.
// This is a scheduling hint only: never apply a cached depth or normal.
function pressurePath(z,engine,count,left,dx,dy){
 const {boxes,queue,far}=z,lookup=z.lookup??=new Map();
 const force=Math.hypot(dx,dy)*.7;
 for(let i=0;i<count+left;i++){
  const box=boxes[i];
  lookup.set(box.b,box);
  box.next??=[];box.next.length=0;box.mark=false
 }
 for(let i=0;i<count;i++)queue[i].mark=true;
 for(const p of engine.pairs.list){
  if(!p.isActive||p.isSensor)continue;
  const c=p.collision,a=c.parentA,b=c.parentB;
  if(a.isStatic||b.isStatic)continue;
  const dot=c.normal.x*dx+c.normal.y*dy;
  if(Math.abs(dot)<force)continue;
  const from=lookup.get(dot<0?a:b),to=lookup.get(dot<0?b:a);
  if(!from?.mark||!to||to.mark)continue;
  const x=to.b.position.x-from.b.position.x,y=to.b.position.y-from.b.position.y;
  if(x*dx+y*dy<=force*Math.hypot(x,y))continue;
  const next=from.next;
  if(next[next.length-1]!==to)next.push(to)
 }
 lookup.clear();
 const start=count;
 for(let i=0;i<start;i++){
  const next=queue[i].next;
  for(let j=0;j<next.length;j++){
   const box=next[j];
   if(!box.mark){box.mark=true;queue[count++]=box}
  }
 }
 z.chain=count-start;
 if(z.chain)for(let i=left-1;i>=0;i--)if(far[i].mark)far[i]=far[--left];
 return count
}
// A slice advances the driven bodies and all their potential neighbours.
// The rest keep their own full tick, including sleep, gravity, friction and
// impact speed. Static walls are available to both sets but never connect them.
const opt149_1=true;
// Exact transitive closure of swept hull boxes. On a large connected bed
// removing each neighbour from a linear list costs O(n²). Sort only scratch
// references, then binary search the last possible start and stop at the
// prefix maximum. The real solver still visits bodies in world order.
// Buffered pressure pushes retain their order-sensitive promotion path.
// Do not connect unrelated islands through empty space inside a tool.
// Bounds include free flight, rotation, gravity and full pointer motion.
// Existing pressure paths always intersect at the current pose.
function adjacent(z,a,b){
 if(!z.refine||a.b.parts.length<24&&b.b.parts.length<24)return true;
 if(Contours.corridors(a,b))return true;
 a.cut=b.cut=true;return false
}
function islands149(z,count,left){
 const {queue,far}=z;
 const sorted=z.ordered??=[];
 sorted.length=left;
 for(let j=0;j<left;j++){
  const q=far[j];q.taken=false;sorted[j]=q
 }
 sorted.sort((a,b)=>a.l-b.l);
 let max=-Infinity;
 for(let i=0;i<left;i++)sorted[i].prefix=max=Math.max(max,sorted[i].r);
 let remaining=left;
 for(let i=0;i<count&&remaining;i++){
  const a=queue[i];
  let lo=0,hi=left;
  while(lo<hi){const m=(lo+hi)>>>1;if(sorted[m].l>a.r)hi=m;else lo=m+1}
  for(let j=lo-1;j>=0;j--){
   const b=sorted[j];
   if(b.prefix<a.l)break;
   if(b.taken||a.l>b.r||a.u>b.d||a.d<b.u||!adjacent(z,a,b))continue;
   queue[count++]=b;b.taken=true;remaining--
  }
 }
 let n=0;
 for(let j=0;j<left;j++)if(!far[j].taken)far[n++]=far[j];
 sorted.length=0;
 return count
}
function partition(engine,seeds,grip,dx,dy,steps,driveSteps=1){
 const bodies=engine.world.bodies,n=bodies.length;
 const z=engine.region??={boxes:[],queue:[],far:[],fast:[],slow:[],sweep:[],
  deferred:[],coarse:new Set(),finePairs:[],coarsePairs:[],solver:{a:[],b:[],data:new Float64Array(0)}};
 const {boxes,queue,far,fast,slow,coarse}=z;
 const heldMass=grip?.parts.length===1?grip.parts[0].b.mass:0;
 const lightLimit=heldMass*.8,heavyLimit=heldMass*5;
 let count=0,left=0,fragments=0,light=0,heavy=0;
 for(let i=0;i<n;i++){
  const b=bodies[i];
  if(b.isStatic)continue;
  if(b.parts.length>1||b.art?.chipAge!=null)fragments++;
  if(b.mass<lightLimit)light++;
  if(b.mass>heavyLimit||b.parts.length>64)heavy++;
  const box=boxes[count+left]??={};
  const v=b.velocity,drive=grip?.members.has(b);
  const x=drive?dx:0,y=drive?dy:0;
  const pad=1+Contours.flightMargin(b,engine.gravity);
  box.b=b;box.cut=false;box.driveX=x;box.driveY=y;
  box.dx0=Math.min(0,x,v.x)-pad;box.dx1=Math.max(0,x,v.x)+pad;
  box.dy0=Math.min(0,y,v.y)-pad;box.dy1=Math.max(0,y,v.y)+pad;
  // Bounds may already include a velocity extension from the previous
  // substep. Derive a tight sweep from the live outer hull only.
  let l=Infinity,r=-Infinity,u=Infinity,d=-Infinity;
  for(const point of b.vertices){
   if(point.x<l)l=point.x;if(point.x>r)r=point.x;
   if(point.y<u)u=point.y;if(point.y>d)d=point.y
  }
  box.l=l+Math.min(0,x,v.x)-pad;box.r=r+Math.max(0,x,v.x)+pad;
  box.u=u+Math.min(0,y,v.y)-pad;box.d=d+Math.max(0,y,v.y)+pad;
  if(drive||seeds.has(b))queue[count++]=box;else far[left++]=box
 }
 // In a dense pile the transitive closure of swept boxes can span the
 // whole table, even when only one chip is fast. Both ends of every
 // possible fast impact are already seeds. Keep a buffer of neighbours
 // around those seeds and the complete path of the grip. Coupled scenes
 // and small islands retain the full flood.
 // The projectile case needs an actual fast pair and a long burst.
 // Outside a drag, only separate an isolated projectile and its target.
 // Keep several concurrent unassisted impacts on the same clock.
 z.buffered=fragments>=32&&steps>driveSteps&&steps>4&&seeds.size>0&&
  (!!grip||seeds.size<=2)&&engine.world.constraints.every(j=>j.fibre);
 // A falling pile can have a single CCD pair while other pieces are
 // still travelling quickly. Keep the whole settling chain together
 // if any bystander crosses a tenth of a block in one ordinary tick.
 if(z.buffered&&!grip)for(let i=0;i<left;i++){
  const b=far[i].b,v=b.velocity,limit=(b.art?.s||60)*.1;
  if(!b.isSleeping&&v.x*v.x+v.y*v.y>limit*limit){z.buffered=false;break}
 }
 // A sustained push can itself request every slice. Keep the original
 // full chain for flicks beyond 1.5 units, thin high-rate crossings,
 // stationary holds, multiple handles, hard stops and linked bodies.
 z.push=!!(grip&&driveSteps>1&&steps===driveSteps&&grip.parts.length===1&&
  !grip.safe&&!grip.sealed&&grip.throwScale==null&&grip.touch&&grip.pending&&grip.travel<=1.5*grip.span&&
  grip.lastTravel>grip.span*.2&&steps<=4&&(dx||dy)&&count+left>=32&&
  !engine.world.constraints.length&&engine.pairs.list.length>=16);
 // A light pile accelerates as a whole. Splitting it repeatedly wakes
 // and deforms its outer layers, costing more than the complete solve.
 // Large inertial differences and intricate shapes can lock the
 // handle between layers. Keep those stacks on a single clock too.
 if(light*2>=count+left||heavy*4>=count+left)z.push=false;
 // A burst of small wood fragments can use the existing buffered
 // partition from the third slice. Both ends of every swept impact
 // remain seeds. Retain the full trajectory and the promotion test.
 const opt=root.__K144;
 if((opt?.stages??7)>=6&&!opt?.no6&&fragments>=16&&!engine.world.constraints.length&&
    steps>=3&&seeds.size&&steps>driveSteps&&grip&&grip.parts.length===1&&grip.parts[0].b.art.charPiece)
  z.buffered=true;
 z.chain=0;
 if(z.push){
  z.buffered=true;
  // Include other moving fronts and spinning neighbours even when
  // they have not yet reached the normal projectile threshold.
  for(let i=left-1;i>=0;i--){
   const q=far[i],b=q.b,v=b.velocity;
   const span=Math.min(q.d-q.u,q.r-q.l,grip.span);
   if(b.isSleeping||(v.x*v.x+v.y*v.y<span*span*.0144&&Math.abs(b.angularVelocity)<.14))continue;
   queue[count++]=q;far[i]=far[--left]
  }
 }
 z.roots=count;
 z.refine=!z.buffered&&heavy>0;

 if(opt149_1&&!z.buffered&&count&&left>=(z.refine?32:96)){
  const total=count+left;
  count=islands149(z,count,left);
  left=total-count
 }else for(let i=0;i<count&&left;i++){
  if(z.buffered&&i===z.roots)break;
  const a=queue[i];
  for(let j=left-1;j>=0;j--){
   const b=far[j];
   if(a.r<b.l||a.l>b.r||a.d<b.u||a.u>b.d||!adjacent(z,a,b))continue;
   queue[count++]=b;far[j]=far[--left]
  }
 }
 if(z.push&&left&&count>z.roots){
  const total=count+left;
  count=pressurePath(z,engine,count,left,dx,dy);
  left=total-count
 }
 if(!count||!left){for(let i=0;i<count+left;i++)boxes[i].b=null;return}
 queue.length=count;far.length=left;
 for(let i=0;i<left;i++)coarse.add(far[i].b);
 for(let i=0;i<n;i++){
  const b=bodies[i];
  if(coarse.has(b))slow.push(b);else fast.push(b)
 }
 z.remaining=steps;z.elapsed=0;z.join=false;z.wake=false;z.first=true;
 engine.local=z
}
// A ricochet or a solver push may change the direction after partitioning.
// In a buffered pile promote threatened neighbours to the fast group.
// In a disconnected island keep the original full synchronisation.
function approaching(z,engine){
 if(!z.far.length)return false;
 const g=engine.gravity;
 const ratio=z.remaining/(z.remaining+z.elapsed);
 const adopted=z.queue.length;
 for(let i=0;i<adopted;i++){
  const a=z.queue[i],b=a.b;
  if(b.isSleeping)continue;
  const p=b.bounds,x=b.velocity.x*ratio,y=b.velocity.y*ratio;
  const pad=Contours.flightMargin(b,g);
  const l=p.min.x+Math.min(x,0)-pad,r=p.max.x+Math.max(x,0)+pad;
  const u=p.min.y+Math.min(y,0)-pad,d=p.max.y+Math.max(y,0)+pad;
  if(a.cut){
   // A previous negative was shape-specific. Check live parts again
   // before allowing another short slice without the remote island.
   a.dx0=Math.min(0,x)-pad;a.dx1=Math.max(0,x)+pad;
   a.dy0=Math.min(0,y)-pad;a.dy1=Math.max(0,y)+pad;
   a.dx0+=Math.min(0,a.driveX);a.dx1+=Math.max(0,a.driveX);
   a.dy0+=Math.min(0,a.driveY);a.dy1+=Math.max(0,a.driveY)
  }
  if(!a.cut&&(!z.buffered||i<z.roots)&&l>=a.l&&r<=a.r&&u>=a.u&&d<=a.d)continue;
  for(let j=z.far.length-1;j>=0;j--){
   const q=z.far[j];
   if(a.cut){
    if(!Contours.corridors(a,q))continue
   }else if(l>q.r||r<q.l||u>q.d||d<q.u)continue;
   // The outer buffer is deliberately allowed to rest on slow
   // neighbours. Synchronise early for a kick that could carry a
   // feature through one of them before their normal update.
   if(z.buffered&&i>=z.roots&&b.art&&q.b.art){
    const o=b.art,t=q.b.art,v=q.b.velocity;
    const span=Math.min(o.s*Math.min(o.width,o.height),t.s*Math.min(t.width,t.height));
    const turn=Math.abs(b.angularVelocity)*o.s*Math.max(o.width,o.height)*ratio+
     Math.abs(q.b.angularVelocity)*t.s*Math.max(t.width,t.height);
    const safe=span*(z.push?.1:.4)-turn;
    if(safe>0&&(x-v.x)**2+(y-v.y)**2<safe*safe)continue
   }
   if(!z.buffered)return true;
   z.queue.push(q);
   z.far[j]=z.far[z.far.length-1];z.far.pop()
  }
 }
 if(z.queue.length>adopted)promote(z,adopted,engine);
 return false
}
function promote(z,first,engine){
 const added=z.added??=[];
 for(let i=first;i<z.queue.length;i++){
  const b=z.queue[i].b;
  added.push(b);z.fast.push(b);z.sweep.push(b);z.coarse.delete(b)
 }
 // Catch up to the end of the current slice exactly once. These bodies
 // had no earlier high-speed hit and cannot be constraint endpoints.
 const h=Runtime.delta*z.elapsed/(z.elapsed+z.remaining);
 if(engine.enableSleeping)Sleeping.update(added,h);
 integrate(added,h,engine.gravity,Geometry.begin());
 for(const b of added){
  Body.updateVelocities(b);b.force.x=b.force.y=b.torque=0
 }
 added.length=0;
 let count=0;
 for(const b of z.slow)if(z.coarse.has(b))z.slow[count++]=b;
 z.slow.length=count;
 // Test the owner pair once per run, even for hundreds of strip
 // contacts. Reactivate its original records in insertion order.
 parkContacts(engine.pairs.list,z,true)
}
// A quiet contact keeps its exact Pair, vertices and warm impulses in
// the pair store, outside the short-step detector and solver lists.
// Only the lists move. Active contacts re-enter through live collision
// detection on promotion or on the common closing step.
function parkContacts(list,z,promoting){
 const waiting=z.deferred,source=promoting?waiting:list;
 let a,b,parked,n=0;
 for(let i=0;i<source.length;i++){
  const p=source[i],c=p.collision;
  if(c.parentA!==a||c.parentB!==b){
   a=c.parentA;b=c.parentB;
   parked=z.coarse.has(a)||z.coarse.has(b)
  }
  if(parked===promoting)source[n++]=p;
  else if(parked)waiting.push(p);
  else list.push(p)
 }
 source.length=n
}
function defer(engine,z){
 parkContacts(engine.pairs.list,z,false);
 for(const b of engine.detector.bodies)if(!z.coarse.has(b))z.sweep.push(b);
 z.first=false
}
function resume(engine,z){
 const list=engine.pairs.list;
 for(let i=0;i<z.deferred.length;i++)list.push(z.deferred[i]);
 z.deferred.length=0
}
function finishLocal(engine){
 const z=engine.local;
 if(!z)return;
 resume(engine,z);
 for(let i=0;i<z.queue.length+z.far.length;i++)z.boxes[i].b=null;
 z.fast.length=z.slow.length=z.sweep.length=z.finePairs.length=z.coarsePairs.length=0;
 z.coarse.clear();engine.local=null
}
// A support on the boundary can be solved on the long clock while its
// other body has just taken a short step. Convert its Verlet displacement
// (including spin) only for that solve, then return to the short clock.
function retime(b,ratio){
 const p=b.position,q=b.positionPrev;
 q.x=p.x-(p.x-q.x)*ratio;q.y=p.y-(p.y-q.y)*ratio;
 b.anglePrev=b.angle-(b.angle-b.anglePrev)*ratio
}
function step(engine,millis,grip){
 const start=now(),{timing,detector,world}=engine;
 const stamp=timing.timestamp,dt=millis*timing.timeScale;
 timing.timestamp+=dt;timing.lastDelta=dt;
 const event={timestamp:timing.timestamp,delta:dt};
 Events.emit(engine,'beforeUpdate',event);
 world.begin(detector);
 try{
  const z=engine.local;
  if(z){
   if(z.first)defer(engine,z);
   z.elapsed++;z.remaining--;
   if(!z.remaining||z.join){
    z.join=true;resume(engine,z)
   }
  }
  advance(engine,z&&!z.join?z.fast:world.readBodies,world.readLinks,event,stamp,grip,z);
  if(z){
   if(z.join)finishLocal(engine);
   else if(z.remaining>1)z.join=z.wake||world.isModified||approaching(z,engine)
  }
 }finally{
  world.end()
 }
 timing.lastElapsed=now()-start
}
// Diagnostic only. Static walls cannot join independent moving groups.
// Count connected components including isolated awake bodies and links.
function islands(bodies,links,list,owner){
 const ids=owner.ids??=new Map();
 if(!(owner.parent?.length>=bodies.length))owner.parent=new Uint32Array(2*bodies.length);
 const root=owner.parent;
 let n=0;
 for(const b of bodies)if(!b.isStatic&&!b.isSleeping){
  ids.set(b,n);root[n]=n;n++
 }
 function unite(a,b){
  let x=ids.get(a),y=ids.get(b);
  if(x===undefined||y===undefined)return;
  while(root[x]!==x)x=root[x]=root[root[x]];
  while(root[y]!==y)y=root[y]=root[root[y]];
  if(x!==y){root[y]=x;n--}
 }
 let a,b;
 for(const p of list)if(p.isActive&&!p.isSensor){
  const c=p.collision;
  if(c.parentA!==a||c.parentB!==b)unite(a=c.parentA,b=c.parentB)
 }
 for(const j of links)unite(j.bodyA,j.bodyB);
 ids.clear();return n
}
function advance(engine,bodies,links,event,stamp,grip,z){
 const {detector,pairs}=engine,dt=event.delta;
 const join=z?.join,fast=join?z.fast:bodies;
 const full=join?(z.remaining?dt*z.elapsed:Runtime.delta):dt;
 if(engine.enableSleeping){
  Sleeping.update(fast,dt);
  if(join)Sleeping.update(z.slow,full)
 }
 if(grip)for(const part of grip.parts)Sleeping.set(part.b,false);
 let frame=Geometry.begin();
 const areas=engine.areas;
 // Subdivided islands keep their own clocks. Only use the live list
 // for a simple whole-world pass without non-local dependencies.
 const live=!z&&areas?.running&&!areas.full&&!areas.changed&&!links.length&&
  bodies.length===areas.sim.bodies.length+areas.sim.walls.length?areas.movers():fast;
 integrate(live,dt,engine.gravity,frame);
 if(join)integrate(z.slow,full,engine.gravity,frame);
 // A callback can change a pose or replace geometry between passes.
 if(engine.events?.beforeSolve?.length)frame=Geometry.begin();
 Events.emit(engine,'beforeSolve',event);
 engine.joints.solve(bodies,links,dt,engine.constraintIterations,frame,grip);
 if(areas?.running)areas.sweep(bodies);
 // If all bodies rest, there can be no new collisions. Still retire
 // old pairs and run callbacks, including sleepers supported by sand.
 let moving=false;
 for(let i=0;i<bodies.length;i++){
  if(!bodies[i].isStatic&&!bodies[i].isSleeping){moving=true;break}
 }
 if(!moving){
  detector.collisions.length=0;
  const w=detector.contours;w.possible=w.tested=w.exact=w.reused=w.rebuilt=0;
  w.indexed=w.pruned=w.cached=0
 }
 // Always keep all raw hits for material events. Only thin out the
 // interior of redundant contact patches between synchronisations.
 detector.contours.reduce=z?.buffered&&!z.push&&!join&&grip?grip.members:null;
 const hits=moving?Contours.search(detector,frame,z&&!join?z.sweep:detector.bodies):detector.collisions;
 detector.contours.reduce=null;
 pairs.update(hits,stamp);
 const list=pairs.list;
 if(engine.enableSleeping){
  Sleeping.afterCollisions(list,areas);
  if(areas?.running)areas.cascade()
 }
 notify(engine,'collisionStart',pairs.collisionStart,event);
 const metrics=engine.areas?.sim.profile?.solver160;
 const startSolve=metrics&&now();
 const state=detector.contours.solver??={a:[],b:[],data:new Float64Array(0)};
 // Include sensors in the legacy support count, but never push against them.
 for(let i=0;i<list.length;i++){
  const p=list[i];
  if(!p.isActive)continue;
  if(p.collision.interior){
   for(let j=0;j<p.contactCount;j++){
    const point=p.contacts[j];point.normalImpulse=point.tangentImpulse=0
   }
   continue
  }
  p.collision.parentA.totalContacts+=p.contactCount;
  p.collision.parentB.totalContacts+=p.contactCount
 }
 const fine=join?z.finePairs:list;
 const boundary=join&&z.buffered?(z.boundary??=new Set()):null;
 if(join)for(let i=0;i<list.length;i++){
  const p=list[i],c=p.collision;
  const a=z.coarse.has(c.parentA),b=z.coarse.has(c.parentB);
  if(!a&&!b){fine.push(p);continue}
  z.coarsePairs.push(p);
  if(boundary&&a!==b&&p.isActive&&!p.isSensor){
   const body=a?c.parentB:c.parentA;
   if(!body.isStatic&&!body.isSleeping)boundary.add(body)
  }
 }
 const damping=Math.min(1,20/engine.positionIterations);
 preparePositions(state,fine,dt,grip,damping,list.length);
 if(join)preparePositions(z.solver,z.coarsePairs,full,null,damping,list.length);
 if(join&&z.push){
  // Sample both sides before accumulating either. Each iteration now
  // propagates pressure through the boundary, in both directions. The
  // two clocks keep their own slop, friction and velocity time scales.
  for(let i=0;i<engine.positionIterations;i++){
   projectPressure(state);projectPressure(z.solver);
   const a=distributePressure(state),b=distributePressure(z.solver);
   if(!a&&!b)break
  }
 }else{
  if(state.end)positions(state,fine,engine.positionIterations,areas?.sim);
  if(join&&z.solver.end)positions(z.solver,z.coarsePairs,engine.positionIterations)
 }
 applyPositions(bodies,frame);
 engine.joints.solve(bodies,links,dt,engine.constraintIterations,undefined,grip);
 if(state.end){
  prepareVelocities(state,fine,dt);
  for(let i=0;i<engine.velocityIterations;i++)if(!solveVelocity(state))break;
  storeImpulses(state,fine)
 }
 if(join){
  const other=z.solver;
  if(other.end){
   if(boundary)for(const b of boundary)retime(b,z.elapsed);
   prepareVelocities(other,z.coarsePairs,full);
   for(let i=0;i<engine.velocityIterations;i++)if(!solveVelocity(other))break;
   storeImpulses(other,z.coarsePairs);
   if(boundary)for(const b of boundary)retime(b,1/z.elapsed)
  }
  boundary?.clear();
  state.rows+=other.rows;state.manifolds+=other.manifolds;state.batches+=other.batches
  state.pressures+=other.pressures;state.duplicates+=other.duplicates
 }
 if(metrics){
  metrics.ms+=now()-startSolve;
  metrics.pairs+=hits.length;metrics.repeat+=pairs.collisionActive.length;
  metrics.anchors+=pairs.reused;
  metrics.hits+=pairs.reused+(moving?detector.contours.cached+detector.contours.faceHits:0)+
   (state.end?state.armHits:0)+(join&&z.solver.end?z.solver.armHits:0);
  if(!z||join)metrics.islands=islands(bodies,links,list,detector.contours.islandMap??={})
 }
 if(areas?.running)areas.sweep(bodies);
 for(let i=0;i<bodies.length;i++)Body.updateVelocities(bodies[i]);
 notify(engine,'collisionActive',pairs.collisionActive,event);
 notify(engine,'collisionEnd',pairs.collisionEnd,event);
 for(let i=0;i<bodies.length;i++){
  const b=bodies[i];b.force.x=0;b.force.y=0;b.torque=0
 }
 Events.emit(engine,'afterUpdate',event);
}
function create(options={}){
 const gravity={x:0,y:1,scale:.001,...options.gravity};
 const timing={timestamp:0,timeScale:1,lastDelta:0,lastElapsed:0,...options.timing};
 const pairs=new PairStore(options.reuseContacts),detector={bodies:[],collisions:[],pairs};
 Contours.attach(detector);
 return {
  world:new World(gravity),gravity,timing,pairs,detector,joints:new Joints.Solver(),
  events:Object.create(null),enableSleeping:options.enableSleeping??false,
  positionIterations:options.positionIterations??6,velocityIterations:options.velocityIterations??4,
  constraintIterations:options.constraintIterations??2
 }
}
function clear(engine){
 finishLocal(engine);
 engine.pairs.clear();engine.region=null;
 Contours.attach(engine.detector,engine.detector.contours.limit);
 engine.world.isModified=true;
 engine.detector.bodies.length=engine.detector.collisions.length=0;
}
const api={create,clear,step,partition,finishLocal};
if(typeof module!=='undefined')module.exports=api;else root.Rigid=api
})(globalThis,typeof require==='function'?require('./world.js'):globalThis.KubikiWorld,
 typeof require==='function'?require('./contours.js'):globalThis.Contours);
