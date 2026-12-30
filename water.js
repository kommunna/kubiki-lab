'use strict';
// Liquid parcels are independent of Matter's rigid-body limit. Velocities are
// measured per fixed simulation tick, including the impulses from wind.
(function(root){
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const Flip=typeof require==='function'?require('./flip.js'):root.Flip;
const {Body}=typeof require==='function'?require('./bodies.js'):root.RigidBodies;
// Minimum contact ticks per patch. Tuned for the sandbox materials.
const resistance={sponge:8,jelly:9,slime:10,mud:10,soil:12,ice:13,wood:15,coal:18,
 cube:20,plastic:22,rubber:25,brick:28,stone:37,iron:43};
// Game balance, in units of acid activity per active contact tick (60 Hz).
// A fresh drop can always finish a first reaction on every eligible material.
const capacity=1200;
const cost={ash:8,sponge:9,honey:10,jelly:10,slime:11,mud:11,soil:12,powder:12,
 ice:13,wood:14,coal:15,sand:16,cube:17,plastic:18,rubber:20,ferro:20,
 brick:22,stone:24,iron:25};
const types=[null,'acid','ferro','honey','melt'];
// Relative to water. Viscosity controls exchange between neighbours
// and tangential drag at walls, never resistance to free fall.
const media={
 water:{density:1,   viscosity:0,   tension:1},
 acid: {density:1.08,viscosity:0,   tension:1},
 ferro:{density:1.25,viscosity:.08, tension:1.12},
 honey:{density:1.38,viscosity:.92, tension:1.4},
 melt: {density:1.85,viscosity:.98, tension:1.55}
};
function medium(kind){return kind?media[kind]:media.water}
function drop(x,y,vx,vy,fluid=null){
 if(fluid==='water')fluid=null;
 const {density,viscosity:visc,tension}=medium(fluid);
 // Keep one particle layout even after mixing, heating and magnetism.
 // Snapshots still allocate optional arrays only for active properties.
 return {x,y,vx,vy,fluid,density,visc,tension,drift:0,freeX:0,freeY:0,absorbed:false,
  activity:fluid==='acid'?capacity:0,reactedAt:-1,etchTicks:0,touched:-1,
  warm:null,heatedAt:-1,spike:0,dir:0,fromIce:false,portalAt:null}
}
class Water {
 constructor(){
  this.drops=[];this.resetReaction();
  this.flip=new Flip();this.motion=new Map();this.impacts=new Map();
  this.revision=0;this.first=new Int32Array(0);this.bins=[];
  this.next=new Int32Array(256);
 }
 density(fluid){return medium(fluid).density}
 resetReaction(){
  this.reactingUntil=this.nextMist=this.nextPop=0;
  this.bubbles=[];this.nextBubble=this.nextContact=0;
  this.tints=new Map();
  this.contacts=new Set();this.acidFrame=-1;
  this.exposure=new WeakMap();this.fumes=[]
 }
 clear(){this.resetReaction();this.motion.clear();this.impacts.clear();this.drops.length=0;this.bins.length=0;this.revision++;
  this.first=new Int32Array(0);this.next=new Int32Array(256);this.flip=new Flip();
  this.contacts.clear();this.exposure=new WeakMap()
 }
 resize(dx,dy){this.revision++;this.fumes.length=this.bubbles.length=0;this.tints.clear();for(const p of this.drops){p.x*=dx;p.y*=dy}}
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
 stream(x,y,s,g,fluid=null){
  this.revision++;
  const step=this.spacing=s*.135;
  const length=Math.hypot(g.x,g.y);
  const ax=length?g.x/length:0,ay=length?g.y/length:1;
  for(let i=-1;i<=1;i++){
   const off=i*step;
   this.drops.push(drop(x+ay*off,y-ax*off,ax*step,ay*step,fluid))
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
  let warm,portal,spikes,ice,reaction,activity,remaining;
  for(let i=0;i<length;i++){
   const p=this.drops[i],j=i*4;
   xyv[j]=p.x;xyv[j+1]=p.y;xyv[j+2]=p.vx;xyv[j+3]=p.vy;
   if(p.remaining!=null)(remaining??=[]).push([i,p.remaining]);
   if(p.fluid==='acid'&&p.activity<capacity)(activity??=[]).push([i,p.activity]);
   if(p.etchTicks)(reaction??=[]).push([i,p.etchTicks,p.touched]);
   if(p.fromIce)(ice??=new Uint8Array(length))[i]=1;
   if(p.fluid)type[i]=types.indexOf(p.fluid);
   if(p.warm!=null)(warm??=new Float64Array(length))[i]=p.warm;
   if(p.portalAt!=null)(portal??=new Float64Array(length))[i]=p.portalAt;
   if(p.spike){
    spikes??=new Float64Array(2*length);
    spikes[i*2]=p.spike;spikes[i*2+1]=p.dir
   }
  }
  return {length,xyv,type,warm,portal,spikes,ice,activity,remaining,tints:Array.from(this.tints,([id,m])=>[id,{...m}]),reaction,spacing:this.spacing}
 }
 restore({length,xyv,type,warm,portal,spikes,ice,activity,remaining,tints,reaction,spacing}){
  this.resetReaction();this.spacing=spacing;this.revision++;
  this.drops=new Array(length);
  for(let i=0;i<length;i++){
   const j=i*4,p=drop(xyv[j],xyv[j+1],xyv[j+2],xyv[j+3],types[type[i]]);
   if(ice?.[i])p.fromIce=true;
   if(warm?.[i])p.warm=warm[i];
   if(portal?.[i])p.portalAt=portal[i];
   if(spikes?.[2*i]){p.spike=spikes[2*i];p.dir=spikes[2*i+1]}
   this.drops[i]=p
  }
  if(remaining)for(const [i,left] of remaining)this.drops[i].remaining=left;
  if(activity)for(const [i,amount] of activity)this.drops[i].activity=amount;
  if(tints)for(const [id,m] of tints)this.tints.set(id,{...m});
  if(reaction)for(const [i,n,t] of reaction)Object.assign(this.drops[i],{etchTicks:n,touched:t});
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
 separate(step,sim,reactive=true,thick=true,margin=0){
  const {drops,first,next,stride,rows,range}=this;
  first.fill(-1,0,rows*stride);
  const g=margin?sim.engine.gravity:null;
  const limit=range*range,rest=step*step;
  for(let i=0;i<drops.length;i++){
   const a=drops[i];
   // Keep the current parcel in registers. Neighbours are earlier,
   // distinct entries and must still see every correction in order.
   let x=a.x,y=a.y,vx=a.vx,vy=a.vy;
   const key=clamp(Math.floor(x/range)+3,1,stride-2)+clamp(Math.floor(y/range)+3,1,rows-2)*stride;
   for(let row=key-stride;row<=key+stride;row+=stride){
    for(let cell=row-1;cell<=row+1;cell++){
     // A paused brush can put thousands of drops at the very same point.
     // Bound work per cell during compression without deleting any drops.
     let budget=32;
     for(let j=first[cell];j>=0&&budget-- > 0;j=next[j]){
      const b=drops[j],dx=b.x-x,dy=b.y-y,d2=dx*dx+dy*dy;
      if(d2>=limit)continue;
      if(reactive&&!a.absorbed&&!b.absorbed&&((a.fluid==='acid'&&(b.fluid==='ferro'||b.fluid==='honey'))||
         (b.fluid==='acid'&&(a.fluid==='ferro'||a.fluid==='honey')))){
       const liquid=a.fluid==='acid'?b:a,acid=liquid===b?a:b;
       if(sim&&liquid.touched!==sim.t){
        liquid.etchTicks=sim.t-liquid.touched<.12?liquid.etchTicks+1:1;
        liquid.touched=sim.t;
        this.spend(acid,liquid.fluid,sim.t);
        if(liquid.etchTicks>=(liquid.fluid==='ferro'?22:12)){
         liquid.absorbed=true;this.stain(sim,acid===a?{x,y}:acid,liquid.fluid);continue
        }
       }
      }
      // Exchange equal and opposite impulses only between touching
      // parcels. A heavy parcel above or beside a light one can sink.
      // Once the pair is vertically ordered, stop driving the interface.
      if(margin&&a.density!==b.density&&!a.absorbed&&!b.absorbed){
       const diff=a.density-b.density;
       const along=g.x*dx+g.y*dy;
       if(diff>0?along>-margin:along<margin){
        let amount=diff/(.25+Math.abs(diff));
        // Cap both accumulated impulses together, preserving their sum.
        amount=clamp(amount,Math.max(-1-a.drift,b.drift-1),Math.min(1-a.drift,b.drift+1));
        a.drift+=amount;b.drift-=amount
       }
      }
      if(d2<.000001){
       const offset=(i&1?1:-1)*step*.04;
       if(i&2){x+=offset;b.x-=offset}else{y+=offset;b.y-=offset}
       continue
      }
      if(d2>rest){
       // A little surface tension and velocity sharing keep streams together.
       const k=(1-Math.sqrt(d2)/range)*.006;
       const tension=thick?(a.tension+b.tension)*.5:1;
       const ix=(dx*tension+b.vx-vx)*k,iy=(dy*tension+b.vy-vy)*k;
       vx+=ix;vy+=iy;b.vx-=ix;b.vy-=iy;
       continue
      }
      const q=.43*(step/Math.sqrt(d2)-1),sx=dx*q,sy=dy*q;
      x-=sx;y-=sy;b.x+=sx;b.y+=sy;
      // Keep viscosity inside each phase but let unlike layers slide.
      const coupling=thick&&a.fluid===b.fluid ? .012+(a.visc+b.visc)*.132 : .012;
      const kx=(b.vx-vx)*coupling,ky=(b.vy-vy)*coupling;
      vx+=kx;vy+=ky;b.vx-=kx;b.vy-=ky
     }
    }
   }
   a.x=x;a.y=y;a.vx=vx;a.vy=vy;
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

 collide(p,b,r,sim,grain=false,reach=r){
  const {x,y}=b.position,o=b.art;
  const dx=p.x-x,dy=p.y-y;
  const co=Math.cos(b.angle),si=Math.sin(b.angle);
  const u=co*dx+si*dy,v=co*dy-si*dx;
  const patch=o.mesh&&sim.shapes.probe(b,u,v,reach);
  if(o.mesh&&!patch)return;
  const halfX=o.s*o.width/2,halfY=o.s*o.height/2;
  const round=o.kind==='bomb'?Math.min(halfX,halfY):Math.min(halfY*.9,o.kind==='brick'||o.kind==='glass'?o.s*.09:o.s*.196);
  let nx=u-clamp(u,round-halfX,halfX-round),ny=v-clamp(v,round-halfY,halfY-round);
  let d=patch?0:Math.hypot(nx,ny);
  const target=(o.kind==='bomb'?round*.89:round)+r;
  if(!patch&&d>=target+(reach-r))return;
  if(!grain&&sim.lab.touch(p,b)){p.absorbed=true;return}
  if(!grain&&!p.fluid&&o.kind==='sponge'&&o.water<o.capacity&&sim.t>=o.dryUntil){
   o.water++;p.absorbed=true;return
  }
  if(patch){nx=patch.nx;ny=patch.ny;d=target+(reach-r)-patch.depth}
  else if(d>0){nx/=d;ny/=d}
  else if(halfX-Math.abs(u)<halfY-Math.abs(v)){nx=u<0?-1:1;d=round-halfX+Math.abs(u)}
  else{ny=v<0?-1:1;d=round-halfY+Math.abs(v)}
  let ax=co*nx-si*ny,ay=si*nx+co*ny,depth=target-d;
  // The rendered liquid extends beyond the hard particle core. Let the
  // near edge wet a face even when the drop is no longer pushing into it.
  // Never apply a collision impulse or create a splash across this gap.
  if(depth<=0&&reach>r){
   const gap=-depth,wick=gap*.42;
   p.x-=ax*wick;p.y-=ay*wick;
   this.contacts.add(b);
   const face=r*1.12+gap-wick;
   this.etch(sim,b,p,p.x-ax*face,p.y-ay*face)
   return
  }
  if(!grain&&this.acidFrame===sim.t)this.contacts.add(b);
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
  if(patch&&(p.x<r||p.y<r||p.x>sim.w-r||p.y>sim.h-r))sim.barriers?.edge(sim,b,p,r);
  if(!grain&&p.fluid==='acid'){
   if(sim.t>=this.nextContact)this.bubble(sim,p,true);
   this.etch(sim,b,p,p.x-ax*r*1.12,p.y-ay*r*1.12)
  }
  const velocity=this.motion.get(b)||b.velocity;
  const relative=(p.vx-velocity.x+dy*b.angularVelocity)*ax+(p.vy-velocity.y-dx*b.angularVelocity)*ay;
  if(!grain&&!p.absorbed&&!b.isStatic&&relative<0){
   const speed=velocity.x*ax+velocity.y*ay;
   if(speed>sim.size*.025){
    let hit=this.impacts.get(b);
    if(!hit){
     hit={x:0,y:0,n:0,velocity};this.impacts.set(b,hit)
    }
    hit.x+=p.x;hit.y+=p.y;hit.n++
   }
  }
  if(relative<0){
   const impulse=-relative*1.015;
   p.vx+=impulse*ax;p.vy+=impulse*ay
  }
  if(grain){
   const slide=(p.vx-b.velocity.x)*ay-(p.vy-b.velocity.y)*ax;
   p.vx-=ay*slide*.23;p.vy+=ax*slide*.23;
   return true
  }
  if(p.visc){
   const slide=((p.vx-velocity.x+dy*b.angularVelocity)*ay-(p.vy-velocity.y-dx*b.angularVelocity)*ax)*p.visc*.82;
   p.vx-=ay*slide;p.vy+=ax*slide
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
 // entering body. No liquid is created: the spray falls back into the pool.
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
     covered++;
     return covered>=3
    });
    if(covered>=3)continue;
    const crest=[null,null,null],height=[Infinity,Infinity,Infinity];
    this.nearby(px,py,step*4,p=>{
     const dx=p.x-px,dy=p.y-py;
     const along=(dx*ux+dy*uy)/step,across=sign*(dx*uy-dy*ux)/step;
     if(across<-.85||along< -2||along>3.5)return;
     const pressure=Math.max(0,1-(across*across+along*along*.65)/13);
     const band=Math.floor(across+.7);
     if(band>=0&&band<3&&along<height[band]&&along<1){
      height[band]=along;crest[band]=p
     }
     const outward=kick*pressure*.4*(1-p.visc);
     const spray=kick*pressure*(1-p.visc)*clamp(.65-along*.26,0,.85);
     p.vx+=uy*sign*outward-ux*spray;
     p.vy-=ux*sign*outward+uy*spray
    });
    // Fan out a few surface drops. Use the existing particles, so an
    // impact neither adds liquid nor removes any from the simulation.
    for(let i=0;i<crest.length;i++){
     const p=crest[i];if(!p)continue;
     const outward=sign*kick*(.26+i*.25)*(1-p.visc);
     const lift=Math.min(step*1.45,kick*(1.17-.16*i))*(1-p.visc);
     p.vx=uy*outward-ux*lift;p.vy=-ux*outward-uy*lift
    }
   }
  }
 }
 contain(p,w,h,r){
  if(p.x<r||p.x>w-r){p.x=clamp(p.x,r,w-r);p.vx*=-.1;p.vy*=.995-p.visc*.82}
  if(p.y<r||p.y>h-r){p.y=clamp(p.y,r,h-r);p.vy*=-.1;p.vx*=.995-p.visc*.82}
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
 // Each drop pays once per simulation tick, even at seams and during
 // the second collision pass. Spent drops leave via normal compaction.
 spend(p,kind,t){
  if(p.reactedAt===t||p.absorbed)return;
  const amount=cost[kind];
  if(!amount)return;
  p.reactedAt=t;
  p.activity=Math.max(0,(p.activity??capacity)-amount);
  if(!p.activity)p.absorbed=true
 }
 // Aggregate exposure per patch of the material, not per droplet.
 // A deep pool can touch more patches but cannot speed up an individual one.
 etch(sim,b,p,x,y){
  const k=b.label;
  if(k==='glass'||(!sim.shapes.pens.has(k)&&k!=='mud'&&k!=='soil'))return;
  if(p.absorbed)return;
  const o=b.art,t=sim.t;
  this.spend(p,k,t);
  let film=this.exposure.get(b);
  if(!film||film.kind!==k){
   film={kind:k,zones:new Map(),tick:-1,limit:0};this.exposure.set(b,film)
  }
  if(film.tick!==t){
   if(t-film.tick>.25)film.zones.clear();
   else if(film.zones.size>20)for(const [id,z] of film.zones)if(t-z.last>.25)film.zones.delete(id);
   // Merge neighbouring cuts into one collider update per body.
   // Exposure still advances each simulation tick, including between cuts.
   film.tick=t;film.limit=t>=(film.next||0)?16:0
  }
  const q=sim.shapes.local(b,{x,y}),m=o.mesh;
  const id=Math.floor((q.x+(m?.cx??o.width*9))/5)+65536*Math.floor((q.y+(m?.cy??o.height*9))/5);
  let z=film.zones.get(id);
  if(z?.last===t)return;
  if(!z||t-z.last>.25){z={ticks:0};film.zones.set(id,z)}
  z.last=t;
  this.reactingUntil=t+.3;
  const delay=resistance[k]||18;
  if(++z.ticks<delay||!film.limit)return;
  z.ticks=Math.min(5,z.ticks-delay);film.limit--;
  film.next=t+6/60-1e-6;
  (o.acidHits??=[]).push({x,y});
  this.stain(sim,{x,y},k,o.color)
 }
 stain(sim,p,k,color=0){
  const t=sim.t;
  this.reactingUntil=t+.3;
  // Store the location where the surface dissolved. A liquid parcel may
  // ricochet across the pool on the very next substep. It carries no dye.
  const span=(this.spacing||8)*1.7;
  const id=Math.floor(p.x/span)+65536*Math.floor(p.y/span);
  const m=this.tints.get(id);
  if(m&&m.k===k&&m.color===color){
   m.x+=(p.x-m.x)*.22;m.y+=(p.y-m.y)*.22;m.t=t
  }else this.tints.set(id,{x:p.x,y:p.y,k,color,start:t,t})
 }
 // Decorative rings only. Keep the two emission rates independent of the
 // number of particles and colliders, without consuming gameplay randomness.
 bubble(sim,p,contact){
  const t=sim.t,g=sim.engine.gravity,len=Math.hypot(g.x,g.y);
  const seed=Math.abs(Math.sin(t*74.7+p.x*.18+p.y*.42));
  if(contact)this.nextContact=t+.19+seed*.12;
  else this.nextBubble=t+.085+seed*.07;
  if(this.bubbles.length<16)this.bubbles.push({
   x:p.x,y:p.y,ax:len?-g.x/len:0,ay:len?-g.y/len:-1,t,seed,contact
  })
 }
 vapor(sim,p,hot){
  const g=sim.engine.gravity,len=Math.hypot(g.x,g.y);
  const x=len?-g.x/len:0,y=len?-g.y/len:-1;
  if(this.fumes.length<40)this.fumes.push({x:p.x,y:p.y,ax:x,ay:y,hot,t:sim.t,seed:Math.random()})
 }
 simmer(sim,count){
  const t=sim.t;
  if(t<this.nextMist&&t<this.nextPop)return;
  const g=sim.engine.gravity,len=Math.hypot(g.x,g.y);
  const ux=len?-g.x/len:0,uy=len?-g.y/len:-1;
  const step=this.spacing,drops=this.drops;
  const pop=count>=26&&t>=this.nextPop;
  // Probe a bounded sample. Local density distinguishes a pool from
  // separate streams. Reject any surface covered by another liquid.
  const start=Math.floor(Math.random()*drops.length);
  let tries=0,edge;
  for(let i=0;i<drops.length&&tries<32;i++){
   const p=drops[(i+start)%drops.length];
   if(p.fluid!=='acid'||p.vx*p.vx+p.vy*p.vy>step*step*.10)continue;
   tries++;
   let above=false,n=0;
   this.nearby(p.x,p.y,step*3.1,q=>{
    if(p===q)return;
    const dx=q.x-p.x,dy=q.y-p.y;
    const up=dx*ux+dy*uy;
    if(up>step*.53&&up<step*1.8&&Math.abs(dx*uy-dy*ux)<step*.85){above=true;return true}
    if(q.fluid==='acid'&&dx*dx+dy*dy<step*step*9.6)n++
   });
   if(above||n<2)continue;
   edge=p;
   if(!pop)break;
   if(n<7)continue;
   const kick=step*(.055+Math.random()*.05);
   this.nearby(p.x,p.y,step*1.65,q=>{
    if(q.fluid!=='acid')return;
    const side=((q.x-p.x)*uy-(q.y-p.y)*ux)/step;
    const force=q===p?kick:kick*.24;
    q.vx+=ux*force+uy*side*force*.45;q.vy+=uy*force-ux*side*force*.45
   });
   this.vapor(sim,p,true);
   this.nextPop=t+.55+Math.random()*1.45;
   break
  }
  if(edge&&t>=this.nextMist)this.vapor(sim,edge,false);
  if(t>=this.nextMist)this.nextMist=t+.13+Math.random()*.22;
  if(t>=this.nextPop)this.nextPop=t+.28
 }

 step(sim){
  while(this.bubbles.length&&sim.t-this.bubbles[0].t>=1.05)this.bubbles.shift();
  if(sim.t<this.reactingUntil)this.fumes.length=0;
  else if(this.fumes.length)this.fumes=this.fumes.filter(f=>sim.t-f.t<1.12);
  for(const [id,m] of this.tints)if(sim.t-m.t>=1.8)this.tints.delete(id);
  if(!this.drops.length)return;
  const {w,h,size:s,bodies}=sim,g=sim.engine.gravity;
  sim.barriers?.sweep(sim,this.drops);
  const step=this.spacing=s*.135,r=.46*step;
  const ax=g.x*.278,ay=g.y*.278;
  this.revision++;
  this.prepare(w,h,step*1.18);
  // Every parcel occupies the same volume, also across material
  // boundaries. Solve one pressure field and one neighbour list for all.
  const firstKind=this.drops[0].fluid;
  let mixed=false;
  let acidCount=0,soluble=false,melt=false,x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
  for(const p of this.drops){
   if(p.fluid!==firstKind)mixed=true;
   if(p.fluid==='acid')acidCount++;
   else if(p.fluid==='honey'){
    soluble=true;
    p.visc=media.honey.viscosity*(1-clamp(((p.warm||0)-sim.t)/2,0,1))
   }else if(p.fluid==='ferro')soluble=true;
   else if(p.fluid==='melt')melt=true;
   x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);y0=Math.min(y0,p.y);y1=Math.max(y1,p.y)
  }
  this.contacts.clear();
  this.acidFrame=acidCount?sim.t:-1;
  const wetRadius=step*.80,pad=acidCount?wetRadius:r;
  const bins=this.bins,stride=Math.ceil(w/s)+3,rows=Math.ceil(h/s)+3;
  for(const bin of bins)if(bin)bin.length=0;
  let solids=false;
  for(const b of bodies){
   if(b.isSensor)continue;
   solids=true;
   const {min,max}=b.bounds;
   for(let j=Math.max(-1,Math.floor((min.y-pad)/s));j<=Math.min(rows-2,Math.floor((max.y+pad)/s));j++){
    for(let i=Math.max(-1,Math.floor((min.x-pad)/s));i<=Math.min(stride-2,Math.floor((max.x+pad)/s));i++){
     const id=i+1+stride*(j+1);
     (bins[id]??=[]).push(b)
    }
   }
  }
  const sweep=sim.barriers?.list.length;
  const maxSpeed=s*.29;
  this.impacts.clear();
  // An overfilled source needs both spacing passes until it spreads out.
  const volume=this.drops.length;
  const pool=volume>=96&&volume*step*step<2.5*(x1-x0+step)*(y1-y0+step);
  // Use projected separation along gravity. At zero gravity there is no
  // preferred direction. Apply drift once even with two spacing passes.
  const gravity=mixed?Math.hypot(g.x,g.y):0;
  const margin=step*.85*gravity;
  const drive=step*.19/Math.max(1,gravity);
  const feedback=pool ? .22 : .76;
  for(let k=0;k<2;k++){
   const spacingPass=k===1||!pool;
   for(const p of this.drops){
    p.vx=p.vx*.999+ax*.5;p.vy=p.vy*.999+ay*.5;
    if(p.vx*p.vx+p.vy*p.vy>maxSpeed*maxSpeed){
     const scale=maxSpeed/Math.hypot(p.vx,p.vy);
     p.vx*=scale;p.vy*=scale
    }
    if(sweep){p.wallX=p.x;p.wallY=p.y}
    p.x+=p.vx*.5;p.y+=p.vy*.5;
    p.freeX=p.x;p.freeY=p.y
   }
   if(spacingPass)this.separate(step,sim,soluble&&acidCount>0,soluble||melt,k===1?margin:0);
   let remaining=0;
   for(const p of this.drops){
    if(p.absorbed)continue;
    if(spacingPass){
     p.vx+=(p.x-p.freeX)*feedback;
     p.vy+=(p.y-p.freeY)*feedback
    }
    if(p.drift){
     const push=drive*p.drift;
     p.vx+=g.x*push;p.vy+=g.y*push;p.drift=0
    }
    // Keep pressurised water inside the viewport before testing obstacles
    // so it cannot bypass a wall through a gap narrower than its radius.
    this.contain(p,w,h,r);
    if(sweep)sim.barriers.clip(p,p.wallX,p.wallY,r);
    const near=solids&&bins[Math.floor(p.x/s)+1+stride*(Math.floor(p.y/s)+1)];
    // Test the meniscus after separation, once per tick. The first
    // substep only handles actual impacts, including fast moving drops.
    const reach=k===1&&p.fluid==='acid'?wetRadius:r;
    if(near)for(const b of near){
     if(p.x<b.bounds.min.x-reach||p.x>b.bounds.max.x+reach||p.y<b.bounds.min.y-reach||p.y>b.bounds.max.y+reach)continue;
     this.collide(p,b,r,sim,false,reach);if(p.absorbed)break
    }
    if(near?.length)this.contain(p,w,h,r);
    if(!p.absorbed)this.drops[remaining++]=p
   }
   this.drops.length=remaining
  }
  if(acidCount>=6&&sim.t>=this.nextBubble){
   const n=this.drops.length,start=Math.floor((sim.t*7.31%1)*n);
   for(let i=0;i<Math.min(n,24);i++){
    const p=this.drops[(start+i)%n];
    if(p.fluid==='acid'&&p.vx*p.vx+p.vy*p.vy<step*step*.16){
     this.bubble(sim,p,false);break
    }
   }
  }
  if(pool)this.flip.solve(sim,this.drops,step,this.motion);
  let indexed=false;
  if(this.impacts.size){
   this.indexContacts();indexed=true;
   this.entryWaves(sim,step)
  }
  if(acidCount&&sim.t>=this.reactingUntil&&(sim.t>=this.nextPop||sim.t>=this.nextMist)){
   if(!indexed){this.indexContacts();indexed=true}
   this.simmer(sim,acidCount)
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
  if(melt&&this.drops.some(p=>p.fluid==='melt'&&p.warm<=sim.t)){
   if(!indexed)this.indexContacts();
   this.vitrify(sim,step)
  }
 }
}
if(typeof module!=='undefined')module.exports=Water;else root.Water=Water
})(globalThis);
