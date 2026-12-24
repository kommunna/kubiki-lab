'use strict';
(function(root,M,Water){
const {Bodies,Body,Composite,Engine,Query,Sleeping}=M;
const clamp=(v,l,h)=>Math.max(l,Math.min(v,h));
const rand=(a,b)=>a+(b-a)*Math.random();
const dt=1/60;
class Sandbox{
 constructor(w,h,size,notify=()=>{}){
  this.engine=Engine.create({enableSleeping:true,positionIterations:9,velocityIterations:7});
  this.engine.gravity.y=.9;
  this.bodies=[];this.walls=[];this.particles=[];this.rings=[];
  this.t=0;this.paused=false;this.grab=null;this.notify=notify;this.count=0;this.won=false;
  this.gusts=[];this.launches=new Map();this.vandal=false;this.motor=false;this.cooling=false;
  this.water=new Water();this.crop=new WeakMap();
  M.Events.on(this.engine,'collisionEnd',({pairs})=>{
   for(const {bodyA,bodyB} of pairs){
    if(bodyA.isSleeping)Sleeping.set(bodyA,false);
    if(bodyB.isSleeping)Sleeping.set(bodyB,false)
   }
  });
  M.Events.on(this.engine,'collisionStart',({pairs})=>{for(const pair of pairs)this.contact(pair)});
  this.resize(w,h,size);
 }
 add(kind,x,y,color=0,rotation=0,options={}){
  if(this.bodies.length>=300)return null;
  let s=this.size;
  const stage=options.stage||0;
  const width=kind==='brick'?(stage===0?1.25:.625):1;
  const height=kind==='brick'?(stage===2?.34:.68):1;
  x=clamp(x,s*width/2,this.w-s*width/2); y=clamp(y,s*height/2,this.h-s*height/2);
  const density=({wood:.0007,iron:.0028,brick:.0032,glass:.00085,spring:.002,rubber:.0008,magnet:.006})[kind]||.001;
  const opt={label:kind,density,friction:kind==='ice'?.025:.51,frictionStatic:kind==='ice'?.07:.8,
   restitution:kind==='rubber'?.96:kind==='bomb'?.36:.18,frictionAir:kind==='rubber'?.002:.012};
  const b=kind==='bomb'?Bodies.circle(x,y,s*.445,opt):Bodies.rectangle(x,y,s*width,s*height,{...opt,chamfer:{radius:s*(kind==='brick'||kind==='glass'?.09:.196),quality:4}});
  b.art={kind,s,color,width,height,life:4.7,fire:false,heat:0,smoke:0};
  if(kind==='brick')Object.assign(b.art,{stage,ready:this.t+(stage?.23:0)});
  if(kind==='bomb')this.configure(b,{seconds:options.seconds??3});
  if(kind==='magnet')this.configure(b,{targets:options.targets??['iron'],radius:options.radius??6.5});
  if(kind==='spring'){b.art.ready=0;Body.setInertia(b,Infinity)}
  Body.setAngle(b,rotation);this.contain(b);
  Composite.add(this.engine.world,b);this.bodies.push(b);
  if(kind==='magnet'||kind==='spring')this.checkMotor();
  return b;
 }
 configure(b,options){
  if(b.label==='bomb'&&Number.isFinite(options.seconds)){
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
   if(m.label!=='magnet'||!m.art.targets.size)continue;
   for(const b of this.bodies){
    if(m===b||!m.art.targets.has(b.label))continue;
    const dx=m.position.x-b.position.x,dy=m.position.y-b.position.y;
    const r=Math.hypot(dx,dy)/s;
    if(r>m.art.radius||r<1.005)continue;
    // Slow the approach near contact so the target cannot drive the magnet indefinitely.
    const ux=dx/(r*s),uy=dy/(r*s);
    const closing=(b.velocity.x-m.velocity.x)*ux+(b.velocity.y-m.velocity.y)*uy;
    const limit=Math.min(.14,(r-1)*.19)*s;
    const impulse=Math.max(-Math.max(0,closing)*.6,Math.min((.018*(1-r/(m.art.radius+.5))+.006)*s,limit-closing));
    const share=m.mass/(m.mass+b.mass);
    Sleeping.set(b,false);Sleeping.set(m,false);
    Body.setVelocity(b,{x:b.velocity.x+ux*impulse*share,y:b.velocity.y+uy*impulse*share});
    Body.setVelocity(m,{x:m.velocity.x-ux*impulse*(1-share),y:m.velocity.y-uy*impulse*(1-share)})
   }
  }
 }
 wind(x,y,dx,dy,power=1){
  const d=Math.hypot(dx,dy)||1,s=this.size;
  dx/=d;dy/=d;
  for(let i=0;i<4;i++){
   const off=rand(-.48,.48)*s,v=rand(5,9)*s*power;
   this.particle(x-off*dy,y+off*dx,dx*v,dy*v,s*rand(.12,.38),rand(.18,.48),'air')
  }
  this.gusts.push({x,y,dx,dy,power});
  if(this.gusts.length>240)this.gusts.shift()
 }
 blow(){
  const s=this.size;
  for(const {x,y,dx,dy,power} of this.gusts){
   const strength=(px,py)=>{
    const u=(px-x)/s,v=(py-y)/s,along=u*dx+v*dy,across=Math.abs(u*dy-v*dx);
    if(along<-.6||along>4.5||across>.85+.2*along)return 0;
    return power*(1-along/5)*(1-across/(1.1+.2*along))
   };
   for(const b of this.bodies){
    const k=strength(b.position.x,b.position.y)*s*.035*Math.min(1.6,.001/b.density);
    if(k>0){
     Sleeping.set(b,false);
     Body.setVelocity(b,{x:b.velocity.x+k*dx,y:b.velocity.y+k*dy});
     if(b.speed>s*.38)Body.setSpeed(b,s*.38)
    }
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
 contact(pair){
  const {bodyA:a,bodyB:b,normal:n}=pair.collision;
  const speed=Math.abs((a.velocity.x-b.velocity.x)*n.x+(a.velocity.y-b.velocity.y)*n.y);
  for(const [obj,other] of [[a,b],[b,a]]){
   if(obj.label==='spring'&&other.art&&other.label!=='spring'){
    const ux=Math.sin(obj.angle),uy=-Math.cos(obj.angle);
    const top=(other.position.x-obj.position.x)*ux+(other.position.y-obj.position.y)*uy;
    if(top>this.size*.55&&this.t>=obj.art.ready){
     this.launches.set(obj,{other,ux,uy});obj.art.ready=this.t+.22
    }
   }
   if(obj.label==='brick'&&other.label!=='glass'&&this.t>=obj.art.ready&&
      speed>Math.max(3.2,this.size*.078))obj.art.broken=true;
   if(obj.label!=='glass'||obj.art.broken)continue;
   const brick=other.label==='brick';
   if(speed<this.size*(brick?.043:other.isStatic?.31:.18))continue;
   pair.isSensor=true;
   obj.art.broken=true;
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
 fracture(b){
  const {s,width,height,stage}=b.art;
  const {x,y}=b.position,angle=b.angle;
  const vx=b.velocity.x,vy=b.velocity.y;
  this.remove(b);
  for(let i=0;i<(stage===2?14:6);i++){
   this.particle(x+rand(-.16,.16)*s,y,rand(-2,2)*s,rand(-2,.4)*s,rand(.028,.075)*s,rand(.22,.58),'dust')
  }
  if(stage===2)return;
  // Split in local coordinates so a rotated brick keeps its orientation.
  const axis=angle+(stage===0?0:Math.PI/2),step=(stage===0?width:height)*s/4;
  for(const sign of [-1,1]){
   const u=sign*Math.cos(axis),v=sign*Math.sin(axis);
   const child=this.add('brick',x+u*step,y+v*step,0,angle,{stage:stage+1});
   if(!child)continue;
   Body.setVelocity(child,{x:vx*.58+u*s*.029,y:vy*.58+v*s*.029});
   Body.setAngularVelocity(child,b.angularVelocity*.5+sign*.043);
  }
 }
 wakeStack(){
  // A removed body no longer participates in the collision solver.
  for(const b of this.bodies)if(b.isSleeping)Sleeping.set(b,false)
 }
 shatter(b){
  const {x,y}=b.position,s=this.size;
  for(let i=0;i<17;i++){
   this.particle(x+rand(-.4,.4)*s,y+rand(-.4,.4)*s,rand(-3,3)*s,rand(-4,.6)*s,rand(.05,.17)*s,rand(.35,.8),'shard')
  }
  this.remove(b)
 }
 remove(b){
  for(const key of ['grab','finalSweep']){
   if(!this[key])continue;
   this[key].parts=this[key].parts.filter(part=>part.b!==b);
   if(!this[key].parts.length)this[key]=null
  }
  Composite.remove(this.engine.world,b);let i=this.bodies.indexOf(b);if(i>=0){this.bodies.splice(i,1);this.wakeStack()}
 }
 clear(){
  this.water.clear();this.grab=this.finalSweep=null;for(let b of this.bodies)Composite.remove(this.engine.world,b);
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
  if(this.size)this.water.resize(w/this.w,h/this.h);
  for(const b of this.bodies){
   const f=size/this.size,p=b.position;
   Body.scale(b,f,f);b.art.s*=f;
   Body.setPosition(b,{x:clamp(p.x*w/this.w,size/2,w-size/2),y:clamp(h-(this.h-p.y)*f,size/2,h-size/2)});
   Sleeping.set(b,false);
  }
  this.w=w;this.h=h;this.size=size;
 }
 pick(p){return Query.point(this.bodies,p).at(-1)}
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
   if(v.x*x<0||v.y*y<0)Body.setVelocity(b,{x:v.x*x<0?-v.x*b.restitution:v.x,y:v.y*y<0?-v.y*b.restitution:v.y})
  }
 }
 // Camera transforms change the walls too. Only intentional zoom can delete objects.
 expand(w,h,dx=(w-this.w)/2,dy=h-this.h,cull=false){
  if(w===this.w&&h===this.h&&!dx&&!dy)return;
  this.setWalls(w,h);this.wakeStack();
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
  for(const arr of [this.particles,this.rings,this.gusts,this.water.drops]){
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
  const rad=angle*Math.PI/180;
  this.engine.gravity.x=-Math.sin(rad)*force/10;
  this.engine.gravity.y=Math.cos(rad)*force/10;
  for(const b of this.bodies)Sleeping.set(b,false)
 }
 hold(b,p,group=[b],time){
  this.release();this.wakeStack();
  this.finalSweep=null;
  const parts=Array.from(group,b=>{
   Sleeping.set(b,false);
   Body.setAngularVelocity(b,0);
   Body.setVelocity(b,{x:0,y:0});
   b.art.flight=null;
   // Bounds in Matter may include the old velocity. Use the actual shape.
   const ex=Math.max(...b.vertices.map(v=>Math.abs(v.x-b.position.x)));
   const ey=Math.max(...b.vertices.map(v=>Math.abs(v.y-b.position.y)));
   return {b,dx:b.position.x-p.x,dy:b.position.y-p.y,angle:b.angle,ex,ey}
  });
  this.grab={parts,x:p.x,y:p.y,fromX:p.x,fromY:p.y,vx:0,vy:0,last:time}
 }
 anchor(g,x,y){
  for(const {b,dx,dy,angle} of g.parts){
   Body.setVelocity(b,{x:0,y:0});
   Body.setAngularVelocity(b,0);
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
  const x=clamp(p.x,left,right),y=clamp(p.y,top,bottom);
  if(g.x===x&&g.y===y)return;
  // Only free flight uses a filtered velocity. Pointer tracking is one-to-one.
  const elapsed=Math.max(1,time-(g.last??time-16));
  const mix=g.last==null?1:1-Math.exp(-elapsed/12);
  g.vx+=(1000*dt*(x-g.x)/elapsed-g.vx)*mix;
  g.vy+=(1000*dt*(y-g.y)/elapsed-g.vy)*mix;
  g.x=x;g.y=y;g.last=time;
  this.anchor(g,x,y);
  if(this.paused){g.fromX=x;g.fromY=y}
 }
 integrate(){
  const g=this.grab||this.finalSweep;
  if(!g){Engine.update(this.engine,1000*dt);return}
  // Replay the pointer displacement in one tick. Short steps preserve contacts
  // even when a whole row was crossed between two animation frames.
  const dx=g.x-g.fromX,dy=g.y-g.fromY;
  const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/(this.size*.28)));
  this.anchor(g,g.fromX,g.fromY);
  for(let i=1;i<=steps;i++){
   for(const {b} of g.parts){
    Sleeping.set(b,false);
    Body.setVelocity(b,{x:dx,y:dy})
   }
   Engine.update(this.engine,1000*dt/steps);
   this.anchor(g,g.fromX+dx*i/steps,g.fromY+dy*i/steps);
  }
  g.fromX=g.x;g.fromY=g.y;
  if(g===this.finalSweep){
   this.finalSweep=null;this.throwGroup(g,g.throwScale)
  }
 }
 throwGroup(g,k){
  for(const {b} of g.parts){
   Body.setAngularVelocity(b,0);
   Body.setVelocity(b,{x:g.vx*k,y:g.vy*k})
  }
 }
 release(time=Infinity){
  const g=this.grab;if(!g)return;
  const speed=Math.hypot(g.vx,g.vy);
  const k=this.paused||time-g.last>85?0:Math.min(1,this.size*.46/(speed||1));
  for(const {b} of g.parts){
   if(b.label==='brick'&&speed*k>this.size*.05)b.art.flight={hits:0,slow:0}
  }
  this.grab=null;
  if(!this.paused&&Number.isFinite(time)&&(g.x!==g.fromX||g.y!==g.fromY)){
   // A flick can end before the next simulation frame.
   g.throwScale=k;this.finalSweep=g
  }else this.throwGroup(g,k)
 }
 particle(x,y,vx,vy,r,life,type){
  this.particles.push({x,y,vx,vy,r,life,total:life,type});
  if(this.particles.length>2200)this.particles.splice(0,100);
 }
 flame(x,y,n=6,spread=.14){
  const s=this.size;
  for(let i=0;i<n;i++){
   let t=rand(0,6.283),r=rand(.02,spread)*s,k=rand(.3,1.55)*s;
   this.particle(x+Math.cos(t)*r,y+Math.sin(t)*r,Math.cos(t)*k,Math.sin(t)*k-s*.64,s*rand(.085,.24),rand(.38,.9),'flame');
  }
 }
 heatAt(x,y,reach,power){
  for(let b of this.bodies){
   const o=b.art;if(o.kind==='cube'||o.kind==='gold'||o.fire)continue;
   const dx=Math.abs(b.position.x-x),dy=Math.abs(b.position.y-y);
   if(dx>o.s*.7+reach||dy>o.s*.7+reach)continue;
   if(Math.hypot(dx,dy)>o.s*.55+reach)continue;
   if(o.kind==='wood'&&!(o.wetUntil>this.t))o.fire=true;
   if(o.kind==='ice'||o.kind==='iron')o.input=Math.min(1,(o.input||0)+power*14);
   if(o.kind==='bomb')o.fuse=Math.min(o.fuse,.22);
  }
 }
 // Heat is normalised. Cap the energy per tick so a dense brush cannot
 // melt a block instantly. Heat exchanged at rest also works for sleeping pairs.
 transferHeat(){
  for(const pair of this.engine.pairs.list){
   if(!pair.isActive)continue;
   const a=pair.bodyA.art,b=pair.bodyB.art;
   const iron=a?.kind==='iron'?a:b,ice=iron===a?b:a;
   if(iron?.kind!=='iron'||ice?.kind!=='ice'||iron.heat<=0)continue;
   iron.coolant=1;
   ice.input=Math.min(1,(ice.input||0)+Math.min(1,iron.heat*2))
  }
 }
 temperature(b){
  const o=b.art,s=this.size,{x,y}=b.position;
  const input=o.input||0;
  o.input=0;
  if(o.kind==='iron'){
   const old=o.heat;
   const coolant=o.coolant||0;o.coolant=0;
   const loss=coolant?1.65*coolant:input?0:.048;
   o.heat=clamp(old+(input*.52-loss)*dt,0,1);
   if(o.heat>=.76)o.glowing=true;
   if(coolant&&old>.12&&this.t>=(o.steamAt||0)){
    o.steamAt=this.t+.065;
    for(let i=0;i<3;i++)this.particle(x+rand(-.48,.48)*s,y-s*.45,rand(-.6,.6)*s,rand(-2,-.8)*s,s*rand(.09,.2),rand(.4,.8),'steam')
   }
   if(o.heat<=.25){
    if(coolant&&o.glowing&&!this.cooling){this.cooling=true;this.notify('cooling')}
    o.glowing=false
   }
   return
  }
  // Heat in the ice drives a short melt after the flame moves on.
  o.heat=clamp(o.heat+dt*(input*6-1.25),0,1);
  if(!o.heat)return;
  const old=o.s,side=Math.max(0,old-s*dt*.36*o.heat);
  const gone=side<s*.2;
  const amount=gone?48:Math.floor(48*(1-(side/s)**2));
  for(let i=o.released||0;i<amount;i++){
   const a=b.angle+(i%4)*Math.PI/2,offset=rand(-.28,.28)*side;
   this.water.pour(x+Math.cos(a)*side*.55-Math.sin(a)*offset,
                   y+Math.sin(a)*side*.55+Math.cos(a)*offset,s,1)
  }
  o.released=amount;
  if(gone){this.remove(b);return}
  Body.scale(b,side/old,side/old);o.s=side;
  Sleeping.set(b,false);
 }
 // Shrinking a shape may separate a sleeping stack without collisionEnd.
 // Keep its entire chain of contacts awake while the support changes.
 wakeMeltingStacks(){
  const moving=new Set(this.bodies.filter(b=>b.label==='ice'&&b.art.heat>0));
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
  const {x,y}=b.position,s=this.size;this.remove(b);
  this.rings.push({x,y,t:0});this.water.splash(x,y,s);
  for(let a of this.bodies){
   let dx=a.position.x-x,dy=a.position.y-y,d=Math.hypot(dx,dy);
   if(d>s*4.8||a.isStatic)continue;
   let k=Math.pow(1-d/(s*4.8),1.25)*s*.39;
   Sleeping.set(a,false);
   Body.setVelocity(a,{x:a.velocity.x*.65+dx/(d||1)*k,y:a.velocity.y*.55+(dy/(d||1)-.55)*k});
   Body.setAngularVelocity(a,rand(-.19,.19));
   if(a.label==='glass'&&d<s*2.7)a.art.broken=true;
   if(a.label==='brick'){a.art.flight=null;if(d<2.8*s&&this.t>=a.art.ready)a.art.broken=true}
   if(a.art.kind==='bomb')a.art.fuse=Math.min(a.art.fuse,.07+d*.045/s);
  }
  for(let i=0;i<38;i++){
   const t=rand(0,6.283),v=rand(1,8)*s;
   this.particle(x,y,v*Math.sin(t),v*Math.cos(t),rand(.04,.18)*s,rand(.25,.78),i%4?'spark':'ash');
  }
  this.flame(x,y,12,.52);
 }
 tick(){
  if(this.paused)return;
  this.t+=dt;
  const s=this.size;
  this.pull();this.blow();
  this.integrate();
  for(const [spring,{other,ux,uy}] of this.launches){
   Sleeping.set(other,false);
   const v=clamp(Math.sqrt(2.5*s),s*.17,s*.36);
   Body.setVelocity(other,{x:ux*v+other.velocity.x*.12,y:uy*v+other.velocity.y*.12});
  }
  this.launches.clear();
  // Heat at the point of application reaches ice even as meltwater
  // extinguishes the travelling flame. Paused strokes wait for this tick.
  for(const p of this.particles){
   if(p.type!=='flame'||p.life!==p.total)continue;
   for(const b of this.bodies){
    if(b.label!=='ice'||b.art.input===1)continue;
    if(Math.hypot(p.x-b.position.x,p.y-b.position.y)<b.art.s*.6+p.r+s*.15)
     b.art.input=Math.min(1,(b.art.input||0)+.48)
   }
  }
  this.water.step(this);this.transferHeat();
  this.rings=this.rings.filter(p=>(p.t+=dt)<.39);
  for(let p of this.particles){
   p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;
   if(p.type==='flame'){
    p.vx*=.976;p.vy-=s*dt*2;this.heatAt(p.x,p.y,p.r*.86,.011);
   }else if(p.type==='air'){p.vx*=.98;p.vy*=.98}
   else if(p.type==='steam'){p.vy-=s*dt*.5}
   else p.vy+=s*dt*7;
  }
  this.particles=this.particles.filter(p=>p.life>0);
  for(let b of [...this.bodies]){
   const o=b.art,{x,y}=b.position;
   if(o.broken){if(o.kind==='brick')this.fracture(b);else this.shatter(b);continue}
   if(o.flight){
    o.flight.slow=b.speed<s*.025?o.flight.slow+1:0;
    if(o.flight.slow>5||b.isSleeping)o.flight=null
   }
   if(o.kind==='bomb'&&(o.fuse-=dt)<1e-8){this.explode(b);continue}
   if(o.fire){
    if((o.life-=dt)<=0){
     this.remove(b);for(let i=0;i<12;i++)this.particle(x,y,rand(-1,1)*s,rand(-2,0)*s,s*.07,.57,'ash');
     continue
    }
    if((o.smoke-=dt)<=0){this.flame(x+rand(-.34,.34)*s,y-.27*s,3);o.smoke=.045}
   }
   if(o.kind==='ice'||o.kind==='iron')this.temperature(b);
   if(b.speed>s*.38)Body.setSpeed(b,s*.38);
   this.contain(b)
  }
  this.wakeMeltingStacks();
  this.count=this.bodies.filter(b=>b.art.fire).length;
  if(this.count>=3&&!this.won){this.won=true;this.notify('fire')}
 }
}
if(typeof module!=='undefined')module.exports=Sandbox;else root.Sandbox=Sandbox;
})(globalThis,typeof require==='function'?require('./vendor/matter.min.js'):globalThis.Matter,typeof require==='function'?require('./water.js'):globalThis.Water);
