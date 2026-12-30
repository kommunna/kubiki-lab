import {Wave} from './wave.js';
import {Bed,slop} from './bed.js';
import {Relax} from './relax.js';
import {bounds} from '../core/motion.js';
import {Columns,BOX} from '../core/store.js';
import {Grid} from '../spatial/grid.js';
import {wake} from '../rigid/solver.js';
import {Trace,Surface} from './surface.js';
import {Pressure,Boundaries} from './pressure.js';
const F=Float64Array,U=Uint32Array,B=Uint8Array;
const pad=.81;

// Index zero is reserved for rigid queries. The other indices are dense
// grain rows + 1. Topology changes invalidate row-based caches.
export class Granular {
  constructor(w,h){
    this.wave=new Wave();this.bed=new Bed();this.relax=new Relax();this.w=w;this.h=h;this.grid=new Grid(w,h);
    this.q=new Columns({l:F,t:F,h:F,d:F,prev:U,next:U,cell:U,head:U,fresh:U,
      u:F,v:F,im:F,sleep:B,dx:F,dy:F});
    this.state=new Columns({quiet:U,support:Int32Array,baseX:F,baseY:F,angle:F,rev:F,cx:F,cy:F,anchor:Int32Array,near:B,base:F,up:U,link:U});
    this.proxy=new Columns({dy:F,l:F,h:F,t:F,d:F,x:F,y:F,a:F,c:F,s:F});
    this.rows=new Uint32Array(Math.ceil(h)+1);this.trace=new Trace();this.surface=new Surface();
    this.late=new Boundaries();this.p=new Pressure();this.old=new Pressure();this.edges=new Boundaries();
    this.supported=new Columns({revision:F,touch:B,previous:B});
    this.reset();
  }
  get bytes(){return this.late.bytes+this.wave.bytes+(this.awake?.byteLength||0)+this.bed.bytes+this.supported.bytes+this.relax.first.byteLength+this.relax.bytes+this.proxy.bytes+this.rows.byteLength+this.state.bytes+this.grid.bytes+this.q.bytes+this.trace.bytes+this.trace.body.bytes+this.p.bytes+this.old.bytes+this.edges.bytes}
  reset(){this.version=-1;this.relax.version=-1;this.active=0;this.supported.revision.fill(0)}
  restart(s){
    this.version=s.grainVersion;this.grid.clear();
    this.bed.share.fill(0);this.bed.below.fill(0);this.state.support.fill(0);
    const q=this.q;
    q.reserve(s.sand.size+1);this.state.reserve(s.sand.size+1);
    q.cell.fill(0);q.sleep.fill(0);this.state.quiet.fill(0);q.head.fill(0);
    this.radius=0;
    for(let i=0;i<s.sand.size;i++)this.radius=Math.max(this.radius,s.sand.r[i]);
    if(!this.awake||this.awake.length<=s.sand.size)this.awake=new U(s.sand.capacity+1);
    this.awakeCount=0;
    this.old.size=this.p.size=0;
  }
  valid(i){
    const q=this.q,k=this.state.support[i],s=this.s,b=s.rigid,g=s.sand;
    if(g.vx[i-1]||g.vy[i-1])return false;
    if(!k)return g.y[i-1]+g.r[i-1]>=this.h-.01;
    if(k>0)return q.sleep[k]&&this.state.baseX[i]===g.x[k-1]&&this.state.baseY[i]===g.y[k-1];
    if(s.slots.layer[-k]!==1)return false;
    const j=s.slots.row[-k];
    return b.revision[j]===this.state.rev[i]&&b.x[j]===this.state.baseX[i]&&b.y[j]===this.state.baseY[i]&&b.angle[j]===this.state.angle[i];
  }
  awaken(i){
    const q=this.q,g=this.s.sand;
    if(q.sleep[i])this.awake[this.awakeCount++]=i;
    q.sleep[i]=this.state.quiet[i]=0;this.state.anchor[i]=-2147483648;
    q.im[i]=1/(Math.PI*g.r[i-1]**2);
  }
  predict(rt,h){
    const q=this.q,g=this.s.sand,grid=this.grid,gravity=rt.world.gravity;
    this.awakeCount=0;this.bottom=0;
    for(let i=1;i<=g.size;i++){
      const a=i-1;
      this.bottom=Math.max(this.bottom,Math.min(this.h-g.r[a],g.y[a]+Math.max(0,g.vy[a]*h)));
      q.fresh[i]=this.state.near[i]=0;this.state.cx[i]=this.state.cy[i]=0;
      if(q.sleep[i]){
        if(this.valid(i))continue;
        this.awaken(i);
      }else this.awake[this.awakeCount++]=i;
      this.state.anchor[i]=-2147483648;
      const x=g.x[a],y=g.y[a],r=g.r[a]+pad;
      const dx=q.dx[i]=q.u[i]=g.vx[a]*h,dy=q.dy[i]=q.v[i]=(g.vy[a]+gravity*h)*h;
      q.im[i]=1/(Math.PI*g.r[a]**2);
      q.l[i]=Math.min(x,x+dx)-r;q.t[i]=Math.min(y,y+dy)-r;
      q.h[i]=Math.max(x,x+dx)+r;q.d[i]=Math.max(y,y+dy)+r;
      const c=grid.cell(q,i);
      if(q.cell[i]!==c){
        if(q.cell[i])grid.unlink(q,i);
        grid.insert(q,i,c);
      }

    }
  }
  grain(i,j){
    const g=this.s.sand,q=this.q;
    const x=g.x[i-1]-g.x[j-1],y=g.y[i-1]-g.y[j-1],r=g.r[i-1]+g.r[j-1];
    const u=q.dx[i]-q.dx[j],v=q.dy[i]-q.dy[j];
    const d=x*x+y*y,approach=-(x*u+y*v),speed=u*u+v*v;
    let nx=x,ny=y,len=Math.sqrt(d),gap=len-r;
    if(gap>pad*2||speed>r*r*.04&&gap>0&&approach>gap*len){
      if(approach<=0)return;
      const disc=approach*approach-speed*(d-r*r);
      if(disc<0)return;
      const t=(d-r*r)/(approach+Math.sqrt(disc));
      if(t>1)return;
      nx=x+t*u;ny=y+t*v;len=r;this.casts++;
    }
    if(!len){nx=1;ny=0}else{nx/=len;ny/=len}
    gap=x*nx+y*ny-r;
    // Do not mistake the gravity predictor of a resting neighbour for
    // impact velocity. Use the actual incoming relative normal velocity.
    if(!this.loaded){
      if(q.sleep[j]&&(approach>len*.025||gap<-.02))this.awaken(j);
    }else if(q.sleep[j]&&(gap<-.013||gap<=approach/len&&
        -(g.vx[i-1]*nx+g.vy[i-1]*ny)*this.dt>.025))this.awaken(j);
    const bed=this.bed;
    if(this.loaded&&gap<0&&Math.abs(ny)>.8){
      const upper=ny<0?i:j,lower=ny<0?j:i;
      if(bed.below[upper]===lower&&bed.share[upper]>0)
        gap=Math.min(0,gap+bed.share[upper]);
    }
    this.p.add(q,i,j,nx,ny,gap,this.old);
  }
  body(i,j,post){
    const s=this.s,g=s.sand,b=s.rigid,q=this.q,z=this.surface;
    const x=g.x[i-1],y=g.y[i-1],r=g.r[i-1];
    const u=post?q.u[i]+this.state.cx[i]:q.dx[i],v=post?q.v[i]+this.state.cy[i]:q.dy[i];
    this.state.near[i]=1;
    if(!z.cast(s,j,this.trace,x,y,u,v,r))return;
    if(z.y>.4&&post){
      // Losing one side of the supporting span is sufficient to let
      // the island tip, even if a contact remains on the other side.
      this.supported.touch[j]|=z.rx<-.01?1:z.rx>.01?2:4;
    }
    if(this.loaded&&this.bed.base[i]-y<.03&&z.y>.48&&
       (b.vy[j]*this.dt>.15*b.halfY[j]||Math.abs(b.vx[j]-b.spin[j]*z.ry)*this.dt<.5)){
      if(!post)return;
      if(q.sleep[i]&&z.depth<.006&&Math.abs(z.depth)<.055)return;
    }
    if(this.loaded&&!post&&b.vy[j]*this.dt>.15*b.halfY[j]&&z.hit>0&&this.bed.base[i]-y<.03&&z.y>0)return;
    if(q.sleep[i]){
      if(z.depth<.001&&!b.vx[j]&&!b.vy[j]&&!b.spin[j])return;
      this.awaken(i);
    }

    if(post){
      let fix=z.depth-u*z.x-v*z.y;
      // The first cast can be occluded by an earlier impact. Resolve
      // glancing impulses against the accepted path, once per rigid sweep.
      if(this.post===2&&this.loaded&&z.y>0&&z.y<.48&&z.hit>0&&fix>0&&
         this.bed.base[i]-y<.03&&this.proxy.dy[j]>.15*b.halfY[j]){
        this.late.add(q,b,i,j,z.x,z.y,z.rx,z.ry,0);
      }
      if(this.loaded&&z.y>.8&&this.bed.span[i]){
        const t=(z.depth-(q.u[i]+this.state.cx[i])*z.x)/z.y+y-this.bed.base[i];
        if(t>0){
          this.bed.share[i]=Math.min(slop,t/this.bed.span[i]);
          // A loaded chain deforms along its supported axis. Project
          // only excess compression along the contact normal.
          const elastic=Math.min(Math.max(0,fix),z.y*this.bed.share[i]*this.bed.span[i]);
          this.state.cy[i]+=elastic/z.y;
          fix-=elastic;
        }
      }
      if(fix>0){
        if(z.x*fix>.1)this.right=true;
        if(z.x*fix<-.1)this.left=true;
        this.state.cx[i]+=z.x*fix;this.state.cy[i]+=z.y*fix;
        if(fix>.001)this.casts++;
      }
      return;
    }
    if(z.hit>0)this.casts++;
    const travel=this.dt*((b.vx[j]-z.ry*b.spin[j])*z.x+(b.vy[j]+z.rx*b.spin[j])*z.y);
    // Speculative gap for a future hit. Existing contacts use the
    // instantaneous surface velocity, including angular momentum.
    const gap=z.hit>0?Math.max(0,travel-z.depth):0;
    this.edges.add(q,b,i,j,z.x,z.y,z.rx,z.ry,gap);
  }
  test(i,j,q){
    if(this.post===3){
      const g=this.s.sand,r=this.rigid,b=this.s.rigid;
      if(q.l[i]>q.h[j]||q.h[i]<q.l[j]||q.t[i]>q.d[j]||q.d[i]<q.t[j])return;
      const z=this.surface;
      if(z.cast(this.s,r,this.trace,g.x[j-1],g.y[j-1],q.dx[j],q.dy[j],g.r[j-1])&&Math.abs(z.x)>.7)
        this.wave.emit(j,z.x*Math.max(0,z.depth-z.x*q.dx[j]-z.y*q.dy[j]));
      return;
    }
    if(this.post===1){
      const s=this.s;
      if(s.slots.layer[j]===1)this.body(this.redirect,s.slots.row[j],true);
      return;
    }
    if(this.post===2){
      if(q.l[i]<=q.h[j]&&q.h[i]>=q.l[j]&&q.t[i]<=q.d[j]&&q.d[i]>=q.t[j])this.body(j,this.rigid,true);
      return;
    }

    this.checks++;
    if(q.l[i]>q.h[j]||q.h[i]<q.l[j]||q.t[i]>q.d[j]||q.d[i]<q.t[j])return;
    this.candidates++;
    this.body(j,this.rigid,false);
  }
  neighbours(i){
    const q=this.q,grid=this.grid,head=grid.head,next=q.next;
    const x=q.l[i],y=q.t[i],u=q.h[i],v=q.d[i];
    let tests=0,pairs=0;
    for(let level=0;level<=grid.top;level++){
      const z=grid.levels[level];if(!z.count)continue;
      const side=z.side,pad=side*.5+1e-9;
      const l=Math.max(0,Math.min(z.x,Math.floor((x-pad)/side)));
      const r=Math.max(0,Math.min(z.x,Math.floor((u+pad)/side)));
      const t=Math.max(0,Math.min(z.y,Math.floor((y-pad)/side)));
      const d=Math.max(0,Math.min(z.y,Math.floor((v+pad)/side)));
      for(let row=t;row<=d;row++){
        const start=z.base+row*z.cols;
        for(let cell=start+l;cell<=start+r;cell++)for(let j=head[cell];j;j=next[j]){
          if(j===i||j<i&&!q.sleep[j])continue;
          tests++;
          if(q.l[j]>u||q.h[j]<x||q.t[j]>v||q.d[j]<y)continue;
          pairs++;this.grain(i,j);
        }
      }
    }
    this.checks+=tests;this.candidates+=pairs;
  }
  search(rt){
    const s=this.s,b=s.rigid,g=s.sand,q=this.q,z=this.proxy,e=this.edges;
    this.checks=this.candidates=this.casts=this.nodes=this.p.size=e.size=0;
    const predicted=this.awakeCount;
    if(this.loaded&&this.awakeCount<g.size){
      this.post=3;this.wave.begin(this);
      for(let j=0;j<b.size;j++){
        if(Math.abs(b.vx[j])*this.dt<=.025)continue;
        this.rigid=j;
        q.l[0]=z.l[j];q.h[0]=z.h[j];q.t[0]=z.t[j];q.d[0]=z.d[j];
        this.grid.query(0,q,this);
      }
      this.wave.run();
    }
    this.post=0;
    if(!this.loaded)this.queryBodies(b,q,z);
    const sparse=this.awakeCount===predicted&&this.awakeCount<g.size/3;
    // Awake rows from predict are already ordered. A newly woken
    // neighbour can have a lower id. Keep canonical pair ownership by
    // scanning the dense form if extra wakes were appended before search.
    for(let k=0;k<(sparse?predicted:g.size);k++){
      const i=sparse?this.awake[k]:k+1;
      if(q.sleep[i])continue;
      this.neighbours(i);
      const x=g.x[i-1],y=g.y[i-1],r=g.r[i-1];
      if(q.l[i]<0)e.add(q,b,i,-1,1,0,0,0,x-r);
      if(q.h[i]>this.w)e.add(q,b,i,-1,-1,0,0,0,this.w-r-x);
      if(q.t[i]<0)e.add(q,b,i,-1,0,1,0,0,y-r);
      if(q.d[i]>this.h)e.add(q,b,i,-1,0,-1,0,0,this.h-r-y);
    }
    if(this.loaded)this.bed.prepare(this);
    if(this.loaded)this.queryBodies(b,q,z);
  }
  queryBodies(b,q,z){
    for(let j=0;j<b.size;j++){
      this.rigid=j;
      q.l[0]=z.l[j];q.h[0]=z.h[j];q.t[0]=z.t[j];q.d[0]=z.d[j];
      this.grid.query(0,q,this);
    }
  }
  // Shock propagation along load-bearing edges. Bin by height instead
  // of sorting the pile. Sweep from floor to surface after symmetric
  // pressure iterations so a tall column cannot collapse in one tick.
  propagate(g){
    const q=this.q,c=this.p,z=this.state,rows=this.rows;
    rows.fill(0);z.up.fill(0,0,g.size+1);
    for(let k=1;k<=c.size;k++){
      const y=c.y[k];if(Math.abs(y)<.48)continue;
      const i=y>0?c.i[k]:c.j[k];
      c.above[k]=z.up[i];z.up[i]=k;
    }
    for(let i=1;i<=g.size;i++){
      const y=Math.floor(g.y[i-1]);
      z.base[i]=q.sleep[i]?0:this.h-g.y[i-1]-g.r[i-1];
      z.link[i]=rows[y];rows[y]=i;
    }
    for(let row=rows.length-1;row>=0;row--){
      for(let i=rows[row];i;i=z.link[i]){
        for(let k=z.up[i];k;k=c.above[k]){
          const sign=c.i[k]===i?1:-1,j=sign>0?c.j[k]:c.i[k];
          if(q.sleep[j])continue;
          const nx=sign*c.x[k],ny=sign*c.y[k];
          const du=q.u[j]-q.u[i],dv=q.v[j]-q.v[i];
          const error=du*nx+dv*ny-c.gap[k];
          z.base[j]=Math.min(z.base[j],z.base[i]+Math.max(0,(c.gap[k]-du*nx)/ny));
          if(error<=.0001||dv<=0)continue;
          const stop=Math.min(error/ny,dv);
          q.v[j]-=stop;
          const shear=Math.min(stop*.62,Math.max(-stop*.62,du));
          q.u[j]-=shear;
        }
      }
    }
  }
  solve(rt,h){
    const s=this.s,b=s.rigid,q=this.q,c=this.p,e=this.edges;
    c.warm(q);
    for(let pass=0;pass<10&&(c.size||e.size);pass++){
      rt.frame.grainIterations++;
      const residual=Math.max(c.project(q,pass&1),e.project(q,b,h));
      if(residual<.0002)break;
    }
    if(this.loaded)this.bed.walk(false);
    else if(c.size||e.size)this.propagate(s.sand);
    for(let k=1;k<=c.size;k++)if(c.n[k]>0){
      const i=c.i[k],j=c.j[k];
      if(c.y[k]<-.33)this.state.anchor[i]=j;
      if(c.y[k]>.33)this.state.anchor[j]=i;
    }
    for(let k=0;k<e.size;k++){
      const j=e.j[k],i=e.i[k];
      if(j>=0){
        if(e.n[k]>0){
          rt.frame.sandBody++;
          if(b.sleep[j])wake(s,b.slot[j]);
        }
        if(e.y[k]<-.33&&b.sleep[j])this.state.anchor[i]=-b.slot[j];
      }else if(e.y[k]===-1)this.state.anchor[i]=0;
    }
  }
  constrain(b,plan,c){if(this.loaded)this.bed.constrain(b,plan,c)}
  recheck(rt,i){
    const g=this.s.sand,q=this.q,r=g.r[i-1],x=g.x[i-1],y=g.y[i-1];
    const u=q.u[i]+this.state.cx[i],v=q.v[i]+this.state.cy[i];
    q.l[0]=Math.min(x,x+u)-r;q.h[0]=Math.max(x,x+u)+r;
    q.t[0]=Math.min(y,y+v)-r;q.d[0]=Math.max(y,y+v)+r;
    this.redirect=i;rt.index.tree.query(0,q,this);
  }
  finish(rt,h){
    const s=this.s,g=s.sand,b=s.rigid,q=this.q,tree=rt.index.tree;
    let active=0;if(this.loaded)this.bed.transmit();
    // Visit actual rigid paths, including bodies redirected by a late
    // island merge. Then propagate residual displacement through the pile.
    const z=rt.index.sweep;
    const sup=this.supported;
    sup.reserve(b.size);sup.touch.fill(0,0,b.size);
    this.late.size=0;this.post=2;this.left=this.right=false;
    for(let j=0;j<b.size;j++){
      const k=b.slot[j];this.rigid=j;
      q.l[0]=z.oldL[k];q.h[0]=z.oldH[k];q.t[0]=z.oldT[k];q.d[0]=z.oldD[k];
      this.grid.query(0,q,this);
    }
    if(this.late.size){
      const late=this.late;
      // Preserve split positions while returning kinetic impulses.
      for(let k=0;k<late.size;k++){
        const i=late.i[k];
        if(this.state.near[i]===2)continue;
        this.state.near[i]=2;
        this.state.cx[i]+=q.u[i];this.state.cy[i]+=q.v[i];
      }
      late.project(q,b,h);
      for(let k=0;k<late.size;k++){
        const i=late.i[k];
        if(this.state.near[i]===2){
          this.state.near[i]=1;
          this.state.cx[i]-=q.u[i];this.state.cy[i]-=q.v[i];
        }
        if(late.n[k]){rt.frame.sandBody++;if(b.sleep[late.j[k]])wake(s,b.slot[late.j[k]])}
      }
    }
    if(this.loaded)this.bed.compact();
    this.post=1;
    if(this.right)this.relax.lateral(this,1);
    if(this.left)this.relax.lateral(this,-1);
    // Resolve redirected paths before the final grain pass. A second
    // projection at commit would move a particle behind its neighbours.
    if(this.loaded&&tree.root){
      for(let k=0;k<this.awakeCount;k++){
        const i=this.awake[k];
        if(Math.abs(q.u[i]+this.state.cx[i]-q.dx[i])>pad||Math.abs(q.v[i]+this.state.cy[i]-q.dy[i])>pad)
          this.recheck(rt,i);
      }
    }
    this.relax.split(this,rt);
    const sparse=this.awakeCount<g.size/3;
    for(let k0=0;k0<(sparse?this.awakeCount:g.size);k0++){
      const i=sparse?this.awake[k0]:k0+1;
      if(q.sleep[i])continue;
      const a=i-1,r=g.r[a],x=g.x[a],y=g.y[a];
      rt.index.dirty.box(q.l[i],q.t[i],q.h[i],q.d[i],2);
      // A neighbouring grain may redirect the path outside its original
      // sweep. Only those paths (or near-surface paths) revisit rigid BVH.
      if(!this.loaded&&tree.root&&(Math.abs(q.u[i]+this.state.cx[i]-q.dx[i])>pad||Math.abs(q.v[i]+this.state.cy[i]-q.dy[i])>pad)){
        this.recheck(rt,i);
      }
      const xx=x+q.u[i]+this.state.cx[i],yy=y+q.v[i]+this.state.cy[i];
      g.x[a]=Math.max(r,Math.min(this.w-r,xx));g.y[a]=Math.max(r,Math.min(this.h-r,yy));
      if(xx<r&&q.u[i]<0||xx>this.w-r&&q.u[i]>0)q.u[i]=0;
      if(yy<r&&q.v[i]<0||yy>this.h-r&&q.v[i]>0)q.v[i]=0;
      if(this.relax.version===this.version&&this.awakeCount<=.75*g.size)this.relax.move(i,g.x[a],g.y[a]);
      g.vx[a]=q.u[i]/h;g.vy[a]=q.v[i]/h;
      const k=this.state.anchor[i];
      if((g.x[a]-x)**2+(g.y[a]-y)**2<.0001&&k!==-2147483648)this.state.quiet[i]++;
      else this.state.quiet[i]=0;
      if(this.state.quiet[i]>=24&&(k>0?q.sleep[k]:k<0||g.y[a]>=this.h-r-.01)){
        this.state.support[i]=k;
        if(k>0){this.state.baseX[i]=g.x[k-1];this.state.baseY[i]=g.y[k-1]}
        if(k<0){
          const j=s.slots.row[-k];this.state.rev[i]=b.revision[j];
          this.state.baseX[i]=b.x[j];this.state.baseY[i]=b.y[j];this.state.angle[i]=b.angle[j];
        }
        q.sleep[i]=1;q.im[i]=g.vx[a]=g.vy[a]=q.u[i]=q.v[i]=q.dx[i]=q.dy[i]=0;
      }else active++;
    }
    if(this.awakeCount>.75*g.size)this.relax.version=-1;
    for(let i=0;i<b.size;i++){
      if((sup.previous[i]&~sup.touch[i])&&sup.revision[i]===b.revision[i]&&b.sleep[i])wake(s,b.slot[i]);
      sup.previous[i]=sup.touch[i];
      sup.revision[i]=sup.touch[i]?b.revision[i]:0;
    }
    const tmp=q.head;q.head=q.fresh;q.fresh=tmp;
    const p=this.old;this.old=this.p;this.p=p;
    this.active=active;s.version++;
  }
  // First predict unconstrained rigid motion. Return sand impulses before
  // rigid CCD starts, so pressure affects the body in this same tick.
  prepare(rt,h){
    const f=rt.frame,s=this.s=rt.store,start=rt.time();this.dt=h;this.gravity=rt.world.gravity;
    if(s.grainVersion!==this.version)this.restart(s);
    const b=s.rigid,z=this.proxy,p=this.trace;
    p.begin(b);z.reserve(b.size);p.reserve(b.size+1);
    for(let i=0;i<b.size;i++){
      const k=i+1;
      p.next[k]=0;p.body.first[i]=k;p.t[k]=0;p.h[k]=1;
      const x=p.x[k]=z.x[i]=b.x[i],y=p.y[k]=z.y[i]=b.y[i],a=p.a[k]=z.a[i]=b.angle[i];
      z.c[i]=b.cos[i];z.s[i]=b.sin[i];
      b.x[i]+=p.dx[k]=b.vx[i]*h;b.y[i]+=z.dy[i]=p.dy[k]=b.vy[i]*h;b.angle[i]+=p.da[k]=b.spin[i]*h;
      b.cos[i]=Math.cos(b.angle[i]);b.sin[i]=Math.sin(b.angle[i]);
      bounds(z,i,b,i,x,y,a);
    }
    this.predict(rt,h);
    // A lateral plough standing on the floor has no supported column
    // underneath. Use free flow until a downward-facing surface can be
    // borne by the sand. Include the full translation over this step.
    const prev=this.loaded;this.loaded=false;
    for(let j=0;j<b.size;j++){
      const c=Math.abs(z.c[j]),t=Math.abs(z.s[j]);
      // Min height of any surface with a downward normal (ny >= .48).
      const edge=b.shape[j]!==BOX? -b.radius[j]:
        c<.48?t*b.r[j]-c*b.halfY[j]:t<.48?c*b.halfY[j]-t*b.r[j]:
        -Math.abs(c*b.halfY[j]-t*b.r[j]);
      const bottom=Math.min(z.y[j],b.y[j])+edge;
      if(bottom-Math.abs(b.spin[j])*h*b.radius[j]<=this.bottom){
        this.loaded=true;break;
      }
    }
    if(!this.loaded&&prev)this.bed.share.fill(0);
    const a=rt.time();this.search(rt);
    for(let i=0;i<b.size;i++){
      b.x[i]=z.x[i];b.y[i]=z.y[i];b.angle[i]=z.a[i];b.cos[i]=z.c[i];b.sin[i]=z.s[i];
    }
    const mid=rt.time();this.solve(rt,h);
    const end=rt.time();
    f.grains+=end-start;f.sandSearch+=mid-start;f.sandSolve+=end-mid;
    f.sandIndex+=a-start;
  }
  step(rt,h){
    const f=rt.frame,start=rt.time(),marks=rt.index.dirty.size;
    this.finish(rt,h);
    f.chunks+=rt.index.dirty.size-marks;
    const delta=rt.time()-start;
    f.grains+=delta;f.sandSolve+=delta;f.sandCCD+=this.casts;
    f.checks+=this.checks;f.candidates+=this.candidates;f.nodes+=this.nodes;
    f.sandActive=this.active;rt.active+=this.active;
    for(let k=1;k<=this.old.size;k++)if(this.old.n[k]>0)rt.contacts++;
    for(let k=0;k<this.edges.size;k++)if(this.edges.n[k]>0)rt.contacts++;
    f.peakContacts=Math.max(f.peakContacts,rt.contacts);
  }
}
