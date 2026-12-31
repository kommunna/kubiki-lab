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
  constructor(){this.id='input';this.free=true;this.selection=new Set();this.group=[]}
  reset(rt){this.release();this.selection.clear();this.s=rt.store;this.overridden=false}
  release(){this.group.length=0;this.handle=0;this.manual=false;this.route=null}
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
      this.hold(i,x,y);this.manual=true;
      for(const h of this.selection){
        const k=s.handles.get(h);if(!k||id===h)continue;
        wake(s,k);const j=s.slots.row[k];
        this.group.push({h,dx:b.x[j]-x,dy:b.y[j]-y,a:b.angle[j]});
      }
      return true;
    }
    this.selection.clear();s.version++;return false;
  }
  hold(i,x,y){
    const b=this.s.rigid,k=b.slot[i],a=b.angle[i],dx=x-b.x[i],dy=y-b.y[i];
    wake(this.s,k);this.handle=this.s.slots.id[k];this.angle=a;
    this.u=dx*Math.cos(a)+dy*Math.sin(a);this.v=dy*Math.cos(a)-dx*Math.sin(a);
    this.x=x;this.y=y;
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
  command(rt,c){
    if(c.action==='press'&&!this.manual&&!this.overridden){
      const b=this.s.rigid;this.route=c;
      this.from=b.x[c.body];this.startY=b.y[c.body];this.hold(c.body,this.from,this.startY);
    }
    if(c.action==='release'&&!this.manual&&!this.overridden)this.release();
    if(c.action==='launch'){
      const b=this.s.rigid;wake(this.s,b.slot[c.body]);b.vx[c.body]=c.vx;b.vy[c.body]=c.vy;
    }
  }
  step(rt,tick,dt){
    const b=this.s.rigid;
    if(this.route&&!this.manual){
      const c=this.route,u=Math.min(1,(tick-c.tick+1)/c.ticks);
      if(c.offsetX!=null){this.x=this.from+c.offsetX*u;this.y=this.startY}
      else{this.x=this.from+(c.x-this.from)*u;this.y=this.startY+(c.y-this.startY)*u}
    }
    const i=this.row();if(i<0)return;
    const a=b.angle[i],c=Math.cos(a),t=Math.sin(a);
    const x=c*this.u-t*this.v,y=t*this.u+c*this.v;
    const dx=this.x-b.x[i]-x,dy=this.y-b.y[i]-y;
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
      const gain=rt.world.solver.gameMode&&!rt.world.softSteps ? 1 : .86;
      const vx=gain*dx/dt-b.vx[i]+y*b.spin[i],vy=gain*dy/dt-b.vy[i]-x*b.spin[i];
      const dw=(x*vy-y*vx)*b.ii[i]/(b.im[i]+(x*x+y*y)*b.ii[i]);
      b.spin[i]=(b.spin[i]+dw)*.965;b.vx[i]+=vx+y*dw;b.vy[i]+=vy-x*dw;
    }
  }
}
