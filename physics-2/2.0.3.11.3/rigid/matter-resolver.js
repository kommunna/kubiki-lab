// Adapted from Matter.js 0.20.0 (Body, Constraint, MouseConstraint, Pair,
// Resolver). Copyright (c) Liam Brummitt and contributors. MIT, see ../Matter-LICENSE.txt.
import {Columns} from '../core/store.js';
const F=Float64Array,U=Uint32Array,slide=Math.sqrt(6);

// World velocities are px/s. The resolver works on displacements per 60 Hz
// tick, with the original density units and fourfold inertia convention.
export class MatterResolver extends Columns {
  constructor(){
    super({id:F,im:F,ii:F,total:U,px:F,py:F,jx:F,jy:F,ux:F,uy:F,w:F,baseX:F,baseY:F,
      joint:Uint8Array,tx:F,ty:F,ax:F,ay:F});
    this.rows=new Columns({depth:F,separation:F,end:U,mass:F,normal:F,tangent:F});
  }
  reset(){this.id.fill(0)}
  // The target is a fixed point A. Point B is body-local. In v127's
  // reference, angularStiffness=1 removes direct torque, not contact spin.
  link(b,i,x,y,angle){
    let u=this.jx[i],v=this.jy[i];
    x+=u;y+=v;
    if(this.joint[i]){
      const co=Math.cos(angle),si=Math.sin(angle);
      const tx=this.tx[i]-co*this.ax[i]+si*this.ay[i];
      const ty=this.ty[i]-si*this.ax[i]-co*this.ay[i];
      for(let it=0;it<2;it++){
        const dx=tx-x,dy=ty-y;
        const k=.2*(1-.01/Math.max(.000001,Math.sqrt(dx*dx+dy*dy)));
        x+=k*dx;y+=k*dy;u+=k*dx;v+=k*dy;
      }
    }
    this.jx[i]=u*.4;this.jy[i]=v*.4;
    this.moveX=x;this.moveY=y;
  }
  attach(b,i,x,y,ax,ay,lock,angle){
    this.joint[i]=1;this.tx[i]=x;this.ty[i]=y;this.ax[i]=ax;this.ay[i]=ay;
    if(lock){this.ii[i]=0;b.spin[i]=0;b.angle[i]=angle}
  }
  integrate(s,hand,held,dt,gravity,f){
    const b=s.rigid;
    this.reserve(b.size);this.joint.fill(0,0,b.size);
    for(let i=0;i<b.size;i++){
      if(this.id[i]!==b.revision[i]||b.sleep[i]){
        this.id[i]=b.revision[i];this.px[i]=this.py[i]=this.jx[i]=this.jy[i]=0;
      }
      this.im[i]=1000*b.im[i];this.ii[i]=250*b.ii[i];
    }
    if(held>=0){
      this.attach(b,held,hand.x,hand.y,hand.u,hand.v,!hand.free||hand.group.length,hand.angle);
      for(const entry of hand.group){
        const k=s.handles.get(entry.h);
        if(k)this.attach(b,s.slots.row[k],hand.x+entry.dx,hand.y+entry.dy,0,0,true,entry.a);
      }
    }
    for(let i=0;i<b.size;i++){
      this.total[i]=0;
      if(b.sleep[i])continue;
      f.visits++;
      const x=b.x[i],y=b.y[i];
      const vx=this.baseX[i]=b.vx[i]*.99*dt;
      const vy=this.baseY[i]=(b.vy[i]*.99+gravity*dt)*dt;
      b.spin[i]*=.99;
      this.link(b,i,x+vx,y+vy,b.angle[i]+b.spin[i]*dt);
      b.vx[i]=(this.moveX-x)/dt;b.vy[i]=(this.moveY-y)/dt;
    }
  }
  // Aggregate both supporting vertices into ONE correction per manifold.
  // Read every separation before writing any impulse in the same pass.
  position(b,c,r,f){
    const a=this.rows,N=c.size,px=this.px,py=this.py;
    a.reserve(N);
    let groups=0;
    for(let k=0;k<N;){
      const i=c.i[k],j=c.j[k],h=k+1;
      const two=h<N&&c.i[h]===i&&c.j[h]===j&&!c.grain[k]&&!c.grain[h]&&
        c.x[h]===c.x[k]&&c.y[h]===c.y[k];
      const cnt=two?2:1;
      this.total[i]+=cnt;if(j>=0)this.total[j]+=cnt;
      a.depth[k]=-(two?Math.min(c.sep[k],c.sep[h]):c.sep[k]+c.compliance[k]);
      a.end[k]=k+cnt;groups++;k+=cnt;
    }
    for(let pass=0;pass<6;pass++){
      for(let k=0;k<N;k=a.end[k]){
        const i=c.i[k],j=c.j[k];
        a.separation[k]=a.depth[k]+c.x[k]*(px[i]-(j<0?0:px[j]))+c.y[k]*(py[i]-(j<0?0:py[j]));
      }
      for(let k=0;k<N;k=a.end[k]){
        const i=c.i[k],j=c.j[k];
        const push=(a.separation[k]-(c.grain[k] ? .006 : .05))*(j<0?1.8:.9);
        const x=push*c.x[k],y=push*c.y[k];
        px[i]-=x/this.total[i];py[i]-=y/this.total[i];
        if(j>=0){px[j]+=x/this.total[j];py[j]+=y/this.total[j]}
      }
    }
    f.positionRows+=groups*6;f.positionIterations+=6;
    for(let i=0;i<b.size;i++){
      if(b.sleep[i])continue;
      const x=r.dx[i]=px[i],y=r.dy[i]=py[i];
      r.da[i]=0;
      b.x[i]+=x;b.y[i]+=y;
      const memory=x*this.baseX[i]+y*this.baseY[i]<0?0:.8;
      px[i]*=memory;py[i]*=memory;
    }
  }
  second(b,dt){
    for(let i=0;i<b.size;i++)if(!b.sleep[i]){
      const x=b.x[i],y=b.y[i];
      this.link(b,i,x,y,b.angle[i]);
      this.ux[i]=b.vx[i]*dt+this.moveX-x;
      this.uy[i]=b.vy[i]*dt+this.moveY-y;
      this.w[i]=b.spin[i]*dt;
      b.x[i]=this.moveX;b.y[i]=this.moveY;
    }
  }
  impulse(c,k,n,t){
    const i=c.i[k],j=c.j[k],fx=c.x[k]*n-c.y[k]*t,fy=c.y[k]*n+c.x[k]*t;
    this.ux[i]-=this.im[i]*fx;this.uy[i]-=this.im[i]*fy;
    this.w[i]-=this.ii[i]*(c.armA[k]*n+c.ta[k]*t);
    if(j>=0){
      this.ux[j]+=this.im[j]*fx;this.uy[j]+=this.im[j]*fy;
      this.w[j]+=this.ii[j]*(c.armB[k]*n+c.tb[k]*t);
    }
  }
  velocity(b,c,r,dt,f){
    const a=this.rows,N=c.size,X=this.ux,Y=this.uy,W=this.w;
    // The clipped support moves with its incident body. Reconstruct the
    // lever arms after translation and the second constraint pass.
    for(let p=0;p<N;p=a.end[p])for(let k=p;k<a.end[p];k++){
      const i=c.i[k],j=c.j[k],nx=c.x[k],ny=c.y[k];
      const dx=j<0?0:b.x[i]+c.ax[k]-b.x[j]-c.bx[k];
      const dy=j<0?0:b.y[i]+c.ay[k]-b.y[j]-c.by[k];
      const ax=c.ax[k]-dx*.5,ay=c.ay[k]-dy*.5;
      const bx=c.bx[k]+dx*.5,by=c.by[k]+dy*.5;
      const ra=c.armA[k]=ax*ny-ay*nx,rb=c.armB[k]=bx*ny-by*nx;
      c.ta[k]=ax*nx+ay*ny;c.tb[k]=bx*nx+by*ny;
      a.mass[k]=1/((a.end[p]-p)*(this.im[i]+this.ii[i]*ra*ra+(j<0?0:this.im[j]+this.ii[j]*rb*rb)));
      a.normal[k]=c.n[k];a.tangent[k]=c.t[k];
      if(c.n[k]||c.t[k])this.impulse(c,k,c.n[k],c.t[k]);
    }
    for(let pass=0;pass<4;pass++)for(let p=0;p<N;p=a.end[p]){
      const i=c.i[p],j=c.j[p],nx=c.x[p],ny=c.y[p];
      const vx=(j<0?0:X[j])-X[i],vy=(j<0?0:Y[j])-Y[i],wa=W[i],wb=j<0?0:W[j];
      const vn=vx*nx+vy*ny,vt=vy*nx-vx*ny;
      // Both supports see the same pre-pair velocities, as in Resolver.
      for(let k=p;k<a.end[p];k++){
        const speed=vn+wb*c.armB[k]-wa*c.armA[k];
        const slip=vt+wb*c.tb[k]-wa*c.ta[k];
        const load=Math.max(0,Math.min(1,a.separation[p]+speed));
        const dynamic=Math.abs(slip)>.1*.5*5*load;
        const limit=dynamic?Math.abs(slip):Infinity;
        let n=-speed*a.mass[k],t=-(dynamic?Math.sign(slip)*Math.min(.1,limit):slip)*a.mass[k];
        if(speed< -2)c.n[k]=0;
        else{const old=c.n[k];c.n[k]=Math.max(0,old+n);n=c.n[k]-old}
        if(Math.abs(slip)>slide)c.t[k]=0;
        else{const old=c.t[k];c.t[k]=Math.max(-limit,Math.min(limit,old+t));t=c.t[k]-old}
        if(n||t)this.impulse(c,k,n,t);
        a.normal[k]+=n;a.tangent[k]+=t;
      }
    }
    for(let i=0;i<b.size;i++)if(!b.sleep[i]){
      b.vx[i]=X[i]/dt;b.vy[i]=Y[i]/dt;b.spin[i]=W[i]/dt;
    }
    // Bed.collect expects impulses in the host's mass and time units.
    for(let k=0;k<N;k++)if(c.grain[k]){
      c.n[k]=a.normal[k]*1000/dt;c.t[k]=a.tangent[k]*1000/dt;
    }
    f.velocityIterations+=4;
  }
}
