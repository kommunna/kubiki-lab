'use strict';
(function(root,M,Water,Grains){
const Contours=typeof require==='function'?require('./contours.js'):root.Contours;
const PBDSand=typeof require==='function'?require('./pbd.js'):root.PBDSand;
const Shapes=typeof require==='function'?require('./shapes.js'):root.Shapes;
const Buoyancy=typeof require==='function'?require('./buoyancy.js'):root.Buoyancy;
const Lab=typeof require==='function'?require('./lab.js'):root.Lab;
const {Bodies,Body,Composite,Engine,Query,Sleeping}=M;
const clamp=(v,l,h)=>Math.max(l,Math.min(v,h));
const rand=(a,b)=>a+(b-a)*Math.random();
const dt=1/60;
const matterFills=['#f19648','#f5d259','#f55a3c','#063e7b','#ececd1'];
// Sweep one convex part along a translation. Each separating axis gives a
// time interval of overlap. Intersect them to catch even a thin moving edge.
// The offset is virtual so that testing a group never mutates its members.
function sweepPart(a,b,x,y,dx,dy,hit){
 const left=a.bounds.min,right=a.bounds.max,lo=b.bounds.min,hi=b.bounds.max;
 if(right.x+x+Math.max(0,dx)<lo.x||left.x+x+Math.min(0,dx)>hi.x||
    right.y+y+Math.max(0,dy)<lo.y||left.y+y+Math.min(0,dy)>hi.y)return;
 let enter=-Infinity,exit=1,nx=0,ny=0,depth=Infinity,px=0,py=0;
 for(const part of [a,b])for(const axis of part.axes){
  const u=axis.x,v=axis.y,speed=dx*u+dy*v;
  let amin=Infinity,amax=-Infinity,bmin=Infinity,bmax=-Infinity;
  for(const p of a.vertices){
   const q=p.x*u+p.y*v;amin=Math.min(amin,q);amax=Math.max(amax,q)
  }
  for(const p of b.vertices){
   const q=p.x*u+p.y*v;bmin=Math.min(bmin,q);bmax=Math.max(bmax,q)
  }
  const shift=x*u+y*v,l=bmin-amax-shift,r=bmax-amin-shift;
  if(Math.abs(speed)<1e-8){
   if(l>=-1e-6||r<=1e-6)return
  }else{
   const t=(speed>0?l:r)/speed;
   exit=Math.min(exit,(speed>0?r:l)/speed);
   if(t>enter){enter=t;nx=speed>0?-u:u;ny=speed>0?-v:v}
   if(enter>=exit||enter>=hit.t||exit<=0)return
  }
  if(-l<depth){depth=-l;px=-u;py=-v}
  if(r<depth){depth=r;px=u;py=v}
 }
 // Matter allows a tiny initial overlap. Always allow separating motion.
 if(enter<0){
  if(dx*px+dy*py>=-1e-7)return;
  nx=px;ny=py;enter=0
 }
 hit.overlap=enter===0?Math.max(0,depth):0;hit.t=enter;hit.x=nx;hit.y=ny;hit.body=b.parent
}
// Compare the normal impact energy with the pane's capacity. Area and
// the shorter side both matter: a long thin shard is still fragile.
// Use the reference glass density for a fixed pane (Matter mass = Infinity).
function glassBreaks(pane,other,speed,size){
 if(other.label==='balloon')return false;
 const area=pane.area/(size*size),o=pane.art;
 const section=Math.min(o.width,o.height);
 const scale=clamp(1+.17*(Math.sqrt(area)-1)+.09*(section-1),.90,1.35);
 const mass=pane.isStatic?pane.area*.00085:pane.mass;
 // An immovable surface takes the full hit. A much lighter free object
 // can yield before the pane reaches the breaking threshold.
 const transfer=other.isStatic?1:Math.min(1,2*other.mass/(mass+other.mass));
 const threshold=(other.label==='brick'?size*.053:Math.sqrt(size)*1.14)*scale;
 return speed*speed*transfer>=threshold*threshold
}
// Sweep a round fingertip over each real convex part, including corners.
// Return just the first contact, so a compound shape gets one impulse.
function fingerContact(body,start,ux,uy,length,r,left,top,right,bottom){
 let hit=null,best=length;
 const {parts}=body;
 for(let i=parts.length>1?1:0;i<parts.length;i++){
  const part=parts[i],{min,max}=part.bounds;
  if(max.x<left||min.x>right||max.y<top||min.y>bottom)continue;
  const vertices=part.vertices;
  if(M.Vertices.contains(vertices,start))return start;
  for(let j=0;j<vertices.length;j++){
   const a=vertices[j],b=vertices[(j+1)%vertices.length];
   const dx=a.x-start.x,dy=a.y-start.y;
   // An edge and its round end cap cover the expanded polygon.
   const cross=dx*uy-dy*ux,along=dx*ux+dy*uy;
   if(along>=0&&Math.abs(cross)<r){
    const t=Math.max(0,along-Math.sqrt(r*r-cross*cross));
    if(t<=best){best=t;hit=a}
   }
   const ex=b.x-a.x,ey=b.y-a.y,len=Math.sqrt(ex*ex+ey*ey);
   if(!len)continue;
   const tx=ex/len,ty=ey/len,normal=uy*tx-ux*ty;
   if(normal<=1e-8)continue;
   const dist=dy*tx-dx*ty;
   if(dist<0)continue;
   const t=Math.max(0,(dist-r)/normal);
   if(t>best)continue;
   const u=(ux*t-dx)*tx+(uy*t-dy)*ty;
   if(u>=0&&u<=len){best=t;hit={x:a.x+tx*u,y:a.y+ty*u}}
  }
 }
 return hit
}
class Sandbox{
 constructor(w,h,size,notify=()=>{}){
  this.engine=Engine.create({enableSleeping:true,positionIterations:9,velocityIterations:7,constraintIterations:6});
  Contours.attach(this.engine.detector);
  this.engine.gravity.y=.9;
  this.rebounds=new Map();
  this.rubberTotal=0;this.restless=this.oppenheimer=this.fifty=false;
  M.Events.on(this.engine,'afterUpdate',()=>{
   // Compound shapes have several contacts per face. Resolve the requested
   // outgoing normal velocity once per impact, preserving tangential motion.
   for(const [b,{nx,ny,out,guard}] of this.rebounds){
    const v=b.velocity,d=out-v.x*nx-v.y*ny;
    if(guard){
     // A deep, high-speed contact can leave the centre moving into the
     // wall and spin the far tip through it on the next step.
     const maxSpin=.7*Math.min(b.art.width,b.art.height)/Math.max(b.art.width,b.art.height);
     if(Math.abs(b.angularVelocity)>maxSpin)Body.setAngularVelocity(b,Math.sign(b.angularVelocity)*maxSpin);
     if(v.x*nx+v.y*ny>=0)continue
    }
    Body.setVelocity(b,{x:v.x+nx*d,y:v.y+ny*d})
   }
   this.rebounds.clear()
  });
  this.blastTimes=[];this.bodies=[];this.walls=[];this.particles=[];this.rings=[];
  this.t=0;this.paused=false;this.grab=null;this.notify=notify;this.count=0;this.won=false;
  this.fusions=[];this.gusts=[];this.launches=new Map();this.vandal=false;this.motor=false;this.cooling=false;
  this.balloons=[];this.links=new Map();this.bonds=false;this.space=false;this.houston=false;this.omnom=false;
  this.buoyancy=new Buoyancy();
  M.Events.on(this.engine,'beforeUpdate',()=>{this.lift();this.buoyancy.apply()});
  this.barriers=new Shapes.ParticleWalls();this.shapes=Shapes;this.lab=new Lab(this);this.grains=this.pbd=new PBDSand();this.water=new Water();this.crop=new WeakMap();
  M.Events.on(this.engine,'collisionEnd',({pairs})=>{
   for(const {bodyA,bodyB} of pairs){
    // Matter retires compound contacts when both parents are asleep.
    // Waking the stack here would restart it every sleep interval.
    if(bodyA.parent.isSleeping&&bodyB.parent.isSleeping&&
       this.pbd.inStack(bodyA.parent,bodyB.parent))continue;
    if(bodyA.isSleeping&&!this.pbd.sleepers.has(bodyA))Sleeping.set(bodyA,false);
    if(bodyB.isSleeping&&!this.pbd.sleepers.has(bodyB))Sleeping.set(bodyB,false)
   }
  });
  M.Events.on(this.engine,'collisionStart',({pairs})=>{for(const pair of pairs)this.contact(pair)});
  this.resize(w,h,size);
 }
 add(kind,x,y,color=0,rotation=0,options={}){
  if(Lab.loose.includes(kind))return this.lab.pour(kind,x,y,15,options.moisture??0);
  if(Lab.liquids.includes(kind))return this.lab.pour(kind,x,y);
  if(this.bodies.length>=300||kind==='coal'&&!this.space)return null;
  let s=this.size;
  const stage=options.stage||0;
  const half=stage&&(kind==='wood'||kind==='coal');
  const width=half?.5:kind==='brick'?(stage===0?1.25:.625):1;
  const height=kind==='brick'?(stage===2?.34:.68):1;
  x=clamp(x,s*width/2,this.w-s*width/2); y=clamp(y,s*height/2,this.h-s*height/2);
  const density=({sponge:.00042,slime:.00114,stone:.004,mud:.0015,coal:.0007,wood:.0007,iron:.0028,brick:.0032,glass:.00085,spring:.002,rubber:.0008,magnet:.006})[kind]||.001;
  const opt={label:kind,density,friction:kind==='ice'?.025:kind==='slime'?.98:.51,frictionStatic:kind==='ice'?.07:.8,
   restitution:kind==='bomb'?.36:kind==='slime'?.015:.18,frictionAir:kind==='rubber'?.002:.012};
  // A donated iron collision part gets its final hull and transform in
  // Shapes.replace, synchronously. Skip the disposable chamfered square.
  const shell=kind==='iron'&&options.fragment&&options.ironShell;
  let b;
  if(shell){
   b=shell;
   b.friction=opt.friction;b.frictionStatic=opt.frictionStatic;
   b.restitution=opt.restitution;b.frictionAir=opt.frictionAir;
   // Match the random draw used for Matter's default dynamic fill.
   b.render.fillStyle=M.Common.choose(matterFills);
   b.render.sprite.xOffset=b.render.sprite.yOffset=.5
  }else b=kind==='bomb'?Bodies.circle(x,y,s*.445,opt):Bodies.rectangle(x,y,s*width,s*height,{...opt,chamfer:{radius:s*Math.min(height*.45,kind==='brick'||kind==='glass'?.09:.196),quality:4}});
  b.art={kind,s,color,width,height,life:4.7,fire:false,heat:0,smoke:0};
  if(kind==='sponge')Object.assign(b.art,{water:0,capacity:216,dryUntil:0,drip:0,evaporation:0,warming:0});
  if(kind==='slime'){b.art.squash=0;this.configure(b,{strength:options.strength??50})}
  if(kind==='wood')b.art.stage=stage;

  if(kind==='coal')b.art.life=9;
  if(kind==='brick')Object.assign(b.art,{stage,ready:this.t+(stage?.23:0)});
  if(kind==='bomb')this.configure(b,{seconds:options.seconds??3});
  if(kind==='magnet')this.configure(b,{targets:options.targets??['iron'],radius:options.radius??6.5});
  if(kind==='spring'){b.art.ready=0;Body.setInertia(b,Infinity)}
  if(!shell){Body.setAngle(b,rotation);this.contain(b)}
  Composite.add(this.engine.world,b);this.bodies.push(b);
  this.lab.init(b,options);
  if((kind==='wood'||kind==='stone')&&!options.fragment&&!options.drawing)Shapes.initSurface(b,options.seed);
  if(kind==='rubber'&&!options.fragment)this.countRubber();
  if(kind==='rubber'||kind==='sponge')this.elasticity(b,kind==='rubber'?90:50);
  if(kind==='jelly')b.collisionFilter.category=2;
  if(b.isSensor)Body.setStatic(b,true);
  if(kind==='fan'){Body.setStatic(b,true);b.art.pin={x:0,y:0}}
  if(kind==='magnet'||kind==='spring')this.checkMotor();
  if(this.bodies.length===300)this.earn('overload');
  return b;
 }
 earn(id){
  if(this[id])return;
  this[id]=true;this.notify(id)
 }
 checkField(){
  if(this.bodies.length>=300)this.earn('overload');
  if(this.orderly||!this.materialsNeeded||this.bodies.length<12)return;
  const present=new Set(this.bodies.map(b=>b.label));
  for(const p of this.grains.items)present.add(p.kind);
  for(const p of this.water.drops)if(p.fluid)present.add(p.fluid);
  if(this.materialsNeeded().every(k=>present.has(k)))this.earn('orderly')
 }
 // An impact on one arm of a pivoted beam must actually lift a load
 // touching its opposite arm. Track velocities in gravity coordinates.
 leverHit(beam,weight,speed){
  if(this.archimedes||!beam.art||!weight.art||weight.isStatic||speed<this.size*.06||
     Math.max(beam.art.width,beam.art.height)<1.9||this.grab?.parts.some(p=>p.b===weight))return;
  const nails=this.lab.nails(beam);if(nails.length!==1)return;
  const g=this.engine.gravity,len=Math.hypot(g.x,g.y);
  if(!len)return;
  const gx=g.x/len,gy=g.y/len;
  if(weight.velocity.x*gx+weight.velocity.y*gy<this.size*.05)return;
  const pivot=nails[0].pointA;
  const arm=b=>(b.position.x-pivot.x)*gy-(b.position.y-pivot.y)*gx;
  const side=arm(weight);
  if(Math.abs(side)<this.size*.35)return;
  for(const pair of this.engine.pairs.list){
   const {parentA:a,parentB:b}=pair.collision;
   const load=a===beam?b:b===beam?a:null;
   if(!pair.isActive||!load?.art||load.isStatic||load===weight||load.mass<this.size**2*.001||
      arm(load)*side>=0||this.lab.nails(load).length||this.grab?.parts.some(p=>p.b===load))continue;
   load.art.liftTest={gx,gy,at:this.t,z:load.position.x*gx+load.position.y*gy}
  }
 }
 checkMotion(b){
  const o=b.art;
  if(o.liftTest){
   const {gx,gy,at,z}=o.liftTest;
   if(this.t-at>.8||o.rocketUntil)o.liftTest=null;
   else if(z-b.position.x*gx-b.position.y*gy>this.size*.55&&b.velocity.x*gx+b.velocity.y*gy<-this.size*.02){
    this.earn('archimedes');o.liftTest=null
   }
  }
  if(o.rocketUntil){
   if(this.t>o.rocketUntil||b.velocity.y>0)o.rocketUntil=0;
   else if(b.bounds.min.y<=2)this.earn('rocket')
  }
 }
 passPortal(b,gate){
  const o=b.art,pair=gate.id+'-'+gate.art.partner.id;
  o.laps=o.route===pair?(o.laps||0)+1:1;
  o.route=pair;o.orbitTrack=null;o.rocketUntil=0;
  if(o.laps>=10)this.earn('endless')
 }
 traceOrbit(b,hole,dx,dy){
  if(this.orbital)return;
  const o=b.art,angle=Math.atan2(dy,dx);
  if(this.grab?.parts.some(p=>p.b===b)){o.orbitTrack=null;return}
  const track=o.orbitTrack??={};
  const old=track[hole.id],d=old?angle-old.angle:0;
  const change=Math.atan2(Math.sin(d),Math.cos(d));
  const sum=old&&this.t-old.t<.05&&Math.abs(change)<1.4?old.sum+change:0;
  track[hole.id]={angle,sum,t:this.t};
  if(Math.abs(sum)>=2*Math.PI)this.earn('orbital')
 }
 onPause(){
  if(this.bodies.some(b=>b.label==='bomb'&&b.art.fuse>0&&b.art.fuse<.1))this.earn('control')
 }
 countRubber(){
  if(this.fifty)return;
  this.rubberTotal++;
  if(this.rubberTotal>=50){this.fifty=true;this.notify('fifty')}
  else this.onRubber?.(this.rubberTotal)
 }
 rebound(b,wall){
  if(this.restless||b.label!=='rubber'||wall<0||this.grab?.parts.some(p=>p.b===b))return;
  const o=b.art;
  o.wallsHit=(o.wallsHit||0)|(1<<wall);
  const two=o.wallsHit&(o.wallsHit-1);
  if(two&(two-1)){this.restless=true;this.notify('restless')}
 }
 elasticity(b,value){
  const o=b.art;
  (o.settings??={}).bounce=clamp(value,0,100);
  const wet=o.kind==='sponge'?clamp(o.water/o.capacity,0,1):0;
  const e=o.settings.bounce*.01*(1-.78*wet);
  for(const part of b.parts)part.restitution=e
 }
 nail(b,point=b.position){
  if(!this.bodies.includes(b))return;
  Sleeping.set(b,false);
  Body.setVelocity(b,{x:0,y:0});Body.setAngularVelocity(b,0);
  this.unpack(b);
  if(b.isStatic&&!b.isSensor){
   Body.setStatic(b,false);b.art.pin=null;
   if(Math.hypot(point.x-b.position.x,point.y-b.position.y)<this.size*.15)return
  }
  this.lab.pin(b,point);
  if(b.label==='sponge')this.spongeMass(b);
  b.art.flight=null;
  this.wakeStack()
 }
 scaleSolid(b,k){
  // Matter caches the original mass of pinned bodies. Refresh it for melting ice.
  const pinned=b.isStatic;
  if(pinned)Body.setStatic(b,false);
  Body.scale(b,k,k);b.art.s*=k;Shapes.inertia(b);
  for(const j of this.lab.nails(b)){j.pointB.x*=k;j.pointB.y*=k}
  if(pinned)Body.setStatic(b,true)
 }
 balloon(b){
  if(!this.bodies.includes(b))return;
  const s=this.size,g=this.engine.gravity;
  const count=this.balloons.reduce((n,f)=>n+Number(f.owner===b),0);
  const fan=count%2===1?-1:1;
  const tilt=fan*Math.min(1.37,.52*Math.ceil(count/2));
  const angle=(g.x||g.y?Math.atan2(-g.y,-g.x):-Math.PI/2)+tilt;
  const x=b.position.x+Math.cos(angle)*s*.86,y=b.position.y+Math.sin(angle)*s*.86;
  const orb=Bodies.circle(x,y,s*.11,{label:'balloon',frictionAir:.038,friction:.03,restitution:.32});
  Body.setVelocity(orb,{...b.velocity});
  this.contain(orb);
  const rope=M.Constraint.create({bodyA:b,bodyB:orb,length:s*1.6,stiffness:.62,damping:.09});
  const f={owner:b,orb,rope,color:Math.floor(Math.random()*4),age:0,fan};
  this.balloons.push(f);
  Composite.add(this.engine.world,[orb,rope]);
  Sleeping.set(b,false);
  return f
 }
 balloonAt(p){
  return this.balloons.findLast(f=>Math.hypot(p.x-f.orb.position.x,p.y-f.orb.position.y)<=f.orb.circleRadius*1.15)
 }
 pop(f){
  const i=this.balloons.indexOf(f);
  if(i<0)return;
  this.balloons.splice(i,1);
  Composite.remove(this.engine.world,f.rope);
  Composite.remove(this.engine.world,f.orb);
  Sleeping.set(f.owner,false)
 }
 inflate(){
  for(const f of this.balloons){
   const b=f.orb;
   f.age+=dt;
   if(f.age<.38){
    const t=Math.min(1,f.age/.35);
    const r=this.size*(.11+.224*t*t*(3-2*t)+.024*Math.sin(t*Math.PI));
    const k=r/b.circleRadius;
    Body.scale(b,k,k);
    this.contain(b)
   }
  }
 }
 lift(){
  const g=this.engine.gravity,s=this.size;
  for(const {owner,orb,rope,age,fan} of this.balloons){
   Sleeping.set(orb,false);
   if(!owner.isStatic)Sleeping.set(owner,false);
   const dx=orb.position.x-owner.position.x,dy=orb.position.y-owner.position.y;
   const d=Math.hypot(dx,dy);
   // A slack string must not push the payload. Only resist extension.
   const length=s*1.6;
   rope.length=length;
   rope.stiffness=d>=length?.62:0;
   rope.damping=d>=length?.09:0;
   const t=Math.min(1,age/.35),fill=t*t*(3-2*t);
   const buoyancy=(orb.mass+1.24*.001*s*s)*fill*g.scale;
   orb.force.x-=g.x*buoyancy;orb.force.y-=g.y*buoyancy;
   // Give a balloon directly under its load a way around when gravity reverses.
   if(dx*g.x+dy*g.y>0){
    orb.force.x+=fan*g.y*buoyancy*.42;orb.force.y-=fan*g.x*buoyancy*.42
   }
  }
 }
 configure(b,options){
  if(b.label==='slime'&&Number.isFinite(options.strength)){
   b.art.strength=clamp(Math.round(options.strength),0,100);
   for(const [key,{a,b:other}] of this.links){
    if((a===b||other===b)&&!this.strength(a,other))this.links.delete(key)
   }
  }
  if(b.label==='bomb'&&Number.isFinite(options.seconds)){
   b.art.started=this.t;
   b.art.duration=b.art.fuse=clamp(Math.round(options.seconds),1,60)
  }
  if(b.label==='magnet'){
   if(Number.isFinite(options.radius))b.art.radius=clamp(options.radius,1.5,12);
   if(options.targets){b.art.targets=new Set(options.targets);this.checkMotor()}
  }
 }
 pull(){
  const s=this.size;
  for(const m of this.bodies){
   if(!m.art.targets?.size||m.art.active===false)continue;
   for(const b of this.bodies){
    if(m===b||(m.isStatic&&b.isStatic)||!m.art.targets.has(b.label))continue;
    const dx=m.position.x-b.position.x,dy=m.position.y-b.position.y;
    const r=Math.hypot(dx,dy)/s;
    if(r>m.art.radius||r<1.005)continue;
    // Slow the approach near contact so the target cannot drive the magnet indefinitely.
    const ux=dx/(r*s),uy=dy/(r*s);
    const closing=(b.velocity.x-m.velocity.x)*ux+(b.velocity.y-m.velocity.y)*uy;
    const limit=Math.min(.14,(r-1)*.19)*s;
    const impulse=Math.max(-Math.max(0,closing)*.6,Math.min((.018*(1-r/(m.art.radius+.5))+.006)*s,limit-closing));
    const share=m.isStatic?1:b.isStatic?0:m.mass/(m.mass+b.mass);
    Sleeping.set(b,false);Sleeping.set(m,false);
    Body.setVelocity(b,{x:b.velocity.x+ux*impulse*share,y:b.velocity.y+uy*impulse*share});
    Body.setVelocity(m,{x:m.velocity.x-ux*impulse*(1-share),y:m.velocity.y-uy*impulse*(1-share)})
   }
  }
 }
 // A stroke supplies only the missing speed along the drag. No joints,
 // temporary bodies, teleports or impulses on a stationary press.
 pushFinger(from,to,r,ms){
  const dx=to.x-from.x,dy=to.y-from.y,len=Math.hypot(dx,dy);
  if(this.paused||!(len>0&&r>0))return false;
  const ux=dx/len,uy=dy/len,s=this.size;
  const speed=Math.min(s*.27,len*1000/(60*Math.max(5,ms||16)));
  const left=Math.min(from.x,to.x)-r,right=Math.max(from.x,to.x)+r;
  const top=Math.min(from.y,to.y)-r,bottom=Math.max(from.y,to.y)+r;
  let changed=false;
  for(const b of this.bodies){
   const {min,max}=b.bounds;
   if(b.isStatic||b.isSensor||b.pocket||max.x<left||max.y<top||min.x>right||min.y>bottom)continue;
   const hit=fingerContact(b,from,ux,uy,len,r,left,top,right,bottom);
   if(!hit)continue;
   const arm=(hit.x-b.position.x)*uy-(hit.y-b.position.y)*ux;
   const relative=speed-b.velocity.x*ux-b.velocity.y*uy-arm*b.angularVelocity;
   if(relative<=0)continue;
   const impulse=relative/(b.inverseMass+arm*arm*b.inverseInertia+1/(.00165*s*s));
   Sleeping.set(b,false);
   Body.setVelocity(b,{x:b.velocity.x+ux*impulse*b.inverseMass,y:b.velocity.y+uy*impulse*b.inverseMass});
   Body.setAngularVelocity(b,clamp(b.angularVelocity+impulse*arm*b.inverseInertia,-.42,.42));
   changed=true
  }
  for(const group of [this.pbd.items,this.water.drops]){
   const loose=group===this.pbd.items;
   for(let i=0;i<group.length;i++){
    const p=group[i],edge=loose?p.r:s*.062;
    if(p.x<left-edge||p.x>right+edge||p.y<top-edge||p.y>bottom+edge)continue;
    const px=p.x-from.x,py=p.y-from.y,along=clamp(px*ux+py*uy,0,len);
    const x=px-along*ux,y=py-along*uy;
    const f=1-(x*x+y*y)/((r+edge)*(r+edge));
    if(f<=0)continue;
    const target=Math.min(speed,s*(loose?.18:.245));
    const delta=target-p.vx*ux-p.vy*uy;
    if(delta<=0)continue;
    const weight=f*(2-f),load=loose?p.loadFactor:p.density;
    const gain=delta*weight*Math.min(1,.95/Math.sqrt(load||1));
    p.vx+=ux*gain;p.vy+=uy*gain;
    if(loose){p.rest=false;this.pbd.idle=false}
    changed=true
   }
  }
  return changed
 }
 wind(x,y,dx,dy,power=1,range=4.5,source=null){
  const d=Math.hypot(dx,dy)||1,s=this.size;
  dx/=d;dy/=d;
  for(let i=0;i<4;i++){
   const off=rand(-.48,.48)*s,v=rand(5,9)*s*power;
   this.particle(x-off*dy,y+off*dx,dx*v,dy*v,s*rand(.12,.38),rand(.18,.48),'air')
  }
  this.gusts.push({x,y,dx,dy,power,range,source});
  if(this.gusts.length>240)this.gusts.shift()
 }
 blow(){
  const s=this.size;
  for(const {x,y,dx,dy,power,range,source} of this.gusts){
   const strength=(px,py)=>{
    const u=(px-x)/s,v=(py-y)/s,along=u*dx+v*dy,across=Math.abs(u*dy-v*dx);
    if(along<-.6||along>range||across>.85+.2*along)return 0;
    return power*(1-along/(range+.5))*(1-across/(1.1+.2*along))
   };
   for(const b of this.bodies){
    if(b===source||b.isStatic)continue;
    const k=strength(b.position.x,b.position.y)*s*.035*Math.min(1.6,.001/b.density);
    if(k>0){
     Sleeping.set(b,false);
     Body.setVelocity(b,{x:b.velocity.x+k*dx,y:b.velocity.y+k*dy});
     if(!b.art.thrown&&b.speed>s*.38)Body.setSpeed(b,s*.38)
    }
   }
   for(const p of this.pbd.items){
    const k=strength(p.x,p.y)*s*(p.kind==='ash'?.034:.015)/(p.loadFactor||1);
    p.vx+=dx*k;p.vy+=dy*k
   }
   for(const p of this.water.drops){
    const k=strength(p.x,p.y)*s*.018;
    p.vx+=dx*k;p.vy+=dy*k
   }
   for(const p of this.particles){
    if(p.type==='air')continue;
    const k=strength(p.x,p.y)*s*.52;
    p.vx+=dx*k;p.vy+=dy*k
   }
  }
  this.gusts.length=0
 }
 ignite(b){
  const o=b.art;
  if(o.wetUntil>this.t||o.fire)return;
  if(o.kind==='wood'||o.kind==='coal'){
   o.fire=true;o.fireSource=b.id;
   if(o.kind==='wood')this.experiment?.('wood');
   // The outcome is decided at ignition. Changing gravity later is harmless.
   const g=this.engine.gravity;
   o.charring=o.kind==='wood'&&g.x===0&&g.y===0;
   if(o.charring)o.charTime=1.6;else Shapes.kindle(b)
  }
 }
 burnout(b){
  const o=b.art,{x,y}=b.position,s=o.s;
  if(o.charring){
   // Keep the original rigid body, pins, strings and momentum.
   o.skin=o.embers=o.front=o.focus=o.spots=null;o.heat=0;
   delete o.flex;delete o.strikes;
   delete o.sheet;
   b.label=o.kind='coal';o.life=9;o.fire=o.charring=false;
   o.wetUntil=this.t+1.15;
   if(!this.space){this.space=true;this.notify('space')}
   return
  }
  this.remove(b);
  this.grains.shed(this,b,o.kind==='coal'?4:Math.max(1,Math.round(18*(o.fuelArea??o.width))))
 }
 squeeze(b,speed){
  const o=b.art;
  if(!o.water||o.dryUntil>this.t)return;
  // Only a hard impact starts a short trickle. Never drain a sponge in one hit.
  const impact=speed/Math.sqrt(this.size);
  if(impact<1.46)return;
  o.drip=Math.ceil(o.water*clamp(.17+(impact-1.46)*.26,.17,.48));
  o.dryUntil=this.t+1.6;
  o.nextDrip=this.t
 }
 spongeStep(b){
  const o=b.art,s=this.size,{x,y}=b.position;
  if(o.water>=o.capacity&&!o.saturated)this.experiment?.('sponge');
  o.saturated=o.water>=o.capacity;
  if(o.water&&o.warming){
   o.evaporation+=Math.min(1,o.warming)*1.1;
   const amount=Math.min(o.water,Math.floor(o.evaporation));
   if(amount){
    o.water-=amount;o.evaporation-=amount;
    this.particle(x+rand(-.43,.43)*o.s,y-o.s*.47,rand(-.39,.39)*s,-s*rand(.55,1.3),s*rand(.09,.19),rand(.52,.92),'steam')
   }
  }
  o.warming=0;
  if(o.water&&o.drip&&this.t>=o.nextDrip){
   const g=this.engine.gravity,angle=(g.x||g.y?Math.atan2(g.y,g.x):Math.PI/2)+rand(-1.28,1.28);
   const u=Math.cos(angle),v=Math.sin(angle);
   const dist=o.s*.58/Math.max(Math.abs(u),Math.abs(v));
   this.water.pour(clamp(x+u*dist,0,this.w),clamp(y+v*dist,0,this.h),s,1);
   const p=this.water.drops.at(-1);
   p.vx=u*s*.024+b.velocity.x*.25;p.vy=v*s*.024+b.velocity.y*.25;
   o.drip--;o.water--;o.nextDrip=this.t+(o.drip>30?dt:dt*2);
   o.dryUntil=this.t+.95
  }
  if(!o.water)o.drip=0;
  // Scale the collider as well as the artwork, interpolating large bursts.
  const target=s*(1+.5*o.water/o.capacity);
  o.resizing=Math.abs(target-o.s)>.0001;
  if(o.resizing){
   const k=1+clamp(target-o.s,-s*.019,s*.019)/o.s;
   this.scaleSolid(b,k);
   for(const g of [this.grab,this.finalSweep]){
    const part=g?.parts.find(p=>p.b===b);
    if(part){part.ex*=k;part.ey*=k}
   }
   this.spongeMass(b);Sleeping.set(b,false)
  }
 }
 spongeMass(b){
  if(!b.isStatic){
   this.elasticity(b,b.art.settings.bounce);
   // Water adds mass only once, independent of the enlarged area.
   Body.setDensity(b,(.00042+b.art.water*.000013)*(this.size/b.art.s)**2);
   Sleeping.set(b,false)
  }
 }
 strength(a,b){
  return Math.max(a.art.strength||0,b.art.strength||0)/100
 }
 checkBonds(){
  if(this.bonds)return;
  const counts=new Map();
  for(const {a,b} of this.links.values()){
   for(const block of [a,b]){
    if(block.label!=='slime')continue;
    const n=(counts.get(block)||0)+1;
    if(n>=5){this.bonds=true;this.notify('bonds');return}
    counts.set(block,n)
   }
  }
 }
 stick(){
  const s=this.size;
  // Catch near contacts between rounded corners too, including a row
  // painted while paused. Use shape projections to reject diagonal gaps.
  const gap=s*.075;
  for(const a of this.bodies){
   if(a.label!=='slime')continue;
   for(const b of this.bodies){
    if(a===b||b.label==='slime'&&a.id>b.id||!this.strength(a,b))continue;
    const dx=b.position.x-a.position.x,dy=b.position.y-a.position.y;
    if(a.art.mesh||b.art.mesh){
     if(a.bounds.max.x+gap<b.bounds.min.x||b.bounds.max.x+gap<a.bounds.min.x||a.bounds.max.y+gap<b.bounds.min.y||b.bounds.max.y+gap<a.bounds.min.y)continue
    }else if(Math.abs(dx)>1.65*s||Math.abs(dy)>1.65*s)continue;
    const key=a.id+':'+b.id;
    if(this.links.has(key))continue;
    if(a.art.mesh||b.art.mesh){
     const parts=p=>p.parts.length>1?p.parts.slice(1):[p];
     const fits=(p,q)=>![...p.axes,...q.axes].some(({x,y})=>{
      const proj=v=>x*v.x+y*v.y,A=p.vertices.map(proj),B=q.vertices.map(proj);
      return Math.max(...A)+gap<Math.min(...B)||Math.max(...B)+gap<Math.min(...A)
     });
     if(parts(a).some(p=>parts(b).some(q=>fits(p,q))))this.links.set(key,{a,b,rest:Math.hypot(dx,dy)});
     continue
    }
    const separated=axis=>{
     const x=axis.x,y=axis.y;
     let l1=Infinity,l2=Infinity,r1=-Infinity,r2=-Infinity;
     for(const v of a.vertices){const u=x*v.x+y*v.y;l1=Math.min(u,l1);r1=Math.max(u,r1)}
     for(const v of b.vertices){const u=x*v.x+y*v.y;l2=Math.min(u,l2);r2=Math.max(u,r2)}
     return r1+gap<l2||r2+gap<l1
    };
    if(a.axes.some(separated)||b.axes.some(separated))continue;
    this.links.set(key,{a,b,rest:Math.max(s*.64,Math.hypot(dx,dy))})
   }
  }
  for(const [key,link] of this.links){
   const {a,b}=link,dx=b.position.x-a.position.x,dy=b.position.y-a.position.y;
   const d=Math.hypot(dx,dy),extension=d-link.rest;
   const strength=this.strength(a,b);
   if(d<.0001)continue;
   if(!strength||strength<1&&extension>s*(.08+strength*1.44)){this.links.delete(key);continue}
   if(extension<=.01||a.isStatic&&b.isStatic)continue;
   const u=dx/d,v=dy/d;
   const separation=(b.velocity.x-a.velocity.x)*u+(b.velocity.y-a.velocity.y)*v;
   const dv=clamp(extension*(.015+.23*strength)+separation*(.05+.34*strength),0,s*(.025+.23*strength));
   const share=a.inverseMass/(a.inverseMass+b.inverseMass);
   for(const [body,k] of [[a,share],[b,share-1]]){
    if(body.isStatic||k===0)continue;
    Sleeping.set(body,false);
    Body.setVelocity(body,{x:body.velocity.x+u*k*dv,y:body.velocity.y+v*k*dv})
   }
  }
  this.checkBonds()
 }
 awardHouston(){
  if(!this.houston){this.houston=true;this.notify('houston')}
 }
 contact(pair){
  const {parentA:a,parentB:b,normal:n}=pair.collision;
  if(a.isSensor||b.isSensor)return;
  if(a.label==='plastic'&&b.label==='plastic'){
   const {supports,supportCount}=pair.collision,p=supports[0],q=supportCount>1?supports[1]:p;
   this.fusions.push({a,b,p:{x:(p.x+q.x)/2,y:(p.y+q.y)/2,nx:n.x,ny:n.y}});
   pair.isSensor=true;return
  }
  const speed=Math.abs((a.velocity.x-b.velocity.x)*n.x+(a.velocity.y-b.velocity.y)*n.y)*(this.flightRate||1);
  for(const [obj,other] of [[a,b],[b,a]]){
   if((obj.label==='sponge'||obj.label==='rubber')&&!obj.isStatic&&other.isStatic&&
      speed>Math.sqrt(this.size)*.24&&!this.lab.nails(obj).length&&!this.grab?.parts.some(p=>p.b===obj)){
    const dir=obj===a?1:-1,nx=dir*n.x,ny=dir*n.y;
    const incoming=-obj.velocity.x*nx-obj.velocity.y*ny;
    if(incoming>this.size*.024)this.rebound(obj,this.walls.indexOf(other));
    if(incoming>(this.rebounds.get(obj)?.incoming||0)){
     const rate=obj.art.thrown?(this.flightRate||1):1;
     this.rebounds.set(obj,{nx,ny,incoming,out:incoming*rate*obj.restitution})
    }
   }
   if(obj.art?.thrown&&other.isStatic&&obj.label!=='rubber'&&obj.label!=='sponge'){
    const sign=obj===a?1:-1,nx=sign*n.x,ny=sign*n.y;
    const incoming=-(obj.velocity.x*nx+obj.velocity.y*ny)*(this.flightRate||1);
    if(incoming>(this.rebounds.get(obj)?.incoming||0))
     this.rebounds.set(obj,{nx,ny,incoming,out:incoming*obj.restitution,guard:true})
   }
   const shatters=obj.label==='glass'&&!obj.art.broken&&glassBreaks(obj,other,speed,this.size);
   const deforming=!shatters&&Shapes.impact(this,obj,other,speed,pair);
   if(!deforming&&obj.label==='coal'&&obj.art&&!['sponge','rubber','slime','balloon','jelly'].includes(other.label)){
    const factor=other.isStatic?1:Math.min(1,Math.sqrt(2*other.mass/(obj.mass+other.mass)));
    if(speed*factor>Math.sqrt(this.size)*.79)obj.art.fracturing=Shapes.strike(obj,pair)
   }
   if(obj.label==='stone'&&obj.art.dropped&&other===this.walls[0]){
    const rock=obj.art;rock.dropped=false;
    rock.drops=(rock.drops||0)+1;if(rock.drops>=10)this.earn('sisyphus')
   }
   if(this.lab.joints.length)this.leverHit(obj,other,speed);
   this.lab.contact(obj,other,speed);
   if(!deforming&&obj.label==='stone'&&speed>1.5*Math.sqrt(this.size))obj.art.fracturing=Shapes.strike(obj,pair);
   if(other===this.walls[1]&&obj.art?.tossUntil>this.t&&!this.grab?.parts.some(p=>p.b===obj)){
    obj.art.tossUntil=0;this.experiment?.('ceiling')
   }
   if(obj.label==='sponge'&&other.label!=='balloon')this.squeeze(obj,speed);
   if(obj.label==='slime')obj.art.squash=Math.min(.25,speed/this.size);
   if(obj.label==='spring'&&!other.isStatic&&other.art&&other.label!=='spring'){
    const ux=Math.sin(obj.angle),uy=-Math.cos(obj.angle);
    const top=(other.position.x-obj.position.x)*ux+(other.position.y-obj.position.y)*uy;
    if(top>this.size*.55&&this.t>=obj.art.ready){
     this.launches.set(obj,{other,ux,uy});obj.art.ready=this.t+.22
    }
   }
   // Normal impact only. Soft targets absorb the blow and loose light
   // objects yield more easily than a wall or a nailed-down slab.
   if(!deforming&&obj.label==='brick'&&this.t>=obj.art.ready&&
      !['glass','rubber','spring','balloon','sponge','slime','ash'].includes(other.label)){
    const factor=other.isStatic?1:obj.isStatic?Math.min(1,Math.sqrt(other.mass/(this.size**2*.001))):
     Math.min(1,Math.sqrt(1.65*other.mass/(obj.mass+other.mass)));
    if(speed*factor>1.53*Math.sqrt(this.size))obj.art.fracturing=Shapes.strike(obj,pair)
   }
   if(!shatters)continue;
   const brick=other.label==='brick';
   pair.isSensor=true;
   obj.art.broken=true;obj.art.hit=Shapes.strike(obj,pair);
   const flight=other.art?.flight;
   if(brick&&flight&&other.speed>=this.size*.04){
    flight.hits++;
    if(flight.hits>=3&&!this.vandal){this.vandal=true;this.notify('vandal')}
   }
  }
 }
 checkMotor(){
  if(this.motor)return;
  if(this.bodies.some(b=>b.label==='spring')&&this.bodies.some(b=>b.label==='magnet'&&b.art.targets.has('spring'))){
   this.motor=true;this.notify('motor')
  }
 }
 wakeStack(){
  // A removed body no longer participates in the collision solver.
  for(const b of this.bodies)if(b.isSleeping)Sleeping.set(b,false)
 }
 shatter(b){
  if(b.label==='glass')this.experiment?.('glass');
  if(b.art.fromSand)this.earn('cycle');
  const s=this.size;
  const hit=b.art.hit,origin=hit?Shapes.world(b,hit.x,hit.y):b.position;
  // Sample the actual cast instead of emitting a square cloud at its centre.
  const parts=b.parts.length>1?b.parts.slice(1):[b];
  for(let i=0;i<17;i++){
   const part=parts[i%parts.length],v=part.vertices[i%part.vertices.length],k=Math.random();
   const x=part.position.x+(v.x-part.position.x)*k,y=part.position.y+(v.y-part.position.y)*k;
   const a=Math.atan2(y-origin.y,x-origin.x),force=rand(1,4)*s;
   this.particle(x,y,Math.cos(a)*force,Math.sin(a)*force-s*1.5,rand(.05,.17)*s,rand(.35,.8),'shard')
  }
  this.remove(b)
 }
 remove(b,localWake=false){
  if(b.label==='jelly')for(const c of this.bodies)if(c.pocket?.host===b)this.unpack(c);
  this.lab.remove(b);
  if(b.art?.partner){b.art.partner.art.partner=null;b.art.partner=null}
  for(const [key,link] of this.links)if(link.a===b||link.b===b)this.links.delete(key);
  for(const f of [...this.balloons])if(f.owner===b)this.pop(f);
  for(const key of ['grab','finalSweep']){
   if(!this[key])continue;
   this[key].parts=this[key].parts.filter(part=>part.b!==b);
   if(!this[key].parts.length)this[key]=null
  }
  Composite.remove(this.engine.world,b);let i=this.bodies.indexOf(b);if(i>=0){this.bodies.splice(i,1);if(!localWake)this.wakeStack()}
 }
 // Copy only the selected construction. A rope needs both endpoints, while
 // a nail, balloon or a piece inside jelly belongs to its owner.
 copySelection(selected){
  const include=new Set(selected);
  for(const b of this.bodies)if(b.pocket&&include.has(b.pocket.host))include.add(b);
  const bodies=this.bodies.filter(b=>include.has(b));
  if(!bodies.length)return null;
  const joints=this.lab.joints.filter(j=>include.has(j.bodyB)&&(!j.bodyA||include.has(j.bodyA)));
  const balloons=this.balloons.filter(f=>include.has(f.owner));
  const links=[...this.links.values()].filter(l=>include.has(l.a)&&include.has(l.b));
  const data=structuredClone({bodies,joints,balloons,links,t:this.t});
  const kept=new Set(data.bodies);
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(const b of data.bodies){
   if(b.art.partner&&!kept.has(b.art.partner))b.art.partner=null;
   if(b.pocket&&!kept.has(b.pocket.host))this.unpack(b);
   for(const v of b.vertices){
    left=Math.min(left,v.x);right=Math.max(right,v.x);
    top=Math.min(top,v.y);bottom=Math.max(bottom,v.y)
   }
  }
  data.box={left,top,right,bottom};
  return data
 }
 copyOffset(data,x,y){
  const {left,top,right,bottom}=data.box;
  return {x:clamp(x,-left,this.w-right),y:clamp(y,-top,this.h-bottom)}
 }
 moveCopy(batch,offset){
  const delta={x:offset.x-batch.offset.x,y:offset.y-batch.offset.y};
  if(!delta.x&&!delta.y)return;
  for(const b of batch.bodies)Body.translate(b,delta);
  for(const f of batch.balloons)Body.translate(f.orb,delta);
  for(const j of batch.joints)if(!j.bodyA){
   j.pointA.x+=delta.x;j.pointA.y+=delta.y
  }
  batch.offset=offset
 }
 pasteSelection(data,x,y){
  if(!data||this.bodies.length+data.bodies.length>300)return null;
  const batch=structuredClone(data);
  const {bodies,balloons,joints,links}=batch;
  const elapsed=this.t-data.t;
  // Matter uses part IDs as collision keys. Every paste needs a new set.
  function reset(b){
   for(const part of b.parts)part.id=M.Common.nextId();
   Sleeping.set(b,false);
   Body.setVelocity(b,{x:0,y:0});Body.setAngularVelocity(b,0);
   b.force.x=b.force.y=b.torque=0;
   b.positionImpulse.x=b.positionImpulse.y=0;
   b.constraintImpulse.x=b.constraintImpulse.y=b.constraintImpulse.angle=0;
   b.totalContacts=0
  }
  for(const b of bodies){
   reset(b);
   const o=b.art;
   o.flight=null;o.wallsHit=0;o.chain=null;
   o.laps=o.grabs=o.drops=o.rocketUntil=0;o.orbitTrack=o.liftTest=null;o.dropped=false;
   // A pasted fragment is an intentional part of a construction.
   if(o.chipAge!=null){delete o.chipAge;delete o.fade}
   if(b.label==='bomb')o.started=this.t;
   if(b.label==='rubber')this.countRubber();
   if(b.portalAt!=null)b.portalAt+=elapsed;
   for(const k of ['wetUntil','dryUntil','ready','nextDrip','dryAt','sticky','nextImpact','steamAt','biteAt','wakeUntil']){
    if(o[k]!=null)o[k]+=elapsed
   }
   for(let r=o.relax;r;r=r.next)r.at+=elapsed
  }
  for(const {orb,rope} of balloons){reset(orb);rope.id=M.Common.nextId()}
  for(const j of joints)j.id=M.Common.nextId();
  batch.offset={x:0,y:0};
  this.moveCopy(batch,this.copyOffset(data,x,y));
  this.bodies.push(...bodies);if(this.bodies.length===300)this.earn('overload');this.lab.joints.push(...joints);this.balloons.push(...balloons);
  for(const link of links){
   if(link.b.label==='slime'&&link.a.id>link.b.id)[link.a,link.b]=[link.b,link.a];
   this.links.set(link.a.id+':'+link.b.id,link)
  }
  Composite.add(this.engine.world,[...bodies,...joints,...balloons.flatMap(f=>[f.orb,f.rope])]);
  return batch
 }
 // Store the graph as a unit so body references in ropes, portals and
 // compound parts still point at the same bodies after undo.
 snapshot(){
  const {t,w,h,bodies,balloons,particles,rings,gusts,links,count}=this;
  const {queue,joints}=this.lab;
  const snapshot=structuredClone({t,w,h,bodies,balloons,particles,rings,gusts,links,count,
   queue,joints,items:this.grains.items,pbd:this.pbd.items,sandRest:this.pbd.restState(),
   gravity:this.engine.gravity,clock:this.engine.timing.timestamp});
  snapshot.drops=this.water.snapshot();return snapshot
 }
 restore(state){
  this.clear();Engine.clear(this.engine);
  const {t,w,h,bodies,balloons,particles,rings,gusts,links,count}=state;
  if(this.w!==w||this.h!==h)this.setWalls(w,h);
  Object.assign(this,{t,w,h,bodies,balloons,particles,rings,gusts,links,count});
  this.crop=new WeakMap();this.engine.timing.timestamp=state.clock;
  Object.assign(this.engine.gravity,state.gravity);
  this.lab.queue=state.queue;this.lab.joints=state.joints;
  this.water.restore(state.drops);this.pbd.items=state.pbd||state.items||[];
  if(state.pbd&&state.items&&state.items!==state.pbd)this.pbd.items.push(...state.items);
  this.pbd.restoreMaterials(this);
  this.pbd.restoreRest(this,state.sandRest);
  Composite.add(this.engine.world,[...bodies,...state.joints,...balloons.flatMap(f=>[f.orb,f.rope])])
 }
 // A jelly pocket stores real bodies, including live fuses and their settings.
 // Its contents travel with the jelly and can be pulled back out individually.
 unpack(b){
  if(!b.pocket)return;
  b.collisionFilter.mask=b.pocket.mask;
  delete b.pocket;Sleeping.set(b,false)
 }
 fits(j,b){
  const a=j.bounds,r=b.bounds;
  if(r.min.x>a.max.x||r.max.x<a.min.x||r.min.y>a.max.y||r.max.y<a.min.y)return false;
  const inside=p=>Query.point([j],p).length>0;
  if(!inside(b.position))return false;
  // Sample just inside the rim to allow a snug fit at a shared boundary.
  return b.vertices.every(v=>inside({x:v.x*.97+b.position.x*.03,y:v.y*.97+b.position.y*.03}))
 }
 carry(){
  for(const b of this.bodies){
   const f=b.pocket;if(!f)continue;
   const j=f.host;
   const pos=Shapes.world(j,f.x,f.y);
   Body.setAngle(b,j.angle+f.angle);Body.setPosition(b,pos);
   Body.setVelocity(b,j.velocity);Body.setAngularVelocity(b,j.angularVelocity);
   if(!this.fits(j,b))this.unpack(b)
  }
 }
 pack(){
  const hosts=this.bodies.filter(b=>b.label==='jelly');
  if(!hosts.length)return;
  for(const j of hosts){
   const contents=this.bodies.filter(b=>b.pocket?.host===j);
   for(const b of this.bodies){
    if(b.pocket||b.label==='jelly'||b.isStatic||b.isSensor||this.grab?.parts.some(p=>p.b===b))continue;
    if(!this.fits(j,b)||this.lab.joints.some(c=>c.bodyA===b||c.bodyB===b)||this.balloons.some(f=>f.owner===b))continue;
    if(Query.collides(b,contents).length)continue;
    b.pocket={host:j,...Shapes.local(j,b.position),angle:b.angle-j.angle,mask:b.collisionFilter.mask};
    b.collisionFilter.mask=0;contents.push(b);
    b.art.impact=null;j.art.impact=null;
    Body.setVelocity(b,j.velocity);Body.setAngularVelocity(b,j.angularVelocity)
   }
   if(!this.omnom&&new Set(contents.map(b=>b.label)).size>=3){
    this.omnom=true;this.notify('omnom')
   }
  }
 }
 clear(){
  for(const f of [...this.balloons])this.pop(f);
  this.blastTimes=[];this.fusions.length=0;this.lab.clear();this.links.clear();this.pbd.clear();this.water.clear();this.grab=this.finalSweep=null;for(let b of this.bodies)Composite.remove(this.engine.world,b);
  this.bodies.length=this.particles.length=this.rings.length=this.gusts.length=0;this.launches.clear();this.count=0;
 }
 setWalls(w,h){
  for(const a of this.walls)Composite.remove(this.engine.world,a);
  const wall=(x,y,w,h)=>Bodies.rectangle(x,y,w,h,{isStatic:true,friction:.62});
  this.walls=[wall(w/2,h+100,w+400,200),wall(w/2,-100,w+400,200),wall(-100,h/2,200,h),wall(w+100,h/2,200,h)];
  Composite.add(this.engine.world,this.walls);
 }
 resize(w,h,size){
  this.setWalls(w,h);
  this.pbd.revision++;this.pbd.idle=false;
  for(const p of this.pbd.items){
   p.x*=w/this.w;p.y*=h/this.h;p.r*=size/this.size
  }
  if(this.size)this.water.resize(w/this.w,h/this.h);
  for(const {orb} of this.balloons){
   const f=size/this.size;
   Body.scale(orb,f,f);
   Body.setPosition(orb,{x:orb.position.x*w/this.w,y:h-(this.h-orb.position.y)*f})
  }
  for(const b of this.bodies){
   const f=size/this.size,p=b.position;
   this.scaleSolid(b,f);
   Body.setPosition(b,{x:clamp(p.x*w/this.w,size/2,w-size/2),y:clamp(h-(this.h-p.y)*f,size/2,h-size/2)});
   Sleeping.set(b,false);
  }
  this.w=w;this.h=h;this.size=size;
 }
 pick(p){
  const hits=Query.point(this.bodies,p);
  return hits.findLast(b=>b.pocket)||hits.at(-1)
 }
 // Use the rotated shape, not Matter's velocity-expanded broadphase bounds.
 contain(b,cull=false){
  let l=Infinity,r=-Infinity,t=Infinity,d=-Infinity;
  for(const v of b.vertices){
   l=Math.min(l,v.x);r=Math.max(r,v.x);t=Math.min(t,v.y);d=Math.max(d,v.y)
  }
  if(cull&&(l>=this.w||r<=0||t>=this.h||d<=0)){this.remove(b);return}
  const x=l<0?-l:r>this.w?this.w-r:0,y=t<0?-t:d>this.h?this.h-d:0;
  if(x||y){
   Body.translate(b,{x,y});
   const v=b.velocity;
   if(!cull&&b.label==='rubber'){
    if(v.x*x<0&&Math.abs(v.x)>this.size*.024)this.rebound(b,x>0?2:3);
    if(v.y*y<0&&Math.abs(v.y)>this.size*.024)this.rebound(b,y>0?1:0)
   }
   if(v.x*x<0||v.y*y<0)Body.setVelocity(b,{x:v.x*x<0?-v.x*b.restitution:v.x,y:v.y*y<0?-v.y*b.restitution:v.y})
  }
 }
 // Camera transforms change the walls too. Only intentional zoom can delete objects.
 expand(w,h,dx=(w-this.w)/2,dy=h-this.h,cull=false){
  if(w===this.w&&h===this.h&&!dx&&!dy)return;
  this.water.revision++;
  if(dx||dy){
   const marks=this.water.tints,span=(this.water.spacing||8)*1.7;
   this.water.tints=new Map();
   for(const m of marks.values()){
    m.x+=dx;m.y+=dy;
    if(m.x>=0&&m.x<=w&&m.y>=0&&m.y<=h)this.water.tints.set(Math.floor(m.x/span)+65536*Math.floor(m.y/span),m)
   }
  }
  this.lab.shift(dx,dy);this.setWalls(w,h);this.wakeStack();
  this.w=w;this.h=h;
  for(const b of [...this.bodies]){
   // Carry partial clipping through small trackpad/pinch events. Without
   // it a slow zoom would push every edge object along with the wall.
   const offset=cull&&this.crop.get(b);
   Body.translate(b,{x:dx+(offset?.x||0),y:dy+(offset?.y||0)});
   const {x,y}=b.position;
   this.contain(b,cull);
   if(cull)this.crop.set(b,{x:x-b.position.x,y:y-b.position.y})
  }
  for(const f of [...this.balloons]){
   const b=f.orb,r=b.circleRadius;
   Body.translate(b,{x:dx,y:dy});
   const {x,y}=b.position;
   if(cull&&(x+r<=0||x-r>=w||y+r<=0||y-r>=h))this.pop(f);
   else this.contain(b)
  }
  this.pbd.revision++;this.pbd.idle=false;
  for(const arr of [this.particles,this.rings,this.gusts,this.water.drops,this.pbd.items]){
   let n=0;
   for(const p of arr){
    p.x+=dx;p.y+=dy;
    if(cull&&(p.x<0||p.x>w||p.y<0||p.y>h))continue;
    p.x=clamp(p.x,0,w);p.y=clamp(p.y,0,h);arr[n++]=p
   }
   arr.length=n
  }
  if(this.finalSweep){
   const g=this.finalSweep;g.x+=dx;g.fromX+=dx;g.y+=dy;g.fromY+=dy
  }
 }
 gravity(force,angle){
  const rad=angle*Math.PI/180,g=this.engine.gravity;
  const x=-Math.sin(rad)*force/10,y=Math.cos(rad)*force/10;
  // The UI reapplies the same gravity when restoring an undo snapshot.
  const changed=g.x!==x||g.y!==y;
  g.x=x;g.y=y;
  for(const b of this.bodies)if(changed||!this.pbd.sleepers.has(b))Sleeping.set(b,false)
 }
 // A single nail is a physical hinge. Sample along the tip's arc rather
 // than testing only the final angle, including when a pointer wraps at pi.
 swing(pin,angle){
  const b=pin.bodyB,pivot=pin.pointA;
  let radius=0;
  for(const p of b.vertices)radius=Math.max(radius,Math.hypot(p.x-pivot.x,p.y-pivot.y));
  const obstacles=this.bodies.filter(o=>o!==b&&!o.pocket&&!o.isSensor&&
   o.bounds.max.x>=pivot.x-radius&&o.bounds.min.x<=pivot.x+radius&&
   o.bounds.max.y>=pivot.y-radius&&o.bounds.min.y<=pivot.y+radius&&
   M.Detector.canCollide(b.collisionFilter,o.collisionFilter));
  const depth=()=>{
   let max=0;
   for(const v of b.vertices)max=Math.max(max,-v.x,v.x-this.w,-v.y,v.y-this.h);
   for(let i=b.parts.length>1?1:0;i<b.parts.length;i++){
    for(const c of Query.collides(b.parts[i],obstacles))max=Math.max(max,c.depth)
   }
   return max
  };
  const n=Math.max(1,Math.ceil(Math.abs(angle)*radius/(this.size*.055)));
  const step=angle/n;
  let previous=depth(),moved=0;
  for(let i=0;i<n;i++){
   Body.rotate(b,step,pivot);
   const next=depth();
   if(next>.05&&next>previous+1e-6){
    Body.rotate(b,-step,pivot);
    break
   }
   previous=next;moved+=step
  }
  this.lab.bind(pin,b);Body.setVelocity(b,{x:0,y:0});
  Body.setAngularVelocity(b,0);Sleeping.set(b,false);
  return Math.abs(moved-angle)<1e-6?clamp(moved,-.25,.25):0
 }
 hold(b,p,group=[b],time){
  this.release();
  this.finalSweep=null;
  if((b.isStatic&&!b.isSensor)||this.lab.nails(b).length)return;
  const all=Array.from(group);
  const parts=all.filter(a=>(!a.isStatic||a.isSensor)&&!this.lab.nails(a).length&&!all.includes(a.pocket?.host)).map(b=>{
   this.unpack(b);
   Sleeping.set(b,false);
   Body.setAngularVelocity(b,0);
   Body.setVelocity(b,{x:0,y:0});
   const o=b.art;
   o.thrown=false;
   o.laps=o.rocketUntil=0;o.liftTest=o.orbitTrack=null;
   if(b.label==='stone'){o.grabY=b.position.y;o.dropped=false}
   o.grabs=(o.grabs||0)+1;if(o.grabs>=30)this.earn('hands');
   b.art.flight=null;b.art.wallsHit=0;
   // Bounds in Matter may include the old velocity. Use the actual shape.
   const ex=Math.max(...b.vertices.map(v=>Math.abs(v.x-b.position.x)));
   const ey=Math.max(...b.vertices.map(v=>Math.abs(v.y-b.position.y)));
   return {b,dx:b.position.x-p.x,dy:b.position.y-p.y,angle:b.angle,ex,ey}
  });
  // Wake only the stack that may have lost its support. A remote
  // sleeping pile should stay asleep when a new handle is picked up.
  const stack=new Set(parts.map(p=>p.b)),gap=this.size*.067;
  for(const a of stack){
   const {min,max}=a.bounds;
   for(const other of this.bodies){
    if(other.isStatic||other.isSensor||!other.isSleeping||stack.has(other))continue;
    const r=other.bounds;
    if(r.max.x<min.x-gap||r.min.x>max.x+gap||r.max.y<min.y-gap||r.min.y>max.y+gap)continue;
    Sleeping.set(other,false);stack.add(other)
   }
  }
  this.grab={parts,members:new Set(parts.map(p=>p.b)),x:p.x,y:p.y,fromX:p.x,fromY:p.y,vx:0,vy:0,last:time}
 }
 // Plan a local, simultaneous displacement. A row can move as a unit,
 // but no part of it is teleported if the far end is blocked.
 pushChain(g,first,sx,sy,mode='normal'){
  const lift=mode==='lift',parallel=mode==='slide'||lift;
  const moves=new Map(),queue=[],hit={t:1},slop=this.size*.002;
  const limit=Math.hypot(sx,sy)*1.5+slop;
  const schedule=(b,x,y)=>{
   // Bound revisits even if the contact graph contains a closed loop.
   if(b.isStatic||this.lab.nails(b).length||queue.length>=(lift?180:80))return false;
   let m=moves.get(b);
   if(!m){m={x:0,y:0,queued:false};moves.set(b,m)}
   x+=m.x;y+=m.y;
   if(Math.hypot(x,y)>limit)return false;
   // Resting bodies may already overlap the floor by the solver tolerance.
   // Preserve tangential motion without increasing that penetration.
   let u=x,v=y;
   for(const p of b.vertices){
    u=clamp(u,Math.min(0,-p.x),Math.max(0,this.w-p.x));
    v=clamp(v,Math.min(0,-p.y),Math.max(0,this.h-p.y))
   }
   // A diagonal contact can open by sliding along the floor. Resolve
   // just the missing normal distance on the remaining free axis.
   const nx=x-m.x,ny=y-m.y,missing=(x-u)*nx+(y-v)*ny;
   if(missing>slop*Math.hypot(nx,ny)){
    if(x===u&&Math.abs(nx)>.45*Math.abs(ny))u+=missing/nx;
    else if(y===v&&Math.abs(ny)>.45*Math.abs(nx))v+=missing/ny;
    else return false;
    if(Math.hypot(u,v)>limit*1.3)return false;
    for(const p of b.vertices)if(p.x+u<Math.min(0,p.x)||p.x+u>Math.max(this.w,p.x)||
     p.y+v<Math.min(0,p.y)||p.y+v>Math.max(this.h,p.y))return false
   }
   m.x=u;m.y=v;
   if(!m.queued){m.queued=true;queue.push(b)}
   return true
  };
  if(!schedule(first,sx,sy))return false;
  for(let k=0;k<queue.length;k++){
   // Largest lift first. The remaining displacement can only decrease
   // along an upward path, so a settled neighbour needs no second visit.
   if(lift){
    for(let i=k+1;i<queue.length;i++)if(moves.get(queue[i]).y<moves.get(queue[k]).y){
     const x=queue[k];queue[k]=queue[i];queue[i]=x
    }
   }
   const a=queue[k],m=moves.get(a);
   m.queued=false;
   for(const b of this.bodies){
    if(b===a||b.isSensor||b.pocket||b.art.broken||(!lift&&g.members.has(b)))continue;
    const dest=moves.get(b),dx=m.x-(dest?.x||0),dy=m.y-(dest?.y||0);
    if(b.bounds.max.x<a.bounds.min.x+Math.min(0,dx)||b.bounds.min.x>a.bounds.max.x+Math.max(0,dx)||
       b.bounds.max.y<a.bounds.min.y+Math.min(0,dy)||b.bounds.min.y>a.bounds.max.y+Math.max(0,dy))continue;
    if(b.label==='jelly'&&a.label!=='jelly'||a.label==='plastic'&&b.label==='plastic')continue;
    if(!M.Detector.canCollide(a.collisionFilter,b.collisionFilter))continue;
    hit.t=1;
    for(let i=a.parts.length>1?1:0;i<a.parts.length;i++){
     for(let j=b.parts.length>1?1:0;j<b.parts.length;j++){
      sweepPart(a.parts[i],b.parts[j],0,0,dx,dy,hit)
     }
    }
    if(hit.t>=1)continue;
    const d=-(dx*hit.x+dy*hit.y)*(1-hit.t);
    if(d<=(lift?this.size*.011:slop))continue;
    if(lift&&g.members.has(b)){
     if(d>this.size*.05)return false;
     continue
    }
    // Where a wedge bears on the floor, sliding the contacting row
    // together can free it without driving its bottom neighbour down.
    if(parallel){
     if(!schedule(b,dx*(1-hit.t),dy*(1-hit.t)))return false;
     continue
    }
    const shift=d+Math.min(slop,hit.overlap)+.001;
    if(!schedule(b,-hit.x*shift,-hit.y*shift))return false
   }
  }
  if(mode==='probe')return true;
  for(const [b,move] of moves){
   if(b.isSleeping)Sleeping.set(b,false);
   Body.translate(b,move)
  }
  return true
 }
 // Resolve against actual convex parts, not a bounding rectangle spanning
 // empty cutouts. A shared translation keeps the selection rigid.
 dragPath(g,dx,dy,preview=false,approach=false){
  let x=0,y=0;
  if(preview)g.blocked=null;
  const hit={t:1,x:0,y:0};
  for(let pass=0;pass<(preview?3:10)&&(Math.abs(dx)+Math.abs(dy))>1e-7;pass++){
   hit.t=1;
   for(const {b:a} of g.parts){
    if(a.isSensor)continue;
    const min=a.bounds.min,max=a.bounds.max;
    if(pass){
     // Sliding along an oblique face can extend beyond the pointer bounds.
     for(const v of a.vertices){
      const tx=dx>0?(this.w-x-v.x)/dx:dx<0?(-x-v.x)/dx:Infinity;
      const ty=dy>0?(this.h-y-v.y)/dy:dy<0?(-y-v.y)/dy:Infinity;
      if(Math.min(tx,ty)<hit.t){
       hit.t=Math.max(0,Math.min(tx,ty));hit.body=null;
       hit.x=tx<ty?-Math.sign(dx):0;hit.y=tx<ty?0:-Math.sign(dy)
      }
     }
    }
    const l=min.x+x+Math.min(0,dx),r=max.x+x+Math.max(0,dx);
    const top=min.y+y+Math.min(0,dy),bottom=max.y+y+Math.max(0,dy);
    for(const b of this.bodies){
     if(b.isSensor||b.pocket||b.art.broken||b.bounds.max.x<l||b.bounds.min.x>r||
        b.bounds.max.y<top||b.bounds.min.y>bottom||g.members.has(b))continue;
     if(preview&&!b.isStatic&&!this.lab.nails(b).length)continue;
     if(b.label==='jelly'&&a.label!=='jelly'||a.label==='plastic'&&b.label==='plastic')continue;
     if(!M.Detector.canCollide(a.collisionFilter,b.collisionFilter))continue;
     for(let i=a.parts.length>1?1:0;i<a.parts.length;i++){
      for(let j=b.parts.length>1?1:0;j<b.parts.length;j++){
       const before=hit.t;
       sweepPart(a.parts[i],b.parts[j],x,y,dx,dy,hit);
       if(hit.t<before)hit.source=a
      }
     }
    }
   }
   if(approach)return hit;
   // Matter splits the positional correction between both bodies.
   // Return the handle's share to a free target only if its path is clear.
   if(!preview&&hit.t<1&&hit.body&&pass<9){
    const b=hit.body;
    if(!b.isStatic&&!this.lab.nails(b).length){
     const m=(dx*hit.x+dy*hit.y)*(1-hit.t)-hit.overlap-.001;
     const sx=m*hit.x,sy=m*hit.y;
     if(this.pushChain(g,b,sx,sy))continue;
     const along=-(dx*hit.x+dy*hit.y);
     if(along>.001&&!(g.spilling&&hit.y>.64)){
      const f=1-hit.t+Math.min(.16,(hit.overlap+.002)/along);
      if(this.pushChain(g,b,dx*f,dy*f,'slide'))continue
     }
     // If the row cannot slide, make room above the contact. Lift at
     // most twice on a fast flick. Let gravity settle the stack behind it.
     if(g.lifts>0&&hit.y>-.24&&Math.abs(dx)>Math.abs(dy)*1.5){
      const amount=hit.y>.72?Math.min(this.size*.34,Math.abs(sy)+this.size*.08):
       clamp(Math.abs(dx)*2.65,this.size*.15,this.size*.40);
      if(this.pushChain(g,b,0,-amount,'lift')){
       g.lifts--;g.spilling=5;
       const item=hit.source;
       // Once the leading block clears the shoulder, let it fall back
       // into the opening rather than riding the handle across the row.
       if(b.position.y<item.position.y-.75*item.art.height*this.size){
        const dir=Math.sign(dx),slide=Math.min(this.size*.07,Math.abs(dx)*.58);
        if(b.velocity.x*dir>-slide)Body.setVelocity(b,{x:-dir*slide,y:b.velocity.y})
       }
       continue
      }
     }
     // A pinned-in target has nowhere to rebound along this normal.
     const closing=b.velocity.x*hit.x+b.velocity.y*hit.y;
     if(closing>0)Body.setVelocity(b,{x:b.velocity.x-closing*hit.x,y:b.velocity.y-closing*hit.y})
    }
   }
   x+=dx*hit.t;y+=dy*hit.t;
   if(hit.t>=1)break;
   // Remove only the blocked component so the handle slides along walls.
   const normal=hit.x*dx+hit.y*dy;
   dx=(dx-hit.x*normal)*(1-hit.t);dy=(dy-hit.y*normal)*(1-hit.t);
   if(preview)(g.blocked??=[]).push({x:hit.x,y:hit.y});
   else{
    const into=Math.min(0,g.vx*hit.x+g.vy*hit.y);
    g.vx-=hit.x*into;g.vy-=hit.y*into
   }
  }
  return {x,y}
 }
 anchor(g,x,y){
  for(const {b,dx,dy,angle} of g.parts){
   Body.setVelocity(b,{x:0,y:0});
   Body.setAngularVelocity(b,0);
   b.positionImpulse.x=b.positionImpulse.y=0;
   Body.setAngle(b,angle);
   Body.setPosition(b,{x:x+dx,y:y+dy});
  }
 }
 move(p,time){
  const g=this.grab;if(!g)return;
  let left=-Infinity,right=Infinity,top=-Infinity,bottom=Infinity;
  for(const {dx,dy,ex,ey} of g.parts){
   left=Math.max(left,ex-dx);right=Math.min(right,this.w-ex-dx);
   top=Math.max(top,ey-dy);bottom=Math.min(bottom,this.h-ey-dy)
  }
  const travel=this.dragPath(g,clamp(p.x,left,right)-g.x,clamp(p.y,top,bottom)-g.y,true);
  const x=g.x+travel.x,y=g.y+travel.y;
  if(g.x===x&&g.y===y){
   g.aimX=x;g.aimY=y;g.retries=0;return
  }
  // Only free flight uses a filtered velocity. Pointer tracking is one-to-one.
  const elapsed=Math.max(1,time-(g.last??time-16));
  // Lag behind a blocked pointer is not a throw, including on reversal.
  const ux=clamp(x-(g.aimX??g.x),Math.min(0,x-g.x),Math.max(0,x-g.x));
  const uy=clamp(y-(g.aimY??g.y),Math.min(0,y-g.y),Math.max(0,y-g.y));
  // Measure the first stroke directly and discard momentum from the
  // backswing on reversal. Smooth short, irregular pointer samples.
  const fresh=!g.sample||elapsed>=60||g.vx*ux+g.vy*uy<0;
  const mix=fresh?1:1-Math.exp(-elapsed/10);
  const rate=1000*dt/(fresh?Math.max(4,elapsed):elapsed);
  g.vx+=(rate*ux-g.vx)*mix;
  g.vy+=(rate*uy-g.vy)*mix;
  g.sample=true;
  if(g.blocked)for(const n of g.blocked){
   const into=Math.min(0,g.vx*n.x+g.vy*n.y);
   g.vx-=n.x*into;g.vy-=n.y*into
  }
  g.x=g.aimX=x;g.y=g.aimY=y;g.last=time;g.retries=this.paused?0:8;
  this.anchor(g,g.x,g.y);this.carry();
  if(this.paused){
   for(const f of this.balloons)if(g.parts.some(p=>p.b===f.owner)){
    Body.translate(f.orb,{x:x-g.fromX,y:y-g.fromY});this.contain(f.orb)
   }
   g.fromX=x;g.fromY=y
  }
 }
 // A thin thrown piece can cross a thin wall in one tick. Only subdivide
 // when its swept bounds approach another solid. Timers, grains and
 // liquids still advance once, regardless of the number of solver steps.
 flightSteps(){
  let steps=1;
  for(const a of this.bodies){
   if(a.isSensor||a.isStatic||a.pocket||a.isSleeping)continue;
   const span=a.art.s*Math.min(a.art.width,a.art.height);
   const v=a.velocity;
   const speed=Math.max(Math.abs(v.x),Math.abs(v.y));
   if((!a.art.thrown&&span>this.size*.4)||speed<span*.48||speed<this.size*.03)continue;
   for(const b of this.bodies){
    if(a===b||b.isSensor||b.pocket)continue;
    const dx=v.x-b.velocity.x,dy=v.y-b.velocity.y;
    if(a.bounds.max.x+Math.max(0,dx)<b.bounds.min.x||a.bounds.min.x+Math.min(0,dx)>b.bounds.max.x||
       a.bounds.max.y+Math.max(0,dy)<b.bounds.min.y||a.bounds.min.y+Math.min(0,dy)>b.bounds.max.y)continue;
    if(a.art.thrown){
     // A fast throw can cross even a full block. Verify the actual
     // swept parts before splitting time for the rest of the world.
     if(!M.Detector.canCollide(a.collisionFilter,b.collisionFilter))continue;
     const hit={t:1};
     for(let i=a.parts.length>1?1:0;i<a.parts.length&&hit.t===1;i++)
      for(let j=b.parts.length>1?1:0;j<b.parts.length&&hit.t===1;j++)
       sweepPart(a.parts[i],b.parts[j],0,0,dx,dy,hit);
     if(hit.t===1)continue
    }
    const n=Math.ceil(Math.hypot(dx,dy)/((a.art.thrown?.44:.55)*span));
    steps=Math.max(steps,Math.min(a.art.thrown?16:10,n));
    if(steps>=16)return 16
   }
  }
  return steps
 }
 integrate(){
  const g=this.grab||this.finalSweep;
  this.water.motion.clear();
  if(!g){
   this.buoyancy.prepare(this);
   const n=this.flightSteps();
   this.flightRate=n;
   for(let i=0;i<n;i++)Engine.update(this.engine,1000*dt/n);
   this.flightRate=1;
   return
  }
  if(g.spilling)g.spilling--;
  // Replay the pointer displacement in one tick. Short steps preserve contacts
  // even when a whole row was crossed between two animation frames.
  // A contact can clear just after the final pointer event. Catch up
  // on subsequent ticks, with no added throwing speed or permanent force.
  if(g===this.grab&&g.retries>0&&g.x===g.fromX&&g.y===g.fromY){
   g.x=g.aimX;g.y=g.aimY;g.retries--
  }
  if(this.barriers.list.length)this.barriers.limit(this,g);
  if(g.retries){g.aimX=g.x;g.aimY=g.y}
  const dx=g.x-g.fromX,dy=g.y-g.fromY;
  const gravity=this.engine.gravity;
  g.lifts=gravity.y>Math.abs(gravity.x)?(Math.abs(dx)>this.size*.52?2:1):0;
  if(this.water.drops.length){
   const k=Math.min(1,this.size*.32/(Math.hypot(dx,dy)||1));
   for(const {b} of g.parts)this.water.motion.set(b,{x:dx*k,y:dy*k})
  }
  this.buoyancy.prepare(this);
  const thin=g.parts.some(({b})=>b.art.mesh||Math.min(b.art.height,b.art.width)<.35);
  // The pointer is kinematic. Never use its speed to subdivide the
  // entire world: cached resting impulses would be replayed at a new dt.
  const steps=this.flightSteps(),stride=this.size*(thin?.115:.25);
  this.flightRate=steps;
  // Let a dragged object enter jelly without pushing the host away.
  for(const part of g.parts){
   const b=part.b;
   part.mask=b.collisionFilter.mask;
   // A stationary handle must transmit the reaction to an incoming body.
   // Keep inverse mass finite for pairs against fixed walls and pins.
   part.im=b.inverseMass;part.ii=b.inverseInertia;
   if(!dx&&!dy){b.inverseMass*=.005;b.inverseInertia*=.005}
   if(b.label!=='jelly')b.collisionFilter.mask&=~2
  }
  let x=g.fromX,y=g.fromY;
  this.anchor(g,x,y);
  for(let i=1;i<=steps;i++){
   const tx=g.fromX+dx*i/steps,ty=g.fromY+dy*i/steps;
   let mx=tx-x,my=ty-y;
   const length=Math.hypot(mx,my);
   const hit=length?this.dragPath(g,mx,my,false,true):null;
   if(length>stride){
    // Sweep to first impact, leaving a short physical step for Matter.
    // The remainder is constrained below, including narrow cut-outs.
    const t=Math.min(1-stride/length,hit.t);
    x+=mx*t;y+=my*t;
    this.anchor(g,x,y);
    const k=Math.min(stride/length,1-t);
    mx*=k;my*=k
   }
   // Do not feed Matter a full stride into an already trapped row.
   // Otherwise each pointer event can compress it by another half step
   // before the sweep even runs. Unobstructed collisions keep their kick.
   if(hit?.t<1&&hit.body){
    const into=Math.min(0,mx*hit.x+my*hit.y);
    const push=into*Math.min(1,length*(1-hit.t)/stride);
    if(push<0&&!this.pushChain(g,hit.body,hit.x*push,hit.y*push,'probe')){
     mx-=into*hit.x;my-=into*hit.y
    }
   }
   for(const {b} of g.parts){
    Sleeping.set(b,false);
    Body.setVelocity(b,{x:mx*steps,y:my*steps})
   }
   Engine.update(this.engine,1000*dt/steps);
   this.anchor(g,x,y);
   if(dx||dy){
    // Only the handle and the objects in its way need further work.
    // Short increments let a free target reach a nearby wall.
    const x0=x,y0=y,n=Math.max(1,Math.ceil(Math.hypot(tx-x,ty-y)/stride));
    for(let j=1;j<=n;j++){
     const u=x0+(tx-x0)*j/n-x,v=y0+(ty-y0)*j/n-y;
     const scale=Math.min(1,stride/(Math.hypot(u,v)||1));
     const move=this.dragPath(g,u*scale,v*scale);
     if(!move.x&&!move.y)break;
     x+=move.x;y+=move.y;this.anchor(g,x,y);
     if(Math.abs(move.x)+Math.abs(move.y)<.05)break
    }
   }
  }
  this.flightRate=1;
  for(const part of g.parts){
   part.b.collisionFilter.mask=part.mask;
   part.b.inverseMass=part.im;part.b.inverseInertia=part.ii
  }
  if(Math.abs(x-g.x)+Math.abs(y-g.y)<.05)g.retries=0;
  g.x=x;g.y=y;
  const system=this.pbd;
  if(system.items.length){
   const start=this.profile&&performance.now();
   for(const {b} of g.parts)if(!this.barriers.list.includes(b))system.plow(this,b,x-g.fromX,y-g.fromY);
   if(this.profile)this.profile.pbd+=performance.now()-start
  }
  g.fromX=x;g.fromY=y;
  if(g===this.finalSweep){
   this.finalSweep=null;this.throwGroup(g,g.throwScale)
  }
 }
 throwGroup(g,k){
  for(const {b} of g.parts){
   if(b.isStatic||b.pocket)continue;
   Body.setAngularVelocity(b,0);
   Body.setVelocity(b,{x:g.vx*k,y:g.vy*k});
   b.art.thrown=b.speed>this.size*.38
  }
 }
 release(time=Infinity){
  const g=this.grab;if(!g)return;
  const speed=Math.hypot(g.vx,g.vy);
  // Keep the measured speed for normal throws. Soften extreme flicks,
  // keeping thin blades within the collision step budget.
  let limit=this.size*3.25;
  for(const {b} of g.parts)limit=Math.min(limit,7*b.art.s*Math.min(b.art.width,b.art.height));
  const knee=Math.min(this.size,limit*.5),extra=Math.max(0,speed-knee);
  const launch=extra?knee+extra/(1+extra/(limit-knee)):speed;
  const age=time-(g.last??time);
  const k=this.paused||!Number.isFinite(time)||!speed?0:launch/speed*clamp((85-age)/53,0,1);
  for(const {b} of g.parts){
   if(this.experiment&&g.vy*k<-this.size*.05)b.art.tossUntil=this.t+2;
   if(b.label==='stone'&&b.art.grabY-b.position.y>this.size*.65)b.art.dropped=true;
   if(b.label==='brick'&&speed*k>this.size*.05)b.art.flight={hits:0,slow:0}
  }
  this.grab=null;
  this.pack();
  g.parts=g.parts.filter(part=>!part.b.pocket);
  if(!g.parts.length)return;
  if(!this.paused&&Number.isFinite(time)&&(g.x!==g.fromX||g.y!==g.fromY)){
   // A flick can end before the next simulation frame.
   g.throwScale=k;this.finalSweep=g
  }else this.throwGroup(g,k)
 }
 particle(x,y,vx,vy,r,life,type){
  this.particles.push({x,y,vx,vy,r,life,total:life,type});
  if(this.particles.length>2200)this.particles.splice(0,100);
 }
 flame(x,y,n=6,spread=.14,secondary=false){
  const s=this.size;
  for(let i=0;i<n;i++){
   let t=rand(0,6.283),r=rand(.02,spread)*s,k=rand(.3,1.55)*s;
   this.particle(x+Math.cos(t)*r,y+Math.sin(t)*r,Math.cos(t)*k,Math.sin(t)*k-s*.64,s*rand(.085,.24),rand(.38,.9),'flame');
   const f=this.particles.at(-1);
   f.weakAt=secondary?f.life+1:f.life-.14;
  }
 }
 heatAt(x,y,reach,power,weak=false){
  for(let b of this.bodies){
   const o=b.art;if(b.isSensor||o.charring||o.fire&&weak)continue;
   if(o.mesh){
    if(!Shapes.reaches(b,{x,y},reach))continue
   }else if((b.position.x-x)**2+(b.position.y-y)**2>(o.s*.55+reach)**2)continue;
   if(o.kind==='wood'||o.kind==='coal'){
    if(!weak&&o.kind==='wood'&&!this.underwater&&this.buoyancy.forces.some(f=>f.b===b&&f.inWater&&f.wet.area>=b.area*.99))this.earn('underwater');
    if(!(o.wetUntil>this.t))Shapes.warmFuel(b,{x,y},power*(weak?3.78:42),weak?.36:1);
    continue
   }
   if(o.kind!=='iron')o.input=Math.min(1,(o.input||0)+power*14);
   if(o.kind==='iron'){
    Shapes.thermalContact(b,{x,y},power*14);
    if(!weak)o.torch=Shapes.local(b,{x,y});
    // Store the flame centroid in the rotating local coordinates of the plate.
    const u=(x-b.position.x)/o.s,v=(y-b.position.y)/o.s;
    const co=Math.cos(b.angle),si=Math.sin(b.angle);
    const weight=power/(1+Math.hypot(u,v));
    o.fluxX=(o.fluxX||0)+(co*u+si*v)*weight;
    o.fluxY=(o.fluxY||0)+(co*v-si*u)*weight;
    o.flux=(o.flux||0)+weight
   }

  }
 }
 // Heat is normalised. Cap the energy per tick so a dense brush cannot
 // melt a block instantly. Heat exchanged at rest also works for sleeping pairs.
 transferHeat(){
  for(const pair of this.engine.pairs.list){
   if(!pair.isActive)continue;
   const a=pair.bodyA.parent.art,b=pair.bodyB.parent.art;
   const iron=a?.kind==='iron'?a:b,ice=iron===a?b:a;
   if(iron?.kind!=='iron'||!ice||iron.heat<=0)continue;
   if(ice.kind==='wood'&&iron.heat>.64){
    const wood=iron===a?pair.bodyB.parent:pair.bodyA.parent;
    const metal=iron===a?pair.bodyA.parent:pair.bodyB.parent;
    const c=pair.collision;
    for(let i=0;i<c.supportCount;i++){
     const point=c.supports[i];
     const heat=Shapes.metalAt(metal,point);
     if(heat>.62){
      const spot=Shapes.warmFuel(wood,point,Math.min(1,.62+1.6*(heat-.62)));
      const source=iron.torch;
      if(spot&&source&&Math.max(iron.width,iron.height)>=2.5){
       const end=Shapes.local(metal,point),alongX=iron.width>iron.height;
       const start=alongX?source.x:source.y,finish=alongX?end.x:end.y;
       const span=Math.max(iron.width,iron.height)*Shapes.N;
       if(start*finish<0&&Math.abs(start-finish)>span*.62)spot.conducted=this.t
      }
     }
    }
   }
   if(ice.kind==='mud'&&iron.heat>.35)ice.input=1;
   if(ice.kind!=='ice')continue;
   const metal=iron===a?pair.bodyA.parent:pair.bodyB.parent;
   for(let j=0;j<pair.collision.supportCount;j++)Shapes.thermalContact(metal,pair.collision.supports[j],1,true);
   ice.input=Math.min(1,(ice.input||0)+Math.min(1,iron.heat*2))
  }
 }
 temperature(b){
  const o=b.art,s=this.size,{x,y}=b.position;
  if(o.kind==='wood'||o.kind==='coal'){Shapes.heatFuel(this,b);return}
  const input=o.input||0,prior=o.heat||0;
  o.input=0;
  // Coolant removes heat after the source moves away. While the source
  // is present it limits the rate rather than blocking heat altogether.
  const coolant=o.coolant||0;
  o.coolant=Math.max(0,coolant-dt*1.35);
  const energy=input*(1-.53*coolant);
  if(o.kind==='iron'){
   if(!prior&&!input&&!o.sources?.size&&!o.sinks?.size)return;
   const mix=o.flux?(prior>.025?.18:1):.027;
   const m=o.mesh;
   const targetX=!o.flux?0:m?clamp(o.fluxX/o.flux,(m.left-m.cx)/Shapes.N,(m.right-m.cx)/Shapes.N):clamp(o.fluxX/o.flux*1.35,-.49,.49);
   const targetY=!o.flux?0:m?clamp(o.fluxY/o.flux,(m.top-m.cy)/Shapes.N,(m.bottom-m.cy)/Shapes.N):clamp(o.fluxY/o.flux*1.35,-.49,.49);
   o.hotX=(o.hotX||0)*(1-mix)+targetX*mix;
   o.hotY=(o.hotY||0)*(1-mix)+targetY*mix;
   o.flux=o.fluxX=o.fluxY=0;
   o.heat=Shapes.conduct(b);
   if(o.heat>=.76)o.glowing=true;
   if(o.heat>.64&&!b.isStatic){if(b.isSleeping)Sleeping.set(b,false);b.sleepCounter=0}
   if(coolant&&prior>.12&&this.t>=(o.steamAt||0)){
    o.steamAt=this.t+.065;
    for(let i=0;i<3;i++)this.particle(x+rand(-.48,.48)*s,y-s*.45,rand(-.6,.6)*s,rand(-2,-.8)*s,s*rand(.09,.2),rand(.4,.8),'steam')
   }
   if(o.heat<=.25){
    if(coolant&&o.forged){this.earn('smith');o.forged=false}
    if(!o.heat){o.forged=false;o.torch=null}
    if(coolant&&o.glowing&&!this.cooling){this.cooling=true;this.notify('cooling')}
    o.glowing=false
   }
   return
  }
  if(o.kind!=='ice'){
   o.heat=clamp(prior+dt*(input?energy*.67:-.16-coolant*.62),0,1);
   if(o.kind==='bomb'&&o.heat>.12)o.fuse=Math.min(o.fuse,.22);
   if(o.kind==='sponge')o.warming=Math.min(1,o.heat*3);
   if(o.kind==='mud')o.input=o.heat>.13?o.heat:0;
   return
  }
  // Heat retained by ice continues melting it after the flame moves on.
  o.heat=clamp(prior+dt*(input?energy*2.7:-.8),0,1);
  if(!o.heat)return;
  const old=o.s,side=Math.max(0,old-s*dt*.36*o.heat);
  const gone=side<s*.2;
  const mass=o.mesh?o.mesh.cells.size/(Shapes.N**2):1;
  const amount=gone?Math.round(48*mass):Math.floor(48*mass*(1-(side/s)**2));
  for(let i=o.released||0;i<amount;i++){
   const a=b.angle+(i%4)*Math.PI/2,offset=rand(-.28,.28)*side;
   if(o.mesh){
    const r=o.mesh.rects[i%o.mesh.rects.length],p=Shapes.world(b,r.x-o.mesh.cx,r.y-o.mesh.cy);
    this.water.pour(p.x,p.y,s,1,null,true);continue
   }
   this.water.pour(x+Math.cos(a)*side*.55-Math.sin(a)*offset,
                   y+Math.sin(a)*side*.55+Math.cos(a)*offset,s,1,null,true)
  }
  o.released=amount;
  if(gone){this.experiment?.('ice');this.remove(b);return}
  this.scaleSolid(b,side/old);
  Sleeping.set(b,false);
 }
 // Shrinking a shape may separate a sleeping stack without collisionEnd.
 // Keep its entire chain of contacts awake while the support changes.
 wakeMeltingStacks(){
  const moving=new Set(this.bodies.filter(b=>b.label==='ice'&&b.art.heat>0||b.label==='sponge'&&b.art.resizing||b.label==='coal'&&b.art.fire));
  if(!moving.size)return;
  for(const base of moving){
   const {min,max}=base.bounds;
   for(const b of this.bodies){
    if(moving.has(b))continue;
    const r=b.bounds;
    if(r.max.x<min.x-2||r.min.x>max.x+2||r.max.y<min.y-2||r.min.y>max.y+2)continue;
    Sleeping.set(b,false);moving.add(b)
   }
  }
 }
 explode(b){
  const {x,y}=b.position,s=this.size;
  const airborne=!b.isStatic&&y<this.h/3&&
   !this.grab?.parts.some(p=>p.b===b)&&this.balloons.some(f=>{
    if(f.owner!==b||f.age<.35)return false;
    const dx=f.orb.position.x-x,dy=f.orb.position.y-y;
    return dy<0&&Math.hypot(dx,dy)>s*1.35
   });
  if(b.pocket?.host.label==='jelly')this.earn('trojan');
  if(b.art.duration===60&&this.t-b.art.started>=60-1e-6)this.earn('deadline');
  this.blastTimes=this.blastTimes.filter(t=>this.t-t<=.35);
  this.blastTimes.push(this.t);
  if(this.blastTimes.length>=20)this.earn('stress');
  if(b.art.houstonSource)this.awardHouston();
  this.remove(b);
  // Descendants share their initiator's counter, including across undo snapshots.
  const chain=b.art.chain||{triggered:0};
  if(b.art.chain&&++chain.triggered>=10&&!this.oppenheimer){
   this.oppenheimer=true;this.notify('oppenheimer')
  }
  this.blast(x,y,false,airborne,chain)
 }
 blast(x,y,small,airborne,chain=null){
  const s=this.size;
  this.rings.push({x,y,t:0});this.water.splash(x,y,small?s*.56:s);
  const reach=s*(small?2.45:4.8);
  this.pbd.blast(this,x,y,reach,airborne);
  for(const a of [...this.bodies]){
   const dx=a.position.x-x,dy=a.position.y-y,d=Math.hypot(dx,dy),o=a.art;
   if(Shapes.deformable(a)&&o.kind!=='glass'&&o.kind!=='coal'&&
      (o.kind==='iron'||o.kind==='wood'||d<=s*(small?1.12:2.55)+Math.hypot(o.width,o.height)*o.s)){
    if(Shapes.blastDamage(this,a,{x,y},small)&&airborne)this.awardHouston();
    if(!this.bodies.includes(a))continue
   }
   if(o.kind==='coal'&&d<s*(small?1.6:2.7)){
    const p=Shapes.local(a,{x,y}),scale=Math.max(1,Math.abs(p.x)/(o.width*9),Math.abs(p.y)/(o.height*9));
    if(o.custom&&o.mesh)Shapes.blastDamage(this,a,{x,y},small);
    else o.fracturing={x:p.x/scale,y:p.y/scale,nx:-p.x,ny:-p.y}
   }
   if(o.kind==='glass'&&!o.broken&&(d<s*(small?1.6:2.7)||
      (o.mesh&&Shapes.reaches(a,{x,y},s*(small?1.6:2.7))))){
    o.broken=true;
    if(airborne)this.awardHouston()
   }
   if(d>reach)continue;
   if(o.kind==='bomb'){
    const delay=.065+d*.038/s;
    if(delay<o.fuse){
     o.fuse=delay;o.chain=chain;
     if(airborne)o.houstonSource=true
    }
   }
   if(a.isStatic)continue;
   const k=Math.pow(1-d/reach,1.25)*s*(small?.22:.39);
   if(chain&&dy<0&&a.bounds.max.y>=this.h-s*1.25&&k*(-dy/(d||1)+.55)>s*.09)o.rocketUntil=this.t+4;
   Sleeping.set(a,false);
   Body.setVelocity(a,{x:a.velocity.x*.65+dx/(d||1)*k,y:a.velocity.y*.55+(dy/(d||1)-.55)*k});
   Body.setAngularVelocity(a,rand(-.19,.19));
   if(a.label==='brick')a.art.flight=null;
  }
  for(let i=0;i<(small?21:38);i++){
   const t=rand(0,6.283),v=rand(1,8)*s;
   this.particle(x,y,v*Math.sin(t),v*Math.cos(t),rand(.04,.18)*s,rand(.25,.78),i%4?'spark':'ash');
  }
  this.flame(x,y,small?6:12,.52);
 }
 tick(){
  if(this.paused)return;
  this.t+=dt;
  const s=this.size;
  this.pack();this.lab.before();this.inflate();this.pull();this.blow();this.stick();
  if(this.pbd.sleepers.size)this.pbd.beforeStep();
  this.barriers.begin(this);
  this.integrate();this.carry();
  Shapes.pressBeams(this);
  if(this.fusions.length){
   const merged=new Map();
   for(const hit of this.fusions){
    let {a,b,p}=hit;
    while(merged.has(a))a=merged.get(a);
    while(merged.has(b))b=merged.get(b);
    if(a===b)continue;
    if(this.grab?.parts.some(part=>part.b===b))[a,b]=[b,a];
    if(Shapes.join(this,a,b,p))merged.set(b,a)
   }
   this.fusions.length=0
  }
  for(const {orb} of this.balloons){
   if(orb.speed>s*.42)Body.setSpeed(orb,s*.42);
   this.contain(orb)
  }
  for(const [spring,{other,ux,uy}] of this.launches){
   Sleeping.set(other,false);
   const v=clamp(Math.sqrt(2.5*s),s*.17,s*.36);
   Body.setVelocity(other,{x:ux*v+other.velocity.x*.12,y:uy*v+other.velocity.y*.12});
  }
  this.launches.clear();
  // Transfer energy before a water contact turns a flame into steam.
  for(const p of this.particles)if(p.type==='flame')this.heatAt(p.x,p.y,p.r*.86,.011,p.life<p.weakAt);
  const timing=this.profile;
  let start=timing&&performance.now();
  this.water.step(this);
  if(timing){const now=performance.now();timing.water+=now-start;start=now}
  this.pbd.environment(this);
  if(timing){const now=performance.now();timing.grains+=now-start;start=now}
  this.pbd.step(this);
  if(timing)timing.pbd+=performance.now()-start;
  if(this.pbd.transform||this.bodies.some(b=>b.art.units))this.lab.settle();
  this.transferHeat();
  this.rings=this.rings.filter(p=>(p.t+=dt)<.39);
  for(let p of this.particles){
   p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;
   if(p.type==='flame'){
    p.vx*=.976;p.vy-=s*dt*2;
   }else if(p.type==='air'){p.vx*=.98;p.vy*=.98}
   else if(p.type==='splinter'){
    const g=this.engine.gravity;
    p.angle+=p.spin*dt;p.spin*=.984;
    p.vx=.988*p.vx+g.x*s*dt*9;p.vy=.988*p.vy+g.y*s*dt*9
   }else if(p.type==='sawdust'){
    const g=this.engine.gravity,drag=.93+Math.min(.045,p.r/s*1.25);
    p.angle+=p.spin*dt;p.spin*=.963;
    p.vx=p.vx*drag+g.x*s*dt*9;p.vy=p.vy*drag+g.y*s*dt*9;
    if(p.x<p.r||p.x>this.w-p.r){
     p.x=clamp(p.x,p.r,this.w-p.r);p.vx*=-.13;p.vy*=.78;p.spin*=.55
    }
    if(p.y<p.r||p.y>this.h-p.r){
     p.y=clamp(p.y,p.r,this.h-p.r);p.vy*=-.13;p.vx*=.78;p.spin*=.55
    }
   }else if(p.type==='steam'){p.vy-=s*dt*.5}
   else p.vy+=s*dt*7;
  }
  this.particles=this.particles.filter(p=>p.life>0);
  for(let b of [...this.bodies]){
   const o=b.art,{x,y}=b.position;
   if(o.rocketUntil||o.liftTest)this.checkMotion(b);
   if(o.wallsHit){
    o.slowFrames=b.isSleeping||b.speed<s*.011?(o.slowFrames||0)+1:0;
    if(o.slowFrames>=10||b.isSleeping)o.wallsHit=0
   }
   if(o.acidHits){
    const hits=o.acidHits;o.acidHits=null;
    Shapes.corrode(this,b,hits);
    if(!this.bodies.includes(b))continue
   }
   Shapes.step(this,b);
   if(!this.bodies.includes(b))continue;
   if(o.broken){this.shatter(b);continue}
   if(!b.isSensor)this.temperature(b);
   if(!this.bodies.includes(b))continue;
   if(o.kind==='sponge')this.spongeStep(b);
   if(o.kind==='slime')o.squash*=.84;
   if(this.lab.stepBody(b))continue
   if(o.flight){
    o.flight.slow=b.speed<s*.025?o.flight.slow+1:0;
    if(o.flight.slow>5||b.isSleeping)o.flight=null
   }
   if(o.kind==='bomb'&&(o.fuse-=dt)<1e-8){this.explode(b);continue}
   if(o.fire){
    if(o.charring){
     if((o.charTime-=dt)<=0)this.burnout(b)
    }else Shapes.burn(this,b);
    if(!this.bodies.includes(b))continue
   }
   // The ordinary cap for solver impulses must not clip a player throw
   // on its first free tick. Return to it once the body slows down.
   if(o.thrown&&b.speed<=s*.38)o.thrown=false;
   const limit=o.thrown?s*3.25:s*.38;
   if(b.speed>limit)Body.setSpeed(b,limit);
   this.contain(b)
  }
  this.carry();this.wakeMeltingStacks();
  if(this.materialsNeeded&&!this.orderly&&Math.round(this.t*60)%10===0)this.checkField();
  this.count=new Set(this.bodies.filter(b=>b.label==='wood'&&b.art.fire).map(b=>b.art.fireSource??b.id)).size;
  if(this.count>=3&&!this.won){this.won=true;this.notify('fire')}
 }
}
if(typeof module!=='undefined')module.exports=Sandbox;else root.Sandbox=Sandbox;
})(globalThis,typeof require==='function'?require('./vendor/matter.min.js'):globalThis.Matter,typeof require==='function'?require('./water.js'):globalThis.Water,typeof require==='function'?require('./grains.js'):globalThis.Grains);
