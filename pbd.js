'use strict';
// Unified particle solver. Dry sand keeps its accelerated contact kernel.
(function(root,Grains){
const {Sleeping}=typeof require==='function'?require('./contacts.js'):root.Contacts;
const {Body}=typeof require==='function'?require('./bodies.js'):root.RigidBodies;
// The two downhill sides are relative to the current gravity vector.
const options144=root.__K144||{},ashGrid=(options144.stages??7)>=5&&!options144.no5;
const LEFT=1,RIGHT=2,BASE=4,PASSES=4;
const use151_2=true;
const use151_3=true;
const use151_4=true;
const use151_6=true;
// Effective sand density for 2D contact patches, in the same mass/area
// units as the bodies. A tuning parameter, not extra particle mass.
const BED_DENSITY=.0016;
// Tuned for the interface with dry sand only.
const faceFriction={cube:.093,wood:.19,iron:.27};
// Inactive tiles carry no work. The border supplies fixed contacts to
// active tiles but must never lose support at the edge of the work set.
const BORDER=1,ACTIVE=2,SOURCE=3;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(v,hi));

// Read-only packing estimate. A full grain contributes pi*r², even if it
// overlaps its neighbours. Use an equal-area square to share this between
// adjacent cells without visiting neighbours or rasterising circles.
class PackingGrid {
 sample(sand,pitch,left,top,right,bottom,axes){
  const {items,revision}=sand,n=items.length;
  if(right<=left||bottom<=top)return null;
  if(!axes&&sand.idle&&this.version===revision&&this.count===n&&this.pitch===pitch&&
     this.left===left&&this.top===top&&this.right===right&&this.bottom===bottom)return this;
  const w=right-left,h=bottom-top;
  const cols=Math.max(1,Math.round(w/pitch)),rows=Math.max(1,Math.round(h/pitch));
  const dx=w/cols,dy=h/rows,len=cols*rows;
  if(this.cells?.length!==len)this.cells=new Float64Array(len);
  else this.cells.fill(0);
  const {cells}=this;
  let area=0;
  for(let i=0;i<n;i++){
   const p=items[i];
   // Select by centre, so the two sides of a thin wall stay separate.
   const u0=axes?axes.tx*p.x+axes.ty*p.y:p.x;
   const v0=axes?axes.nx*p.x+axes.ny*p.y:p.y;
   if(u0<left||u0>right||v0<top||v0>bottom)continue;
   const x=u0-left,y=v0-top,d=Math.sqrt(Math.PI)*p.r,a=d*d;
   const col=Math.max(0,Math.floor((x-d/2)/dx)),row=Math.max(0,Math.floor((y-d/2)/dy));
   const k=row*cols+col;
   // Cell pitch is several grain diameters. At the outer boundary the
   // entire contribution stays in the measured region.
   const u=col+1<cols?Math.max(0,x+d/2-(col+1)*dx):0;
   const v=row+1<rows?Math.max(0,y+d/2-(row+1)*dy):0;
   cells[k]+=(d-u)*(d-v);
   if(u)cells[k+1]+=u*(d-v);
   if(v)cells[k+cols]+=(d-u)*v;
   if(u&&v)cells[k+cols+1]+=u*v;
   area+=a
  }
  const scale=1/(dx*dy);
  let peak=0,index=-1;
  for(let i=0;i<len;i++){
   const value=cells[i]*=scale;
   if(value>peak){peak=value;index=i}
  }
  this.version=sand.idle?revision:-1;this.count=n;this.pitch=pitch;
  this.left=left;this.top=top;this.right=right;this.bottom=bottom;
  this.dx=dx;this.dy=dy;this.cols=cols;this.rows=rows;
  this.peak=peak;this.index=index;this.mean=area/(w*h);
  return this
 }
}

// One temporary site per grain diameter. Sites are reservations, not the
// integrator: PBD still owns positions, velocities, friction and contacts.
const UNREACHABLE=0x3fffffff;
// Short pressure paths start at a grain or at the centre of its site.
// Same expanded-face sweep as Grains.clearance, including thin edges.
// Cache the original convex face equations for this pose. We only need
// to know if a segment is blocked. Stop on the first blocking part.
// Keep the original operation order at grazing and overlapping starts.
class PressureFaces {
 constructor(){this.cache=new WeakMap()}
 prepare(b){
  let faces=this.cache.get(b);
  // No time or viewport key. A cached support must have the same pose,
  // collision parts and material as when the planes were computed.
  const fixed=!options144.undo3&&(b.isStatic||b.isSleeping)&&!b.art.flex&&!b.art.relax;
  if(fixed&&faces?.fixed&&faces.mesh===b.art.mesh&&faces.parts===b.parts&&
     faces.scale===b.art.s&&faces.w===b.art.width&&faces.h===b.art.height&&faces.area===b.area&&
     faces.x===b.position.x&&faces.y===b.position.y&&faces.angle===b.angle)return faces;
  if(!faces)this.cache.set(b,faces=[]);
  let count=0;
  for(let i=b.parts.length===1?0:1;i<b.parts.length;i++){
   const vs=b.parts[i].vertices;
   let a=vs[vs.length-1],k=0;
   let data=faces[count];
   if(data?.length!==vs.length*5)data=faces[count]=new Float64Array(vs.length*5);
   for(const v of vs){
    const nx=v.y-a.y,ny=a.x-v.x;
    data[k++]=nx;data[k++]=ny;data[k++]=a.x;data[k++]=a.y;
    data[k++]=Math.sqrt(nx*nx+ny*ny);a=v
   }
   data.reject=0;
   count++
  }
  faces.length=count;faces.fixed=fixed;
  if(fixed){faces.scale=b.art.s;faces.w=b.art.width;faces.h=b.art.height;faces.area=b.area;faces.mesh=b.art.mesh;faces.parts=b.parts;faces.x=b.position.x;faces.y=b.position.y;faces.angle=b.angle}
  return faces
 }
 blocked(p,dx,dy,hits){
  const x=p.x,y=p.y,r=p.r;
  const l=x+Math.min(0,dx),h=x+Math.max(0,dx),t=y+Math.min(0,dy),b=y+Math.max(0,dy);
  for(let i=0;i<hits.length;i++){
   const a=hits[i],{min,max}=a.bounds;
   if(h<min.x-r||l>max.x+r||b<min.y-r||t>max.y+r)continue;
   const faces=a.faces||this.cache.get(a);
   for(let j=0;j<faces.length;j++){
    const f=faces[j];
    // Adjacent probes often miss the same rounded edge. A single
    // separating face rejects the whole segment. Keep original order
    // for the complete test, including the closest-face tie breaker.
    if(f.length>20){
     const k=f.reject,u=f[k],v=f[k+1],d=u*(x-f[k+2])+v*(y-f[k+3])-r*f[k+4];
     if(d>=0&&u*dx+v*dy>=-d)continue
    }
    let enter=-Infinity,exit=1,closest=-Infinity,approach=false;
    for(let k=0;k<f.length;k+=5){
     const u=f[k],v=f[k+1],len=f[k+4],d=u*(x-f[k+2])+v*(y-f[k+3])-r*len;
     const speed=u*dx+v*dy;
     if(d>=0&&speed>=-d){f.reject=k;exit=-Infinity;break}
     if(d>closest*len){closest=d/len;approach=speed<0}
     if(speed<0)enter=Math.max(enter,-d/speed);
     else if(speed>0)exit=Math.min(exit,-d/speed);
     else if(d>=0){exit=-Infinity;break}
     if(exit<=enter)break
    }
    if(enter<exit&&exit>0&&(enter>=0||approach))return true
   }
  }
  return false
 }
}
class PressureIndex {
 constructor(){this.bins=[];this.used=[];this.instances=new WeakMap()}
 build(solids,sim,span,faces){
  const {bins,used}=this;
  for(const a of used)a.length=0;
  used.length=0;
  const step=this.step=span*3,w=this.width=Math.ceil(sim.w/step)+1,h=this.height=Math.ceil(sim.h/step)+1;
  this.margin=span*2.5;
  for(const b of solids){
   const parts=b.parts,split=parts.length>5&&b.art.mesh?.rects.length===parts.length-1;
   for(let i=split?1:0;i<(split?parts.length:1);i++){
    const part=parts[i],{min,max}=split?part.bounds:b.bounds,m=this.margin;
    const left=Math.max(0,Math.floor((min.x-m)/step)),right=Math.min(w-1,Math.floor((max.x+m)/step));
    const top=Math.max(0,Math.floor((min.y-m)/step)),bottom=Math.min(h-1,Math.floor((max.y+m)/step));
    // Keep parent bounds. Splitting a rectangular compound only affects
    // which faces are visited, not the cut-off at the parent perimeter.
    let candidate=b;
    if(split){
     candidate=this.instances.get(part);
     if(!candidate){candidate={bounds:null,parts:[part],faces:[]};this.instances.set(part,candidate)}
     candidate.bounds=b.bounds;candidate.faces[0]=faces.cache.get(b)[i-1]
    }
    for(let j=top;j<=bottom;j++)for(let k=j*w+left;k<=j*w+right;k++){
     const a=bins[k]??=[];
     if(!a.length)used.push(a);
     a.push(candidate)
    }
   }
  }
  return this
 }
 query(p,travel,all){
  // Offset supporting planes meet outside a rotated corner at sqrt(2)*r.
  if(travel+p.r*1.415>=this.margin)return all;
  const i=Math.floor(p.x/this.step),j=Math.floor(p.y/this.step);
  return i<0||j<0||i>=this.width||j>=this.height?all:this.bins[j*this.width+i]
 }
}
// tools/pressure.wat. The 24-bit priority leaves eight bits for the
// existing load counter. Each 12000-iteration batch starts at distance
// <= N and can increase the largest finite label by at most 4 per visit.
let routeModule;
function routeBuffers(n){
 if(n<4096||n>0xffffff-50000||routeModule===null)return;
 try{
  if(!routeModule){
   const routeCode='AGFzbQEAAAABDgFgCX9/f39/f39/fwF/AhABBHNhbmQGbWVtb3J5AgABAwIBAAcJAQVyb3V0ZQAACsIEAb8ECQF/AX8BfwF/AX8BfwF/AX8BfwJAA0AgAEECdCEJIAQgCWooAgBFDQEgAUEBayEBIAFBAEwEQEF/DwsgBiAAai0AACEKQX8hDiAKQQFxBEAgAEEBaiENIAMgDUECdGooAgAgByANai0AAGohECAQQQh0IAggDWotAAByQX8gEEH///8HSRshDyAPIA5JIREgDyAOIBEbIQ4gDSAMIBEbIQwLIApBAnEEQCAAQQFrIQ0gAyANQQJ0aigCACAHIA1qLQAAaiEQIBBBCHQgCCANai0AAHJBfyAQQf///wdJGyEPIA8gDkkhESAPIA4gERshDiANIAwgERshDAsgCkEEcQRAIAAgAmohDSADIA1BAnRqKAIAIAcgDWotAABqIRAgEEEIdCAIIA1qLQAAckF/IBBB////B0kbIQ8gDyAOSSERIA8gDiARGyEOIA0gDCARGyEMCyAKQQhxBEAgACACayENIAMgDUECdGooAgAgByANai0AAGohECAQQQh0IAggDWotAAByQX8gEEH///8HSRshDyAPIA5JIREgDyAOIBEbIQ4gDSAMIBEbIQwLQf////8DIA5BCHYgDkF/RhshDiAOIAMgCWooAgBPBEAgDkH/////A0YEQCALRQRAQX4gAWsPCwUgDkEBaiEOCyADIAlqIA42AgAgCwRAIAtBAWshCyAFIAtBAnRqKAIAIQALBSAFIAtBAnRqIAA2AgAgC0EBaiELIAwhAAsMAAsLQQAgADYCAEEEIAs2AgAgAQs=';
   routeModule=new WebAssembly.Module(Uint8Array.from(atob(routeCode),c=>c.charCodeAt(0)))
  }
  const memory=new WebAssembly.Memory({initial:Math.ceil((8+n*15)/65536)});
  const route=new WebAssembly.Instance(routeModule,{sand:{memory}}).exports.route;
  return {route,buffer:memory.buffer,result:new Int32Array(memory.buffer,0,2)}
 }catch{routeModule=null}
}
const opt149_5=true;
class PressFlow {
 // Reservation can move a grain one cell diagonally. Add all exits plus
 // one further layer for a newly filled outlet. The mask is a union,
 // not a rectangle containing two possibly distant ash deposits.
 region149(sim){
  const {W,H,sx,sy,items}=this;
  if(!this.region||this.region.length!==W*H)this.region=new Uint8Array(W*H);
  const a=this.region;a.fill(0);this.west.fill(W);this.east.fill(0);
  for(const p of items){
   const x=1+Math.floor(p.x/sx),y=1+Math.floor(p.y/sy);
   const l=Math.max(1,x-3),r=Math.min(W-1,x+4);
   for(let j=Math.max(1,y-3);j<=Math.min(H-2,y+3);j++)this.markRow(a,j,l,r)
  }
  // guard() counts ALL openings along the blade, including remote
  // ones. Keep its continuous sweep and its old pose unchanged.
  if(sim.grab?.parts.length===1){
   const b=sim.grab.parts[0].b,o=b.art;
   if(!b.isSensor&&!b.pocket&&Math.max(o.width,o.height)*o.s>=sim.size){
    const t=b.angle+(o.width>=o.height?0:Math.PI/2),c=Math.cos(t),s=Math.sin(t);
    const normal=b.position.y*c-b.position.x*s;
    for(let j=1;j<H-1;j++)for(let i=1;i<W-1;i++)
     if(Math.abs((j-.5)*sy*c-(i-.5)*sx*s-normal)<=sx*.5+1e-8)this.markRow(a,j,i,i+1)
   }
  }
  return a
 }
 markRow(mask,j,l,r){
  this.west[j]=Math.min(this.west[j],l);
  this.east[j]=Math.max(this.east[j],r);
  mask.fill(1,j*this.W+l,j*this.W+r)
 }
 interior149(k){
  const {W,H,region:a}=this,i=k%W,j=(k/W)|0;
  return (i===1||a[k-1])&&(i===W-2||a[k+1])&&(j===1||a[k-W])&&(j===H-2||a[k+W])
 }
 prepare(sim,n){
  const pitch=sim.size*.104;
  const cols=Math.max(1,Math.floor(sim.w/pitch)),rows=Math.max(1,Math.floor(sim.h/pitch));
  const W=cols+2,H=rows+2,N=W*H;
  if(this.W!==W||this.H!==H){
   this.W=W;this.H=H;this.west=new Int32Array(H);this.east=new Int32Array(H);
   const fast=this.fast=routeBuffers(N);
   let offset=8;
   const array=Type=>{
    if(!fast)return new Type(N);
    const v=new Type(fast.buffer,offset,N);offset+=v.byteLength;return v
   };
   this.owner=array(Int32Array);this.dist=array(Int32Array);this.path=array(Int32Array);
   this.links=array(Uint8Array);
   this.near=new Uint8Array(N);this.cost=array(Uint8Array);this.load=array(Uint8Array);
   this.field=new Int32Array(N);
   this.queue=new Int32Array(N);
   this.dx=new Int32Array(N);this.dy=new Int32Array(N);
   this.offset=[1,-1,W,-W,1+W,-1+W,1-W,-1-W];
   this.free=new Uint8Array(N);this.mouth=new Uint8Array(N);this.fill=new Uint32Array(N);
  }
  if(!(this.at?.length>=n)){
   this.at=new Int32Array(2*n);
   this.extra=new Int32Array(2*n);
   this.moved=new Uint8Array(2*n)
  }
  this.sx=sim.w/cols;this.sy=sim.h/rows;
  this.moved.fill(0,0,n);this.dx.fill(0);this.dy.fill(0);
  this.fill.fill(0);this.owner.fill(0);this.near.fill(0);this.cost.fill(0);this.load.fill(0);
  this.count=0;this.transfers=0
 }
 // Stock pieces have rounded corners. Match their collision envelope.
 inside(o,u,v,r){
  const w=o.width*o.s/2,h=o.height*o.s/2;
  const corner=o.kind==='bomb'?Math.min(w,h):Math.min(h*.9,o.s*(o.kind==='brick'||o.kind==='glass'?.09:.196));
  const dx=Math.max(0,Math.abs(u)-w+corner),dy=Math.max(0,Math.abs(v)-h+corner);
  return dx*dx+dy*dy<(r+corner*(o.kind==='bomb'?.89:1))**2
 }
 // Most sparse assignments have no excess grain. Build the continuous
 // face index only on demand, once per synchronous move or wider retry.
 ensureFaces(sim,solids){
  if(this.indexReady)return;
  this.indexReady=true;
  const span=Math.max(this.sx,this.sy),faces=this.faces;
  for(const b of solids)faces.prepare(b);
  this.index=solids.length>=8||solids.some(b=>b.parts.length>12)?
   (this.allIndex??=new PressureIndex()).build(solids,sim,span,faces):null
 }
 geometry(sim,solids,occupancyOnly=false,reuse=false){
  const stats=sim.profile?.sand,start=stats&&performance.now();
  const {W,H,sx,sy,near,free,links}=this;
  // Bit order is east, west, south, north. Mark closed forward links
  // first, then replace these with bidirectional open links.
  // Only the two phases of one synchronous move can share clearance.
  // A fresh move, including a wider retry, always starts with no known sites.
  const known=occupancyOnly||reuse?
   (this.known?.length===free.length?this.known:this.known=new Uint8Array(free.length)):null;
  if(!occupancyOnly)links.fill(0);
  if(!reuse)this.indexReady=false;
  if(!reuse){
   free.fill(0);
   if(this.local149&&!occupancyOnly)free.set(this.region149(sim));
   else for(let j=1;j<H-1;j++)free.fill(1,j*W+1,(j+1)*W-1)
  }else if(this.local149){
   const region=this.region149(sim);
   for(let k=0;k<free.length;k++)free[k]&=region[k]
  }
  if(occupancyOnly){
   // known=0 means unknown, otherwise free distinguishes clear and blocked.
   known.fill(0);this.west.fill(W);this.east.fill(0);
   for(const p of this.items){
    const x=1+Math.floor(p.x/sx),y=1+Math.floor(p.y/sy);
    const lo=Math.max(1,x-2),hi=Math.min(W-1,x+3);
    for(let j=Math.max(1,y-2);j<=Math.min(H-2,y+2);j++)this.markRow(known,j,lo,hi)
   }
  }
  // Mark the swept-disc clearance, not a body's bounding rectangle.
  // Continuous segment tests also cover thin or rotated walls.
  const r=sim.size*.049,span=Math.max(sx,sy);
  const faces=this.faces??=new PressureFaces();
  if(!occupancyOnly)this.ensureFaces(sim,solids);
  if(!occupancyOnly&&!this.local149){this.west.fill(1);this.east.fill(W-1)}
  const {west,east}=this;
  const probe=this.probe??={};probe.r=r;
  const one=this.one??=[];
  const raster=this.raster??=new WeakMap();
  for(const b of solids){
   const {min,max}=b.bounds;one[0]=b;
   const index=occupancyOnly||b.parts.length<=12?null:solids.length===1?this.index:
    (this.partIndex??=new PressureIndex()).build(one,sim,span,faces);
   const proximity=sim.grab?.members.has(b)?2:1;
   const i0=Math.max(1,Math.floor(min.x/sx)-1),i1=Math.min(W-2,Math.ceil(max.x/sx)+2);
   const j0=Math.max(1,Math.floor(min.y/sy)-1),j1=Math.min(H-2,Math.ceil(max.y/sy)+2);
   // Recompose every footprint into a clean grid. Vacated cells and
   // overlapping solids then need no invalidation list. Unknown cells
   // (lazy query) are filled on first use, including later full floods.
   let stamp;
   if(!options144.undo3&&(b.isSleeping||b.isStatic)&&!b.art.flex&&!b.art.relax){
    stamp=raster.get(b);
    if(!stamp||stamp.mesh!==b.art.mesh||stamp.parts!==b.parts||stamp.area!==b.area||
       stamp.w!==b.art.width||stamp.h!==b.art.height||stamp.kind!==b.art.kind||
       stamp.x!==b.position.x||stamp.y!==b.position.y||
       stamp.angle!==b.angle||stamp.r!==r||stamp.sx!==sx||stamp.sy!==sy||stamp.scale!==b.art.s||
       stamp.i0!==i0||stamp.i1!==i1||stamp.j0!==j0||stamp.j1!==j1){
     stamp={mesh:b.art.mesh,parts:b.parts,area:b.area,w:b.art.width,h:b.art.height,kind:b.art.kind,
      x:b.position.x,y:b.position.y,angle:b.angle,r,sx,sy,scale:b.art.s,i0,i1,j0,j1,
      hit:new Uint8Array(Math.max(0,i1-i0+1)*Math.max(0,j1-j0+1))};raster.set(b,stamp)
    }
   }
   const c=Math.cos(b.angle),s=Math.sin(b.angle);
   const mask=sim.shapes.pressureMask(b,r),d=b.art.s/sim.shapes.N,radius=r/d;
   const x0=b.position.x,y0=b.position.y;
   for(let j=j0;j<=j1;j++)for(let i=Math.max(i0,west[j]),end=Math.min(i1+1,east[j]);i<end;i++){
    const k=j*W+i;
    if(occupancyOnly?!known[k]:reuse&&known[k])continue;
    near[k]=Math.max(near[k],proximity);
    if(!free[k])continue;
    const lane=(j-j0)*(i1-i0+1)+i-i0;
    if(stamp&&stamp.hit[lane]){if(stamp.hit[lane]&2)free[k]=0;continue}
    const x=(i-.5)*sx-x0,y=(j-.5)*sy-y0;
    const u=c*x+s*y,v=c*y-s*x;
    if(mask?sim.shapes.pressureCell(b.art.mesh,mask,d,u,v,radius):
       b.art.mesh?sim.shapes.probe(b,u,v,r,"occupancy"):
       this.inside(b.art,u,v,r)){
     free[k]=0;if(stamp)stamp.hit[lane]=2;continue
    }
    if(stamp)stamp.hit[lane]=1
   }
   if(occupancyOnly)continue;
   for(let j=j0;j<=j1;j++)for(let i=Math.max(i0,west[j]),end=Math.min(i1+1,east[j]);i<end;i++){
    const k=j*W+i;
    if(!free[k])continue;
    const lane=(j-j0)*(i1-i0+1)+i-i0;
    // Low bits are occupancy. Upper bits remember tested directions
    // and the result for this solid only. Blade gates are never cached.
    const cache=stamp?stamp.hit[lane]:0;
    if(cache)links[k]|=(cache>>4)&5;
    const px=(i-.5)*sx,py=(j-.5)*sy;
    if(px>max.x+r||py>max.y+r)continue;
    const right=free[k+1]&&!(links[k]&1)&&!(cache&4)&&py>=min.y-r&&px+sx>=min.x-r;
    const down=free[k+W]&&!(links[k]&4)&&!(cache&8)&&px>=min.x-r&&py+sy>=min.y-r;
    if(!right&&!down)continue;
    probe.x=px;probe.y=py;
    const hits=index?index.query(probe,span,one):one;
    if(!hits?.length)continue;
    if(right){
     const hit=faces.blocked(probe,sx,0,hits);
     if(hit)links[k]|=1;
     if(stamp)stamp.hit[lane]|=hit?20:4
    }
    if(down){
     const hit=faces.blocked(probe,0,sy,hits);
     if(hit)links[k]|=4;
     if(stamp)stamp.hit[lane]|=hit?72:8
    }
   }
  }
  one.length=0;
  if(occupancyOnly){if(stats)stats.field+=performance.now()-start;return}
  for(let j=1;j<H-1;j++)for(let k=j*W+west[j],end=j*W+east[j];k<end;k++){
   const blocked=links[k];links[k]&=10;
   if(!free[k])continue;
   if(free[k+1]&&!(blocked&1)){links[k]|=1;links[k+1]|=2}
   if(free[k+W]&&!(blocked&4)){links[k]|=4;links[k+W]|=8}
  }
  if(stats)stats.field+=performance.now()-start
 }
 // A chain may span the whole bed. Give grains leaving a blade at
 // least one tick outside its tip before they can flow back over it.
 // Only affect transfer links. Ordinary rolling and cursor travel stay free.
 guard(sim){
  const {W,H,sx,sy,links,mouth}=this;
  this.blade=false;
  if(sim.grab?.parts.length!==1)return;
  const b=sim.grab.parts[0].b;
  if(b.isSensor||b.pocket)return;
  const prev=sim.barriers.list.includes(b)?sim.barriers.old.get(b):null;
  const a=b.angle+(b.art.width>=b.art.height?0:Math.PI/2);
  const c=Math.cos(a),s=Math.sin(a);
  const mid=b.position.x*c+b.position.y*s,normal=b.position.y*c-b.position.x*s;
  const before=prev?prev.y*c-prev.x*s:normal;
  const half=Math.max(b.art.width,b.art.height)*b.art.s*.5;
  if(half<sim.size*.5)return;
  this.blade=true;
  this.tx=c;this.ty=s;this.mid=mid;
  this.tolerance=half+sim.size*.053+(prev?Math.abs(mid-prev.x*c-prev.y*s):0);
  const fast=Math.abs(before-normal)>sim.size*.3;
  const span=half+sim.size*.034;
  const xStep=c*sx,yStep=s*sy;
  const reach=span+Math.max(Math.abs(xStep),Math.abs(yStep));
  let minus=0,plus=0;
  mouth.fill(0);
  // For a horizontal tool every row has the same mouth. Only the
  // free-space count at its centre and the swept rows depend on y.
  if(s===0&&c===1){
   for(let j=1;j<H-1;j++){
    if(Math.abs((j-.5)*sy-normal)>=sx*.5)continue;
    for(let i=1;i<W-1;i++){
     const u=(i-.5)*sx-mid;
     if(!this.free[j*W+i]||Math.abs(u)<span)continue;
     if(u<0)minus++;else plus++
    }
   }
   for(let i=1;i<W-1;i++){
    const u=(i-.5)*sx-mid;
    if(Math.abs(u)<span)continue;
    let bits=0;
    if(Math.abs(u)<=reach){
     if(Math.abs(u+sx)<span)bits|=1;
     if(Math.abs(u-sx)<span)bits|=2
    }
    if(u<0?minus<9:plus<9)bits|=16;
    mouth[W+i]=bits
   }
   for(let j=1;j<H-1;j++){
    if(j>1)mouth.copyWithin(j*W,W,2*W);
    const y=(j-.5)*sy;
    if(fast&&y>=Math.min(before,normal)-sy&&y<=Math.max(before,normal)+sy){
     for(let k=j*W+1;k<(j+1)*W-1;k++)links[k]&=~(mouth[k]&3)
    }
   }
   return
  }
  for(let j=1;j<H-1;j++){
   const y=(j-.5)*sy,v=y*s-mid;
   for(let i=1;i<W-1;i++){
    const x=(i-.5)*sx,u=x*c+v;
    if(Math.abs(u)<span)continue;
    const k=j*W+i;
    if(Math.abs(u)<=reach){
     let bits=0;
     if(Math.abs(u+xStep)<span)bits|=1;
     if(Math.abs(u-xStep)<span)bits|=2;
     if(Math.abs(u+yStep)<span)bits|=4;
     if(Math.abs(u-yStep)<span)bits|=8;
     mouth[k]=bits;
     const t=y*c-x*s;
     if(fast&&t>=Math.min(before,normal)-sy&&t<=Math.max(before,normal)+sy)links[k]&=~bits
    }
    if(this.free[k]&&Math.abs(y*c-x*s-normal)<sx*.5){
     if(u<0)minus++;else plus++
    }
   }
  }
  if(minus<9||plus<9){
   for(let j=1;j<H-1;j++)for(let i=1;i<W-1;i++){
    const u=(i-.5)*xStep+(j-.5)*yStep-mid;
    if(u<=-span&&minus<9||u>=span&&plus<9)mouth[j*W+i]|=16
   }
  }
 }
 // Reserve nearby space first. A small mismatch between an irregular
 // packing and the lattice should never move distant sleeping grains.
 assign(items,solids,sim){
  const {W,sx,sy,at,free,owner,near,extra,offset}=this;
  let count=0;
  for(let a=0;a<items.length;a++){
   const p=items[a],k=1+Math.floor(p.x/sx)+(1+Math.floor(p.y/sy))*W;
   at[a]=k;this.fill[k]++;
   if(free[k]&&!owner[k])owner[k]=a+1;
   else extra[count++]=a
  }
  const probe={};
  let end=0;
  for(let i=0;i<count;i++){
   const a=extra[i],p=items[a],k=at[a];
   probe.x=p.x;probe.y=p.y;probe.r=p.r*.89;
   let best=Infinity,dest=0;
   for(let z=0;z<8;z++){
    const t=k+offset[z];
    if(!free[t])continue;
    const x=(t%W-.5)*sx-p.x,y=(Math.floor(t/W)-.5)*sy-p.y;
    const cost=x*x+y*y+(owner[t]?4*sx*sy:0);
    if(cost>=best)continue;
    if(near[k]){
     if(!this.indexReady)this.ensureFaces(sim,solids);
     const hits=this.index?this.index.query(probe,Math.max(Math.abs(x),Math.abs(y)),solids):solids;
     if(hits?.length&&this.faces.blocked(probe,x,y,hits))continue
    }
    best=cost;dest=t
   }
   if(dest&&!owner[dest]){owner[dest]=a+1;at[a]=dest}
   else{
    if(!free[k])at[a]=dest;
    if(at[a])extra[end++]=a
   }
  }
  return end
 }
 // Within a pressure step ownership only grows and blade gates only
 // close. Save exact, unweighted distances separately from the mutable
 // routing costs. A removed outlet or edge can only affect cells whose
 // previous shortest paths led back to it. Mark those distances by ~d.
 changed(k){
  const field=this.field;
  if(field[k]<0||field[k]===UNREACHABLE)return;
  field[k]=~field[k];this.queue[this.dirty++]=k
 }
 repair(){
  const {field,links,queue,W,path}=this;
  const cap=field.length>>2;
  let count=this.dirty;
  for(let i=0;i<count;i++){
   if(count>cap)return false;
   const k=queue[i],d=(~field[k])+1;
   if(field[k-1]===d&&(links[k-1]&1)){field[k-1]=~d;queue[count++]=k-1}
   if(field[k+1]===d&&(links[k+1]&2)){field[k+1]=~d;queue[count++]=k+1}
   if(field[k-W]===d&&(links[k-W]&4)){field[k-W]=~d;queue[count++]=k-W}
   if(field[k+W]===d&&(links[k+W]&8)){field[k+W]=~d;queue[count++]=k+W}
  }
  // Reseed from still reachable neighbours. Their distances can differ,
  // so process all improvements, including revisits. A sealed component
  // has no seeds. Fall back to the full flood for a large affected region.
  let tail=0;
  for(let i=0;i<count;i++){
   const k=queue[i],bits=links[k];
   let best=UNREACHABLE;
   if((bits&1)&&field[k+1]>=0)best=field[k+1];
   if((bits&2)&&field[k-1]>=0&&field[k-1]<best)best=field[k-1];
   if((bits&4)&&field[k+W]>=0&&field[k+W]<best)best=field[k+W];
   if((bits&8)&&field[k-W]>=0&&field[k-W]<best)best=field[k-W];
   if(best<UNREACHABLE){field[k]=best+1;path[tail++]=k}
   else field[k]=UNREACHABLE
  }
  for(let i=0;i<tail;i++){
   if(tail>cap)return false;
   const k=path[i],d=field[k]+1;
   if(field[k-1]>d&&(links[k-1]&1)){field[k-1]=d;path[tail++]=k-1}
   if(field[k+1]>d&&(links[k+1]&2)){field[k+1]=d;path[tail++]=k+1}
   if(field[k-W]>d&&(links[k-W]&4)){field[k-W]=d;path[tail++]=k-W}
   if(field[k+W]>d&&(links[k+W]&8)){field[k+W]=d;path[tail++]=k+W}
  }
  return true
 }
 // Flood from free space through open faces. A full, disconnected
 // component has no route and cannot borrow capacity across a wall.
 distances(reuse=false){
  if(!reuse||!this.repair())this.flood();
  this.dirty=0;
  this.dist.set(this.field)
 }
 flood(){
  const {field:dist,links,owner,queue,free,W}=this;
  let tail=0;
  if(this.items.length*4<free.length){
   // Reverse BFS starts on occupied cells with an open edge to a
   // vacancy. Closed cells have no links and are never route endpoints.
   // Consult current owners, including all transfers since the last repair.
   dist.fill(0);
   for(let i=0;i<this.items.length;i++){
    const k=this.at[i];if(owner[k]!==i+1)continue;
    const bits=links[k];
    if(bits&1&&!owner[k+1]||bits&2&&!owner[k-1]||bits&4&&!owner[k+W]||bits&8&&!owner[k-W]){
     dist[k]=1;queue[tail++]=k
    }else dist[k]=UNREACHABLE
   }
  }else{
   dist.fill(UNREACHABLE);
   for(let k=W;k<free.length-W;k++)if(free[k]&&!owner[k]){
    dist[k]=0;
    if(owner[k-1]||owner[k+1]||owner[k-W]||owner[k+W])queue[tail++]=k
   }
  }
  for(let head=0;head<tail;head++){
   const k=queue[head],d=dist[k]+1;
   if((links[k-1]&1)&&dist[k-1]>d){dist[k-1]=d;queue[tail++]=k-1}
   if((links[k+1]&2)&&dist[k+1]>d){dist[k+1]=d;queue[tail++]=k+1}
   if((links[k-W]&4)&&dist[k-W]>d){dist[k-W]=d;queue[tail++]=k-W}
   if((links[k+W]&8)&&dist[k+W]>d){dist[k+W]=d;queue[tail++]=k+W}
  }
 }
 // Distances are lower bounds as more outlets are reserved. Repair
 // stale labels locally by backing up to the last branch. Each link
 // shifts a real neighbour, working back from the confirmed vacancy.
 transfer(a,budget){
  const {dist,links,owner,cost,load,path,at,dx,dy,moved,W}=this;
  let k=at[a],len=0;
  if(dist[k]>=UNREACHABLE)return budget;
  if(this.fast){
   const remaining=this.fast.route(k,budget,W,dist.byteOffset,owner.byteOffset,path.byteOffset,
    links.byteOffset,cost.byteOffset,load.byteOffset);
   if(remaining<0)return remaining===-1?-1:-2-remaining;
   budget=remaining;k=this.fast.result[0];len=this.fast.result[1]
  }else while(owner[k]){
   if(--budget<=0)return -1;
   let best=UNREACHABLE,dest=0;
   const bits=links[k];
   if(bits&1){best=dist[k+1]+cost[k+1];dest=k+1}
   if(bits&2){const n=dist[k-1]+cost[k-1];if(n<best||n===best&&load[k-1]<load[dest]){best=n;dest=k-1}}
   if(bits&4){const n=dist[k+W]+cost[k+W];if(n<best||n===best&&load[k+W]<load[dest]){best=n;dest=k+W}}
   if(bits&8){const n=dist[k-W]+cost[k-W];if(n<best||n===best&&load[k-W]<load[dest]){best=n;dest=k-W}}
   if(best>=dist[k]){
    if(best>=UNREACHABLE&&!len)return budget;
    dist[k]=Math.min(UNREACHABLE,best+1);
    if(len)k=path[--len];
   }else{
    path[len++]=k;k=dest
   }
  }
  // Internal owner/path arrays are provisional. Stop before committing a
  // grain to the outer ring. move() can then replay from original items.
  if(this.local149&&!this.interior149(k)){this.expand149=true;return budget}
  this.changed(k);
  this.transfers+=len;
  for(let i=len-1;i>=0;i--){
   const prev=path[i],id=owner[prev]-1;
   owner[k]=id+1;at[id]=k;moved[id]=1;
   // Favour less busy routes. A constricted passage gets a higher
   // traversal cost, but remains available if it is the only way out.
   if(++load[prev]%5===0)cost[prev]=1;
   if(this.blade&&load[prev]>1&&(this.mouth[prev]&16))cost[prev]=3;
   this.gate(id,k);
   if(Math.abs(k-prev)===1)dx[prev]+=k-prev;
   else dy[prev]+=(k-prev)/W;
   k=prev
  }
  owner[k]=a+1;at[a]=k;moved[a]=1;
  this.gate(a,k);
  this.count++;
  return budget
 }
 gate(id,k){
  if(!this.blade||!(this.mouth[k]&this.links[k]))return;
  const p=this.items[id];
  if(Math.abs(this.tx*p.x+this.ty*p.y-this.mid)<=this.tolerance){
   this.changed(k);this.links[k]&=~this.mouth[k]
  }
 }
 crowded(k){
  const {W,fill,free}=this;
  let amount=0,space=0;
  for(let i=k-W;i<=k+W;i+=W){
   amount+=fill[i-1]+fill[i]+fill[i+1];
   space+=free[i-1]+free[i]+free[i+1]
  }
  // In a narrow slit between resting cubes the lattice can be one slot
  // short even without compression. Re-routing that last grain over and
  // over fights gravity. Keep single-slot precision next to a held tool.
  return amount-space>=(space<=3&&this.near[k]===2?1:4)
 }
 move(sand,sim,solids,press,whole=false){
  const {items}=sand;
  this.time=sim.t;this.items=items;this.prepare(sim,items.length);
  // A few grains of ash among many shards rarely need routing. The
  // initial assignment uses occupancy, not the transfer graph. Build
  // exactly the same links and guards if a transfer really starts.
  // Reservation, coverage and clearance are independent of material.
  // A sparse mixed bed may defer links but retains the full flood.
  const mixedSparse=use151_3&&!sand.ashOnly&&items.length*8<this.free.length;
  const lazy=(items.length<256||!options144.undo3)&&solids.length>=8&&(sand.ashOnly||mixedSparse);
  this.local149=opt149_5&&!whole&&lazy&&sand.ashOnly&&items.length*20<this.free.length;
  this.expand149=false;
  this.geometry(sim,solids,lazy);
  if(!lazy)this.guard(sim);
  const stats=sim.profile?.sand,start=stats&&performance.now();
  const end=this.assign(items,solids,sim);
  if(stats)stats.field+=performance.now()-start;
  const {W,H,sx,sy,at,extra,moved,near,owner}=this;
  this.pending=false;this.backlog=0;
  if(!end)return;
  // Most ordinary heaps are below the overload threshold. In particular
  // never stir a second sleeping pile just because a tool moved elsewhere.
  let started=false;
  const interval=12000;
  let budget=interval,passes=0;
  for(let i=0;i<end;i++){
   const a=extra[i],k=at[a];
   if(!(press&&near[k]===2)&&((items[a].rest&&near[k]!==2)||!this.crowded(k)))continue;
   if(!started){
    if(lazy){this.geometry(sim,solids,false,use151_2);this.guard(sim)}
    this.distances();started=true
   }
   // Cap repair work per tick. Under a deep press a fresh reverse
   // flood is cheaper than continually repairing every old label.
   if(budget<=0){
    if(++passes>=24){this.pending=true;break}
    this.distances(true);this.cost.fill(0);budget=interval;
   }
   budget=this.transfer(a,budget);
   if(this.expand149)return this.move(sand,sim,solids,press,true);
   // Retry an unfinished route against a fresh field. Only a complete
   // chain can change ownership, so we never lose a grain on timeout.
   if(budget<0)i--;
   if(this.count>=Math.max(128,items.length*(sand.longStroke ? .11 : .08))){this.pending=true;break}
  }
  if(!this.count)return;
  // In an instantaneous sweep several dozen grains can share a site.
  // Until their turn to drain, keep the redundant copies out of the
  // pair solve. They still see gravity, solid walls and the viewport.
  if(this.pending&&sim.grab){
   for(let i=0;i<end;i++){
    const a=extra[i],k=at[a];
    if(!moved[a]&&near[k]===2&&this.fill[k]>3){
     extra[this.backlog++]=a;moved[a]=2;items[a].rest=false
    }
   }
  }
  // Recheck local capacity next tick, even with no new pointer events.
  // Stop as soon as there are no transfers or reachable vacancies.
  this.pending=true;
  const {w,h}=sim;
  for(let k=W+1;k<(H-1)*W;k++){
   const id=owner[k]-1;
   if(id<0||moved[id]!==1)continue;
   const p=items[id];
   // Keep the visible grain centres irregular, but only away from solids.
   // Do not turn large pressure corrections into kinetic energy.
   const d=near[k]?0:.16;
   const x=(k%W-.5+d*((id*37%31)/31-.5))*sx;
   const y=(Math.floor(k/W)-.5+d*((id*57%41)/41-.5))*sy;
   p.x=clamp(x,p.r,w-p.r);p.y=clamp(y,p.r,h-p.r);
   p.rest=false;p.support=0
  }
 }
}

class SandDensity {
 constructor(){
  this.field=new PackingGrid();this.first=new PackingGrid();this.second=new PackingGrid()
 }
 sample(sand,sim){
  const {w,h,grab}=sim,pitch=sim.size*.5;
  this.field.sample(sand,pitch,0,0,w,h);
  this.peak=this.field.peak;this.face=null;
  // A 10px gap under a bar would look three times less dense in a
  // 30px cell. Supplement the field with strips along its long faces.
  // Only measure the straight, solid part of a beam. Line strokes have
  // rounded caps. The mesh stores contiguous spans in horizontal rows.
  if(grab?.parts.length!==1)return this;
  const {b}=grab.parts[0],m=b.art.mesh;
  if(b.isSensor||!m||m.primitive==='ellipse'||Math.abs(Math.sin(2*b.angle))>1e-5)return this;
  let {left,right,top,bottom}=m;
  if(right-left>=bottom-top){
   for(const row of m.rects){
    left=Math.max(left,row.x);right=Math.min(right,row.x+row.w)
   }
   if(right-left<(m.right-m.left)/2)return this
  }else{
   const span=m.rects.find(row=>row.w===right-left&&row.h>=(bottom-top)/2);
   if(!span)return this;
   top=span.y;bottom=top+span.h
  }
  const scale=b.art.s/sim.shapes.N,c=Math.round(Math.cos(b.angle)),s=Math.round(Math.sin(b.angle));
  const u=((left+right)/2-m.cx)*scale,v=((top+bottom)/2-m.cy)*scale;
  const x=b.position.x+c*u-s*v,y=b.position.y+s*u+c*v;
  const ex=(c?right-left:bottom-top)*scale/2,ey=(c?bottom-top:right-left)*scale/2;
  const l=Math.max(0,x-ex),r=Math.min(w,x+ex),t=Math.max(0,y-ey),d=Math.min(h,y+ey);
  let first,second;
  if(ex>=ey){
   first=this.first.sample(sand,pitch,l,Math.max(0,t-pitch),r,t);
   second=this.second.sample(sand,pitch,l,d,r,Math.min(h,d+pitch))
  }else{
   first=this.first.sample(sand,pitch,Math.max(0,l-pitch),t,l,d);
   second=this.second.sample(sand,pitch,r,t,Math.min(w,r+pitch),d)
  }
  this.face=(first?.peak||0)>(second?.peak||0)?first:second||first;
  if(this.face)this.peak=Math.max(this.peak,this.face.peak);
  return this
 }
}

// Cache support flags and contact counts only in regions of resting sand.
// The grid itself is rebuilt: body collision queries still need every
// grain, and no dynamic constraint is ever reused between predictions.
class SupportCache {
 constructor(capacity,cells,indices,flags){
  this.length=0;
  this.ids=new Uint32Array(capacity);
  this.cell=indices||new Int32Array(capacity);
  this.x=new Float64Array(capacity);
  this.y=new Float64Array(capacity);
  this.contacts=new Uint32Array(capacity);
  this.dirty=flags||new Uint8Array(cells);
  this.words=new DataView(this.dirty.buffer,this.dirty.byteOffset,this.dirty.byteLength)
 }
 mark(cell,cols){
  const flags=this.dirty;
  if(flags[cell]===SOURCE)return;
  // Changes affect the 3x3 neighbourhood. Include the next ring for
  // pairs where the later endpoint supplies an earlier grain's support.
  for(let dy=-2;dy<=2;dy++){
   const k=cell+dy*cols;
   for(let dx=-2;dx<=2;dx++){
    const level=Math.abs(dx)===2||Math.abs(dy)===2?BORDER:ACTIVE;
    if(flags[k+dx]<level)flags[k+dx]=level
   }
  }
  flags[cell]=SOURCE
 }
 // During a burst neighbouring grains repeatedly touch the same 5x5
 // patch. OR a row at a time. Bit 0 marks the rim, bit 1 the inner
 // square, bit 2 an already expanded centre. A rim crossing an inner
 // square is still active, but is not itself an expanded centre.
 markBatch(cell,cols){
  const flags=this.dirty;
  if(flags[cell]&4)return;
  const first=cell-cols*2-2,last=cell+cols*2-2;
  if(first<0||last+4>=flags.length){
   // A predicted centre can temporarily leave the world.
   for(let j=first;j<=last;j+=cols)for(let k=0;k<5;k++)
    flags[j+k]|=j===first||j===last||k===0||k===4?BORDER:ACTIVE
  }else{
   const {words}=this;
   for(let j=first;j<=last;j+=cols){
    const mask=j===first||j===last?0x01010101:0x02020201;
    words.setUint32(j,words.getUint32(j,true)|mask,true);
    flags[j+4]|=BORDER
   }
  }
  flags[cell]|=4
 }
 begin(sand,n,pitch,full){
  const {work,cols,rows,locked,x,y,seat,degree}=sand;
  const {ids,cell,dirty,contacts}=this;
  const cold=!this.length,batch=sand.burst||sand.batchWake!==false&&n>=256;
  if(cold)cell.fill(0);
  else dirty.fill(0,0,cols*rows);
  for(let a=0;a<n;a++){
   const i=full?a:work[a],k=2+Math.floor(x[i]/pitch)+cols*(2+Math.floor(y[i]/pitch));
   const old=cell[i];
   if(cold)dirty[k]=SOURCE;
   else if(!old||!locked[i]||x[i]!==this.x[i]||y[i]!==this.y[i]){
    if(batch){
     if(old&&old!==k)this.markBatch(old,cols);
     this.markBatch(k,cols)
    }else{
     if(old&&old!==k)this.mark(old,cols);
     this.mark(k,cols)
    }
   }
   // Negative entries belong to this scan. Positive ones left over
   // from the last scan are departures (including a shrinking work set).
   cell[i]=-k;
   // NaN forces a recheck on the transition from moving to locked.
   this.x[i]=locked[i]?x[i]:NaN;
   this.y[i]=y[i];
   contacts[i]=(degree[i]<<3)|seat[i]
  }
  for(let a=0;a<this.length;a++){
   const i=ids[a];
   if(cell[i]>0){
    if(batch)this.markBatch(cell[i],cols);
    else this.mark(cell[i],cols);
    cell[i]=0
   }
  }
  this.length=n
 }
 finish(sand,n,full){
  const {seat,degree,work}=sand;
  const {ids,cell,dirty,contacts}=this;
  for(let a=0;a<n;a++){
   const i=full?a:work[a],k=-cell[i];
   ids[a]=i;cell[i]=k;
   // Border contributions are partial. Keep the last complete result.
   if(dirty[k]<ACTIVE){degree[i]=contacts[i]>>3;seat[i]=contacts[i]&7}
  }
 }
}
function diskRadius(b){
 const o=b.art;
 return b.circleRadius||(o.mesh?.primitive==='ellipse'&&o.width===o.height?o.width*o.s*.5:0)
}
// Heights expressed in the frame of gravity. Sample a strip several grains
// wide so an isolated bump or a falling grain cannot start a slide.
const START_GRADE=Math.tan(38*Math.PI/180),STOP_GRADE=Math.tan(31*Math.PI/180);
class SandSlopes {
 constructor(sim,gx,gy){
  const pitch=this.pitch=sim.size*.154;
  this.origin=Math.min(0,gy*sim.w)+Math.min(0,-gx*sim.h);
  const n=Math.ceil((Math.abs(gy)*sim.w+Math.abs(gx)*sim.h)/pitch)+1;
  this.top=new Int32Array(n);
  this.depth=new Float64Array(n);
  this.direction=new Int8Array(n);
  this.level=new Float64Array(n);this.level.fill(Infinity);
  this.attempts=new Uint8Array(n);
  this.head=new Int32Array(n);
  this.step=0
 }
 release(sand,solids,gx,gy,gravity,held){
  const {items,locked,quiet,degree}=sand;
  const {pitch,depth,top,direction,level,attempts,origin}=this;
  if(!this.next||this.next.length<items.length)this.next=new Int32Array(items.length*2);
  const {head,next}=this;
  const core=sand.core?.count?sand.core:null;
  head.fill(-1);
  if(core)core.seed(this,sand,gx,gy);else depth.fill(Infinity);
  // Retain a linked list per strip for the surface pass. Ignore spray
  // and fast movers, but include sleeping neighbours in the profile.
  const limit=core?core.length:items.length;
  for(let a=0;a<limit;a++){
   const i=core?core.ids[a]:a,p=items[i];
   if(!locked[i]&&(!degree[i]||p.vx*p.vx+p.vy*p.vy>pitch*pitch*.038))continue;
   const k=Math.floor((p.x*gy-p.y*gx-origin)/pitch);
   next[i]=head[k];head[k]=i;
   const v=p.x*gx+p.y*gy-p.r;
   if(v<depth[k]||v===depth[k]&&i<top[k]){depth[k]=v;top[k]=i}
  }
  let released=0;
  for(let k=0;k<depth.length;k++){
   const mid=depth[k];
   if(!Number.isFinite(mid)){direction[k]=0;continue}
   let grade=0,dir=0;
   for(let j=-1;j<=1;j+=2){
    const a=depth[k+j],b=depth[k+2*j],c=depth[k+3*j],d=depth[k+4*j];
    if(!Number.isFinite(a+b+c+d))continue;
    if(Math.max(Math.abs(mid-a),Math.abs(b-a),Math.abs(c-b),Math.abs(d-c))>pitch*4.5)continue;
    // Least-squares slope of five consecutive samples. The sign of
    // direction indicates downhill, magnitude 2 is a pending start.
    const g=(2*(d-mid)+c-a)/(10*pitch);
    const grain=items[top[k]];
    const hold=grain.bond?1+grain.bond*1.35:grain.kind==='powder'?.82:grain.kind==='ash'?.91:grain.kind==='snow'?1.4:1;
    if(g>grade&&g>=(direction[k]===j?STOP_GRADE:START_GRADE)*hold){grade=g;dir=j}
   }
   if(!dir){direction[k]=0;level[k]=Math.max(level[k],mid);continue}
   // At the toe of a confined bank the bed already reaches a wall.
   // Do not feed extra lateral velocity into this compressed wedge.
   const end=dir<0?0:depth.length-2;
   if(Math.abs(k-end)<=15){
    // Check continuity over at most three profile widths. The last
    // partial strip at the edge need not be wide enough for a grain.
    let confined=true;
    for(let b=k+5*dir;(end-b)*dir>=1;b+=dir){
     if(!Number.isFinite(depth[b])){confined=false;break}
    }
    if(confined)continue
   }
   const i=top[k],p=items[i];
   if(p.support||(sand.workCount<items.length&&sand.tiles[sand.tileOf[i]]!==ACTIVE))continue;
   if(direction[k]!==dir&&direction[k]!==dir*2){direction[k]=dir*2;continue}
   // Do not keep kicking a jammed crest. Rearm after a fresh layer
   // has accumulated. Only an ongoing slip uses the lower stop grade.
   if(level[k]-mid>pitch*.7){level[k]=mid;attempts[k]=0}
   if(attempts[k]>=3)continue;
   let blocked=false;
   for(const body of solids){
    const {min,max}=body.bounds;
    // A held tool can keep a bank under pressure without moving.
    // Leave the outlet fans at both ends to the displacement solver.
    const pad=held?.has(body)?Math.max(max.x-min.x,max.y-min.y,pitch*1.6):pitch*1.6;
    if(p.x>=min.x-pad&&p.x<=max.x+pad&&p.y>=min.y-pad&&p.y<=max.y+pad){blocked=true;break}
   }
   if(blocked)continue;
   let count=0;
   // Free the skin of the bank only. Supply the missing downhill
   // component across gravity, never move grains through neighbours.
   // Gravity, friction and collision resolution handle the descent.
   const speed=pitch*.25*Math.sqrt(Math.min(1.6,gravity)*clamp(grade,.76,1.3));
   for(let j=head[k];j>=0;j=next[j]){
    const grain=items[j];
    if(grain.support)continue;
    const u=(grain.x*gy-grain.y*gx-origin)/pitch-k;
    const at=grain.x*gx+grain.y*gy-grain.r-mid;
    if(at>pitch*(.91+dir*(u-.5)*Math.min(grade,1.5)))continue;
    const dv=speed-dir*(grain.vx*gy-grain.vy*gx);
    if(dv<=0||dv>speed*1.35)continue;
    grain.vx+=gy*dir*dv;grain.vy-=gx*dir*dv;
    locked[j]=quiet[j]=0;grain.rest=false;count++
   }
   if(!count)continue;
   direction[k]=dir;attempts[k]++;released+=count
  }
  return released>0
 }
}

// Compiled from tools/contacts.wat. The optional module operates directly
// on the typed arrays. Keep the scalar path for CSP and small scenes.
// One candidate index and three doubles, including alignment padding.
// One shared scratch area for up to 24 neighbours in traversal order.
const BURST_BYTES=24*32;
let contactModule;
function contactBuffers(cap,cells){
 if(!cells||cap<1024||contactModule===null)return null;
 try{
  if(!contactModule){
   const code='AGFzbQEAAAABPgNgFn9/f39/f39/f39/f3x8f39/f39/fHwAYBN/f39/f39/f39/f39/f39/fHx8AX9gCn9/f39/f39/fHwAAhABBHNhbmQGbWVtb3J5AgABAwUEAAEBAgciBAdwcm9qZWN0AAAEc2NhbgABBWJ1cnN0AAIFd2FsbHMAAwr8GgSNCyEBfwF/AX8BfwF8AXwBfAF8AXwBfAF/AX8BfwF/AXwBfAF8AXwBfAF8AXwBfAF8AXwBfAF8AXwBfAF8AXwBfwF/AX8gDgRAIAghFkECIRcCQANAIAggCUYNASAIKAIAISAgCCgCBCEhIAggCmohCCATRQRAIA4gIGotAAAgDiAhai0AAHEhFyAXQQFGIBdBCE9yDQELICBBA3QhIiAhQQN0ISMgACAiaisDACIkIAAgI2orAwAiJqEhKCABICJqKwMAIiUgASAjaisDACInoSEpIAQgImorAwAgBCAjaisDAKAhKyAoICiiICkgKaKgISogKkS7vdfZ33zbPWMgKiArICuiRJqZmZmZmfU/omRyDQAgKp8hKiAqICuhIR8gFCEeIBNFBEAgECAiaisDACAQICNqKwMApEQAAAAAAAAAACAXGyEeCyACICJqKwMAIAIgI2orAwChIRwgAyAiaisDACADICNqKwMAoSEdIB9EAAAAAAAAAABkBEAgHyArRHsUrkfhesQ/oiAeomQNASAcIByiIB0gHaKgICsgK6JE16NwPQrX8z+iZA0BIB+aIB6iRHE9CtejcO0/oiEsBSAfmiArRClcj8L1KMw/oqREzczMzMzM3D+iISwLIBdBAkYEQCAPICBqLQAAIRggDyAhai0AACEZIBggGUsEQCAPICFqIBg6AAAFIA8gIGogGToAAAsLICggKqMhKCApICqjISkgEwRARAAAAAAAAOA/ITIgFSEuBSASICJqKwMAIRogEiAjaisDACEbIBsgGiAboKMhMkTsUbgeheuxPyAeokR7FK5H4Xp0PyARICJqKwMAIBEgI2orAwCgoqAhLgtEAAAAAAAA8D8gMiAFICFqLQAAGyEyRAAAAAAAAAAAIDIgBSAgai0AABshMkQAAAAAAADwPyAyoSEzICsgLqIhLiApIByiICggHaKhIS0gLpogLiAtpKUhLSAoICyiICkgLaKgITAgKSAsoiAoIC2ioSExIAAgImogJCAwIDKioDkDACABICJqICUgMSAyoqA5AwAgACAjaiAmIDAgM6KhOQMAIAEgI2ogJyAxIDOioTkDAAwACwsgFiEICwJAA0AgCCAJRg0BIAgoAgAhICAIKAIEISEgCCAKaiEIICBBA3QhIiAhQQN0ISMgACAiaisDACIkIAAgI2orAwAiJqEhKCABICJqKwMAIiUgASAjaisDACInoSEpIAQgImorAwAgBCAjaisDAKAhKyAoICiiICkgKaKgISogKiArICuiZg0AICqfISogKkSN7bWg98awPmMEQEQAAAAAAADwP0QAAAAAAADwvyAgQQFxGyEoRAAAAAAAAAAAISkFICggKqMhKCApICqjISkLICsgKqEhLCAFICBqITQgBSAhaiE1IAcgIEEBdGovAQBBA08gByAhQQF0ai8BAEEDT3EhNiALIDYgLCArRJqZmZmZmbk/omRxcQRAIDQtAAAgNS0AAHIEQCA0QQA6AAAgNUEAOgAAIAYgIGpBADoAACAGICFqQQA6AAALCyApIAIgImorAwAgAiAjaisDAKGiICggAyAiaisDACADICNqKwMAoaKhIS0gLESPwvUoXI/SP0SPwvUoXI/CPyA2G6IhLiAumiAuIC0gLSAuZBsgLSAummMbIS8gKCAsoiApIC+ioCEwICkgLKIgKCAvoqEhMUQAAAAAAAAAAEQAAAAAAADwP0QAAAAAAADgP0QK16NwPQrHPyAoIAyiICkgDaKgoqEgNS0AABsgNC0AABshMkQAAAAAAADwPyAyoSEzIAAgImogJCAwIDKioDkDACABICJqICUgMSAyoqA5AwAgACAjaiAmIDAgM6KhOQMAIAEgI2ogJyAxIDOioTkDAAwACwsL/gUcAX8BfwF/AX8BfAF8AXwBfwF/AX8BfwF/AX8BfwF/AX8BfwF8AXwBfAF8AXwBfAF8AXwBfAF8AX8gECAQoiEkIAghHwNAIBMhFCAKBEAgCiATQQJ0aigCACEUCyAUQQN0IRYgACAWaisDACEXIAEgFmorAwAhGCACIBZqKwMAIRkgAyAUai0AACEaIA0EQEEAIAwgFEECdGooAgBrIRsFQQIgFyAQo5yqaiAOQQIgGCAQo5yqamxqIRsLIBsgDk0gGyAOaiAPQQFrT3IEQEF/DwsCQCANBEAgDSAbai0AAEUNAQtBACEgQQAhIUEAISIgGyAOayEcA0AgBiAcQQFrQQJ0aiEdIB1BDGohHgNAIB0oAgAhFQJAIBVBAEgNAANAIBVBA3QhFiAXIAAgFmorAwChISUgGCABIBZqKwMAoSEmICUgJaIgJiAmoqAhJwJAICcgJGQNACAgQQFqIiBBDEsEQEF/DwsgGSACIBZqKwMAoCEoICggEETb+X5qvHSjP6KgISkgAyAVai0AACEuICcgKSApomMEQCAlIBGiICYgEqKgISsgJSASoiAmIBGioSEsIChEexSuR+F6tD+iISogKEQzMzMzMzPDP6IhLSAEIBVqISMgIyAjLQAAIBogKyAtZHFBAnRBASAsRAAAAAAAAAAAZmpBACArICqaZBtycjoAACAiIC4gKyAtmmNxQQJ0QQEgLEQAAAAAAAAAAGVqQQAgKyAqYxtyciEiICFBAWohISAFIBVBAXRqISMgIyAjLwEAQQFqOwEACyAaIC5xDQAgHyAJTwRAQX8PCyAfIBQ2AgAgHyAVNgIEIB9BCGohHwsgByAVQQJ0aigCACEVIBVBAE4NAAsLIB1BBGohHSAdIB5JDQALIBwgDmohHCAcIBsgDmpNDQALIAUgFEEBdGogITsBACAEIBRqICI6AAALIAYgG0ECdGohIyAHIBRBAnRqICMoAgA2AgAgIyAUNgIAIBNBAWohEyATIAtJDQALIB8gCGtBAnYLwwciAX8BfwF/AX8BfAF8AXwBfwF/AX8BfwF/AX8BfwF/AX8BfwF/AX8BfwF/AX8BfwF8AXwBfAF8AXwBfAF8AXwBfAF8AX8gECAQoiEqIAghJiAJISQDQCATIRQgCgRAIAogE0ECdGooAgAhFAsgFEEDdCEWIAAgFmorAwAhFyABIBZqKwMAIRggAiAWaisDACEZIAMgFGotAAAhGiANBEBBACAMIBRBAnRqKAIAayEbBUECIBcgEKOcqmogDkECIBggEKOcqmpsaiEbCyAbIA5NIBsgDmogD0EBa09yBEBBfw8LAkAgDQRAIA0gG2otAABFDQELQQAhJ0EAISggJCEjIBsgDmshHAJAA0AgBiAcQQFrQQJ0aiEdIB0oAgAhHiAdKAIEIR8gHSgCCCEgAkADQCAeIB8gICAfQQBOGyAeQQBOGyEVIBVBAEgNASAHIBVBAnRqKAIAISEgISAeIB4gFUYbIR4gISAfIB8gFUYbIR8gISAgICAgFUYbISAgFUEDdCEWIBcgACAWaisDAKEhKyAYIAEgFmorAwChISwgKyAroiAsICyioCEtICMgFTYCACAjICs5AwggIyAsOQMQICMgLTkDGCAjIC0gKmVBBXRqISMgIyAkQYADaksEQCANBEBBfw8LQQEhJSAjICRBgAZqRg0ECwwACwsgHCAOaiEcIBwgGyAOak0NAAsLICQhIQJAA0AgISAjRg0BICEoAgAhFSAhKwMIISsgISsDECEsICErAxghLSAVQQN0IRYgIUEgaiEhAkAgGSACIBZqKwMAoCEuIC4gEETb+X5qvHSjP6KgIS8gAyAVai0AACE0IC0gLyAvomMhIiArIBGiICwgEqKgITEgKyASoiAsIBGioSEyIC5EexSuR+F6tD+iITAgLkQzMzMzMzPDP6IhMyAEIBVqISkgKSApLQAAQQAgImsgGiAxIDNkcUECdEEBIDJEAAAAAAAAAABmakEAIDEgMJpkG3JxcjoAACAoQQAgImsgNCAxIDOaY3FBAnRBASAyRAAAAAAAAAAAZWpBACAxIDBjG3JxciEoICcgImohJyAFIBVBAXRqISkgKSApLwEAICJqOwEAIBogNHENACAmIAlPBEBBfw8LICYgFDYCACAmIBU2AgQgJkEIaiEmCwwACwsgBSAUQQF0aiAnOwEAIAQgFGogKDoAAAsgBiAbQQJ0aiEpIAcgFEECdGogKSgCADYCACApIBQ2AgAgE0EBaiETIBMgC0kNAAsgJiAIa0ECdiEmQX4gJmsgJiAlGwulAggBfwF/AX8BfAF8AXwBfAF8A0AgCiELIAYEQCAGIApBAnRqKAIAIQsLAkAgBSALai0AAA0AIAtBA3QhDCAAIAxqKwMAIQ0gASAMaisDACEOIAQgDGorAwAhDyANIA9jIA0gCCAPoWRyBEAgDyANIAggD6GkpSEQIBAgDaGZRNejcD0K1+M/oiERIA4gEZogAyAMaisDACAOoSARpKWgIQ4gECENIAAgDGogDTkDACABIAxqIA45AwALIA4gD2MgDiAJIA+hZHIEQCAPIA4gCSAPoaSlIRAgECAOoZlE16NwPQrX4z+iIREgDSARmiACIAxqKwMAIA2hIBGkpaAhDSAAIAxqIA05AwAgASAMaiAQOQMACwsgCkEBaiEKIAogB0kNAAsL';
   contactModule=new WebAssembly.Module(Uint8Array.from(atob(code),c=>c.charCodeAt(0)))
  }
  // 5 doubles, 3 byte flags, a contact count, work and next indices,
  // 6 candidate pairs and a cached cell id per grain, plus grid heads.
  // Reserve three f64 material properties and two byte flags per grain.
  const bytes=cap*(5*8+3+2+2*4+6*8+4+26)+cells*5+BURST_BYTES;
  const memory=new WebAssembly.Memory({initial:Math.ceil(bytes/65536)});
  const kernel=new WebAssembly.Instance(contactModule,{sand:{memory}}).exports;
  let offset=0;
  return {kernel,view(Type,len=cap){
   const a=new Type(memory.buffer,offset,len);
   offset+=a.byteLength;
   return a
  }}
 }catch{contactModule=null;return null}
}

// The load solver builds the bed from the floor up. While a core exists,
// retain its exact column profiles every 16 rows. A change at either end
// of a move invalidates that layer and everything above it, including
// diagonal contacts. The private links survive the PBD neighbour search.
class BedLayers {
 constructor(sand,cols,rows){
  const n=sand.core.ids.length;
  this.next=new Int32Array(n);
  this.x=new Float64Array(n);this.y=new Float64Array(n);
  this.r=new Float64Array(n);this.support=new Float64Array(n);
  this.row=new Int32Array(n);
  this.bed=new Float32Array(cols*Math.ceil(rows/16));
  this.surface=new Int32Array(this.bed.length);
  this.foundation=sand.foundation;
  this.size=0
 }
 start(sand,cols,rows,pitch,base,sign,side){
  const {items,bed,surface}=sand;
  const {x,y,r,support,row}=this;
  const old=this.size;
  let dirty=old&&items.length>=old?rows:0;
  for(let i=0;i<items.length;i++){
   const p=items[i],fast=Math.abs(side?p.vx:p.vy)>pitch*.7;
   if(i<old&&x[i]===p.x&&y[i]===p.y&&r[i]===p.r&&support[i]===p.support&&fast===(row[i]===rows))continue;
   if(i<old)dirty=Math.min(dirty,row[i]);
   const z=base-sign*(side?p.x:p.y);
   row[i]=fast?rows:clamp(Math.floor(z/(pitch*.45)),0,rows-1);
   x[i]=p.x;y[i]=p.y;r[i]=p.r;support[i]=p.support;
   dirty=Math.min(dirty,row[i])
  }
  this.size=items.length;
  if(dirty===rows)return rows;
  const start=dirty&~15;
  if(start){
   const k=(start>>4)*cols;
   bed.set(this.bed.subarray(k,k+cols));
   surface.set(this.surface.subarray(k,k+cols))
  }
  return start
 }
 remember(sand,cols,row){
  const offset=(row>>4)*cols;
  this.bed.set(sand.bed.subarray(0,cols),offset);
  this.surface.set(sand.surface.subarray(0,cols),offset)
 }
}

// The solver keeps one stationary unit per buried tile. Grain objects
// remain the lossless backing store for drawing, undo and external tools.
// Reopening a unit only changes membership: no resampling or new velocity.
class SandCore {
 constructor(capacity,cells){
  this.fill=new Int32Array(cells);
  this.groups=new Uint16Array(cells);
  this.keys=new Uint32Array(cells);
  this.owner=new Uint32Array(capacity);
  this.ids=new Uint32Array(capacity);
  this.clear()
 }
 clear(){this.count=this.grains=this.end=this.length=0;this.layers=null}
 loadLayers(sand,cols,rows){
  if(!this.count||this.ids.length<sand.items.length)return null;
  if(this.layers?.foundation!==sand.foundation)this.layers=new BedLayers(sand,cols,rows);
  return this.layers
 }
 pack(sand,solids){
  const {items,locked,stride,tileSize,wide,high,pitch,tiles}=sand;
  const {fill,groups,keys,owner}=this;
  this.count=this.grains=0;
  fill.fill(0);groups.fill(0);
  // A moving grain, a supporting object or a portal makes the entire
  // neighbourhood ineligible. Require a dense ring on all eight sides.
  for(let i=0;i<items.length;i++){
   const p=items[i],k=(1+Math.floor(p.y/tileSize))*stride+1+Math.floor(p.x/tileSize);
   owner[i]=k;sand.tileOf[i]=k;
   if(!locked[i]||!p.rest||p.support||p.vx||p.vy)fill[k]=-1;
   else if(fill[k]>=0)fill[k]++
  }
  for(const b of solids){
   const {min,max}=b.bounds;
   const left=Math.max(0,Math.floor((min.x-pitch)/tileSize));
   const right=Math.min(wide-1,Math.floor((max.x+pitch)/tileSize));
   const top=Math.max(0,Math.floor((min.y-pitch)/tileSize));
   const bottom=Math.min(high-1,Math.floor((max.y+pitch)/tileSize));
   for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++)fill[(j+1)*stride+i+1]=-1
  }
  for(let j=2;j<high;j++)for(let k=j*stride+2;k<j*stride+wide;k++){
   const n=fill[k];
   if(n<10||n>32||(!sand.idle&&tiles[k]))continue;
   if(fill[k-1]<7||fill[k+1]<7||fill[k-stride]<7||fill[k+stride]<7||
      fill[k-stride-1]<7||fill[k-stride+1]<7||fill[k+stride-1]<7||fill[k+stride+1]<7)continue;
   groups[k]=n;keys[this.count++]=k;this.grains+=n
  }
  if(this.grains<items.length*.2){this.clear();return}
  this.end=items.length;
  this.index()
 }
 index(){
  // The compact list preserves insertion order, including after a
  // split. Pair ordering matters for the iterative friction solve.
  const {ids,groups,owner,end}=this;
  let length=0;
  for(let i=0;i<end;i++)if(!groups[owner[i]])ids[length++]=i;
  this.length=length;
  this.profile=null
 }
 expose(sand){
  // Open the contact halo as well as the footprint before the first
  // substep, so a moving contact always sees the full resolution.
  const {tiles,items}=sand,{keys,groups,ids}=this;
  let count=0;
  for(let a=0;a<this.count;a++){
   const k=keys[a];
   if(tiles[k]){this.grains-=groups[k];groups[k]=0}
   else keys[count++]=k
  }
  if(this.grains<items.length*.12){this.clear();return}
  if(count!==this.count){this.count=count;this.index()}
  // New pours append after the packed prefix.
  const limit=items.length-this.grains;
  for(let a=this.length;a<limit;a++)ids[a]=a+this.grains;
  this.length=limit
 }
 // Supply the exact static contribution to the avalanche profile, even
 // when a column runs across a cavity. Moving strips win ties by index.
 seed(bank,sand,gx,gy){
  const {top,depth,pitch,origin}=bank;
  if(this.profile!==bank){
   if(this.depth?.length!==depth.length){
    this.depth=new Float64Array(depth.length);this.top=new Int32Array(depth.length)
   }
   this.depth.fill(Infinity);
   for(let i=0;i<this.end;i++)if(this.groups[this.owner[i]]){
    const p=sand.items[i],k=Math.floor((p.x*gy-p.y*gx-origin)/pitch);
    const v=p.x*gx+p.y*gy-p.r;
    if(v<this.depth[k]){this.depth[k]=v;this.top[k]=i}
   }
   this.profile=bank
  }
  depth.set(this.depth);top.set(this.top)
 }
}

