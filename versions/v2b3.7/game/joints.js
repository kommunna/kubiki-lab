
'use strict';
// Point joints and distance constraints for Kubiki. Projection, damping and
// warm-start conventions compatible with Matter.js 0.20.0 by Liam Brummitt
// and contributors (MIT, vendor/Matter-LICENSE.txt).
(function(root,Runtime){
const {Sleeping}=typeof require==='function'?require('./contacts.js'):root.Contacts;
const {transform}=typeof require==='function'?require('./geometry.js'):root.Geometry;

// Only plain data goes into scene history. Offsets are relative to the body
// centre, in the world orientation at angleA/B. A bare point is fixed.
function create(o){
 const a=o.bodyA,b=o.bodyB,p=o.pointA??{x:0,y:0},q=o.pointB??{x:0,y:0};
 let length=o.length;
 if(length===undefined){
  const x=(a?a.position.x+p.x:p.x)-(b?b.position.x+q.x:q.x);
  const y=(a?a.position.y+p.y:p.y)-(b?b.position.y+q.y:q.y);
  length=Math.sqrt(x*x+y*y)
 }
 return {
  id:Runtime.nextId(),type:'constraint',label:o.label??'Constraint',
  bodyA:a,bodyB:b,pointA:p,pointB:q,angleA:a?.angle,angleB:b?.angle,
  length,stiffness:o.stiffness??(length?1:.7),damping:o.damping??0,
  angularStiffness:o.angularStiffness??0
 }
}
function rotate(p,da){
 if(!da||(!p.x&&!p.y))return;
 const x=p.x,c=Math.cos(da),s=Math.sin(da);
 p.x=x*c-p.y*s;p.y=x*s+p.y*c
}

// Each row holds a link index, spring and damping factors, weight of each
// end, rotational denominator, angular freedom and mode (−1 pin, 0 general, 1 centred).
// Never retain body references here: a cut can reassign an end and undo
// can replace the whole world. Rebuild before each set of iterations.
const stride=8;
function prepare(s,links,dt){
 const n=links.length,scale=Math.max(0,Math.min(1,dt/Runtime.delta));
 if(s.rows.length<n*stride)s.rows=new Float64Array(stride*2**Math.ceil(Math.log2(Math.max(8,n))));
 const r=s.rows;
 let fixed=0,mobile=n*stride;
 for(let i=0;i<n;i++){
  const j=links[i],a=j.bodyA,b=j.bodyB;
  const moveA=a&&!a.isStatic,moveB=b&&!b.isStatic;
  if(!moveA&&!moveB)continue;
  const ma=a?a.inverseMass:0,mb=b?b.inverseMass:0,sum=ma+mb;
  if(!sum)continue;
  // Anchor-first ordering is significant when a rope hangs from a pin.
  // Fill the mobile tail backwards and traverse it backwards as well.
  let k;
  if(moveA&&moveB){mobile-=stride;k=mobile}
  else{k=fixed;fixed+=stride}
  r[k]=i;
  r[k+1]=j.stiffness>=1||!j.length?j.stiffness*scale:j.stiffness*scale*scale;
  r[k+2]=j.damping*scale;
  r[k+3]=ma/sum;r[k+4]=mb/sum;
  r[k+5]=sum+((a?a.inverseInertia:0)+(b?b.inverseInertia:0));
  r[k+6]=1-j.angularStiffness;
  r[k+7]=!a&&!j.length&&!j.damping?-1:a&&b&&!j.pointA.x&&!j.pointA.y&&!j.pointB.x&&!j.pointB.y?1:0
 }
 s.fixed=fixed;s.mobile=mobile
}
// Single free end on the wall. The body takes the full translation;
// rotation still depends on the evolving lever arm at every iteration.
function pin(j,r,k){
 const b=j.bodyB,q=j.pointB;
 rotate(q,b.angle-j.angleB);j.angleB=b.angle;
 const pos=b.position,imp=b.constraintImpulse,p=j.pointA;
 const x=(p.x-(pos.x+q.x))*r[k+1],y=(p.y-(pos.y+q.y))*r[k+1];
 const angle=(q.x*y-q.y*x)/r[k+5]*b.inverseInertia*r[k+6];
 imp.x+=x;imp.y+=y;pos.x+=x;pos.y+=y;
 imp.angle+=angle;b.angle+=angle
}
function project(j,r,k){
 const a=j.bodyA,b=j.bodyB,p=j.pointA,q=j.pointB;
 const ma=r[k+3],mb=r[k+4],centre=r[k+7];
 // Use the current pose, including any earlier corrections in this sweep.
 if(ma){
  if(!centre)rotate(p,a.angle-j.angleA);
  j.angleA=a.angle
 }
 if(mb){
  if(!centre)rotate(q,b.angle-j.angleB);
  j.angleB=b.angle
 }
 const spring=r[k+1],damp=r[k+2];
 // The string of an inflating balloon can be completely slack. A normal
 // rope may still have damping at zero tension, so test both coefficients.
 if(!spring&&!damp)return;
 const x=(a?a.position.x+p.x:p.x)-(b?b.position.x+q.x:q.x);
 const y=(a?a.position.y+p.y:p.y)-(b?b.position.y+q.y:q.y);
 let strength=spring,dx=0,dy=0;
 if(j.length||damp){
  const d=Math.max(1e-6,Math.sqrt(x*x+y*y));
  if(j.length)strength=(d-j.length)/d*spring;
  if(damp>0){
   const nx=x/d,ny=y/d;
   const vx=(b?b.position.x-b.positionPrev.x:0)-(a?a.position.x-a.positionPrev.x:0);
   const vy=(b?b.position.y-b.positionPrev.y:0)-(a?a.position.y-a.positionPrev.y:0);
   const speed=nx*vx+ny*vy;
   dx=damp*nx*speed;dy=damp*ny*speed
  }
 }
 const fx=x*strength,fy=y*strength;
 if(ma){
  const imp=a.constraintImpulse,u=fx*ma,v=fy*ma;
  imp.x-=u;imp.y-=v;a.position.x-=u;a.position.y-=v;
  if(damp){a.positionPrev.x-=dx*ma;a.positionPrev.y-=dy*ma}
  if(!centre){
   const turn=(p.x*fy-p.y*fx)/r[k+5]*a.inverseInertia*r[k+6];
   imp.angle-=turn;a.angle-=turn
  }
 }
 if(mb){
  const imp=b.constraintImpulse,u=fx*mb,v=fy*mb;
  imp.x+=u;imp.y+=v;b.position.x+=u;b.position.y+=v;
  if(damp){b.positionPrev.x+=dx*mb;b.positionPrev.y+=dy*mb}
  if(!centre){
   const turn=(q.x*fy-q.y*fx)/r[k+5]*b.inverseInertia*r[k+6];
   imp.angle+=turn;b.angle+=turn
  }
 }
}

// Predict only endpoints of ropes and hinges. Convert projections to
// velocities for the single rigid-body integrator and its swept tests.
class Solver {
 constructor(){this.rows=new Float64Array(0)}
 drive(members,links,dt){
  prepare(this,links,dt);
  for(const b of members){
   if(b.isStatic)continue;
   const p=b.constraintImpulse;
   p.x=p.y=p.angle=0;
   b.positionPrev.x=b.position.x;b.positionPrev.y=b.position.y;
   b.position.x+=b.velocity.x;b.position.y+=b.velocity.y;b.angle+=b.angularVelocity
  }
  const r=this.rows;
  for(let pass=0;pass<2;pass++){
   for(let k=0;k<this.fixed;k+=stride){
    const j=links[r[k]];
    if(r[k+7]<0)pin(j,r,k);else project(j,r,k)
   }
   for(let k=(links.length-1)*stride;k>=this.mobile;k-=stride)project(links[r[k]],r,k)
  }
  const {Body}=root.RigidBodies;
  for(const b of members){
   if(b.isStatic)continue;
   const p=b.constraintImpulse,vel={x:b.position.x-b.positionPrev.x,y:b.position.y-b.positionPrev.y};
   const w=b.angularVelocity+p.angle;
   b.position.x-=b.velocity.x+p.x;b.position.y-=b.velocity.y+p.y;b.angle-=w;
   p.x=p.y=p.angle=0;
   if(vel.x||vel.y||w)Sleeping.set(b,false);
   Body.setVelocity(b,vel);Body.setAngularVelocity(b,w)
  }
 }
}
const api={create,Solver};
if(typeof module!=='undefined')module.exports=api;else root.Joints=api
})(globalThis,typeof require==='function'?require('./world.js'):globalThis.KubikiWorld);

