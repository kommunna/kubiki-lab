import {Columns,BOX} from '../core/store.js';
import {Obstacles} from '../sand/obstacles.js';
import {Bearings} from '../sand/bearings.js';
import {Field} from './field.js';
import {Interface} from './interface.js';

const F=Float64Array,U=Uint32Array,B=Uint8Array;

// Particle handles, rigid sweeps and the support graph belong to the host.
// All columns below are scratch positions, membership or contact witnesses.
export class Sand3 {
  constructor(){
    this.field=new Field();
    this.obstacles=new Obstacles();
    this.chains=new Bearings();
    this.skin=new Interface();
    this.points=new Columns({x:F,y:F,px:F,py:F,cell:U,next:U,prev:U,sent:U,
      bin:U,link:U,back:U,rim:U,base:U,brace:B,degree:U,bulk:B,drift:F});
    this.invalidate();
  }
  get bytes(){return this.field.bytes+this.points.bytes+this.skin.bytes+this.skin.head.byteLength+this.obstacles.bytes+this.chains.bytes}
  invalidate(){
    this.version=-1;
    this.work=this.count=this.bridged=this.backed=this.findMs=0;
    this.air=this.surface=this.carried=0;
    this.compressed=false;
  }
  park(i,g){
    const p=this.points,f=this.field;
    p.x[i]=g.x[i-1];p.y[i]=g.y[i-1];
    this.skin.index(i,p);
    const k=1+Math.floor(p.x[i]/f.sx)+f.W*(1+Math.floor(p.y[i]/f.sy));
    if(k!==p.cell[i])f.move(p,i,k,g.r[i-1]**2);
  }
  eligible(e,held){
    const b=e.s.rigid;
    this.loaded=false;
    for(let n=0;n<e.nearCount;n++){
      const j=e.proxy.candidates[n];
      if(j!==held&&!b.fixed[j]&&!b.sleep[j])this.loaded=true;
    }
    this.multi=b.size>(held>=0?1:0)||held>=0&&!!b.geometry[held];
    this.count=this.findMs=this.backed=this.bridged=0;
    this.compressed=false;
    return true;
  }
  // The host has already swept the tool, including rotation. A leading
  // face can close a slit at the wall. Let the grain slide to the nearest
  // exposed lip on the same face rather than stacking it inside the box.
  lip(e,i,j,r){
    const b=e.s.rigid,p=this.points,g=e.s.sand;
    if(b.shape[j]!==BOX)return;
    const c=b.cos[j],s=b.sin[j],a=g.x[i-1]+e.q.u[i],d=g.y[i-1]+e.q.v[i];
    const nx=e.state.wallX[i],ny=e.state.wallY[i];
    const side=Math.abs(c*nx+s*ny)>.7;
    const tx=side?-s:c,ty=side?c:s;
    const offset=tx*(a-b.x[j])+ty*(d-b.y[j]),span=(side?b.halfY[j]:b.r[j])+r;
    const x=p.x[i]-b.x[j],y=p.y[i]-b.y[j];
    let best=e.surface.distance(e.s,j,c*x+s*y,c*y-s*x)<r-.001?Infinity:(p.x[i]-a)**2+(p.y[i]-d)**2;
    for(let sign=-1;sign<=1;sign+=2){
      const slide=span*sign-offset;
      if(slide*slide>=best)continue;
      let u=a+slide*tx,v=d+slide*ty;
      // Clip the line along the lip to the world rectangle.
      if(u<r||u>e.w-r){
        if(Math.abs(ty)<1e-6)continue;
        const edge=u<r?r:e.w-r;
        v-=(edge-u)*tx/ty;u=edge;
      }
      if(v<r||v>e.h-r){
        if(Math.abs(tx)<1e-6)continue;
        const edge=v<r?r:e.h-r;
        u-=(edge-v)*ty/tx;v=edge;
      }
      const dist=(u-a)**2+(v-d)**2;
      if(u<r||u>e.w-r||dist>=best)continue;
      if(this.multi){
        let free=true;
        const n=Math.ceil(Math.sqrt(dist)/r);
        for(let l=1;l<=n;l++)if(!this.obstacles.free(e,a+(u-a)*l/n,d+(v-d)*l/n,r,j)){free=false;break}
        if(!free)continue;
      }
      p.x[i]=u;p.y[i]=v;best=dist;
    }
  }
  deposit(e){
    const f=this.field,p=this.points,{q,state:z}=e,g=e.s.sand;
    f.begin(p);
    const invX=1/f.sx,invY=1/f.sy;
    for(let n=0;n<e.awakeCount;n++){
      const i=e.awake[n],a=i-1,r=g.r[a],u=q.u[i],v=q.v[i];
      p.x[i]=Math.max(r,Math.min(e.w-r,g.x[a]+u+z.cx[i]));
      p.y[i]=Math.max(r,Math.min(e.h-r,g.y[a]+v+z.cy[i]));
      const shift=Math.abs(z.cx[i])+Math.abs(z.cy[i]);
      if(shift>r&&e.held>=0&&z.hitBody[i]===e.held+1)this.lip(e,i,e.held,r);
      const k=1+Math.floor(p.x[i]*invX)+f.W*(1+Math.floor(p.y[i]*invY));
      if(k!==p.cell[i])f.move(p,i,k,r*r);
      f.touch(k);
      const m=r*r*g.weight[a];
      f.mass[k]+=m;f.ux[k]+=m*u;f.uy[k]+=m*v;
      f.energy[k]+=m*(u*u+v*v);
      if(z.near[i]||e.bed.pathLoad[i])f.flags[k]|=1;
      if(z.hitBody[i]&&shift>.16*r){this.compressed=true;f.flags[k]|=2}
    }
    f.resolve(e,p,this.obstacles);
  }
  transport(e){
    const f=this.field,p=this.points,{q,state:z}=e,g=e.s.sand;
    const W=f.W,A=f.capacityArea;
    this.carried=0;
    let rim=0;
    for(let n=0;n<e.awakeCount;n++){
      const i=e.awake[n],k=p.cell[i],r=g.r[i-1],j=p.base[i];
      const core=f.core[k]&&f.seen[k]===f.stamp&&e.gravity>0&&!e.s.gravityX;
      // Keep a material witness below a moving grain. If strain builds,
      // return that grain to the contact layer before it loses its footing.
      const supported=j&&p.brace[i]===3&&!q.sleep[j]&&!z.near[j]&&
        f.seen[p.cell[j]]===f.stamp&&f.core[p.cell[j]];
      // A detached but dense band can travel together in flight too.
      // Refresh its unconfirmed contacts sooner than a supported core.
      const moving=!supported&&(q.u[i]**2+q.v[i]**2)>.003;
      if(core&&z.quiet[i]<10&&p.degree[i]>=2&&p.drift[i]<.1*r&&g.weight[i-1]===1&&!g.bond[i-1]&&
         (supported||moving)&&(i+e.completed)%(supported?10:3)!==0){
        const mix=.8;
        const du=(f.vx[k]-q.u[i])*mix,dv=(f.vy[k]-q.v[i])*mix;
        const h=f.pressure[k]*.18*r;
        const dx=h*Math.max(-1,Math.min(1,(f.area[k-1]-f.area[k+1])/A));
        const dy=h*Math.max(-1,Math.min(1,(f.area[k-W]-f.area[k+W])/A));
        p.x[i]+=du+dx;p.y[i]+=dv+dy;
        q.u[i]+=du;q.v[i]+=dv;
        p.drift[i]+=Math.abs(dx)+Math.abs(dy)+Math.abs(du)+Math.abs(dv);
        p.bulk[i]=supported?1:2;this.carried++;
      }else{
        p.bulk[i]=0;p.drift[i]=0;p.degree[i]=0;
      }
      const x=p.x[i],y=p.y[i];
      p.px[i]=x-q.u[i];p.py[i]=y-q.v[i];
      if(x<3*r||y<3*r||x>e.w-3*r||y>e.h-3*r||this.obstacles.head(x,y))p.rim[rim++]=i;
      this.skin.index(i,p);
    }
    this.rim=rim;
  }
  finish(e){
    const {q,state:z}=e,g=e.s.sand,p=this.points;
    const friction=.57*Math.abs(e.gravity)*e.dt*e.dt;
    this.air=0;
    for(let n=0;n<e.awakeCount;n++){
      const i=e.awake[n],a=i-1,r=g.r[a],x=p.x[i],y=p.y[i];
      const u=q.u[i],v=q.v[i];
      let vx=x-p.px[i],vy=y-p.py[i];
      if(p.bulk[i]===1){
        const j=p.base[i],rr=r+g.r[j-1],dx=x-p.x[j],dy=p.y[j]-y;
        if(dy>.33*rr&&dx*dx+dy*dy<=(rr+.045)**2){
          z.anchor[i]=j;z.flank[i]=z.sides[i]=3;z.normal[i]=dy/rr;
        }else p.drift[i]=r;
        p.drift[i]+=Math.abs(vx-u)+Math.abs(vy-v);
        q.mode[i]=3;
      }else if(p.bulk[i]){
        p.drift[i]+=Math.abs(vx-u)+Math.abs(vy-v);
        q.mode[i]=3;
      }else if(p.degree[i]||z.near[i])q.mode[i]=2;
      else this.air++;
      // Pressure transport already updated the position reference. Keep
      // the actual impact impulse, never turn residual penetration into lift.
      const speed2=vx*vx+vy*vy,budget=u*u+v*v;
      if(speed2>budget&&speed2>1e-16){
        const scale=Math.sqrt(budget/speed2);vx*=scale;vy*=scale;
      }
      if(z.anchor[i]!==-2147483648&&e.gravity>0){
        if(vy>0&&vy<.16)vy=0;
        if(p.degree[i]>=3&&vx*vx+vy*vy<.0064){vx*=.55;vy*=.55}
        const shear=(.26+.36*(1-q.flow[i]))*Math.max(0,v-vy);
        vx-=Math.max(-shear,Math.min(shear,vx));
        if(p.degree[i]>=3&&z.flank[i]===3&&z.normal[i]>.57)z.sides[i]=3;
      }
      if(y>=e.h-r-.01){
        z.anchor[i]=0;vy=Math.min(0,vy);
        vx-=Math.max(-friction,Math.min(friction,vx));
      }
      if(y<=r||g.y[a]+v<=r){
        const drag=.57*Math.max(0,-v);
        vx-=Math.max(-drag,Math.min(drag,vx));vy=Math.max(0,vy);
      }
      if(x<=r||g.x[a]+u<=r||x>=e.w-r||g.x[a]+u>=e.w-r){
        const sign=x<e.w*.5?1:-1,drag=.57*Math.max(0,-sign*u);
        vy-=Math.max(-drag,Math.min(drag,vy));
        if(vx*sign<0)vx=0;
      }
      q.u[i]=vx;q.v[i]=vy;
      z.cx[i]=x-g.x[a]-vx;z.cy[i]=y-g.y[a]-vy;
    }
    this.surface=e.awakeCount-this.air-this.carried;
  }
  solve(e,rt){
    const p=this.points;
    if(this.version!==e.version||this.size!==e.size){
      p.reserve(e.size+1);
      p.degree.fill(0);p.bulk.fill(0);p.drift.fill(0);
      this.field.setup(e,p);this.skin.setup(e,p);
      this.version=e.version;this.size=e.size;
    }
    this.air=this.surface=this.carried=0;
    if(!e.awakeCount){this.field.n=this.field.flux=this.field.moving=0;return}
    const start=rt.frame.detail?rt.time():0;
    this.obstacles.begin(e);
    this.deposit(e);
    this.transport(e);
    this.skin.collect(e,p,this);
    if(rt.frame.detail)this.findMs=rt.time()-start;
    this.skin.resolve(e,p,this);
    this.finish(e);
    if(rt.frame.detail)rt.frame.relaxIterations+=e.relax.passes;
  }
}
