'use strict';
// Kubiki rigid-body step. Uses the existing world, pair records, sleep and
// joint constraints. No global overrides or parallel copies of the world.
// Integration, resolver conventions and event order adapted from Matter.js
// 0.20.0 by Liam Brummitt, MIT. See vendor/Matter-LICENSE.txt.
(function(root,M,Contours){
const {Common,Composite,Events,Constraint,Sleeping,Detector,Resolver:R}=M;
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
const stride=16;
// One row per active nonsensor pair. During position iterations this
// holds the normal and the two response weights. Velocity iterations
// reuse the row for friction and two sets of lever arms/effective mass.
function preparePositions(state,list,dt,damping){
 const scale=Math.min(1,Math.max(0,dt/M.Common._baseDelta)),factor=R._positionDampen*(damping||1);
 if(state.data.length<list.length*stride){
  state.data=new Float64Array(stride*Math.max(16,2**Math.ceil(Math.log2(list.length))))
 }
 const data=state.data;
 let k=0;
 for(let i=0;i<list.length;i++){
  const p=list[i];
  if(!p.isActive||p.isSensor)continue;
  const c=p.collision,a=c.parentA,b=c.parentB;
  state.a[k/stride]=a.positionImpulse;state.b[k/stride]=b.positionImpulse;
  data[k]=i;data[k+1]=c.normal.x;data[k+2]=c.normal.y;data[k+3]=c.depth;
  data[k+4]=p.slop*scale;
  data[k+5]=a.isStatic||a.isSleeping?0:factor/a.totalContacts;
  data[k+6]=b.isStatic||b.isSleeping?0:factor/b.totalContacts;
  data[k+7]=a.isStatic||b.isStatic?2:1;
  k+=stride
 }
 state.end=k;
}
function solvePosition(state){
 const r=state.data,A=state.a,B=state.b,end=state.end;
 // Read all gaps before changing any position (Jacobi order).
 for(let i=0,k=0;k<end;k+=stride,i++){
  const a=A[i],b=B[i];
  r[k+8]=r[k+3]+r[k+1]*(b.x-a.x)+r[k+2]*(b.y-a.y)
 }
 for(let i=0,k=0;k<end;k+=stride,i++){
  const p=(r[k+8]-r[k+4])*r[k+7],x=r[k+1]*p,y=r[k+2]*p;
  const ma=r[k+5],mb=r[k+6];
  if(ma){const a=A[i];a.x+=x*ma;a.y+=y*ma}
  if(mb){const b=B[i];b.x-=x*mb;b.y-=y*mb}
 }
}
function prepareVelocities(state,list,dt){
 const ratio=dt/M.Common._baseDelta,drag=ratio*ratio*ratio;
 const friction=R._frictionNormalMultiplier*ratio;
 const r=state.data;
 for(let k=0;k<state.end;k+=stride){
  const pair=list[r[k]],c=pair.collision,a=c.parentA,b=c.parentB;
  pair.separation=r[k+8];
  const nx=r[k+1],ny=r[k+2],share=1/pair.contactCount;
  r[k+3]=pair.friction*pair.frictionStatic*friction;
  r[k+4]=pair.friction*drag;
  r[k+5]=1+pair.restitution;
  for(let i=0;i<pair.contactCount;i++){
   const j=k+6+5*i,contact=pair.contacts[i],v=contact.vertex;
   const ax=v.x-a.position.x,ay=v.y-a.position.y;
   const bx=v.x-b.position.x,by=v.y-b.position.y;
   const normal=contact.normalImpulse,tangent=contact.tangentImpulse;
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
function solveVelocity(state,list){
 const r=state.data,threshold=state.threshold,tangentLimit=R._restingThreshTangent;
 for(let k=0;k<state.end;k+=stride){
  const pair=list[r[k]],c=pair.collision,a=c.parentA,b=c.parentB;
  const nx=r[k+1],ny=r[k+2],prevA=a.positionPrev,prevB=b.positionPrev;
  // Sample relative velocity once for both supports, just as on entry
  // to a pair in the sequential impulse solver.
  const ax=a.position.x-prevA.x,ay=a.position.y-prevA.y,alpha=a.angle-a.anglePrev;
  const bx=b.position.x-prevB.x,by=b.position.y-prevB.y,beta=b.angle-b.anglePrev;
  for(let i=0;i<pair.contactCount;i++){
   const j=k+6+5*i,contact=pair.contacts[i];
   const u=ax-r[j+1]*alpha-(bx-r[j+3]*beta);
   const v=ay+r[j]*alpha-(by+r[j+2]*beta);
   const speed=nx*u+ny*v,slide=-ny*u+nx*v,abs=Math.abs(slide);
   const stick=Math.max(0,Math.min(1,pair.separation+speed))*r[k+3];
   const slipping=abs>stick;
   const limit=slipping?abs:R._frictionMaxStatic;
   const mass=r[j+4];
   let normal=r[k+5]*speed*mass;
   let tangent=(slipping?(slide>0?1:-1)*Math.min(abs,r[k+4]):slide)*mass;
   if(speed<threshold)contact.normalImpulse=0;
   else{
    const before=contact.normalImpulse;
    contact.normalImpulse=Math.min(0,before+normal);
    normal=contact.normalImpulse-before
   }
   if(abs>tangentLimit)contact.tangentImpulse=0;
   else{
    const before=contact.tangentImpulse;
    contact.tangentImpulse=Math.max(-limit,Math.min(limit,before+tangent));
    tangent=contact.tangentImpulse-before
   }
   const x=nx*normal-ny*tangent,y=ny*normal+nx*tangent;
   if(!a.isStatic&&!a.isSleeping){
    prevA.x+=x*a.inverseMass;prevA.y+=y*a.inverseMass;
    a.anglePrev+=(r[j]*y-r[j+1]*x)*a.inverseInertia
   }
   if(!b.isStatic&&!b.isSleeping){
    prevB.x-=x*b.inverseMass;prevB.y-=y*b.inverseMass;
    b.anglePrev-=(r[j+2]*y-r[j+3]*x)*b.inverseInertia
   }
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
 M.Pairs.update(pairs,Contours.search(detector),stamp);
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
  for(let i=0;i<engine.velocityIterations;i++)solveVelocity(state,list)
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
const api={step};
if(typeof module!=='undefined')module.exports=api;else root.Rigid=api
})(globalThis,typeof require==='function'?require('./vendor/matter.min.js'):globalThis.Matter,
 typeof require==='function'?require('./contours.js'):globalThis.Contours);
