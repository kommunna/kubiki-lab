'use strict';
// Liquid parcels are independent of Matter's rigid-body limit. Velocities are
// measured per fixed simulation tick, including the impulses from wind.
(function(root){
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const Flip=typeof require==='function'?require('./flip.js'):root.Flip;
const {Body}=typeof require==='function'?require('./vendor/matter.min.js'):root.Matter;
const types=[null,'acid','ferro','honey','melt'];
function drop(x,y,vx,vy,fluid=null){
 return {x,y,vx,vy,fluid,freeX:0,freeY:0,absorbed:false}
}
class Water {
 constructor(){
  this.drops=[];
  this.flip=new Flip();this.motion=new Map();this.impacts=new Map();
  this.revision=0;this.first=new Int32Array(0);this.bins=[];
  this.next=new Int32Array(256);
 }
 clear(){this.motion.clear();this.impacts.clear();this.drops.length=0;this.bins.length=0;this.revision++}
 resize(dx,dy){this.revision++;for(const p of this.drops){p.x*=dx;p.y*=dy}}
 pour(x,y,s,count=6,fluid=null,fromIce=false){
  this.revision++;
  const step=this.spacing=s*.135;
  const cols=Math.ceil(Math.sqrt(count));
  for(let i=0;i<count;i++){
   const off=i%cols-(cols-1)/2;
   this.drops.push(drop(x+(off+Math.random()*.22)*step,
    y+(Math.floor(i/cols)-(cols-1)/2+Math.random()*.2)*step,
    off*.13+Math.random()-.5,Math.random()-.5,fluid));
   if(fromIce)this.drops.at(-1).fromIce=true
  }
 }
 // Inject one ordered cross-section per tick. Overlapping batches used
 // to repel each other immediately and spray sideways from the source.
 stream(x,y,s,g){
  this.revision++;
  const step=this.spacing=s*.135;
  const length=Math.hypot(g.x,g.y);
  const ax=length?g.x/length:0,ay=length?g.y/length:1;
  for(let i=-1;i<=1;i++){
   const off=i*step;
   this.drops.push(drop(x+ay*off,y-ax*off,ax*step,ay*step))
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
 // Keep checkpoints independent of the working grid. Store exact positions
 // and velocities, plus optional channels only for drops that need them.
 snapshot(){
  const length=this.drops.length,xyv=new Float64Array(4*length),type=new Uint8Array(length);
  let warm,portal,spikes,ice;
  for(let i=0;i<length;i++){
   const p=this.drops[i],j=i*4;
   xyv[j]=p.x;xyv[j+1]=p.y;xyv[j+2]=p.vx;xyv[j+3]=p.vy;
   if(p.fromIce)(ice??=new Uint8Array(length))[i]=1;
   if(p.fluid)type[i]=types.indexOf(p.fluid);
   if(p.warm!=null)(warm??=new Float64Array(length))[i]=p.warm;
   if(p.portalAt!=null)(portal??=new Float64Array(length))[i]=p.portalAt;
   if(p.spike){
    spikes??=new Float64Array(2*length);
    spikes[i*2]=p.spike;spikes[i*2+1]=p.dir
   }
  }
  return {length,xyv,type,warm,portal,spikes,ice,spacing:this.spacing}
 }
 restore({length,xyv,type,warm,portal,spikes,ice,spacing}){
  this.spacing=spacing;this.revision++;
  this.drops=new Array(length);
  for(let i=0;i<length;i++){
   const j=i*4,p=drop(xyv[j],xyv[j+1],xyv[j+2],xyv[j+3],types[type[i]]);
   if(ice?.[i])p.fromIce=true;
   if(warm?.[i])p.warm=warm[i];
   if(portal?.[i])p.portalAt=portal[i];
   if(spikes?.[2*i]){p.spike=spikes[2*i];p.dir=spikes[2*i+1]}
   this.drops[i]=p
  }
 }
 // Direct-address grid with one empty border and room for off-screen
 // injection. The linked lists reuse storage across all substeps.
 prepare(w,h,range){
  this.range=range;
  this.stride=Math.ceil(w/range)+6;this.rows=Math.ceil(h/range)+6;
  const cells=this.rows*this.stride;
  if(this.first.length<cells)this.first=new Int32Array(Math.ceil(cells*1.25));
  if(this.next.length<this.drops.length)this.next=new Int32Array(this.drops.length*2)
 }
 separate(step){
  const {drops,first,next,stride,rows,range}=this;
  first.fill(-1,0,rows*stride);
  const limit=range*range,rest=step*step;
  for(let i=0;i<drops.length;i++){
   const a=drops[i];
   const key=clamp(Math.floor(a.x/range)+3,1,stride-2)+clamp(Math.floor(a.y/range)+3,1,rows-2)*stride;
   for(let row=key-stride;row<=key+stride;row+=stride){
    for(let cell=row-1;cell<=row+1;cell++){
     // A paused brush can put thousands of drops at the very same point.
     // Bound work per cell during compression without deleting any drops.
     let budget=32;
     for(let j=first[cell];j>=0&&budget-- > 0;j=next[j]){
      const b=drops[j],dx=b.x-a.x,dy=b.y-a.y,d2=dx*dx+dy*dy;
      if(d2>=limit)continue;
      if(!a.absorbed&&!b.absorbed&&((a.fluid==='acid'&&(b.fluid==='ferro'||b.fluid==='honey'))||
         (b.fluid==='acid'&&(a.fluid==='ferro'||a.fluid==='honey')))){
       a.absorbed=b.absorbed=true;continue
      }
      if(d2<.000001){
       const offset=(i&1?1:-1)*step*.04;
       if(i&2){a.x+=offset;b.x-=offset}else{a.y+=offset;b.y-=offset}
       continue
      }
      if(d2>rest){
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
   next[i]=first[key];first[key]=i
  }
 }
 // Re-index after wall contacts and absorption. The separation lists above
 // contain earlier positions and no longer match the compacted array.
 indexContacts(){
  const {first,next,drops,range,stride,rows}=this;
  first.fill(-1,0,rows*stride);
  for(let i=drops.length-1;i>=0;i--){
   const p=drops[i],key=Math.floor(p.x/range)+3+(Math.floor(p.y/range)+3)*stride;
   next[i]=first[key];first[key]=i
  }
 }
 nearby(x,y,r,visit){
  if(!this.drops.length)return;
  const {first,next,drops,range,stride,rows}=this;
  const left=Math.max(0,Math.floor((x-r)/range)+3),right=Math.min(stride-1,Math.floor((x+r)/range)+3);
  const top=Math.max(0,Math.floor((y-r)/range)+3),bottom=Math.min(rows-1,Math.floor((y+r)/range)+3);
  for(let row=top;row<=bottom;row++)for(let col=left;col<=right;col++){
   for(let i=first[row*stride+col];i>=0;i=next[i]){
    const p=drops[i];
    if(!p.absorbed&&Math.abs(p.x-x)<=r&&Math.abs(p.y-y)<=r&&visit(p))return
   }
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
  let ax=co*nx-si*ny,ay=si*nx+co*ny,depth=target-d;
  // If pressure pushes a drop inside a rectangle at a sealed corner,
  // resolve along the nearest face that actually has room for the drop.
  if(!grain&&patch&&o.mesh.rects.length===1&&depth>r&&
     (p.x+ax*depth<r||p.x+ax*depth>sim.w-r||p.y+ay*depth<r||p.y+ay*depth>sim.h-r)){
   let best=Infinity;
   for(const [tx,ty,dist] of [[co,si,halfX-u+r],[-co,-si,halfX+u+r],
                             [-si,co,halfY-v+r],[si,-co,halfY+v+r]]){
    const px=p.x+tx*dist,py=p.y+ty*dist;
    if(dist>=best||px<r||px>sim.w-r||py<r||py>sim.h-r)continue;
    ax=tx;ay=ty;best=depth=dist
   }
  }
  p.x+=ax*depth;p.y+=ay*depth;
  const velocity=this.motion.get(b)||b.velocity;
  const relative=(p.vx-velocity.x+dy*b.angularVelocity)*ax+(p.vy-velocity.y-dx*b.angularVelocity)*ay;
  if(!grain&&!p.fluid&&!b.isStatic&&relative<0){
   const speed=velocity.x*ax+velocity.y*ay;
   if(speed>sim.size*.025){
    let hit=this.impacts.get(b);
    if(!hit){
     hit={x:0,y:0,n:0,velocity};this.impacts.set(b,hit)
    }
    hit.x+=p.x;hit.y+=p.y;hit.n++
   }
  }
  if(relative<0){p.vx-=relative*ax*1.015;p.vy-=relative*ay*1.015}
  if(grain){
   const slide=(p.vx-b.velocity.x)*ay-(p.vy-b.velocity.y)*ax;
   p.vx-=ay*slide*.23;p.vy+=ax*slide*.23;
   return true
  }
  if(p.fluid==='melt'&&p.warm>sim.t+1){
   if(o.kind==='wood'||o.kind==='coal')sim.shapes.warmFuel(b,{x:p.x-ax*r,y:p.y-ay*r},.16);
   else if(o.kind==='iron')sim.shapes.thermalContact(b,{x:p.x-ax*r,y:p.y-ay*r},.16);
   else o.input=Math.min(1,(o.input||0)+.16)
  }
  if(p.fluid)return;
  if(o.kind==='wood'||o.kind==='coal'){
   sim.shapes.wetFuel(sim,b,{x:p.x-ax*r,y:p.y-ay*r},p.fromIce)
  }else if(o.kind==='iron')sim.shapes.thermalContact(b,{x:p.x-ax*r,y:p.y-ay*r},1,true);
  else o.coolant=1
 }
 // Redirect displaced surface particles around the two shoulders of an
 // entering body. No water is created: the spray falls back into the pool.
 entryWaves(sim,step){
  for(const [b,hit] of this.impacts){
   const {velocity,n}=hit,speed=Math.hypot(velocity.x,velocity.y);
   const ux=velocity.x/speed,uy=velocity.y/speed;
   const o=b.art,entering=!(o.wakeUntil>sim.t);
   if(n>=2)o.wakeUntil=sim.t+.18;
   // Drag is proportional to the wetted front, and weaker for dense solids.
   if(!this.motion.has(b)&&!b.pocket&&!sim.lab.nails(b).length){
    const drag=Math.min(.17,n*.012*.001/Math.max(.0004,b.density));
    Body.setVelocity(b,{x:velocity.x*(1-drag),y:velocity.y*(1-drag)})
   }
   if(!entering||speed<step*.32||n<2)continue;
   const x=hit.x/n,y=hit.y/n;
   let left=Infinity,right=-Infinity;
   for(const v of b.vertices){
    const side=(v.x-x)*uy-(v.y-y)*ux;
    left=Math.min(left,side);right=Math.max(right,side)
   }
   const span=Math.max(step*2,right-left);
   const kick=Math.min(step*1.6,speed)*Math.min(1.3,Math.sqrt(span/sim.size));
   for(const sign of [-1,1]){
    const offset=(sign<0?left:right)+sign*step;
    const px=x+uy*offset,py=y-ux*offset;
    // Only launch spray at a free surface. A submerged body still pushes
    // the grid, but must not produce an extra splash when it changes speed.
    let covered=0;
    this.nearby(px-ux*step*3,py-uy*step*3,step*1.6,p=>{
     if(!p.fluid)covered++;
     return covered>=3
    });
    if(covered>=3)continue;
    const crest=[null,null,null],height=[Infinity,Infinity,Infinity];
    this.nearby(px,py,step*4,p=>{
     if(p.fluid)return;
     const dx=p.x-px,dy=p.y-py;
     const along=(dx*ux+dy*uy)/step,across=sign*(dx*uy-dy*ux)/step;
     if(across<-.85||along< -2||along>3.5)return;
     const pressure=Math.max(0,1-(across*across+along*along*.65)/13);
     const band=Math.floor(across+.7);
     if(band>=0&&band<3&&along<height[band]&&along<1){
      height[band]=along;crest[band]=p
     }
     const outward=kick*pressure*.4;
     const spray=kick*pressure*clamp(.65-along*.26,0,.85);
     p.vx+=uy*sign*outward-ux*spray;
     p.vy-=ux*sign*outward+uy*spray
    });
    // Fan out a few surface drops. Use the existing particles, so an
    // impact neither adds water nor removes any from the simulation.
    for(let i=0;i<crest.length;i++){
     const p=crest[i];if(!p)continue;
     const outward=sign*kick*(.26+i*.25);
     const lift=Math.min(step*1.45,kick*(1.17-.16*i));
     p.vx=uy*outward-ux*lift;p.vy=-ux*outward-uy*lift
    }
   }
  }
 }
 contain(p,w,h,r){
  if(p.x<r||p.x>w-r){p.x=clamp(p.x,r,w-r);p.vx*=-.1;p.vy*=.995}
  if(p.y<r||p.y>h-r){p.y=clamp(p.y,r,h-r);p.vy*=-.1;p.vx*=.995}
 }
 molten(sim,p){
  const q=drop(p.x,p.y,p.vx*.6,p.vy*.6,'melt');
  q.warm=sim.t+2.6;
  this.spacing=sim.size*.135;
  this.drops.push(q);this.revision++
 }
 // A connected pool cools together, so grains that melted a few ticks
 // apart do not become separate little bricks. The deadline is in sim time.
 vitrify(sim,step){
  const seen=new Set(),reach=step*1.48;
  for(const seed of this.drops){
   if(seed.fluid!=='melt'||seed.warm>sim.t||seen.has(seed))continue;
   seen.add(seed);
   const batch=[{p:seed}];
   let ready=true;
   for(const {p} of batch){
    if(p.warm>sim.t)ready=false;
    this.nearby(p.x,p.y,reach,q=>{
     if(q.fluid!=='melt'||seen.has(q)||(p.x-q.x)**2+(p.y-q.y)**2>reach*reach)return;
     seen.add(q);batch.push({p:q,parent:p})
    })
   }
   if(ready&&sim.shapes.castGlass(sim,batch))for(const {p} of batch)p.absorbed=true
  }
  let n=0;
  for(const p of this.drops)if(!p.absorbed)this.drops[n++]=p;
  this.drops.length=n;
  if(sim.grains.items.length)this.indexContacts()
 }
 step(sim){
  if(!this.drops.length)return;
  const {w,h,size:s,bodies}=sim,g=sim.engine.gravity;
  const step=this.spacing=s*.135,r=.46*step;
  const ax=g.x*.278,ay=g.y*.278;
  this.revision++;
  this.prepare(w,h,step*1.18);
  const bins=this.bins,stride=Math.ceil(w/s)+3,rows=Math.ceil(h/s)+3;
  for(const bin of bins)if(bin)bin.length=0;
  let solids=false;
  for(const b of bodies){
   if(b.isSensor)continue;
   solids=true;
   const {min,max}=b.bounds;
   for(let j=Math.max(-1,Math.floor((min.y-r)/s));j<=Math.min(rows-2,Math.floor((max.y+r)/s));j++){
    for(let i=Math.max(-1,Math.floor((min.x-r)/s));i<=Math.min(stride-2,Math.floor((max.x+r)/s));i++){
     const id=i+1+stride*(j+1);
     (bins[id]??=[]).push(b)
    }
   }
  }
  const maxSpeed=s*.29;
  this.impacts.clear();
  let volume=0,mixed=false,x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
  for(const p of this.drops){
   if(p.fluid){mixed=true;continue}
   volume++;
   x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);y0=Math.min(y0,p.y);y1=Math.max(y1,p.y)
  }
  // An overfilled source needs both spacing passes until it spreads out.
  const pool=volume>=96&&volume*step*step<2.5*(x1-x0+step)*(y1-y0+step);
  for(let k=0;k<2;k++){
   for(const p of this.drops){
    const visc=p.fluid==='melt' ? .62 : p.fluid==='honey'
     ? .62+.379*clamp(((p.warm||0)-sim.t)/2,0,1) : .999;
    p.vx=p.vx*visc+ax*.5;p.vy=p.vy*visc+ay*.5;
    if(p.vx*p.vx+p.vy*p.vy>maxSpeed*maxSpeed){
     const scale=maxSpeed/Math.hypot(p.vx,p.vy);
     p.vx*=scale;p.vy*=scale
    }
    p.x+=p.vx*.5;p.y+=p.vy*.5;
    p.freeX=p.x;p.freeY=p.y
   }
   // In a pool the pressure solve handles bulk compression. Keep a single
   // short-range spacing pass, and both passes for contacts between liquids.
   if(k||!pool||mixed)this.separate(step);
   let remaining=0;
   for(const p of this.drops){
    if(p.absorbed)continue;
    const feedback=pool&&!p.fluid ? .22 : .76;
    p.vx+=(p.x-p.freeX)*feedback;p.vy+=(p.y-p.freeY)*feedback;
    // Keep pressurised water inside the viewport before testing obstacles
    // so it cannot bypass a wall through a gap narrower than its radius.
    this.contain(p,w,h,r);
    const near=solids&&bins[Math.floor(p.x/s)+1+stride*(Math.floor(p.y/s)+1)];
    if(near)for(const b of near){
     if(p.x<b.bounds.min.x-r||p.x>b.bounds.max.x+r||p.y<b.bounds.min.y-r||p.y>b.bounds.max.y+r)continue;
     this.collide(p,b,r,sim);if(p.absorbed)break
    }
    if(near?.length)this.contain(p,w,h,r);
    if(!p.absorbed)this.drops[remaining++]=p
   }
   this.drops.length=remaining
  }
  if(pool)this.flip.solve(sim,this.drops,step,this.motion);
  let indexed=false;
  if(this.impacts.size){
   this.indexContacts();indexed=true;
   this.entryWaves(sim,step)
  }
  if(!indexed&&sim.grains.items.length){this.indexContacts();indexed=true}
  for(const f of sim.particles){
   if(f.type!=='flame')continue;
   if(!indexed){this.indexContacts();indexed=true}
   this.nearby(f.x,f.y,r+f.r,p=>{
    if(p.fluid){
     if(p.fluid==='melt')p.warm=sim.t+2.6;
     else if(p.heatedAt!==sim.t){
      p.heatedAt=sim.t;
      p.warm=Math.min(sim.t+2,Math.max(sim.t,p.warm||0)+.045)
     }
     return
    }
    f.type='steam';f.lastHeat=sim.t;f.vy=-s;f.vx*=.3;f.life=Math.min(f.life,.38);return true
   })
  }
  if(mixed&&this.drops.some(p=>p.fluid==='melt'&&p.warm<=sim.t)){
   if(!indexed)this.indexContacts();
   this.vitrify(sim,step)
  }
 }
}
if(typeof module!=='undefined')module.exports=Water;else root.Water=Water
})(globalThis);
