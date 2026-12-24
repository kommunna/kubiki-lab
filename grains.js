'use strict';
// Dry grains have persistent contacts and friction, unlike the water surface.
// Positions and velocities share the sandbox coordinates and fixed tick.
(function(root){
const clamp=(v,l,h)=>Math.max(l,Math.min(v,h));
const stride=65536;
const key=(x,y,s)=>Math.floor(x/s)+stride*Math.floor(y/s);
class Grains{
 constructor(){this.items=[];this.grid=new Map()}
 clear(){this.items.length=0;this.grid.clear()}
 put(sim,kind,x,y,vx=0,vy=0){
  const r=sim.size*(kind==='ash'?.039:.053)*(.87+Math.random()*.24);
  const p={kind,r,x:clamp(x,r,sim.w-r),y:clamp(y,r,sim.h-r),vx,vy,
   shade:Math.floor(Math.random()*4),wetUntil:0,fuse:Infinity};
  this.items.push(p);return p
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
   this.put(sim,'ash',b.position.x+x,b.position.y+y,b.velocity.x*.6+x*.035,b.velocity.y*.6+y*.035)
  }
 }
 blast(sim,x,y,reach,airborne){
  const s=sim.size;
  for(const p of this.items){
   const dx=p.x-x,dy=p.y-y,d=Math.hypot(dx,dy);
   if(d>reach||p.spent)continue;
   if(p.kind==='powder'&&p.wetUntil<=sim.t){
    const delay=.044+.049*d/s;
    if(p.fuse>delay){p.fuse=delay;p.houston=airborne}
   }else{
    const k=(1-d/reach)*s*.18/(d||1);
    p.vx+=dx*k;p.vy+=dy*k
   }
  }
 }
 separate(step){
  const grid=this.grid;
  grid.clear();
  for(const p of this.items){
   const id=key(p.x,p.y,step);
   for(let row=id-stride;row<=id+stride;row+=stride){
    for(let i=row-1;i<=row+1;i++){
     for(let q=grid.get(i);q;q=q.next){
      const dx=q.x-p.x,dy=q.y-p.y,r=p.r+q.r;
      const d2=dx*dx+dy*dy;
      if(d2>=r*r){
       if(p.kind==='sand'&&q.kind==='sand'&&p.wetUntil>this.time&&q.wetUntil>this.time&&d2<r*r*1.35){
        const pull=(1-r/Math.sqrt(d2))*.26;
        p.vx+=dx*pull;p.vy+=dy*pull;q.vx-=dx*pull;q.vy-=dy*pull
       }
       continue
      }
      const d=Math.sqrt(d2),nx=d?dx/d:1,ny=d?dy/d:0;
      const offset=(r-d)*.48;
      p.x-=nx*offset;p.y-=ny*offset;q.x+=nx*offset;q.y+=ny*offset;
      const vx=q.vx-p.vx,vy=q.vy-p.vy;
      const normal=Math.min(0,nx*vx+ny*vy)*.52;
      const friction=(ny*vx-nx*vy)*.18;
      const ix=normal*nx+friction*ny,iy=normal*ny-friction*nx;
      p.vx+=ix;p.vy+=iy;q.vx-=ix;q.vy-=iy
     }
    }
   }
   p.next=grid.get(id);grid.set(id,p)
  }
 }
 step(sim){
  if(!this.items.length)return;
  const {size:s,w,h,bodies,water,t}=sim,g=sim.engine.gravity;
  // Bucket the heat sources, drops and obstacles once for both substeps.
  const bins=new Map();
  function index(obj,x0,y0,x1,y1){
   for(let j=Math.floor(y0/s);j<=Math.floor(y1/s);j++){
    for(let i=Math.floor(x0/s);i<=Math.floor(x1/s);i++){
     const id=i+stride*j;
     if(!bins.has(id))bins.set(id,[]);
     bins.get(id).push(obj)
    }
   }
  }
  const pad=s*.065;
  for(const b of bodies){
   if(b.isSensor)continue;
   const {min,max}=b.bounds;
   index(b,min.x-pad,min.y-pad,max.x+pad,max.y+pad)
  }
  for(const f of sim.particles)if(f.type==='flame'){
   const r=f.r+pad;index(f,f.x-r,f.y-r,f.x+r,f.y+r)
  }
  for(const p of water.drops){
   if(p.fluid&&p.fluid!=='acid')continue;
   const r=s*.13;index(p,p.x-r,p.y-r,p.x+r,p.y+r)
  }
  const magnets=bodies.filter(b=>b.art.active!==false&&b.art.targets?.has('powder'));
  for(let k=0;k<2;k++){
   for(const p of this.items){
    if(p.kind==='powder')for(const m of magnets){
     const x=m.position.x-p.x,y=m.position.y-p.y,d=Math.hypot(x,y);
     if(d>s*.5&&d<s*m.art.radius){
      const pull=s*.011*(1-d/(s*m.art.radius))/d;
      p.vx+=x*pull;p.vy+=y*pull
     }
    }
    const drag=p.kind==='ash'?.974:p.kind==='snow'?.944:p.kind==='sand'&&p.wetUntil>t?.72:.995;
    p.vx=clamp(p.vx*drag+.139*g.x,-.19*s,.19*s);
    p.vy=clamp(p.vy*drag+.139*g.y,-.19*s,.19*s);
    p.x+=p.vx*.5;p.y+=p.vy*.5
   }
   this.time=t;this.separate(s*.14);
   for(const p of this.items){
    const near=bins.get(key(p.x,p.y,s));
    if(near)for(const obj of near){
     if(obj.art){
      if(water.collide(p,obj,p.r,sim,true)){
       if(obj.label==='iron'&&obj.art.heat>.75)p.hot=true;
       if(p.kind==='snow'&&obj.speed>s*.03)p.compact=true
      }
     }else if(obj.fluid==='acid'){
      if(!obj.absorbed&&!p.spent&&Math.hypot(p.x-obj.x,p.y-obj.y)<p.r+s*.08){
       p.spent=obj.absorbed=true;break
      }
     }else if(!obj.absorbed){
      const d2=(p.x-obj.x)**2+(p.y-obj.y)**2;
      if(obj.type==='flame'){
       if(d2<(obj.r+p.r)**2)p.hot=true
      }else if(d2<(s*.068+p.r)**2){
       if(p.kind==='ash'&&p.wetUntil<=t)obj.absorbed=true;
       p.wetUntil=t+3;p.fuse=Infinity;p.houston=false
      }
     }
    }
    const r=p.r;
    if(p.x<r||p.x>w-r){p.x=clamp(p.x,r,w-r);p.vy*=1-Math.min(.25,Math.abs(p.vx)*1.6);p.vx=0}
    if(p.y<r||p.y>h-r){p.y=clamp(p.y,r,h-r);p.vx*=1-Math.min(.25,Math.abs(p.vy)*1.6);p.vy=0}
   }
  }
  if(water.drops.some(d=>d.absorbed))water.drops=water.drops.filter(d=>!d.absorbed);
  let spent=this.items.some(p=>p.spent);
  for(const p of this.items){
   if(p.kind!=='powder'||p.spent)continue;
   if(p.hot&&p.wetUntil<=t)p.fuse=Math.min(p.fuse,.115);
   p.hot=false;
   if((p.fuse-=1/60)>0)continue;
   // A compact pile flashes together. Neighbouring piles ignite in sequence.
   spent=true;
   let fromBomb=false;
   for(const q of this.items){
    if(q.kind!=='powder'||q.spent||q.wetUntil>t)continue;
    if((p.x-q.x)**2+(p.y-q.y)**2>(s*.74)**2)continue;
    q.spent=true;fromBomb=fromBomb||q.houston
   }
   if(fromBomb)sim.awardHouston();
   sim.blast(p.x,p.y,true,false)
  }
  if(spent)this.items=this.items.filter(p=>!p.spent);
  this.grid.clear();
  for(const p of this.items)p.next=null
 }
}
if(typeof module!=='undefined')module.exports=Grains;else root.Grains=Grains
})(globalThis);
