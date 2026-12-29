'use strict';
(function(root,M){
const Joints=typeof require==='function'?require('./joints.js'):root.Joints;
const {Sleeping}=typeof require==='function'?require('./contacts.js'):root.Contacts;
const {Body}=typeof require==='function'?require('./bodies.js'):root.RigidBodies;
const {Composite}=M;
const clamp=(v,l,h)=>Math.max(l,Math.min(v,h));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const near=(a,b,r)=>Math.abs(a.x-b.x)<r&&Math.abs(a.y-b.y)<r&&dist(a,b)<r;
const liquids=['water','acid','honey','ferro'];
const loose=['sand','sand2','powder'];
const ports=['portal','hole'];
const tools=['rope','motor','bubble'];
const effects=['vortex','attract','repel'];
const amount=8;
function push(b,x,y){
 if(b.isStatic)return;
 Sleeping.set(b,false);
 Body.setVelocity(b,{x:b.velocity.x+x,y:b.velocity.y+y})
}
function reshape(b,w,h){
 const pin=b.isStatic,a=b.angle,o=b.art;
 if(pin)Body.setStatic(b,false);
 Body.setAngle(b,0);Body.scale(b,w/o.width,h/o.height);Body.setAngle(b,a);
 o.width=w;o.height=h;
 if(pin)Body.setStatic(b,true);
 Sleeping.set(b,false)
}
class Lab{
 constructor(sim){
  this.sim=sim;this.joints=[];this.queue=[];
 }
 clear(){
  for(const j of this.joints)Composite.remove(this.sim.engine.world,j);
  this.joints=[];this.queue=[]
 }
 remove(b){
  this.joints=this.joints.filter(j=>{
   if(j.bodyA!==b&&j.bodyB!==b)return true;
   Composite.remove(this.sim.engine.world,j);return false
  })
 }
 nails(b){
  return this.joints.filter(j=>!j.bodyA&&j.bodyB===b)
 }
 unhook(j){
  const i=this.joints.indexOf(j);
  if(i<0)return;
  this.joints.splice(i,1);Composite.remove(this.sim.engine.world,j);
  if(j.bodyB)Sleeping.set(j.bodyB,false)
 }
 bind(j,b,point=j.pointA){
  j.bodyB=b;j.angleB=b.angle;j.pointA={...point};
  j.pointB={x:point.x-b.position.x,y:point.y-b.position.y};
  b.constraintImpulse.x=b.constraintImpulse.y=b.constraintImpulse.angle=0;
  Sleeping.set(b,false)
 }
 pin(b,point){
  const old=this.nails(b).find(j=>dist(j.pointA,point)<this.sim.size*.145);
  if(old){this.unhook(old);return}
  const j=Joints.create({pointA:{...point},bodyB:b,pointB:{x:point.x-b.position.x,y:point.y-b.position.y},length:0,stiffness:1});
  this.bind(j,b);
  Composite.add(this.sim.engine.world,j);this.joints.push(j);
  return j
 }
 // A merged body inherits the fasteners and attached devices of its sources.
 transfer(src,b){
  for(const j of [...this.joints]){
   if(!j.bodyA&&j.bodyB===src){this.bind(j,b);continue}
   if(j.bodyA===src)j.bodyA=b;
   if(j.bodyB===src)j.bodyB=b;
   if(j.bodyA===j.bodyB)this.unhook(j)
  }
  for(const f of this.sim.balloons)if(f.owner===src){f.owner=b;f.rope.bodyA=b}
  for(const k of ['motor','jet','bubble'])if(src.art[k]&&!b.art[k])b.art[k]=src.art[k]
 }
 shift(dx,dy){
  for(const j of this.joints)if(!j.bodyA){j.pointA.x+=dx;j.pointA.y+=dy}
  for(const p of this.queue){p.x+=dx;p.y+=dy}
 }
 init(b,opt){
  const sim=this.sim,o=b.art,k=b.label;
  if(k!=='hole'&&opt.settings)o.settings={...opt.settings};
  if(k==='mud'){
   o.units=opt.units??amount;o.water=3;o.rest=0;
   this.lump(b)
  }
  if(k==='jelly'){b.restitution=.76;o.wobble=0}
  if(k==='stone')o.stage=opt.stage||0;
  if(ports.includes(k)){
   b.isSensor=true;
   const peer=sim.bodies.find(a=>a.label==='portal'&&a!==b&&!a.art.partner);
   if(k==='portal'&&peer){peer.art.partner=b;o.partner=peer;o.pair=peer.art.pair=peer.id%5}
  }
 }
 lump(b){
  const o=b.art,u=Math.sqrt(Math.min(1,o.units/amount));
  if(!o.mesh)reshape(b,.46+.63*u,.27+.36*u);
  this.sim.contain(b)
 }
 // Neither type of ash binds water or produces solid lumps.
 settle(){
  const sim=this.sim,list=sim.grains.items,s=sim.size;
  let changed=false,collect;
  for(const p of list){
   if(p.spent)continue;
   if(p.kind==='snow'&&p.heat>=.32){
    sim.water.pour(p.x,p.y,s,1);p.spent=changed=true;continue
   }
   if(p.kind==='sand'&&p.heat>=1){
    sim.water.molten(sim,p);p.spent=changed=true;continue
   }
   if(p.kind!=='snow'||!p.compact||sim.bodies.length>=300)continue;
   const batch=[];
   collect??=sim.grains.neighbourhood(sim);
   collect(p.x,p.y,s*.72,q=>{
    if(q.kind===p.kind)batch.push(q);
    return batch.length===24
   });
   if(batch.length<8)continue;
   const b=sim.add('ice',p.x,p.y,0,0,{units:batch.length});
   if(!b)continue;
   sim.scaleSolid(b,Math.sqrt(batch.length/48));
   b.art.released=48-batch.length;
   sim.grains.lastPress.set(b,sim.t);
   for(const q of batch)q.spent=true;
   changed=true
  }
  if(changed)sim.grains.items=list.filter(p=>!p.spent);
  const earth=sim.bodies.filter(b=>b.label==='mud');
  for(const a of earth){
   const o=a.art;
   if(o.custom||o.units>=amount||!sim.bodies.includes(a))continue;
   for(const b of earth){
    if(b.art.custom||b===a||a.label!==b.label||!sim.bodies.includes(b)||!near(a.position,b.position,s*(o.width+b.art.width)*.59))continue;
    o.units+=b.art.units;o.water=Math.min(8,o.water+b.art.water);o.rest=0;
    sim.remove(b);this.lump(a);break
   }
  }
 }
 earth(b){
  const sim=this.sim,o=b.art,{x,y}=b.position,s=sim.size;
  if(o.kind==='soil'){o.bloom=Math.min(1,o.bloom+1/180);return}
  const hot=o.input>0;o.input=0;
  if(hot||b.speed>s*.002||Math.abs(b.angularVelocity)>.01||sim.grab?.parts.some(p=>p.b===b))o.rest=0;
  else o.rest++;
  if(o.kind==='mud'&&o.rest>=420){
   delete o.flex;delete o.strikes;
   o.kind=b.label='soil';o.bloom=0;return
  }
  if(!hot)return;
  if(o.water>0){
   o.water=Math.max(0,o.water-.105);
   if((o.steam=(o.steam||0)+1)%5===0)sim.particle(x+(Math.random()-.5)*s*.55,y-s*.28,0,-s,s*.14,.55,'steam');
   if(o.water>0)return
  }
 }
 // Return true for a consumed drop. Other liquids never count as water.
 touch(p,b){
  const sim=this.sim,o=b.art,k=b.label;
  if(p.fluid){
   if(p.fluid==='honey'&&!(p.warm>sim.t+.65))o.sticky=sim.t+.1;
   return false
  }
  if(k==='mud'&&o.water<8){
   o.water=Math.min(8,o.water+1);o.rest=0;return true
  }
  return false
 }
 contact(b,other,v){
  if(!b.art||other.isSensor)return;
  const o=b.art,k=b.label,hit=v/Math.sqrt(this.sim.size);
  if(o.bubble&&hit>.92)o.bubble=false
 }
 stepBody(b){
  const sim=this.sim,o=b.art,k=b.label,{x,y}=b.position,s=sim.size,g=sim.engine.gravity;

  if(k==='mud'||k==='soil')this.earth(b);
  if(o.sticky>sim.t)Body.setVelocity(b,{x:b.velocity.x*.78,y:b.velocity.y*.78});
  if(o.bubble)push(b,-.42*g.x,-.42*g.y);
  if(o.jet?.fuel>0){
   const j=o.jet,a=j.angle*Math.PI/180+b.angle;
   j.fuel-=1/60;push(b,Math.cos(a)*s*j.power*.011,Math.sin(a)*s*j.power*.011);
   sim.flame(x-Math.cos(a)*s*.68,y-Math.sin(a)*s*.68,1)
  }
  if(o.motor&&!b.isStatic){Sleeping.set(b,false);Body.setAngularVelocity(b,o.motor*.025)}
  return false
 }
 // An intact sliver is a short flexure. The rigid solver handles the pivot, body
 // weights, contacts and gravity. Only relative rotation stores energy.
 fibre(a,b,point,width){
  const offset=p=>({x:point.x-p.position.x,y:point.y-p.position.y});
  const j=Joints.create({bodyA:a,bodyB:b,pointA:offset(a),pointB:offset(b),
   length:0,stiffness:.86,damping:.09});
  j.fibre={width:clamp(width,.65,3.1),rest:b.angle-a.angle};
  this.joints.push(j);Composite.add(this.sim.engine.world,j);
  return j
 }
 flexure(j){
  const {bodyA:a,bodyB:b,fibre:f}=j;
  if(a.isSleeping&&b.isSleeping)return true;
  const angle=b.angle-a.angle-f.rest,omega=b.angularVelocity-a.angularVelocity;
  const inv=a.inverseInertia+b.inverseInertia;
  if(!inv)return true;
  // Bending stiffness scales with the cube of the surviving thickness.
  // Limit the frequency for very light chips. Equal opposite torques
  // preserve angular momentum even when the parent is free to rotate.
  const k=Math.min(.11,3.1*f.width**3*(this.sim.size/60)**4*inv);
  const impulse=clamp(k*angle+.48*Math.sqrt(k)*omega,-.12,.12)/inv;
  const bend=Math.abs(angle);
  const dx=a.position.x+j.pointA.x-b.position.x-j.pointB.x;
  const dy=a.position.y+j.pointA.y-b.position.y-j.pointB.y;
  if(bend>.48||Math.hypot(dx,dy)>this.sim.size*.14){
   Composite.remove(this.sim.engine.world,j);
   Sleeping.set(a,false);Sleeping.set(b,false);
   this.sim.shapes.splinters(this.sim,{x:a.position.x+j.pointA.x,y:a.position.y+j.pointA.y},
    a.angle,this.sim.size,a.velocity,6,a.angle+this.sim.shapes.grainAngle(a));
   return false
  }
  if(Math.abs(impulse)*inv>.00001){
   if(!a.isStatic)Body.setAngularVelocity(a,a.angularVelocity+impulse*a.inverseInertia);
   if(!b.isStatic)Body.setAngularVelocity(b,b.angularVelocity-impulse*b.inverseInertia)
  }
  return true
 }
 connect(a,b,opt={}){
  if(!a||!b||a===b||!this.sim.bodies.includes(a)||!this.sim.bodies.includes(b))return;
  const j=Joints.create({bodyA:a,bodyB:b,length:dist(a.position,b.position)*(opt.length??100)/100,stiffness:1/(1+(opt.stretch??25)*.14),damping:.06});
  j.limit=opt.tension??75;j.reach=j.length;j.elastic=j.stiffness;
  this.joints.push(j);Composite.add(this.sim.engine.world,j);return j
 }
 attach(k,b,p,opt={}){
  const sim=this.sim;
  if(!b)return;
  const o=b.art;
  if(k==='motor')o.motor=o.motor?0:opt.spin??3;
  if(k==='jet')o.jet=o.jet?.fuel>0?null:{angle:-90,power:1,fuel:4,...opt};
  if(k==='bubble')o[k]=!o[k];
  Sleeping.set(b,false)
 }
 pour(kind,x,y,n=8,wet=false){
  const sim=this.sim;
  if(kind==='sand2')kind='sand';
  if(loose.includes(kind))return sim.grains.pour(sim,x,y,n,kind,wet);
  sim.water.pour(x,y,sim.size,n,kind==='water'?null:kind)
 }
 cast(kind,p,opt={}){
  const item={kind,x:p.x,y:p.y,opt:{...opt}};
  if(this.sim.paused)this.queue.push(item);else this.apply(item)
 }
 apply(p){
  const sim=this.sim,s=sim.size,k=p.kind,opts=p.opt,g=sim.engine.gravity;
  if(k==='rain')return sim.water.pour(clamp(p.x+(Math.random()-.5)*s*4,0,sim.w),.12*s,s,3);
  function field(pos,b){
   const x=(pos.x-p.x)/s,y=(pos.y-p.y)/s,r=Math.hypot(x,y);
   if(r>3.3)return;
   const f=.023*s/(r+.16);
   let dx=x*f,dy=y*f;
   if(k==='attract'){dx=-dx;dy=-dy}
   if(k==='vortex'){dx=(-y-x*.4)*f;dy=(x-y*.4)*f}
   if(b)push(b,dx,dy);else{pos.vx+=dx;pos.vy+=dy}
  }
  for(const b of sim.bodies)field(b.position,b);
  for(const a of [sim.water.drops,sim.pbd.items])for(const q of a)field(q)
 }

 before(){
  const sim=this.sim,s=sim.size;
  for(const p of this.queue)this.apply(p);
  this.queue=[];
  // Keep the link order stable when several strings or fibres break
  // together. Do not copy all surviving pins on every tick.
  const list=this.joints;
  let kept=0;
  for(let i=0;i<list.length;i++){
   const j=list[i];
   if(j.fibre){
    if(!this.flexure(j))continue
   }else if(j.bodyA){
    const d=dist(j.bodyA.position,j.bodyB.position);
    if(j.limit<100&&d>j.reach+s*(.05+j.limit*.025)){
     Composite.remove(sim.engine.world,j);continue
    }
    j.stiffness=d>=j.reach?j.elastic:0
   }
   if(i!==kept)list[kept]=j;
   kept++
  }
  list.length=kept;
  for(const b of [...sim.bodies]){
   const k=b.label,o=b.art,p=b.position,opt=o.settings||{},a=(opt.angle??0)*Math.PI/180+b.angle;
   if(k==='fan'){
    const power=opt.power??1,range=opt.range??5;
    sim.wind(p.x,p.y,Math.cos(a),Math.sin(a),power,range,b)
   }
   if(!ports.includes(k))continue;
   if(k==='portal'&&!o.partner)continue;
   for(const group of [sim.bodies.slice(),sim.water.drops,sim.pbd.items]){
    for(const obj of group){
     const q=obj.position||obj;
     if(obj===b||obj.pocket||obj.isSensor||obj.portalAt>sim.t)continue;
     const fixed=obj.isStatic||obj.art&&this.nails(obj).length;
     if(fixed&&k==='portal')continue;
     const r=dist(p,q)/s;
     if(k==='portal'){
      if(r>.64*Math.max(o.width,o.height))continue;
      const v=obj.velocity||{x:obj.vx,y:obj.vy},d=Math.hypot(v.x,v.y)||1;
      const dest={x:o.partner.position.x+v.x/d*s*.86,y:o.partner.position.y+v.y/d*s*.86};
      if(obj.position){sim.passPortal(obj,b);Body.setPosition(obj,dest);Sleeping.set(obj,false)}else Object.assign(obj,dest);
      obj.portalAt=sim.t+(obj.position?.09:.38)
      continue
     }
     const radius=.48*Math.max(o.width,o.height);
     if(!obj.position&&r<radius){obj.absorbed=obj.spent=true;continue}
     let dx=p.x-q.x,dy=p.y-q.y;
     if(obj.position){
      if(!fixed)sim.traceOrbit(obj,b,dx,dy);
      const R=radius*s+(fixed?0:s*.55),{min,max}=obj.bounds;
      if(min.x<=p.x+R&&max.x>=p.x-R&&min.y<=p.y+R&&max.y>=p.y-R){
       if(!(obj.art.biteAt>sim.t)){
        obj.art.biteAt=sim.t+.049;
        const eaten=sim.shapes.consume(sim,obj,b);
        if(eaten&&!fixed&&sim.bodies.includes(obj)){
         // Keep a wide body engaged long enough to feed its centre.
         Body.setVelocity(obj,{x:obj.velocity.x*.52,y:obj.velocity.y*.52});
         Body.setAngularVelocity(obj,obj.angularVelocity*.72)
        }
        if(!sim.bodies.includes(obj)){
         if(eaten&&!sim.bodies.some(v=>!v.isSensor))sim.earn('missing');
         continue
        }
        if(!eaten&&r<radius&&!fixed){
         // Pull a hollow rim past the mouth, even on a perfectly centred drop.
         push(obj,s*.026,0)
        }
       }
      }
     }
     if(fixed||!r)continue;
     // Inward pull extends across the field. Add clockwise acceleration
     // and bleed angular momentum near the mouth so orbits spiral inward.
     const nx=dx/(s*r),ny=dy/(s*r);
     const vx=obj.position?obj.velocity.x:obj.vx,vy=obj.position?obj.velocity.y:obj.vy;
     const pull=s*(.0058+.04*r/(r*r+.16));
     const turn=pull*.45*Math.min(1,r/2.5)-(vx*ny-vy*nx)*(.024+.13/(1+r*r));
     const brake=r<radius*1.65 ? .27 : .008;
     const ax=nx*pull+ny*turn-vx*brake,ay=ny*pull-nx*turn-vy*brake;
     if(obj.position)push(obj,ax,ay);
     else{obj.vx+=ax;obj.vy+=ay}
    }
   }
   if(k==='hole'){
    sim.water.drops=sim.water.drops.filter(d=>!d.absorbed);
    if(sim.pbd.items.some(d=>d.spent))sim.pbd.items=sim.pbd.items.filter(d=>!d.spent)
   }
  }
  if(sim.water.drops.some(d=>d.fluid)){
   const magnets=sim.bodies.filter(b=>b.art.targets&&b.art.active!==false);
   for(const d of sim.water.drops){
    if(d.fluid==='ferro'){
     d.spike=0;
     for(const m of magnets){
      const x=m.position.x-d.x,y=m.position.y-d.y,r=Math.hypot(x,y)/s;
      if(r>m.art.radius)continue;
      const f=.023/(r+.15);d.vx+=x*f;d.vy+=y*f;
      d.spike=1-r/m.art.radius;d.dir=Math.atan2(y,x)
     }
    }
   }
  }
 }
}
Lab.liquids=liquids;Lab.loose=loose;Lab.tools=tools;Lab.effects=effects;
if(typeof module!=='undefined')module.exports=Lab;else root.Lab=Lab
})(globalThis,typeof require==='function'?require('./vendor/matter.min.js'):globalThis.Matter);
