'use strict';
(function(root,M){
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
  this.resize(w,h,size);
 }
 add(kind,x,y,color=0,rotation=0){
  if(this.bodies.length>=300)return null;
  let s=this.size;
  x=clamp(x,s*.5,this.w-s*.5); y=clamp(y,s*.5,this.h-s*.5);
  const opt={label:kind,friction:kind==='ice'?.025:.51,frictionStatic:kind==='ice'?.07:.8,restitution:kind==='bomb'?.36:.18,frictionAir:.012,density:kind==='wood'?.0007:.001};
  const b=kind==='bomb'?Bodies.circle(x,y,s*.445,opt):Bodies.rectangle(x,y,s,s,{...opt,chamfer:{radius:s*.196,quality:4}});
  b.art={kind,s,color,fuse:3,life:4.7,fire:false,heat:0,smoke:0};
  Body.setAngle(b,rotation);
  Composite.add(this.engine.world,b);this.bodies.push(b);return b;
 }
 remove(b){
  for(const key of ['grab','finalSweep']){
   if(!this[key])continue;
   this[key].parts=this[key].parts.filter(part=>part.b!==b);
   if(!this[key].parts.length)this[key]=null
  }
  Composite.remove(this.engine.world,b);let i=this.bodies.indexOf(b);if(i>=0)this.bodies.splice(i,1);
 }
 clear(){
  this.grab=this.finalSweep=null;for(let b of this.bodies)Composite.remove(this.engine.world,b);
  this.bodies.length=this.particles.length=this.rings.length=0;this.count=0;
 }
 setWalls(w,h){
  for(const a of this.walls)Composite.remove(this.engine.world,a);
  const wall=(x,y,w,h)=>Bodies.rectangle(x,y,w,h,{isStatic:true,friction:.62});
  this.walls=[wall(w/2,h+100,w+400,200),wall(w/2,-100,w+400,200),wall(-100,h/2,200,h),wall(w+100,h/2,200,h)];
  Composite.add(this.engine.world,this.walls);
 }
 resize(w,h,size){
  this.setWalls(w,h);
  for(const b of this.bodies){
   const f=size/this.size,p=b.position;
   Body.scale(b,f,f);b.art.s*=f;
   Body.setPosition(b,{x:clamp(p.x*w/this.w,size/2,w-size/2),y:clamp(h-(this.h-p.y)*f,size/2,h-size/2)});
   Sleeping.set(b,false);
  }
  this.w=w;this.h=h;this.size=size;
 }
 pick(p){return Query.point(this.bodies,p).at(-1)}
 // Enlarge the playable area without changing the existing scene or its momentum.
 expand(w,h){
  const dx=(w-this.w)/2,dy=h-this.h;
  if(!dx&&!dy)return;
  this.setWalls(w,h);
  for(const b of this.bodies)Body.translate(b,{x:dx,y:dy});
  for(const arr of [this.particles,this.rings])for(const p of arr){p.x+=dx;p.y+=dy}
  if(this.finalSweep){
   const g=this.finalSweep;g.x+=dx;g.fromX+=dx;g.y+=dy;g.fromY+=dy
  }
  this.w=w;this.h=h;
 }
 gravity(force,angle){
  const rad=angle*Math.PI/180;
  this.engine.gravity.x=-Math.sin(rad)*force/10;
  this.engine.gravity.y=Math.cos(rad)*force/10;
  for(const b of this.bodies)Sleeping.set(b,false)
 }
 hold(b,p,group=[b],time){
  this.release();
  this.finalSweep=null;
  const parts=Array.from(group,b=>{
   Sleeping.set(b,false);
   Body.setAngularVelocity(b,0);
   Body.setVelocity(b,{x:0,y:0});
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
   if(o.kind==='wood')o.fire=true;
   if(o.kind==='ice')o.heat=Math.min(1,o.heat+power);
   if(o.kind==='bomb')o.fuse=Math.min(o.fuse,.22);
  }
 }
 explode(b){
  const {x,y}=b.position,s=this.size;this.remove(b);
  this.rings.push({x,y,t:0});
  for(let a of this.bodies){
   let dx=a.position.x-x,dy=a.position.y-y,d=Math.hypot(dx,dy);
   if(d>s*4.8||a.isStatic)continue;
   let k=Math.pow(1-d/(s*4.8),1.25)*s*.39;
   Sleeping.set(a,false);
   Body.setVelocity(a,{x:a.velocity.x*.65+dx/(d||1)*k,y:a.velocity.y*.55+(dy/(d||1)-.55)*k});
   Body.setAngularVelocity(a,rand(-.19,.19));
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
  this.integrate();
  this.rings=this.rings.filter(p=>(p.t+=dt)<.39);
  for(let p of this.particles){
   p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;
   if(p.type==='flame'){
    p.vx*=.976;p.vy-=s*dt*2;this.heatAt(p.x,p.y,p.r*.86,.011);
   }else if(p.type==='steam'){p.vy-=s*dt*.5}
   else p.vy+=s*dt*7;
  }
  this.particles=this.particles.filter(p=>p.life>0);
  for(let b of [...this.bodies]){
   const o=b.art,{x,y}=b.position;
   if(o.kind==='bomb'&&(o.fuse-=dt)<=0){this.explode(b);continue}
   if(o.fire){
    if((o.life-=dt)<=0){
     this.remove(b);for(let i=0;i<12;i++)this.particle(x,y,rand(-1,1)*s,rand(-2,0)*s,s*.07,.57,'ash');
     continue
    }
    if((o.smoke-=dt)<=0){this.flame(x+rand(-.34,.34)*s,y-.27*s,3);o.smoke=.045}
   }
   if(o.heat>=1&&!b.isStatic){
    this.remove(b);for(let i=0;i<14;i++)this.particle(x+rand(-.47,.47)*s,y,rand(-.5,.5)*s,rand(-1.6,-.6)*s,s*rand(.08,.27),rand(.32,.83),'steam');
    continue;
   }
   if(b.speed>s*.38)Body.setSpeed(b,s*.38);
   if(x<0||x>this.w||y>this.h||y<0)Body.setPosition(b,{x:clamp(x,s*.5,this.w-s*.5),y:clamp(y,s*.5,this.h-s*.5)});
  }
  this.count=this.bodies.filter(b=>b.art.fire).length;
  if(this.count>=3&&!this.won){this.won=true;this.notify()}
 }
}
if(typeof module!=='undefined')module.exports=Sandbox;else root.Sandbox=Sandbox;
})(globalThis,typeof require==='function'?require('./vendor/matter.min.js'):globalThis.Matter);
