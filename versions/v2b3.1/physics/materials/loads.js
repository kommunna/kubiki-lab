import {Columns} from '../core/store.js';
import {Boundary} from '../rigid/boundary.js';
import {profiles} from './profiles.js';
const F=Float64Array,U=Uint32Array;

// One resultant per body per tick. Keep the strongest opposing reaction
// for slow crushing/bending. Rows are consumed before any slot moves.
export class Loads extends Columns {
  boundary=new Boundary();
  constructor(){
    super({list:U,stamp:U,power:F,x:F,y:F,nx:F,ny:F,back:F,bx:F,by:F,source:U,other:F,collision:F,press:F,patch:F});
    this.epoch=0;this.count=0;
  }
  begin(b,dt){
    this.count=this.samples=this.impacts=this.ccd=0;
    this.b=b;this.hz=1/dt;
    this.epoch=(this.epoch+1)>>>0;
    if(!this.epoch){this.epoch=1;this.stamp.fill(0);}
    this.reserve(b.size);
  }
  // The same impulse lanes as sand. Warm start once, then add only
  // signed changes, including impulses the cache discards on hard hits.
  contacts(m,c){
    const b=this.b,dt=this.hz,h=m.rows;
    const all=this.store.reactive===b.size;
    for(let k=0;k<c.size;k++){
      const i=c.i[k],j=c.j[k];
      if(c.grain[k]||!all&&!profiles[b.material[i]]&&(j<0||!profiles[b.material[j]]))continue;
      this.samples++;
      const forced=m.control[i]||j>=0&&m.control[j];
      if(!forced&&m.balanced[i]&&(j<0||m.balanced[j]))continue;
      const closing=(b.vx[i]-(j<0?0:b.vx[j]))*c.x[k]+(b.vy[i]-(j<0?0:b.vy[j]))*c.y[k]+
        b.spin[i]*c.armA[k]-(j<0?0:b.spin[j]*c.armB[k]);
      // Early out for balancing reactions, including warm stack loads.
      // impact <= closing. A row failing both bounds could never
      // survive the final filter, even with arbitrarily large impulses.
      if(!forced&&closing<108&&c.sep[k]>-.08-55/dt)continue;
      const n=h.normal[k];
      const tangent=h.tangent[k];
      const effective=m.im[i]+m.ii[i]*c.armA[k]**2+
        (j<0?0:m.im[j]+m.ii[j]*c.armB[k]**2);
      const reaction=(Math.max(0,n)+.18*Math.abs(tangent))*dt;
      const impact=Math.max(0,Math.min(closing,reaction*effective));
      const pressure=Math.max(0,-c.sep[k]-.08)*dt;
      if(!forced&&impact<108&&pressure<55)continue;
      if(!effective)continue;
      this.impacts++;
      const x=c.x[k],y=c.y[k];
      if(all||profiles[b.material[i]])this.face(i,c.ax[k],c.ay[k],-x,-y,impact,pressure,reaction,m.im[i],effective,forced,j);
      if(j>=0&&(all||profiles[b.material[j]]))this.face(j,c.bx[k],c.by[k],x,y,impact,pressure,reaction,m.im[j],effective,forced,i);
    }
  }
  face(i,u,v,x,y,impact,depth,impulse,inv,total,forced,j){
    const dose=impact*(.45+.7*Math.sqrt(inv/total));
    const crush=depth*(forced?1.6:1)+Math.min(impulse*inv,depth*2+30);
    this.offer(i,u,v,x,y,Math.max(dose,crush),dose>=crush?1:2,j,dose);
  }
  joint(m,i){
    const b=this.b;
    if(!profiles[b.material[i]]||!m.loaded[i]&&!m.total[i])return;
    const dx=m.ux[i]-m.baseX[i],dy=m.uy[i]-m.baseY[i],len=Math.hypot(dx,dy);
    if(len<.2)return;
    const c=b.cos[i],s=b.sin[i],x=m.ax[i],y=m.ay[i];
    const nx=dx/len,ny=dy/len;
    this.offer(i,c*x-s*y,c*y+s*x,nx,ny,len*this.hz,3);
  }
  // Called only for an accepted sweep, after earliest-hit arbitration.
  swept(i,j,x,y,a,z,speed,depth,wx,wy){
    const b=this.b;
    if(!profiles[b.material[i]]&&!profiles[b.material[j]])return;
    this.ccd++;
    const spin=Math.abs(wx)*b.radius[i]+Math.abs(wy)*b.radius[j];
    // Positional projection of an existing overlap isn't an impact.
    const drive=speed+.45*spin;
    if(drive<60)return;
    if(profiles[b.material[i]])this.support(i,j,-x,-y,drive*(.35+.9*a),speed);
    if(profiles[b.material[j]])this.support(j,i,x,y,drive*(.35+.9*z),speed);
  }
  support(i,j,nx,ny,power,speed=0){
    const b=this.b,c=b.cos[i],s=b.sin[i],g=this.store.shapes[b.geometry[i]];
    const x=-nx*c-ny*s,y=nx*s-ny*c;
    let u,v;
    if(g){
      // Resolve the nearest real surface after the sweep, never
      // scan a complex polygon inside CCD.
      const guard=this.store.resolver.guard;
      const dx=j<0?-nx*b.radius[i]:guard.x[j]-guard.x[i];
      const dy=j<0?-ny*b.radius[i]:guard.y[j]-guard.y[i];
      this.offer(i,dx,dy,nx,ny,power,4,j,Math.min(speed,power));
      return;
    }else if(b.shape[i]===2){u=x*b.r[i];v=y*b.r[i]}
    else{
      const dx=j<0?0:b.x[j]-b.x[i],dy=j<0?0:b.y[j]-b.y[i];
      u=Math.abs(x)<1e-6?Math.max(-b.r[i],Math.min(b.r[i],dx*c+dy*s)):Math.sign(x)*b.r[i];
      v=Math.abs(y)<1e-6?Math.max(-b.halfY[i],Math.min(b.halfY[i],dy*c-dx*s)):Math.sign(y)*b.halfY[i];
    }
    this.offer(i,c*u-s*v,s*u+c*v,nx,ny,power,4,j,Math.min(speed,power));
  }
  offer(i,u,v,x,y,power,source,j=-1,dose=0){
    if(!(power>=12))return;
    if(this.stamp[i]!==this.epoch){
      this.stamp[i]=this.epoch;this.list[this.count++]=i;this.power[i]=this.back[i]=this.collision[i]=this.press[i]=this.patch[i]=0;
    }
    // Only the confirmed kinetic component of an object-object blow
    // may consume a tiny chip. Walls and projection depth never qualify.
    if(j>=0&&dose>this.collision[i])this.collision[i]=dose;
    if(this.power[i]){
      const opposed=x*this.nx[i]+y*this.ny[i]<-.33;
      // Resolve the bending couple at the handle. Otherwise the
      // dominant end of the bar alternates between support corners.
      if(power<=this.power[i]||this.source[i]===3&&opposed&&source!==5){
        if(opposed&&power>this.back[i]){this.back[i]=power;this.bx[i]=u;this.by[i]=v}
        return;
      }
      if(opposed){this.back[i]=this.power[i];this.bx[i]=this.x[i];this.by[i]=this.y[i]}
      else if(x*this.nx[i]+y*this.ny[i]<.33)this.back[i]=0;
    }
    this.x[i]=u;this.y[i]=v;this.nx[i]=x;this.ny[i]=y;this.power[i]=power;this.source[i]=source;
    this.other[i]=j>=0?this.store.slots.id[this.b.slot[j]]:0;
  }
  // An anchored pressure path already has two opposing reactions.
  // This is the net solved normal impulse, not the wall penetration
  // heuristic. Keep a single resultant and preserve real impacts.
  pinch(i,j,x,y,tx,ty,force,width){
    const b=this.b;
    if(!profiles[b.material[i]]||force<12)return;
    if(this.stamp[i]!==this.epoch)this.offer(i,tx,ty,x,y,force,2,j);
    if(this.press[i]>=force)return;
    this.press[i]=force;this.patch[i]=width;
    if((this.source[i]===1||this.source[i]===4)&&this.power[i]>force)return;
    const c=b.cos[i],s=b.sin[i];
    const radius=b.shape[i]===2?b.r[i]:Math.abs(c*x+s*y)*b.r[i]+Math.abs(c*y-s*x)*b.halfY[i];
    this.x[i]=tx-x*radius;this.y[i]=ty-y*radius;
    this.bx[i]=tx+x*radius;this.by[i]=ty+y*radius;
    this.nx[i]=x;this.ny[i]=y;this.power[i]=this.back[i]=force;
    this.source[i]=2;this.other[i]=this.store.slots.id[b.slot[j]];
  }
  local(i,h){
    const b=this.b,c=b.cos[i],s=b.sin[i],nx=this.nx[i],ny=this.ny[i];
    const u=this.x[i],v=this.y[i];
    h.x=c*u+s*v;h.y=c*v-s*u;h.nx=c*nx+s*ny;h.ny=c*ny-s*nx;
    if(this.source[i]===4&&b.geometry[i]){
      this.boundary.sample(this.store.shapes[b.geometry[i]].root,h.x,h.y);
      h.x=this.boundary.x;h.y=this.boundary.y;
    }
    h.power=this.power[i];h.source=this.source[i];h.pressure=this.back[i];
    h.tension=this.back[i]>0&&(u-this.bx[i])*nx+(v-this.by[i])*ny>0;
    const lever=this.back[i]?(u-this.bx[i])*ny-(v-this.by[i])*nx:u*ny-v*nx;
    h.bend=Math.min(1,Math.abs(lever)/b.radius[i]);
    return h;
  }
}