// PBD uses the contact position and the support direction only. Its
// commitStep derives velocity from displacement. Reuse the local frame
// over a whole block instead of computing a discarded drop impulse.
// Exact direct-mapped lookup, scoped to one synchronous solve. Collisions
// only evict answers. A changed input always repeats the full query.
// Persistent membership in the existing PBD tiles. The bit set stores
// grain indices, never references or compressed substitutes for grains.
// We walk the set in ascending order to retain the original pair order.
class GrainTiles {
 constructor(q){
  const n=q.x.length,m=q.tiles.length;
  this.cells=q.tileOf;this.count=0;this.moved=new Uint8Array(n);
  this.head=new Int32Array(m).fill(-1);
  this.next=new Int32Array(n);this.prev=new Int32Array(n);
  this.visible=new Uint8Array(m);
  this.bits=new Uint32Array(Math.ceil(n/32));
  this.invalid=false
 }
 move(i,k){
  if(k<0||k>=this.head.length||!Number.isInteger(k)){this.invalid=true;return}
  const {head,next,prev,cells,bits}=this;
  if(i<this.count){
   const old=cells[i];
   if(k===old)return;
   if(prev[i]===-1)head[old]=next[i];else next[prev[i]]=next[i];
   if(next[i]!==-1)prev[next[i]]=prev[i]
  }
  cells[i]=k;prev[i]=-1;next[i]=head[k];
  if(head[k]!==-1)prev[head[k]]=i;
  head[k]=i;
  if(this.visible[k])bits[i>>>5]|=1<<(i&31);
  else bits[i>>>5]&=~(1<<(i&31))
 }
 gather(q,n,moving){
  this.count=n;
  const {head,next,visible,bits}=this,{tiles,work}=q;
  let touched=!!moving;
  // A change from border to active affects support decisions, but does
  // not change membership. Visit lists only on enter or exit.
  for(let k=0,end=(q.high+2)*q.stride;k<end;k++){
   const on=tiles[k]?1:0;
   if(tiles[k]===ACTIVE&&head[k]!==-1)touched=true;
   if(on===visible[k])continue;
   visible[k]=on;
   if(on)for(let i=head[k];i!==-1;i=next[i])bits[i>>>5]|=1<<(i&31);
   else for(let i=head[k];i!==-1;i=next[i])bits[i>>>5]&=~(1<<(i&31))
  }
  if(!touched)return 0;
  let localSize=0;
  for(let k=0;k*32<n;k++){
   for(let word=bits[k];word;word&=word-1)
    work[localSize++]=32*k+31-Math.clz32(word&-word)
  }
  return localSize;
 }
}
class DiscQueries {
 constructor(size){
  const n=2**Math.ceil(Math.log2(Math.max(64,size*2)));
  this.id=new Float64Array(n);
  this.u=new Float64Array(n);this.v=new Float64Array(n);this.r=new Float64Array(n);
  this.nx=new Float64Array(n);this.ny=new Float64Array(n);this.depth=new Float64Array(n);
  this.valid=new Uint8Array(n);this.hit={}
 }
 read(sim,b,i,u,v,r,stats){
  const k=(i+131*b.id)&(this.id.length-1),out=this.hit;
  if(this.id[k]===b.id+1&&this.u[k]===u&&this.v[k]===v&&this.r[k]===r){
   if(stats)stats.reused++;
   if(!this.valid[k])return;
   out.nx=this.nx[k];out.ny=this.ny[k];out.depth=this.depth[k];
   return out
  }
  this.id[k]=b.id+1;this.u[k]=u;this.v[k]=v;this.r[k]=r;
  if(stats)stats.probes++;
  // The caller consumes all three scalars immediately. A rectangle may
  // supply its own result, so always store the actual returned values.
  const h=sim.shapes.probe(b,u,v,r,true,out);
  this.valid[k]=h?1:0;
  if(h){this.nx[k]=h.nx;this.ny[k]=h.ny;this.depth[k]=h.depth}
  return h
 }
}
class SandContact {
 frame(b){
  const o=b.art;
  this.c=Math.cos(b.angle);this.s=Math.sin(b.angle);
  this.hx=o.s*o.width/2;this.hy=o.s*o.height/2;
  this.round=o.kind==='bomb'?Math.min(this.hx,this.hy):
   Math.min(this.hy*.9,o.s*(o.kind==='brick'||o.kind==='glass'?.09:.196));
  this.base=o.kind==='bomb'?this.round*.89:this.round
 }
 resolve(sim,b,p,r,i){
  const {c,s,hx,hy,round}=this;
  const dx=p.x-b.position.x,dy=p.y-b.position.y;
  const u=c*dx+s*dy,v=c*dy-s*dx,target=this.base+r;
  let nx,ny,d;
  if(b.art.mesh){
   const stats=sim.profile?.sand;
   const memo=i!==undefined&&this.memo&&b.art.mesh.carbonCut;
   if(stats&&!memo)stats.probes++;
   const hit=memo?this.memo.read(sim,b,i,u,v,r,stats):sim.shapes.probe(b,u,v,r,true);
   if(!hit)return false;
   nx=hit.nx;ny=hit.ny;d=target-hit.depth
  }else{
   if(sim.profile?.sand)sim.profile.sand.probes++;
   nx=u-clamp(u,round-hx,hx-round);ny=v-clamp(v,round-hy,hy-round);
   if(nx*nx+ny*ny>target*target*1.0000001)return false;
   d=Math.hypot(nx,ny);
   if(d>=target)return false;
   if(d>0){nx/=d;ny/=d}
   else if(hx-Math.abs(u)<hy-Math.abs(v)){nx=u<0?-1:1;d=round-hx+Math.abs(u)}
   else{ny=v<0?-1:1;d=round-hy+Math.abs(v)}
  }
  p.x+=(c*nx-s*ny)*(target-d);
  p.y+=(s*nx+c*ny)*(target-d);
  if(b.art.mesh&&(p.x<r||p.y<r||p.x>sim.w-r||p.y>sim.h-r))sim.barriers?.edge(sim,b,p,r);
  return true
 }
}

