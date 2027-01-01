import {Columns} from '../core/store.js';
const F=Float64Array;

// Four lanes per row. Only single convex triangles/quads and their box
// neighbours come here. No leaf views or per-body vertex buffers needed.
// The same scratch serves the immutable endpoint and synchronised CCD start.
export class SmallHull extends Columns {
  sep=0;best=0;runner=0;
  constructor(){
    super({x:F,y:F,nx:F,ny:F,plane:F});
    this.pose=new Columns({rev:F,cx:F,cy:F,angle:F,left:F,right:F,top:F,bottom:F});
  }
  prepare(n){
    if(n>this.pose.capacity||4*n>this.capacity){
      this.pose.reserve(n);this.reserve(this.pose.capacity*4);
    }
  }
  load(b,i,g,x,y,a,endpoint){
    const t=this.pose;
    if(t.rev[i]===b.revision[i]&&t.cx[i]===x&&t.cy[i]===y&&t.angle[i]===a)return;
    const c=endpoint?b.cos[i]:Math.cos(a),s=endpoint?b.sin[i]:Math.sin(a);
    t.rev[i]=b.revision[i];t.cx[i]=x;t.cy[i]=y;t.angle[i]=a;
    const k=4*i,X=this.x,Y=this.y,N=this.nx,M=this.ny;
    if(g){
      const p=g.root.part,n=g.root.norm;
      for(let j=0;j<g.small;j++){
        const u=p[2*j],v=p[2*j+1],nx=n[2*j],ny=n[2*j+1];
        X[k+j]=x+c*u-s*v;Y[k+j]=y+s*u+c*v;
        N[k+j]=c*nx-s*ny;M[k+j]=s*nx+c*ny;
      }
      if(g.small===3){X[k+3]=X[k+2];Y[k+3]=Y[k+2]}
    }else{
      const u=c*b.r[i],v=s*b.r[i],w=s*b.halfY[i],h=c*b.halfY[i];
      X[k]=x-u+w;X[k+1]=x+u+w;X[k+2]=x+u-w;X[k+3]=x-u-w;
      Y[k]=y-v-h;Y[k+1]=y+v-h;Y[k+2]=y+v+h;Y[k+3]=y-v+h;
      // Preserve mixed BOX/polygon rounding and A-before-B SAT ties.
      for(let z=k;z<k+4;z++){
        const j=z===k+3?k:z+1,nx=Y[j]-Y[z],ny=X[z]-X[j];
        const inv=1/Math.sqrt(nx*nx+ny*ny);
        N[z]=nx*inv;M[z]=ny*inv;
      }
    }
    const count=g?g.small:4;
    for(let j=k;j<k+count;j++)this.plane[j]=N[j]*X[j]+M[j]*Y[j];
    t.left[i]=Math.min(X[k],X[k+1],X[k+2],X[k+3]);
    t.right[i]=Math.max(X[k],X[k+1],X[k+2],X[k+3]);
    t.top[i]=Math.min(Y[k],Y[k+1],Y[k+2],Y[k+3]);
    t.bottom[i]=Math.max(Y[k],Y[k+1],Y[k+2],Y[k+3]);
  }
  // The repeated last vertex of a triangle is only a projection lane.
  // Never emit its duplicate as a face or a support.
  gap(z,k){
    const u=this.nx[z],v=this.ny[z],x=this.x,y=this.y;
    return Math.min(u*x[k]+v*y[k],u*x[k+1]+v*y[k+1],
      u*x[k+2]+v*y[k+2],u*x[k+3]+v*y[k+3])-this.plane[z];
  }
  axes(i,j,n,margin){
    const k=i*4;
    for(let z=k;z<k+n;z++){
      const gap=this.gap(z,j*4);
      if(gap>this.sep+1e-10){
        this.runner=this.sep;this.sep=gap;this.best=z;
        if(gap>margin)return false;
      }else if(gap>this.runner)this.runner=gap;
    }
    return true;
  }
  endpoint(d,b,i,j,a,h,cache,key,same){
    const t=this.pose;
    this.prepare(b.size);
    const x=b.px[i]+(b.x[i]-b.px[i]),y=b.py[i]+(b.y[i]-b.py[i]);
    const u=b.px[j]+(b.x[j]-b.px[j]),v=b.py[j]+(b.y[j]-b.py[j]);
    this.load(b,i,a,x,y,b.angle[i],true);
    this.load(b,j,h,u,v,b.angle[j],true);
    if(t.right[i]<t.left[j]||t.bottom[i]<t.top[j]||
       t.right[j]<t.left[i]||t.bottom[j]<t.top[i])return;
    // The pair bank owns the last full SAT certificate. A rejected
    // motion may still use the cached face as an early separator.
    const na=a?a.small:4,nb=h?h.small:4;
    let valid=false;
    if(same&&cache.a[key]===b.revision[i]&&cache.b[key]===b.revision[j]){
      const flip=cache.flip[key],z=4*(flip?j:i)+cache.fa[key];
      const gap=this.gap(z,4*(flip?i:j));
      if(gap>1e-9){if(d.stats)d.stats.axisReject++;return}
      if(cache.room[key]>0){
        const dx=cache.dx[key],dy=cache.dy[key];
        const angle=Math.abs(b.angle[i]-cache.ai[key])+Math.abs(b.angle[j]-cache.aj[key]);
        const drift=Math.abs(u-x-dx)+Math.abs(v-y-dy)+
          angle*(Math.abs(dx)+Math.abs(dy)+b.radius[i]+b.radius[j]);
        if(drift<cache.room[key]){
          this.best=z;this.sep=gap;valid=true;
          if(d.stats)d.stats.axisReuse++;
        }
      }
    }
    if(!valid){
      this.sep=this.runner=-Infinity;
      const hit=this.axes(i,j,na,1e-9)&&this.axes(j,i,nb,1e-9);
      cache.a[key]=b.revision[i];cache.b[key]=b.revision[j];
      cache.fa[key]=this.best%4;cache.flip[key]=+(Math.floor(this.best/4)===j);
      if(!hit){cache.room[key]=0;return}
      cache.dx[key]=u-x;cache.dy[key]=v-y;
      cache.ai[key]=b.angle[i];cache.aj[key]=b.angle[j];
      cache.room[key]=Math.max(0,.5*(this.sep-this.runner)-1e-7);
    }
    const z=this.best,flip=Math.floor(z/4)===j,src=flip?j:i,dst=flip?i:j;
    const last=4*dst+(flip?na:nb),nx=this.nx[z],ny=this.ny[z],X=this.x,Y=this.y;
    let p=4*dst,best=Infinity;
    for(let l=p;l<last;l++){
      const r=l+1===last?4*dst:l+1,dx=X[r]-X[l],dy=Y[r]-Y[l];
      const dot=(nx*dy-ny*dx)/Math.sqrt(dx*dx+dy*dy);
      if(dot<best){best=dot;p=l}
    }
    const end=z+1===4*src+(flip?nb:na)?4*src:z+1,q=p+1===last?4*dst:p+1;
    const len=(X[end]-X[z])*(-ny)+(Y[end]-Y[z])*nx;
    d.i=i;d.j=j;d.nx=flip?-nx:nx;d.ny=flip?-ny:ny;
    d.multi=d.probe=false;d.margin=.055;
    d.clip(nx,ny,-ny,nx,X[z],Y[z],len,X[p],Y[p],X[q]-X[p],Y[q]-Y[p],0,1);
  }
  // A fixed separating plane at the start cannot close faster than
  // projected relative travel plus both swept arcs. This rejects
  // receding and co-moving pairs without suppressing a rotating tip.
  castAxes(i,j,n,dx,dy,turn,eps){
    const k=4*i;
    for(let z=k;z<k+n;z++){
      const gap=this.gap(z,j*4);
      if(gap>this.sep+1e-10){
        const close=dx*this.nx[z]+dy*this.ny[z]+turn;
        if(gap>eps&&gap>close+eps+1e-8)return false;
        this.best=z;this.sep=gap;
      }
    }
    return true;
  }
  sweep(d,b,i,j,a,h){
    this.prepare(b.size);
    const x=b.px[i],y=b.py[i],u=b.px[j],v=b.py[j];
    this.load(b,i,a,x,y,b.pa[i],false);
    this.load(b,j,h,u,v,b.pa[j],false);
    const dx=b.x[i]-x-b.x[j]+u,dy=b.y[i]-y-b.y[j]+v;
    const turn=Math.abs(b.angle[i]-b.pa[i])*(a?a.root.radius:b.radius[i])+
      Math.abs(b.angle[j]-b.pa[j])*(h?h.root.radius:b.radius[j]);
    const half=Math.min(a?a.root.half:Math.min(b.r[i],b.halfY[i]),
      h?h.root.half:Math.min(b.r[j],b.halfY[j]));
    const eps=Math.min(.002,.02*half);
    const t=this.pose;
    if(t.right[i]+Math.max(0,dx)+turn+eps<t.left[j]||
       t.right[j]+Math.max(0,-dx)+turn+eps<t.left[i]||
       t.bottom[i]+Math.max(0,dy)+turn+eps<t.top[j]||
       t.bottom[j]+Math.max(0,-dy)+turn+eps<t.top[i])return;
    this.sep=-Infinity;
    if(!this.castAxes(i,j,a?a.small:4,dx,dy,turn,eps)||
       !this.castAxes(j,i,h?h.small:4,-dx,-dy,turn,eps))return;
    const z=this.best,flip=Math.floor(z/4)===j;
    const nx=flip?-this.nx[z]:this.nx[z],ny=flip?-this.ny[z]:this.ny[z];
    const closing=dx*nx+dy*ny+turn;
    if(closing<=0)return;
    if(this.sep<=eps){
      d.limit=0;d.hitNormal[0]=nx;d.hitNormal[1]=ny;d.hitHalf=half;d.hitTurn=turn;
      return;
    }
    const next=(this.sep-eps*.5)/closing;
    if(next>=1)return;
    // Continue conservative advancement from the proven safe time,
    // never extrapolate the start normal through a turn.
    d.i=i;d.j=j;d.bank=b;d.dx=dx;d.dy=dy;d.continuous=true;d.multi=false;
    // Even a successful later cast cannot exceed the guard's
    // normal or angular overrun. Do not iterate into that tail.
    const speed=Math.max(Math.sqrt(dx*dx+dy*dy)/.42,turn/.48);
    const until=1-half/speed+1e-10;
    if(next<until)d.leaf(a?.root,h?.root,next,until);
  }
}
