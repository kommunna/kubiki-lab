import {Columns,DISC,POLYGON} from '../core/store.js';
const F=Float64Array,U=Uint32Array;

// A rigid island may advance in several pieces or roll back. Keep the
// accepted segments in chronological order, including angular motion.
export class Trace extends Columns {
  constructor(){
    super({next:U,x:F,y:F,a:F,dx:F,dy:F,da:F,t:F,h:F});
    this.body=new Columns({first:U,last:U});
  }
  begin(b){
    this.body.reserve(b.size);this.body.first.fill(0,0,b.size);
    this.size=0;
  }
  segment(i,t,h,x,y,a,dx,dy,da){
    if(h<=0)return;
    const k=++this.size,v=this.body;
    if(k>=this.capacity)this.reserve(k+1);
    if(v.first[i])this.next[v.last[i]]=k;else v.first[i]=k;
    v.last[i]=k;this.next[k]=0;
    this.t[k]=t;this.h[k]=h;this.x[k]=x;this.y[k]=y;this.a[k]=a;
    this.dx[k]=dx;this.dy[k]=dy;this.da[k]=da;
  }
  record(b,p,guard=null){
    const v=this.body;
    for(let i=0;i<b.size;i++){
      if(!p.h[i]||p.lag[i])continue;
      if(guard&&guard.time[i]>0){
        const x=guard.x[i],y=guard.y[i],a=guard.angle[i],t=guard.time[i];
        this.segment(i,t,1-t,x,y,a,b.x[i]-x,b.y[i]-y,b.angle[i]-a);
        continue;
      }
      if(p.cold[i])v.first[i]=0;
      // Surface.cast already treats an empty trace as a stationary body.
      // Keep every segment for split clocks: a late impact may wake it.
      if(b.sleep[i]&&p.h[i]===p.dt)continue;
      const k=++this.size;
      if(k>=this.capacity)this.reserve(k+1);
      if(v.first[i])this.next[v.last[i]]=k;else v.first[i]=k;
      v.last[i]=k;this.next[k]=0;
      this.x[k]=p.x[i];this.y[k]=p.y[i];this.a[k]=p.angle[i];
      if(p.left[i]!==p.dt){
        this.x[k]=b.px[i];this.y[k]=b.py[i];this.a[k]=b.pa[i];
      }
      this.dx[k]=b.x[i]-this.x[k];this.dy[k]=b.y[i]-this.y[k];this.da[k]=b.angle[i]-this.a[k];
      this.t[k]=1-p.left[i]/p.dt;this.h[k]=p.h[i]/p.dt;
    }
  }
}

// Signed distance and outward normal, in local space. The BVH prunes
// convex pieces using distance to their boxes. No raster approximation.
export class Surface {
  visit(n,x,y){
    const u=Math.max(n.l-x,0,x-n.h),v=Math.max(n.t-y,0,y-n.d);
    if(u*u+v*v>Math.max(0,this.gap)**2)return;
    const p=n.part;
    if(!p){this.visit(n.left,x,y);this.visit(n.right,x,y);return}
    let best=Infinity,dx=0,dy=0,inside=true,nx=0,ny=0;
    for(let i=0,j=p.length-2;i<p.length;j=i,i+=2){
      const a=p[i]-p[j],b=p[i+1]-p[j+1],rx=x-p[j],ry=y-p[j+1];
      if(a*ry-b*rx<0)inside=false;
      const t=Math.max(0,Math.min(1,(rx*a+ry*b)/(a*a+b*b)));
      const fx=rx-a*t,fy=ry-b*t,d=fx*fx+fy*fy;
      if(d<best){best=d;dx=fx;dy=fy;nx=b;ny=-a}
    }
    const gap=Math.sqrt(best)*(inside?-1:1);
    if(gap<this.gap){
      this.gap=gap;
      if(best>1e-20){this.nx=dx/gap;this.ny=dy/gap}
      else{const len=Math.hypot(nx,ny);this.nx=nx/len;this.ny=ny/len}
    }
  }
  distance(s,i,x,y){
    const b=s.rigid,r=b.r[i],h=b.halfY[i];
    if(b.shape[i]===POLYGON){
      this.gap=Infinity;this.visit(s.shapes[b.geometry[i]].root,x,y);return this.gap;
    }
    if(b.shape[i]===DISC){
      const l=Math.sqrt(x*x+y*y);
      this.nx=l?x/l:1;this.ny=l?y/l:0;return l-r;
    }
    const a=Math.abs(x)-r,d=Math.abs(y)-h,sx=x<0?-1:1,sy=y<0?-1:1;
    if(a>0&&d>0){
      const len=Math.sqrt(a*a+d*d);this.nx=sx*a/len;this.ny=sy*d/len;return len;
    }
    this.nx=a>d?sx:0;this.ny=a>d?0:sy;return Math.max(a,d);
  }
  // Conservative advancement. For concave outlines use a global Lipschitz
  // bound: the nearest piece can change during the sweep.
  cast(s,i,path,x,y,dx,dy,r){
    const b=s.rigid;
    let k=path.body.first[i];
    do{
      const t=k?path.t[k]:0,h=k?path.h[k]:1;
      const u=x+t*dx-(k?path.x[k]:b.x[i]),v=y+t*dy-(k?path.y[k]:b.y[i]);
      const du=h*dx-(k?path.dx[k]:0),dv=h*dy-(k?path.dy[k]:0);
      const a=k?path.a[k]:b.angle[i],da=k?path.da[k]:0;
      const turn=b.shape[i]===DISC?0:Math.abs(da)*b.radius[i];
      let f=0;
      for(;;){
        const c=Math.cos(a+da*f),sn=Math.sin(a+da*f);
        const wx=u+du*f,wy=v+dv*f;
        const gx=c*wx+sn*wy,gy=c*wy-sn*wx;
        const gap=this.distance(s,i,gx,gy)-r;
        const nx=c*this.nx-sn*this.ny,ny=c*this.ny+sn*this.nx;
        if(gap<=1e-6){
          const ca=b.cos[i],sa=b.sin[i];
          // Follow the hit feature to the end of the accepted rigid step.
          this.x=ca*this.nx-sa*this.ny;this.y=sa*this.nx+ca*this.ny;
          const ax=gx-(r+gap)*this.nx,ay=gy-(r+gap)*this.ny;
          this.rx=ca*ax-sa*ay;this.ry=sa*ax+ca*ay;
          this.depth=r+(this.rx+b.x[i]-x)*this.x+(this.ry+b.y[i]-y)*this.y;
          this.hit=t+h*f;
          return true;
        }
        const closing=turn+(b.shape[i]===POLYGON?Math.sqrt(du*du+dv*dv):-(du*nx+dv*ny));
        if(closing<=0||gap>(1-f)*closing+1e-10||f>=1)break;
        f=Math.min(1,f+gap/closing);
      }
      k=path.next[k];
    }while(k);
    return false;
  }
}
