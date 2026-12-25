'use strict';
(function(root,M){
const {Body,Composite,Constraint,Sleeping}=M;
const clamp=(v,l,h)=>Math.max(l,Math.min(v,h));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const near=(a,b,r)=>Math.abs(a.x-b.x)<r&&Math.abs(a.y-b.y)<r&&dist(a,b)<r;
const liquids=['acid','honey','ferro'];
const loose=['sand','snow','powder'];
const ports=['portal','hole'];
const tools=['rope','motor','jet','bubble'];
const effects=['vortex','rain','attract','repel'];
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
  const j=Constraint.create({pointA:{...point},bodyB:b,pointB:{x:point.x-b.position.x,y:point.y-b.position.y},length:0,stiffness:1});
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
  if(k==='mud'||k==='clay'){
   o.units=opt.units??amount;o.water=k==='mud'?3:0;o.rest=0;o.bake=0;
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
 unlock(k){
  if(!this.sim[k+'Open']){this.sim[k+'Open']=true;this.sim.notify(k)}
 }
 // Gather wet ash locally, and combine small lumps without counting a grain twice.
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
   const product=p.kind==='ash'&&p.wetUntil>sim.t?'mud':
    p.kind==='snow'&&p.compact?'ice':null;
   if(!product||sim.bodies.length>=300)continue;
   const batch=[];
   collect??=sim.grains.neighbourhood(sim);
   collect(p.x,p.y,s*(product==='mud'?1.25:.72),q=>{
    if(q.kind===p.kind)batch.push(q);
    return batch.length===(product==='mud'?16:24)
   });
   if(product!=='mud'&&batch.length<8)continue;
   const b=sim.add(product,p.x,p.y,0,0,{units:batch.length});
   if(!b)continue;
   if(product==='mud'&&!sim.seenMud){sim.seenMud=true;sim.notify('mud')}
   if(product!=='mud')sim.scaleSolid(b,Math.sqrt(batch.length/48));
   if(product==='ice'){
    b.art.released=48-batch.length;
    sim.grains.lastPress.set(b,sim.t) // Newly compacted ice cannot trigger its own avalanche.
   }
   for(const q of batch)q.spent=true;
   changed=true
  }
  if(changed)sim.grains.items=list.filter(p=>!p.spent);
  const earth=sim.bodies.filter(b=>b.label==='clay'||b.label==='mud');
  for(const a of earth){
   const o=a.art;
   if(o.custom||o.units>=amount||!sim.bodies.includes(a))continue;
   for(const b of earth){
    if(b.art.custom||b===a||a.label!==b.label||!sim.bodies.includes(b)||!near(a.position,b.position,s*(o.width+b.art.width)*.59))continue;
    o.units+=b.art.units;o.short=false;o.wetted=o.wetted||b.art.wetted;o.water=Math.min(8,o.water+b.art.water);o.rest=0;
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
   o.kind=b.label='soil';o.bloom=0;return
  }
  if(!hot)return;
  if(o.kind==='clay'&&(!o.wetted||o.units<amount)){
   if(o.units<amount&&!o.short&&o.wetted){o.short=true;sim.notify('short')}
   return
  }
  if(o.water>0){
   o.water=Math.max(0,o.water-.105);
   if((o.steam=(o.steam||0)+1)%5===0)sim.particle(x+(Math.random()-.5)*s*.55,y-s*.28,0,-s,s*.14,.55,'steam');
   if(o.water>0)return
  }
  if(o.kind==='mud'){
   b.label=o.kind='clay';o.wetted=false;o.dryAt=sim.t+.65;
   this.unlock('clay');return
  }
  if(++o.bake>=55){
   o.kind=b.label='brick';o.stage=0;o.ready=sim.t+.45;
   if(!o.mesh)reshape(b,1.25,.68);else o.custom=true;
   if(!b.isStatic)Body.setDensity(b,.0032);
   sim.contain(b);this.unlock('brick')
  }
 }
 // Return true for a consumed drop. Other liquids never count as water.
 touch(p,b){
  const sim=this.sim,o=b.art,k=b.label;
  if(p.fluid){
   if(p.fluid==='acid'&&(sim.shapes.pens.has(k)||k==='mud'||k==='soil')){
    (o.acidHits??=[]).push({x:p.x,y:p.y});return true
   }
   if(p.fluid==='honey'&&!(p.warm>sim.t+.65))o.sticky=sim.t+.1;
   return false
  }
  if((k==='mud'||k==='clay'&&!(o.dryAt>sim.t))&&o.water<8){
   o.water=Math.min(8,o.water+1);o.rest=0;o.wetted=true;return true
  }
  return false
 }
 contact(b,other,v){
  if(!b.art||other.isSensor)return;
  const o=b.art,k=b.label,hit=v/Math.sqrt(this.sim.size);
  if(k==='stone'&&!o.custom&&hit>1.5)o.burst=true;
  if(o.bubble&&hit>.92)o.bubble=false
 }
 burst(b){
  const sim=this.sim,{x,y}=b.position,s=sim.size,k=b.label,o=b.art;
  sim.remove(b);
  if(k==='stone'&&o.stage){sim.grains.pour(sim,x,y,10,'sand');return}
  const n=4;
  for(let i=0;i<n;i++){
   const a=i*2*Math.PI/n;
   const part=sim.add('stone',x+s*.4*Math.cos(a),y+s*.4*Math.sin(a),i%4,0,{stage:1});
   if(!part?.art)continue;
   sim.scaleSolid(part,.45);
   push(part,s*.05*Math.cos(a),s*(.05*Math.sin(a)-.04))
  }
 }
 stepBody(b){
  const sim=this.sim,o=b.art,k=b.label,{x,y}=b.position,s=sim.size,g=sim.engine.gravity;
  if(o.burst){this.burst(b);return true}
  if(k==='mud'||k==='soil'||k==='clay')this.earth(b);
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
 connect(a,b,opt={}){
  if(!a||!b||a===b||!this.sim.bodies.includes(a)||!this.sim.bodies.includes(b))return;
  const s=this.sim.size;
  const j=Constraint.create({bodyA:a,bodyB:b,length:dist(a.position,b.position)*(opt.length??100)/100,stiffness:1/(1+(opt.stretch??25)*.14),damping:.06});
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
  for(const a of [sim.water.drops,sim.grains.items])for(const q of a)field(q)
 }

 before(){
  const sim=this.sim,s=sim.size;
  for(const p of this.queue)this.apply(p);
  this.queue=[];
  this.joints=this.joints.filter(j=>{
   if(!j.bodyA)return true;
   const d=dist(j.bodyA.position,j.bodyB.position);
   if(j.limit<100&&d>j.reach+s*(.05+j.limit*.025)){
    Composite.remove(sim.engine.world,j);return false
   }
   j.stiffness=d>=j.reach?j.elastic:0;
   return true
  });
  for(const b of [...sim.bodies]){
   const k=b.label,o=b.art,p=b.position,opt=o.settings||{},a=(opt.angle??0)*Math.PI/180+b.angle;
   if(k==='fan'){
    const power=opt.power??1,range=opt.range??5;
    sim.wind(p.x,p.y,Math.cos(a),Math.sin(a),power,range,b)
   }
   if(!ports.includes(k))continue;
   if(k==='portal'&&!o.partner)continue;
   for(const group of [sim.bodies.slice(),sim.water.drops,sim.grains.items]){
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
      if(obj.position){Body.setPosition(obj,dest);Sleeping.set(obj,false)}else Object.assign(obj,dest);
      obj.portalAt=sim.t+.38
      continue
     }
     const radius=.48*Math.max(o.width,o.height);
     if(!obj.position&&r<radius){obj.absorbed=obj.spent=true;continue}
     let dx=p.x-q.x,dy=p.y-q.y;
     if(obj.position){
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
        if(!sim.bodies.includes(obj))continue;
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
    sim.grains.items=sim.grains.items.filter(d=>!d.spent)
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
