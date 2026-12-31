import {Columns} from '../core/store.js';
const U=Uint32Array,F=Float64Array,EPS=.002;
function root(p,i){
  while(p[i]!==i){p[i]=p[p[i]];i=p[i]}
  return i;
}

// One scheduling component per connected set of constraints, including
// speculative dynamic pairs. Static contacts have no shared velocity.
export class Network extends Columns{
  constructor(){
    super({parent:U,rank:U,points:U,degree:U,n:U,order:U,start:U,cursor:U,lateral:U,fork:U,
      prev:U,touch:U,sx:F,sy:F,sw:F});
    this.rows=new Columns({index:U,n0:F,t0:F,rn:F,rt:F,qn:F,qt:F});
  }
  build(b,c){
    this.reserve(b.size);this.rows.reserve(c.size);
    const p=this.parent,rank=this.rank;
    for(let i=0;i<b.size;i++){
      p[i]=i;this.points[i]=1;rank[i]=this.degree[i]=this.n[i]=this.lateral[i]=this.fork[i]=this.touch[i]=this.prev[i]=0;
    }
    for(let k=0;k<c.size;k++){
      const i=c.i[k],j=c.j[k];
      if(c.pair[k]===2)continue;
      this.degree[i]++;
      if(j<0)continue;
      this.degree[j]++;
      let a=root(p,i),d=root(p,j);
      if(a===d)continue;
      if(rank[a]<rank[d]){const tmp=a;a=d;d=tmp}
      p[d]=a;if(rank[a]===rank[d])rank[a]++;
    }
    let count=0,base=0;
    for(let i=0;i<b.size;i++){
      const g=p[i]=root(p,i);
      if(this.degree[i]>2)this.fork[g]=1;
    }
    for(let k=0;k<c.size;k++){
      const g=p[c.i[k]];
      if(c.pair[k])this.points[g]=0;
      if(!this.n[g]++)this.order[count++]=g;
      if(c.j[k]>=0&&Math.abs(c.x[k])>.48&&c.sep[k]<=.055)this.lateral[g]=1;
    }
    for(let a=0;a<count;a++){
      const g=this.order[a];
      this.cursor[g]=this.start[g]=base;base+=this.n[g];
    }
    for(let k=0;k<c.size;k++)this.rows.index[this.cursor[p[c.i[k]]]++]=k;
    return count;
  }
  // Residual of the actual unilateral and Coulomb projections. A saturated
  // friction impulse may validly slide. Include dormant rows on every audit.
  audit(b,c,lo,hi,stamp,sample,ceiling=Infinity){
    const q=this.rows;
    let peak=0,sum=0,dot=0,norm=0;
    for(let z=lo;z<hi;z++){
      const k=q.index[z],i=c.i[k],j=c.j[k],x=c.x[k],y=c.y[k];
      const u=(j<0?0:b.vx[j])-b.vx[i],v=(j<0?0:b.vy[j])-b.vy[i];
      const a=b.spin[i],d=j<0?0:b.spin[j];
      const dn=c.target[k]-x*u-y*v-d*c.armB[k]+a*c.armA[k];
      const vt=x*v-y*u+d*c.tb[k]-a*c.ta[k],lim=.54*c.n[k];
      const rn=Math.max(-c.n[k]/c.m[k],dn);
      const rt=(Math.min(lim,Math.max(-lim,c.t[k]-vt*c.mt[k]))-c.t[k])/c.mt[k];
      const value=Math.max(Math.abs(rn),Math.abs(rt));
      // Stop an uncommitted correction at the first disqualifying row.
      if(value>ceiling)return Infinity;
      if(stamp&&value>=EPS){this.touch[i]=stamp;if(j>=0)this.touch[j]=stamp}
      peak=Math.max(peak,value);sum+=rn*rn+rt*rt;
      if(sample){
        const x=q.rn[z]-rn,y=q.rt[z]-rt;
        dot+=rn*x+rt*y;norm+=x*x+y*y;q.rn[z]=rn;q.rt[z]=rt;
      }
    }
    this.energy=sum;this.gain=norm>0?dot/norm:0;
    return peak;
  }
  save(c,lo,hi){
    const q=this.rows;
    for(let z=lo;z<hi;z++){
      const k=q.index[z];q.n0[z]=c.n[k];q.t0[z]=c.t[k];
    }
  }
  // Secant correction on the whole active contact graph. All links share
  // the same extrapolation of the accumulated reaction, then project each
  // endpoint into its own friction interval. This also handles cycles.
  correct(b,c,lo,hi,peak,alpha,pass){
    const q=this.rows;
    const before=this.energy;
    for(let z=lo;z<hi;z++){
      const k=q.index[z],i=c.i[k],j=c.j[k];
      this.sx[i]=b.vx[i];this.sy[i]=b.vy[i];this.sw[i]=b.spin[i];
      if(j>=0){this.sx[j]=b.vx[j];this.sy[j]=b.vy[j];this.sw[j]=b.spin[j]}
      q.qn[z]=c.n[k];q.qt[z]=c.t[k];
    }
    for(let z=lo;z<hi;z++){
      const k=q.index[z],i=c.i[k],j=c.j[k],x=c.x[k],y=c.y[k];
      const n=c.n[k]=Math.max(0,q.qn[z]+alpha*(q.qn[z]-q.n0[z]));
      // Project the extrapolated total traction with the NEW pressure.
      // An opening contact loses both impulses, a sticking contact may
      // break loose, and an interior candidate can stick again.
      const traction=q.qt[z]+alpha*(q.qt[z]-q.t0[z]);
      const t=c.t[k]=Math.max(-.54*n,Math.min(.54*n,traction));
      const dn=n-q.qn[z],dt=t-q.qt[z];
      if(!dn&&!dt)continue;
      const fx=x*dn-y*dt,fy=y*dn+x*dt;
      b.vx[i]-=fx*b.im[i];b.vy[i]-=fy*b.im[i];b.spin[i]-=(dn*c.armA[k]+dt*c.ta[k])*b.ii[i];
      if(j>=0){
        b.vx[j]+=fx*b.im[j];b.vy[j]+=fy*b.im[j];b.spin[j]+=(dn*c.armB[k]+dt*c.tb[k])*b.ii[j];
      }
    }
    const after=this.audit(b,c,lo,hi,0,false,peak);
    const ok=after<=peak&&this.energy<before*.96;
    for(let z=lo;z<hi;z++){
      const k=q.index[z],i=c.i[k],j=c.j[k];
      if(ok){
        this.touch[i]=pass;if(j>=0)this.touch[j]=pass;
      }else{
        c.n[k]=q.qn[z];c.t[k]=q.qt[z];
        b.vx[i]=this.sx[i];b.vy[i]=this.sy[i];b.spin[i]=this.sw[i];
        if(j>=0){b.vx[j]=this.sx[j];b.vy[j]=this.sy[j];b.spin[j]=this.sw[j]}
      }
    }
    return ok;
  }
  solve(b,c,f){
    const count=this.build(b,c);
    f.graphGroups+=count;f.pgsCalls++;
    let passes=0,last=0;
    for(let a=0;a<count;a++){
      const g=this.order[a],lo=this.start[g],hi=lo+this.n[g];
      this.component(b,c,f,lo,hi,this.lateral[g],this.fork[g],this.points[g]);
      f.islandPasses+=this.passes;
      passes=Math.max(passes,this.passes);last=Math.max(last,this.finalError);
    }
    // The original counter measures the longest sweep depth per CCD call.
    // Also expose the sum over separately scheduled components.
    f.velocityIterations+=passes;f.pgsPeak=Math.max(f.pgsPeak,last);
    if(passes===256)f.pgsLimit++;
    if(last>=EPS)f.pgsUnmet++;
    // AUDIT_FRAME
  }
  component(b,c,f,lo,hi,shear,fork,points){
    let omega=1.6,bad=0,prior=Infinity,previous=Infinity;
    // Sample the correlated pressure/traction error. Space out probes
    // on rapidly converging or noisy components. A failed trial backs
    // off for 32 passes. An accepted one starts a fresh secant history.
    let next=shear&&hi-lo>=6?16:Infinity,history=false;
    for(let pass=0;pass<256;pass++){
      const fast=shear&&pass>=16&&pass<240;
      const change=points&&shear?this.pointSweep(b,c,lo,hi,pass,fast?omega:1,!fast&&(pass&1)):
        this.sweep(b,c,lo,hi,pass,fast?omega:1,!fast&&(pass&1));
      const it=pass+1;
      if(change<EPS||it===256){
        const peak=this.audit(b,c,lo,hi,it,false);
        if(peak<EPS||it===256){this.passes=it;this.finalError=peak;return}
        history=false;
      }
      if(fast&&pass>=18&&change>prior*1.15&&++bad>=3&&omega!==1){omega=1;f.backoffs++}
      prior=change;
      if(it===next&&it<240){
        const peak=this.audit(b,c,lo,hi,it,true);
        const ratio=peak/previous;
        const alpha=Math.min(8,this.gain);
        if(history&&ratio>.24&&ratio<1&&alpha>.12&&peak>=EPS){
          f.graphTrials++;
          if(this.correct(b,c,lo,hi,peak,alpha,it)){
            f.chainSteps++;if(fork)f.graphBranch++;
            history=false;next+=8;continue;
          }
          next+=32;
        }else next+=history?16:8;
        this.save(c,lo,hi);previous=peak;history=true;
      }
    }
  }
  // Scalar contact components do not need face pivots or iteration over
  // a second tangent. Preserve arithmetic order for both the zero-arm
  // kernel and single points with nonzero torque.
  // Moving game groups switch to the existing incident-row frontier
  // after five sweeps. Both ends are tagged again on a changed impulse.
  // Precision solvers keep their original sixteen full sweeps.
  pointSweep(b,c,lo,hi,pass,omega,reverse,game=false){
    const touch=this.touch,prev=this.prev,list=this.rows.index;
    const I=c.i,J=c.j,X=c.x,Y=c.y,N=c.n,T=c.t,M=c.m,H=c.mt;
    const TA=c.ta,TB=c.tb,A=c.armA,B=c.armB,target=c.target;
    const U=b.vx,V=b.vy,W=b.spin,im=b.im,ii=b.ii;
    let residual=0;
    for(let z=lo;z<hi;z++){
      const k=list[reverse?hi-1-(z-lo):z],i=I[k],j=J[k];
      if(pass>=(game?5:16)&&touch[i]!==pass&&prev[i]!==pass&&
         (j<0||touch[j]!==pass&&prev[j]!==pass))continue;
      const x=X[k],y=Y[k],a=A[k],d=B[k],ta=TA[k],tb=TB[k];
      let n,t;
      if(j>=0&&a===0&&d===0){
        const u=U[j]-U[i],v=V[j]-V[i],dv=target[k]-u*x-v*y;
        if(dv<=0&&N[k]===0&&T[k]===0)continue;
        n=Math.max(-N[k],omega*dv*M[k]);N[k]+=n;
        const max=.54*N[k],vt=v*x-u*y+W[j]*tb-W[i]*ta;
        t=Math.max(-max,Math.min(max,T[k]-omega*vt*H[k]))-T[k];T[k]+=t;
        const fx=x*n-y*t,fy=y*n+x*t;
        U[i]-=fx*im[i];V[i]-=fy*im[i];W[i]-=ta*t*ii[i];
        U[j]+=fx*im[j];V[j]+=fy*im[j];W[j]+=tb*t*ii[j];
      }else{
        const speed=(j<0?0:U[j]*x+V[j]*y)-U[i]*x-V[i]*y;
        const dv=target[k]-speed+W[i]*a-(j<0?0:W[j]*d);
        if(dv<=0&&N[k]===0&&T[k]===0)continue;
        n=Math.max(-N[k],dv*M[k]);
        if(omega!==1)n=Math.max(-N[k],omega*n);
        N[k]+=n;
        if(n){
          U[i]-=x*n*im[i];V[i]-=y*n*im[i];W[i]-=a*n*ii[i];
          if(j>=0){U[j]+=x*n*im[j];V[j]+=y*n*im[j];W[j]+=d*n*ii[j]}
        }
        const vt=(j<0?0:-U[j]*y+V[j]*x+W[j]*tb)+U[i]*y-V[i]*x-W[i]*ta-c.slip[k];
        const max=.54*N[k];
        t=Math.max(-max,Math.min(max,T[k]-omega*vt*H[k]))-T[k];T[k]+=t;
        if(t){
          U[i]-=-y*t*im[i];V[i]-=x*t*im[i];W[i]-=ta*t*ii[i];
          if(j>=0){U[j]+=-y*t*im[j];V[j]+=x*t*im[j];W[j]+=tb*t*ii[j]}
        }
      }
      const error=Math.max(Math.abs(n)/M[k],Math.abs(t)/H[k]);
      if(pass>=(game?4:15)&&error>=EPS){
        if(touch[i]!==pass+1){prev[i]=touch[i];touch[i]=pass+1}
        if(j>=0&&touch[j]!==pass+1){prev[j]=touch[j];touch[j]=pass+1}
      }
      residual=Math.max(residual,error);
    }
    return residual;
  }
  sweep(b,c,lo,hi,pass,omega,reverse,game=false){
    const touch=this.touch,prev=this.prev,list=this.rows.index;
    const pair=c.pair,crosses=c.cross,dets=c.det;
    const c_armA=c.armA,c_armB=c.armB,c_i=c.i,c_j=c.j,c_m=c.m,c_mt=c.mt,c_n=c.n,c_t=c.t,c_ta=c.ta,c_target=c.target,c_tb=c.tb,c_x=c.x,c_y=c.y;
    const b_ii=b.ii,b_im=b.im,b_spin=b.spin,b_vx=b.vx,b_vy=b.vy;
    let residual=0;
    for(let z=lo;z<hi;z++){
      let k=list[reverse?hi-1-(z-lo):z];
      if(pair[k]===2)k--;
      const block=pair[k]===1;
      const i=c_i[k],j=c_j[k],x=c_x[k],y=c_y[k],ra=c_armA[k],rb=c_armB[k];
      if(pass>=(game?5:16)&&touch[i]!==pass&&prev[i]!==pass&&
        (j<0||touch[j]!==pass&&prev[j]!==pass)){if(block)z++;continue}
      let error=0;
      if(j>=0&&!block&&ra===0&&rb===0){
        const u=b_vx[j]-b_vx[i],v=b_vy[j]-b_vy[i];
        const dv=c_target[k]-u*x-v*y;
        if(dv<=0&&c_n[k]===0&&c_t[k]===0)continue;
        const n=Math.max(-c_n[k],omega*dv*c_m[k]);c_n[k]+=n;
        const ta=c_ta[k],tb=c_tb[k],max=.54*c_n[k];
        const vt=v*x-u*y+b_spin[j]*tb-b_spin[i]*ta;
        const t=Math.max(-max,Math.min(max,c_t[k]-omega*(vt-c.slip[k])*c_mt[k]))-c_t[k];c_t[k]+=t;
        const fx=x*n-y*t,fy=y*n+x*t;
        b_vx[i]-=fx*b_im[i];b_vy[i]-=fy*b_im[i];b_spin[i]-=ta*t*b_ii[i];
        b_vx[j]+=fx*b_im[j];b_vy[j]+=fy*b_im[j];b_spin[j]+=tb*t*b_ii[j];
        const change=Math.max(Math.abs(n)/c_m[k],Math.abs(t)/c_mt[k]);
        if(pass>=(game?4:15)&&change>=EPS){
          if(touch[i]!==pass+1){prev[i]=touch[i];touch[i]=pass+1}
          if(touch[j]!==pass+1){prev[j]=touch[j];touch[j]=pass+1}
        }
        residual=Math.max(residual,change);
        continue;
      }
      // Keep both velocities in registers through the normal block
      // and both tangent rows. Commit once, before the next constraint.
      let ux=b_vx[i],uy=b_vy[i],us=b_spin[i];
      let vx=j<0?0:b_vx[j],vy=j<0?0:b_vy[j],vs=j<0?0:b_spin[j];
      const speed=(j<0?0:vx*x+vy*y)-ux*x-uy*y;
      const diff=c_target[k]-speed+us*ra-(j<0?0:vs*rb);
      if(!block&&diff<=0&&c_n[k]===0&&c_t[k]===0)continue;
      const mi=b_im[i],ii=b_ii[i],mj=j<0?0:b_im[j],ij=j<0?0:b_ii[j];
      let n=Math.max(-c_n[k],diff*c_m[k]);
      if(block){
        const h=k+1,rc=c_armA[h],rd=c_armB[h],cross=crosses[k];
        const d2=c_target[h]-speed+us*rc-(j<0?0:vs*rd);
        let u=(diff-cross*d2*c_m[h])*c_m[k]*dets[k];
        let v=(d2-cross*diff*c_m[k])*c_m[h]*dets[k];
        if(u< -c_n[k]||v< -c_n[h]){
          u=-c_n[k];v=Math.max(-c_n[h],(d2-cross*u)*c_m[h]);
          if(diff-cross*v>u/c_m[k]){
            v=-c_n[h];u=Math.max(-c_n[k],(diff-cross*v)*c_m[k]);
          }
        }
        if(omega!==1){
          u=Math.max(-c_n[k],omega*u);
          v=Math.max(-c_n[h],omega*v);
        }
        n=u;c_n[h]+=v;
        error=Math.abs(v)/c_m[h];
        if(v){
          ux-=x*v*mi;uy-=y*v*mi;us-=rc*v*ii;
          vx+=x*v*mj;vy+=y*v*mj;vs+=rd*v*ij;
        }
        z++;
      }
      if(!block&&omega!==1)n=Math.max(-c_n[k],omega*n);
      c_n[k]+=n;
      error=Math.max(error,Math.abs(n)/c_m[k]);
      if(n){
        ux-=x*n*mi;uy-=y*n*mi;us-=ra*n*ii;
        vx+=x*n*mj;vy+=y*n*mj;vs+=rb*n*ij;
      }
      const end=block?k+1:k;
      // Near-parallel faces have virtually the same tangent arm at
      // both ends. In game mode use one friction cone for the face.
      // Keep individual normal pressures and split the cached traction.
      if(game&&block&&Math.abs(c_ta[k]-c_ta[end])+Math.abs(c_tb[k]-c_tb[end])<.05){
        const ta=c_ta[k],tb=c_tb[k],load=c_n[k]+c_n[end],max=.54*load;
        const old=c_t[k]+c_t[end],vt=(j<0?0:-vx*y+vy*x+vs*tb)+ux*y-uy*x-us*ta;
        const total=Math.max(-max,Math.min(max,old-(vt-c.slip[k])*c_mt[k]));
        const t=total-old;
        c_t[k]=load?total*c_n[k]/load:0;
        const right=total-c_t[k],delta=right-c_t[end];c_t[end]=right;
        error=Math.max(error,Math.abs(t)/c_mt[k]);
        ux+=y*t*mi;uy-=x*t*mi;us-=(ta*t+(c_ta[end]-ta)*delta)*ii;
        vx-=y*t*mj;vy+=x*t*mj;vs+=(tb*t+(c_tb[end]-tb)*delta)*ij;
      }else for(;k<=end;k++){
        const ta=c_ta[k],tb=c_tb[k],max=.54*c_n[k];
        const vt=(j<0?0:-vx*y+vy*x+vs*tb)+ux*y-uy*x-us*ta;
        const t=Math.max(-max,Math.min(max,c_t[k]-omega*(vt-c.slip[k])*c_mt[k]))-c_t[k];
        c_t[k]+=t;
        error=Math.max(error,Math.abs(t)/c_mt[k]);
        if(t){
          ux-=-y*t*mi;uy-=x*t*mi;us-=ta*t*ii;
          vx+=-y*t*mj;vy+=x*t*mj;vs+=tb*t*ij;
        }
      }
      b_vx[i]=ux;b_vy[i]=uy;b_spin[i]=us;
      if(j>=0){b_vx[j]=vx;b_vy[j]=vy;b_spin[j]=vs}
      residual=Math.max(residual,error);
      if(pass>=(game?4:15)&&error>=EPS){
        if(touch[i]!==pass+1){prev[i]=touch[i];touch[i]=pass+1}
        if(j>=0&&touch[j]!==pass+1){prev[j]=touch[j];touch[j]=pass+1}
      }
    }
    return residual;
  }
}
