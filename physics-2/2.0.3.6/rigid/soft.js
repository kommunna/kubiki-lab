import {Detector} from './collision.js';
import {Columns,DISC} from '../core/store.js';
import {ContactGroups} from './groups.js';
import {Surface} from '../sand/surface.js';
const F=Float64Array,U=Uint32Array,B=Uint8Array;
const GEOMETRY=1,SAND=2,PATH=3,PRESSURE=4,BALANCE=5;

// Temporal prediction in scratch. Publish only validated contact impulses
// in the common endpoint basis. CCD and the split position solve own poses.
export class SoftStep extends Columns {
  constructor(){
    super({u:F,v:F,w:F,dx:F,dy:F,da:F,cs:F,sn:F,h:F,rate:F,scale:F,loss:F,guard:B});
    this.detector=new Detector();this.detector.out=this;
    this.surface=new Surface();this.groups=new ContactGroups();
    this.rows=new Columns({x:F,y:F,n:F,t:F,sumN:F,sumT:F,sep:F,ra:F,rb:F,ta:F,tb:F,m:F,mt:F,
      order:U,use:B,hard:B,fixed:B});
  }
  prepare(b,c,count,gravity){
    const q=this.rows;
    for(let e=this.head;e;e=this.groups.next[e-1]){
      const i=e-1,dt=c.plan.h[i],h=this.h[i]=dt/count;
      this.guard[i]=0;
      this.u[i]=b.vx[i];this.v[i]=b.vy[i]-gravity*dt;this.w[i]=b.spin[i];
      this.dx[i]=b.px[i]-b.x[i];this.dy[i]=b.py[i]-b.y[i];this.da[i]=b.pa[i]-b.angle[i];
      const omega=2*Math.PI*Math.min(60,.25/h),a=2+omega*h,z=h*omega*a;
      this.rate[i]=omega/a;this.scale[i]=z/(1+z);this.loss[i]=1/(1+z);
    }
    for(let z=this.lo;z<this.hi;z++){
      const k=q.order[z];
      q.hard[k]=0;q.sumN[k]=q.sumT[k]=0;
      q.n[k]=c.n[k]/count;q.t[k]=c.t[k]/count;
    }
  }
  // Rebuild only the uncertain pair. The temporary leaves belong to
  // a separate detector and never write to the persistent manifold.
  add(i,j,x,y,px,py,sep){
    const d=(px-this.tx)**2+(py-this.ty)**2;
    if(d>=this.best)return;
    this.best=d;this.nx=x;this.ny=y;this.px=px;this.py=py;this.gap=sep;
  }
  vertex(b,i,leaf){
    const a=b.angle[i]+this.da[i],x=leaf.cx=b.x[i]+this.dx[i],y=leaf.cy=b.y[i]+this.dy[i];
    const c=Math.cos(a),s=Math.sin(a);
    leaf.r=b.r[i];leaf.n=b.shape[i]===DISC?0:4;
    for(let k=0;k<leaf.n;k++){
      const u=(k===0||k===3)?-b.r[i]:b.r[i],v=k<2?-b.halfY[i]:b.halfY[i];
      leaf.x[k]=x+c*u-s*v;leaf.y[k]=y+s*u+c*v;
    }
  }
  rebuild(b,i,j,tx,ty){
    const d=this.detector,a=d.a,z=d.b;
    this.vertex(b,i,a);this.vertex(b,j,z);
    if(!a.n&&!z.n){
      const x=z.cx-a.cx,y=z.cy-a.cy,len=Math.sqrt(x*x+y*y);
      if(!len)return false;
      this.nx=x/len;this.ny=y/len;this.gap=len-a.r-z.r;
      this.px=a.cx+this.nx*(a.r+.5*this.gap);this.py=a.cy+this.ny*(a.r+.5*this.gap);
      return true;
    }
    this.best=Infinity;this.tx=tx;this.ty=ty;
    d.i=i;d.j=j;d.sep=-Infinity;d.margin=Infinity;
    if(a.n&&z.n){d.axes(a,z,false);d.axes(z,a,true)}
    else if(a.n)d.circle(a,z,false);
    else d.circle(z,a,true);
    d.manifold();
    return this.best<Infinity;
  }
  // Same grain path, support height and serial compliance as Bed.test.
  // Read only: the accepted endpoint is the only writer of reactions.
  grain(b,c,k,i,alpha){
    const bed=this.bed,id=c.grain[k],a=id-1;
    if(!bed?.ready||!bed.g||id>bed.g.size)return false;
    const time=1-(c.plan.left[i]-alpha*c.plan.h[i])/c.plan.dt;
    const gx=bed.g.x[a]+bed.q.u[id]*time,gy=bed.base[id],r=bed.g.r[a];
    const rx=gx-b.x[i]-this.dx[i],ry=gy-b.y[i]-this.dy[i];
    const angle=b.angle[i]+this.da[i],co=Math.cos(angle),si=Math.sin(angle),s=this.surface;
    const gap=s.distance(c.s,i,co*rx+si*ry,co*ry-si*rx)-r;
    this.nx=co*s.nx-si*s.ny;this.ny=si*s.nx+co*s.ny;
    this.px=gx-this.nx*r;this.py=gy-this.ny*r;
    this.gap=gap+Math.min(bed.span[id]*.006,Math.max(0,-gap));
    return this.ny>=.48&&Number.isFinite(this.gap);
  }
  // An untrustworthy feature keeps its exact endpoint row. It still
  // transmits impulses to its neighbours in the scratch velocities.
  hard(c,k,reason){
    const q=this.rows;
    if(!q.hard[k])q.hard[k]=reason;
    q.x[k]=c.x[k];q.y[k]=c.y[k];q.sep[k]=c.sep[k];
    q.ra[k]=c.armA[k];q.rb[k]=c.armB[k];q.ta[k]=c.ta[k];q.tb[k]=c.tb[k];
    q.m[k]=c.m[k];q.mt[k]=c.mt[k];
  }
  update(b,c,f,alpha){
    const q=this.rows;
    for(let e=this.head;e;e=this.groups.next[e-1]){
      const i=e-1,a=b.shape[i]===DISC?0:this.da[i];
      this.cs[i]=Math.cos(a);this.sn[i]=Math.sin(a);
    }
    let usable=0;
    for(let z=this.lo;z<this.hi;z++){
      const k=q.order[z],i=c.i[k],j=c.j[k];
      if(q.hard[k])continue;
      if(this.guard[i]||j>=0&&this.guard[j]){this.hard(c,k,PATH);continue}
      let x=c.x[k],y=c.y[k];
      const ax=c.ax[k],ay=c.ay[k],bx=c.bx[k],by=c.by[k];
      let u=this.cs[i]*ax-this.sn[i]*ay,v=this.sn[i]*ax+this.cs[i]*ay;
      let r=j<0?0:this.cs[j]*bx-this.sn[j]*by,t=j<0?0:this.sn[j]*bx+this.cs[j]*by;
      const dx=(j<0?0:this.dx[j]+r-bx)-(this.dx[i]+u-ax);
      const dy=(j<0?0:this.dy[j]+t-by)-(this.dy[i]+v-ay);
      const slide=Math.abs(dx*y-dy*x);
      const spin=(b.shape[i]===DISC?0:Math.abs(this.da[i])*b.radius[i])+
        (j<0||b.shape[j]===DISC?0:Math.abs(this.da[j])*b.radius[j]);
      q.sep[k]=c.sep[k]+dx*x+dy*y;
      if(c.grain[k]||j>=0&&(spin+slide>.06||(b.shape[i]===DISC||b.shape[j]===DISC)&&slide>.005)){
        const grain=c.grain[k];
        if(grain)f.sandRefresh++;else f.softRebuild++;
        const ok=grain?this.grain(b,c,k,i,alpha):this.rebuild(b,i,j,b.x[i]+this.dx[i]+u,b.y[i]+this.dy[i]+v);
        if(!ok||this.nx*x+this.ny*y<.97){
          this.hard(c,k,grain?SAND:GEOMETRY);continue;
        }
        x=this.nx;y=this.ny;q.sep[k]=this.gap;
        u=this.px-b.x[i]-this.dx[i];v=this.py-b.y[i]-this.dy[i];
        if(j>=0){r=this.px-b.x[j]-this.dx[j];t=this.py-b.y[j]-this.dy[j]}
      }
      q.x[k]=x;q.y[k]=y;
      const a=q.ra[k]=b.shape[i]===DISC?0:u*y-v*x,d=q.rb[k]=j<0||b.shape[j]===DISC?0:r*y-t*x;
      const l=q.ta[k]=u*x+v*y,m=q.tb[k]=r*x+t*y;
      const w=b.im[i]+(j<0?0:b.im[j]),ii=b.ii[i],ij=j<0?0:b.ii[j];
      q.m[k]=1/(w+a*a*ii+d*d*ij);q.mt[k]=1/(w+l*l*ii+m*m*ij);
      f.anchors++;usable++;
    }
    return usable;
  }
  // Warm start, compliant normal constraints, then unbiased relaxation.
  sweep(b,c,phase,reverse){
    const q=this.rows,U=this.u,V=this.v,W=this.w;
    for(let z=this.lo;z<this.hi;z++){
      const k=q.order[reverse?this.hi-1-(z-this.lo):z],i=c.i[k],j=c.j[k];
      const x=q.x[k],y=q.y[k],a=q.ra[k],d=q.rb[k],l=q.ta[k],r=q.tb[k];
      let n=q.n[k],t=q.t[k];
      if(phase){
        const vn=(j<0?0:U[j]*x+V[j]*y+W[j]*d)-U[i]*x-V[i]*y-W[i]*a;
        const gap=q.sep[k],bias=!q.hard[k]&&phase===1&&gap<-.006;
        const target=gap>.055?-gap/this.h[i]:Math.max(0,c.target[k]);
        const dn=bias?this.scale[i]*q.m[k]*(target-vn-this.rate[i]*(gap+.006))-this.loss[i]*n:
          q.m[k]*(target-vn);
        n=Math.max(-n,dn);q.n[k]+=n;
      }
      if(n){
        U[i]-=x*n*b.im[i];V[i]-=y*n*b.im[i];W[i]-=a*n*b.ii[i];
        if(j>=0){U[j]+=x*n*b.im[j];V[j]+=y*n*b.im[j];W[j]+=d*n*b.ii[j]}
      }
      if(phase){
        const vt=(j<0?0:-U[j]*y+V[j]*x+W[j]*r)+U[i]*y-V[i]*x-W[i]*l;
        const lim=.54*q.n[k];
        t=Math.min(lim,Math.max(-lim,t-vt*q.mt[k]))-t;q.t[k]+=t;
      }
      if(t){
        U[i]+=y*t*b.im[i];V[i]-=x*t*b.im[i];W[i]-=l*t*b.ii[i];
        if(j>=0){U[j]-=y*t*b.im[j];V[j]+=x*t*b.im[j];W[j]+=r*t*b.ii[j]}
      }
    }
  }
  integrate(b,c,f,count,gravity){
    this.prepare(b,c,count,gravity);
    const q=this.rows;
    if(!this.update(b,c,f,0))return false;
    for(let step=0;step<count;step++){
      f.softCount++;
      for(let e=this.head;e;e=this.groups.next[e-1])this.v[e-1]+=gravity*this.h[e-1];
      this.sweep(b,c,0,false);
      this.sweep(b,c,1,false);this.sweep(b,c,1,true);f.velocityIterations+=2;
      for(let e=this.head;e;e=this.groups.next[e-1]){
        const i=e-1,h=this.h[i];
        if(this.guard[i])continue;
        this.dx[i]+=h*this.u[i];this.dy[i]+=h*this.v[i];this.da[i]+=h*this.w[i];
        const u=(count-step-1)/count;
        const err=Math.abs(this.dx[i]-u*(b.px[i]-b.x[i]))+Math.abs(this.dy[i]-u*(b.py[i]-b.y[i]))+
          (b.shape[i]===DISC?0:Math.abs(this.da[i]-u*(b.pa[i]-b.angle[i]))*b.radius[i]);
        if(!Number.isFinite(err))return false;
        if(err>Math.min(.48,.08*Math.min(b.r[i],b.halfY[i])))this.guard[i]=1;
      }
      if(!this.update(b,c,f,(step+1)/count))return false;
      this.sweep(b,c,2,true);f.velocityIterations++;f.relaxPass++;
      for(let z=this.lo;z<this.hi;z++){
        const k=q.order[z],u=c.x[k]*q.x[k]+c.y[k]*q.y[k],v=c.x[k]*q.y[k]-c.y[k]*q.x[k];
        q.sumN[k]+=u*q.n[k]-v*q.t[k];q.sumT[k]+=v*q.n[k]+u*q.t[k];
      }
    }
    for(let z=this.lo;z<this.hi;z++){
      const k=q.order[z],i=c.i[k],j=c.j[k],x=q.x[k],y=q.y[k];
      if(!Number.isFinite(q.sumN[k]+q.sumT[k]))return false;
      if(q.hard[k])continue;
      const vn=(j<0?0:this.u[j]*x+this.v[j]*y+this.w[j]*q.rb[k])-
        this.u[i]*x-this.v[i]*y-this.w[i]*q.ra[k];
      // Check both the substep and the actual endpoint. A separating
      // row cannot carry a lingering compressive impulse. Retain the
      // previous hard seed whenever a trial would inject such a load.
      const end=(j<0?0:this.u[j]*c.x[k]+this.v[j]*c.y[k]+this.w[j]*c.armB[k])-
        this.u[i]*c.x[k]-this.v[i]*c.y[k]-this.w[i]*c.armA[k];
      const dv=c.target[k]-end;
      if(q.sep[k]<.055&&vn*c.plan.h[i]<-.002||
         (q.sumN[k]>0?Math.abs(dv):dv)*c.plan.h[i]>.002||
         c.sep[k]>.055&&q.sumN[k]>0)q.hard[k]=PRESSURE;
    }
    return true;
  }
  trial(b,c,f,count,gravity,solver){
    const q=this.rows,g=this.groups;
    q.reserve(c.size);this.reserve(b.size);
    f.rowTotal+=c.size;
    const size=g.build(b,c,q,solver,f);
    let used=0;
    for(let a=0;a<size;a++){
      const root=g.roots[a],n=g.size[root];
      this.lo=g.offset[root];this.hi=this.lo+n;this.head=g.head[root];
      f.tried++;f.triedRows+=n;
      const start=performance.now();
      const ok=this.integrate(b,c,f,count,gravity);
      // The exact axial balance includes torque from every load above
      // the support. Do not overwrite that coupled seed with independent
      // point estimates. Neighbours still see its impulse in each sweep.
      if(ok&&c.blocks){
        const support=solver.support;
        for(let z=this.lo;z<this.hi;z++){
          const k=q.order[z],i=c.y[k]>0?c.i[k]:c.j[k];
          if(i>=0&&!q.hard[k]&&support.down[i]!==-1&&
            (support.link[i]===k||support.other[i]===k))q.hard[k]=BALANCE;
        }
      }
      let good=0;
      for(let z=this.lo;z<this.hi;z++){
        const k=q.order[z],h=q.hard[k];
        if(h===GEOMETRY)f.rejectShape++;
        if(h===SAND)f.rejectSand++;
        if(h===PATH)f.pathRows++;
        if(h===PRESSURE)f.pressureRows++;
        if(h===BALANCE)f.balanceRows++;
        // Keep both rows of a coupled face on the same side of the solve.
        if(!ok||h||c.pair[k]&&q.hard[c.pair[k]===1?k+1:k-1])continue;
        const normal=Math.max(0,q.sumN[k]),mu=.54*normal;
        c.n[k]=normal;c.t[k]=Math.max(-mu,Math.min(mu,q.sumT[k]));
        q.use[k]=1;good++;
      }
      const elapsed=performance.now()-start;
      f.trialMs+=elapsed;f.softRows+=good;used+=good;
      if(!good){f.softFallback++;f.lostMs+=elapsed}
      else f.localRows+=n-good;
    }
    return used>0;
  }
}
