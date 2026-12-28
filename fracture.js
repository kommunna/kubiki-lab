'use strict';
// Local failure of a 2-D sheet. Particle pairs are strain gauges, never
// springs, constraints or a triangle mesh. Only the constitutive parameters
// depend on the material. Loops are in body coordinates, outer first by area.
(function(root){
const {abs,sqrt,min,max}=Math;
const laws={iron:{yield:.095,tension:.54,compression:.78,shock:.40,work:1.75,heat:.28,minArea:6}};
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
function init(c,record,vertical,start){
 const n=c.gauges.a.length;
 c.rest=new Float64Array(n);c.damage=new Float64Array(n);
 if(!record?.length)return;
 const {a,b}=c.gauges;
 for(let k=0;k<n;k++){
  const u=start+(c.x[a[k]]+c.x[b[k]])*.5,v=(c.y[a[k]]+c.y[b[k]])*.5;
  const x=vertical?v:u,y=vertical?u:v;
  for(const [p,q,wear,r2] of record){
   const f=((p-x)**2+(q-y)**2)/r2;
   if(f<1)c.damage[k]=max(c.damage[k],wear*(1-f))
  }
 }
}
// A new outline needs a new sample set. Carry nearby fatigue in material
// space, even if the longest axis changes between parent and fragment.
function remember(c,site){
 const wear=new Float64Array(c.n),{a,b}=c.gauges;
 for(let k=0;k<a.length;k++){
  const d=c.damage[k];
  wear[a[k]]=max(wear[a[k]],d);wear[b[k]]=max(wear[b[k]],d)
 }
 const out=[];
 for(let i=0;i<c.n;i++)if(wear[i]>.01)out.push([...site(i),wear[i],(1.45*c.step)**2]);
 return out
}
// Translation and rotation preserve intersite distances. Keep a dead band
// around the last yielded length, so holding still cannot accumulate wear.
function measure(c,law){
 const {x,y,dx,dy,hot,rest,damage,gauges:{a,b,inv}}=c;
 let peak=0,best=-1;
 for(let k=0;k<a.length;k++){
  const i=a[k],j=b[k],u=x[i]+dx[i]-x[j]-dx[j],v=y[i]+dy[i]-y[j]-dy[j];
  const strain=sqrt(u*u+v*v)*inv[k]-1;
  const strength=1-law.heat*.5*(hot[i]+hot[j]);
  const change=strain-rest[k],flow=abs(change)-law.yield*strength;
  if(flow>0){
   rest[k]+=change>0?flow:-flow;
   damage[k]+=flow/(law.work*strength)
  }
  const impulse=c.impact?max(c.res[i],c.res[j])/(law.shock*c.step):0;
  const ratio=damage[k]+max(impulse,abs(strain)/(strain>0?law.tension:law.compression))/strength;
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
   const hit={ring,i,t,p:[x+t*u,y+t*v],s:abs(e)/Math.hypot(h,k)};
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
function divide(loops,a,b,gap,law){
 const rest=loops.filter(p=>p!==a.ring&&p!==b.ring);
 if(a.ring!==b.ring){
  const joined=trim(arc(a,a),gap).concat(trim(arc(b,b),gap));
  return [[joined,...rest].sort((a,b)=>abs(area(b))-abs(area(a)))]
 }
 // Two arcs of the same boundary enclose two regions. Assign every other
 // hole to its enclosing region. This includes cuts starting in a hole.
 const p=trim(arc(a,b),gap),q=trim(arc(b,a),gap);
 if(p.length<3||q.length<3)return;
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
function locate(loops,x,y,ux,uy,step,law){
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
  const cost=d*(1+.58*Math.sin(turn)**2+.36*(2-a.s-b.s))+.42*abs(b.t+a.t);
  choices.push({a,b,cost})
 }
 choices.sort((a,b)=>a.cost-b.cost);
 for(const {a,b} of choices){
  const gap=a.ring===b.ring?min(.65,step*.17):min(2.35,max(1.22,step*.43));
  const parts=divide(loops,a,b,gap,law);
  if(parts)return {parts,from:a.p,to:b.p}
 }
}
const Fracture={laws,gauges,init,remember,measure,locate,inside,area};
if(typeof module!=='undefined')module.exports=Fracture;else root.Fracture=Fracture
})(globalThis);
