// Adapted from Matter.js 0.20.0 (Body, Constraint, MouseConstraint, Pair,
// Resolver). Copyright (c) Liam Brummitt and contributors. MIT, see ../Matter-LICENSE.txt.
import {Columns,BOX,DISC,IRON,WOOD} from '../core/store.js';
const F=Float64Array,U=Uint32Array,slide=Math.sqrt(6);

// World velocities are px/s. The resolver works on displacements per 60 Hz
// tick, with the original density units and fourfold inertia convention.
export class MatterResolver extends Columns {
  loads=null;
  stressed;loaded;loadMass;loadMoment;
  baseSupport;above;sibling;balanced;bearing;settled;gravityVelocity;fall;
  deltaX;correction;id;im;ii;total;px;py;jx;jy;ux;uy;w;baseX;baseY;
  support;side;control;projected;joint;tx;ty;ax;ay;rows;down;moveX;moveY;
  constructor(){
    super();
    this.init({deltaX:F,correction:F,id:F,im:F,ii:F,total:U,px:F,py:F,jx:F,jy:F,ux:F,uy:F,w:F,baseX:F,baseY:F,
      loadMass:F,loadMoment:F,resting:Uint8Array,stressed:Uint8Array,loaded:Uint8Array,settled:Uint8Array,baseSupport:U,above:U,sibling:U,balanced:Uint8Array,bearing:Uint8Array,support:Uint8Array,side:Uint8Array,control:Uint8Array,projected:Uint8Array,joint:Uint8Array,tx:F,ty:F,ax:F,ay:F});
    this.rows=new Columns({deferred:U,depth:F,firm:F,ratio:F,separation:F,end:U,mass:F,normal:F,tangent:F});
  }
  fragment(b,i){
    return b.material[i]===WOOD&&this.born[b.slot[i]]>=0;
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
    this.born=s.stock.born;this.body=b;this.down=Math.sign(gravity);this.gravityVelocity=gravity*dt;this.fall=this.gravityVelocity*dt;
    this.reserve(b.size);
    for(let n=0;n<b.active;n++){
      const i=b.live[n];
      if(this.id[i]!==b.revision[i]){
        this.resting[i]=this.stressed[i]=this.settled[i]=0;this.id[i]=b.revision[i];this.px[i]=this.py[i]=this.jx[i]=this.jy[i]=0;
        this.im[i]=1000*b.im[i];
      }
      this.ii[i]=250*b.ii[i];
      this.loaded[i]=this.above[i]=this.baseSupport[i]=this.balanced[i]=this.bearing[i]=this.joint[i]=this.total[i]=this.support[i]=this.side[i]=this.projected[i]=this.control[i]=0;
    }
    this.bind(b,hand,held);
    if(f.detail)f.visits+=b.active;
    for(let n=0;n<b.active;n++){
      const i=b.live[n];
      this.control[i]=this.joint[i]||b.fixed[i];
      if(b.fixed[i]){this.baseX[i]=this.baseY[i]=0;continue}
      const x=b.x[i],y=b.y[i];
      const vx=this.baseX[i]=(b.vx[i]*b.drag[i]+(s.gravityX||0)*dt)*dt;
      const vy=this.baseY[i]=(b.vy[i]*b.drag[i]+gravity*dt)*dt;
      b.spin[i]*=b.drag[i];
      this.link(b,i,x+vx,y+vy,b.angle[i]+b.spin[i]*dt);
      b.vx[i]=(this.moveX-x)/dt;b.vy[i]=(this.moveY-y)/dt;
    }
  }
  // A sleeper may rejoin during collision detection, after integrate().
  // Leave the row ready for immediate solving with zero accumulated bias.
  resume(b,i){
    this.im[i]=1000*b.im[i];this.ii[i]=250*b.ii[i];
    this.loaded[i]=this.above[i]=this.baseSupport[i]=this.balanced[i]=this.bearing[i]=this.total[i]=this.projected[i]=this.side[i]=this.support[i]=this.control[i]=0;
  }
  retire(b,i){
    this.resting[i]=this.stressed[i]=this.settled[i]=0;
    this.im[i]=this.ii[i]=this.ux[i]=this.uy[i]=this.w[i]=0;
    this.deltaX[i]=this.correction[i]=0;
    this.px[i]=this.py[i]=this.jx[i]=this.jy[i]=0;
    this.baseX[i]=this.baseY[i]=0;
    this.loaded[i]=this.above[i]=this.baseSupport[i]=this.balanced[i]=this.bearing[i]=this.joint[i]=this.total[i]=this.support[i]=this.side[i]=this.projected[i]=this.control[i]=0;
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
    let groups=0,tail=0;
    r.reserve(b.size);
    for(let k=0;k<N;){
      const i=c.i[k],j=c.j[k],h=k+1;
      const two=h<N&&c.i[h]===i&&c.j[h]===j&&!c.grain[k]&&!c.grain[h]&&
        c.x[h]===c.x[k]&&c.y[h]===c.y[k]&&c.feature[h]===c.feature[k];
      const cnt=two?2:1;
      this.total[i]+=cnt;if(j>=0)this.total[j]+=cnt;
      a.depth[k]=-(two?Math.min(c.sep[k],c.sep[h]):c.sep[k]+c.compliance[k]);
      a.firm[k]=Infinity;
      if(j>=0){
        const gauge=Math.min(b.r[i],b.halfY[i],b.r[j],b.halfY[j]);
        const mat=b.material[i];
        // On a settled shard, gravity alone can push through the contact
        // skin each tick. Resolve that small residual along the real normal
        // inside the existing passes, without a new velocity impulse.
        if(!this.joint[i]&&!this.joint[j]&&
           (this.settled[i]>=6||b.sleep[i])&&(this.settled[j]>=6||b.sleep[j])&&
           (this.fragment(b,i)||this.fragment(b,j)))
          a.firm[k]=Math.min(.055,.055*gauge);
        if(mat===IRON&&b.material[j]===IRON)
          a.firm[k]=Math.max(.15,.12*gauge);
        if(a.depth[k]>Math.min(2,.2*gauge)){
          this.loaded[i]=this.loaded[j]=1;
        }
        control[j]|=this.joint[i];control[i]|=this.joint[j];
      }
      const ny=c.y[k]*down;
      if(two&&Math.abs(ny)>.98){
        const upper=ny>0?i:j,arm=ny>0?c.ax:c.bx;
        if(upper>=0&&arm[k]*arm[h]<-.1*b.r[upper]**2){
          this.bearing[upper]=1;
          const lower=ny>0?j:i;
          // Analytic normal reaction on a level, motionless face.
          // Require initial contact, not just a swept candidate.
          if(!this.baseSupport[upper]&&!b.sleep[upper]&&!this.joint[upper]&&
             b.shape[upper]===BOX&&Math.abs(ny)===1&&c.sep[k]===c.sep[h]&&!b.spin[upper]&&
             !this.baseX[upper]&&Math.abs(this.baseY[upper]-this.fall)<1e-10&&
             (lower<0||b.shape[lower]===BOX)){
            const anchored=lower<0||b.sleep[lower];
            const gap=a.depth[k]-(anchored?Math.abs(this.fall):0);
            if(gap>=-1e-9&&gap<=.05){
              this.baseSupport[upper]=anchored?1:lower+2;
              this.loadMass[upper]=1/b.im[upper];
              this.loadMoment[upper]=b.x[upper]/b.im[upper];
              r.low[upper]=b.x[upper]+Math.min(arm[k],arm[h]);
              r.high[upper]=b.x[upper]+Math.max(arm[k],arm[h]);
              if(anchored)r.queue[tail++]=upper;
              else{
                this.sibling[upper]=this.above[lower];
                this.above[lower]=upper+1;
              }
            }
          }
        }
      }
      if(ny>.55)support[i]=1;
      if(ny<-.55&&j>=0)support[j]=1;
      if(Math.abs(c.x[k])>.76){
        const bit=c.x[k]>0?1:2;
        side[i]|=bit;if(j>=0)side[j]|=3-bit;
      }
      a.end[k]=k+cnt;groups++;k+=cnt;
    }
    // Cancel only the supported weight, from ground upwards. All external
    // loads, joint motion and collision impulses still enter the solver.
    for(let n=0;n<tail;n++){
      const i=r.queue[n];
      if(control[i])continue;
      for(let u=this.above[i];u;u=this.sibling[u-1])r.queue[tail++]=u-1;
    }
    // Local centre support is insufficient for a staircase overhang.
    // Sum load moments from the tips before accepting a reaction.
    for(let n=tail-1;n>=0;n--){
      const i=r.queue[n],parent=this.baseSupport[i]-2;
      if(parent<0||control[i])continue;
      this.loadMass[parent]+=this.loadMass[i];
      this.loadMoment[parent]+=this.loadMoment[i];
    }
    for(let n=0;n<tail;n++){
      const i=r.queue[n],parent=this.baseSupport[i]-2;
      if(control[i]||parent>=0&&!this.balanced[parent])continue;
      const x=this.loadMoment[i]/this.loadMass[i];
      if(x<r.low[i]||x>r.high[i])continue;
      this.balanced[i]=1;
      b.vy[i]-=this.gravityVelocity;
    }
    if(c.recovery>=0)this.seedExits(b,c);
    // First pass establishes support and row ratios in contact order.
    const pending=this.projectPass(b,c,true,0);
    for(let pass=1;pass<6;pass++)this.projectPass(b,c,false,pending);
    if(f.detail){f.positionRows+=groups*6;f.positionIterations+=6}
    for(let n=0;n<b.active;n++){
      const i=b.live[n];
      if(b.fixed[i]){this.deltaX[i]=this.correction[i]=px[i]=py[i]=0;continue}
      let x=px[i],y=py[i];
      // Under steady load friction also resists tangential drift caused
      // purely by projection. Blend the tiny *residual*, never the grip,
      // impact response or a correction that opens a deep overlap.
      if(!this.loaded[i]&&this.settled[i]>=8&&support[i]&&!control[i]&&this.projected[i]){
        const dx=x+this.baseX[i],dy=y+this.baseY[i];
        if(dx*dx+dy*dy<.0324&&Math.abs(this.baseX[i])<.08&&
           Math.abs(this.baseY[i]-this.fall)<.08){
          // Static friction closes a small rocking cycle on established
          // fragment supports. Stop immediately on drive or lost bearing.
          const stable=this.resting[i]>=14&&b.quiet[i]>=3&&dx*dx+dy*dy<.0016;
          const relax=(stable?.985:.86)*(this.settled[i]-7)/5;
          x-=relax*dx;y-=relax*dy;
        }
      }
      this.deltaX[i]=x;this.correction[i]=y;
      b.x[i]+=x;b.y[i]+=y;
      const memory=this.projected[i]||x*this.baseX[i]+y*this.baseY[i]<0?0:.8;
      px[i]*=memory;py[i]*=memory;
    }
  }
  // A buried feature has no valid previous position impulse. Seed the
  // usual six passes at its nearest exit, divided by inverse mass. Do
  // not warm the next step from this exceptional displacement. Only
  // compound rows from the first recovered witness need inspection.
  seedExits(b,c){
    const p=c.patches,px=this.px,py=this.py;
    for(let n=c.recovery;n<p.size;n++){
      const k=p.row[n];
      if(c.feature[k]>=0)continue;
      const i=c.i[k],j=c.j[k];
      if(b.sleep[i]||b.sleep[j]||this.control[i]||this.control[j])continue;
      if(!this.projected[i])this.seedPosition(i);
      if(!this.projected[j])this.seedPosition(j);
      const x=c.x[k],y=c.y[k];
      const remaining=-c.sep[k]-.05+x*(px[i]-px[j])+y*(py[i]-py[j]);
      if(remaining<=0)continue;
      const distance=remaining/(this.im[i]+this.im[j]);
      px[i]-=x*distance*this.im[i];py[i]-=y*distance*this.im[i];
      px[j]+=x*distance*this.im[j];py[j]+=y*distance*this.im[j];
    }
  }
  seedPosition(i){
    this.px[i]=0;
    this.py[i]=this.balanced[i]?-this.fall:0;
    this.projected[i]=1;
  }
  projectPass(b,c,first,deferred){
    const a=this.rows,N=c.size,px=this.px,py=this.py;
    const down=this.down,support=this.support,side=this.side,control=this.control;
    for(let k=0;k<N;k=a.end[k]){
      const i=c.i[k],j=c.j[k],x=c.x[k],y=c.y[k];
      if(first){
        a.ratio[k]=-1;
        if(c.grain[k]&&c.compliance[k]<=.006&&y>.65&&!control[i]){
          a.ratio[k]=1;
          a.firm[k]=.006;
          if(!this.projected[i])this.seedPosition(i);
        }else if(j>=0&&(b.sleep[i]||b.sleep[j]||b.fixed[i]||b.fixed[j])){
          // A weak resting contact is solved against a supported boundary.
          // Keep the original indices and anchors for the next warm start.
          a.ratio[k]=b.sleep[i]||b.fixed[i]?0:1;
          const live=b.sleep[i]||b.fixed[i]?j:i;
          if(!this.projected[live])this.seedPosition(live);
        }else if(down&&!control[i]&&b.shape[i]!==DISC&&!c.grain[k]&&
           (j<0||!control[j]&&b.shape[j]!==DISC)&&(support[i]||j>=0&&support[j])){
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
          if(!this.projected[i])this.seedPosition(i);
          if(j>=0&&!this.projected[j])this.seedPosition(j);
        }else a.deferred[deferred++]=k;
      }
      const separation=a.separation[k]=a.depth[k]+x*(px[i]-(j<0?0:px[j]))+y*(py[i]-(j<0?0:py[j]));
      const share=a.ratio[k];
      // In-place partial projection: never pull on a separated face.
      // Leave room for contacts that will be discovered on the next tick.
      const slop=a.firm[k]<.05&&!control[i]&&!control[j]?a.firm[k]:.05;
      if(share<0||separation<=slop)continue;
      const anchored=j>=0&&(share===0||share===1);
      let push = 0.28 * (separation - slop)*(anchored?.80:1);
      // On a thin resting splinter the normal gravity increment can
      // exceed its whole quiet window. Project the remaining floor
      // error analytically on a supported face. Keep all tangential
      // motion and angular impulses, and never attract a separated body.
      if(j<0&&y*down===1&&b.wear[i]&&this.bearing[i]&&this.settled[i]>=4&&
         !control[i]&&!this.loaded[i]&&Math.min(b.r[i],b.halfY[i])<2)
        push=separation-Math.min(.025,.04*Math.min(b.r[i],b.halfY[i]));
      // Stiffer iron releases less overlap by yielding. Add the
      // unilateral residual inside the same six passes, outside the
      // hand and its neighbours. Leave loose debris on the usual path.
      if(separation>a.firm[k]){
        if(a.firm[k]<.1){
          if(!control[i]&&!control[j]){
            const thin=a.firm[k]<.04;
            push+=(thin?.65:.46)*(separation-a.firm[k]);
          }
        }
        else if(!anchored)push+=.32*(separation-a.firm[k]);
      }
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
    const track=this.loads!==null,a=this.rows,N=c.size,X=this.ux,Y=this.uy,W=this.w;
    for(let p=0;p<N;p=a.end[p]){
      const i=c.i[p],j=c.j[p],nx=c.x[p],ny=c.y[p];
      const vx=(j<0?0:X[j])-X[i],vy=(j<0?0:Y[j])-Y[i],wa=W[i],wb=j<0?0:W[j];
      const vn=vx*nx+vy*ny,vt=vy*nx-vx*ny;
      // Both supports see the same pre-pair velocities, as in Resolver.
      for(let k=p;k<a.end[p];k++){
        const speed=vn+wb*c.armB[k]-wa*c.armA[k];
        const slip=vt+wb*c.tb[k]-wa*c.ta[k];
        const load=Math.max(0,Math.min(1,a.separation[p]+speed));
        const b=this.body,mu=j<0?b.friction[i]:Math.min(b.friction[i],b.friction[j]);
        const bounce=speed< -1.2&&j>=0?Math.max(b.elastic[i],b.elastic[j]):0;
        const dynamic=Math.abs(slip)>mu*2.5*load;
        const limit=dynamic?Math.abs(slip):Infinity;
        let n=-speed*(1+bounce)*a.mass[k],t=-(dynamic?Math.sign(slip)*Math.min(mu,limit):slip)*a.mass[k];
        if(speed< -2)c.n[k]=0;
        else{const old=c.n[k];c.n[k]=Math.max(0,old+n);n=c.n[k]-old}
        if(Math.abs(slip)>slide)c.t[k]=0;
        else{const old=c.t[k];c.t[k]=Math.max(-limit,Math.min(limit,old+t));t=c.t[k]-old}
        if(n||t)this.impulse(c,k,n,t);
        if(track||c.grain[k]){a.normal[k]+=n;a.tangent[k]+=t;}
      }
    }
  }
  velocity(b,c,r,dt,f){
    const track=this.loads!==null,a=this.rows,N=c.size,X=this.ux,Y=this.uy,W=this.w;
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
      if(track||c.grain[k]){a.normal[k]=c.n[k];a.tangent[k]=c.t[k];}
      if(c.n[k]||c.t[k])this.impulse(c,k,c.n[k],c.t[k]);
    }
    for(let pass=0;pass<4;pass++)this.velocityPass(c);
    if(this.loads){
      const start=f.detail?performance.now():0;
      this.loads.contacts(this,c);
      if(f.detail)f.captureMs+=performance.now()-start;
    }
    for(let n=0;n<b.active;n++){
      const i=b.live[n];
      // Integration could otherwise re-apply the same blocked downward
      // motion on every tick. Remove at most the rejected displacement,
      // never reverse velocity, and never touch a grip or its neighbours.
      let y=Y[i];
      if(this.projected[i]&&this.support[i]===2&&this.down*y>0&&this.down*this.correction[i]<0)
        y=this.down*Math.max(0,this.down*(y+this.correction[i]));
      // Static friction on a broad, nearly level face. Reject small
      // rocking impulses from competing contacts at a seam, while
      // preserving translation under drive, impact or an off-centre load.
      const speed=X[i]*X[i]+(W[i]*b.radius[i])**2;
      if(!this.loaded[i]&&this.bearing[i]&&!this.control[i]&&speed<.025&&Math.abs(y)<.12&&
         Math.abs(this.baseX[i])<.09&&Math.abs(this.baseY[i])<.34){
        const retain=Math.min(1,speed/.025);
        X[i]*=retain;W[i]*=retain;
      }
      this.stressed[i]=this.loaded[i];
      b.vx[i]=X[i]/dt;b.vy[i]=y/dt;b.spin[i]=W[i]/dt;
    }
    // Bed.collect expects impulses in the host's mass and time units.
    for(let k=c.rigidEnd;k<N;k++)if(c.grain[k]){
      c.n[k]=a.normal[k]*1000/dt;c.t[k]=a.tangent[k]*1000/dt;
    }
    if(f.detail)f.velocityIterations+=4;
  }
}
