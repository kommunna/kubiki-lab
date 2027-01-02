import {Columns} from '../core/store.js';
const F=Float64Array,U=Uint32Array;

// Displacements in px per fixed step, impulses in mass * displacement.
// A positive impulse is compressive. Tangential impulse is bounded by
// the current pressure (static and sliding Coulomb friction).
export class Pressure extends Columns {
  constructor(){super({other:F,i:U,j:U,x:F,y:F,m:F,mu:F,gap:F,n:F,t:F,next:U,above:U});this.size=0}
  add(q,i,j,x,y,gap,prev){
    const k=++this.size;
    if(k>=this.capacity)this.reserve(k+1);
    this.i[k]=i;this.j[k]=j;this.x[k]=x;this.y[k]=y;
    this.m[k]=1/(q.im[i]+q.im[j]);
    // Separation is geometric. Only feed small settling errors back
    // into the velocity pass; deep compression is handled by Relax.
    const dry=Math.min(q.flow[i],q.flow[j]);
    this.mu[k]=.62-.36*dry;
    const bias=.28*Math.min(0,gap+.003);
    this.gap[k]=gap>0?gap:bias+dry*Math.max(0,-bias-.012);
    let n=0,t=0;
    if(gap<.04){
      for(let a=q.head[i];a;a=prev.next[a]){
        if(prev.other[a]!==q.uid[j])continue;
        if(prev.x[a]*x+prev.y[a]*y>.997){
          n=prev.n[a]*.95;t=prev.t[a]*.95;
        }
        break;
      }
    }
    this.n[k]=n;this.t[k]=t;
    this.other[k]=q.uid[j];this.next[k]=q.fresh[i];q.fresh[i]=k;
  }
  warm(q){
    const u=q.u,v=q.v,w=q.im;
    for(let k=1;k<=this.size;k++){
      const n=this.n[k];if(!n)continue;
      const i=this.i[k],j=this.j[k],x=this.x[k],y=this.y[k],t=this.t[k];
      const a=x*n-y*t,b=y*n+x*t;
      u[i]+=a*w[i];v[i]+=b*w[i];u[j]-=a*w[j];v[j]-=b*w[j];
    }
  }
  project(q,reverse){
    const u=q.u,v=q.v,w=q.im,I=this.i,J=this.j,X=this.x,Y=this.y,N=this.n,T=this.t,G=this.gap,M=this.m,mu=this.mu;
    const step=reverse?-1:1,end=reverse?0:this.size+1;
    let residual=0;
    for(let k=reverse?this.size:1;k!==end;k+=step){
      const i=I[k],j=J[k],x=X[k],y=Y[k],m=M[k];
      const a=u[i]-u[j],b=v[i]-v[j],prev=N[k];
      const n=Math.max(0,prev-(a*x+b*y+G[k])*m);
      if(!n&&!prev)continue;
      const cone=n*mu[k],t=Math.max(-cone,Math.min(cone,T[k]+(a*y-b*x)*m));
      const dn=n-prev,dt=t-T[k];
      if(!dn&&!dt)continue;
      N[k]=n;T[k]=t;
      const fx=dn*x-dt*y,fy=dn*y+dt*x;
      u[i]+=fx*w[i];v[i]+=fy*w[i];u[j]-=fx*w[j];v[j]-=fy*w[j];
      residual=Math.max(residual,(Math.abs(dn)+Math.abs(dt))*(w[i]+w[j]));
    }
    return residual;
  }
}

// Separate boundary stream. Rigid velocities include the reaction as the
// iterations progress. Do not feed position drift back as kinetic energy.
export class Boundaries extends Columns {
  constructor(){super({i:U,j:Int32Array,x:F,y:F,rx:F,ry:F,m:F,mt:F,n:F,t:F,g:F});this.size=0}
  add(q,b,i,j,x,y,rx,ry,depth){
    const k=this.size++;
    if(k>=this.capacity)this.reserve(k+1);
    this.i[k]=i;this.j[k]=j;this.x[k]=x;this.y[k]=y;
    this.rx[k]=rx;this.ry[k]=ry;this.n[k]=this.t[k]=0;this.g[k]=depth;
    const w=q.im[i]+(j<0?0:b.im[j]),ii=j<0?0:b.ii[j];
    this.m[k]=1/(w+ii*(rx*y-ry*x)**2);
    this.mt[k]=1/(w+ii*(rx*x+ry*y)**2);
  }
  project(q,b,h){
    let residual=0;
    for(let k=0;k<this.size;k++){
      const i=this.i[k],j=this.j[k],x=this.x[k],y=this.y[k],rx=this.rx[k],ry=this.ry[k];
      let a=q.u[i],d=q.v[i];
      if(j>=0){
        a-=(b.vx[j]-b.spin[j]*ry)*h;
        d-=(b.vy[j]+b.spin[j]*rx)*h;
      }
      const n=Math.max(0,this.n[k]-(a*x+d*y+this.g[k])*this.m[k]);
      if(!n&&!this.n[k])continue;
      const t=Math.max(-.57*n,Math.min(.57*n,this.t[k]+(a*y-d*x)*this.mt[k]));
      const dn=n-this.n[k],dt=t-this.t[k];this.n[k]=n;this.t[k]=t;
      const fx=dn*x-dt*y,fy=dn*y+dt*x;
      q.u[i]+=fx*q.im[i];q.v[i]+=fy*q.im[i];
      if(j>=0){
        b.vx[j]-=fx*b.im[j]/h;b.vy[j]-=fy*b.im[j]/h;
        b.spin[j]-=(rx*fy-ry*fx)*b.ii[j]/h;
      }
      residual=Math.max(residual,(Math.abs(dn)+Math.abs(dt))/this.m[k]);
    }
    return residual;
  }
}
