'use strict';
// Liquid parcels are independent of Matter's rigid-body limit. Velocities are
// measured per fixed simulation tick, including the impulses from wind.
(function(root){
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
class Water {
 constructor(){
  this.drops=[];
  this.grid=new Map();
  this.next=new Int32Array(256);
 }
 clear(){this.drops.length=0;this.grid.clear()}
 resize(dx,dy){for(const p of this.drops){p.x*=dx;p.y*=dy}}
 pour(x,y,s,count=6,fluid=null){
  const step=this.spacing=s*.135;
  const cols=Math.ceil(Math.sqrt(count));
  for(let i=0;i<count;i++){
   const off=i%cols-(cols-1)/2;
   this.drops.push({fluid,ttl:3,life:1.6,x:x+(off+Math.random()*.22)*step,
    y:y+(Math.floor(i/cols)-(cols-1)/2+Math.random()*.2)*step,
    vx:off*.13+Math.random()-.5,vy:Math.random()-.5})
  }
 }
 // Inject one ordered cross-section per tick. Overlapping batches used
 // to repel each other immediately and spray sideways from the source.
 stream(x,y,s,g){
  const step=this.spacing=s*.135;
  const length=Math.hypot(g.x,g.y);
  const ax=length?g.x/length:0,ay=length?g.y/length:1;
  for(let i=-1;i<=1;i++){
   const off=i*step;
   this.drops.push({x:x+ay*off,y:y-ax*off,vx:ax*step,vy:ay*step})
  }
 }
 splash(x,y,s){
  for(const p of this.drops){
   const dx=p.x-x,dy=p.y-y,d=Math.hypot(dx,dy);
   if(d<5*s){
    const j=(1-d/(5*s))*.31*s/(d||1);
    p.vx+=dx*j;p.vy+=dy*j-s*.04
   }
  }
 }
 // Hash neighbouring drops, then relax close pairs to maintain volume.
 separate(step,g){
  if(this.next.length<this.drops.length)this.next=new Int32Array(this.drops.length*2);
  const {drops,grid,next}=this;
  grid.clear();
  const stride=65536,range=step*1.18;
  for(let i=0;i<drops.length;i++){
   const a=drops[i],key=Math.floor(a.x/range)+Math.floor(a.y/range)*stride;
   for(let row=key-stride;row<=key+stride;row+=stride){
    for(let cell=row-1;cell<=row+1;cell++){
     for(let j=grid.get(cell)??-1;j>=0;j=next[j]){
      const b=drops[j],dx=b.x-a.x,dy=b.y-a.y,d2=dx*dx+dy*dy;
      if(d2>=range*range||d2<.000001)continue;
      if(!a.absorbed&&!b.absorbed&&((a.fluid==='acid'&&['ferro','honey'].includes(b.fluid))||
         (b.fluid==='acid'&&['ferro','honey'].includes(a.fluid)))){
       a.absorbed=b.absorbed=true;continue
      }
      if(d2>step*step){
       // A little surface tension and velocity sharing keep streams together.
       const k=(1-Math.sqrt(d2)/range)*.006;
       const ix=(dx+b.vx-a.vx)*k,iy=(dy+b.vy-a.vy)*k;
       a.vx+=ix;a.vy+=iy;b.vx-=ix;b.vy-=iy;
       continue
      }
      const q=.43*(step/Math.sqrt(d2)-1),sx=dx*q,sy=dy*q;
      a.x-=sx;a.y-=sy;b.x+=sx;b.y+=sy;
      const kx=(b.vx-a.vx)*.012,ky=(b.vy-a.vy)*.012;
      a.vx+=kx;a.vy+=ky;b.vx-=kx;b.vy-=ky
     }
    }
   }
   next[i]=grid.get(key)??-1;grid.set(key,i)
  }
 }
 collide(p,b,r,sim,grain=false){
  const {x,y}=b.position,o=b.art;
  const dx=p.x-x,dy=p.y-y;
  const co=Math.cos(b.angle),si=Math.sin(b.angle);
  const u=co*dx+si*dy,v=co*dy-si*dx;
  const halfX=o.s*o.width/2,halfY=o.s*o.height/2;
  const round=o.kind==='bomb'?Math.min(halfX,halfY):Math.min(halfY*.9,o.kind==='brick'||o.kind==='glass'?o.s*.09:o.s*.196);
  let nx=u-clamp(u,round-halfX,halfX-round),ny=v-clamp(v,round-halfY,halfY-round);
  let d=Math.hypot(nx,ny);
  const target=(o.kind==='bomb'?round*.89:round)+r;
  const patch=o.mesh&&sim.shapes.probe(b,u,v,r);
  if(o.mesh?!patch:d>=target)return;
  if(!grain&&sim.lab.touch(p,b)){p.absorbed=true;return}
  if(!grain&&!p.fluid&&o.kind==='sponge'&&o.water<o.capacity&&sim.t>=o.dryUntil){
   o.water++;p.absorbed=true;return
  }
  if(patch){nx=patch.nx;ny=patch.ny;d=target-patch.depth}
  else if(d>0){nx/=d;ny/=d}
  else if(halfX-Math.abs(u)<halfY-Math.abs(v)){nx=u<0?-1:1;d=round-halfX+Math.abs(u)}
  else{ny=v<0?-1:1;d=round-halfY+Math.abs(v)}
  const ax=co*nx-si*ny,ay=si*nx+co*ny;
  p.x+=ax*(target-d);p.y+=ay*(target-d);
  const relative=(p.vx-b.velocity.x)*ax+(p.vy-b.velocity.y)*ay;
  if(relative<0){p.vx-=relative*ax*1.015;p.vy-=relative*ay*1.015}
  if(grain){
   const slide=(p.vx-b.velocity.x)*ay-(p.vy-b.velocity.y)*ax;
   p.vx-=ay*slide*.23;p.vy+=ax*slide*.23;
   return true
  }
  if(p.fluid)return;
  if(o.kind==='iron')o.coolant=1;
  if(o.kind==='wood'||o.kind==='coal'){
   o.wetUntil=sim.t+1.25;
   if(o.fire){
    o.fire=false;o.charring=false;
    for(let i=0;i<5;i++)sim.particle(p.x,p.y,(Math.random()-.5)*o.s,-o.s,o.s*.11,.45,'steam')
   }
  }
 }
 step(sim){
  if(!this.drops.length)return;
  const {w,h,size:s,bodies}=sim,g=sim.engine.gravity;
  const step=this.spacing=s*.135,r=.46*step;
  const ax=g.x*.278,ay=g.y*.278;
  const bins=new Map(),stride=Math.ceil(w/s)+2;
  for(const b of bodies){
   if(b.isSensor)continue;
   const {min,max}=b.bounds;
   for(let j=Math.floor((min.y-r)/s);j<=Math.floor((max.y+r)/s);j++){
    for(let i=Math.floor((min.x-r)/s);i<=Math.floor((max.x+r)/s);i++){
     const id=i+stride*j;
     if(!bins.has(id))bins.set(id,[]);
     bins.get(id).push(b)
    }
   }
  }
  for(let k=0;k<2;k++){
   for(const p of this.drops){
    const visc=p.fluid==='honey'&&!(p.warm>sim.t)?.62:.999;
    p.vx=p.vx*visc+ax*.5;p.vy=p.vy*visc+ay*.5;
    const scale=Math.min(1,s*.29/(Math.hypot(p.vx,p.vy)||1));
    p.vx*=scale;p.vy*=scale;
    p.x+=p.vx*.5;p.y+=p.vy*.5;
    p.freeX=p.x;p.freeY=p.y
   }
   this.separate(step,g);
   for(const p of this.drops){
    if(p.absorbed)continue;
    p.vx+=(p.x-p.freeX)*.76;p.vy+=(p.y-p.freeY)*.76;
    const near=bins.get(Math.floor(p.x/s)+stride*Math.floor(p.y/s));
    if(near)for(const b of near){
     if(p.x<b.bounds.min.x-r||p.x>b.bounds.max.x+r||p.y<b.bounds.min.y-r||p.y>b.bounds.max.y+r)continue;
     this.collide(p,b,r,sim);if(p.absorbed)break
    }
    if(p.x<r||p.x>w-r){p.x=clamp(p.x,r,w-r);p.vx*=-.1;p.vy*=.995}
    if(p.y<r||p.y>h-r){p.y=clamp(p.y,r,h-r);p.vy*=-.1;p.vx*=.995}
   }
   let remaining=0;
   for(const p of this.drops)if(!p.absorbed)this.drops[remaining++]=p;
   this.drops.length=remaining
  }
  // Suppress flame particles inside the liquid before they can reignite wood.
  for(const f of sim.particles){
   if(f.type!=='flame')continue;
   for(const p of this.drops){
    if(Math.abs(p.x-f.x)>r+f.r||Math.abs(p.y-f.y)>r+f.r)continue;
    if(p.fluid==='honey'){p.warm=sim.t+2;continue}
    if(p.fluid)continue;
    f.type='steam';f.vy=-s;f.vx*=.3;f.life=Math.min(f.life,.38);break
   }
  }
 }
}
if(typeof module!=='undefined')module.exports=Water;else root.Water=Water
})(globalThis);
