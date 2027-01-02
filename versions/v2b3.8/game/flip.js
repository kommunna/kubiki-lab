
'use strict';
// A staggered (MAC) grid for all liquids. All velocities are pixels per sandbox tick.
// Particle positions and velocities remain authoritative between ticks, so the
// grid is scratch space and never has to be saved in the history.
(function(root){
const AIR=0,WATER=1,SOLID=2;
function scatter(field,weight,i,stride,x,y,v){
 const a=(1-x)*(1-y),b=x*(1-y),c=(1-x)*y,d=x*y;
 weight[i]+=a;weight[i+1]+=b;weight[i+stride]+=c;weight[i+stride+1]+=d;
 field[i]+=a*v;field[i+1]+=b*v;field[i+stride]+=c*v;field[i+stride+1]+=d*v
}
function gather(field,delta,weight,i,stride,x,y,v){
 // Ignore faces that have no particle support, in particular on a free jet.
 const a=weight[i]?(1-x)*(1-y):0,b=weight[i+1]?x*(1-y):0,
       c=weight[i+stride]?(1-x)*y:0,d=weight[i+stride+1]?x*y:0;
 const sum=a+b+c+d;
 if(sum<1e-6)return v;
 const pic=a*field[i]+b*field[i+1]+c*field[i+stride]+d*field[i+stride+1];
 const change=a*delta[i]+b*delta[i+1]+c*delta[i+stride]+d*delta[i+stride+1];
 return .9*(v+change/sum)+.1*pic/sum
}
class Flip {
 constructor(){this.capacity=0}
 prepare(sim,step){
  // Align the outside faces with all four walls, including after zoom.
  const cols=Math.max(2,Math.round(sim.w/(step*2.15))),rows=Math.max(2,Math.round(sim.h/(step*2.15)));
  const stride=cols+2,n=stride*(rows+2);
  const reset=this.stride!==stride||this.n!==n;
  this.cols=cols;this.rows=rows;this.stride=stride;this.n=n;
  this.dx=sim.w/cols;this.dy=sim.h/rows;
  if(this.capacity<n){
   this.capacity=Math.ceil(n*1.25);
   for(const name of ['u','v','wu','wv','du','dv','density','relax','drift']){
    this[name]=new Float32Array(this.capacity)
   }
   this.kind=new Uint8Array(this.capacity);
   this.active=new Int32Array(this.capacity);
   this.lo=new Int32Array(rows+3);this.hi=new Int32Array(rows+3)
  }
  // Clear only the occupied spans of the previous scatter, including
  // face neighbours. A changed grid layout invalidates every row.
  if(reset){
   if(this.lo.length<rows+3){
    this.lo=new Int32Array(rows+3);this.hi=new Int32Array(rows+3)
   }
   for(const name of ['u','v','wu','wv','density','kind'])this[name].fill(0,0,n)
  }else{
   const {u,v,wu,wv,density,kind,lo,hi}=this;
   for(let j=0;j<=rows+1;j++){
    const l=lo[j],h=hi[j];
    if(l>=h)continue;
    u.fill(0,l,h);v.fill(0,l,h);wu.fill(0,l,h);wv.fill(0,l,h);
    density.fill(0,l,h);kind.fill(AIR,l,h)
   }
  }
  this.lo.fill(n);this.hi.fill(0);
  this.kind.fill(SOLID,0,stride);this.kind.fill(SOLID,n-stride,n);
  for(let i=stride;i<n-stride;i+=stride)this.kind[i]=this.kind[i+stride-1]=SOLID
 }
 deposit(drops){
  const {u,v,wu,wv,du,dv,dx,dy,stride,density,kind,n}=this;
  const {lo,hi}=this;
  const {x:X,y:Y,vx:U,vy:V,sleep,size}=drops;
  for(let p=0;p<size;p++){
   const x=X[p]/dx+1,y=Y[p]/dy+1,i=Math.floor(x),j=Math.floor(y);
   const cx=Math.floor(x-.5),cy=Math.floor(y-.5),fx=x-.5-cx,fy=y-.5-cy;
   const center=i+j*stride;
   for(let row=j-1,l=center-stride-1;row<=j+1;row++,l+=stride){
    if(l<lo[row])lo[row]=l;
    if(l+3>hi[row])hi[row]=l+3
   }
   if(sleep[p])continue
   scatter(u,wu,i+cy*stride,stride,x-i,fy,U[p]);
   scatter(v,wv,cx+j*stride,stride,fx,y-j,V[p]);
   const id=cx+cy*stride;
   density[id]+=(1-fx)*(1-fy);density[id+1]+=fx*(1-fy);
   density[id+stride]+=(1-fx)*fy;density[id+stride+1]+=fx*fy;
   kind[i+j*stride]=WATER
  }
  for(let j=0;j<=this.rows+1;j++)for(let i=lo[j];i<hi[j];i++){
   if(wu[i])u[i]/=wu[i];
   if(wv[i])v[i]/=wv[i];
   du[i]=u[i];dv[i]=v[i]
  }
 }
 boundaries(sim,motion){
  const {u,v,dx,dy,stride,kind,cols,rows}=this;
  const {lo,hi}=this;
  for(let j=1;j<=rows;j++)u[j*stride+1]=u[j*stride+cols+1]=0;
  for(let i=1;i<=cols;i++)v[stride+i]=v[(rows+1)*stride+i]=0;
  for(const b of sim.bodies){
   if(b.isSensor||b.pocket)continue;
   const {min,max}=b.bounds,co=Math.cos(b.angle),si=Math.sin(b.angle);
   const o=b.art,halfX=o.width*o.s/2,halfY=o.height*o.s/2;
   const startX=Math.max(1,Math.floor(min.x/dx)+1),endX=Math.min(cols,Math.floor(max.x/dx)+1);
   const startY=Math.max(1,Math.floor(min.y/dy)+1),endY=Math.min(rows,Math.floor(max.y/dy)+1);
   const speed=motion.get(b)||b.velocity;
   const omega=b.angularVelocity;
   for(let j=startY;j<=endY;j++)for(let i=Math.max(startX,lo[j]-j*stride);i<=endX&&i+j*stride<hi[j];i++){
    const x=(i-.5)*dx-b.position.x,y=(j-.5)*dy-b.position.y;
    const a=co*x+si*y,c=co*y-si*x;
    if(o.mesh){
     if(!sim.shapes.contains(b,a,c))continue
    }else if(o.kind==='bomb'){
     if((a/halfX)**2+(c/halfY)**2>.89**2)continue
    }else if(Math.abs(a)>halfX||Math.abs(c)>halfY)continue;
    const k=j*stride+i;
    kind[k]=SOLID;
    // At a solid face, fluid must match the normal velocity of the
    // translating and rotating wall, rather than disappearing into it.
    const vx=speed.x-omega*y,vy=speed.y+omega*x;
    u[k]=vx;v[k]=vy;
    if(k+1<hi[j])u[k+1]=vx;
    if(k+stride>=lo[j+1]&&k+stride<hi[j+1])v[k+stride]=vy
   }
  }
 }
 project(step){
  const {kind,density,active,relax,drift,u,v,stride,n,dx,dy}=this;
  const target=dx*dy/(step*step*.89),aspect=dx/dy;
  let count=0;
  for(let j=1;j<=this.rows;j++)for(let i=this.lo[j];i<this.hi[j];i++){
   if(kind[i]!==WATER)continue;
   // Detached spray remains ballistic. Pressure only acts on liquid cells.
   if(density[i]<target*.35){kind[i]=AIR;continue}
   const open=(kind[i-1]!==SOLID)+(kind[i+1]!==SOLID)+
    aspect*aspect*((kind[i-stride]!==SOLID)+(kind[i+stride]!==SOLID));
   if(!open)continue;
   active[count++]=i;
   relax[i]=1.72/open;
   drift[i]=Math.min(step*.32,Math.max(0,density[i]/target-1)*step*.56)
  }
  this.count=count;
  // Project face velocities in-place with successive over-relaxation.
  // Empty cells can receive flow, solid faces stay prescribed.
  const passes=count>2400?9:14;
  for(let pass=0;pass<passes;pass++){
   for(let k=0;k<count;k++){
    const i=active[k];
    const correction=(drift[i]+u[i]-u[i+1]+aspect*(v[i]-v[i+stride]))*relax[i];
    if(kind[i-1]!==SOLID)u[i]-=correction;
    if(kind[i+1]!==SOLID)u[i+1]+=correction;
    if(kind[i-stride]!==SOLID)v[i]-=aspect*correction;
    if(kind[i+stride]!==SOLID)v[i+stride]+=aspect*correction
   }
  }
 }
 transfer(drops,step){
  const {u,v,wu,wv,du,dv,dx,dy,stride,n,kind}=this;
  for(let j=0;j<=this.rows+1;j++)for(let i=this.lo[j];i<this.hi[j];i++){du[i]=u[i]-du[i];dv[i]=v[i]-dv[i]}
  const limit2=(step*.94)**2;
  const {x:X,y:Y,vx:U,vy:V,sleep,size}=drops;
  for(let p=0;p<size;p++){
   // Resting parcels contribute hydrostatic mass to the shared pressure solve.
   const x=X[p]/dx+1,y=Y[p]/dy+1,i=Math.floor(x),j=Math.floor(y);
   if(kind[i+j*stride]!==WATER)continue;
   const cx=Math.floor(x-.5),cy=Math.floor(y-.5),fx=x-.5-cx,fy=y-.5-cy;
   const vx=gather(u,du,wu,i+cy*stride,stride,x-i,fy,U[p]);
   const vy=gather(v,dv,wv,cx+j*stride,stride,fx,y-j,V[p]);
   // Bound new pressure impulses but preserve the speed of departing spray.
   const cap=Math.max(limit2,U[p]*U[p]+V[p]*V[p]);
   const len=vx*vx+vy*vy,k=len>cap?Math.sqrt(cap/len):1;
   U[p]=vx*k*.978;V[p]=vy*k*.978
  }
 }
 solve(sim,drops,step,motion){
  this.prepare(sim,step);
  this.deposit(drops);
  this.boundaries(sim,motion);
  this.project(step);
  this.transfer(drops,step)
 }
}
if(typeof module!=='undefined')module.exports=Flip;else root.Flip=Flip
})(globalThis);

