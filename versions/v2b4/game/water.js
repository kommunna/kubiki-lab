
'use strict';
// Liquid parcels are independent of Matter's rigid-body limit. Velocities are
// measured per fixed simulation tick, including the impulses from wind.
(function(root){
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const Flip=typeof require==='function'?require('./flip.js'):root.Flip;
if(typeof require==='function'&&!root.WaterStorage){
 require('./water-store.js');require('./water-regions.js');require('./water-pressure.js')
}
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
const {WaterStore,ParcelGrid}=root.WaterStorage;
class Water {
 constructor(){
  this.drops=[];this.resetReaction();
  this.flip=new Flip();this.motion=new Map();this.impacts=new Map();
  this.store=new WaterStore();this.grid=new ParcelGrid();this.regions=new WaterRegions();
  this.revision=this.topology=this.sleeping=this.checks=this.peak=this.crowded=0;
  this.bins=[];this.used=[];this.wet={};this.surfaces=new WeakMap();
 }
 drop(x,y,vx,vy,fluid=null){
  if(fluid==='water')fluid=null;
  return this.store.add(x,y,vx,vy,fluid,medium(fluid),fluid==='acid'?capacity:0)
 }
 compact(){
  const a=this.drops;
  let n=0;
  for(let i=0;i<a.length;i++)if(!a[i].absorbed)a[n++]=a[i];
  if(a.length!==n){
   a.length=n;this.store.sync(a);this.topology++;this.revision++
  }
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
  this.store=new WaterStore();this.grid=new ParcelGrid();this.regions=new WaterRegions();
  this.used.length=this.sleeping=0;this.pool=null;this.flip=new Flip();this.topology++
 }
 resize(dx,dy){this.revision++;this.fumes.length=this.bubbles.length=0;this.tints.clear();for(const p of this.drops){p.x*=dx;p.y*=dy}}
 pour(x,y,s,count=6,fluid=null,fromIce=false){
  this.revision++;this.store.sync(this.drops);this.topology++;
  const step=this.spacing=s*.135;
  this.store.reserve(this.drops.length+count);
  const cols=Math.ceil(Math.sqrt(count));
  for(let i=0;i<count;i++){
   const off=i%cols-(cols-1)/2;
   this.drops.push(this.drop(x+(off+Math.random()*.22)*step,
    y+(Math.floor(i/cols)-(cols-1)/2+Math.random()*.2)*step,
    off*.13+Math.random()-.5,Math.random()-.5,fluid));
   if(fromIce)this.drops.at(-1).fromIce=true
  }
 }
 // Inject one ordered cross-section per tick. Overlapping batches used
 // to repel each other immediately and spray sideways from the source.
 stream(x,y,s,g,fluid=null){
  this.revision++;this.store.sync(this.drops);this.topology++;
  const step=this.spacing=s*.135;
  const length=Math.hypot(g.x,g.y);
  const ax=length?g.x/length:0,ay=length?g.y/length:1;
  for(let i=-1;i<=1;i++){
   const off=i*step;
   this.drops.push(this.drop(x+ay*off,y-ax*off,ax*step,ay*step,fluid))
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
 snapshot(pool){
  // A drag owns the buffers until release. Ordinary undo snapshots never share them.
  const length=this.drops.length;
  if(!pool)pool={};
  if(!pool.type||pool.type.length<length){
   pool.xyv=new Float64Array(4*length);
   pool.type=new Uint8Array(length)
  }
  const {xyv,type}=pool;
  let warm,portal,spikes,ice,reaction,activity,remaining;
  for(let i=0;i<length;i++){
   const p=this.drops[i],j=i*4,a=p.a,k=p.i;
   // A reaction may have compacted the store since the previous grab.
   if(a){
    xyv[j]=a.x[k];xyv[j+1]=a.y[k];xyv[j+2]=a.vx[k];xyv[j+3]=a.vy[k];
    type[i]=a.type[k]
   }else{
    xyv[j]=p.x;xyv[j+1]=p.y;xyv[j+2]=p.vx;xyv[j+3]=p.vy;
    type[i]=p.fluid?types.indexOf(p.fluid):0
   }
   if(p.remaining!=null)(remaining??=[]).push([i,p.remaining]);
   if(type[i]===1&&p.activity<capacity)(activity??=[]).push([i,p.activity]);
   if(p.etchTicks)(reaction??=[]).push([i,p.etchTicks,p.touched]);
   if(p.fromIce)(ice??=new Uint8Array(length))[i]=1;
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
  this.resetReaction();this.spacing=spacing;this.revision++;this.sleeping=0;
  this.drops=new Array(length);this.store.size=0;this.store.reserve(length);this.regions=new WaterRegions();
  for(let i=0;i<length;i++){
   const j=i*4,p=this.drop(xyv[j],xyv[j+1],xyv[j+2],xyv[j+3],types[type[i]]);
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
 separate(step,sim,reactive=true,thick=true,margin=0){
  WaterPressure.project(this,step,sim,reactive,thick,margin)
 }
 indexContacts(){this.grid.build(this.store);this.indexRevision=this.revision}
 nearby(x,y,r,visit,bits=-1){
  if(this.drops.length)return this.grid.query(this.drops,x-r,y-r,x+r,y+r,visit,bits)
 }
 open(sim,x,y,r){
  if(x<r||x>sim.w-r||y<r||y>sim.h-r)return false;
  const near=this.bins[Math.floor(x/sim.size)+1+this.stride*(Math.floor(y/sim.size)+1)];
  if(!near)return true;
  for(const b of near){
   if(x<b.bounds.min.x-r||x>b.bounds.max.x+r||y<b.bounds.min.y-r||y>b.bounds.max.y+r)continue;
   const dx=x-b.position.x,dy=y-b.position.y,c=Math.cos(b.angle),s=Math.sin(b.angle);
   if(sim.p2.liquid.query(b,c*dx+s*dy,c*dy-s*dx,r))return false
  }
  return true
 }
 // The last normal projection can leave a parcel inside another wall.
 // Solve the local intersection of exterior half-spaces, allowing a
 // compressed meniscus when two walls leave less than a full diameter.
 drain(sim,p,r,i){
  const x=p.x,y=p.y,span=r*2.5;
  let u=x,v=y;
  for(let pass=0;pass<3;pass++){
   const near=this.bins[Math.floor(u/sim.size)+1+this.stride*(Math.floor(v/sim.size)+1)];
   const gap=pass===0?r*.42:r*.02;
   if(near)for(const b of near){
    if(u<b.bounds.min.x-gap||u>b.bounds.max.x+gap||v<b.bounds.min.y-gap||v>b.bounds.max.y+gap)continue;
    const dx=u-b.position.x,dy=v-b.position.y,{co,si}=this.surfaces.get(b);
    const q=sim.p2.liquid.query(b,co*dx+si*dy,co*dy-si*dx,gap);
    if(!q)continue;
    u+=(co*q.nx-si*q.ny)*q.depth;v+=(si*q.nx+co*q.ny)*q.depth
   }
   u=clamp(u,gap,sim.w-gap);v=clamp(v,gap,sim.h-gap);
   if((u-x)**2+(v-y)**2>span*span)break;
   if(this.open(sim,u,v,0)){p.x=u;p.y=v;return}
  }
  // Opposing normals can cancel. Search only adjacent free tangents.
  for(let j=0;j<8;j++){
   const angle=((j+i)&7)*Math.PI*.25;
   const dx=Math.cos(angle)*r,dy=Math.sin(angle)*r;
   if(!this.open(sim,x+dx,y+dy,0))continue;
   if(this.open(sim,x+2*dx,y+2*dy,r*.45)){p.x=x+2*dx;p.y=y+2*dy}
   else {p.x=x+dx;p.y=y+dy}
   return
  }
 }
 collide(p,b,r,sim,grain=false,reach=r,excess=0){
  const {x,y}=b.position,o=b.art;
  const dx=p.x-x,dy=p.y-y;
  const frame=this.surfaces.get(b);
  const co=frame?frame.co:Math.cos(b.angle),si=frame?frame.si:Math.sin(b.angle);
  const u=co*dx+si*dy,v=co*dy-si*dx;
  const patch=sim.p2.liquid.query(b,u,v,reach);
  if(!patch)return;
  const halfX=o.s*o.width/2,halfY=o.s*o.height/2;
  if(!grain&&sim.lab.touch(p,b)){p.absorbed=true;return}
  if(!grain&&!p.fluid&&o.kind==='sponge'&&o.water<o.capacity&&sim.t>=o.dryUntil){
   o.water++;p.absorbed=true;return
  }
  const nx=patch.nx,ny=patch.ny;
  let ax=co*nx-si*ny,ay=si*nx+co*ny,depth=patch.depth-(reach-r);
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
  if(!grain&&patch&&(!o.mesh||o.mesh.rects.length===1)&&depth>r&&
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
  if(o.mesh&&patch&&(p.x<r||p.y<r||p.x>sim.w-r||p.y>sim.h-r))sim.barriers?.edge(sim,b,p,r);
  if(!grain&&p.fluid==='acid'){
   if(sim.t>=this.nextContact)this.bubble(sim,p,true);
   this.etch(sim,b,p,p.x-ax*r*1.12,p.y-ay*r*1.12)
  }
  if(excess>0)sim.p2.liquid.compress(b,dx,dy,ax,ay,r,excess);
  const velocity=this.motion.get(b)||b.velocity;
  const relative=sim.p2.liquid.relative(b,p,dx,dy,ax,ay,velocity);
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
   const impulse=grain?-relative*1.015:sim.p2.liquid.exchange(b,p,dx,dy,ax,ay,-relative*1.015,r);
   p.vx+=impulse*ax;p.vy+=impulse*ay
  }
  if(grain){
   const slide=(p.vx-b.velocity.x)*ay-(p.vy-b.velocity.y)*ax;
   p.vx-=ay*slide*.23;p.vy+=ax*slide*.23;
   return true
  }
  if(p.visc){
   const slip=sim.p2.liquid.relative(b,p,dx,dy,ay,-ax,velocity);
   const slide=sim.p2.liquid.exchange(b,p,dx,dy,-ay,ax,slip*p.visc*.82,r);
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
  this.store.sync(this.drops);this.topology++;
  const q=this.drop(p.x,p.y,p.vx*.6,p.vy*.6,'melt');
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
  this.compact();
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
  this.checks=this.peak=this.crowded=0;
  if(!this.drops.length){
   this.wet.left=this.wet.top=Infinity;this.wet.right=this.wet.bottom=-Infinity
  }
  const a=this.store;
  if(this.drops.length!==a.size){this.topology++;this.revision++;a.sync(this.drops)}
  if(!a.size){
   if(this.used.length){
    for(const bin of this.used)bin.length=0;
    this.used.length=0
   }
   this.regions.walls.clear();this.impacts.clear();this.contacts.clear();this.sleeping=0;return
  }
  const {w,h,size:s,bodies}=sim,g=sim.engine.gravity;

  const step=this.spacing=s*.135,r=.46*step;
  const ax=g.x*.278,ay=g.y*.278;
  this.grid.setup(w,h,step*1.18,a.size);
  // Every parcel occupies the same volume, also across material
  // boundaries. Solve one pressure field and one neighbour list for all.
  const firstKind=a.type[0];
  let mixed=false;
  let acidCount=0,soluble=false,melt=false,x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
  for(let i=0;i<a.size;i++){
   const k=a.type[i],x=a.x[i],y=a.y[i];
   if(k!==firstKind)mixed=true;
   if(k===1)acidCount++;
   else if(k===3){
    soluble=true;
    a.visc[i]=media.honey.viscosity*(1-clamp(((this.drops[i].warm||0)-sim.t)/2,0,1))
   }else if(k===2)soluble=true;
   else if(k===4)melt=true;
   x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)
  }
  this.contacts.clear();
  this.acidFrame=acidCount?sim.t:-1;
  const wetRadius=step*.80,pad=acidCount?wetRadius:r;
  const bins=this.bins,stride=Math.ceil(w/s)+3,rows=Math.ceil(h/s)+3;
  this.stride=stride;
  for(const bin of this.used)bin.length=0;
  this.used.length=0;
  let solids=false;
  for(const b of bodies){
   if(b.isSensor||b.pocket)continue;
   solids=true;
   let frame=this.surfaces.get(b);
   if(!frame)this.surfaces.set(b,frame={});
   if(frame.angle!==b.angle){
    frame.angle=b.angle;frame.co=Math.cos(b.angle);frame.si=Math.sin(b.angle)
   }
   const {min,max}=b.bounds;
   for(let j=Math.max(-1,Math.floor((min.y-pad)/s));j<=Math.min(rows-2,Math.floor((max.y+pad)/s));j++){
    for(let i=Math.max(-1,Math.floor((min.x-pad)/s));i<=Math.min(stride-2,Math.floor((max.x+pad)/s));i++){
     const id=i+1+stride*(j+1);
     const bin=bins[id]??=[];if(!bin.length)this.used.push(bin);bin.push(b)
    }
   }
  }
  const sweep=sim.barriers?.list.length;
  if(sweep&&this.drops.length)sim.barriers.sweepWater(sim,this);
  this.regions.begin(sim,this,step);
  const idle=this.sleeping===a.size;
  if(!idle)this.revision++;
  const {x:X,y:Y,vx:U,vy:V,wallX,wallY,freeX,freeY,sleep,drift}=a;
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
  for(let k=0;k<2&&!idle;k++){
   const spacingPass=k===1||!pool;
   for(let i=0;i<a.size;i++){
    if(sleep[i])continue;
    let u=U[i]*.999+ax*.5,v=V[i]*.999+ay*.5;
    const speed2=u*u+v*v;
    if(speed2>maxSpeed*maxSpeed){
     const scale=maxSpeed/Math.sqrt(speed2);
     u*=scale;v*=scale
    }
    U[i]=u;V[i]=v;
    if(sweep){wallX[i]=X[i];wallY[i]=Y[i]}
    X[i]+=u*.5;Y[i]+=v*.5;
    if(spacingPass){freeX[i]=X[i];freeY[i]=Y[i]}
   }
   if(spacingPass)this.separate(step,sim,soluble&&acidCount>0,soluble||melt,k===1?margin:0);
   let removed=false;
   for(let i=0;i<a.size;i++){
    if(sleep[i])continue;
    const p=this.drops[i];
    if(p.absorbed){removed=true;continue}
    if(spacingPass){
     U[i]+=(X[i]-freeX[i])*feedback;
     V[i]+=(Y[i]-freeY[i])*feedback
    }
    if(drift[i]){
     const push=drive*drift[i];
     U[i]+=g.x*push;V[i]+=g.y*push;drift[i]=0
    }
    // Keep pressurised water inside the viewport before testing obstacles
    // so it cannot bypass a wall through a gap narrower than its radius.
    if(X[i]<r||X[i]>w-r||Y[i]<r||Y[i]>h-r)this.contain(p,w,h,r);
    if(sweep)sim.barriers.clipWater(sim,p,wallX[i],wallY[i],r,this);
    const near=solids&&bins[Math.floor(X[i]/s)+1+stride*(Math.floor(Y[i]/s)+1)];
    // Test the meniscus after separation, once per tick. The first
    // substep only handles actual impacts, including fast moving drops.
    const reach=k===1&&a.type[i]===1?wetRadius:r;
    const X0=X[i],Y0=Y[i];
    if(near)for(const b of near){
     if(X[i]<b.bounds.min.x-reach||X[i]>b.bounds.max.x+reach||Y[i]<b.bounds.min.y-reach||Y[i]>b.bounds.max.y+reach)continue;
     const key=spacingPass?this.grid.keys[i]:0;
     const excess=spacingPass?this.grid.end[key]-this.grid.start[key]-3:0;
     this.collide(p,b,r,sim,false,reach,excess);if(p.absorbed)break
    }
    if(near?.length&&(X0!==X[i]||Y0!==Y[i])){
     this.contain(p,w,h,r);
     if(spacingPass&&!p.absorbed&&!this.open(sim,p.x,p.y,0)){
      // A second moving surface can push the parcel into the first.
      // Prefer its verified free origin, then try local drainage tangents.
      if(this.open(sim,X0,Y0,0)){p.x=X0;p.y=Y0}
      else this.drain(sim,p,r,i)
     }
    }
    if(p.absorbed)removed=true
   }
   if(removed)this.compact()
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
  if(pool&&!idle)this.flip.solve(sim,a,step,this.motion);
  let indexed=idle&&this.indexRevision===this.revision;
  if(this.impacts.size){
   this.indexContacts();indexed=true;
   this.entryWaves(sim,step)
  }
  if(acidCount&&sim.t>=this.reactingUntil&&(sim.t>=this.nextPop||sim.t>=this.nextMist)){
   if(!indexed){this.indexContacts();indexed=true}
   this.simmer(sim,acidCount)
  }
  if(sim.grains.items.length){
   if(!indexed){this.indexContacts();indexed=true}
   const q=this.wet; q.left=Infinity;q.right=-Infinity;q.top=Infinity;q.bottom=-Infinity;
   const g=this.grid;
   for(let j=0;j<g.used;j++){
    const c=g.cells[j];if(!(g.mask[c]&3))continue;
    const x=(c%g.width-3)*g.pitch,y=(Math.floor(c/g.width)-3)*g.pitch;
    q.left=Math.min(q.left,x);q.right=Math.max(q.right,x+g.pitch);
    q.top=Math.min(q.top,y);q.bottom=Math.max(q.bottom,y+g.pitch)
   }
  }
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

