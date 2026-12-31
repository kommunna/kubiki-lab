import {Boundary} from '../rigid/boundary.js';
import {Columns,DISC,POLYGON} from '../core/store.js';
const F=Float64Array,U=Uint32Array;

// Accepted CCD segments followed by the remaining path.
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
  record(b,p,guard){
    for(let n=0;n<b.active;n++){
      const i=b.live[n],t=guard.time[i];
      const x=t?guard.x[i]:b.px[i],y=t?guard.y[i]:b.py[i],a=t?guard.angle[i]:b.pa[i];
      this.segment(i,t,1-t,x,y,a,b.x[i]-x,b.y[i]-y,b.angle[i]-a);
    }
  }
}

// Signed distance and outward normal, in local space. The BVH prunes
// convex pieces using distance to their boxes. No raster approximation.
export class Surface {
  boundary=new Boundary();
  distance(s,i,x,y){
    const b=s.rigid,r=b.r[i],h=b.halfY[i];
    if(b.shape[i]===POLYGON){
      const surface=this.boundary;
      this.gap=surface.sample(s.shapes[b.geometry[i]].root,x,y);
      this.nx=surface.nx;this.ny=surface.ny;
      return this.gap;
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
