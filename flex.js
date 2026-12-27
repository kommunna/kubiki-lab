'use strict';
// Reduced planar beam. One transverse degree of freedom per section, in
// material coordinates. The parent supplies translation and rigid rotation.
// q, pitch, and thickness are in material cells. Time is a 60 Hz tick.
(function(root){
const laws={
 iron:{bend:1.75,stretch:.11,yield:.044,flow:.18,rupture:.42,work:.31},
 wood:{bend:.58,stretch:.055,yield:.022,flow:0,rupture:.049,work:Infinity}
};
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
function create(kind,width,thickness){
 const n=clamp(Math.round(width/6),4,36);
 const vec=()=>new Float64Array(n+1);
 return {kind,width,n,pitch:width/n,thickness,q:vec(),v:vec(),rest:vec(),wear:vec(),
  heat:vec(),strain:vec(),force:vec(),idle:0,crack:0,peak:0}
}
function at(r,x){
 const u=clamp(x/r.pitch,0,r.n),i=Math.min(r.n-1,Math.floor(u));
 return r.q[i]+(u-i)*(r.q[i+1]-r.q[i])
}
function load(r,x,f){
 const u=clamp(x/r.pitch,0,r.n),i=Math.min(r.n-1,Math.floor(u));
 r.force[i]+=f*(1-u+i);r.force[i+1]+=f*(u-i)
}
// Impacts have a finite footprint. Subdivide only this beam, never the world.
function hit(r,x,drive){
 const mid=x/r.pitch,w=Math.max(1.05,Math.min(2.4,r.thickness/r.pitch*.58));
 for(let i=0;i<=r.n;i++){
  const t=(i-mid)/w;
  if(Math.abs(t)<2.8)r.v[i]+=drive*Math.exp(-t*t*.5)
 }
 r.idle=0
}
// Solver scratch is neither part of the material nor part of undo history.
const scratch=new WeakMap();
function buffers(r){
 let arrays=scratch.get(r);
 if(!arrays){
  const vec=()=>new Float64Array(r.n+1);
  arrays={fixed:new Uint8Array(r.n+1),prev:vec(),old:vec(),lb:vec(),ls:vec()};
  scratch.set(r,arrays)
 }
 return arrays
}
function solve(r,pins,handle){
 const {kind,n,pitch:h,q,v,heat,force,rest,wear,strain,thickness:t}=r;
 const mat=laws[kind],sub=3,dt=1/sub;
 const {fixed,prev,old,lb,ls}=buffers(r);
 fixed.fill(0);old.set(q);
 for(const x of pins)fixed[clamp(Math.round(x/h),0,n)]=1;
 const handleNode=handle?clamp(Math.round(handle.x/h),0,n):-1;
 // A hand tool holds the outer ends like a three point bending jig.
 if(handle&&pins.length<2)fixed[0]=fixed[n]=1;
 const coeff=mat.bend*(h/6)**3/Math.max(.06,(t/6)**3);
 const tension=mat.stretch*h/Math.max(1,t);
 const free=!fixed.some(Boolean);
 let change=0;
 for(let s=0;s<sub;s++){
  lb.fill(0);ls.fill(0);prev.set(q);
  for(let i=0;i<=n;i++){
   if(fixed[i]){v[i]=0;continue}
   v[i]=(v[i]+force[i]*dt)*.89;
   q[i]+=v[i]*dt
  }
  // XPBD projections for axial extension and changes in curvature.
  // Compliance is in normalized simulation units. The accumulated multipliers
  // are local to a substep. Alternate sweep direction to reduce bias.
  let pull=0;
  for(let pass=0;pass<8;pass++){
   if(handle&&!fixed[handleNode]){
    const i=handleNode,alpha=.065/(dt*dt);
    const dl=(handle.target-q[i]-alpha*pull)/(1+alpha);
    pull+=dl;q[i]+=dl
   }
   for(let j=0;j<n;j++){
    const i=pass%2?n-1-j:j,a=i+1;
    const dy=q[a]-q[i],len=Math.sqrt(h*h+dy*dy),g=dy/len;
    const alpha=tension*(1+3*heat[i])/(dt*dt);
    const dl=(h-len-alpha*ls[i])/((2-fixed[i]-fixed[a])*g*g+alpha);
    ls[i]+=dl;
    if(!fixed[i])q[i]-=g*dl;
    if(!fixed[a])q[a]+=g*dl
   }
   for(let j=1;j<n;j++){
    const i=pass%2?n-j:j,l=i-1,a=i+1;
    const alpha=coeff*(1+5*heat[i])/(dt*dt);
    const c=q[l]-2*q[i]+q[a]-rest[i];
    const dl=(-c-alpha*lb[i])/(6-fixed[l]-4*fixed[i]-fixed[a]+alpha);
    lb[i]+=dl;
    if(!fixed[l])q[l]+=dl;
    if(!fixed[i])q[i]-=2*dl;
    if(!fixed[a])q[a]+=dl
   }
  }
  // Remove rigid modes already integrated by Matter. Rotation about
  // a single fastener remains the job of the physical pendulum.
  if(free||(!handle&&pins.length===1)){
   const mid=free?n/2:fixed.indexOf(1);
   let mean=free?q.reduce((a,b)=>a+b,0)/(n+1):0,xy=0,xx=0;
   for(let i=0;i<=n;i++){xy+=(q[i]-mean)*(i-mid);xx+=(i-mid)**2}
   for(let i=0;i<=n;i++)q[i]-=mean+(i-mid)*xy/xx
  }
  for(let i=0;i<=n;i++)v[i]=(q[i]-prev[i])/dt;
 }
 force.fill(0);
 r.peak=0;r.crack=0;
 const candidates=[];
 for(let i=1;i<n;i++){
  // Outer fibre strain from change in tangent, plus extension of the axis.
  const a=(q[i]-q[i-1])/h,b=(q[i+1]-q[i])/h;
  const bend=(Math.atan(b)-Math.atan(a))*t/(2*h);
  const stretch=Math.sqrt(1+.5*(a*a+b*b))-1;
  const elastic=(b-a-rest[i]/h)*t/(2*h);
  const yieldAt=mat.yield*(1-.72*heat[i]);
  if(mat.flow&&Math.abs(elastic)>yieldAt){
   const dp=(elastic-Math.sign(elastic)*yieldAt)*mat.flow;
   rest[i]+=dp*2*h*h/t;
   wear[i]+=Math.abs(dp)
  }
  const ratio=Math.max((Math.abs(bend)+stretch)/mat.rupture,wear[i]/mat.work);
  strain[i]=ratio;
  if(ratio>r.peak){r.peak=ratio;r.crack=i}
  if(ratio>=1)candidates.push(i)
 }
 const cuts=[];
 candidates.sort((a,b)=>strain[b]-strain[a]);
 // Select independent failures from the same solve, before modifying topology.
 for(const i of candidates){
  if(cuts.length===5)break;
  if(!cuts.some(j=>Math.abs(j-i)<Math.max(2,Math.ceil(.9*t/h))))cuts.push(i)
 }
 for(let i=0;i<=n;i++)change=Math.max(change,Math.abs(q[i]-old[i]),Math.abs(v[i]));
 r.idle=change<.004?r.idle+1:0;
 return cuts.sort((a,b)=>a-b).map(i=>Math.round(i*h))
}
const Flex={create,hit,solve,at,load,laws};
if(typeof module!=='undefined')module.exports=Flex;else root.Flex=Flex
})(globalThis);
