
'use strict';
// Granular materials have persistent contacts and friction, unlike the water surface.
// Positions and velocities share the sandbox coordinates and fixed tick.
(function(root){
const clamp=(v,l,h)=>Math.max(l,Math.min(v,h));
const {Body}=typeof require==='function'?require('./bodies.js'):root.RigidBodies;
const softness={sand:1,powder:1.13,snow:1.32,ash:1.26};
class Grains{
 constructor(){
  this.idle=false;this.items=[];this.first=new Int32Array(0);this.next=new Int32Array(0);
  this.lastPress=new WeakMap();this.tracks=new WeakMap()
 }
 clear(){this.idle=false;this.calm=0;this.list=null;this.items.length=0;this.tracks=new WeakMap()}
 put(sim,kind,x,y,vx=0,vy=0){
  const r=sim.size*(kind==='ash'?.050:.053)*(.87+Math.random()*.24);
  const p={kind,r,x:clamp(x,r,sim.w-r),y:clamp(y,r,sim.h-r),vx,vy,
   shade:Math.floor(Math.random()*4),wetUntil:0,fuse:Infinity,hot:false,spent:false,houston:false,compact:false,heat:0,rest:false,support:0,slip:0};
  this.idle=false;this.items.push(p);return p
 }
 pour(sim,x,y,count=15,kind='powder'){
  const s=sim.size,cols=Math.min(5,count);
  let first;
  for(let i=0;i<count;i++){
   const u=i%cols-(cols-1)/2,v=Math.floor(i/cols)-(Math.ceil(count/cols)-1)/2;
   const p=this.put(sim,kind,x+(u+Math.random()*.18)*s*.112,
    y+(v+Math.random()*.18)*s*.112,u*s*.0012,0);
   if(!first)first=p
  }
  return first
 }
 shed(sim,b,count){
  const o=b.art,a=b.angle;
  for(let i=0;i<count;i++){
   const side=Math.random()<.5?-1:1;
   const u=side*o.width*o.s*.56,v=(Math.random()-.5)*o.s*.83;
   const x=u*Math.cos(a)-v*Math.sin(a),y=u*Math.sin(a)+v*Math.cos(a);
   this.put(sim,'ash',b.position.x+x,b.position.y+y,b.velocity.x*.6+x*.035,b.velocity.y*.6+y*.035).coalAsh=b.label==='coal'
  }
 }
 // Lazily bucket final positions only on ticks with local transformations
 // or ignition. The same index serves all secondary flashes of a chain.
 neighbourhood(sim,scratch=null){
  const step=sim.size,cols=Math.ceil(sim.w/step)+2,rows=Math.ceil(sim.h/step)+2;
  const list=this.items;
  // Only short-lived, synchronous environment queries share storage.
  // Editor and phase-transition callers may retain their own closures.
  const store=scratch||{};
  if(!(store.first?.length>=cols*rows))store.first=new Int32Array(cols*rows);
  else store.first.fill(0,0,cols*rows);
  if(!(store.next?.length>=list.length))store.next=new Int32Array(list.length*2);
  const {first,next}=store;
  for(let i=list.length-1;i>=0;i--){
   const p=list[i],k=Math.floor(p.x/step)+1+(Math.floor(p.y/step)+1)*cols;
   next[i]=first[k];first[k]=i+1
  }
  return (x,y,r,visit)=>{
   const left=Math.max(0,Math.floor((x-r)/step)+1),right=Math.min(cols-1,Math.floor((x+r)/step)+1);
   const top=Math.max(0,Math.floor((y-r)/step)+1),bottom=Math.min(rows-1,Math.floor((y+r)/step)+1);
   for(let j=top;j<=bottom;j++)for(let k=j*cols+left;k<=j*cols+right;k++){
    for(let i=first[k]-1;i>=0;i=next[i]-1){
     const q=list[i],dx=q.x-x,dy=q.y-y,d2=dx*dx+dy*dy;
     if(!q.spent&&d2<=r*r&&visit(q,dx,dy,d2))return
    }
   }
  }
 }
 prepare(w,h,step){
  const cols=this.cols=Math.ceil(w/step)+6,rows=this.rows=Math.ceil(h/step)+6;
  if(this.first.length<cols*rows)this.first=new Int32Array(Math.ceil(cols*rows*1.25));
  if(this.next.length<this.items.length)this.next=new Int32Array(this.items.length*2)
 }
 press(sim,b,p,speed){
  if(p.kind!=='snow'||speed<=sim.size*.16||sim.t-(this.lastPress.get(b)??-1)<.35)return;
  p.compact=true;this.lastPress.set(b,sim.t)
 }
}
root.Grains=Grains;
})(globalThis);
