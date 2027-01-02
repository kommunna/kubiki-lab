import {Batch} from '../sand/dense.js';
import {Columns} from '../core/store.js';
import {Field} from './field.js';
import {Interface} from './interface.js';

// A shared pressure router and contact backend, with Sand 3's own
// cell transfer, bearing response and incremental contact layer.
export class Sand3 extends Batch {
  constructor(){
    super(new Field());
    this.field=this.packets;
    this.hybrid.choice='auto';
    this.skin=new Interface();
    this.links=new Columns({bin:Uint32Array,link:Uint32Array,back:Uint32Array});
    this.invalidate();
  }
  get bytes(){return super.bytes+this.links.bytes+this.skin.bytes+this.skin.head.byteLength}
  invalidate(){
    this.local=false;this.version=-1;this.previousSize=0;
    this.field.sequence=-1;
    this.air=this.surface=this.carried=0;
    this.count=this.findMs=this.work=0;
    this.compressed=false;
  }
  park(i,g){
    if(!this.local)return;
    const p=this.points;
    p.x[i]=g.x[i-1];p.y[i]=g.y[i-1];
    this.skin.index(i,p);
  }
  eligible(e,held){
    this.field.reset();
    this.special=this.routes=this.tests=0;
    this.tool=held;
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

  solve(e,rt){
    const g=e.s.sand,p=this.points;
    const sparse=e.awakeCount<g.size*(this.local ? .32 : .21);
    // Keep an incremental skin for quiescent beds. A swept compression
    // must reserve space before contact projection, even for one blade.
    let pressure=false;
    if(sparse&&e.nearCount){
      const z=e.state;
      for(let n=0;n<e.awakeCount;n++){
        const i=e.awake[n];
        if(z.hitBody[i]&&Math.abs(z.cx[i])+Math.abs(z.cy[i])>.15*g.r[i-1]){
          pressure=true;break;
        }
      }
    }
    if(!sparse||pressure){
      this.local=false;
      super.solve(e,rt);
      return;
    }
    this.field.n=this.field.flux=this.carried=this.air=this.surface=0;
    this.kernel.calls=this.kernel.vectors=this.kernel.rows=0;
    this.kernel.label='JS';
    if(!e.awakeCount)return;
    const t=rt.frame.detail?rt.time():0;
    if(!this.local||this.version!==e.version||this.size!==g.size){
      this.previousSize=0;this.version=e.version;this.size=g.size;
      p.reserve(g.size+1);
      this.links.reserve(g.size+1);
      p.link=this.links.link;p.bin=this.links.bin;p.back=this.links.back;
      for(let i=1;i<=g.size;i++){
        p.x[i]=g.x[i-1];p.y[i]=g.y[i-1];
      }
      this.skin.setup(e,p);this.local=true;
    }
    const {q,state:z}=e;
    this.obstacles.begin(e);
    let rim=0;
    for(let n=0;n<e.awakeCount;n++){
      const i=e.awake[n],a=i-1,r=g.r[a];
      const x=p.x[i]=Math.max(r,Math.min(e.w-r,g.x[a]+q.u[i]+z.cx[i]));
      const y=p.y[i]=Math.max(r,Math.min(e.h-r,g.y[a]+q.v[i]+z.cy[i]));
      p.px[i]=x-q.u[i];p.py[i]=y-q.v[i];p.degree[i]=0;
      if(x<3*r||y<3*r||x>e.w-3*r||y>e.h-3*r||this.obstacles.head(x,y))p.rim[rim++]=i;
      this.skin.index(i,p);
    }
    this.rim=rim;
    this.skin.collect(e,p,this);
    if(rt.frame.detail)this.findMs=rt.time()-t;
    this.skin.resolve(e,p,this);
    this.commit(e);
    if(rt.frame.detail)rt.frame.relaxIterations+=e.relax.passes;
  }
  commit(e){
    this.carried=this.field.carried;
    const core=this.carried?this.field.rows:null;
    const {q,state:z}=e,g=e.s.sand,p=this.points;
    const friction=.57*Math.abs(e.gravity)*e.dt*e.dt;
    this.air=0;
    for(let n=0;n<e.awakeCount;n++){
      const i=e.awake[n],a=i-1,r=g.r[a],x=p.x[i],y=p.y[i];
      const u=q.u[i],v=q.v[i];
      let vx=x-p.px[i],vy=y-p.py[i];
      if(core&&core.group[i]){
        const j=p.base[i];
        if(j){
          const rr=r+g.r[j-1],dx=x-p.x[j],dy=p.y[j]-y;
          if(dy>.33*rr&&dx*dx+dy*dy<=(rr+.045)**2){
            this.chord(e,i,j,dx,-dy,rr);
            if(core.group[j]===core.group[i])z.flank[i]|=p.brace[i];
          }else core.drift[i]=r;
        }
        core.drift[i]+=Math.abs(vx-u)+Math.abs(vy-v);
        q.mode[i]=3;
      }else if(p.degree[i]||z.near[i])q.mode[i]=2;
      else this.air++;
      // Pressure transport already updated the position reference. Keep
      // the actual impact impulse, never turn residual penetration into lift.
      const speed2=vx*vx+vy*vy,budget=u*u+v*v;
      if(speed2>budget&&speed2>1e-16){
        const scale=Math.sqrt(budget/speed2);vx*=scale;vy*=scale;
      }
      if(p.degree[i]>=3&&vy<Math.min(0,v))vy+=.65*(Math.min(0,v)-vy);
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
}
