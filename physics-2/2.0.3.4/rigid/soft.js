import {Detector} from './collision.js';
import {Columns,DISC} from '../core/store.js';
const F=Float64Array,U=Uint32Array;

// Trial integration relative to the accepted free sweep of each CCD island.
// No body, warm impulse or sand reaction is published until validation.
// All offsets and angles are measured from the original narrow-phase pose.
export class SoftStep extends Columns {
  constructor(){
    super({u:F,v:F,w:F,dx:F,dy:F,da:F,cs:F,sn:F,h:F,rate:F,scale:F,loss:F,live:U,bad:U,moving:U,lateral:U,box:U});
    this.detector=new Detector();
    this.detector.out=this;
    this.rows=new Columns({x:F,y:F,n:F,t:F,sumN:F,sumT:F,sep:F,ra:F,rb:F,ta:F,tb:F,m:F,mt:F});
  }
  prepare(b,c,count,gravity){
    const q=this.rows,p=c.plan;
    this.reserve(b.size);q.reserve(c.size);
    this.live.fill(0,0,b.size);this.bad.fill(0,0,b.size);
    this.moving.fill(0,0,b.size);this.lateral.fill(0,0,b.size);this.box.fill(0,0,b.size);
    for(let k=0;k<c.size;k++){
      const i=c.i[k],j=c.j[k];
      // Pure axial stacks already have a coupled support solve. Use
      // that path when tangential drift is below the contact skin.
      const group=p.parent[i];
      if(c.pair[k]||c.grain[k])this.box[group]=1;
      if(j>=0&&Math.abs(c.x[k])>.48&&c.sep[k]<=.055)this.lateral[group]=1;
      const speed=Math.abs(b.vx[i])+Math.abs(b.spin[i])*b.radius[i];
      if(speed*p.dt>.055||j>=0&&(Math.abs(b.vx[j])+Math.abs(b.spin[j])*b.radius[j])*p.dt>.055)
        this.moving[p.parent[i]]=1;
      this.live[i]=1;if(j>=0)this.live[j]=1;
      q.sumN[k]=q.sumT[k]=0;
      q.n[k]=c.n[k]/count;q.t[k]=c.t[k]/count;
    }
    for(let i=0;i<b.size;i++)if(this.live[i]){
      const dt=p.h[i],h=this.h[i]=dt/count;
      // Schedule has already added g * dt. Unpack it in scratch only.
      this.u[i]=b.vx[i];this.v[i]=b.vy[i]-gravity*dt;this.w[i]=b.spin[i];
      this.dx[i]=b.px[i]-b.x[i];this.dy[i]=b.py[i]-b.y[i];this.da[i]=b.angle[i]===b.pa[i]?0:b.pa[i]-b.angle[i];
      const omega=2*Math.PI*Math.min(60,.25/h),a=2+omega*h,z=h*omega*a;
      this.rate[i]=omega/a;this.scale[i]=z/(1+z);this.loss[i]=1/(1+z);
      if(b.geometry[i]||b.sleep[i]||!dt)this.bad[p.parent[i]]=1;
      else if(!this.moving[p.parent[i]]||this.box[p.parent[i]]&&!this.lateral[p.parent[i]])
        this.bad[p.parent[i]]=2;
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
  // Rotate original lever arms, then project the two endpoints onto
  // the original normal. Never integrate the separation incrementally.
  update(b,c,f){
    const q=this.rows,group=c.plan.parent;
    for(let i=0;i<b.size;i++)if(this.live[i]){
      const a=b.shape[i]===DISC?0:this.da[i];
      this.cs[i]=Math.cos(a);this.sn[i]=Math.sin(a);
    }
    for(let k=0;k<c.size;k++){
      const i=c.i[k],j=c.j[k],g=group[i];
      if(this.bad[g])continue;
      let x=c.x[k],y=c.y[k],ax=c.ax[k],ay=c.ay[k],bx=c.bx[k],by=c.by[k];
      let u=this.cs[i]*ax-this.sn[i]*ay,v=this.sn[i]*ax+this.cs[i]*ay;
      let r=j<0?0:this.cs[j]*bx-this.sn[j]*by,t=j<0?0:this.sn[j]*bx+this.cs[j]*by;
      const dx=(j<0?0:this.dx[j]+r-bx)-(this.dx[i]+u-ax);
      const dy=(j<0?0:this.dy[j]+t-by)-(this.dy[i]+v-ay);
      const slide=Math.abs(dx*y-dy*x);
      const spin=(b.shape[i]===DISC?0:Math.abs(this.da[i])*b.radius[i])+
        (j<0||b.shape[j]===DISC?0:Math.abs(this.da[j])*b.radius[j]);
      // A wall has a fixed plane. For curved features even small
      // slides change the normal; on long slides reclip the box pair.
      q.sep[k]=c.sep[k]+dx*x+dy*y;
      if(j>=0&&(spin+slide>.06||(b.shape[i]===DISC||b.shape[j]===DISC)&&slide>.005)){
        f.softRebuild++;
        if(!this.rebuild(b,i,j,b.x[i]+this.dx[i]+u,b.y[i]+this.dy[i]+v)||
           this.nx*x+this.ny*y<.97){
          this.bad[g]=1;continue;
        }
        x=this.nx;y=this.ny;q.sep[k]=this.gap;
        u=this.px-b.x[i]-this.dx[i];v=this.py-b.y[i]-this.dy[i];
        r=this.px-b.x[j]-this.dx[j];t=this.py-b.y[j]-this.dy[j];
      }else if(c.grain[k]&&slide+spin>.06){this.bad[g]=1;continue}
      q.x[k]=x;q.y[k]=y;
      const a=q.ra[k]=b.shape[i]===DISC?0:u*y-v*x,d=q.rb[k]=j<0||b.shape[j]===DISC?0:r*y-t*x;
      const l=q.ta[k]=u*x+v*y,m=q.tb[k]=r*x+t*y;
      const w=b.im[i]+(j<0?0:b.im[j]),ii=b.ii[i],ij=j<0?0:b.ii[j];
      q.m[k]=1/(w+a*a*ii+d*d*ij);q.mt[k]=1/(w+l*l*ii+m*m*ij);
      f.anchors++;
    }
  }
  // Warm start, compliant normal constraints, then unbiased relaxation.
  sweep(b,c,phase,reverse){
    const q=this.rows,p=c.plan.parent,U=this.u,V=this.v,W=this.w;
    for(let z=0;z<c.size;z++){
      const k=reverse?c.size-1-z:z,i=c.i[k],j=c.j[k];
      if(this.bad[p[i]])continue;
      const x=q.x[k],y=q.y[k],a=q.ra[k],d=q.rb[k],l=q.ta[k],r=q.tb[k];
      let n=q.n[k],t=q.t[k];
      if(phase){
        const vn=(j<0?0:U[j]*x+V[j]*y+W[j]*d)-U[i]*x-V[i]*y-W[i]*a;
        const gap=q.sep[k],bias=phase===1&&gap<-.006;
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
  trial(b,c,f,count,gravity,solver){
    this.prepare(b,c,count,gravity);
    const q=this.rows,p=c.plan.parent;
    let any=false;
    for(let i=0;i<b.size;i++)if(this.live[i]&&!this.bad[p[i]]){any=true;break}
    if(!any)return false;
    this.update(b,c,f);
    for(let step=0;step<count;step++){
      f.softCount++;
      for(let i=0;i<b.size;i++)if(this.live[i])this.v[i]+=gravity*this.h[i];
      this.sweep(b,c,0,false);
      for(let pass=0;pass<2;pass++){this.sweep(b,c,1,pass===1);f.velocityIterations++}
      for(let i=0;i<b.size;i++)if(this.live[i]&&!this.bad[p[i]]){
        const h=this.h[i];
        this.dx[i]+=h*this.u[i];this.dy[i]+=h*this.v[i];this.da[i]+=h*this.w[i];
        // New paths must stay inside the conservative swept guard.
        const u=(count-step-1)/count;
        const err=Math.abs(this.dx[i]-u*(b.px[i]-b.x[i]))+Math.abs(this.dy[i]-u*(b.py[i]-b.y[i]))+
          (b.shape[i]===DISC?0:Math.abs(this.da[i]-u*(b.pa[i]-b.angle[i]))*b.radius[i]);
        if(err>Math.min(.48,.08*Math.min(b.r[i],b.halfY[i])))this.bad[p[i]]=1;
      }
      this.update(b,c,f);
      this.sweep(b,c,2,true);f.velocityIterations++;f.relaxPass++;
      for(let k=0;k<c.size;k++){q.sumN[k]+=q.n[k];q.sumT[k]+=q.t[k]}
    }
    // A soft pass can leave a slow pressure wave travelling through
    // a stack. Require residual closing over the next interval to fit
    // inside the existing correction tolerance, otherwise solve the
    // untouched island with the coupled block solver.
    for(let k=0;k<c.size;k++){
      const i=c.i[k],j=c.j[k],g=p[i];
      if(this.bad[g])continue;
      const x=q.x[k],y=q.y[k];
      const vn=(j<0?0:this.u[j]*x+this.v[j]*y+this.w[j]*q.rb[k])-
        this.u[i]*x-this.v[i]*y-this.w[i]*q.ra[k];
      if(q.sep[k]<.055&&vn*c.plan.h[i]<-.002)this.bad[g]=1;
    }
    // Commit the integrated state once. Keep the sum of impulses
    // for the next full-duration warm start and for sand reactions.
    // The split projection below receives offsets relative to the
    // original endpoint, so it accounts for the complete displacement.
    let accepted=false;
    for(let i=0;i<b.size;i++){
      if(p[i]===i&&this.bad[i]===1)f.softFallback++;
      if(!this.live[i]||this.bad[p[i]])continue;
      b.vx[i]=this.u[i];b.vy[i]=this.v[i];b.spin[i]=this.w[i];
      solver.dx[i]=this.dx[i];solver.dy[i]=this.dy[i];solver.da[i]=this.da[i];
      accepted=true;
    }
    for(let k=0;k<c.size;k++)if(!this.bad[p[c.i[k]]]){
      c.n[k]=q.sumN[k];c.t[k]=q.sumT[k];f.softRows++;
      c.depth=Math.max(c.depth,-q.sep[k]);
    }
    return accepted;
  }
}
