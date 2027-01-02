import {DISC,POLYGON} from '../core/store.js';
import {wake} from './sleep.js';

import {contains} from './contour.js';
function solid(g,x,y){
  if(!contains(g.points,x,y))return false;
  for(let n=1;n<g.rings.length;n++)if(contains(g.rings[n],x,y))return false;
  return true;
}
export class Grip {
  // Reserve the entire pointer state before any press. Numeric samples
  // are set by hold/move, never taken from a previous gesture.
  rt;s;handle;overridden;route;manual;final;angle;u;v;x;y;lastX;lastY;

  from;startY;
  constructor(){this.massInv=0;this.serial=0;this.id='input';this.free=true;this.selection=new Set();this.group=[]}
  reset(rt){this.clear();this.selection.clear();this.rt=rt;this.s=rt.store;this.overridden=false}
  clear(){this.group.length=0;this.handle=0;this.manual=false;this.route=null;this.final=false}
  // Matter derives throw velocity from integrated motion. Intermediate
  // pointer samples in the same tick only replace the target.
  move(x,y){this.x=x;this.y=y}
  release(time){
    if(this.handle&&Number.isFinite(time)&&(this.x!==this.lastX||this.y!==this.lastY))this.final=true;
    else this.clear();
  }
  pick(x,y,select=false){
    const s=this.s,b=s.rigid;
    for(let i=b.size-1;i>=0;i--){
      const c=Math.cos(b.angle[i]),t=Math.sin(b.angle[i]),dx=x-b.x[i],dy=y-b.y[i];
      const u=c*dx+t*dy,v=c*dy-t*dx;
      if(Math.abs(u)>b.r[i]||Math.abs(v)>b.halfY[i])continue;
      if(b.shape[i]===DISC&&u*u+v*v>b.r[i]**2)continue;
      if(b.shape[i]===POLYGON&&!solid(s.shapes[b.geometry[i]],u,v))continue;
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
        this.group.push({h,dx:b.x[j]-x,dy:b.y[j]-y,a:b.angle[j]});
      }
      return true;
    }
    this.selection.clear();s.version++;return false;
  }
  hold(i,x,y){
    this.serial++;
    const b=this.s.rigid,k=b.slot[i],a=b.angle[i],dx=x-b.x[i],dy=y-b.y[i];
    this.massInv=b.im[i];
    wake(this.s,k);this.handle=this.s.slots.id[k];this.angle=a;
    this.u=dx*Math.cos(a)+dy*Math.sin(a);this.v=dy*Math.cos(a)-dx*Math.sin(a);
    this.x=this.lastX=x;this.y=this.lastY=y;this.final=false;

  }
  row(){
    const k=this.s.handles.get(this.handle);
    return k?this.s.slots.row[k]:-1;
  }
  command(rt,c,tick){
    if(c.action==='press'&&!this.manual&&!this.overridden){
      const b=this.s.rigid;this.route=c;
      this.from=b.x[c.body];this.startY=b.y[c.body];this.hold(c.body,this.from,this.startY);
    }
    if(c.action==='release'&&!this.manual&&!this.overridden)this.release(tick*1000/60);
    if(c.action==='wave')rt.world.materials.wave();
    if(c.action==='launch'){
      const b=this.s.rigid;wake(this.s,b.slot[c.body]);b.vx[c.body]=c.vx;b.vy[c.body]=c.vy;
    }
  }
  step(rt,tick){
    if(this.route&&!this.manual){
      const c=this.route,u=Math.min(1,(tick-c.tick+1)/c.ticks);

      if(c.offsetX!=null)this.move(this.from+c.offsetX*u,this.startY);
      else this.move(this.from+(c.x-this.from)*u,this.startY+(c.y-this.startY)*u);
    }
    const i=this.row();if(i<0)return;
    this.lastX=this.x;this.lastY=this.y;
  }
}