class PBDSand extends Grains {
 // Created only when requested. Consumers keeping history must copy scalars.
 measureDensity(sim){
  if(!this.density)this.density=new SandDensity();
  return this.density.sample(this,sim)
 }
 constructor(){
  super();
  this.revision=0;this.bedDensity=BED_DENSITY;
  this.poses=new Map();
  this.sleepers=new Set();this.braced=new Set();
  this.changedSupports=new Set();
  this.previous=[];
  this.workCount=0;
  this.cache=null;this.cacheSupports=false;
  this.contact=new SandContact();this.movingGroups=true;this.packets=null;this.grouped=0;
  this.batchImpulses=true;this.burst=false;
  this.adaptive=true;this.core=null;this.packTicks=0;
  this.naturalSlopes=true;this.slopes=null;
  this.wet=this.mixed=this.cooling=false;this.nextWick=0;
  this.pairs=new Uint32Array(0)
 }
 clear(){
  this.packets=null;this.grouped=0;
  this.burst=false;
  this.core=null;this.packTicks=0;this.slopes=null;
  this.wakeAll();this.flow=null;this.overload=false;this.queueing=false;
  this.wet=this.mixed=this.cooling=false;this.nextWick=0;
  super.clear();this.poses.clear();this.cache=null;this.previous.length=this.workCount=0;this.revision++;
  // Drop every view into the old WASM heap, including slices used by
  // mixed materials. Keep user settings and the public sand system.
  for(const name of Object.keys(this))if(ArrayBuffer.isView(this[name]))this[name]=null;
  this.first=new Int32Array(0);this.next=new Int32Array(0);this.pairs=new Uint32Array(0);
  this.kernel=this.contact.memo=this.queries=this.probe=this.ashNearby=this.tipping=null;
  this.changedSupports.clear();this.sleepBounds=this.chain=null;this.lastPress=new WeakMap();
  this.localTiles=this.solids=this.hotIron=this.magnets=null;this.cacheSupports=false;this.count=0;this.fast=0
 }
 // Capture the load tracks in the same graph as the bodies. A bed at
 // rest needs no per-grain snapshot beyond the positions already saved.
 restState(){
  if(!this.sleepers.size)return null;
  const loads=Array.from(this.sleepers,b=>[b,this.tracks.get(b)]);
  const stable=this.idle&&this.count===this.items.length&&this.list===this.items;
  return {loads,poses:stable?this.poses:null}
 }
 restoreRest(sim,state){
  if(!state)return;
  for(const [b,track] of state.loads){
   this.tracks.set(b,track);
   if(state.poses&&b.isSleeping)this.sleepers.add(b);
   else Sleeping.set(b,false)
  }
  if(!state.poses||!this.sleepers.size)return;
  const n=this.items.length;
  this.ensureCapacity(n,true);
  this.syncItems(true);
  for(let i=0;i<n;i++){
   const p=this.items[i];
   this.x[i]=p.x;this.y[i]=p.y;this.locked[i]=1
  }
  this.poses=state.poses;this.list=this.items;this.count=n;
  this.w=sim.w;this.h=sim.h;this.scale=sim.size;
  this.gx=sim.engine.gravity.x;this.gy=sim.engine.gravity.y;
  this.idle=true;this.sleepBounds=null;this.fast=this.calm=0
 }
 // Matter drops contact pairs once both bodies sleep. When a footing
 // disappears, wake the stack above it, including compound shapes.
 // Another load with its own sand supports remains independent.
 inStack(a,b){
  if(!this.sleepers.size)return false;
  if(this.sleepers.has(a)||this.sleepers.has(b))return true;
  return this.traceStack(new Set([a,b]),false)
 }
 wakeStack(base){this.traceStack(new Set([base]),true)}
 traceStack(queue,wake){
  // AABB proximity is not a load path through a cutout. Look up
  // Contours lazily: the bundled page loads pbd.js before contours.js.
  const contour=typeof require==='function'?require('./contours.js'):root.Contours;
  const gap=this.scale*.009;
  for(const current of queue){
   const {min,max}=current.bounds;
   for(const b of this.poses.keys()){
    if(b.isStatic||!b.isSleeping||queue.has(b))continue;
    const r=b.bounds;
    if(r.max.x<min.x-gap||r.min.x>max.x+gap||r.max.y<min.y-gap||r.min.y>max.y+gap)continue;
    if(!contour.near(current,b,gap))continue;
    if(this.sleepers.has(b)){
     if(!wake)return true;
     continue
    }
    if(wake)Sleeping.set(b,false);
    queue.add(b)
   }
  }
  return false
 }
 releaseSupport(b){
  if(this.tracks.get(b)?.floor)(this.tipping??=new Map()).set(b,0);
  Sleeping.set(b,false)
 }
 // After removing the sand under a bar the other end may still touch
 // the floor. Matter tests the centre speed and angular speed separately.
 // Check end speed too, so a long bar cannot sleep halfway through a fall.
 followTips(sim){
  for(const [b,quiet] of this.tipping){
   if(b.isSleeping||b.isStatic||sim.grab?.members.has(b)||!sim.bodies.includes(b)){
    this.tipping.delete(b);continue
   }
   const endSpeed=Math.abs(b.angularVelocity)*Math.max(b.art.width,b.art.height)*b.art.s*.5;
   if(endSpeed>sim.size*.001){
    b.sleepCounter=0;
    this.tipping.set(b,0)
   }else if(quiet>=8)this.tipping.delete(b);
   else this.tipping.set(b,quiet+1)
  }
 }
 wakeAll(){
  for(const b of this.sleepers)this.wakeStack(b);
  for(const b of this.sleepers)this.releaseSupport(b);
  this.sleepers.clear();this.braced.clear()
 }
 // Matter can discard an explicit velocity on a sleeping body before
 // integration. Respect external impulses, even on the first frame back.
 beforeStep(){
  for(const b of this.sleepers){
   if(b.isSleeping&&(b.velocity.x||b.velocity.y||b.angularVelocity||b.torque))Sleeping.set(b,false)
  }
 }
 activeUnder(b){
  const {tiles,stride,tileSize,wide,high}=this;
  const left=Math.max(0,Math.floor(b.bounds.min.x/tileSize));
  const right=Math.min(wide-1,Math.floor(b.bounds.max.x/tileSize));
  const top=Math.max(0,Math.floor(b.bounds.min.y/tileSize));
  const bottom=Math.min(high-1,Math.floor(b.bounds.max.y/tileSize));
  for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
   if(tiles[(y+1)*stride+x+1]===ACTIVE)return true
  }
  return false
 }
 // A narrow patch far from the centre supports a lever. Work in a
 // gravity-aligned frame, with positive rotation towards the bed.
 edgeContact(sim,b,u,v,sign,center,cols,pitch,patch){
  const {load,moment,height,hits,layer,min,max,anchor}=patch;
  const x=moment/load,y=height/load;
  const reach2=x*x+y*y,span=max-min;
  // Compare squared lengths so this test scales with the scene.
  // Compact loads and hollow wheels keep their existing support model.
  if(!b.inverseInertia||reach2<b.area*.8||reach2<.25*span*span||b.art.mesh?.primitive==='ring')return false;
  const sense=(u==='x'?1:-1)*sign,omega=sense*b.angularVelocity;
  const closing=sign*b.velocity[v]+omega*x;
  if(hits<3||!this.floorSupport(sim,b,u,v,sign,center,x,pitch,anchor))this.tracks.delete(b);
  if(closing<=0)return true;
  const ratio=b.mass*b.inverseInertia,den=1+x*x*ratio;
  // Limit bearing strength by the occupied width and supporting depth.
  // Empty columns between contacts add no capacity.
  const width=hits*pitch,depth=Math.min(sim.size,layer/hits);
  // Sample the bed just beyond the tip. A buried end has more
  // confinement than the same patch brushing a few exposed grains.
  const dir=x<0?-1:1,edge=Math.floor((dir<0?min:max)/pitch);
  let z=0,n=0;
  for(let j=1;j<=6;j++){
   const k=edge+dir*j;
   if(k<0||k>=cols)break;
   const i=this.surface[k];
   if(i<0||this.foundation[i]===b.id+1)continue;
   z+=this.bed[k];n++
  }
  const buried=n>=3?clamp(z/n-(center-y),0,sim.size):0;
  // Normal and tangential effective masses include the rotational
  // response at the contact point. The .022 factor tunes compliance.
  const bearing=this.bedDensity*width*depth*(1+(buried/(2*pitch))**2);
  const share=bearing/(bearing+.022*b.mass/den);
  const stop=closing*share/den;
  const spin=omega-x*stop*ratio;
  // Friction consumes slip, bounded by the normal impulse. A narrow
  // contact cannot remove a fixed fraction of the body's total spin.
  const slip=b.velocity[u]-spin*y;
  const grip=Math.min(1,(2*width+buried)/Math.sqrt(reach2));
  const limit=Math.min(.55,b.friction)*share*grip*stop;
  const drag=clamp(slip/(1+y*y*ratio),-limit,limit);
  const rise=Math.min(pitch*.35,Math.max(0,load/hits-pitch*(1-share)))*share/den;
  b.sleepCounter=0;
  if(rise)Body.setPosition(b,{[u]:b.position[u],[v]:b.position[v]-sign*rise});
  Body.setVelocity(b,{[u]:b.velocity[u]-drag,[v]:b.velocity[v]-sign*stop});
  Body.setAngularVelocity(b,sense*(spin+drag*y*ratio));
  return true
 }
 // A bar can have one end on the floor and the other on sand. A
 // one-sided patch alone must never anchor it. Require an actual
 // opposite vertex at the floor and a quiet load before using the
 // ordinary support-loss and sleep checks.
 floorSupport(sim,b,u,v,sign,center,x,pitch,index){
  if(index<0||b.speed>pitch*.08||Math.abs(b.angularVelocity*x)>pitch*.06)return false;
  const across=b.position[u],base=sign>0?(v==='y'?sim.h:sim.w):0;
  let touches=false;
  for(const p of b.vertices)if((p[u]-across)*x<0&&base-sign*p[v]<pitch*.06){
   touches=true;break
  }
  if(!touches)return false;
  let track=this.tracks.get(b);
  if(!track?.floor||track.axis!==v||track.sign!==sign||sim.t-track.time>.04||
     Math.abs(center-track.z)+Math.abs(across-track.x)+Math.abs((b.angle-track.angle)*x)>pitch*.13){
   track={floor:true,axis:v,sign,x:across,z:center,angle:b.angle,age:0};
   this.tracks.set(b,track)
  }
  track.time=sim.t;
  track.left=track.right=index;
  track.stableSteps=++track.age>8?(track.stableSteps||0)+1:0;
  return true
 }
 // Resolve a flat face in the local contact frame of the load-bearing
 // grains. No terrain map, target speed or prescribed body angle.
 faceContact(sim,b,u,v,sign,center,pitch,lo,hi,lift,anchor,left,right,wet=0){
  const {mesh,width,height,kind}=b.art;
  if(!b.inverseInertia||(mesh&&mesh.rects.length!==1)||
     Math.max(width,height)>3.5*Math.min(width,height)||hi-lo<4)return false;
  const across=b.position[u],down=sign*b.velocity[v],along=b.velocity[u];
  const {contacts,items,bottom}=this;
  let track=this.tracks.get(b);
  const recent=track?.face&&track.axis===v&&track.sign===sign&&sim.t-track.time<.08;
  // Fit only inside the lower silhouette, including gaps under the
  // leading edge. Ignore outliers above the centre or far below the face.
  const span=b.bounds.max[u]-b.bounds.min[u]-Math.abs(along);
  if(span<pitch*4)return false;
  let n=0,sx=0,sy=0,sxx=0,sxy=0,syy=0,low=Infinity,high=-Infinity;
  let first=Infinity,last=-Infinity,count=0;
  for(let c=lo;c<=hi;c++){
   const p=items[contacts[c]];
   if(!p)continue;
   const x=p[u]-across,y=sign*(p[v]-b.position[v])-p.r;
   const gap=y-(center-bottom[c]);
   if(y<0||y>span*1.6||Math.abs(x)>span*.5||(Number.isFinite(gap)&&gap>span))continue;
   n++;sx+=x;sy+=y;sxx+=x*x;sxy+=x*y;syy+=y*y;
   low=Math.min(low,x);high=Math.max(high,x);
   if(gap<pitch*.42){
    first=Math.min(first,x);last=Math.max(last,x);count++
   }
  }
  if(n<4||high-low<span*.4||!count)return false;
  const fit=(n*sxy-sx*sy)/(n*sxx-sx*sx);
  const grade=clamp(fit,-1.6,1.6);
  // A height difference of roughly one grain is indistinguishable
  // from bed roughness. Keep the existing impact model in that case.
  if(!recent&&Math.abs(grade)*(high-low)<pitch*1.52)return false;
  const scatter=syy-sy*sy/n-fit*(sxy-sx*sy/n);
  if(scatter>n*pitch*pitch*2.25)return false;
  const blend=recent?Math.min(.6,.012+Math.abs(across-track.x)*1.6/span):1;
  const slope=recent?track.grade+(grade-track.grade)*blend:grade;
  const cos=1/Math.sqrt(1+slope*slope),sin=slope*cos;
  // Relative load per projected width, compared with one block of sand.
  // Model the depth of the displaced wedge with pressure and indentation.
  // Its resistance grows as depth squared, divided by load for a coefficient.
  const pressure=b.mass/(this.bedDensity*sim.size*span*cos);
  const surface=faceFriction[kind]??Math.min(.6,b.friction);
  const sink=pressure*pitch*.8+Math.min(pitch,lift)*.1;
  const plough=.18*(sink/pitch)**2/pressure;
  // A lightly cemented surface ploughs less. At high saturation
  // the grains yield and viscous resistance dominates instead.
  const dragWet=Math.max(0,wet-.19);
  const mu=surface+plough*(1-.55*Math.min(1,wet*10))+dragWet*.89;
  const closing=down*cos-along*sin;
  if(closing<=0)return recent;
  const tangent=along*cos+down*sin;
  const moving=recent&&Math.abs(along)>pitch*.009;
  // Static friction gives way to sliding friction and velocity-dependent
  // resistance. Neither term can reverse the slip.
  const limit=closing*mu*(moving ? .72 : 1)+tangent*tangent*(.35+.46*pressure+dragWet*2)/sim.size;
  if(!recent&&Math.abs(tangent)<=limit)return false;
  if(sim.engine.pairs.list.some(pair=>pair.isActive&&!pair.isSensor&&
     (pair.collision.parentA===b||pair.collision.parentB===b)))return false;
  const drag=clamp(tangent,-limit,limit),slip=tangent-drag;
  const sense=(u==='x'?1:-1)*sign,ratio=b.mass*b.inverseInertia;
  // Across a broad patch the pressure centre can shift to balance
  // friction. A corner outside the balance region remains free to tip.
  const h=(sy-sx*slope)/n*cos,omega=b.angularVelocity*sense;
  const arm=clamp((h*drag+omega/ratio)/closing,first/cos+h*slope-pitch*.42,last/cos+h*slope+pitch*.42);
  const torque=(h*drag-arm*closing)*ratio;
  const turn=(omega+torque)/(1+arm*arm*ratio);
  if(!recent){
   track={face:true,axis:v,sign,stableSteps:0};
   this.tracks.set(b,track)
  }
  track.x=across;track.grade=slope;track.time=sim.t;
  // At the toe a wall may keep cancelling the last fraction of a
  // grain of travel. Do not keep waking the bed with that blocked slip.
  const gap=slip<0?b.bounds.min[u]:(u==='x'?sim.w:sim.h)-b.bounds.max[u];
  const braced=gap<pitch*.06&&Math.abs(along)<pitch*.03;
  const quiet=Math.abs(slip)<pitch*(braced ? .04 : .004)&&Math.abs(turn)*span<pitch*.018&&closing<pitch*.24;
  if(quiet&&anchor>=0){
   track.left=left<0?anchor:left;track.right=right<0?anchor:right;
   track.stableSteps++
  }else track.stableSteps=0;
  const yieldDepth=Math.min(pitch*.8,Math.max(0,closing-pitch*.07)*pressure*.5);
  // More deeply loaded faces displace grains over the distance slid.
  const rut=Math.min(.65,Math.max(0,pressure-.7))*.17*Math.abs(slip);
  const rise=Math.max(0,lift-yieldDepth-rut);
  b.sleepCounter=0;
  Body.setPosition(b,{[u]:across,[v]:b.position[v]-sign*rise});
  Body.setVelocity(b,{[u]:quiet?0:cos*slip,[v]:quiet?0:sign*sin*slip});
  Body.setAngularVelocity(b,quiet?0:sense*turn*.89);
  if(Math.abs(slip)>pitch*.08){
   const vu=u==='x'?'vx':'vy',vv=v==='x'?'vx':'vy';
   // Share at most the lost tangential momentum with this surface layer.
   const budget=Math.abs(drag)*b.mass/(this.bedDensity*pitch*pitch*count);
   const dir=Math.sign(slip),speed=Math.min(pitch*.65,Math.abs(slip)*Math.min(1,.26+.68*pressure));
   for(let c=lo;c<=hi;c++){
    const p=items[contacts[c]];
    if(!p||p[u]-across<first||p[u]-across>last||
       sign*(p[v]-b.position[v])-p.r>center-bottom[c]+rise+pitch*.42)continue;
    const relative=speed-dir*(cos*p[vu]+sign*sin*p[vv]);
    if(relative<=0)continue;
    const push=dir*Math.min(budget,relative);
    p[vu]+=cos*push;p[vv]+=sign*sin*push;p.rest=false
   }
  }
  return true
 }
 // Resolve a circular rim against the grains under its actual footprint.
 // Weight radial normals across the compliant surface layer. The normal
 // impulse passes through the centre. Only friction can change spin.
 rimContact(sim,b,u,v,sign,pitch,lo,hi,radius,lift,anchor,left,right,wet=0){
  if(!b.inverseInertia)return false;
  const across=b.position[u],sense=(u==='x'?1:-1)*sign;
  const skin=Math.min(pitch*2.7,radius*.56);
  let nx=0,ny=0;
  for(let c=lo;c<=hi;c++){
   const p=this.items[this.contacts[c]];
   if(!p)continue;
   const near=Math.max(-radius,across-(c+1)*pitch),far=Math.min(radius,across-c*pitch);
   if(near>=far)continue;
   const x=(near+far)*.5,y=sign*(p[v]-b.position[v])-p.r;
   if(y<=0)continue;
   // Approximate the arc by its quadratic expansion. Clip the two
   // partial columns so the sampling grid does not bias the impulse.
   const z=radius-x*x/(2*radius);
   const load=Math.max(0,z+skin-y)*(far-near);
   nx+=load*x/radius;ny+=load
  }
  if(!ny)return false;
  const inv=1/Math.sqrt(nx*nx+ny*ny),x=nx*inv,y=ny*inv;
  const along=b.velocity[u],down=b.velocity[v]*sign;
  const normal=down*y-along*x;
  if(normal<=0)return true;
  const speed=along*y+down*x,spin=sense*b.angularVelocity*radius;
  // Convert the fourfold inertia scale of Matter and Shapes.inertia
  // to the moment used for rolling (m*r²/2 for a solid disk).
  const ratio=4*radius*radius*b.mass*b.inverseInertia;
  // Share the tangential impulse according to the actual inertia.
  // Limit rolling resistance by the compressive load.
  const limit=normal*b.friction;
  const rolling=Math.abs(along)+Math.abs(spin)>pitch*.004;
  const resistance=rolling ? .02 : normal>pitch*.25 ? .06 : Math.min(.105,pitch/radius*.64);
  const loss=normal*(resistance+.52*Math.max(0,wet-.09));
  const drive=speed-clamp(speed+spin/ratio,-loss,loss);
  const drag=clamp((drive-spin)/(1+ratio),-limit,limit);
  const tangent=drive-drag;
  const turn=spin+ratio*drag;
  let track=this.tracks.get(b);
  if(!track?.rim||track.axis!==v||track.sign!==sign||sim.t-track.time>.08){
   track={rim:true,axis:v,sign,stableSteps:0};this.tracks.set(b,track)
  }
  // At a solid contact the normal impulse can be opposed by the
  // wall or the next body. Do not accumulate residual rolling there.
  const braced=Math.abs(along)<pitch*.035&&(
   (tangent<0?across:(u==='x'?sim.w:sim.h)-across)<radius+pitch*.48||
   sim.bodies.some(other=>{
    if(other===b||other.isSensor||other.pocket)return false;
    const r=diskRadius(other);
    if(!r)return false;
    const du=other.position[u]-across,dv=other.position[v]-b.position[v];
    return (du*tangent>0||du*x>0)&&du*du+dv*dv<(radius+r+pitch*.42)**2&&Math.abs(other.velocity[u])<pitch*.03
   })||sim.engine.pairs.list.some(pair=>{
    if(!pair.isActive||pair.isSensor)return false;
    const {parentA:a,parentB:c,normal:n}=pair.collision;
    const side=b===a?1:b===c?-1:0;
    return side*n[u]*Math.sign(x)<-.35
   }));
  if(braced)track.braced=sim.t;
  const slow=sim.t-track.braced<.12 ? .06 : .00015;
  const quiet=Math.abs(tangent)<pitch*slow&&Math.abs(turn)<pitch*slow&&normal<pitch*.24;
  track.time=sim.t;
  if(quiet&&anchor>=0){
   track.left=left<0?anchor:left;track.right=right<0?anchor:right;
   track.stableSteps++
  }else track.stableSteps=0;
  const yieldDepth=Math.min(pitch*.8,Math.max(0,normal-pitch*.08)*Math.min(.65,b.density*290)*
   (1+wet*wet*1.3));
  const rise=Math.max(0,lift-yieldDepth);
  b.sleepCounter=0;
  Body.setPosition(b,{[u]:across,[v]:b.position[v]-sign*rise});
  Body.setVelocity(b,{[u]:quiet?0:y*tangent,[v]:quiet?0:sign*x*tangent});
  Body.setAngularVelocity(b,quiet?0:sense*turn/radius);
  if(!quiet&&Math.abs(tangent)>pitch*.135){
   // A loaded rolling rim displaces the loose grains it is closing on.
   const dir=Math.sign(tangent),vu=u==='x'?'vx':'vy',vv=v==='x'?'vx':'vy';
   const push=Math.min(pitch*.5,Math.abs(tangent)*.6+normal*.4);
   for(let c=lo;c<=hi;c++){
    const p=this.items[this.contacts[c]];
    if(!p)continue;
    const dx=(p[u]-across)*dir,dy=sign*(p[v]-b.position[v]);
    if(dx+dir*x*radius<0||dx>radius||dy<=0||dy-p.r>radius+skin-dx*dx/(2*radius))continue;
    if(p[vu]*dir>=push)continue;
    p[vu]=dir*push;p[vv]+=sign*push*.1;p.rest=false
   }
  }
  return true
 }
 // Propagate the bed reaction up rigid contacts. Otherwise an upper
 // block keeps its downward velocity after the sand stops the base and
 // Matter treats the same small load as a fresh impact every frame.
 // Only cancel slow closing motion along gravity. Keep shear and spin.
 carryLoads(sim,solids){
  const braced=this.braced; braced.clear();
  const g=sim.engine.gravity,n=Math.hypot(g.x,g.y);
  if(!n)return;
  const gx=g.x/n,gy=g.y/n;
  const pairs=sim.engine.pairs.list;
  if(!pairs.length)return;
  for(const b of solids){
   const t=this.tracks.get(b);
   if(t?.stableSteps>0&&t.time===sim.t)braced.add(b)
  }
  if(!braced.size)return;
  for(let pass=0;pass<6;pass++){
   const prev=braced.size;
   for(const pair of pairs){
    if(!pair.isActive||pair.isSensor)continue;
    const {parentA:a,parentB:b,normal}=pair.collision;
    const up=normal.x*gx+normal.y*gy;
    if(Math.abs(up)<.65)continue;
    const base=up>0?a:b,top=up>0?b:a;
    if(!braced.has(base)||braced.has(top)||top.isStatic||sim.grab?.members.has(top))continue;
    const {x,y}=top.velocity,d=x*gx+y*gy;
    if(d<-.08||top.speed>sim.size*.024||Math.abs(top.angularVelocity)>.016)continue;
    if(!top.isSleeping&&d>0)Body.setVelocity(top,{x:x-d*gx,y:y-d*gy});
    braced.add(top)
   }
   if(prev===braced.size)break
  }
 }
 // Keep index and identity together. An eraser can compact the particle
 // array, so repair an index only on an edit, never search on each step.
 stillSeated(anchor,limit){
  const {p,x,y}=anchor;
  if(Math.abs(p.x-x)+Math.abs(p.y-y)>=limit||Math.abs((p.moisture||0)-(anchor.wet||0))>.21)return false;
  if(this.items[anchor.index]!==p)anchor.index=this.items.indexOf(p);
  return anchor.index>=0
 }
 footing(index){
  const p=this.items[index];
  return {index,p,x:p.x,y:p.y,wet:p.moisture||0}
 }
 syncRest(sim,solids){
  this.carryLoads(sim,solids);
  for(const b of solids){
   const track=this.tracks.get(b);
   if(!track)continue;
   if(track.time!==sim.t){track.quiet=track.stableSteps=0;continue}
   const moved=this.changedSupports.has(b.id+1);
   const active=moved||(!this.idle&&(this.workCount===this.items.length||this.activeUnder(b)));
   if(this.sleepers.has(b)){
    if(!active)continue;
    // A neighbouring tile may stay busy indefinitely. Check whether
    // this particular block actually lost either of its two supports.
    if(!moved&&track.feet&&this.stillSeated(track.feet[0],sim.size*.035)&&
       this.stillSeated(track.feet[1],sim.size*.035))continue;
    this.sleepers.delete(b);this.releaseSupport(b);this.wakeStack(b);
    track.quiet=track.stableSteps=0;track.feet=null;
    continue
   }
   track.quiet=!active&&track.balanced?(track.quiet||0)+1:0;
   const seated=track.stableSteps>=4;
   if(!seated&&track.quiet<4)continue;
   track.feet=seated?[this.footing(track.left),this.footing(track.right)]:null;
   Body.setVelocity(b,{x:0,y:0});Body.setAngularVelocity(b,0);
   Sleeping.set(b,true);this.sleepers.add(b)
  }
 }
 // Water content is a fraction of the game's local pore capacity, not
 // water mass percent. A small charge makes bridges, flooding weakens them.
 setMoisture(p,value,t,refresh=true){
  if(p.kind!=='sand')return;
  const w=clamp(value,0,1),old=p.moisture||0;
  if(refresh&&w>old)p.wetUntil=t+120;
  if(!w)p.wetUntil=0;
  if(!w)p.seated=0;
  else if(!old&&p.rest)p.seated=10;
  p.moisture=w;
  p.loadFactor=w?1+.24*w:0;
  p.bond=Math.min(1,8*w)*Math.min(1,(1-w)*2.5);
  p.wetTime=t;
  if(w)this.wet=true;
  if((old>0)!==(w>0)||Math.floor(old*12)!==Math.floor(w*12)){
   this.revision++;
   // Only the affected bed can lose strength or acquire a new load.
   if(!w||Math.abs(old-w)>.05||Math.floor(old*4)!==Math.floor(w*4))p.rest=false
  }
 }
 put(sim,kind,x,y,vx=0,vy=0,moisture=0){
  if(kind==='sand2')kind='sand';
  const p=super.put(sim,kind,x,y,vx,vy);
  if(kind!=='sand'){
   this.mixed=true;
   p.loadFactor=kind==='ash'?.26:kind==='snow'?.44:.76
  }else if(moisture)this.setMoisture(p,moisture,sim.t);
  return p
 }
 restoreMaterials(sim){
  this.wet=this.mixed=this.cooling=false;this.nextWick=sim.t+.25;
  for(const p of this.items){
   if(p.kind==='sand2')p.kind='sand';
   if(p.kind!=='sand')this.mixed=true;
   if(p.kind==='sand'&&p.wetUntil>sim.t)this.setMoisture(p,p.moisture??1,p.wetTime??sim.t,false);
   if(p.heat)this.cooling=true
  }
 }
 // This grid also works on sleeping beds. The contact grid deliberately
 // omits their interiors, so it cannot carry water through the whole bed.
 wick(sim){
  const {items}=this,n=items.length,t=sim.t;
  this.wet=false;this.nextWick=t+.25;
  let min=1,max=0;
  for(let i=0;i<n;i++){
   const p=items[i];
   if(p.kind!=='sand')continue;
   if(p.moisture){
    const time=p.wetUntil-p.wetTime;
    const w=time>0?p.moisture*Math.max(0,p.wetUntil-t)/time:0;
    this.setMoisture(p,w<.001?0:w,t,false)
   }
   min=Math.min(min,p.moisture||0);max=Math.max(max,p.moisture||0)
  }
  // Uniform beds dry without a second spatial index.
  if(max-min<.025)return;
  const h=sim.size*.14,cols=Math.ceil(sim.w/h)+2,cells=cols*(Math.ceil(sim.h/h)+2);
  if(!this.wickHead||this.wickHead.length<cells)this.wickHead=new Int32Array(cells);
  if(!this.wickNext||this.wickNext.length<n)this.wickNext=new Int32Array(n*2);
  const head=this.wickHead,next=this.wickNext;
  head.fill(-1,0,cells);
  for(let i=0;i<n;i++){
   const p=items[i];
   if(p.kind!=='sand')continue;
   const k=1+Math.floor(p.x/h)+cols*(1+Math.floor(p.y/h));
   let budget=48;
   for(let r=k-cols;r<=k+cols;r+=cols)for(let a=r-1;a<=r+1;a++){
    for(let j=head[a];j>=0&&budget>0;j=next[j],budget--){
     const q=items[j],diff=(p.moisture||0)-(q.moisture||0);
     if(Math.abs(diff)<.025)continue;
     const dx=q.x-p.x,dy=q.y-p.y;
     if(dx*dx+dy*dy>(p.r+q.r+h*.055)**2)continue;
     const from=diff>0?p:q,to=diff>0?q:p;
     const flow=Math.abs(diff)*.085;
     // Keep the original evaporation deadline when water changes grains.
     to.wetUntil=Math.max(to.wetUntil,from.wetUntil);
     this.setMoisture(from,from.moisture-flow,t,false);
     this.setMoisture(to,(to.moisture||0)+flow,t,false)
    }
   }
   next[i]=head[k];head[k]=i
  }
 }
 // No moisture, reaction or magnet scan for ordinary dry sand.
 environment(sim){
  this.transform=false;
  const {items}=this,{t,water,size:s,bodies}=sim;
  if(!items.length){this.mixed=this.wet=this.cooling=false;return}
  if(this.wet&&t>=this.nextWick)this.wick(sim);
  const drops=water.drops;
  if(!this.mixed&&!drops.length&&!this.cooling&&!sim.particles.length&&
     !bodies.some(b=>b.label==='iron'&&b.art.heat>.75))return;
  const magnets=this.magnets??=[],irons=this.hotIron??=[];
  for(const b of bodies){
   if(this.mixed&&b.art.active!==false&&b.art.targets?.has('powder'))magnets.push(b);
   if(b.label==='iron'&&b.art.heat>.75)irons.push(b)
  }
  let collect;
  for(const f of sim.particles)if(f.type==='flame'||f.lastHeat===t){
   collect??=this.neighbourhood(sim);
   collect(f.x,f.y,f.r+s*.06,(p,dx,dy,d2)=>{if(d2<(f.r+p.r)**2)p.hot=true})
  }
  let spent=false,absorbed=false,changed=false;
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(const d of drops)if(!d.fluid||d.fluid==='acid'){
   left=Math.min(left,d.x);right=Math.max(right,d.x);top=Math.min(top,d.y);bottom=Math.max(bottom,d.y)
  }
  let grain;
  const touch=d=>{
   const p=grain,dx=p.x-d.x,dy=p.y-d.y,d2=dx*dx+dy*dy;
   if(d.fluid==='acid'){
    if(d2<(p.r+s*.08)**2&&p.etchedAt!==t){
     p.dose=t-p.etchedAt<.12?p.dose+1:1;p.etchedAt=t;
     water.spend(d,p.kind,t);if(d.absorbed)absorbed=true;
     if(p.dose>=(p.kind==='ash'?6:p.kind==='sand'?22:12)){
      p.spent=spent=true;water.stain(sim,d,p.kind,p.shade)
     }
     return true
    }
   }else if(!d.fluid&&d2<(s*.068+p.r)**2){
    if(p.kind==='sand'){
     const capacity=1-(p.moisture||0),available=d.remaining??1;
     const take=Math.min(capacity,available);
     if(take>0){
      this.setMoisture(p,(p.moisture||0)+take,t);
      d.remaining=available-take;
      if(d.remaining<1e-6)d.absorbed=absorbed=true
     }
     if(!d.absorbed&&d2>1e-6){
      const dist=Math.sqrt(d2),nx=dx/dist,ny=dy/dist;
      const push=Math.max(0,(d.vx-p.vx)*nx+(d.vy-p.vy)*ny);
      d.vx-=nx*push;d.vy-=ny*push;
      const adjust=Math.min(s*.035,p.r+s*.068-dist);
      d.x=clamp(d.x-nx*adjust,0,sim.w);d.y=clamp(d.y-ny*adjust,0,sim.h)
     }
    }else if(p.kind==='powder'){
     p.wetUntil=t+3;p.fuse=Infinity;p.houston=false;changed=true
    }
   }
  };
  this.cooling=this.mixed=false;
  for(const p of items){
   if(p.spent){spent=true;continue}
   if(p.kind!=='sand')this.mixed=true;
   if(p.kind==='powder')for(const m of magnets){
    const x=m.position.x-p.x,y=m.position.y-p.y,d=Math.hypot(x,y);
    if(d>s*.5&&d<s*m.art.radius){
     const pull=s*.022*(1-d/(s*m.art.radius))/d;
     p.vx+=x*pull;p.vy+=y*pull
    }
   }
   const r=p.r+s*.08;
   if(p.x>=left-r&&p.x<=right+r&&p.y>=top-r&&p.y<=bottom+r){
    grain=p;water.nearby(p.x,p.y,r,touch)
   }
   if(p.spent)continue;
   for(const b of irons){
    if(p.x<b.bounds.min.x-r||p.x>b.bounds.max.x+r||p.y<b.bounds.min.y-r||p.y>b.bounds.max.y+r)continue;
    const probe={x:p.x,y:p.y};
    this.contact.frame(b);
    if(this.contact.resolve(sim,b,probe,p.r+s*.01))p.hot=true
   }
   if(p.hot||p.heat){
    if(p.hot&&p.moisture)this.setMoisture(p,Math.max(0,p.moisture-.035),t,false);
    const wet=p.wetUntil>t;
    p.heat=clamp(p.heat+(p.hot ? (wet ? .008 : .016) : wet ? -.012 : -.0035),0,1);
    p.hot=false;changed=true;
    if(p.heat)this.cooling=true;
    if(p.kind==='sand'&&p.heat>=1)this.transform=true
   }
   if(p.kind==='snow')this.transform=true;
   if(p.kind!=='powder')continue;
   if(p.heat>=.10&&p.wetUntil<=t)p.fuse=Math.min(p.fuse,.115);
   if((p.fuse-=1/60)>0)continue;
   spent=true;
   let fromBomb=false;
   this.chain??=collect??this.neighbourhood(sim);
   this.chain(p.x,p.y,s*.74,q=>{
    if(q.kind!=='powder'||q.wetUntil>t)return;
    q.spent=true;fromBomb=fromBomb||q.houston
   });
   if(fromBomb)sim.awardHouston();
   sim.blast(p.x,p.y,true,false)
  }
  magnets.length=irons.length=0;this.chain=null;
  if(changed||spent)this.revision++;
  if(spent)this.items=items.filter(p=>!p.spent);
  if(absorbed){water.drops=drops.filter(d=>!d.absorbed);water.revision++}
 }
 // Read the material once per active grain, including the fixed border.
 // Both substeps reuse these values. Dry-only tiles need no additional pass.
 phaseData(size,full){
  const {items,work}=this;
  if(!this.phase||this.phase.length<this.x.length){
   this.phase=new Uint8Array(this.x.length);
   this.wetSeat=new Uint8Array(this.x.length);
   this.saturation=new Float64Array(this.x.length);
   this.strength=new Float64Array(this.x.length);
   this.inertia=new Float64Array(this.x.length)
  }
  const {phase,saturation,strength,inertia}=this;
  let mask=0;
  const first=items[full?0:work[0]];
  const wet=first?.moisture||0;
  let uniform=wet>0&&this.mergeWet!==false;
  for(let a=0;a<size;a++){
   const i=full?a:work[a],p=items[i];
   // Dry sand and wet sand share the same contact law at zero saturation.
   const kind=p.kind==='sand'?p.moisture?2:1:p.kind==='snow'?4:p.kind==='powder'?8:16;
   if(p.moisture!==wet)uniform=false;
   phase[i]=kind;mask|=kind;this.wetSeat[i]=p.seated||0;
   saturation[i]=p.moisture||0;strength[i]=kind===4?.42:p.bond||0;inertia[i]=p.loadFactor||1
  }
  // An entire moving patch at one saturation can share a material law.
  // Keep the individual contact history and exact mass ratio of 1/2.
  this.uniform=uniform&&mask===2;
  this.commonBond=this.uniform?first.bond:0;
  this.commonShear=.07*this.commonBond+.005*(wet+wet);
  return mask!==1&&mask!==8&&mask!==16
 }
 // A single short-range correction on the existing neighbour list.
 // Keep the accelerated non-penetration passes for every material.
 bindPairs(count){
  const {x,y,x0,y0,locked,radii,pairs,phase,saturation,strength,inertia,wetSeat}=this;
  for(let a=0;a<count;a+=2){
   const i=pairs[a],j=pairs[a+1],kind=phase[i]&phase[j];
   if(kind===1||kind>=8)continue;
   let dx=x[i]-x[j],dy=y[i]-y[j];
   const span=radii[i]+radii[j],d2=dx*dx+dy*dy;
   if(d2>span*span*1.35||d2<1e-10)continue;
   const d=Math.sqrt(d2),gap=d-span;
   dx/=d;dy/=d;
   const bond=kind?Math.min(strength[i],strength[j]):0;
   // A bridge forms at contact and breaks under separation. It never
   // attracts separate streams crossing in mid-air at high speed.
   if(gap>0&&(!bond||gap>span*.16*bond||
      (x0[i]-x0[j])**2+(y0[i]-y0[j])**2>span*span*1.24))continue;
   // A clump in free fall must not damp its own centre-of-mass velocity.
   // Transmit a short-lived ground contact only through touching wet grains.
   if(kind===2&&wetSeat[i]!==wetSeat[j])wetSeat[i]=wetSeat[j]=Math.max(wetSeat[i],wetSeat[j]);
   const mi=inertia[i],mj=inertia[j];
   const share=locked[i]?0:locked[j]?1:mj/(mi+mj);
   const shift=gap>0?-gap*bond*.92:Math.min(-gap,span*.22)*.45;
   const slip=dy*(x0[i]-x0[j])-dx*(y0[i]-y0[j]);
   const limit=span*(.07*bond+.005*(saturation[i]+saturation[j]));
   const shear=clamp(slip,-limit,limit);
   const cx=dx*shift+dy*shear,cy=dy*shift-dx*shear;
   x[i]+=cx*share;y[i]+=cy*share;
   x[j]-=cx*(1-share);y[j]-=cy*(1-share)
  }
 }
 pour(sim,x,y,n=15,kind='sand',moisture=0){
  const start=this.items.length,first=super.pour(sim,x,y,n,kind);
  if(kind!=='sand'&&kind!=='sand2')return first;
  const g=sim.engine.gravity,k=sim.size*(n>=10?.108:.038)/Math.max(1,Math.hypot(g.x,g.y));
  for(let i=start;i<this.items.length;i++){
   const p=this.items[i];
   if(moisture){
    this.setMoisture(p,moisture===true?.5:moisture,sim.t);
    p.vx*=1-.96*p.bond
   }
   const speed=p.moisture?k*(1-.9*p.bond-.07*p.moisture):k;
   p.vx+=g.x*speed;p.vy+=g.y*speed
  }
  return first
 }
 blast(sim,x,y,reach,airborne){
  this.overload=true;
  let ignited=false;
  for(const p of this.items){
   const dx=p.x-x,dy=p.y-y,d2=dx*dx+dy*dy;
   if(d2>=reach*reach)continue;
   const d=Math.sqrt(d2);
   if(p.kind==='powder'&&p.wetUntil<=sim.t){
    const delay=.044+.049*d/sim.size;
    if(p.fuse>delay){p.fuse=delay;p.houston=airborne;ignited=true}
    continue
   }
   const kick=sim.size*.21*(1-d/reach)/(d||1)/(p.loadFactor||1);
   p.vx+=dx*kick;p.vy+=dy*kick;p.rest=false;this.idle=false;
   this.burst=this.batchImpulses&&this.items.length>=256
  }
  // Refresh glowing powder even when all other grains remain asleep.
  if(ignited)this.revision++
 }
 // Sweeps move the centre outside the tool before prediction. Transfer
 // the missing take-off velocity along an upward stroke, without adding
 // the same kick repeatedly or turning positional pressure into speed.
 launch(sim,p,dx,dy){
  const g=sim.engine.gravity,s=sim.size;
  const up=-(dx*g.x+dy*g.y);
  if(up<=0)return;
  const len=Math.hypot(dx,dy),lift=up/Math.hypot(g.x,g.y);
  if(lift<s*.045||lift<len*.32)return;
  // The maximum matches the integrator's travel limit.
  const target=Math.min(len*.96,s*.13+len*.15,s*.18);
  const gain=(target-(p.vx*dx+p.vy*dy)/len)/len;
  if(gain>0){
   p.vx+=dx*gain;p.vy+=dy*gain;p.launched=true;
   this.burst=this.batchImpulses&&this.items.length>=256
  }
 }
 // Tile width follows the grain diameter. Two pitches cover travel during
 // a tick plus the contact radius. One extra tile supplies the fixed rim.
 wakeBox(left,top,right=left,bottom=top){
  const {tiles,stride,tileSize,wide,high,pitch}=this,pad=2*pitch;
  const x0=Math.max(0,Math.floor((left-pad)/tileSize));
  const x1=Math.min(wide-1,Math.floor((right+pad)/tileSize));
  const y0=Math.max(0,Math.floor((top-pad)/tileSize));
  const y1=Math.min(high-1,Math.floor((bottom+pad)/tileSize));
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
   const k=(y+1)*stride+x+1;
   if(tiles[k]===ACTIVE)continue;
   tiles[k]=ACTIVE;
   for(let j=k-stride;j<=k+stride;j+=stride){
    for(let b=j-1;b<=j+1;b++)if(!tiles[b])tiles[b]=BORDER
   }
  }
 }
 // Trigger both ends of a move, including a removed body's old footprint.
 // A moving body only releases grains that actually rested on that body.
 trackSolids(solids,areas){
  const {poses,changedSupports}=this;
  changedSupports.clear();
  for(const b of solids){
   // Support projection precedes this pass and can change a pose.
   // Refresh the thermal bins here instead of walking the world again.
   if(areas?.indexed&&!areas.full&&!areas.dirty)areas.refit(b);
   const old=poses.get(b),path=areas?.sweeps&&areas.rows.get(b);
   // A turn or an out-and-back stroke can finish at its initial pose.
   // Preserve the swept region even in that case, before the early exit.
   if(path?.travel)this.wakeBox(path.l,path.t,path.r,path.d);
   if(old&&old.mesh===b.art.mesh&&old.width===b.art.width&&old.height===b.art.height&&
      Math.abs(b.angle-old.a)<=.001&&Math.abs(b.position.x-old.x)+Math.abs(b.position.y-old.y)<=.12)continue;
   if(old){
    const R=Math.hypot(Math.max(old.x-old.left,old.right-old.x),Math.max(old.y-old.top,old.bottom-old.y));
    const arc=Math.min(2,Math.abs(b.angle-old.a))*R;
    this.wakeBox(Math.min(old.left,b.bounds.min.x)-arc,Math.min(old.top,b.bounds.min.y)-arc,
     Math.max(old.right,b.bounds.max.x)+arc,Math.max(old.bottom,b.bounds.max.y)+arc)
   }
   const {min,max}=b.bounds;
   this.wakeBox(min.x,min.y,max.x,max.y);
   changedSupports.add(b.id+1);
   const pose=old||{};
   pose.x=b.position.x;pose.y=b.position.y;pose.a=b.angle;pose.mesh=b.art.mesh;
   pose.width=b.art.width;pose.height=b.art.height;
   pose.left=min.x;pose.top=min.y;pose.right=max.x;pose.bottom=max.y;
   if(!old)poses.set(b,pose)
  }
  const live=poses.size!==solids.length&&this.ashOnly&&solids.length>12?new Set(solids):null;
  if(poses.size!==solids.length)for(const [b,old] of poses){
   if(live?live.has(b):solids.includes(b))continue;
   this.wakeBox(old.left,old.top,old.right,old.bottom);
   changedSupports.add(b.id+1);poses.delete(b);
   if(this.sleepers.delete(b))Sleeping.set(b,false)
  }
 }
 ensureCapacity(n,reset){
  if(!this.x||this.x.length<n||this.kernel&&this.first.buffer!==this.x.buffer){
   // Eight-grain alignment keeps the packed arrays naturally aligned.
   this.core=null;
   const cap=Math.max(this.x?.length||256,Math.ceil(n/4)*8);
   this.fastCell=this.fastDirty=null;
   const fast=this.useKernel===false?null:contactBuffers(cap,this.cols*this.rows);
   this.kernel=fast?.kernel;
   // Preserve the last solved positions for externally displaced grains.
   for(const [key,Type] of [['x',Float64Array],['y',Float64Array],['locked',Uint8Array],
                           ['quiet',Uint8Array],['degree',Uint16Array]]){
    const old=this[key];this[key]=fast?fast.view(Type):new Type(cap);
    if(old&&!reset)this[key].set(old)
   }
   for(const name of ['x0','y0','radii'])this[name]=fast?fast.view(Float64Array):new Float64Array(cap);
   this.seat=fast?fast.view(Uint8Array):new Uint8Array(cap);
   this.tileOf=new Uint32Array(cap);this.work=fast?fast.view(Uint32Array):new Uint32Array(cap);
   this.phase=null;
   if(fast){
    this.strength=fast.view(Float64Array);this.inertia=fast.view(Float64Array);
    this.saturation=fast.view(Float64Array);
    this.phase=fast.view(Uint8Array);this.wetSeat=fast.view(Uint8Array);
    this.pairs=fast.view(Uint32Array,cap*12);
    fast.view(Uint8Array,BURST_BYTES); // scratch at pairs.byteOffset + pairs.byteLength
    this.next=fast.view(Int32Array);
    this.first=fast.view(Int32Array,this.cols*this.rows);
    this.fastCell=fast.view(Int32Array);
    this.fastDirty=fast.view(Uint8Array,this.cols*this.rows)
   }
   this.probe={}
  }
 }
 // The eraser compacts items in place. Slide the old per-grain state
 // along with surviving references and wake only the holes left behind.
 syncItems(reset){
  const {items,previous,locked,quiet,degree,x,y}=this;
  let end=previous.length;
  if(reset){this.cache=null;end=0}
  else if(end&&previous[end-1]!==items[end-1]){
   this.localTiles=null;
   this.core?.clear();this.cache=null;let to=0;
   for(let from=0;from<end;from++){
    const p=previous[from];
    if(items[to]!==p){this.wakeBox(p.x,p.y);continue}
    previous[to]=p;
    locked[to]=locked[from];quiet[to]=quiet[from];degree[to]=degree[from];
    x[to]=x[from];y[to]=y[from];to++
   }
   end=to
  }
  previous.length=items.length;
  for(let i=end;i<items.length;i++){
   previous[i]=items[i];locked[i]=quiet[i]=degree[i]=0
  }
 }
 packCore(solids){
  this.packTicks=0;
  if(!this.adaptive||this.items.length<1024)return;
  this.core??=new SandCore(this.x.length,this.tiles.length);
  this.localTiles=null;this.core.pack(this,solids)
 }
 // Union all moving footprints first. Each padded interval spans at
 // most three tiles (pad = 2/3 of one tile). Expand the rim once per
 // active tile, including those already woken by a solid or a removal.
 wakeBatch(moving){
  const {items,work,tiles,stride,tileSize,wide,high,pitch}=this,pad=2*pitch;
  for(let a=0;a<moving;a++){
   const p=items[work[a]];
   const left=Math.max(0,Math.floor((p.x-pad)/tileSize))+1;
   const right=Math.min(wide-1,Math.floor((p.x+pad)/tileSize))+1;
   const top=Math.max(0,Math.floor((p.y-pad)/tileSize))+1;
   const bottom=Math.min(high-1,Math.floor((p.y+pad)/tileSize))+1;
   if(left>right)continue;
   for(let y=top;y<=bottom;y++){
    const row=y*stride;
    tiles[row+left]=tiles[row+right]=tiles[row+((left+right)>>1)]=ACTIVE
   }
  }
  for(let k=stride+1;k<=high*stride+wide;k++)if(tiles[k]===ACTIVE){
   for(let j=k-stride;j<=k+stride;j+=stride){
    if(!tiles[j-1])tiles[j-1]=BORDER;
    if(!tiles[j])tiles[j]=BORDER;
    if(!tiles[j+1])tiles[j+1]=BORDER
   }
  }
 }
 selectTiles(n,moving){
  const {items,work,locked,tiles,tileOf,tileSize,stride}=this;
  // Free fall and global changes already require every grain.
  if(moving===n){
   if(this.localTiles)this.localTiles.count=n;
   this.core?.clear();return n
  }
  // Reuse the movement list from the external impulse check.
  if((this.burst||this.batchWake!==false)&&moving>=256&&moving*8>=stride*this.high)this.wakeBatch(moving);
  else for(let a=0;a<moving;a++){
   const p=items[work[a]];
   this.wakeBox(p.x,p.y)
  }
  if(this.localTiles&&!this.localTiles.invalid&&!this.core?.count)
   return this.localTiles.gather(this,n,moving);
  this.localTiles=null;
  if(this.core?.count)this.core.expose(this);
  const core=this.core?.count?this.core:null,limit=core?core.length:n;
  let count=0,touched=moving>0;
  for(let a=0;a<limit;a++){
   const i=core?core.ids[a]:a,p=items[i],k=(1+Math.floor(p.y/tileSize))*stride+1+Math.floor(p.x/tileSize);
   tileOf[i]=k;
   if(tiles[k]===ACTIVE)touched=true;
   if(tiles[k]||!locked[i])work[count++]=i
  }
  return touched?count:0
 }
 // Build one list of unordered nearby pairs per prediction. Reserve
 // extra space for contacts created by other constraints on this step.
 neighbours(n,pitch,gx,gy){
  const {first,next,cols,rows,x,y,locked,seat,degree,radii,work}=this;
  first.fill(-1,0,cols*rows);
  let count=0,{pairs}=this;
  const queued=this.queueing&&this.flow.moved;
  const limit=pitch*pitch,full=n===this.items.length;
  let cache=this.cache;
  if(this.cacheSupports){
   if(!cache||cache.ids.length<x.length||cache.dirty.length<cols*rows){
    this.cache=cache=new SupportCache(x.length,cols*rows,this.fastCell,this.fastDirty?.length>=cols*rows?this.fastDirty:null)
   }
   cache.begin(this,n,pitch,full)
  }else if(cache){cache.length=0;cache=null}
  // Resizing the world or growing an unusually long pair list can
  // replace a view. Only pass offsets from this instance's memory.
  if((!queued||!cache&&this.burst)&&this.kernel&&n>=256&&first.buffer===x.buffer&&next.buffer===x.buffer&&pairs.buffer===x.buffer&&
     (!cache||cache.dirty===this.fastDirty&&cache.cell===this.fastCell)){
   const scan=this.burst||this.batchWake!==false&&n>=2048&&!cache?this.kernel.burst:this.kernel.scan;
   // An overloaded pocket skips redundant pairs, but all of its grains
   // still need the exact wall tests. The support cache is off in this
   // case, so its scratch array can hold the compact insertion order.
   let subset=full?0:work.byteOffset,used=n;
   if(queued){
    subset=this.fastCell.byteOffset;used=0;
    for(let a=0;a<n;a++){
     const i=full?a:work[a];
     if(queued[i]===2)degree[i]=seat[i]=0;
     else this.fastCell[used++]=i
    }
   }
   const length=!used?0:scan(x.byteOffset,y.byteOffset,radii.byteOffset,locked.byteOffset,
    seat.byteOffset,degree.byteOffset,first.byteOffset,next.byteOffset,pairs.byteOffset,
    pairs.byteOffset+pairs.byteLength,subset,used,cache?cache.cell.byteOffset:0,cache?cache.dirty.byteOffset:0,cols,cols*rows,pitch,gx,gy);
   if(queued&&length!==-1)this.insertBacklog(pitch);
   // An overloaded pocket still uses the first 24 neighbours in order.
   // Preserve the request for pressure relief on the following tick.
   if(length< -1){this.overload=true;return -length-2}
   if(length>=0){
    if(cache)cache.finish(this,n,full);
    return length
   }
   // Dense overlaps use the scalar pressure limits. Reset the heads
   // before replaying the full insertion order from the first grain.
   first.fill(-1,0,cols*rows)
  }
  for(let a=0;a<n;a++){
   const i=full?a:work[a];
   const px=x[i],py=y[i],cell=cache?-cache.cell[i]:2+Math.floor(px/pitch)+cols*(2+Math.floor(py/pitch));
   if(queued&&queued[i]===2){degree[i]=seat[i]=0;continue}
   if(cache&&!cache.dirty[cell]){
    next[i]=first[cell];first[cell]=i;
    continue
   }
   let local=0;
   const ri=radii[i],li=locked[i];
   let deg=0,bits=0;
   // Bound pathological heaps drawn at the same point during pause.
   nearby:for(let row=cell-cols;row<=cell+cols;row+=cols){
    // Load the three cell heads together. Keep the previous left-to-right
    // pair order: changing it would also change the friction solver.
    let left=first[row-1],middle=first[row],right=first[row+1];
    while(left>=0||middle>=0||right>=0){
     let j;
     if(left>=0){j=left;left=next[j]}
     else if(middle>=0){j=middle;middle=next[j]}
     else{j=right;right=next[j]}
     const dx=px-x[j],dy=py-y[j];
     const d2=dx*dx+dy*dy;
     if(d2>limit)continue;
     if(++local>24){
      // The safety cap makes membership depend on traversal order.
      // Rebuild this exceptional batch without cached support.
      if(cache){
       this.cacheSupports=false;
       return this.neighbours(n,pitch,gx,gy)
      }
      break nearby
     }
     // Keep the original contact tolerance for slightly separated grains.
     const span=ri+radii[j];
     if(d2<(span+pitch*.038)**2){
      const down=dx*gx+dy*gy,cross=dx*gy-dy*gx;
      const margin=span*.08;
      // Each side bit is LEFT (1) or RIGHT (2). The sign test is
      // reversed at the opposite endpoint, including aligned contacts.
      seat[j]|=BASE*(li & (down>span*.15)) | (down> -margin)*(1+(cross>=0));
      bits|=BASE*(locked[j] & (down< -span*.15)) | (down<margin)*(1+(cross<=0));
      deg++;degree[j]++
     }
     if(li&&locked[j])continue;
     if(count===pairs.length){
      const larger=new Uint32Array(Math.max(n*12,count*2));larger.set(pairs);this.pairs=pairs=larger
     }
     pairs[count++]=i;pairs[count++]=j;
    }
   }
   // Only earlier grains are in the grid, so this is i's first write.
   // A compacted pocket from an impact or a pour can also need an
   // outlet, with no tool held. Reuse the normal neighbour count.
   if(local>=13)this.overload=true;
   degree[i]=deg;seat[i]=bits;
   next[i]=first[cell];first[cell]=i
  }
  if(queued)this.insertBacklog(pitch);
  if(cache)cache.finish(this,n,full);
  return count
 }
 insertBacklog(pitch){
  const {first,next,cols,x,y}=this;
  for(let a=0;a<this.flow.backlog;a++){
   const i=this.flow.extra[a],cell=2+Math.floor(x[i]/pitch)+cols*(2+Math.floor(y[i]/pitch));
   next[i]=first[cell];first[cell]=i
  }
 }
 // Resolve each pair along its own normal. Tangential displacement is
 // limited by the contact pressure, so a supported slope can resist slip.
 project(count,gx,gy,pass,passes=PASSES,bind=false){
  const reverse=pass&1;
  const {x,y,x0,y0,radii,pairs,locked,degree,quiet}=this;
  if(this.kernel&&count>=256&&x.buffer===pairs.buffer){
   const low=pairs.byteOffset,high=low+count*4;
   this.kernel.project(x.byteOffset,y.byteOffset,x0.byteOffset,y0.byteOffset,radii.byteOffset,
    locked.byteOffset,quiet.byteOffset,degree.byteOffset,reverse?high-8:low,
    reverse?low-8:high,reverse?-8:8,pass===passes-1,gx,gy,
    bind?this.phase.byteOffset:0,bind?this.wetSeat.byteOffset:0,bind?this.strength.byteOffset:0,
    bind?this.saturation.byteOffset:0,bind?this.inertia.byteOffset:0,
    bind&&this.uniform,bind?this.commonBond:0,bind?this.commonShear:0);
   return
  }
  for(let a=reverse?count-2:0;a>=0&&a<count;a+=reverse?-2:2){
   const i=pairs[a],j=pairs[a+1],span=radii[i]+radii[j];
   let nx=x[i]-x[j],ny=y[i]-y[j];
   const d2=nx*nx+ny*ny;
   if(d2>=span*span)continue;
   const d=Math.sqrt(d2);
   if(d<1e-6){nx=(i&1)?1:-1;ny=0}else{nx/=d;ny/=d}
   const penetration=span-d;
   // A grain painted inside the bed needs room. Wake its immediate
   // support only if the previous passes could not relieve the overlap.
   if(pass===passes-1&&(locked[i]||locked[j])&&penetration>span*.10&&degree[i]>=3&&degree[j]>=3){
    locked[i]=locked[j]=quiet[i]=quiet[j]=0
   }
   const slide=ny*(x0[i]-x0[j])-nx*(y0[i]-y0[j]);
   // An exposed grain rolls off the slope more easily than a grain
   // wedged between several neighbours in the interior.
   const limit=penetration*(degree[i]<3||degree[j]<3 ? .145 : .29);
   const friction=clamp(slide,-limit,limit);
   const cx=nx*penetration+ny*friction,cy=ny*penetration-nx*friction;
   // A resting base carries the load without receiving a new impulse
   // from every grain in the column on every solver pass.
   const weight=locked[i]?0:locked[j]?1:.5-.18*(nx*gx+ny*gy);
   x[i]+=cx*weight;y[i]+=cy*weight;
   x[j]-=cx*(1-weight);y[j]-=cy*(1-weight)
  }
 }
 // The linked lists are immutable for all four projection passes.
 // Cache the nonempty cell ranges in the original body/row/column
 // order. Candidate positions are still tested after each projection.
 ashCandidates(solids,n){
  const {pitch,cols,rows,first}=this,pad=pitch*1.6;
  const near=use151_3?(this.ashNearby??=[]):[];
  near.length=0;
  // Consecutive ranges preserve body, row and column traversal order.
  if(!(this.ashEnds?.length>=solids.length))this.ashEnds=new Uint32Array(2*solids.length);
  let cells=this.ashCells??=new Uint32Array(64),cursor=0;
  // Bound the occupied region once. Include an extra cell for floor()
  // rounding and bypass this shortcut if PressFlow has a backlog.
  let left=-Infinity,right=Infinity,top=-Infinity,bottom=Infinity;
  if(n<=solids.length*10&&!this.queueing){
   const {x,y,work}=this,full=n===this.items.length;
   left=top=Infinity;right=bottom=-Infinity;
   for(let j=0;j<n;j++){
    const i=full?j:work[j],u=x[i],v=y[i];
    left=Math.min(left,u);right=Math.max(right,u);
    top=Math.min(top,v);bottom=Math.max(bottom,v)
   }
   left-=pad+pitch;right+=pad+pitch;top-=pad+pitch;bottom+=pad+pitch
  }
  for(const b of solids){
   const {min,max}=b.bounds;
   if(min.x>right||max.x<left||min.y>bottom||max.y<top)continue;
   const l=clamp(Math.floor((min.x-pad)/pitch)+2,0,cols-1),r=clamp(Math.floor((max.x+pad)/pitch)+2,0,cols-1);
   const t=Math.max(0,Math.floor((min.y-pad)/pitch)+2),d=Math.min(rows-1,Math.floor((max.y+pad)/pitch)+2);
   const start=cursor;
   for(let j=t;j<=d;j++)for(let k=j*cols+l;k<=j*cols+r;k++)if(first[k]>=0){
    if(cursor===cells.length){
     this.ashCells=new Uint32Array(cursor*2);this.ashCells.set(cells);cells=this.ashCells
    }
    cells[cursor++]=k
   }
   if(cursor!==start){this.ashEnds[near.length]=cursor;near.push(b)}
  }
  return near
 }
 bounds(sim,solids,gx,gy){
  const {items,x,y,x0,y0,radii,locked,work,workCount}=this,{w,h}=sim;
  const full=workCount===items.length;
  if((this.burst||this.batchWake!==false)&&this.kernel&&workCount>=256){
   this.kernel.walls(x.byteOffset,y.byteOffset,x0.byteOffset,y0.byteOffset,radii.byteOffset,
    locked.byteOffset,full?0:work.byteOffset,workCount,w,h)
  }else for(let a=0;a<workCount;a++){
   const i=full?a:work[a];
   if(locked[i])continue;
   const r=radii[i];
   if(x[i]<r||x[i]>w-r){
    const edge=clamp(x[i],r,w-r),friction=Math.abs(edge-x[i])*.62;
    y[i]+=clamp(y0[i]-y[i],-friction,friction);x[i]=edge
   }
   if(y[i]<r||y[i]>h-r){
    const edge=clamp(y[i],r,h-r),friction=Math.abs(edge-y[i])*.62;
    x[i]+=clamp(x0[i]-x[i],-friction,friction);y[i]=edge
   }
  }
  if(sim.barriers?.list.length){
   const probe=this.probe,patch=this.packets;
   for(let a=0;a<workCount;a++){
    const i=full?a:work[a],r=radii[i];
    if(locked[i])continue;
    const travel=Math.abs(x[i]-x0[i])+Math.abs(y[i]-y0[i]);
    if(travel<r*.7)continue;
    if(patch&&travel<patch.pitch&&x0[i]>=0&&x0[i]<=w&&y0[i]>=0&&y0[i]<=h&&
       !patch.near[Math.floor(x0[i]/patch.pitch)+Math.floor(y0[i]/patch.pitch)*patch.cols])continue;
    probe.x=x[i];probe.y=y[i];
    sim.barriers.clip(probe,x0[i],y0[i],r);
    x[i]=probe.x;y[i]=probe.y
   }
  }
  // Body bounds cull most tests. For busy scenes query the local grain
  // grid instead of testing every grain against every body.
  const {pitch,cols,first,next}=this,probe=this.probe;
  const cached=solids===this.ashNearby,still=this.still151,stats=sim.profile?.sand;
  let index=0;
  for(const b of solids){
   const start=cached&&index?this.ashEnds[index-1]:0,end=cached?this.ashEnds[index++]:0;
   const {min,max}=b.bounds,pad=pitch*1.6;
   // The editable mask has staircase edges even on a perfect circle.
   // Use its smooth outer surface until the player cuts or deforms it.
   const disk=diskRadius(b);
   let prepared=false;
   const left=clamp(Math.floor((min.x-pad)/pitch)+2,0,cols-1),right=clamp(Math.floor((max.x+pad)/pitch)+2,0,cols-1);
   const top=Math.max(0,Math.floor((min.y-pad)/pitch)+2),bottom=Math.min(this.rows-1,Math.floor((max.y+pad)/pitch)+2);
   for(let j=cached?0:top;j<=(cached?0:bottom);j++)for(let k=cached?start:j*cols+left;k<=(cached?end-1:j*cols+right);k++){
    for(let i=first[cached?this.ashCells[k]:k];i>=0;i=next[i]){
     if(still&&still[i]===1&&locked[i]&&x[i]===x0[i]&&y[i]===y0[i])continue;
     if(stats)stats.candidates++;
     const r=radii[i];
     if(x[i]<min.x-r||x[i]>max.x+r||y[i]<min.y-r||y[i]>max.y+r)continue;
     probe.x=x[i];probe.y=y[i];
     if(disk){
      if(stats)stats.probes++;
      const dx=x[i]-b.position.x,dy=y[i]-b.position.y,d2=dx*dx+dy*dy;
      if(d2>=(disk+r)**2)continue;
      const k=(disk+r)/Math.sqrt(d2||1);
      probe.x=b.position.x+(d2?dx*k:disk+r);probe.y=b.position.y+dy*k
     }else{
      if(!prepared){this.contact.frame(b);prepared=true}
      // A cinder may advance from above both corners to between
      // their vertical faces in a single prediction. Resolve first
      // contact along its path, before the final point changes side.
      let hit=false;
      if(this.ashOnly&&b.isStatic&&b.label==='wood'&&b.art.mesh){
       const du=x[i]-x0[i],dv=y[i]-y0[i],span=Math.max(Math.abs(du),Math.abs(dv));
       if(span>r*.55){
        const steps=Math.ceil(span/(r*.45));
        for(let j=1;j<steps;j++){
         probe.x=x0[i]+du*j/steps;probe.y=y0[i]+dv*j/steps;
         if(this.contact.resolve(sim,b,probe,r,i)){hit=true;break}
        }
        if(!hit){probe.x=x[i];probe.y=y[i]}
       }
      }
      if(!hit&&!this.contact.resolve(sim,b,probe,r,i))continue
     }
     if(still)still[i]=2;
     if((probe.x-x[i])*gx+(probe.y-y[i])*gy<0){
      const p=items[i];
      if(!p.support&&!b.isSleeping&&!b.isStatic&&!sim.grab?.members.has(b)&&!sim.barriers?.list.includes(b))
       this.launch(sim,p,b.velocity.x,b.velocity.y);
      p.support=b.id+1
     }
     x[i]=clamp(probe.x,r,w-r);y[i]=clamp(probe.y,r,h-r)
    }
   }
  }
 }
 predict(size,full,s,dt,gx,gy,contactGravity,residual){
  const {items,x,y,x0,y0,degree,locked,quiet,work}=this;
  for(let a=0;a<size;a++){
   const i=full?a:work[a],p=items[i];
   const touching=degree[i]>0||p.support;
   x0[i]=p.x;y0[i]=p.y;
   if(locked[i]){x[i]=p.x;y[i]=p.y;continue}
   // A persistent contact already balances most of the load. Predict
   // only its residual so it does not have to spring back every step.
   const acc=(quiet[i]>=2 ? residual : touching ? contactGravity : .278)*dt;
   // Once in the clear a tossed grain should retain its sideways
   // momentum. Keep the original resistance in contact with the bed.
   const loss=p.loadFactor?(p.kind==='ash'?.062:p.kind==='snow'?.1:
    p.kind==='powder'?.012:.008+(touching&&this.wetSeat[i]?.24*(p.bond||0)+.07*p.moisture:.008*(p.bond||0))):0;
   const retain=1-(loss||(p.launched&&!touching ? .002 : .008))*dt;
   p.vx=clamp(p.vx*retain+acc*gx,-s*.18,s*.18);
   p.vy=clamp(p.vy*retain+acc*gy,-s*.18,s*.18);
   x[i]=p.x+dt*p.vx;y[i]=p.y+dt*p.vy
  }
 }
 commitStep(sim,moving,size,full,ux,uy,steps,restSpeed){
  const {items,x,y,x0,y0,work,locked,quiet,seat,degree,tiles,tileOf}=this;
  const {w,h,size:s}=sim,n=items.length;
  let peak=0,energy=0;
  for(let a=0;a<size;a++){
   const i=full?a:work[a],p=items[i];
   const vx=(x[i]-x0[i])*steps,vy=(y[i]-y0[i])*steps;
   if(moving<n&&locked[i]&&tiles[tileOf[i]]===BORDER&&!vx&&!vy)continue;
   const r=p.r+s*.001;
   const packed=degree[i]>=3;
   const edge=(ux<-.9&&x[i]<=r)||(ux>.9&&x[i]>=w-r)||
    (uy<-.9&&y[i]<=r)||(uy>.9&&y[i]>=h-r);
   const braced=packed||(seat[i]&(LEFT|RIGHT))===(LEFT|RIGHT);
   const supported=edge||p.support!==0||((seat[i]&BASE)!==0&&(locked[i]!==0||braced));
   if(locked[i]&&supported&&!vx&&!vy)continue;
   if(locked[i])locked[i]=quiet[i]=0;
   const speed2=p.vx*p.vx+p.vy*p.vy;
   const projected=vx*vx+vy*vy;
   const speedLimit=Math.max((s*.009)**2,speed2);
   const scale=projected>speedLimit?Math.sqrt(speedLimit/projected):1;
   // Dissipate only the extra upward speed created by separating
   // compressed neighbours. Preserve existing blast and brush impulses.
   const incoming=Math.min(0,p.vx*ux+p.vy*uy);
   const rise=packed ? .5*Math.min(0,(vx*ux+vy*uy)*scale-incoming) : 0;
   p.vx=vx*scale-rise*ux;p.vy=vy*scale-rise*uy;
   if(p.moisture)p.seated=this.wetSeat[i]=supported?10:Math.max(0,this.wetSeat[i]-1);
   if(p.bond&&p.seated&&degree[i]&&projected<speed2*.96){
    const damping=1-.48*p.bond;
    p.vx*=damping;p.vy*=damping
   }
   p.x=x[i];p.y=y[i];
   if(this.localTiles)this.localTiles.moved[i]=1;
   const v2=p.vx*p.vx+p.vy*p.vy;
   peak=Math.max(peak,v2);energy+=v2;
   const resisted=projected<speed2*.95;
   p.rest=v2<restSpeed*restSpeed&&(supported||!this.reorient&&(resisted||degree[i]>0));
   if(p.launched&&(supported||p.rest||(packed&&resisted)))p.launched=false;
   if(p.rest)p.vx=p.vy=0;
   if(projected<(s*.0045)**2&&(supported||packed&&resisted)){
    if(quiet[i]<7)quiet[i]++;
    if(quiet[i]===7&&supported){locked[i]=1;p.rest=true;p.vx=p.vy=0}
   }else quiet[i]=0
  }
  this.lowEnergy=peak<(s*.021)**2&&energy<n*(s*.0022)**2
 }
 step(sim){
  const stats=sim.profile?.sand;
  let clock=stats&&performance.now();
  if(this.tipping?.size)this.followTips(sim);
  const {items}=this,n=items.length;
  this.workCount=0;this.packets=null;this.grouped=0;
  if(!n){
   this.localTiles=null;this.burst=false;
   this.core=null;this.packTicks=0;this.slopes=null;this.flow=null;this.overload=false;this.queueing=false;
   this.wakeAll();this.poses.clear();this.previous.length=0;this.list=null;this.idle=false;return
  }
  const {size:s,w,h,engine}=sim,{x:gx,y:gy}=engine.gravity;
  const gravity=Math.hypot(gx,gy)||1,ux=gx/gravity,uy=gy/gravity;
  this.ashOnly=ashGrid&&items.every(p=>p.cinder);
  const areas=sim.areas,reuse=areas?.running&&!areas.full&&!areas.changed;
  const solids=reuse?areas.solid:(this.solids??=[]);
  if(!reuse)for(const b of sim.bodies)if(!b.isSensor&&!b.pocket)solids.push(b);
  try{this.solveGrains(sim,solids,stats,clock,n,items,s,w,h,gx,gy,gravity,ux,uy)}
  finally{if(!reuse)solids.length=0;if(this.ashNearby)this.ashNearby.length=0}
 }
 solveGrains(sim,solids,stats,clock,n,items,s,w,h,gx,gy,gravity,ux,uy){
  const reset=this.list!==items||this.gx!==gx||this.gy!==gy||
   this.w!==w||this.h!==h||this.scale!==s;
  if(reset){
   // Temporarily release directional support after a turn of gravity.
   // Return to load-bearing contacts once a free layer can cross the tank.
   const turned=this.list===items&&(gx||gy)&&(this.gx||this.gy)&&
    this.gx*ux+this.gy*uy<.8*Math.hypot(this.gx,this.gy);
   this.reorient=turned?Math.ceil(Math.sqrt(12*Math.max(w,h)/gravity)):0
  }else if(this.reorient)this.reorient--;
  if(reset||!this.adaptive){this.core=null;this.packTicks=0}
  const asleep=this.idle&&!reset&&this.count===n;
  const area=this.sleepBounds;
  // Moving objects on the other side of the screen cannot disturb a pile
  // resting on the floor. Still check for wind, portals and brush impulses.
  if(asleep&&area&&!this.poses.size&&solids.every(b=>b.bounds.max.x<area.left||b.bounds.min.x>area.right||
     b.bounds.max.y<area.top||b.bounds.min.y>area.bottom)&&
     !items.some(p=>p.vx||p.vy||!p.rest||p.portalAt>sim.t))return;
  const pitch=this.pitch=s*.148;
  this.prepare(w,h,pitch);
  this.tileSize=pitch*3;
  this.wide=Math.ceil(w/this.tileSize);this.high=Math.ceil(h/this.tileSize);
  this.stride=this.wide+2;
  const tileCount=this.stride*(this.high+2);
  if(!this.tiles||this.tiles.length<tileCount)this.tiles=new Uint8Array(tileCount);
  else this.tiles.fill(0,0,tileCount);
  // Compare poses after load transfer. A block can move by a fraction of
  // a pixel under gravity each tick, then settle back on the same grains.
  if(reset)this.wakeAll();
  for(const b of this.sleepers){
   const track=this.tracks.get(b);
   if(!b.isSleeping){
    // A direct wake may leave both grain anchors in place. Preserve
    // the direct response, but only relay if the support actually moved.
    const pose=this.poses.get(b),feet=track.feet;
    const seated=pose&&pose.mesh===b.art.mesh&&feet&&
     Math.abs(b.position.x-pose.x)+Math.abs(b.position.y-pose.y)+
     Math.abs(b.angle-pose.a)*Math.max(b.art.width,b.art.height)*s*.5<=.12&&
     this.stillSeated(feet[0],s*.035)&&this.stillSeated(feet[1],s*.035);
    track.quiet=track.stableSteps=0;track.feet=null;
    this.sleepers.delete(b);
    if(!seated||sim.grab?.members.has(b)||b.speed*b.speed>.08)this.wakeStack(b)
   }else track.time=sim.t
  }
  // A held tool is excluded from load transfer in Grains.support.
  // Its sweep and all solid collision passes still run as usual.
  if(solids.some(b=>!b.isStatic&&!b.isSleeping&&!sim.grab?.members.has(b)))this.support(sim,true);
  sim.barriers?.sweep(sim,items);
  sim.barriers?.lanes149?.(sim);
  this.trackSolids(solids,sim.areas);
  // Swept poses are known here, including several moves per physics tick.
  // A handle in empty air must not pressurise an unrelated bed. The
  // sweep already moved struck grains. Also include newly vacated supports
  // and a generous margin for adjacent pressure-grid reservations.
  const press=sim.grab&&sim.grab.parts.some(({b})=>{
   if(!this.changedSupports.has(b.id+1))return false;
   const {min,max}=b.bounds,pad=s*.5;
   for(const p of items)if(p.support===b.id+1||
    p.x>=min.x-pad&&p.x<=max.x+pad&&p.y>=min.y-pad&&p.y<=max.y+pad)return true;
   return false
  });
  if(reset){this.flow=null;this.slopes=null}
  if(press||this.flow?.pending||this.overload){
   this.overload=false;
   if(!this.flow)this.flow=new PressFlow();
   if(stats){const now=performance.now();stats.wake+=now-clock;clock=now}
   this.flow.move(this,sim,solids,press);
   if(stats){const now=performance.now();stats.flow+=now-clock;clock=now}
  }
  this.longStroke=false;
  this.queueing=this.flow?.time===sim.t&&this.flow.backlog>0;
  if(!this.changedSupports.size&&asleep&&!items.some(p=>p.vx||p.vy||!p.rest||p.portalAt>sim.t))return this.syncRest(sim,solids);
  this.ensureCapacity(n,reset);
  this.syncItems(reset);
  const {x,y,radii,locked,quiet,work}=this;
  if(reset)this.fast=0;
  let peak=0,moving=0;
  // External writes still need a linear audit. Fold tile changes into
  // that same read. Rebuild only after compaction, rescale or repacking.
  let index=this.localTiles;
  if(reset||index?.invalid||index?.cells!==this.tileOf||index?.count>n||index?.head.length!==this.tiles.length||
     this.core?.count||this.queueing||sim.areas?.full||n<64)index=null;
  if(!index&&n>=64&&!this.core?.count&&!this.queueing&&!sim.areas?.full)index=new GrainTiles(this);
  this.localTiles=index;
  // Wind, portals and pressure can write directly to any member of a
  // group. Check those writes before excluding buried grains from work.
  for(let i=0;i<n;i++){
   const p=items[i];radii[i]=p.r;
   if(index){
    if(p.x<0||p.y<0||!(p.x<w&&p.y<h))index.invalid=true;
    else if(i>=index.count||!locked[i]||p.x!==x[i]||p.y!==y[i]||index.moved[i]){
     index.move(i,(1+Math.floor(p.y/this.tileSize))*this.stride+1+Math.floor(p.x/this.tileSize));
     index.moved[i]=0
    }
   }
   if(locked[i]){
    // A portal or the drag sweep can move a support across many tiles
    // before this step. The grains it used to carry must also be visited.
    const displaced=p.x!==x[i]||p.y!==y[i];
    if(displaced)this.wakeBox(x[i],y[i]);
    if(!displaced&&!p.vx&&!p.vy&&p.rest&&!(p.portalAt>sim.t)&&
       !(p.support&&this.changedSupports.has(p.support)))continue;
    locked[i]=quiet[i]=0
   }
   p.support=0;work[moving++]=i;
   peak=Math.max(peak,p.vx*p.vx+p.vy*p.vy)
  }
  const size=this.workCount=this.selectTiles(n,moving),full=size===n;
  if(asleep&&!size)return this.syncRest(sim,solids);
  // Sorting out stable contacts only pays off when most grains are at rest.
  this.cacheSupports=!this.queueing&&moving*2<size;
  if(reset||this.count!==n||asleep)this.calm=0;
  this.idle=false;this.revision++;this.list=items;this.count=n;
  this.gx=gx;this.gy=gy;this.w=w;this.h=h;this.scale=s;
  // Keep the smaller substep briefly after a fast impact. Rapid switching
  // at the threshold used to change the compression of the whole heap.
  this.fast=peak>(s*.068)**2?8:Math.max(0,(this.fast||0)-1);
  const steps=this.fast||gravity*.278>s*.022 ? 2 : 1,dt=1/steps;
  // Limit penetration on an existing contact even at the strongest
  // gravity presets. Grains in free flight get the full acceleration.
  const contactGravity=Math.min(.278,s*.022/gravity);
  const residual=Math.min(.08,s*.004/gravity);
  const restSpeed=Math.min(s*.0014,gravity*.11);
  // Under sustained frame pressure keep both predictions and both
  // directions of friction, but do fewer relaxation iterations during
  // mass stirring. Slow settling and isolated contacts retain all four.
  const passes=this.relaxed&&press&&size>=2048&&steps===2&&this.burst?2:PASSES;
  // Only immutable masks are memoized. Keep every integration, sweep,
  // pressure link, support update and impulse in the original order.
  this.contact.memo=use151_6&&steps>1&&solids.length>=8&&size>=24?
   (this.queries?.id.length>=size*2?this.queries:(this.queries=new DiscQueries(size))):null;
  if(this.contact.memo)this.contact.memo.id.fill(0);
  const localRest=use151_4&&this.cacheSupports&&solids.length>=4;
  if(localRest&&!(this.quietMask?.length>=n))this.quietMask=new Uint8Array(x.length);
  const still=this.still151=localRest?this.quietMask:null;
  if(stats){stats.cycles+=steps;stats.passes+=passes*steps;stats.work+=size}
  const bind=(this.wet||this.mixed)&&this.phaseData(size,full);
  for(let sub=0;sub<steps;sub++){
   if(still)still.fill(0,0,n);
   this.predict(size,full,s,dt,gx,gy,contactGravity,residual);
   if(stats){const now=performance.now();stats.wake+=now-clock;clock=now}
   const count=this.neighbours(size,pitch,ux,uy);
   // Use the common grid for sparse mixed material. Do not opt it in
   // to the cinder-only sweep or change radii, phase, or contact rules.
   const sparse=use151_3&&solids.length>=8&&size*3<this.cols*this.rows;
   const nearby=(this.ashOnly||sparse)&&solids.length>=4?this.ashCandidates(solids,size):solids;
   const coupled=bind&&this.kernel&&this.wetKernel!==false&&count>=256&&
    this.pairs.buffer===this.x.buffer&&this.phase.buffer===this.x.buffer;
   if(bind&&!coupled)this.bindPairs(count);
   if(stats){const now=performance.now();stats.pairs+=now-clock;clock=now}
   for(let pass=0;pass<passes;pass++){
    // On gravity changes the old load direction must not pin a falling layer.
    this.project(count,this.reorient?0:ux,this.reorient?0:uy,pass,passes,coupled&&pass===0);
    if(stats){const now=performance.now();stats.pairs+=now-clock;clock=now}
    this.bounds(sim,nearby,gx,gy);
    // Re-certify after each prediction on the swept poses. Only a locked
    // support with NO contact anywhere in the first traversal may sleep.
    // Loaded boundaries stay in the pair graph. Any displacement or
    // unlocking immediately restores exact tests, even within a pass.
    if(still&&!pass)for(let a=0;a<size;a++){
     const i=full?a:work[a];
     if(!still[i]&&locked[i]&&x[i]===this.x0[i]&&y[i]===this.y0[i]){
      still[i]=1;
      if(stats)stats.sleepChecks++
     }
    }
    if(stats){const now=performance.now();stats.bodies+=now-clock;clock=now}
   }
   this.commitStep(sim,moving,size,full,ux,uy,steps,restSpeed)
  }
  this.contact.memo=null;
  let slipped=false;
  if(this.naturalSlopes&&n>=12&&(gx||gy)&&!this.queueing&&!press){
   const slopes=this.slopes??=new SandSlopes(sim,ux,uy);
   if(++slopes.step%4===0)slipped=slopes.release(this,solids,ux,uy,gravity,sim.grab?.members)
  }
  this.calm=!slipped&&this.lowEnergy?(this.calm||0)+1:0;
  if(this.calm>=16&&this.calm%4===0&&this.connected(sim)){
   let left=w,right=0,top=h,bottom=0,onBody=false;
   for(const p of items){
    if(p.support){onBody=true;break}
    left=Math.min(left,p.x-s);right=Math.max(right,p.x+s);
    top=Math.min(top,p.y-s);bottom=Math.max(bottom,p.y+s)
   }
   this.sleepBounds=onBody?null:{left,right,top,bottom};
   this.burst=false;
   this.reorient=false;this.idle=true;locked.fill(1,0,n);
   this.packCore(solids)
  }else if(this.adaptive&&n>=1024&&!press&&!this.queueing&&moving*6<n&&++this.packTicks>=96){
   // Long-running pours need not wait for global sleep to merge a
   // locally settled region. Leave the entire current work set alone.
   this.packCore(solids)
  }
  this.syncRest(sim,solids)
 }
}
if(typeof module!=='undefined')module.exports=PBDSand;else root.PBDSand=PBDSand
})(globalThis,typeof require==='function'?require('./grains.js'):globalThis.Grains);
