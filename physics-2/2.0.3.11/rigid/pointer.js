import {BOX} from '../core/store.js';

// A temporary 2D velocity constraint. The motion predictor supplies the
// unimpeded trajectory to CCD. Each solver slice tracks its OWN point, and
// the repeated impulses are discarded when that slice ends.
export class Pointer {
  start(b,i,hand,dt,gravity){
    this.gravity=gravity;
    this.i=i;this.hand=hand;
    const c=b.cos[i],s=b.sin[i];
    this.x=b.x[i]+c*hand.u-s*hand.v;
    this.y=b.y[i]+s*hand.u+c*hand.v;
    this.vx=hand.driveX/dt;this.vy=hand.driveY/dt;
  }
  begin(b,plan){
    const i=this.i,h=plan.h[i],g=this.hand;
    if(!h)return false;
    const c=b.cos[i],s=b.sin[i],x=this.rx=c*g.u-s*g.v,y=this.ry=s*g.u+c*g.v;
    const t=plan.dt-plan.left[i]+h;
    const dx=this.x+t*this.vx-b.x[i]-x,dy=this.y+t*this.vy-b.y[i]-y;
    // After the pointer stops, the predictor keeps closing the gap.
    // Avoid re-injecting the old cursor speed at every CCD contact.
    this.biasX=(g.driving?this.vx:0)+.28*dx/plan.dt;
    this.biasY=(g.driving?this.vy:0)+.28*dy/plan.dt;
    this.alpha=.012;
    this.w=b.ii[i]/(b.im[i]*(1+this.alpha)+b.ii[i]*(x*x+y*y));
    this.px=this.py=0;
    return true;
  }
  solve(b,net,pass){
    const i=this.i,x=this.rx,y=this.ry;
    const dx=this.biasX-b.vx[i]+b.spin[i]*y-this.alpha*this.px;
    const dy=this.biasY-b.vy[i]-b.spin[i]*x-this.alpha*this.py;
    const turn=(x*dy-y*dx)*this.w;
    const u=(dx+y*turn)/(1+this.alpha),v=(dy-x*turn)/(1+this.alpha);
    this.px+=u;this.py+=v;
    b.vx[i]+=u;b.vy[i]+=v;b.spin[i]+=turn;
    net.touch[i]=pass;
    return Math.max(Math.abs(u),Math.abs(v),Math.abs(turn)*b.radius[i]);
  }
  // A rounded shoulder converts some of the stroke into slip under
  // pressure. Only the friction row supplies traction, inside its
  // existing cone. There is no force when normal pressure is zero.
  glide(b,i,j,x,y,gap){
    if(this.gravity<=0||b.shape[i]!==BOX||b.shape[j]!==BOX||Math.abs(y)>.45)return 0;
    const sign=i===this.i?1:-1,other=sign>0?j:i;
    const speed=sign*x*this.vx;
    if(speed<=Math.abs(this.vy)||b.y[other]<b.halfY[other]+.1)return 0;
    const span=Math.min(b.r[i],b.r[j]);
    return -sign*x*speed*Math.min(1.05,Math.max(0,-gap/span)*7);
  }
  // Only the split positional row gets a tilted response. Exact
  // surface normals still determine depth, CCD and impact velocity.
  slope(b,i,j,x,y,error,normal,dx,dy){
    if(this.gravity<=0||j<0||b.shape[i]!==BOX||b.shape[j]!==BOX||Math.abs(y)>.45)return 0;
    const sign=i===this.i?1:-1,other=sign>0?j:i;
    if(sign*x*this.vx<=Math.abs(this.vy)||b.y[other]<b.halfY[other]+.1)return 0;
    const span=Math.min(b.r[i],b.r[j]);
    // Repeated visits to an obstructed contact must not integrate
    // tangential slip on every iteration. Count what has already slid
    // during this projection, including the neighbours' response.
    const side=Math.sign(this.vx);
    const slip=side*((dx[j]-dx[i])*y-(dy[j]-dy[i])*x);
    const room=Math.max(0,span*.62-slip);
    return -side*Math.min(1.1,room/(normal+1e-10),Math.max(0,error/span-.015)*6);
  }
}
