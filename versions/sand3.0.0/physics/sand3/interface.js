import {Columns} from '../core/store.js';
const U=Uint32Array,F=Float64Array,EMPTY=-2147483648;

// Persistent fine bins for ballistic and interface contacts. Interior
// particles remain addressable from the surface, but never start a query.
export class Interface extends Columns {
  constructor(){
    super({a:U,b:U,reach:F,share:Float32Array,bond:Float32Array});
    this.head=new U(0);
  }
  setup(e,p){
    this.inv=1/(2.4*e.radius+.055);
    this.width=Math.ceil(e.w*this.inv)+4;
    const size=this.width*(Math.ceil(e.h*this.inv)+4);
    if(this.head.length<size)this.head=new U(size);else this.head.fill(0);
    p.bin.fill(0);
    for(let i=1;i<=e.size;i++)if(e.q.sleep[i])this.index(i,p);
  }
  index(i,p){
    const c=2+Math.floor(p.x[i]*this.inv)+(2+Math.floor(p.y[i]*this.inv))*this.width;
    const old=p.bin[i];
    if(old===c)return;
    const {link,back}=p;
    if(old){
      const a=back[i],b=link[i];
      if(a)link[a]=b;else this.head[old]=b;
      if(b)back[b]=a;
    }
    const a=this.head[c];
    if(a)back[a]=i;
    back[i]=0;link[i]=a;this.head[c]=i;p.bin[i]=c;
  }
  collect(e,p,solver){
    const g=e.s.sand,q=e.q,{sleep,visited}=q;
    const {x,y,degree,link}=p,{r,weight,bond}=g;
    const W=this.width,skin=.4*e.radius;
    let n=0,checks=0;
    this.reserve(3*e.awakeCount+1);
    for(let t=0;t<e.awakeCount;t++){
      const i=e.awake[t];
      if(p.bulk[i])continue;
      visited[i]=1;
      const c=p.bin[i],xx=x[i],yy=y[i],a=i-1;
      for(let row=c-W;row<=c+W;row+=W){
        for(let k=row-1;k<=row+1;k++)for(let j=this.head[k];j;j=link[j]){
          if(visited[j])continue;
          const b=j-1,dx=xx-x[j],dy=yy-y[j],span=r[a]+r[b],d=dx*dx+dy*dy;
          checks++;
          if(d>(span+skin)**2)continue;
          if(sleep[j]&&d<(span+.01)**2){
            const strike=-e.dt*(dx*g.vx[a]+dy*g.vy[a]);
            const ox=g.x[a]-g.x[b],oy=g.y[a]-g.y[b];
            const imposed=ox*(ox-dx)+oy*(oy-dy)-Math.max(0,-oy*e.gravity*e.dt**2);
            if(ox*ox+oy*oy<(span-.12)**2||strike>.18*span||imposed>.12*span){
              e.awaken(j);
              p.bulk[j]=0;p.degree[j]=0;
              p.px[j]=x[j];p.py[j]=y[j];
              p.rim[solver.rim++]=j;
            }
          }
          if(d<(span+.055)**2){degree[i]++;if(!sleep[j])degree[j]++}
          if(n>=this.capacity)this.reserve(n+1);
          this.a[n]=i;this.b[n]=j;this.reach[n]=span;
          this.share[n]=weight[b]/(weight[a]+weight[b]);
          const strength=this.bond[n]=Math.min(bond[a],bond[b]);
          if(strength&&d<(1.08*span)**2)solver.bridged++;
          n++;
        }
      }
    }
    e.checks+=checks;e.candidates+=n;
    solver.count=n;
  }
  resolve(e,p,solver){
    const {x,y,px,py}=p,{sleep}=e.q;
    const {a,b,reach,share,bond}=this,n=solver.count;
    const {normal,anchor,sides,flank,quiet}=e.state;
    const sweeps=solver.compressed?4:3;
    for(let pass=0;pass<sweeps;pass++){
      let residual=0;
      const dir=pass&1?-1:1;
      for(let k=dir>0?0:n-1;k>=0&&k<n;k+=dir){
        const i=a[k],j=b[k],r=reach[k];
        let dx=x[i]-x[j],dy=y[i]-y[j],d=dx*dx+dy*dy;
        const wet=bond[k];
        if(d>=r*r&&(!wet||pass||d>1.1664*r*r))continue;
        if(d<1e-14){dx=(i+j)&1?1e-7:-1e-7;dy=0;d=1e-14}
        const inv=1/Math.sqrt(d),gap=r*inv-1;
        const nx=dx,ny=dy;
        const shear=((px[i]-px[j])*ny-(py[i]-py[j])*nx)/d;
        // Wet bridges resist both opening and slip. Their work is local
        // to touching grains; a dry interface never pulls its neighbours.
        const push=gap>0?gap*.96:gap*wet*.38;
        const limit=(.18+.44*wet)*Math.max(0,gap)+(pass?0:wet*.035);
        const slip=Math.max(-limit,Math.min(limit,shear));
        const u=nx*push+ny*slip,v=ny*push-nx*slip;
        const w=sleep[j]?1:Math.max(.05,Math.min(.95,share[k]-.27*ny));
        x[i]+=w*u;y[i]+=w*v;
        x[j]-=(1-w)*u;y[j]-=(1-w)*v;
        if(gap>residual)residual=gap;
      }
      solver.obstacles.project(e,p,solver.rim);
      e.relax.passes++;
      if(residual<.003&&pass)break;
    }
    // Only confirmed contacts in the final pose can carry a sleeping
    // branch or an external load into the next physics step.
    for(let k=0;k<n;k++){
      const i=a[k],j=b[k],dx=x[i]-x[j],dy=y[i]-y[j],s=reach[k];
      const d=dx*dx+dy*dy;
      if(d>(s+.055)**2)continue;
      if(d<(s-.1)**2){
        p.drift[i]=p.drift[j]=s;
        if(quiet[i]>10&&!sleep[i])quiet[i]=10;
        if(quiet[j]>10&&!sleep[j])quiet[j]=10;
      }
      if(Math.abs(dx)>.42*s){
        flank[i]|=dx<0?1:2;flank[j]|=dx<0?2:1;
      }
      const top=dy<0?i:j,base=dy<0?j:i,ny=Math.abs(dy)/s;
      if(ny<.33||sleep[top])continue;
      const old=anchor[top];
      if((old===EMPTY||old>=0)&&
        ny+(sleep[base]?.34:0)>normal[top]+(old>0&&sleep[old]?.34:0)){
        anchor[top]=base;normal[top]=ny;
      }
      sides[top]|=x[top]<x[base]-.01?1:x[top]>x[base]+.01?2:3;
      if(sleep[base])e.slopes.sample(base);
    }
  }
}
