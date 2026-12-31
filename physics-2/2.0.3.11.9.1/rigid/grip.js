import {DISC,POLYGON} from '../core/store.js';
import {wake} from './solver.js';

function contains(points,x,y){
  let inside=false;
  for(let i=0,j=points.length-2;i<points.length;j=i,i+=2){
    const a=points[i+1],b=points[j+1];
    if((a>y)!==(b>y)&&x<(points[j]-points[i])*(y-a)/(b-a)+points[i])inside=!inside;
  }
  return inside;
}
export class Grip {
  // Reserve the entire pointer state before any press. Numeric samples
  // are set by hold/move, never taken from a previous gesture.
  rt;s;handle;overridden;route;manual;final;angle;u;v;x;y;lastX;lastY;
  tx;ty;window;sample;lastTime;baseX;baseY;sampleX;sampleY;fresh;fade;
  from;startY;driving;driveX;driveY;
  constructor(){this.id='input';this.free=true;this.selection=new Set();this.group=[]}
  reset(rt){this.clear();this.selection.clear();this.rt=rt;this.s=rt.store;this.overridden=false}
  clear(){this.group.length=0;this.handle=0;this.manual=false;this.route=null;this.final=false}
  get game(){return this.rt.world.solver.gameMode&&!this.rt.world.softSteps}
  // Measure only pointer input, never a correction of the spring.
  // Combine high-rate events, discard the previous stroke on reversal.
  move(x,y,time){
    const u=x-this.x,v=y-this.y;
    if(!u&&!v)return;
    const elapsed=Math.max(0,time-this.lastTime);
    const fresh=!this.sample||elapsed>=60||u*this.tx+v*this.ty<0;
    if(fresh||!this.window){
      this.window=this.sampleX=this.sampleY=0;
      this.baseX=this.tx;this.baseY=this.ty;this.fresh=fresh;
    }
    this.sampleX+=u;this.sampleY+=v;this.window+=elapsed;
    const mix=this.fresh?1:1-Math.exp(-this.window/10),rate=1000/Math.max(4,this.window);
    this.tx=this.baseX+(this.sampleX*rate-this.baseX)*mix;
    this.ty=this.baseY+(this.sampleY*rate-this.baseY)*mix;
    if(this.window>=4)this.window=0;
    this.sample=true;this.x=x;this.y=y;this.lastTime=time;
  }
  release(time){
    if(!this.handle||!this.game||!Number.isFinite(time)){this.clear();return}
    if(this.rt.world.solver.matterMode){
      // A quick stroke can finish between two rAFs. Accept that sample
      // once, then release with the actual integrated velocity.
      if(this.x!==this.lastX||this.y!==this.lastY)this.final=true;
      else this.clear();
      return;
    }
    this.fade=Math.max(0,Math.min(1,(85-(time-this.lastTime))/53));
    // A flick can finish between render callbacks. Keep the final goal
    // through one ordinary CCD step, then detach at the accepted pose.
    if(this.x!==this.lastX||this.y!==this.lastY){this.final=true;return}
    this.detach();
  }
  detach(){
    const i=this.row(),b=this.s.rigid;
    if(i>=0&&this.sample&&!this.group.length){
      // A stalled cursor stores no projectile energy. Remove excess
      // catch-up at the anchor only. Preserve rotation and rebounds.
      const c=b.cos[i],s=b.sin[i],x=c*this.u-s*this.v,y=s*this.u+c*this.v;
      const vx=b.vx[i]-b.spin[i]*y,vy=b.vy[i]+b.spin[i]*x;
      const speed=Math.hypot(this.tx,this.ty);
      const dot=speed?(vx*this.tx+vy*this.ty)/speed:0;
      if(dot>0){
        const impulse=Math.min(dot,this.fade*speed)-dot;
        b.vx[i]+=impulse*this.tx/speed;b.vy[i]+=impulse*this.ty/speed;
      }
    }
    this.clear();
  }
  pick(x,y,select=false){
    const s=this.s,b=s.rigid;
    for(let i=b.size-1;i>=0;i--){
      const c=Math.cos(b.angle[i]),t=Math.sin(b.angle[i]),dx=x-b.x[i],dy=y-b.y[i];
      const u=c*dx+t*dy,v=c*dy-t*dx;
      if(Math.abs(u)>b.r[i]||Math.abs(v)>b.halfY[i])continue;
      if(b.shape[i]===DISC&&u*u+v*v>b.r[i]**2)continue;
      if(b.shape[i]===POLYGON&&!contains(s.shapes[b.geometry[i]].points,u,v))continue;
      const id=s.slots.id[b.slot[i]];
      this.overridden=true;
      if(select){
        if(!this.selection.delete(id))this.selection.add(id);
        s.version++;return false;
      }
      if(!this.selection.has(id))this.selection.clear();
      this.route=null;this.group.length=0;this.hold(i,x,y);this.manual=true;
      for(const h of this.selection){
        const k=s.handles.get(h);if(!k||id===h)continue;
        wake(s,k);const j=s.slots.row[k];
        this.group.push({h,ii:0,dx:b.x[j]-x,dy:b.y[j]-y,a:b.angle[j]});
      }
      return true;
    }
    this.selection.clear();s.version++;return false;
  }
  hold(i,x,y){
    const b=this.s.rigid,k=b.slot[i],a=b.angle[i],dx=x-b.x[i],dy=y-b.y[i];
    wake(this.s,k);this.handle=this.s.slots.id[k];this.angle=a;
    this.u=dx*Math.cos(a)+dy*Math.sin(a);this.v=dy*Math.cos(a)-dx*Math.sin(a);
    this.x=this.lastX=x;this.y=this.lastY=y;this.final=this.sample=false;
    this.tx=this.ty=this.window=0;this.lastTime=0;
  }
  row(){
    const k=this.s.handles.get(this.handle);
    return k?this.s.slots.row[k]:-1;
  }
  lock(on){
    const b=this.s.rigid;
    for(let n=0;n<this.group.length;n++){
      const p=this.group[n],k=this.s.handles.get(p.h);if(!k)continue;
      const j=this.s.slots.row[k];
      if(on){p.ii=b.ii[j];b.ii[j]=0;wake(this.s,k)}
      else b.ii[j]=p.ii;
    }
  }
  command(rt,c,tick){
    if(c.action==='press'&&!this.manual&&!this.overridden){
      const b=this.s.rigid;this.route=c;
      this.from=b.x[c.body];this.startY=b.y[c.body];this.hold(c.body,this.from,this.startY);this.lastTime=tick*1000/60;
    }
    if(c.action==='release'&&!this.manual&&!this.overridden)this.release(tick*1000/60);
    if(c.action==='launch'){
      const b=this.s.rigid;wake(this.s,b.slot[c.body]);b.vx[c.body]=c.vx;b.vy[c.body]=c.vy;
    }
  }
  step(rt,tick,dt){
    const b=this.s.rigid;
    if(this.route&&!this.manual){
      const c=this.route,u=Math.min(1,(tick-c.tick+1)/c.ticks);
      const time=(tick+1)*1000/60;
      if(c.offsetX!=null)this.move(this.from+c.offsetX*u,this.startY,time);
      else this.move(this.from+(c.x-this.from)*u,this.startY+(c.y-this.startY)*u,time);
    }
    const i=this.row();if(i<0)return;
    if(rt.world.solver.matterMode){
      this.lastX=this.x;this.lastY=this.y;
      return;
    }
    const a=b.angle[i],c=Math.cos(a),t=Math.sin(a);
    const x=c*this.u-t*this.v,y=t*this.u+c*this.v;
    let dx=this.x-b.x[i]-x,dy=this.y-b.y[i]-y;
    this.driving=this.lastX!==this.x||this.lastY!==this.y;
    if(this.game&&!this.group.length){
      // A wall reacts only along its own normal. Leave tangential
      // motion intact, including a diagonal drag along the floor.
      if(b.shape[i]!==POLYGON){
        const ex=b.shape[i]===DISC?b.r[i]:Math.abs(c)*b.r[i]+Math.abs(t)*b.halfY[i];
        const ey=b.shape[i]===DISC?b.r[i]:Math.abs(t)*b.r[i]+Math.abs(c)*b.halfY[i];
        dx=Math.max(-b.x[i]+ex,Math.min(rt.world.w-b.x[i]-ex,dx));
        dy=Math.max(-b.y[i]+ey,Math.min(rt.world.h-b.y[i]-ey,dy));
      }
      // Only soften spring recovery of old error. A new stroke, including
      // a reversal, has its full requested travel. Never store this error
      // as pointer momentum.
      const ux=this.x-this.lastX,uy=this.y-this.lastY;
      if(dx*(dx-ux)>0)dx-=.14*Math.sign(dx)*Math.min(Math.abs(dx),Math.abs(dx-ux));
      if(dy*(dy-uy)>0)dy-=.14*Math.sign(dy)*Math.min(Math.abs(dy),Math.abs(dy-uy));
    }
    this.driveX=dx;this.driveY=dy;
    this.lastX=this.x;this.lastY=this.y;
    if(!this.free||this.group.length){
      for(let n=0;n<this.group.length;n++){
        const p=this.group[n],k=this.s.handles.get(p.h);if(!k)continue;
        const j=this.s.slots.row[k];
        b.vx[j]=(this.x+p.dx-b.x[j])/dt;b.vy[j]=(this.y+p.dy-b.y[j])/dt;
        b.spin[j]=(p.a-b.angle[j])/dt;
      }
      b.vx[i]=dx/dt;b.vy[i]=dy/dt;b.spin[i]=(this.angle-a)/dt;
    }else{
      // Inverse effective point mass. No distance, force or speed clamp.
      // Take up more of the point error per tick under load. Keep
      // the effective mass and rotation about the anchor unchanged.
      const gain=this.game ? 1 : .86;
      const vx=gain*dx/dt-b.vx[i]+y*b.spin[i],vy=gain*dy/dt-b.vy[i]-x*b.spin[i];
      const dw=(x*vy-y*vx)*b.ii[i]/(b.im[i]+(x*x+y*y)*b.ii[i]);
      b.spin[i]=(b.spin[i]+dw)*.965;b.vx[i]+=vx+y*dw;b.vy[i]+=vy-x*dw;
    }
  }
}
