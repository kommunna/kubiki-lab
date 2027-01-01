
'use strict';
// Local failure of a 2-D sheet. Particle pairs are strain gauges, never
// springs, constraints or a triangle mesh. Only the constitutive parameters
// depend on the material. Loops are in body coordinates, outer first by area.
(function(root){
const {abs,sqrt,min,max}=Math;
const Surface=typeof require==='function'?require('./surface.js'):root.Surface;
// Dimensionless game parameters. Failure depends on local strain. A low
// compliance limits bending before a brittle crack, independently of
// the energy needed to start it. Only ductile solids retain a new shape.
function brittle(compliance,tension,shock,impact,limit,onset,overstrain){
 return {brittle:true,compliance,tension,compression:tension*2.35,shock,impact,limit,
  onset,stripOnset:onset,yield:tension*.48,overstrain,heat:0,minArea:6,
  stiffness:.96,damping:.38,returnRate:.22,flow:0,plasticity:0}
}
function soft(stiffness,damping,returnRate,impact,compliance){
 return {elastic:true,stiffness,damping,returnRate,impact,compliance,flow:0,plasticity:0,
  yield:.45,limit:8,heat:0,onset:Infinity,stripOnset:Infinity}
}
function putty(flow,returnRate,impact){
 return {ductile:true,flow,returnRate,impact,stiffness:.49,damping:.33,compliance:1,
  plasticity:1,yield:.31,tension:1.55,compression:1.7,shock:1.95,overstrain:6.5,
  heat:0,minArea:6,limit:8,onset:.74,stripOnset:.8}
}
const laws={
 iron:{onset:.60,stripOnset:.72,yield:.095,tension:.54,compression:.78,shock:.40,overstrain:1.75,heat:.28,minArea:6},
 wood:{...brittle(.46,.13,.24,.68,.79,.565,.72),timber:true,
  stiffness:.92,damping:.73,returnRate:.105},
 glass:brittle(.135,.023,.13,.43,.155,.72,.19),
 ice:brittle(.24,.067,.165,.49,.42,.6,.28),
 brick:brittle(.21,.081,.26,.38,.53,.58,.36),
 coal:brittle(.26,.061,.14,.82,.39,.45,.25),
 stone:brittle(.16,.095,.35,.29,.69,.66,.55),
 soil:brittle(.34,.103,.18,.75,.6,.48,.38),
 cube:soft(.94,.48,.22,.28,.46),
 rubber:soft(.7,.82,.16,.9,1),
 sponge:soft(.42,.27,.11,1.14,1),
 jelly:soft(.32,.89,.075,1.02,1.08),
 slime:soft(.25,.55,.033,1.18,1.12),
 plastic:putty(.63,.024,1.14),
 mud:putty(.46,.052,.96)
};
function gauges(c){
 const {id,to}=c.groups,from=[],toSite=[],inv=[];
 for(let i=0;i<c.n;i++)for(let k=to[i];k<to[i+1];k++){
  const j=id[k];if(i>=j)continue;
  const d=Math.hypot(c.x[i]-c.x[j],c.y[i]-c.y[j]);
  if(d<1e-6||d>1.92*c.step)continue;
  from.push(i);toSite.push(j);inv.push(1/d)
 }
 return {a:Uint16Array.from(from),b:Uint16Array.from(toSite),inv:Float64Array.from(inv)}
}
// The actual polygon boundaries live in material coordinates. The solver
// uses major/minor axes and a shifted origin even after a second fracture.
function stoneRim(r,x,y,reach,u=0,v=0){
 return r.vertical?Surface.rim(r.minerals,y,x+r.start,reach,v,u,r.base.cells):
  Surface.rim(r.minerals,x+r.start,y,reach,u,v,r.base.cells)
}
function stoneSites(r,sheet){
 const c=r.cloud,{a,b}=c.gauges||{};
 r.minerals=sheet;
 // Private weights for this load history, independent of the shared
 // templates. Sample only once per rest shape, never per frame.
 const reach=r.rimReach=max(.33,min(c.step*.31,sheet.source.unit*.135));
 c.rims=new Float32Array(a?a.length:c.n);
 for(let k=0;k<c.rims.length;k++){
  const x=a?(c.x[a[k]]+c.x[b[k]])*.5:c.x[k],y=a?(c.y[a[k]]+c.y[b[k]])*.5:c.y[k];
  let edge=stoneRim(r,x,y,reach);
  // A long gauge can intersect a small grain away from its midpoint.
  // Quarter samples have less leverage than the centre of the gauge.
  if(a&&edge<.68&&c.gauges.inv[k]*reach<.42){
   const u=(c.x[a[k]]-x)*.5,v=(c.y[a[k]]-y)*.5;
   edge=max(edge,.68*stoneRim(r,x-u,y-v,reach),.68*stoneRim(r,x+u,y+v,reach))
  }
  c.rims[k]=1-.12*edge*edge
 }
}
function textureTurn(r,f,t,h){
 const [x,y]=at(f.a,f.b,t,r.vertical?-h:h);
 const u=(f.b[0]-f.a[0])/f.size,v=(f.b[1]-f.a[1])/f.size;
 let a,b,weight=0;
 if(r.grain){
  const g=r.grain,sign=r.vertical?-1:1;
  const slope=sign*Surface.tangent(r.timber,r.vertical?y:x+r.start,r.vertical?x+r.start:y,
   r.vertical?g.y:g.x,r.vertical?g.x:g.y);
  a=g.x-slope*g.y;b=g.y+slope*g.x;weight=1.12/(1+slope*slope)
 }else{
  // Preserve the direction of loading outside a narrow halo. The
  // cross product already includes the vertical frame's handedness.
  return stoneRim(r,x,y,r.rimReach*1.72,u,v)
 }
 return weight*(u*a+v*b)*(u*b-v*a)*(r.vertical?-1:1)
}
// Invariant under rigid motion. A steeper slope above yield keeps the
// single-stroke response. Evaluate directly from the current distances:
// returning to the same shape always gives the same load, even after
// thousands of reversals. No material history is written by this test.
function measure(c,law,grain){
 const {x,y,dx,dy,hot,gauges:{a,b,inv},sectionScale}=c;
 let peak=0,best=-1;
 for(let k=0;k<a.length;k++){
  const i=a[k],j=b[k],u=x[i]+dx[i]-x[j]-dx[j],v=y[i]+dy[i]-y[j]-dy[j];
  const strain=sqrt(u*u+v*v)*inv[k]-1;
  // Opening across the fibres separates them more easily. Use the
  // reference gauge, never the temporary direction after a large bend.
  const cross=grain?((x[i]-x[j])*grain.y-(y[i]-y[j])*grain.x)*inv[k]:0;
  const strength=(c.rims?c.rims[k]:1)*(1-law.heat*.5*(hot[i]+hot[j]))*(1-(strain>0?.32:.13)*cross*cross);
  const excess=max(0,abs(strain)-law.yield*strength)/(law.overstrain*strength);
  const impulse=c.pressure?max(c.pressure[i],c.pressure[j]):
   c.impact?max(c.res[i],c.res[j])/(law.shock*c.step):0;
  // Contact pressure is scalar, so do not project it onto each gauge.
  const load=excess+(grain?max(impulse,abs(strain)/((strain>0?law.tension:law.compression)*strength)):
   max(impulse,abs(strain)/(strain>0?law.tension:law.compression))/strength);
  const ratio=c.loss?load/(1-.5*(c.loss[i]+c.loss[j])):sectionScale?load/sectionScale[k]:load;
  if(ratio>peak){peak=ratio;best=k}
 }
 c.critical=best;
 return peak
}
function area(p){
 let sum=0;
 for(let i=0,j=p.length-1;i<p.length;j=i++)sum+=p[j][0]*p[i][1]-p[j][1]*p[i][0];
 return sum*.5
}
function inside(path,x,y){
 let odd=false;
 for(let i=0,j=path.length-1;i<path.length;j=i++){
  const [a,b]=path[i],[u,v]=path[j];
  if((b>y)!==(v>y)&&x<a+(u-a)*(y-b)/(v-b))odd=!odd
 }
 return odd
}
// Find the two closest faces bounding material around a failed pair.
// Intersections beyond the first void on either side cannot extend a crack.
function chord(loops,x,y,u,v){
 let left,right,parity=false;
 for(const ring of loops){
  for(let i=0;i<ring.length;i++){
   const p=ring[i],q=ring[(i+1)%ring.length];
   const a=p[0]-x,b=p[1]-y,h=q[0]-p[0],k=q[1]-p[1];
   const d=a*v-b*u,e=h*v-k*u;
   if((d>0)===(d+e>0))continue;
   const f=-d/e,t=(a+h*f)*u+(b+k*f)*v;
   if(t>0)parity=!parity;
   if(t>0?right&&right.t<t:left&&left.t>t)continue;
   const hit={ring,i,t,f,p:[x+t*u,y+t*v],s:abs(e)/Math.hypot(h,k)};
   if(t>0)right=hit;else left=hit
  }
 }
 if(!parity||!left||!right)return;
 return [left,right]
}
const length=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function arc(a,b){
 const p=a.ring,out=[a.p];
 for(let i=a.i;;){
  i=(i+1)%p.length;out.push(p[i]);
  if(i===b.i)break
 }
 out.push(b.p);return out
}
// Recede the two lips by arc length. Leave an actual gap in both the
// painted rim and collision geometry, including after the next re-fit.
function trim(path,d){
 for(let side=0;side<2;side++){
  let amount=d,i=0;
  while(i+2<path.length&&length(path[i],path[i+1])<=amount){
   amount-=length(path[i],path[i+1]);i++
  }
  const p=path[i],q=path[i+1],f=min(.99,amount/max(1e-9,length(p,q)));
  path.splice(0,i+1,[p[0]+(q[0]-p[0])*f,p[1]+(q[1]-p[1])*f]);
  path.reverse()
 }
 return path
}
// Both sides of the break follow the stored trail in opposite order.
function seam(left,right,trail,reverse){
 if(!trail)return [];
 const result=[];
 for(let k=1;k+1<trail.length;k++){
  const [t,h]=trail[reverse?trail.length-1-k:k];
  result.push(reverse?at(right,left,t,h):at(left,right,t,h))
 }
 return result
}
function divide(loops,a,b,gap,law,trail,lips){
 if(lips)lips.length=0;
 function bridge(p,q,reverse){
  const u=p.at(-1),v=q[0],edge=seam(u,v,trail,reverse);
  if(lips)lips.push([u,...edge,v]);
  return edge
 }
 const rest=loops.filter(p=>p!==a.ring&&p!==b.ring);
 if(a.ring!==b.ring){
  const p=trim(arc(a,a),gap),q=trim(arc(b,b),gap);
  const joined=p.concat(bridge(p,q,false),q,bridge(q,p,true));
  return [[joined,...rest].sort((a,b)=>abs(area(b))-abs(area(a)))]
 }
 // Two arcs of the same boundary enclose two regions. Assign every other
 // hole to its enclosing region. This includes cuts starting in a hole.
 const p=trim(arc(a,b),gap),q=trim(arc(b,a),gap);
 if(p.length<3||q.length<3)return;
 p.push(...bridge(p,p,true));
 q.push(...bridge(q,q,false));
 if(area(loops[0])<0){
  p.reverse();q.reverse();
  for(let i=0;i<rest.length;i++)rest[i]=rest[i].slice().reverse()
 }
 const pieces=[];
 for(const loop of [p,q,...rest])if(area(loop)>0)pieces.push([loop]);
 if(pieces.length!==2)return;
 for(const hole of [p,q,...rest])if(area(hole)<0){
  const part=pieces.find(([outer])=>inside(outer,...hole[0]));
  if(!part)return;
  part.push(hole)
 }
 if(pieces.some(part=>part.reduce((sum,p)=>sum+area(p),0)<law.minArea))return;
 return pieces
}
function neck(loops,{x,y,u,v}){
 const hits=chord(loops,x,y,u,v);
 if(!hits||hits[0].ring!==hits[1].ring)return;
 const [a,b]=hits,width=b.t-a.t;
 if(width>3.1||width<.18)return;
 const lips=[],parts=divide(loops,a,b,.30,{minArea:12},null,lips);
 if(parts?.length===2)return {parts,lips,x,y,width}
}
function section(loops,x,y,ux,uy,step,law,focus,grain){
 // Favour a short cross section transverse to the failing direction.
 // Penalize grazing cuts and midpoints far from the strained material.
 const choices=[];
 const angle=Math.atan2(uy,ux)+Math.PI/2;
 for(let k=0;k<16;k++){
  const turn=k*Math.PI/16,u=Math.cos(angle+turn),v=Math.sin(angle+turn);
  const hits=chord(loops,x,y,u,v);
  if(!hits)continue;
  const [a,b]=hits,d=b.t-a.t;
  if(d<1.1||min(a.s,b.s)<.25)continue;
  // A glancing surface chip competes with the actual wall section.
  // Prefer opening a nearby void to shaving a thin slice off its rim.
  const penalty=a.ring===b.ring&&loops.length>1?1.65:1;
  let cost=penalty*(d*(1+.58*Math.sin(turn)**2+.56*(2-a.s-b.s))+.42*abs(b.t+a.t));
  if(grain)cost*=1+.86*(u*grain.y-v*grain.x)**2;
  if(focus){
   // A diagonal near a free corner must not steal an entire split.
   // Encourage a crack that enters close to the stressed face and
   // crosses the local wall instead of skimming off a paper-thin chip.
   const near=min(length(a.p,focus),length(b.p,focus));
   cost+=7*near+step*4*(2-a.s-b.s)+max(0,step*2.6-d)*4
  }
  choices.push({a,b,cost})
 }
 choices.sort((a,b)=>a.cost-b.cost);
 for(const {a,b} of choices){
  const gap=a.ring===b.ring?min(.65,step*.17):min(2.35,max(1.22,step*.43));
  // A brittle edge can chip, but a full wall split should not select
  // a nearly vanishing sliver that cannot survive rounding of its lips.
  const parts=divide(loops,a,b,gap,law.brittle?{...law,minArea:law.minArea+2}:law);
  if(parts)return [a,b]
 }
}
// Crack fronts are material records. The edges and interpolation factors
// follow the skin during recovery and rotation, without keeping any live
// references to collision parts. Coordinates along/across the ligament are
// dimensionless, so a change of scale never advances a front.
function anchor(loops,hit){
 return {loop:loops.indexOf(hit.ring),i:hit.i,f:hit.f}
}
function edgeAt(loops,e){
 const ring=loops[e.loop],a=ring[e.i],b=ring[(e.i+1)%ring.length];
 return {ring,i:e.i,p:[a[0]+(b[0]-a[0])*e.f,a[1]+(b[1]-a[1])*e.f]}
}
function at(a,b,t,h){
 const x=b[0]-a[0],y=b[1]-a[1];
 return [a[0]+x*t-y*h,a[1]+y*t+x*h]
}
// Walk a short distance along this face without changing contours.
function alongFace(hit,distance){
 const {ring}=hit,step=distance>0?1:-1;
 let i=hit.i,p=hit.p,left=abs(distance);
 for(let k=0;k<ring.length;k++){
  const q=ring[(i+(step>0?1:0))%ring.length],span=length(p,q);
  if(left<span){
   const point=at(p,q,left/span,0);
   return {i,ring,p:point,f:length(ring[i],point)/length(ring[i],ring[(i+1)%ring.length])}
  }
  left-=span;p=q;i=(i+step+ring.length)%ring.length
 }
}
// Convert a path in the rest body into the same signed coordinates as
// the moving front. Growth, link weakening, rendering and tearing then
// consume exactly the same samples. Never cut across empty space.
function guided(r,start,end,points,mode){
 const a=start.p,b=end.p,size=length(a,b),sign=r.vertical?-1:1;
 if(size<1.6)return;
 const u=(b[0]-a[0])/size,v=(b[1]-a[1])/size;
 const guide=[[0,0]];
 let last=a;
 for(const p of [...points,b]){
  const d=length(last,p);
  if(d<1e-6)continue;
  const mid=at(last,p,.5,0);
  const span=chord(r.paths,...mid,(p[0]-last[0])/d,(p[1]-last[1])/d);
  if(!span||min(-span[0].t,span[1].t)<d*.5-1e-5)return;
  const x=p[0]-a[0],y=p[1]-a[1],t=(x*u+y*v)/size;
  if(t<=guide.at(-1)[0]||p!==b&&t>=1)return;
  guide.push(p===b?[1,0]:[t,sign*(y*u-x*v)/size]);last=p
 }
 if(guide.at(-1)[0]!==1)return;
 const trail=r.vertical?guide.map(([t,h])=>[t,-h]):guide;
 if(!divide(r.paths,start,end,0,laws.wood,trail))return;
 return {from:anchor(r.paths,start),to:anchor(r.paths,end),a,b,size,mode,guide,transverse:r.focus.along<.36,
  x:r.focus.x,y:r.focus.y,advance:0,turn:0,trail:[[0,0]],next:0,load:0}
}
function timberImpact(r){
 const {x,y,dx,dy,along}=r.focus,loops=r.paths;
 // Matter's support may have penetrated several cells. Trace back to
 // the loaded face before choosing an entry point or measuring depth.
 const span=chord(loops,x,y,dx,dy);
 const face=span?.[0]||edgeAt(loops,nearest(loops,[x,y],Infinity));
 const [cx,cy]=face.p,g=r.grain,side=r.vertical?-1:1;
 const sign=g.x*dx+g.y*dy<0?-1:1;
 const u=sign*g.x,v=sign*g.y;
 const strand=(x,y)=>Surface.fibre(r.timber,r.vertical?y:x+r.start,r.vertical?x+r.start:y,
  r.vertical?v:u,r.vertical?u:v);
 function flake(){
  // Cross-grain flake. Two short shoulders meet a shallow bed parallel
  // to the face. The path exits the same surface, leaving a local notch.
  const thickness=span?span[1].t-span[0].t:r.thickness;
  const half=min(8,max(4,thickness*.31),r.width*.32);
  const depth=min(thickness*.29,half*min(.52,.33+.1*r.focus.strength));
  const curve=strand(cx+dx*depth,cy+dy*depth);
  for(const scale of [1,.72]){
   const a=alongFace(face,-half*scale),b=alongFace(face,half*scale);
   if(!a||!b)continue;
   // At a corner the second shoulder can end on an adjacent face.
   // Push into the solid normal to the chord to avoid a folded lip.
   const ax=b.p[0]-a.p[0],ay=b.p[1]-a.p[1],width=length(a.p,b.p);
   if(width<2)continue;
   const inward=Math.sign(ax*dy-ay*dx)/width;
   const deep=depth*scale,points=[];
   for(const t of [.14,.27,.39,.5,.62,.75,.86]){
    const p=at(a.p,b.p,t,0),z=(p[0]-cx)*u+(p[1]-cy)*v;
    const turn=side*(curve(z)-curve(0));
    const offset=(u*dy-v*dx)*turn+z*(u*dx+v*dy);
    const d=(deep+max(-.38*deep,min(.38*deep,offset)))*(1-(2*t-1)**4);
    points.push([p[0]-ay*inward*d,p[1]+ax*inward*d])
   }
   const f=guided(r,a,b,points,'chip');
   if(f)return f
  }
 }
 if(along<.36)return flake();
 const curve=strand(cx,cy),dot=dx*u+dy*v;
 const station=p=>(p[0]-cx)*u+(p[1]-cy)*v;
 // Locate the exit on the same ribbon, allowing its displacement at
 // the far end to differ from the entry. Stop at the first void.
 for(const gain of [1,.5,0]){
  const offset=d=>gain*side*curve(d);
  const start=max(-2.2,min(2.2,offset(0)/dot));
  const hits=chord(loops,cx+.12*u-dy*start,cy+.12*v+dx*start,u,v);
  if(!hits||length(hits[0].p,face.p)>3)continue;
  const a=hits[0],first=station(a.p);
  let b=hits[1];
  if(gain){
   const mid=.5*(first+station(b.p)),h=offset(station(b.p));
   const exit=chord(loops,cx+mid*u-v*h,cy+mid*v+u*h,u,v);
   if(exit)b=exit[1]
  }
  const last=station(b.p),lengthwise=last-first;
  if(lengthwise<1.6)continue;
  const n=min(48,max(6,Math.ceil(lengthwise/1.6))),points=[];
  const left=offset(first),right=offset(last);
  for(let k=1;k<n;k++){
   const t=k/n,p=at(a.p,b.p,t,0);
   const h=offset(first+t*lengthwise)-(1-t)*left-t*right;
   points.push([p[0]-v*h,p[1]+u*h])
  }
  const f=guided(r,a,b,points,'split');
  if(f)return f
 }
 // A diagonal near a corner can leave less than a viable sliver.
 // Prefer chipping that corner to cutting through the whole board.
 return flake()
}
// A hand tool can open a seam in the middle of a piece. Locate the
// nearest visible strand through the strained region, then follow it in
// BOTH directions, only up to the first free surface on each side.
function toolSplit(r){
 const {x,y}=r.focus,{x:u,y:v}=r.grain;
 if(r.flat&&!r.paths){
  // Same vertex order as stripSkin, before the section offsets.
  const path=[];
  for(let i=0;i<=r.n;i++)path.push([i*r.pitch,r.lo[0]]);
  for(let i=r.n;i>=0;i--)path.push([i*r.pitch,r.hi[0]]);
  r.paths=[path]
 }
 const i=min(r.width-1,max(0,Math.floor(x)));
 const margin=min(1.65,(r.hi[i]-r.lo[i])*.4);
 const cy=r.single?max(r.lo[i]+margin,min(r.hi[i]-margin,y)):y;
 const cx=max(.25,min(r.width-.25,x)),side=r.vertical?-1:1;
 const curve=Surface.fibre(r.timber,r.vertical?cy:cx+r.start,r.vertical?cx+r.start:cy,
  r.vertical?v:u,r.vertical?u:v);
 const offset=side*curve(0),limit=r.strip?min(r.thickness*.16,1.3):1.6;
 const bound=max(-limit,min(limit,offset));
 for(const gain of [1,.5,0]){
  const h=gain*bound;
  const hits=chord(r.paths,cx-v*h,cy+u*h,u,v);
  if(!hits)continue;
  const [a,b]=hits,d=b.t-a.t;
  if(d<1.6)continue;
  const n=min(96,max(8,Math.ceil(d/1.5))),points=[];
  for(let k=1;k<n;k++){
   const t=k/n,s=a.t+d*t;
   const fall=min(1,min(k,n-k)/3);
   const shift=gain*(side*curve(s)-offset)*fall;
   points.push([cx+s*u-(h+shift)*v,cy+s*v+(h+shift)*u])
  }
  const f=guided(r,a,b,points,'split');
  if(!f)continue;
  f.center=max(.001,min(.999,-a.t/d));
  f.tool=true;
  f.rest={xy:new Float32Array(f.guide.length*2)};
  for(let j=0;j<f.guide.length;j++){
   const [t,h]=f.guide[j],[X,Y]=at(f.a,f.b,t,side*h);
   f.rest.xy[j*2]=r.vertical?Y:X+r.start;
   f.rest.xy[j*2+1]=r.vertical?X+r.start:Y
  }
  return f
 }
}
function growTool(f,next){
 const a=f.center*(1-next),b=a+next;
 f.trail.length=0;
 for(let i=1;i<f.guide.length;i++){
  const [u,h]=f.guide[i-1],[v,k]=f.guide[i];
  if(v<=a)continue;
  if(!f.trail.length)f.trail.push([a,h+(k-h)*(a-u)/(v-u)]);
  if(v>=b){f.trail.push([b,h+(k-h)*(b-u)/(v-u)]);break}
  f.trail.push(f.guide[i])
 }
}
// Project only the visible interval of the split. The same skinning as
// the grain drawing keeps a long crack on its ribbon even in a bent bar.
function placeTools(r,loops,Iron,Flex){
 for(const f of r.fronts){
  if(!f.tool)continue;
  const xy=Surface.project(f.rest,r,Iron,Flex,f);
  // An unfinished seam carried onto a child starts in its new rest
  // coordinates, just like the parent's committed wood surface.
  if(r.front?.advance===1&&r.front!==f)f.fixed={xy:xy.slice()};
  const a=edgeAt(loops,f.from).p,b=edgeAt(loops,f.to).p;
  const dx=b[0]-a[0],dy=b[1]-a[1],d=max(1e-8,dx*dx+dy*dy);
  const out=f.placed??=[];
  let j=1,i=0;
  for(const [t] of f.trail){
   while(j+1<f.guide.length&&f.guide[j][0]<t)j++;
   const u=f.guide[j-1][0],p=(t-u)/(f.guide[j][0]-u);
   const x=(1-p)*xy[j*2-2]+p*xy[j*2]-a[0],y=(1-p)*xy[j*2-1]+p*xy[j*2+1]-a[1];
   const q=out[i++]??=[0,0];
   if(t===0||t===1){q[0]=t;q[1]=0}
   else{q[0]=(x*dx+y*dy)/d;q[1]=(y*dx-x*dy)/d}
  }
  out.length=i
 }
}
function growGuide(f,next){
 if(f.partial)f.trail.pop();
 f.partial=false;
 for(let i=f.trail.length;i<f.guide.length;i++){
  const [t,h]=f.guide[i];
  if(t>next){
   const [u,v]=f.guide[i-1];
   f.trail.push([next,v+(h-v)*(next-u)/(t-u)]);
   f.partial=true;break
  }
  f.trail.push(f.guide[i]);
  if(t===next)break
 }
}
function seed(r,loops,source){
 if(r.focus?.tool){
  const front=toolSplit(r);
  if(front)return front
 }
 if(r.focus?.impact){
  const f=timberImpact(r);
  if(f)return f
 }
 const c=r.cloud,law=laws[r.kind];
 let hits,x,y;
 if(r.strip){
  const {station:s,offset}=source;
  x=s;y=(r.lo[s]+r.hi[s])*.5;
  const u=s+r.start,v=y+offset;
  hits=r.vertical?chord(loops,v,u,1,0):chord(loops,u,v,0,1);
  if(hits&&offset>0)hits.reverse()
 }else{
  const {a,b}=c.gauges,i=a[c.critical],j=b[c.critical];
  x=(c.x[i]+c.x[j])*.5;y=(c.y[i]+c.y[j])*.5;
  // Trace the ligament in the reference body. Even a folded wall cannot
  // jump to the neighbouring face that now touches it in world space.
  const p=[c.x[i],c.y[i]],q=[c.x[j],c.y[j]];
  loops=r.paths;
  const find=(u,v)=>section(loops,u,v,p[0]-q[0],p[1]-q[1],c.step,law,null,r.grain);
  if(law.timber&&r.focus){
   // Work in rest coordinates. The strain gauges still decide whether
   // the wood fails. Start the chord just inside the loaded region,
   // so its two ends cannot span a void in a hollow part.
   const u=r.focus.x,v=r.focus.y;
   const near=nearest(loops,[u,v],Infinity);
   if(near){
    const edge=edgeAt(loops,near).p;
    const deep=length(edge,[u,v])>c.step*.7&&inside(loops[0],u,v)&&!loops.slice(1).some(l=>inside(l,u,v));
    const at=deep?[u,v]:edge;
    for(const t of [.08,.32,.6]){
     hits=section(loops,at[0]+(x-at[0])*t,at[1]+(y-at[1])*t,p[0]-q[0],p[1]-q[1],c.step,law,at,r.grain);
     if(hits)break
    }
    if(hits){x=u;y=v}
   }
  }
  hits??=find((p[0]+q[0])*.5,(p[1]+q[1])*.5);
  if(!hits){
   const {id,to}=c.groups;
   for(const k of [i,j])for(let n=to[k];n<to[k+1]&&!hits;n++)hits=find(c.x[id[n]],c.y[id[n]])
  }
  if(hits&&(law.timber?length(hits[1].p,[x,y])<length(hits[0].p,[x,y]):abs(hits[1].t)<abs(hits[0].t)))hits.reverse()
 }
 if(!hits)return;
 const [start,end]=hits;
 const from=anchor(loops,start),to=anchor(loops,end);
 let a,b;
 if(r.flat){
  a=[x,r.lo[x]];b=[x,r.hi[x]];
  if(source.offset>0)[a,b]=[b,a]
 }else{
  a=edgeAt(r.paths,from).p;b=edgeAt(r.paths,to).p
 }
 const size=length(a,b);
 if(size<.6)return;
 return {from,to,a,b,size,x,y,advance:0,turn:0,trail:[[0,0]],next:0,load:0}
}
// Highly stretched or crushed pairs carry extra weight at the tip.
// Evaluate the current strain only, including after a load reversal.
function excessStrain(r,strain){
 const law=laws[r.kind];
 return max(0,abs(strain)-law.yield)/law.overstrain
}
// Estimate the shear bias of the tensile field at the moving tip. Sample
// only its local reference neighbourhood. A tensile gauge running across
// the ligament pulls the new segment towards its normal. Compression has
// less influence on the turn and cannot erase the existing path.
function direction(r,f,t,h){
 const c=r.cloud,p=at(f.a,f.b,t,r.vertical?-h:h);
 const ax=(f.b[0]-f.a[0])/f.size,ay=(f.b[1]-f.a[1])/f.size;
 let shear=0,total=0;
 if(r.strip){
  const k=min(r.n-1,max(1,Math.round(p[0]/r.pitch)));
  const slope=(r.q[k+1]-r.q[k-1])/(2*r.pitch);
  const dv=(r.v[k+1]-r.v[k-1])/r.pitch;
  return max(-.43,min(.43,(slope*.52+dv*.18)*(r.vertical?-1:1)))
 }
 const {a,b,inv}=c.gauges,reach=1/(c.step*c.step*5.76);
 for(let k=0;k<a.length;k++){
  const i=a[k],j=b[k],x=c.x[i]-c.x[j],y=c.y[i]-c.y[j];
  const d=((c.x[j]+.5*x-p[0])**2+(c.y[j]+.5*y-p[1])**2)*reach;
  if(d>=1)continue;
  const u=x+c.dx[i]-c.dx[j],v=y+c.dy[i]-c.dy[j];
  const strain=sqrt(u*u+v*v)*inv[k]-1;
  const w=(1-d)**2*(max(strain,-.25*strain)+.25*excessStrain(r,strain));
  shear+=w*(x*ax+y*ay)*(y*ax-x*ay)*inv[k]*inv[k];total+=w
 }
 return max(-.48,min(.48,-2.35*shear/(total+.0001)))*(r.vertical?-1:1)
}
// A second tip can start at a *committed* point of the parent path.
// Compare the tensile work normal to two divergent paths. Use material
// coordinates so folding two walls together cannot bridge the empty gap.
function forkDrive(r,f,p,side){
 const c=r.cloud,sign=r.vertical?-1:1;
 if(r.strip){
  const across=-sign*(f.b[1]-f.a[1])/f.size;
  const k=max(1,min(r.n-1,Math.round((p[0]+across*side*c.step)/r.pitch)));
  const slope=Math.abs(r.q[k+1]-r.q[k-1])/(2*r.pitch);
  return min(.48,slope*.29)
 }
 const {a,b,inv}=c.gauges;
 const u=(f.b[0]-f.a[0])/f.size,v=(f.b[1]-f.a[1])/f.size;
 const sx=.68*u-side*sign*.733*v,sy=.68*v+side*sign*.733*u;
 const x=p[0]+sx*c.step*.7,y=p[1]+sy*c.step*.7;
 let pull=0,weight=0;
 const inv2=1/(4.84*c.step*c.step);
 for(let k=0;k<a.length;k++){
  const i=a[k],j=b[k],dx=c.x[i]-c.x[j],dy=c.y[i]-c.y[j];
  const d=((c.x[j]+dx*.5-x)**2+(c.y[j]+dy*.5-y)**2)*inv2;
  if(d>=1)continue;
  const strain=sqrt((dx+c.dx[i]-c.dx[j])**2+(dy+c.dy[i]-c.dy[j])**2)*inv[k]-1;
  const w=(1-d)**2,normal=(sx*dy-sy*dx)*inv[k];
  pull+=w*normal*normal*(max(0,strain)+.45*excessStrain(r,strain));weight+=w
 }
 return pull/max(.0001,weight)
}
// Reject a step reaching another face, including a hole. Branching is
// bounded to one daughter per active front, without recursive fan-out.
function extendFork(r,f,next){
 if(next<.34||f.size<max(6,1.95*r.cloud.step)||f.daughter)return;
 const sign=r.vertical?-1:1;
 let fork=f.fork;
 if(!fork){
  const index=Math.ceil(.26/f.step);
  if(index>=f.trail.length-1)return;
  const [t,h]=f.trail[index],p=at(f.a,f.b,t,sign*h);
  const a=forkDrive(r,f,p,-1),b=forkDrive(r,f,p,1);
  const power=max(a,b);
  if(power<(r.strip?.044:.014)||power+.06*abs(f.turn)<(r.strip?.054:.029))return;
  const side=b>a?1:-1;
  fork=f.fork={index,side,trail:[[t,h]],power,applied:t,advance:t}
 }
 const base=fork.trail[0][0];
 const rate=min(.59,.34+fork.power*1.6);
 const target=base+min(.29,(next-base)*rate);
 const inc=f.step*.56;
 if(fork.partial)fork.trail.pop();
 while(fork.trail.at(-1)[0]<target-1e-7){
  const [t,h]=fork.trail.at(-1);
  const end=min(target,t+inc);
  if(!fork.partial){
   fork.slope=fork.side*(1.15-.36*(t-base))+.35*f.turn;
   if(r.minerals)fork.slope+=.42*textureTurn(r,f,t,h)
  }
  const lateral=h+(end-t)*fork.slope;
  const p=at(f.a,f.b,t,sign*h),q=at(f.a,f.b,end,sign*lateral);
  if(r.flat){
   if(q[0]<.35||q[0]>r.width-.35)break
  }else{
   const size=length(p,q);
   if(size<1e-7)break;
   const hits=chord(r.paths,...p,(q[0]-p[0])/size,(q[1]-p[1])/size);
   if(!hits||hits[1].t<size+.25)break
  }
  fork.trail.push([end,lateral]);
  fork.partial=end<t+inc-1e-7
 }
 fork.advance=fork.trail.at(-1)[0];
 if(fork.trail.length===1)delete f.fork
}
function branchLine(loops,f){
 const a=edgeAt(loops,f.from).p,b=edgeAt(loops,f.to).p;
 const path=f.fork.trail.map(([t,h])=>at(a,b,t,h));
 // The deformed outer skin can bow across a path that was safely
 // inside the undeformed sheet. Clip the visible tip at the first void.
 const start=path[0],end=path.at(-1),d=length(start,end);
 if(d<1e-6)return [start];
 const u=(end[0]-start[0])/d,v=(end[1]-start[1])/d;
 const hits=chord(loops,...start,u,v);
 if(!hits)return [start];
 if(hits[1].t<d+.25){
  const limit=hits[1].t-.25;
  if(limit<.25)return [start];
  while(path.length>1&&length(start,path.at(-1))>=limit)path.pop();
  path.push([start[0]+u*limit,start[1]+v*limit])
 }
 return path
}
// Reference link endpoints never move. Keep one numeric table per
// intact support kernel. Each front owns only its remaining link indices.
const linkTables=new WeakMap();
function linkTable(r){
 const c=r.cloud,{to,id,w}=c.intact;
 let table=linkTables.get(c.intact);
 if(table)return table;
 table=new Float64Array(4*id.length);
 for(let g=0;g<to.length-1;g++){
  let x=0,y=0;
  if(r.strip){
   for(let k=to[g];k<to[g+1];k++){x+=w[k]*c.x[id[k]];y+=w[k]*c.y[id[k]]}
  }else{x=c.x[g];y=c.y[g]}
  for(let k=to[g];k<to[g+1];k++){
   const j=4*k;
   table[j]=x;table[j+1]=y;table[j+2]=c.x[id[k]]-x;table[j+3]=c.y[id[k]]-y
  }
 }
 linkTables.set(c.intact,table);
 return table
}
// Reduce cross-crack support in the matching groups. Copy on first use:
// two identical parts may share the unbroken kernel but never a crack.
// Only groups intersecting the newly opened segment lose weight.
function weaken(r,f){
 const c=r.cloud;
 if(r.flat&&!f.tool&&!f.links){
  // The sites of a straight strip lie below its two surfaces. Up to
  // the first layer no segment between a site and a weighted centre
  // can be crossed. Avoid even allocating candidate links on a nick.
  const start=f.a[1],dy=f.b[1]-start;
  const tip=start+dy*f.advance;
  if(dy>0?tip<Math.min(...c.y):tip>Math.max(...c.y))return
 }
 if(!c.intact){
  c.intact=c.groups;
  c.groups={...c.groups,w:c.groups.w.slice()};
  c.sum=c.sum.slice()
 }
 const sign=r.vertical?-1:1;
 const links=linkTable(r);
 if(!f.links){
  f.links=[];f.crossed=[];f.applied=0;
  const reach=f.size*.65+3*c.step+(r.strip?r.thickness:0);
  const mid=at(f.a,f.b,.5,0);
  for(let j=0;j<links.length;j+=4){
   if((links[j]-mid[0])**2+(links[j+1]-mid[1])**2>reach*reach)continue;
   if(links[j+2]||links[j+3])f.links.push(j)
  }
 }
 const cross=path=>{
  for(let n=1;n<path.trail.length;n++){
   const [t,h]=path.trail[n];
   const [prev,height]=path.trail[n-1];
   // A tool opens in both directions. Only the two growing tips can
   // intersect fresh links. Skip the already processed interior.
   if(path.tool?prev>=path.appliedFrom&&t<=path.appliedTo:t<=path.applied)continue;
   const a=at(f.a,f.b,prev,sign*height),b=at(f.a,f.b,t,sign*h);
   const u=b[0]-a[0],v=b[1]-a[1];
   const left=min(a[0],b[0]),right=max(a[0],b[0]),top=min(a[1],b[1]),bottom=max(a[1],b[1]);
   for(let i=f.links.length-1;i>=0;i--){
    const j=f.links[i],x=links[j],dx=links[j+2];
    if(x<left&&x+dx<left||x>right&&x+dx>right)continue;
    const y=links[j+1],dy=links[j+3];
    if(y<top&&y+dy<top||y>bottom&&y+dy>bottom)continue;
    const det=dx*v-dy*u;
    if(abs(det)<1e-8)continue;
    const d=((a[0]-x)*v-(a[1]-y)*u)/det;
    const s=((a[0]-x)*dy-(a[1]-y)*dx)/det;
    if(d<=0||d>=1||s<0||s>1)continue;
    f.crossed.push(j/4);f.links[i]=f.links.at(-1);f.links.pop()
   }
  }
  if(path.tool){
   path.appliedFrom=path.trail[0][0];path.appliedTo=path.trail.at(-1)[0]
  }else path.applied=path.advance;
 };
 cross(f);
 if(f.fork)cross(f.fork);
 combine(r)
}
function combine(r){
 const c=r.cloud,{to,id,w}=c.groups;
 // Restore the original basis before combining all active cracks. The
 // remaining support must be independent of pointer event frequency.
 w.set(c.intact.w);c.sum.fill(0);
 for(const front of r.fronts)if(front.crossed){
  for(const k of front.crossed)w[k]*=1-.78*front.advance
 }
 for(let g=0;g<to.length-1;g++){
  let sum=0;
  for(let k=to[g];k<to[g+1];k++)sum+=w[k];
  for(let k=to[g];k<to[g+1];k++){w[k]/=sum;c.sum[id[k]]+=w[k]}
 }
 for(let i=0;i<c.n;i++)c.sum[i]=1/max(.0001,c.sum[i])
}
function advance(r,loops,source,shock){
 const c=r.cloud,law=laws[r.kind],onset=r.strip?law.stripOnset:law.onset;
 let f=r.front;
 const x=r.strip?source.station:(c.x[c.gauges.a[c.critical]]+c.x[c.gauges.b[c.critical]])*.5;
 const y=r.strip?0:(c.y[c.gauges.a[c.critical]]+c.y[c.gauges.b[c.critical]])*.5;
 const reach=c.step*(law.brittle&&shock?3.9:2.7);
 const near=g=>{
  if(r.focus?.tool&&g.mode==='chip')return false;
  if(g.tool&&r.focus?.tool){
   const u=(g.b[0]-g.a[0])/g.size,v=(g.b[1]-g.a[1])/g.size;
   const dx=r.focus.x-g.a[0],dy=r.focus.y-g.a[1],t=(dx*u+dy*v)/g.size;
   return abs(dx*v-dy*u)<max(c.step*1.6,3)&&abs(t-g.center)<.22+g.advance*.65
  }
  if(law.timber&&!r.strip&&r.focus){
   if(g.guide&&r.focus.impact&&g.transverse!==(r.focus.along<.36))return false;
   const radius=c.step*(shock?3.9:2.1);
   return (g.x-r.focus.x)**2+(g.y-r.focus.y)**2<radius*radius
  }
  return abs(g.x-x)<max(reach,g.size*.65)&&(r.strip||abs(g.y-y)<max(reach,g.size*.65))
 };
 if(!f||!near(f)){
  f=r.fronts?.find(near);
  if(!f){
   f=seed(r,loops,source);
   if(!f)return;
   r.fronts??=[];
   if(r.fronts.length>=5){
    const least=r.fronts.reduce((a,b)=>a.advance<b.advance?a:b);
    r.fronts.splice(r.fronts.indexOf(least),1)
   }
   r.fronts.push(f)
  }
  r.front=f
 }
 // Irreversible cohesive softening. Use the high-water mark of available
 // energy (squared instantaneous normalized load).
 // Holding, unloading and repeat calls at the same load add no length.
 // A fresh blow near an existing brittle crack loads the remaining
 // ligament. Holding the handle still never applies this multiplier.
 // A new bend loads fewer intact fibres. Freeze this term for the
 // whole stroke so holding still cannot amplify its own damage.
 const loss=law.brittle&&shock?.68*f.advance:law.timber?f.loss||0:0;
 const driving=r.peak*(1+loss);
 f.load=driving;
 const target=min(1,max(0,(driving*driving-onset*onset)/(1-onset*onset)));
 // A short impulse can deposit the fracture work in a single step.
 // Consume only the distance the tip can travel through this wall per
 // physics step. The stored work is spent even after contact is lost.
 if(shock&&!r.strip&&target>f.advance){
  // Only a collision strong enough to break fresh wood on its own
  // can pulverise a flake. The actual separation may be several ticks
  // later, after the solver has cleared this contact's focus.
  if(law.timber&&f.mode==='chip'&&f.transverse&&target===1&&r.focus?.impact&&r.focus.strength>=1){
   const {dx,dy,strength}=r.focus;
   f.crush={x:r.vertical?dy:dx,y:r.vertical?dx:dy,strength}
  }
  r.pulse={target,rate:min(.62,max(.16,.88*c.step*driving/f.size))};
  return propagate(r)
 }
 return grow(r,f,target)
}
// A crack that stops just short of the far face can leave a single
// narrow load path. Keep that connection as an elastic pivot. A hole
// cut or an interior split with two supported tips is still one body.
function ligament(r){
 const f=r.front;
 if(!f?.guide||f.advance<.8||f.advance>=1||f.from.loop!==f.to.loop)return;
 const left=f.trail[0][0]*f.size,right=(1-f.trail.at(-1)[0])*f.size;
 if(min(left,right)>.42||max(left,right)>3.1)return;
 f.bridge={width:max(left,right),end:right>=left};
 grow(r,f,1);
 return true
}
function propagate(r){
 const {target,rate}=r.pulse;
 const next=min(target,r.front.advance+rate);
 if(next>=target)r.pulse=null;
 return grow(r,r.front,next)
}
function grow(r,f,next){
 if(next<=f.advance)return f;
 if(f.tool)growTool(f,next);
 else if(f.guide)growGuide(f,next);
 else growFree(r,f,next);
 f.advance=next;
 if(next<1&&next>=f.next&&next>.055){weaken(r,f);f.next=next+.08}
 return f
}
function growFree(r,f,next){
 // A large slab needs short enough steps to resolve a small inclusion.
 // Only sample these extra points while a stone crack is actually growing.
 const step=f.step??=1/min(r.kind==='stone'?32:14,max(6,Math.ceil(f.size*.94)));
 if(f.partial)f.trail.pop();
 while(f.trail.at(-1)[0]<next-1e-7){
  const [t,h]=f.trail.at(-1);
  if(!f.partial){
   let turn=direction(r,f,t,h);
   if(r.grain||r.minerals)turn=max(-.72,min(.72,turn+textureTurn(r,f,t,h)));
   f.turn=.33*f.turn+.67*turn;
  }
  const end=min(t+step,next);
  // Aim back towards the free face smoothly as the ligament narrows.
  const lateral=(h+(end-t)*f.turn*(1-t*t))*(1-end)/(1-t);
  f.partial=end<t+step-1e-7;
  f.trail.push([end,lateral])
 }
 extendFork(r,f,next);
}
function line(loops,f){
 const a=edgeAt(loops,f.from).p,b=edgeAt(loops,f.to).p;
 return (f.placed||f.trail).map(([t,h])=>at(a,b,t,h))
}
function finish(r,loops){
 const f=r.front;
 if(!f||f.advance<1)return;
 const a=edgeAt(loops,f.from),b=edgeAt(loops,f.to);
 const trail=f.placed||f.trail;
 const gap=r.strip?0:f.mode==='chip'?.09:a.ring===b.ring?min(.65,r.cloud.step*.17):min(2.35,max(1.22,r.cloud.step*.43));
 const law=laws[r.kind];
 const lips=law.timber||r.kind==='stone'?[]:undefined;
 let parts=divide(loops,a,b,gap,law,trail,lips);
 if(!parts&&(law.brittle||r.kind==='iron')&&a.ring===b.ring){
  // Opening the lips can shave too much off a small chip. Keep the
  // anchors and first reduce the gap, then use the intact ligament.
  parts=divide(loops,a,b,0,law,trail,lips)||divide(loops,a,b,0,law,null,lips)
 }
 if(parts)return {parts,from:a.p,to:b.p,lips}
 // A folded edge can bring the exit back across the seam. Move just
 // that exit on its own face, at most one sampling interval. Never
 // jump to another wall or lower the minimum viable piece area.
 if(r.kind==='iron'&&a.ring===b.ring){
  for(const d of [.25,-.25,.5,-.5,1,-1]){
   const exit=alongFace(b,r.cloud.step*d);
   if(!exit)continue;
   parts=divide(loops,a,exit,0,law,trail);
   if(parts){
    f.to=anchor(loops,exit);
    return {parts,from:a.p,to:exit.p}
   }
  }
 }
}
// A rejected cut (too few cells or no valid collision shape) must not
// latch the solver into retrying a completed front on every idle tick.
// Retire only that invalid path. Loading can then find a viable section.
function reject(r){
 const i=r.fronts.indexOf(r.front);
 if(i>=0)r.fronts.splice(i,1);
 r.pulse=null;r.front=null;r.lines=[];
 if(r.cloud.intact)combine(r);
 if(!r.fronts.length)delete r.fronts
}

// A different cut can open a loop or detach a whole fragment. Reattach
// unfinished fronts only when both of their edge anchors survived on the
// same piece. No particle indices or parent references cross the break.
function nearest(loops,p,best=.16){
 let anchor;
 for(let loop=0;loop<loops.length;loop++){
  const path=loops[loop];
  for(let i=0;i<path.length;i++){
   const a=path[i],b=path[(i+1)%path.length];
   const u=b[0]-a[0],v=b[1]-a[1],x=p[0]-a[0],y=p[1]-a[1];
   const f=max(0,min(1,(x*u+y*v)/max(1e-10,u*u+v*v)));
   const d=(x-u*f)**2+(y-v*f)**2;
   if(d<best){best=d;anchor={loop,i,f}}
  }
 }
 return anchor
}
// When the main seam becomes a free edge, a daughter ending inside the
// surviving piece becomes a surface crack. Project it onto that piece's
// new ligament. Do not copy particle ids or jump across a hole.
function inheritFork(loops,f,meshes){
 const path=branchLine(loops,f),first=path[0],tip=path.at(-1),d=length(first,tip);
 if(d<.6)return;
 const u=(tip[0]-first[0])/d,v=(tip[1]-first[1])/d;
 for(const mesh of meshes){
  if(!mesh.loops)continue;
  let hits,atTip;
  for(const fraction of [1,.8,.55,.3]){
   atTip=d*fraction;
   hits=chord(mesh.loops,first[0]+atTip*u,first[1]+atTip*v,u,v);
   if(hits)break
  }
  if(!hits)continue;
  const [a,b]=hits,size=b.t-a.t,depth=min(size-.3,d-atTip-a.t);
  if(depth<.5||atTip+a.t < -1||size<1)continue;
  const advance=depth/size;
  const trail=[[0,0]];
  for(const p of path.slice(1,-1)){
   const x=p[0]-a.p[0],y=p[1]-a.p[1],t=(x*u+y*v)/size;
   if(t>trail.at(-1)[0]+.01&&t<advance)trail.push([t,(y*u-x*v)/size])
  }
  trail.push([advance,0]);
  const scar={a:a.p,b:b.p,trail,advance,turn:0,daughter:true};
  (mesh.scars??=[]).push(scar);
  (mesh.lines??=[]).push(trail.map(([t,h])=>at(a.p,b.p,t,h)));
  return
 }
}
function carry(r,loops,meshes){
 if(r.front?.advance===1&&r.front.fork?.trail.length>1)inheritFork(loops,r.front,meshes);
 for(const f of r.fronts){
  if(f===r.front||f.advance<.055||f.advance>=1)continue;
  const a=edgeAt(loops,f.from).p,b=edgeAt(loops,f.to).p;
  for(const m of meshes){
   if(!m.loops||!nearest(m.loops,a)||!nearest(m.loops,b))continue;
   m.scars??=[];m.scars.push({a,b,...(f.tool?{tool:true,center:f.center,rest:f.fixed||f.rest}:{}),...(f.guide?{guide:f.guide,mode:f.mode,transverse:f.transverse}:{}),advance:f.advance,turn:f.turn,partial:f.partial,step:f.step,trail:f.trail,daughter:f.daughter,fork:f.fork});
   m.lines??=[];m.lines.push(line(loops,f));
   if(f.fork?.trail.length>1)m.lines.push(branchLine(loops,f));
   break
  }
 }
}
function reattach(r){
 const local=p=>r.vertical?[p[1]-r.start,p[0]]:[p[0]-r.start,p[1]];
 for(const old of r.base.scars){
  const a=local(old.a),b=local(old.b),from=nearest(r.paths,a),to=nearest(r.paths,b);
  if(!from||!to)continue;
  const size=length(a,b);
  if(size<.6)continue;
  const [x,y]=at(a,b,.5,0);
  const f={...old,a,b,x,y,from,to,size,next:old.advance+.08,trail:old.trail.slice()};
  if(old.fork)f.fork={...old.fork,applied:0,trail:old.fork.trail.slice()};
  r.fronts??=[];r.fronts.push(f);weaken(r,f)
 }
}
// The two sides of a partial tear meet at a common tip. Keep the uncut
// sampling order for material anchors, heat and the final through-cut.
// Build the open outline only for drawing, picking and solid contact.
function mouth(r,f,driven){
 const c=r.cloud;
 if(f.advance<.07||f.advance>=1)return 0;
 // Sample the local displacement jump across the crack. A rigid rotation
 // leaves distances unchanged. On load reversal the lips can touch again.
 if(!f.probe){
  const [x,y]=f.tool?at(f.a,f.b,f.center,0):f.a;
  const nx=(f.b[1]-f.a[1])/f.size,ny=(f.a[0]-f.b[0])/f.size;
  const span=min(c.step*1.35,f.size*.65);
  let left=Infinity,right=Infinity,a=-1,b=-1;
  for(let i=0;i<c.n;i++){
   const u=c.x[i]-x,v=c.y[i]-y,h=u*nx+v*ny;
   const d=(u-nx*Math.sign(h)*span)**2+(v-ny*Math.sign(h)*span)**2;
   if(h<0&&d<left){left=d;a=i}
   if(h>0&&d<right){right=d;b=i}
  }
  const i=a<0?b:a;
  f.probe={a,b,baseX:c.dx[i],baseY:c.dy[i]}
 }
 const {a,b,baseX,baseY}=f.probe;
 let pull=0,reverse=false;
 if(a>=0&&b>=0){
  const u=c.x[a]-c.x[b],v=c.y[a]-c.y[b];
  const d=Math.hypot(u+c.dx[a]-c.dx[b],v+c.dy[a]-c.dy[b]);
  pull=d/max(.01,Math.hypot(u,v))-1;
  reverse=c.dx[a]*baseX+c.dy[a]*baseY<0
 }
 // A weak pull on a distant wall must not reopen the previous tear.
 const local=!driven?.weight||max(driven.weight[a]||0,driven.weight[b]||0)>.04;
 const active=local&&driven&&r.front===f&&!reverse;
 // Elastic opening is reversible. Plastic stretch retains a smaller
 // residual gap when unloaded, while the length is always irreversible.
 const rest=r.kind==='wood'?0:.085;
 const opening=min(1,max(0,rest+min(.28,pull*1.35)+(active?.78*min(1,r.peak):0)));
 return min(4.2,.46*f.size)*f.advance*opening
}
function notch(loop,anchor,trail,width,fork,sideLine){
 const rim=trim(arc(anchor,anchor),width*.5);
 const a=trail[0],last=trail.length-1,depth=length(a,trail[last]);
 if(depth<.12||rim.length<3)return loop;
 const lips=[];
 let root=-1;
 for(const sign of [-1,1]){
  const end=sign<0?rim.at(-1):rim[0];
  const dx=end[0]-a[0],dy=end[1]-a[1];
  for(let j=1;j<last;j++){
   const k=sign<0?j:last-j,p=trail[k];
   const w=max(0,1-length(a,p)/depth);
   if(sideLine&&k===fork.index){
    const u=trail[last][0]-a[0],v=trail[last][1]-a[1];
    if((u*dy-v*dx)*fork.side>0)root=rim.length+lips.length
   }
   lips.push([p[0]+dx*w,p[1]+dy*w])
  }
  if(sign<0)lips.push(trail[last])
 }
 const cut=rim.concat(lips);
 if(root<0)return cut;
 // The daughter opens from the corresponding moving lip, not the
 // empty midline. Close it smoothly towards its own tip.
 const start=cut[root],offset=length(start,sideLine[0]);
 const size=length(sideLine[0],sideLine.at(-1));
 if(size<offset+.25)return cut;
 const path=[start];
 for(let i=1;i<sideLine.length;i++){
  const p=sideLine[i],w=1-length(sideLine[0],p)/size;
  path.push([p[0]+w*(start[0]-sideLine[0][0]),p[1]+w*(start[1]-sideLine[0][1])])
 }
 const gap=min(width*.52,(size-offset)*.28);
 if(gap<.08)return cut;
 const result=notch(cut,{i:root,p:start,ring:cut},path,gap);
 if(result!==cut){
  fork.opening=gap;
  for(let i=0;i<path.length;i++)sideLine[i]=path[i]
 }
 return result
}
function open(r,loops,driven){
 let faces=loops;
 r.lines=[];
 let branches;
 for(const f of r.fronts){
  const trail=line(loops,f),j=f.from.loop;
  r.lines.push(trail);
  let side;
  if(f.fork){
   f.fork.opening=0;
   if(f.fork.trail.length>1){
    side=branchLine(loops,f);
    if(side.length>1)(branches??=[]).push(side);else side=null
   }
  }
  const target=mouth(r,f,driven);
  // Close over a few solver steps. Preserve the irreversible tip even
  // when springback has brought the flanks fully back into contact.
  const width=f.opening>target+.025?target+.58*(f.opening-target):target;
  f.opening=0;
  if(f.tool){
   // An interior split has two tips. It does not open a notch from
   // either end of the board while the end fibres still hold.
   f.opening=min(width,r.thickness*.22);
   continue
  }
  if(width<.14)continue;
  const loop=faces[j];
  let e=f.from;
  if(loop!==loops[j]){
   e=nearest([loop],trail[0]);if(!e)continue
  }
  const cut=notch(loop,{i:e.i,p:trail[0],ring:loop},trail,width,f.fork,side);
  if(cut===loop)continue;
  if(faces===loops)faces=loops.slice();
  faces[j]=cut;f.opening=width
 }
 if(branches)r.lines.push(...branches);
 return faces
}
const Fracture={ligament,neck,placeTools,stoneSites,Surface,open,propagate,carry,reattach,laws,gauges,measure,advance,line,finish,reject,inside,area};
if(typeof module!=='undefined')module.exports=Fracture;else root.Fracture=Fracture
})(globalThis);

