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
// Single-body mouse joint. The anchor is attached to material and
// rotates with the body. Project the spring error into translation and
// spin with the inverse effective mass of the point (not the centre).
function swivel(g,dt,iterations){
 const part=g.parts[0],b=part.b,j=part.joint,q=j.pointB;
 part.cx=part.cy=part.ca=0;
 if(b.isStatic||dt<=0)return;
 const h=dt/Runtime.delta;
 rotate(q,b.angle-j.angleB);j.angleB=b.angle;
 const dx=j.pointA.x-b.position.x-q.x,dy=j.pointA.y-b.position.y-q.y;
 const gain=1-Math.pow(1-j.stiffness,iterations*h);
 const ex=dx*gain,ey=dy*gain;
 const denom=b.inverseMass+(q.x*q.x+q.y*q.y)*b.inverseInertia;
 const torque=denom?(q.x*ey-q.y*ex)*b.inverseInertia/denom:0;
 // Bound spring-induced rotation during a fast flick. A central pickup
 // has no lever, yet a contact on one end can still rotate the body.
 const step=.24*h,turn=Math.max(-step,Math.min(step,torque));
 const oldX=q.x,oldY=q.y;
 rotate(q,turn);
 // Exact chord compensates the finite rotation at the grabbed point.
 const u=ex+oldX-q.x,v=ey+oldY-q.y;
 const imp=b.constraintImpulse;
 imp.x+=u;imp.y+=v;imp.angle+=turn;
 b.position.x+=u;b.position.y+=v;b.angle+=turn;
 j.angleB=b.angle;
 part.dx=-q.x;part.dy=-q.y;part.cx=u;part.cy=v;part.ca=turn;
 const prev=b.positionPrev,drag=Math.pow(1-j.damping,h);
 const vx=(b.position.x-prev.x)*drag,vy=(b.position.y-prev.y)*drag;
 const speed=Math.min(1,g.speed*h/(Math.hypot(vx,vy)||1));
 b.velocity.x=vx*speed;b.velocity.y=vy*speed;
 prev.x=b.position.x-b.velocity.x;prev.y=b.position.y-b.velocity.y;
 const spin=(b.angle-b.anglePrev)*Math.pow(.965,h);
 b.angularVelocity=spin;b.anglePrev=b.angle-spin
}
class Solver{
 constructor(){this.rows=new Float64Array(0)}
 // A world point with a prescribed orientation has a closed form for N
 // projections. Solve the translation of a selection in one shared frame.
 // This transient row never enters World, the persistent joint list or undo.
 pointer(g,dt,iterations,first){
  if(g.swivel)return swivel(g,dt,iterations);
  const h=dt/Runtime.delta,parts=g.parts;
  let x=0,y=0,mass=0;
  for(const part of parts){
   const b=part.b,j=part.joint,q=j.pointB;
   if(b.isStatic)continue;
   const weight=b.mass;
   rotate(q,b.angle-j.angleB);j.angleB=b.angle;
   x+=(b.position.x+q.x)*weight;y+=(b.position.y+q.y)*weight;mass+=weight
  }
  if(!mass)return;
  const j=parts[0].joint,p=j.pointA;
  x/=mass;y/=mass;
  const dx=p.x-x,dy=p.y-y,d=Math.hypot(dx,dy);
  // Each contact slice supplies a different absolute goal. Solve it as
  // a position constraint. Impact speed below still uses physical dt.
  const passes=g.steps>1?1.8:!first&&g.touch&&!g.safe?(1+.4*g.drive)*h:h;
  const k=1-Math.pow(1-j.stiffness,iterations*passes);
  const gain=!first&&!g.touch?1:d>j.length?Math.max(k*(1-j.length/d),1-g.span*.18/d):0;
  x+=dx*gain;y+=dy*gain;
  if(g.safe){
   const sx=p.x-g.fromX,sy=p.y-g.fromY;
   const t=Math.max(0,Math.min(1,((x-g.fromX)*sx+(y-g.fromY)*sy)/(sx*sx+sy*sy||1)));
   x=g.fromX+sx*t;y=g.fromY+sy*t
  }
  for(const part of parts){
   const b=part.b,j=part.joint,q=j.pointB;
   if(b.isStatic)continue;
   const turn=(part.angle-b.angle)*j.angularStiffness;
   rotate(q,turn);j.angleB=b.angle+turn;
   const u=x-q.x-b.position.x,v=y-q.y-b.position.y;
   part.cx=u;part.cy=v;part.ca=turn;
   const imp=b.constraintImpulse;
   imp.x+=u;imp.y+=v;imp.angle+=turn;
   b.position.x+=u;b.position.y+=v;b.angle+=turn;
   // Position projection can be much larger than an impact. Only the
   // resolved displacement, bounded by the contact speed, transfers energy.
   const prev=b.positionPrev,scale=1-j.damping;
   let vx=(b.position.x-prev.x)*scale,vy=(b.position.y-prev.y)*scale;
   const limit=g.speed*h,f=Math.min(1,limit/(Math.hypot(vx,vy)||1));
   vx*=f;vy*=f;
   prev.x=b.position.x-vx;prev.y=b.position.y-vy;
   b.velocity.x=vx;b.velocity.y=vy;
   b.anglePrev+=turn*(1-j.angularStiffness);b.angularVelocity=b.angle-b.anglePrev
  }
 }
 solve(bodies,links,dt,iterations,frame,grip){
  // Let contacts have the last word. Leave the second pass for links
  // intact and never subtract the transient mouse impulse twice.
  if(grip?.swivel&&frame===undefined)grip=null;
  // The residual correction decays even after the last pin is removed.
  let warm=false;
  for(let i=0;i<bodies.length;i++){
   const b=bodies[i],p=b.constraintImpulse;
   if(b.isStatic||(!p.x&&!p.y&&!p.angle))continue;
   warm=true;b.position.x+=p.x;b.position.y+=p.y;b.angle+=p.angle
  }
  if(links.length&&iterations){
   prepare(this,links,dt);
   const r=this.rows,end=(links.length-1)*stride;
   for(let pass=0;pass<iterations;pass++){
    for(let k=0;k<this.fixed;k+=stride){
     const j=links[r[k]];
     if(r[k+7]<0)pin(j,r,k);else project(j,r,k)
    }
    for(let k=end;k>=this.mobile;k-=stride)project(links[r[k]],r,k)
   }
  }else if(!warm&&!grip)return;
  if(grip)this.pointer(grip,dt,iterations,frame!==undefined);
  // Commit geometry once, not once per joint. Wake in scene order.
  for(let i=0;i<bodies.length;i++){
   const b=bodies[i],p=b.constraintImpulse;
   if(b.isStatic||(!p.x&&!p.y&&!p.angle))continue;
   Sleeping.set(b,false);
   transform(b,p.x,p.y,p.angle,frame);
   // Never warm-start a cursor displacement. A throw or a reversal
   // must not replay even a fraction of the last target error.
   if(grip&&grip.members.has(b)){
    const part=grip.members.get(b);
    p.x-=part.cx;p.y-=part.cy;p.angle-=part.ca
   }
   p.angle*=.4;p.x*=.4;p.y*=.4
  }
 }
}
const api={create,Solver};
if(typeof module!=='undefined')module.exports=api;else root.Joints=api
})(globalThis,typeof require==='function'?require('./world.js'):globalThis.KubikiWorld);
