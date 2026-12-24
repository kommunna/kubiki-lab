'use strict';
(function(root,M){
const {Body,Composite,Constraint,Sleeping}=M;
const clamp=(v,l,h)=>Math.max(l,Math.min(v,h));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const near=(a,b,r)=>Math.abs(a.x-b.x)<r&&Math.abs(a.y-b.y)<r&&dist(a,b)<r;
const liquids=['oil','acid','honey','ferro','foam'];
const loose=['sand','snow','powder'];
const ports=['portal','hole'];
const tools=['rope','motor','jet','hinge','chute','bubble','detonator','extinguisher'];
const effects=['cold','spark','vortex','wave','foam','rain','laser','attract','repel','anti','cut'];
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
  this.sim=sim;this.joints=[];this.queue=[];this.traces=[];
 }
 clear(){
  for(const j of this.joints)Composite.remove(this.sim.engine.world,j);
  this.joints=[];this.queue=[];this.traces=[]
 }
 remove(b){
  this.joints=this.joints.filter(j=>{
   if(j.bodyA!==b&&j.bodyB!==b)return true;
   Composite.remove(this.sim.engine.world,j);return false
  })
 }
 shift(dx,dy){
  for(const j of this.joints)if(!j.bodyA){j.pointA.x+=dx;j.pointA.y+=dy}
  for(const p of [...this.queue,...this.traces]){p.x+=dx;p.y+=dy;if(p.end){p.end.x+=dx;p.end.y+=dy}}
 }
 init(b,opt){
  const sim=this.sim,o=b.art,k=b.label;
  if(opt.settings)o.settings={...opt.settings};
  if(k==='mud'||k==='clay'){
   o.units=opt.units??amount;o.water=k==='mud'?3:0;o.rest=0;o.bake=0;
   this.lump(b)
  }
  if(k==='paper'){reshape(b,1,.26);b.frictionAir=.064;o.life=1.1}
  if(k==='jelly'){b.restitution=.76;o.wobble=0}
  if(k==='stone')o.stage=opt.stage||0;
  if(k==='electro'){o.targets=new Set(['iron']);o.radius=7;o.active=true}
  if(k==='bomb')Object.assign(o,{channel:opt.settings?.channel??1,remote:!!opt.settings?.remote});
  if(k==='container')o.cargo=opt.settings?.cargo||'cube';
  if(ports.includes(k)){
   b.isSensor=true;
   const peer=sim.bodies.find(a=>a.label==='portal'&&a!==b&&!a.art.partner);
   if(k==='portal'&&peer){peer.art.partner=b;o.partner=peer;o.pair=peer.art.pair=peer.id%5}
  }
 }
 lump(b){
  const o=b.art,u=Math.sqrt(Math.min(1,o.units/amount));
  reshape(b,.46+.63*u,.27+.36*u);
  this.sim.contain(b)
 }
 unlock(k){
  if(!this.sim[k+'Open']){this.sim[k+'Open']=true;this.sim.notify(k)}
 }
 // Gather wet ash locally, and combine small lumps without counting a grain twice.
 settle(){
  const sim=this.sim,list=sim.grains.items,s=sim.size;
  let changed=false;
  for(const p of list){
   if(p.spent)continue;
   if(p.kind==='snow'&&p.hot){
    sim.water.pour(p.x,p.y,s,1);p.spent=changed=true;continue
   }
   if(p.kind==='sand'&&p.hot){p.heat=(p.heat||0)+1;p.hot=false}
   const product=p.kind==='ash'&&p.wetUntil>sim.t?'mud':
    p.kind==='sand'&&p.heat>=32?'glass':p.kind==='snow'&&p.compact?'ice':null;
   if(!product||sim.bodies.length>=300)continue;
   const batch=[];
   for(const q of list){
    if(q.kind===p.kind&&!q.spent&&near(p,q,s*(product==='mud'?1.25:.72)))batch.push(q);
    if(batch.length===(product==='mud'?16:24))break
   }
   if(product!=='mud'&&batch.length<8)continue;
   const b=sim.add(product,p.x,p.y,0,0,{units:batch.length});
   if(!b)continue;
   if(product==='mud'&&!sim.seenMud){sim.seenMud=true;sim.notify('mud')}
   if(product!=='mud')sim.scaleSolid(b,Math.sqrt(batch.length/48));
   if(product==='ice')b.art.released=48-batch.length;
   for(const q of batch)q.spent=true;
   changed=true
  }
  if(changed)sim.grains.items=list.filter(p=>!p.spent);
  const earth=sim.bodies.filter(b=>b.label==='clay'||b.label==='mud');
  for(const a of earth){
   const o=a.art;
   if(o.units>=amount||!sim.bodies.includes(a))continue;
   for(const b of earth){
    if(b===a||a.label!==b.label||!sim.bodies.includes(b)||!near(a.position,b.position,s*(o.width+b.art.width)*.59))continue;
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
   reshape(b,1.25,.68);
   if(!b.isStatic)Body.setDensity(b,.0032);
   sim.contain(b);this.unlock('brick')
  }
 }
 // Return true for a consumed drop. Other liquids never count as water.
 touch(p,b){
  const sim=this.sim,o=b.art,k=b.label;
  if(p.fluid){
   if(p.fluid==='acid'&&['wood','iron','paper','plastic','styro'].includes(k)){
    o.corrosion=(o.corrosion||0)+1;return true
   }
   if(p.fluid==='oil')o.oily=sim.t+1;
   if(p.fluid==='honey'&&!(p.warm>sim.t))o.sticky=sim.t+.1;
   if(p.fluid==='foam'){o.cushion=sim.t+.6;o.fire=false;o.wetUntil=sim.t+1.6}
   return false
  }
  if(k==='paper'&&!(o.soaked>sim.t)){o.soaked=sim.t+3;return true}
  if(k==='styro'||k==='bead')o.float=sim.t+.07;
  if((k==='mud'||k==='clay'&&!(o.dryAt>sim.t))&&o.water<8){
   o.water=Math.min(8,o.water+1);o.rest=0;o.wetted=true;return true
  }
  return false
 }
 contact(b,other,v){
  if(!b.art||other.isSensor)return;
  const o=b.art,k=b.label,hit=v/Math.sqrt(this.sim.size);
  if(k==='jelly')o.wobble=Math.min(.29,hit*.19);
  if(k==='plastic'&&hit>.6)o.flatten=true;
  if(k==='stone'&&hit>1.5||k==='styro'&&hit>.94||k==='container'&&hit>1.16)o.burst=true;
  if(o.bubble&&hit>.92)o.bubble=false
 }
 burst(b){
  const sim=this.sim,{x,y}=b.position,s=sim.size,k=b.label,o=b.art;
  sim.remove(b);
  if(k==='stone'&&o.stage){sim.grains.pour(sim,x,y,10,'sand');return}
  const n=k==='styro'?12:4;
  for(let i=0;i<n;i++){
   const a=i*2*Math.PI/n;
   const part=sim.add(k==='stone'?'stone':k==='styro'?'bead':o.cargo,x+s*.4*Math.cos(a),y+s*.4*Math.sin(a),i%4,0,{stage:1});
   if(!part?.art)continue;
   sim.scaleSolid(part,k==='styro'?.16:.45);
   push(part,s*.05*Math.cos(a),s*(.05*Math.sin(a)-.04))
  }
 }
 stepBody(b){
  const sim=this.sim,o=b.art,k=b.label,{x,y}=b.position,s=sim.size,g=sim.engine.gravity;
  if(o.burst){this.burst(b);return true}
  if(o.corrosion>=10){
   o.corrosion=0;
   if(o.s<s*.36){sim.remove(b);return true}
   sim.scaleSolid(b,.83);sim.wakeStack()
  }
  if(o.flatten){
   o.flatten=false;const w=Math.min(1.95,o.width*1.14);
   reshape(b,w,1/w)
  }
  if(k==='jelly')o.wobble*=.94;
  if(k==='mud'||k==='soil'||k==='clay')this.earth(b);
  if(o.oily){b.friction=o.oily>sim.t?.002:.51;if(o.oily<=sim.t)delete o.oily}
  if(o.sticky>sim.t||o.cushion>sim.t)Body.setVelocity(b,{x:b.velocity.x*.78,y:b.velocity.y*.78});
  if(o.float>sim.t||o.bubble)push(b,-.42*g.x,-.42*g.y);
  if(o.chute){
   const down=(b.velocity.x*g.x+b.velocity.y*g.y)/(Math.hypot(g.x,g.y)||1);
   if(down>s*.034)push(b,-b.velocity.x*.16,-b.velocity.y*.16)
  }
  if(o.jet?.fuel>0){
   const j=o.jet,a=j.angle*Math.PI/180+b.angle;
   j.fuel-=1/60;push(b,Math.cos(a)*s*j.power*.011,Math.sin(a)*s*j.power*.011);
   sim.flame(x-Math.cos(a)*s*.68,y-Math.sin(a)*s*.68,1)
  }
  if(o.motor&&!b.isStatic){Sleeping.set(b,false);Body.setAngularVelocity(b,o.motor*.025)}
  if(k==='paper'&&!b.isStatic){
   if(o.soaked>sim.t){o.fire=false;b.frictionAir=.012}
   else{b.frictionAir=.085;push(b,.075*Math.sin(sim.t*4+b.id),0)}
  }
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
  if(k==='detonator'){
   for(const a of sim.bodies)if(a.label==='bomb'&&a.art.channel===(opt.channel??1)){
    a.art.remote=false;a.art.fuse=.04
   }
   return
  }
  if(!b)return;
  const o=b.art;
  if(k==='motor')o.motor=o.motor?0:opt.spin??3;
  if(k==='jet')o.jet=o.jet?.fuel>0?null:{angle:-90,power:1,fuel:4,...opt};
  if(k==='chute'||k==='bubble')o[k]=!o[k];
  if(k==='hinge'){
   const old=this.joints.find(j=>!j.bodyA&&j.bodyB===b);
   if(old){this.joints.splice(this.joints.indexOf(old),1);Composite.remove(sim.engine.world,old)}
   else{
    const j=Constraint.create({pointA:{...p},bodyB:b,pointB:{x:p.x-b.position.x,y:p.y-b.position.y},length:0,stiffness:1});
    Composite.add(sim.engine.world,j);this.joints.push(j)
   }
  }
  Sleeping.set(b,false)
 }
 pour(kind,x,y,n=8){
  const sim=this.sim;
  if(loose.includes(kind))return sim.grains.pour(sim,x,y,n,kind);
  sim.water.pour(x,y,sim.size,n,kind==='water'?null:kind)
 }
 cast(kind,p,opt={}){
  const item={kind,x:p.x,y:p.y,opt:{...opt}};
  if(this.sim.paused)this.queue.push(item);else this.apply(item)
 }
 flash(p,end,color,life=.18){
  this.traces.push({x:p.x,y:p.y,end:{...end},color,life})
 }
 shock(p){
  const sim=this.sim,s=sim.size;
  const pool=sim.bodies.filter(b=>['iron','magnet','electro','bomb'].includes(b.label));
  const cells=new Map(),cellSize=s*.25;
  for(const d of sim.water.drops){
   if(d.fluid&&d.fluid!=='ferro')continue;
   const cell=Math.floor(d.x/cellSize)+65536*Math.floor(d.y/cellSize);
   if(!cells.has(cell))cells.set(cell,[]);
   cells.get(cell).push(d)
  }
  const todo=[{pos:p,r:.85}],seen=new Set();
  for(let i=0;i<todo.length;i++){
   const {pos,r}=todo[i];
   for(const b of pool)if(!seen.has(b)&&near(pos,b.position,(r+.59)*s)){
    seen.add(b);todo.push({pos:b.position,r:.59});
    this.flash(pos,b.position,'#8872ef');b.art.charge=sim.t+.35;
    if(b.label==='bomb'){b.art.remote=false;b.art.fuse=.06}
    if(b.label==='iron')b.art.input=1
   }
   const reach=(r+.12)*s;
   for(let y=Math.floor((pos.y-reach)/cellSize);y<=Math.floor((pos.y+reach)/cellSize);y++){
    for(let x=Math.floor((pos.x-reach)/cellSize);x<=Math.floor((pos.x+reach)/cellSize);x++){
     const bucket=cells.get(x+65536*y);
     if(bucket)for(const d of bucket)if(!seen.has(d)&&near(pos,d,reach)){
      seen.add(d);todo.push({pos:d,r:.12});this.flash(pos,d,'#7675f1')
     }
    }
   }
  }
 }
 laser(p,angle){
  const sim=this.sim,s=sim.size;
  let x=p.x,y=p.y,dx=Math.cos(angle),dy=Math.sin(angle),last=p,mirror;
  for(let i=0;i<1500;i++){
   x+=dx*s*.07;y+=dy*s*.07;
   if(x<0||x>sim.w||y<0||y>sim.h)break;
   const b=sim.pick({x,y});
   if(!b){mirror=null;continue}
   if(b===mirror)continue;
   if(b.label!=='glass'){
    sim.heatAt(x,y,s*.12,.12);sim.flame(x,y,1);break
   }
   this.flash(last,{x,y},'#fb404d');last={x,y};mirror=b;
   const c=Math.cos(b.angle),si=Math.sin(b.angle),u=x-b.position.x,v=y-b.position.y;
   let nx=c,ny=si;
   if(Math.abs(c*u+si*v)<Math.abs(c*v-si*u)){nx=-si;ny=c}
   const dot=2*(nx*dx+ny*dy);dx-=dot*nx;dy-=dot*ny
  }
  this.flash(last,{x,y},'#fb404d')
 }
 apply(p){
  const sim=this.sim,s=sim.size,k=p.kind,opts=p.opt,g=sim.engine.gravity;
  if(k==='laser')return this.laser(p,(opts.angle??0)*Math.PI/180);
  if(k==='spark')return this.shock(p);
  if(k==='rain')return sim.water.pour(clamp(p.x+(Math.random()-.5)*s*4,0,sim.w),.12*s,s,3);
  if(k==='extinguisher'){
   for(let i=-1;i<=1;i++){
    this.pour('foam',p.x+i*s*.33,p.y,2);
    for(const d of sim.water.drops.slice(-2)){d.vx=i*s*.06;d.vy=s*.09}
   }
   return
  }
  if(k==='foam')return this.pour('foam',p.x,p.y,5);
  if(k==='cut'){
   const b=sim.pick(p);if(!b||b.isSensor||b.art.cuts>=3)return;
   if(b.label==='wood'&&!b.art.stage){sim.splitWood(b);return}
   if(b.label==='brick'){sim.fracture(b);return}
   if(b.label==='glass'){sim.shatter(b);return}
   if(['bomb','spring','fan','tap','electro','slime'].includes(b.label)||b.art.cuts&&sim.t-b.art.cutAt<.25)return;
   const d=b.art.s*b.art.width*.25,dx=Math.cos(b.angle)*d,dy=Math.sin(b.angle)*d;
   const other=sim.add(b.label,b.position.x+dx,b.position.y+dy,b.art.color,b.angle,{settings:b.art.settings});
   if(!other)return;
   Object.assign(other.art,{...b.art,pin:null,targets:b.art.targets&&new Set(b.art.targets)});
   other.art.width=b.label==='paper'?1:['clay','mud'].includes(b.label)?1.09:1;
   other.art.height=b.label==='paper'?.26:['clay','mud'].includes(b.label)?.63:1;other.art.s=s;sim.scaleSolid(other,b.art.s/s);
   Body.translate(b,{x:-dx,y:-dy});
   const w=b.art.width*.5;
   for(const a of [other,b]){
    reshape(a,w,b.art.height);a.art.cuts=(a.art.cuts||0)+1;a.art.cutAt=sim.t;
    for(const field of ['units','water','capacity','life'])if(a.art[field])a.art[field]=field==='water'?Math.floor(a.art[field]/2):a.art[field]*.5
   }
   return
  }
  if(k==='wave')sim.rings.push({x:p.x,y:p.y,t:0});
  if(k==='cold'){
   let n=0;
   for(const d of sim.water.drops)if(!d.fluid&&!d.absorbed&&near(p,d,s*.92)&&n<48){n++;d.frozen=true}
   if(n>=4&&sim.bodies.length<300){
    const b=sim.add('ice',p.x,p.y);
    sim.scaleSolid(b,Math.sqrt(n/48));b.art.released=48-n;
    sim.water.drops=sim.water.drops.filter(d=>!d.frozen)
   }else for(const d of sim.water.drops)delete d.frozen;
  }
  function field(pos,b){
   const x=(pos.x-p.x)/s,y=(pos.y-p.y)/s,r=Math.hypot(x,y);
   if(r>(k==='wave'?4.5:k==='cold'?1.25:3.3))return;
   if(k==='cold'){
    if(b){b.art.heat=Math.max(0,b.art.heat-.08);b.art.frost=sim.t+3;b.art.fire=false}
    return
   }
   const f=(k==='wave'?.29:.023)*s/(r+.16);
   let dx=x*f,dy=y*f;
   if(k==='attract'){dx=-dx;dy=-dy}
   if(k==='anti'){dx=-g.x*.52;dy=-g.y*.52}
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
  this.traces=this.traces.filter(p=>(p.life-=1/60)>0);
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
   if(k==='tap'&&!(o.next>sim.t)){
    this.pour(opt.fluid||'water',p.x,p.y+s*.72,2);
    o.next=sim.t+.12/(opt.rate??1)
   }
   if(k==='electro')o.active=(sim.t%(opt.period??2))<(opt.period??2)*.5;
   if(!ports.includes(k))continue;
   if(k==='portal'&&!o.partner)continue;
   for(const group of [sim.bodies.slice(),sim.water.drops,sim.grains.items]){
    for(const obj of group){
     const q=obj.position||obj;
     if(obj===b||obj.isStatic||obj.isSensor||obj.portalAt>sim.t)continue;
     const r=dist(p,q)/s;
     if(k==='portal'){
      if(r>.64)continue;
      const v=obj.velocity||{x:obj.vx,y:obj.vy},d=Math.hypot(v.x,v.y)||1;
      const dest={x:o.partner.position.x+v.x/d*s*.86,y:o.partner.position.y+v.y/d*s*.86};
      if(obj.position){Body.setPosition(obj,dest);Sleeping.set(obj,false)}else Object.assign(obj,dest);
      obj.portalAt=sim.t+.38
     }else if(r<.46){
      if(obj.position)sim.remove(obj);else obj.absorbed=obj.spent=true
     }else if(r<(opt.range??5)){
      const f=.04/(r*r+.1);
      const dx=(p.x-q.x)*f,dy=(p.y-q.y)*f;
      if(obj.position)push(obj,dx,dy);else{obj.vx+=dx;obj.vy+=dy}
     }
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
    if(d.fluid==='foam'&&(d.ttl-=1/60)<=0)d.absorbed=true;
    if(d.burning){
     if((d.life-=1/60)<=0)d.absorbed=true;
     else if(Math.random()<.05)sim.flame(d.x,d.y,1)
    }
   }
   sim.water.drops=sim.water.drops.filter(d=>!d.absorbed)
  }
 }
}
Lab.liquids=liquids;Lab.loose=loose;Lab.tools=tools;Lab.effects=effects;
if(typeof module!=='undefined')module.exports=Lab;else root.Lab=Lab
})(globalThis,typeof require==='function'?require('./vendor/matter.min.js'):globalThis.Matter);
