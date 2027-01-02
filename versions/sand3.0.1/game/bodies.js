
'use strict';
// Kubiki rigid-body factory, mass properties and editing operations.
// Numerical conventions and the joint-facing record are adapted from
// Matter.js 0.20.0 by Liam Brummitt, MIT (vendor/Matter-LICENSE.txt).
// Only IDs and the shared seeded colour stream come from the world.
(function(root,Runtime){
const Geometry=typeof require==='function'?require('./geometry.js'):root.Geometry;
const {Sleeping}=typeof require==='function'?require('./contacts.js'):root.Contacts;
const dt=Runtime.delta, inertiaScale=4;
const fills=['#f19648','#f5d259','#f55a3c','#063e7b','#ececd1'];
const point=(x=0,y=0)=>({x,y});
function area(v,signed=false){
 let a=0,prev=v[v.length-1];
 for(let i=0;i<v.length;i++){
  const p=v[i];a+=(prev.x-p.x)*(prev.y+p.y);prev=p
 }
 return signed?a/2:Math.abs(a)/2
}
function centre(v,signed=area(v,true)){
 let x=0,y=0;
 for(let i=0;i<v.length;i++){
  const p=v[i],q=v[(i+1)%v.length],w=p.x*q.y-p.y*q.x;
  x+=(p.x+q.x)*w;y+=(p.y+q.y)*w
 }
 return point(x/(6*signed),y/(6*signed))
}
function moment(v){
 let top=0,bottom=0;
 for(let i=0;i<v.length;i++){
  const a=v[i],b=v[(i+1)%v.length];
  const w=Math.abs(b.x*a.y-b.y*a.x);
  const u=b.x*b.x+b.y*b.y,d=b.x*a.x+b.y*a.y,t=a.x*a.x+a.y*a.y;
  top+=w*(u+d+t);bottom+=w
 }
 return top/bottom
}
function inertia(v,mass){return mass/6*moment(v)}
function shift(v,x,y){
 for(let i=0;i<v.length;i++){v[i].x+=x;v[i].y+=y}
}
function move(v,p,factor=1){shift(v,p.x*factor,p.y*factor)}
function turn(a,b,c){return (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)}
function hull(points){
 // Monotone chains. Retain the rightmost starting point and winding,
 // including on horizontal spans, for deterministic contact ties.
 const sorted=points.slice().sort((a,b)=>a.x-b.x||a.y-b.y),result=[];
 const n=sorted.length;
 for(let side=0;side<2;side++){
  const base=result.length;
  for(let i=0;i<n;i++){
   const q=sorted[side?i:n-1-i];
   while(result.length>=base+2&&turn(result[result.length-2],result[result.length-1],q)<=0)result.pop();
   result.push(q)
  }
  result.pop()
 }
 return result
}
// Normal slope keys use three decimal places. Preserve signed zero and
// rounding ties. One scratch table serves all ordinary triangles and quads.
const slopes=new Float64Array(96);
function axes(out,v){
 const keys=v.length<=slopes.length?slopes:new Float64Array(v.length);
 let count=0;
 for(let i=0;i<v.length;i++){
  const p=v[i],q=v[(i+1)%v.length];
  const dx=q.y-p.y,dy=p.x-q.x,d=Math.sqrt(dx*dx+dy*dy);
  const x=d?dx/d:0,y=d?dy/d:0,s=y===0?Infinity:x/y;
  const u=Math.abs(s)*1000;
  let key=s<0?-Math.round(u):Math.round(u);
  if(u-Math.floor(u)>.49999999&&u-Math.floor(u)<.50000001)key=Number(s.toFixed(3))*1000;
  let j=0;
  while(j<count&&!Object.is(keys[j],key))j++;
  if(j===count)keys[count++]=key;
  const axis=out[j]??={};axis.x=x;axis.y=y
 }
 out.length=count;
 return out
}
function refit(p,v){
 const vs=p.vertices,box=p.bounds;
 let l=Infinity,r=-Infinity,t=Infinity,d=-Infinity;
 for(let i=0;i<vs.length;i++){
  const q=vs[i];
  if(q.x<l)l=q.x;if(q.x>r)r=q.x;
  if(q.y<t)t=q.y;if(q.y>d)d=q.y
 }
 if(v.x>0)r+=v.x;else l+=v.x;
 if(v.y>0)d+=v.y;else t+=v.y;
 box.min.x=l;box.max.x=r;box.min.y=t;box.max.y=d
}
function setInertia(b,value){root.Kubiki2?.mark(b);b.inertia=value;b.inverseInertia=1/value}
function setMass(b,value){
 if(b.mass)setInertia(b,b.inertia/(b.mass/6)*(value/6));
 b.mass=value;b.inverseMass=1/value;b.density=value/b.area
}
function setDensity(b,value){setMass(b,b.area*value);b.density=value}
function setStatic(b,pin){root.Kubiki2?.mark(b);
 for(let i=0;i<b.parts.length;i++){
  const p=b.parts[i];
  if(pin){
   // A body created fixed already carries the flag on its first visit.
   // Preserve the finite mass until release, even after repeated pins.
   if(!p._original)p._original={restitution:p.restitution,friction:p.friction,mass:p.mass,
    inertia:p.inertia,density:p.density,inverseMass:p.inverseMass,inverseInertia:p.inverseInertia};
   p.restitution=0;p.friction=1;p.mass=p.inertia=p.density=Infinity;
   p.inverseMass=p.inverseInertia=0;
   p.positionPrev.x=p.position.x;p.positionPrev.y=p.position.y;p.anglePrev=p.angle;
   p.angularVelocity=p.speed=p.angularSpeed=p.motion=0
  }else if(p._original){
   Object.assign(p,p._original);p._original=null
  }
  p.isStatic=pin
 }
}
function setVelocity(b,v){root.Kubiki2?.mark(b);
 const k=b.deltaTime/dt;
 b.positionPrev.x=b.position.x-v.x*k;b.positionPrev.y=b.position.y-v.y*k;
 const x=(b.position.x-b.positionPrev.x)/k,y=(b.position.y-b.positionPrev.y)/k;
 b.velocity.x=x;b.velocity.y=y;b.speed=Math.sqrt(x*x+y*y)
}
function setSpeed(b,speed){
 const k=dt/b.deltaTime,x=(b.position.x-b.positionPrev.x)*k,y=(b.position.y-b.positionPrev.y)*k;
 const len=Math.sqrt(x*x+y*y);
 setVelocity(b,len?point(x/len*speed,y/len*speed):point())
}
function setAngularVelocity(b,w){root.Kubiki2?.mark(b);
 const k=b.deltaTime/dt;
 b.anglePrev=b.angle-w*k;
 b.angularVelocity=(b.angle-b.anglePrev)/k;b.angularSpeed=Math.abs(b.angularVelocity)
}
function updateVelocities(b){
 const k=dt/b.deltaTime,v=b.velocity;
 v.x=(b.position.x-b.positionPrev.x)*k;v.y=(b.position.y-b.positionPrev.y)*k;
 b.speed=Math.sqrt(v.x*v.x+v.y*v.y);
 b.angularVelocity=(b.angle-b.anglePrev)*k;b.angularSpeed=Math.abs(b.angularVelocity)
}
function applyForce(b,at,f){root.Kubiki2?.mark(b);
 b.force.x+=f.x;b.force.y+=f.y;
 b.torque+=(at.x-b.position.x)*f.y-(at.y-b.position.y)*f.x
}
function setPosition(b,p,velocity=false){root.Kubiki2?.mark(b);
 Geometry.invalidate(b,true);
 const x=p.x-b.position.x,y=p.y-b.position.y;
 if(velocity){
  b.positionPrev.x=b.position.x;b.positionPrev.y=b.position.y;
  b.velocity.x=x;b.velocity.y=y;b.speed=Math.sqrt(x*x+y*y)
 }else{b.positionPrev.x+=x;b.positionPrev.y+=y}
 b.position.x+=x;b.position.y+=y;
 Geometry.translate(b,x,y)
}
// A refit puts a local compound back into its world pose. Rotate about
// its centre, THEN translate. Integration uses the opposite order.
// Compute bounds only after both operations and keep the live vertices.
function place(b,angle,target=null,velocity=false){root.Kubiki2?.mark(b);
 const change=angle-b.angle;
 const dx=target?target.x-b.position.x:0,dy=target?target.y-b.position.y:0;
 if(velocity){
  b.anglePrev=b.angle;b.angularVelocity=change;b.angularSpeed=Math.abs(change)
 }else b.anglePrev+=change;
 Geometry.invalidate(b,true);
 Geometry.transform(b,dx,dy,change,0,true);
 if(target){
  b.positionPrev.x+=dx;b.positionPrev.y+=dy;
  b.position.x+=dx;b.position.y+=dy
 }
}
function setAngle(b,angle,velocity=false){place(b,angle,null,velocity)}
function translate(b,by,velocity=false){
 setPosition(b,point(b.position.x+by.x,b.position.y+by.y),velocity)
}
function rotate(b,angle,pivot,velocity=false){
 if(pivot){
  const c=Math.cos(angle),s=Math.sin(angle),x=b.position.x-pivot.x,y=b.position.y-pivot.y;
  setPosition(b,point(pivot.x+(x*c-y*s),pivot.y+(x*s+y*c)),velocity)
 }
 setAngle(b,b.angle+angle,velocity)
}
function scale(b,sx,sy,at=b.position){root.Kubiki2?.mark(b);
 Geometry.invalidate(b);
 let total=0,sum=0;
 for(let i=0;i<b.parts.length;i++){
  const p=b.parts[i],v=p.vertices,pos=p.position;
  if(sx!==1||sy!==1)for(let j=0;j<v.length;j++){
   const q=v[j];q.x=at.x+(q.x-at.x)*sx;q.y=at.y+(q.y-at.y)*sy
  }
  axes(p.axes,v);p.area=area(v);setMass(p,b.density*p.area);
  shift(v,-pos.x,-pos.y);
  setInertia(p,inertiaScale*inertia(v,p.mass));
  shift(v,pos.x,pos.y);
  if(i){total+=p.area;sum+=p.inertia}
  pos.x=at.x+(pos.x-at.x)*sx;pos.y=at.y+(pos.y-at.y)*sy;
  refit(p,b.velocity)
 }
 if(b.parts.length>1){
  b.area=total;
  if(!b.isStatic){setMass(b,b.density*total);setInertia(b,sum)}
 }
 if(b.circleRadius)b.circleRadius=sx===sy?b.circleRadius*sx:null
}
// Vertex identity is part of a contact. Only copy local shape data,
// never share world vertices or normals, even between matching cubes.
function vertex(b,p,index){return {x:p.x,y:p.y,index,body:b,isInternal:false}}
function setVertices(b,path){root.Kubiki2?.mark(b);
 Geometry.invalidate(b);
 const v=path[0].body===b?path:path.map((p,i)=>vertex(b,p,i));
 b.vertices=v;axes(b.axes,v);
 const signed=area(v,true);
 b.area=Math.abs(signed);setMass(b,b.density*b.area);
 move(v,centre(v,signed),-1);
 setInertia(b,inertiaScale*inertia(v,b.mass));
 move(v,b.position);refit(b,b.velocity)
}
function setParts(b,parts,auto=true,local=false){root.Kubiki2?.mark(b);
 Geometry.invalidate(b);
 if(parts===b.parts)parts=parts.slice();
 const list=b.parts;
 list.length=1;list[0]=b;b.parent=b;
 let mass=0,total=0,sum=0,x=0,y=0;
 for(let i=0;i<parts.length;i++){
  const p=parts[i];if(p===b)continue;
  p.parent=b;list.push(p);
  const m=p.mass===Infinity?1:p.mass;
  x+=p.position.x*m;y+=p.position.y*m;mass+=m;total+=p.area;sum+=p.inertia
 }
 if(list.length===1)return;
 if(auto){
  const points=[];
  for(let i=1;i<list.length;i++){
   const v=list[i].vertices;
   for(let j=0;j<v.length;j++)points.push(v[j])
  }
  const path=hull(points),c=centre(path);
  // A new hull is expressed in world coordinates, including when a
  // parent that was previously off the origin is being repurposed.
  b.position.x=b.position.y=0;
  setVertices(b,path);move(b.vertices,c)
 }
 b.position.x=b.positionPrev.x=x/mass;b.position.y=b.positionPrev.y=y/mass;
 b.area=total;setMass(b,mass);setInertia(b,sum);
 if(!local)for(let i=0;i<list.length;i++)refit(list[i],b.velocity)
}
// Passive spans keep the fields used for contact events, freezing and
// later promotion to an independent fragment. No renderer per span.
function blank(o,x=0,y=0,label='Body'){
 const pos=point(x,y),angle=o.angle??0;
 const b={
  id:Runtime.nextId(),type:'body',label:o.label??label,parts:null,parent:null,
  position:pos,positionPrev:point(x,y),angle,anglePrev:angle,
  vertices:[],axes:[],bounds:{min:point(),max:point()},
  velocity:point(),angularVelocity:0,speed:0,angularSpeed:0,force:point(),torque:0,
  positionImpulse:point(),constraintImpulse:{x:0,y:0,angle:0},totalContacts:0,
  isSensor:o.isSensor??false,isStatic:o.isStatic??false,isSleeping:false,
  sleepCounter:0,sleepThreshold:o.sleepThreshold??60,motion:0,
  density:o.density??.001,area:0,mass:0,inverseMass:0,inertia:0,inverseInertia:0,
  restitution:o.restitution??0,friction:o.friction??.1,frictionAir:o.frictionAir??.01,
  frictionStatic:o.frictionStatic??.5,slop:o.slop??.05,
  collisionFilter:{category:1,mask:0xffffffff,group:0,...o.collisionFilter},
  deltaTime:dt,timeScale:o.timeScale??1,circleRadius:o.circleRadius??0,
  events:null,plugin:{},render:null,_original:null
 };
 b.parts=[b];b.parent=b;
 return b
}
function appearance(b){
 const {min,max}=b.bounds;
 b.render={visible:true,opacity:1,strokeStyle:b.isStatic?'#555':'#ccc',
  fillStyle:b.isStatic?'#14151f':Runtime.choose(fills),lineWidth:b.isStatic?1:0,
  sprite:{xScale:1,yScale:1,xOffset:-(min.x-b.position.x)/(max.x-min.x),yOffset:-(min.y-b.position.y)/(max.y-min.y)}}
}
// Bounded cache of local primitive shapes. The record contains neither a
// body nor its material. Large one-off hand-drawn paths bypass the cache.
const templates=new Map();
function template(key,build){
 let f=templates.get(key);
 if(f)return f;
 const local=build(),signed=area(local,true),c=centre(local,signed),normals=axes([],local);
 move(local,c,-1);
 f={local,normals,area:Math.abs(signed),moment:moment(local)};
 if(templates.size>=64)templates.delete(templates.keys().next().value);
 templates.set(key,f);return f
}
function create(o={},f=null,x=o.position?.x??0,y=o.position?.y??0,label,passive=false){
 const b=blank(o,x,y,label);
 if(f){
  b.area=f.area;setMass(b,b.density*b.area);setInertia(b,inertiaScale*(b.mass/6*f.moment));
  const v=b.vertices;
  for(let i=0;i<f.local.length;i++){
   const p=vertex(b,f.local[i],i);
   p.x+=x;p.y+=y;v.push(p)
  }
  for(const n of f.normals)b.axes.push(point(n.x,n.y));
  refit(b,b.velocity)
 }else setVertices(b,o.vertices||corners(40,40));
 if(o.parts?.length)setParts(b,o.parts);
 if(o.isSleeping)Sleeping.set(b,true);
 if(b.angle)Geometry.transform(b,0,0,b.angle);
 if(o.mass!==undefined)setMass(b,o.mass);
 if(o.inertia!==undefined)setInertia(b,o.inertia);
 if(b.isStatic)setStatic(b,true);
 if(!passive)appearance(b);
 else if(!b.isStatic)Runtime.choose(fills);
 return b
}
function corners(w,h){return [point(),point(w,0),point(w,h),point(0,h)]}
function rounded(w,h,radius,quality){
 const raw=corners(w,h),path=[];
 const nx=[-1,0,1,0],ny=[0,-1,0,1];
 const distance=Math.sqrt(2*Math.pow(radius,2)),diagonal=.5/Math.sqrt(.5)*distance;
 let steps=quality===-1?1.75*Math.pow(radius,.32):quality;
 steps=Math.min(14,Math.max(2,steps));if(steps%2===1)steps++;
 const angle=Math.PI/2/steps;
 for(let i=0;i<4;i++){
  const j=(i+1)%4,x=raw[i].x-(nx[i]+nx[j])*diagonal,y=raw[i].y-(ny[i]+ny[j])*diagonal;
  const dx=nx[i]*radius,dy=ny[i]*radius;
  for(let k=0;k<steps;k++){
   const c=Math.cos(k*angle),s=Math.sin(k*angle);
   path.push(point(dx*c-dy*s+x,dx*s+dy*c+y))
  }
 }
 return path
}
function rectangle(x,y,w,h,o={},passive=false){
 const r=o.chamfer?.radius??0,q=o.chamfer?.quality??-1;
 const f=template('r/'+w+'/'+h+'/'+r+'/'+q,()=>r?rounded(w,h,r,q):corners(w,h));
 return create(o,f,x,y,'Rectangle Body',passive)
}
function polygon(x,y,n,r,o={},passive=false){
 const f=template('p/'+n+'/'+r,()=>{
  const path=[],step=2*Math.PI/n;
  for(let i=0;i<n;i++){
   const angle=step*.5+i*step;
   path.push(point(+(Math.cos(angle)*r).toFixed(3),+(Math.sin(angle)*r).toFixed(3)))
  }
  return path
 });
 return create(o,f,x,y,'Polygon Body',passive)
}
function circle(x,y,r,o={}){
 let n=Math.ceil(Math.max(10,Math.min(25,r)));n+=n%2;
 return polygon(x,y,n,r,{label:'Circle Body',circleRadius:r,...o})
}
const Body={create,blank,appearance,part:o=>create(o,null,undefined,undefined,undefined,true),
 setInertia,setMass,setDensity,setStatic,setVelocity,setAngularVelocity,setSpeed,updateVelocities,
 setPosition,setAngle,place,translate,rotate,scale,setVertices,setParts,applyForce,inertiaScale};
const Vertices={area,centre,translate:move,inertia,hull,axes};
const api={Body,Bodies:{rectangle,circle,polygon},Vertices};
if(typeof module!=='undefined')module.exports=api;else root.RigidBodies=api
})(globalThis,typeof require==='function'?require('./world.js'):globalThis.KubikiWorld);

