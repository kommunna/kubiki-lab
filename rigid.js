'use strict';
// Kubiki rigid-body step. Owns contacts and sleep. Reuses the world and
// joint constraints. No global overrides or parallel copies of the world.
// Integration, resolver conventions and event order adapted from Matter.js
// 0.20.0 by Liam Brummitt, MIT. See vendor/Matter-LICENSE.txt.
(function(root,M,Contours){
const {Sleeping,PairStore}=typeof require==='function'?require('./contacts.js'):root.Contacts;
const {Common,Composite,Events,Constraint,Detector,Resolver:R}=M;
// Translate, rotate, and refit in a single traversal. All parts of one
// body use the same sin/cos. Preserve arithmetic order at the last bit:
// changing a projection tie can change which corner supports a stack.
function transform(body,dx,dy,angle){
 const c=Math.cos(angle),s=Math.sin(angle),v=body.velocity;
 const cx=body.position.x,cy=body.position.y,parts=body.parts;
 for(let i=0;i<parts.length;i++){
  const p=parts[i],vertices=p.vertices,box=p.bounds;
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(let j=0;j<vertices.length;j++){
   const q=vertices[j];
   let x=q.x+dx,y=q.y+dy;
   if(angle){
    const u=x-cx,w=y-cy;
    x=cx+(u*c-w*s);y=cy+(u*s+w*c)
   }
   q.x=x;q.y=y;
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
  if(angle)for(let j=0;j<p.axes.length;j++){
   const n=p.axes[j],x=n.x;
   n.x=x*c-n.y*s;n.y=x*s+n.y*c
  }
  if(v.x>0)right+=v.x;else left+=v.x;
  if(v.y>0)bottom+=v.y;else top+=v.y;
  box.min.x=left;box.min.y=top;box.max.x=right;box.max.y=bottom
 }
}
function integrate(bodies,dt,g){
 const scale=g.scale??.001,gravity=(g.x||g.y)&&scale;
 for(let i=0;i<bodies.length;i++){
  const b=bodies[i];
  if(b.isStatic||b.isSleeping)continue;
  if(gravity){b.force.y+=b.mass*g.y*scale;b.force.x+=b.mass*g.x*scale}
  if(dt<=0)continue;
  const h=dt*b.timeScale,h2=h*h,ratio=h/(b.deltaTime||h);
  const drag=1-b.frictionAir*(h/Common._baseDelta);
  const p=b.position,prev=b.positionPrev,v=b.velocity;
  v.x=(p.x-prev.x)*ratio*drag+b.force.x/b.mass*h2;
  v.y=(p.y-prev.y)*ratio*drag+b.force.y/b.mass*h2;
  prev.x=p.x;prev.y=p.y;p.x+=v.x;p.y+=v.y;b.deltaTime=h;
  b.angularVelocity=(b.angle-b.anglePrev)*drag*ratio+b.torque/b.inertia*h2;
  b.anglePrev=b.angle;b.angle+=b.angularVelocity;
  transform(b,v.x,v.y,b.angularVelocity)
 }
}
function joints(bodies,links,dt,n){
 // An impulse can outlive a removed pin. Do not skip its decay.
 Constraint.preSolveAll(bodies);
 if(links.length)for(let i=0;i<n;i++)Constraint.solveAll(links,dt);
 for(let i=0;i<bodies.length;i++){
  const b=bodies[i],imp=b.constraintImpulse;
  if(b.isStatic||(!imp.x&&!imp.y&&!imp.angle))continue;
  Sleeping.set(b,false);
  transform(b,imp.x,imp.y,imp.angle);
  imp.angle*=Constraint._warming;imp.x*=Constraint._warming;imp.y*=Constraint._warming
 }
}
function applyPositions(bodies){
 for(let i=0;i<bodies.length;i++){
  const b=bodies[i],p=b.positionImpulse,x=p.x,y=p.y;
  b.totalContacts=0;
  if(!x&&!y)continue;
  b.position.x+=x;b.position.y+=y;
  transform(b,x,y,0);
  b.positionPrev.x+=x;b.positionPrev.y+=y;
  if(x*b.velocity.x+y*b.velocity.y<0){p.x=0;p.y=0}
  else{p.x*=R._positionWarming;p.y*=R._positionWarming}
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
function preparePositions(state,list,dt,damping){
 const scale=Math.min(1,Math.max(0,dt/Common._baseDelta)),factor=R._positionDampen*(damping||1);
 if(state.data.length<list.length*stride){
  const n=Math.max(16,2**Math.ceil(Math.log2(list.length)));
  state.data=new Float64Array(stride*n);
  state.faces=new Float64Array(8*n);
  state.points=new Float64Array(4*n);
  state.index=new Int32Array(n)
 }
 const r=state.points,f=state.faces,index=state.index;
 if(list.length)index.fill(-1,0,list.length);
 let k=0,g=0;
 for(let i=0;i<list.length;i++){
  const p=list[i];
  if(!p.isActive||p.isSensor)continue;
  const c=p.collision,a=c.parentA,b=c.parentB;
  let j=index[c.face];
  if(j===-1){
   j=index[c.face]=g;
   state.a[g/8]=a.positionImpulse;state.b[g/8]=b.positionImpulse;
   f[g]=c.normal.x;f[g+1]=c.normal.y;
   f[g+2]=a.isStatic||a.isSleeping?0:factor/a.totalContacts;
   f[g+3]=b.isStatic||b.isSleeping?0:factor/b.totalContacts;
   f[g+4]=p.slop*scale;
   f[g+5]=a.isStatic||b.isStatic?2:1;
   g+=8
  }
  r[k]=i;r[k+1]=j;r[k+2]=c.depth;
  k+=4
 }
 state.rows=k/4;state.manifolds=g/8;state.batches=0;
 state.end=state.rows*stride
}
function solvePosition(state){
 const r=state.points,f=state.faces,A=state.a,B=state.b,end=state.rows*4;
 for(let i=0,j=0;j<state.manifolds*8;j+=8,i++){
  const a=A[i],b=B[i];
  f[j+6]=f[j]*(b.x-a.x);f[j+7]=f[j+1]*(b.y-a.y)
 }
 for(let k=0;k<end;k+=4){
  const j=r[k+1],i=j/8;
  const gap=r[k+3]=r[k+2]+f[j+6]+f[j+7];
  const p=(gap-f[j+4])*f[j+5],x=f[j]*p,y=f[j+1]*p;
  const ma=f[j+2],mb=f[j+3];
  if(ma){const a=A[i];a.x+=x*ma;a.y+=y*ma}
  if(mb){const b=B[i];b.x-=x*mb;b.y-=y*mb}
 }
}
function prepareVelocities(state,list,dt){
 const ratio=dt/M.Common._baseDelta,drag=ratio*ratio*ratio;
 const friction=R._frictionNormalMultiplier*ratio;
 const r=state.data,points=state.points,faces=state.faces;
 let first=0,prevA,prevB;
 for(let k=0,m=0;k<state.end;k+=stride,m+=4){
  const pair=list[r[k]=points[m]],c=pair.collision,a=c.parentA,b=c.parentB;
  if(a!==prevA||b!==prevB){
   first=k;prevA=a;prevB=b;state.batches++
  }
  r[first+22]=k+stride;
  r[k+6]=pair.separation=points[m+3];
  r[k+7]=pair.contactCount;
  const jFace=points[m+1];
  const nx=r[k+1]=faces[jFace],ny=r[k+2]=faces[jFace+1],share=1/pair.contactCount;
  r[k+3]=pair.friction*pair.frictionStatic*friction;
  r[k+4]=pair.friction*drag;
  r[k+5]=1+pair.restitution;
  for(let i=0;i<pair.contactCount;i++){
   const j=k+8+7*i,contact=pair.contacts[i],v=contact.vertex;
   const ax=v.x-a.position.x,ay=v.y-a.position.y;
   const bx=v.x-b.position.x,by=v.y-b.position.y;
   const normal=contact.normalImpulse,tangent=contact.tangentImpulse;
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
   const armA=ax*ny-ay*nx,armB=bx*ny-by*nx;
   r[j]=ax;r[j+1]=ay;r[j+2]=bx;r[j+3]=by;
   r[j+4]=share/(pair.inverseMass+a.inverseInertia*armA*armA+b.inverseInertia*armB*armB)
  }
 }
 state.threshold=-R._restingThresh*ratio;
}
// Consecutive manifolds acting on the same ordered pair can share a
// single velocity update. Keep the two-corner sampling points and each
// incremental impulse in the original order, including warm starts.
function solveVelocity(state,list){
 const r=state.data,threshold=state.threshold,tangentLimit=R._restingThreshTangent;
 let k=0;
 while(k<state.end){
  const c=list[r[k]].collision,a=c.parentA,b=c.parentB,stop=r[k+22];
  const moveA=!a.isStatic&&!a.isSleeping,moveB=!b.isStatic&&!b.isSleeping;
  const ma=a.inverseMass,mb=b.inverseMass,ia=a.inverseInertia,ib=b.inverseInertia;
  const xA=a.position.x,yA=a.position.y,xB=b.position.x,yB=b.position.y;
  let xa=a.positionPrev.x,ya=a.positionPrev.y,ra=a.anglePrev;
  let xb=b.positionPrev.x,yb=b.positionPrev.y,rb=b.anglePrev;
  for(;k<stop;k+=stride){
   const nx=r[k+1],ny=r[k+2];
   const ax=xA-xa,ay=yA-ya,alpha=a.angle-ra;
   const bx=xB-xb,by=yB-yb,beta=b.angle-rb;
   const end=k+8+7*r[k+7];
   for(let j=k+8;j<end;j+=7){
    const u=ax-r[j+1]*alpha-(bx-r[j+3]*beta);
    const v=ay+r[j]*alpha-(by+r[j+2]*beta);
    const speed=nx*u+ny*v,slide=-ny*u+nx*v,abs=Math.abs(slide);
    const stick=Math.max(0,Math.min(1,r[k+6]+speed))*r[k+3];
    const slipping=abs>stick;
    const limit=slipping?abs:R._frictionMaxStatic;
    const mass=r[j+4];
    let normal=r[k+5]*speed*mass;
    let tangent=(slipping?(slide>0?1:-1)*Math.min(abs,r[k+4]):slide)*mass;
    if(speed<threshold)r[j+5]=0;
    else{
     const before=r[j+5];
     r[j+5]=Math.min(0,before+normal);
     normal=r[j+5]-before
    }
    if(abs>tangentLimit)r[j+6]=0;
    else{
     const before=r[j+6];
     r[j+6]=Math.max(-limit,Math.min(limit,before+tangent));
     tangent=r[j+6]-before
    }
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
}
function storeImpulses(state,list){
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
 if(pairs.length)Events.trigger(engine,name,{pairs,timestamp:event.timestamp,delta:event.delta})
}
function step(engine,millis){
 const start=Common.now(),{timing,detector,world,pairs}=engine;
 const stamp=timing.timestamp,dt=millis*timing.timeScale;
 timing.timestamp+=dt;timing.lastDelta=dt;
 const event={timestamp:timing.timestamp,delta:dt};
 Events.trigger(engine,'beforeUpdate',event);
 const bodies=Composite.allBodies(world),links=Composite.allConstraints(world);
 if(world.isModified){
  Detector.setBodies(detector,bodies);
  Composite.setModified(world,false,false,true)
 }
 if(engine.enableSleeping)Sleeping.update(bodies,dt);
 integrate(bodies,dt,engine.gravity);
 Events.trigger(engine,'beforeSolve',event);
 joints(bodies,links,dt,engine.constraintIterations);
 // If all bodies rest, there can be no new collisions. Still retire
 // old pairs and run callbacks, including sleepers supported by sand.
 let moving=false;
 for(let i=0;i<bodies.length;i++){
  if(!bodies[i].isStatic&&!bodies[i].isSleeping){moving=true;break}
 }
 if(!moving)detector.collisions.length=0;
 pairs.update(moving?Contours.search(detector):detector.collisions,stamp);
 const list=pairs.list;
 if(engine.enableSleeping)Sleeping.afterCollisions(list);
 notify(engine,'collisionStart',pairs.collisionStart,event);
 const state=detector.contours.solver??={a:[],b:[],data:new Float64Array(0)};
 // Include sensors in the legacy support count, but never push against them.
 for(let i=0;i<list.length;i++){
  const p=list[i];
  if(!p.isActive)continue;
  p.collision.parentA.totalContacts+=p.contactCount;
  p.collision.parentB.totalContacts+=p.contactCount
 }
 preparePositions(state,list,dt,Math.min(1,20/engine.positionIterations));
 if(state.end)for(let i=0;i<engine.positionIterations;i++)solvePosition(state);
 applyPositions(bodies);
 joints(bodies,links,dt,engine.constraintIterations);
 if(state.end){
  prepareVelocities(state,list,dt);
  for(let i=0;i<engine.velocityIterations;i++)solveVelocity(state,list);
  storeImpulses(state,list)
 }
 for(let i=0;i<bodies.length;i++)M.Body.updateVelocities(bodies[i]);
 notify(engine,'collisionActive',pairs.collisionActive,event);
 notify(engine,'collisionEnd',pairs.collisionEnd,event);
 for(let i=0;i<bodies.length;i++){
  const b=bodies[i];b.force.x=0;b.force.y=0;b.torque=0
 }
 Events.trigger(engine,'afterUpdate',event);
 timing.lastElapsed=Common.now()-start
}
function create(options){
 const engine=M.Engine.create({...options,pairs:new PairStore()});
 Contours.attach(engine.detector);
 return engine
}
function clear(engine){
 engine.pairs.clear();Detector.clear(engine.detector)
}
const api={create,clear,step};
if(typeof module!=='undefined')module.exports=api;else root.Rigid=api
})(globalThis,typeof require==='function'?require('./vendor/matter.min.js'):globalThis.Matter,
 typeof require==='function'?require('./contours.js'):globalThis.Contours);
