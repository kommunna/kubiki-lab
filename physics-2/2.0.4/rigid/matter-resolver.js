// Adapted from Matter.js 0.20.0 (Body, Constraint, MouseConstraint, Pair,
// Resolver). Copyright (c) Liam Brummitt and contributors. MIT, see ../Matter-LICENSE.txt.
import {Columns,BOX} from '../core/store.js';
const F=Float64Array,U=Uint32Array,slide=Math.sqrt(6);

// World velocities are px/s. The resolver works on displacements per 60 Hz
// tick, with the original density units and fourfold inertia convention.
export class MatterResolver extends Columns {
  correction;id;im;ii;total;px;py;jx;jy;ux;uy;w;baseX;baseY;
  support;side;control;projected;joint;tx;ty;ax;ay;rows;down;moveX;moveY;
  constructor(){
    super();
    this.init({correction:F,id:F,im:F,ii:F,total:U,px:F,py:F,jx:F,jy:F,ux:F,uy:F,w:F,baseX:F,baseY:F,
      support:Uint8Array,side:Uint8Array,control:Uint8Array,projected:Uint8Array,joint:Uint8Array,tx:F,ty:F,ax:F,ay:F});
    this.rows=new Columns({deferred:U,depth:F,ratio:F,separation:F,end:U,mass:F,normal:F,tangent:F});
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
  bind(b,hand,held){
    if(held>=0){
      this.attach(b,held,hand.x,hand.y,hand.u,hand.v,!hand.free||hand.group.length,hand.angle);
      for(const entry of hand.group){
        const s=hand.s,k=s.handles.get(entry.h);
        if(k)this.attach(b,s.slots.row[k],hand.x+entry.dx,hand.y+entry.dy,0,0,true,entry.a);
      }
    }
  }
  integrate(s,hand,held,dt,gravity,f){
    const b=s.rigid;
    this.down=Math.sign(gravity);
    this.reserve(b.size);
    for(let n=0;n<b.active;n++){
      const i=b.live[n];
      if(this.id[i]!==b.revision[i]){
        this.id[i]=b.revision[i];this.px[i]=this.py[i]=this.jx[i]=this.jy[i]=0;
        this.im[i]=1000*b.im[i];
      }
      this.ii[i]=250*b.ii[i];
      this.joint[i]=this.total[i]=this.support[i]=this.side[i]=this.projected[i]=this.control[i]=0;
    }
    this.bind(b,hand,held);
    if(f.detail)f.visits+=b.active;
    for(let n=0;n<b.active;n++){
      const i=b.live[n];
      this.control[i]=this.joint[i];
      const x=b.x[i],y=b.y[i];
      const vx=this.baseX[i]=b.vx[i]*.99*dt;
      const vy=this.baseY[i]=(b.vy[i]*.99+gravity*dt)*dt;
      b.spin[i]*=.99;
      this.link(b,i,x+vx,y+vy,b.angle[i]+b.spin[i]*dt);
      b.vx[i]=(this.moveX-x)/dt;b.vy[i]=(this.moveY-y)/dt;
    }
  }
  // A sleeper may rejoin during collision detection, after integrate().
  // Leave the row ready for immediate solving with zero accumulated bias.
  retire(b,i){
    this.px[i]=this.py[i]=this.jx[i]=this.jy[i]=0;
    this.baseX[i]=this.baseY[i]=0;
    this.joint[i]=this.total[i]=this.support[i]=this.side[i]=this.projected[i]=this.control[i]=0;
    const g=this.guard;
    g.x[i]=b.x[i];g.y[i]=b.y[i];g.angle[i]=b.angle[i];
    g.time[i]=g.spin[i]=0;
  }
  // Aggregate both supporting vertices into ONE correction per manifold.
  // Support and lateral occupancy come from the same clipped manifolds.
  // Never search the pile or add a pressure constraint across empty space.
  position(b,c,r,f){
    const a=this.rows,N=c.size,px=this.px,py=this.py;
    a.reserve(N);
    const down=this.down,support=this.support,side=this.side,control=this.control;
    let groups=0;
    for(let k=0;k<N;){
      const i=c.i[k],j=c.j[k],h=k+1;
      const two=h<N&&c.i[h]===i&&c.j[h]===j&&!c.grain[k]&&!c.grain[h]&&
        c.x[h]===c.x[k]&&c.y[h]===c.y[k];
      const cnt=two?2:1;
      this.total[i]+=cnt;if(j>=0)this.total[j]+=cnt;
      a.depth[k]=-(two?Math.min(c.sep[k],c.sep[h]):c.sep[k]+c.compliance[k]);
      if(j>=0){
        control[j]|=this.joint[i];control[i]|=this.joint[j];
      }
      const ny=c.y[k]*down;
      if(ny>.55)support[i]=1;
      if(ny<-.55&&j>=0)support[j]=1;
      if(Math.abs(c.x[k])>.76){
        const bit=c.x[k]>0?1:2;
        side[i]|=bit;if(j>=0)side[j]|=3-bit;
      }
      a.end[k]=k+cnt;groups++;k+=cnt;
    }
    // First pass establishes support and row ratios in contact order.
    const pending=this.projectPass(b,c,true,0);
    for(let pass=1;pass<6;pass++)this.projectPass(b,c,false,pending);
    if(f.detail){f.positionRows+=groups*6;f.positionIterations+=6}
    for(let n=0;n<b.active;n++){
      const i=b.live[n],x=px[i],y=this.correction[i]=py[i];
      b.x[i]+=x;b.y[i]+=y;
      const memory=this.projected[i]||x*this.baseX[i]+y*this.baseY[i]<0?0:.8;
      px[i]*=memory;py[i]*=memory;
    }
  }
  projectPass(b,c,first,deferred){
    const a=this.rows,N=c.size,px=this.px,py=this.py;
    const down=this.down,support=this.support,side=this.side,control=this.control;
    for(let k=0;k<N;k=a.end[k]){
      const i=c.i[k],j=c.j[k],x=c.x[k],y=c.y[k];
      if(first){
        a.ratio[k]=-1;
        if(down&&!control[i]&&b.shape[i]===BOX&&!c.grain[k]&&
           (j<0||!control[j]&&b.shape[j]===BOX)&&(support[i]||j>=0&&support[j])){
          let share=1;
          if(j>=0){
            const ny=y*down,vertical=Math.abs(ny);
            if(vertical>.55){
              const supported=ny>0?support[j]:support[i];
              // Only a backed lower face receives less of the load.
              // The normal still supplies the entire correction vector.
              if(supported)support[ny>0?i:j]=2;
              const bias = supported ? 0.18 : 0.08;
              share=.5+bias*ny;
            }else{
              const bit=x>0?1:2;
              // A side contact resists motion into that side. When
              // both exits are occupied, pass the residual along the row.
              const blockedA=side[i]&(3-bit)?1:0,blockedB=side[j]&bit?1:0;
              share = 0.5 + 0.12 * (blockedB - blockedA);
            }
          }
          if(j<0&&y*down>.55)support[i]=2;
          a.ratio[k]=share;
          if(!this.projected[i]){px[i]=py[i]=0;this.projected[i]=1}
          if(j>=0&&!this.projected[j]){px[j]=py[j]=0;this.projected[j]=1}
        }else a.deferred[deferred++]=k;
      }
      const separation=a.separation[k]=a.depth[k]+x*(px[i]-(j<0?0:px[j]))+y*(py[i]-(j<0?0:py[j]));
      const share=a.ratio[k];
      // In-place partial projection: never pull on a separated face.
      // Leave room for contacts that will be discovered on the next tick.
      if(share<0||separation<=.05)continue;
      const push = 0.28 * (separation - 0.05);
      px[i]-=x*push*share;py[i]-=y*push*share;
      if(j>=0){px[j]+=x*push*(1-share);py[j]+=y*push*(1-share)}
    }
    this.projectDeferred(c,deferred);
    return deferred;
  }
  projectDeferred(c,deferred){
    const a=this.rows,px=this.px,py=this.py;
    // Original simultaneous Matter rows around the grip, on grains
    // and on unsupported contacts. Only visit rows actually deferred.
    for(let n=0;n<deferred;n++){
      const k=a.deferred[n];
      const i=c.i[k],j=c.j[k];
      const push=(a.separation[k]-(c.grain[k] ? .006 : .05))*(j<0?1.8:.9);
      const x=push*c.x[k],y=push*c.y[k];
      px[i]-=x/this.total[i];py[i]-=y/this.total[i];
      if(j>=0){px[j]+=x/this.total[j];py[j]+=y/this.total[j]}
    }
  }
  second(b,dt){
    for(let n=0;n<b.active;n++){
      const i=b.live[n];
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
  velocityPass(c){
    const a=this.rows,N=c.size,X=this.ux,Y=this.uy,W=this.w;
    for(let p=0;p<N;p=a.end[p]){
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
        if(c.grain[k]){a.normal[k]+=n;a.tangent[k]+=t;}
      }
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
      if(c.grain[k]){a.normal[k]=c.n[k];a.tangent[k]=c.t[k];}
      if(c.n[k]||c.t[k])this.impulse(c,k,c.n[k],c.t[k]);
    }
    for(let pass=0;pass<4;pass++)this.velocityPass(c);
    for(let n=0;n<b.active;n++){
      const i=b.live[n];
      // Integration could otherwise re-apply the same blocked downward
      // motion on every tick. Remove at most the rejected displacement,
      // never reverse velocity, and never touch a grip or its neighbours.
      let y=Y[i];
      if(this.projected[i]&&this.support[i]===2&&this.down*y>0&&this.down*this.correction[i]<0)
        y=this.down*Math.max(0,this.down*(y+this.correction[i]));
      b.vx[i]=X[i]/dt;b.vy[i]=y/dt;b.spin[i]=W[i]/dt;
    }
    // Bed.collect expects impulses in the host's mass and time units.
    for(let k=c.rigidEnd;k<N;k++)if(c.grain[k]){
      c.n[k]=a.normal[k]*1000/dt;c.t[k]=a.tangent[k]*1000/dt;
    }
    if(f.detail)f.velocityIterations+=4;
  }
}
