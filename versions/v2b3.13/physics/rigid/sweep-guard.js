import {Columns,DISC,BOX,IRON} from '../core/store.js';
import {bounds} from '../core/motion.js';
import {canPair} from './filter.js';
import {wake} from './sleep.js';
const F=Float64Array,U=Uint32Array;

// A local clock is advanced to the first confirmed impact on each trajectory.
// Only its remaining normal displacement is exchanged. A redirected path may
// start a second or third wave. No reintegration of gravity, grabs or islands.
export class SweepGuard extends Columns {
  // A quiet scene must have the same object layout as a moving one.
  // Axis scratch is written before use, including fractional TOIs.
  x;y;angle;time;span;spin;first;edge;publish;mark;expanded;changes;events;
  world;frame;rows;changed=0;count=0;nodes=0;
  dx;dy;u;v;enter;exit;nx;ny;hit;
  constructor(){
    super();
    this.init({x:F,y:F,angle:F,time:F,span:F,spin:F,first:F,edge:U,publish:Uint8Array,mark:Uint8Array,expanded:Uint8Array,changes:U});
    this.events=new Columns({i:U,j:U,nx:F,ny:F,t:F,plane:F,rotate:Uint8Array});
  }
  wall(w,b,i){
    const x=b.x[i],y=b.y[i],r=b.radius[i];
    if(x>=r&&y>=r&&x<=w.w-r&&y<=w.h-r)return;
    const c=b.cos[i],s=b.sin[i],g=w.s.shapes[b.geometry[i]];
    let l,h,t,d;
    if(g){
      l=t=Infinity;h=d=-Infinity;
      for(let a=0;a<g.points.length;a+=2){
        const u=g.points[a],v=g.points[a+1],dx=c*u-s*v,dy=s*u+c*v;
        l=Math.min(l,dx);h=Math.max(h,dx);t=Math.min(t,dy);d=Math.max(d,dy);
      }
    }else{
      h=b.shape[i]===DISC?r:Math.abs(c)*b.r[i]+Math.abs(s)*b.halfY[i];
      d=b.shape[i]===DISC?r:Math.abs(s)*b.r[i]+Math.abs(c)*b.halfY[i];
      l=-h;t=-d;
    }
    // Leave the original slop of resting manifolds alone.
    const load=w.matter.loads;
    if(load&&b.material[i]!==1){
      if(x+l<-.055&&b.vx[i]<-60)load.support(i,-1,1,0,-b.vx[i]);
      if(y+t<-.055&&b.vy[i]<-60)load.support(i,-1,0,1,-b.vy[i]);
      if(x+h>w.w+.055&&b.vx[i]>60)load.support(i,-1,-1,0,b.vx[i]);
      if(y+d>w.h+.055&&b.vy[i]>60)load.support(i,-1,0,-1,b.vy[i]);
    }
    if(x+l<-.055){b.x[i]=-l;b.vx[i]=Math.max(0,b.vx[i])}
    if(y+t<-.055){b.y[i]=-t;b.vy[i]=Math.max(0,b.vy[i])}
    if(x+h>w.w+.055){b.x[i]=w.w-h;b.vx[i]=Math.min(0,b.vx[i])}
    if(y+d>w.h+.055){b.y[i]=w.h-d;b.vy[i]=Math.min(0,b.vy[i])}
  }
  // Intersection of all four finite projection intervals, not a test
  // against an infinite face. Exact for translating rectangles.
  axis(x,y,r){
    let u=this.u*x+this.v*y,s=this.dx*x+this.dy*y;
    if(s<0){s=-s;u=-u;x=-x;y=-y}
    if(u< -r||u>r+s)return false;
    if(!s)return true;
    const t=(u-r)/s;
    this.exit=Math.min(this.exit,(u+r)/s);
    if(t>this.enter){this.enter=t;this.nx=x;this.ny=y}
    return this.enter<this.exit;
  }
  boxes(b,i,j){
    const x=b.cos[i],y=b.sin[i],u=b.cos[j],v=b.sin[j];
    const c=Math.abs(x*u+y*v),s=Math.abs(x*v-y*u);
    this.enter=-Infinity;this.exit=1;
    if(!this.axis(x,y,b.r[i]+c*b.r[j]+s*b.halfY[j])||
       !this.axis(-y,x,b.halfY[i]+s*b.r[j]+c*b.halfY[j])||
       !this.axis(u,v,b.r[j]+c*b.r[i]+s*b.halfY[i])||
       !this.axis(-v,u,b.halfY[j]+s*b.r[i]+c*b.halfY[i])||
       this.exit<=0||this.enter===-Infinity)return false;
    // If already touching, the last entry axis may describe the opposite
    // side of a departing pair. Use the actual nearest face in that case.
    if(this.enter<0)return null;
    this.hit=this.enter;return true;
  }
  // Relative sweep. Geometry tests see synchronised starts, even if only
  // one body has already transferred momentum in an earlier local wave.
  candidate(w,i,j,f){
    if(!canPair(w.s.rigid,i,j))return;
    const b=w.s.rigid,d=w.detector,ti=this.time[i],tj=this.time[j],t=Math.max(ti,tj);
    const a=t===ti?1:(1-t)/(1-ti),z=t===tj?1:(1-t)/(1-tj);
    const dx=this.dx=(b.x[i]-this.x[i])*a-(b.x[j]-this.x[j])*z;
    const dy=this.dy=(b.y[i]-this.y[i])*a-(b.y[j]-this.y[j])*z;
    const turn=this.spin[i]*a+this.spin[j]*z,si=this.span[i],sj=this.span[j];
    let span=Math.min(si,sj);
    const extent=si+sj,compound=b.geometry[i]||b.geometry[j];
    const dist=dx*dx+dy*dy;
    // A prior accepted candidate at an earlier time already wins
    // both endpoints. Disc projections are immediate, so keep them.
    if(compound&&t>=this.first[i]&&t>=this.first[j])return;
    const risk=.58*(compound?span:extent);
    if(turn<risk&&dist<(risk-turn)**2){if(f.detail)f.fastSkip++;return}
    if(compound&&turn<=.48*span&&dist<(.42*span)**2){
      // Neither overrun nor angular correction can reach the same
      // acceptance test used below, including on the thinnest leaf.
      if(f.detail)f.fastSkip++;
      return;
    }
    const u=this.u=b.x[j]-b.x[i]+dx,v=this.v=b.y[j]-b.y[i]+dy;
    const dot=u*dx+v*dy,rad=b.radius[i]+b.radius[j];
    if(b.shape[i]===DISC&&b.shape[j]===DISC&&dot<=0){if(f.detail)f.fastSkip++;return}
    const time=dist?Math.max(0,Math.min(1,dot/dist)):0;
    if((u-time*dx)**2+(v-time*dy)**2>rad*rad){if(f.detail)f.fastSkip++;return}
    if(f.detail)f.casts++;
    let found=null;
    if(b.shape[i]===DISC&&b.shape[j]===DISC){
      // Small circular debris: a single quadratic, no transformed vertices.
      const det=dist*extent*extent-(u*dy-v*dx)**2;
      if(det<=0)return;
      const h=this.hit=Math.max(0,(dot-Math.sqrt(det))/dist);
      if(h>=1)return;
      const x=u-h*dx,y=v-h*dy,len=Math.sqrt(x*x+y*y);
      if(!len)return;
      this.nx=x/len;this.ny=y/len;found=true;
    }else if(!turn&&b.shape[i]===BOX&&b.shape[j]===BOX)found=this.boxes(b,i,j);
    if(found===false)return;
    if(found===null){
      const px=b.px[i],py=b.py[i],pa=b.pa[i],qx=b.px[j],qy=b.py[j],qa=b.pa[j];
      b.px[i]=b.x[i]-(b.x[i]-this.x[i])*a;b.py[i]=b.y[i]-(b.y[i]-this.y[i])*a;
      b.pa[i]=b.angle[i]-(b.angle[i]-this.angle[i])*a;
      b.px[j]=b.x[j]-(b.x[j]-this.x[j])*z;b.py[j]=b.y[j]-(b.y[j]-this.y[j])*z;
      b.pa[j]=b.angle[j]-(b.angle[j]-this.angle[j])*z;
      d.limit=1;
      const left=w.s.shapes[b.geometry[i]],right=w.s.shapes[b.geometry[j]];
      if(compound&&(left?left.small:b.shape[i]===BOX)&&(right?right.small:b.shape[j]===BOX)){
        if(f.detail){f.smallCasts++;f.partChecks++}
        d.small.sweep(d,b,i,j,left,right);
      }else d.pair(w.s,i,j,true);
      b.px[i]=px;b.py[i]=py;b.pa[i]=pa;b.px[j]=qx;b.py[j]=qy;b.pa[j]=qa;
      if(d.limit>=1)return;
      if(compound)span=d.hitHalf;
      this.hit=d.limit;this.nx=d.hitNormal[0];this.ny=d.hitNormal[1];
    }
    const nx=this.nx,ny=this.ny,close=dx*nx+dy*ny;
    const over=close*(1-this.hit),arc=turn*(1-this.hit);
    const end=(b.x[j]-b.x[i])*nx+(b.y[j]-b.y[i])*ny;
    // Moderate overlaps belong to the discrete solver. For a thin obstacle
    // or a leaf the allowed overrun scales with the thinner feature.
    const thin=span<.24*extent||compound;
    const rotation=compound?
      d.hitTurn*(1-this.hit)>.48*span&&close<d.hitTurn:
      arc>.48*extent&&close<arc;
    if(!rotation&&(over<=.42*span||(!thin&&end>.28*extent)))return;
    if(!thin&&rotation&&end>extent&&arc<extent)return;
    const at=t+(1-t)*this.hit;
    if(at>=1)return;
    // A dense front can cross many neighbours in the same interval.
    // These are simultaneous inequalities, not a series of exclusive
    // appointments with the first three neighbours. Resolve every crossed
    // plane against the CURRENT endpoint. Keep a small margin for round
    // particles; reserve splitting for thin or rotating features and TOI.
    const discs=b.shape[i]===DISC&&b.shape[j]===DISC;
    if(!rotation&&!compound&&(discs||end<0&&
       (b.shape[i]===DISC||b.shape[j]===DISC))){
      const depth=discs?Math.max(0,.36*extent-end):Math.max(0,over-.04);
      if(depth>0){
        this.project(w,i,j,nx,ny,depth,f);
        if(f.detail&&this.hit>0)f.speculative++;
        if(w.s.sand.size){
          this.publish[i]=this.publish[j]=1;
        }
      }
      return;
    }
    if(at>=this.first[i]&&at>=this.first[j])return;
    const e=this.events,k=++this.count;
    if(k>=e.capacity)e.reserve(k+1);
    e.i[k]=i;e.j[k]=j;e.nx[k]=nx;e.ny[k]=ny;e.t[k]=at;e.rotate[k]=+rotation;
    // Speculative row permits all travel up to impact (gap / remaining dt).
    // Only the excess beyond the entry plane is projected out.
    e.plane[k]=end+Math.max(0,over-Math.min(.05,.08*span));
    if(at<this.first[i]){this.first[i]=at;this.edge[i]=k}
    if(at<this.first[j]){this.first[j]=at;this.edge[j]=k}
  }
  // A CCD projection can introduce a deep overlap on the back of a
  // metal block. Read only contacts incident on the displaced endpoint.
  // Axes and anchors are those of this tick, before position projection.
  clearance(w,i,except,x,y,depth){
    const s=w.s,b=s.rigid,index=s.supportIndex,c=w.solver.current;
    const q=index.sweep,p=index.pairs;
    let room=depth;
    for(let l=q.first[b.slot[i]];l;l=p.links.next[l]){
      const e=l>>>1;
      for(let z=c.edgeHead[e];z;z=c.next[z-1]){
        const k=z-1,a=c.i[k],d=c.j[k];
        if(a===except||d===except||d<0||a!==i&&d!==i)continue;
        const nx=c.x[k],ny=c.y[k],approach=(i===a?1:-1)*(x*nx+y*ny);
        if(approach<=0)continue;
        const gap=c.sep[k]+nx*(b.x[d]+c.bx[k]-b.x[a]-c.ax[k])+
          ny*(b.y[d]+c.by[k]-b.y[a]-c.ay[k]);
        const skin=.12*Math.min(b.r[a],b.r[d],b.halfY[a],b.halfY[d]);
        room=Math.min(room,(gap+skin)/approach);
        if(room<=0)return 0;
      }
    }
    return room;
  }
  project(w,i,j,x,y,depth,f,wx=0,wy=0){
    const s=w.s,b=s.rigid;
    if(b.sleep[i])wake(s,b.slot[i]);
    if(b.sleep[j])wake(s,b.slot[j]);
    // For a held polygon include the compliance of both two-pass
    // mouse constraints in both projections. The hand supplies the
    // reaction while attached. Neither stored mass nor release changes.
    const mi=b.im[i],mj=b.im[j],sum=mi+mj;
    if(!sum)return;
    let a=mi/sum,z=mj/sum;
    if(b.geometry[i]&&w.matter.joint[i]||b.geometry[j]&&w.matter.joint[j]){
      // A split must not make the cursor lose its original leverage.
      // Keep that hand compliance only until release. Physical inverse
      // masses, rigid velocities and ordinary collisions use the fragments.
      const held=w.solver.held;
      const u=w.matter.joint[i]?(i===held?w.grip.massInv:mi)*.8**4:mi;
      const v=w.matter.joint[j]?(j===held?w.grip.massInv:mj)*.8**4:mj;
      a=u/(u+v);z=v/(u+v);
    }
    const speed=Math.max(0,(b.vx[i]-b.vx[j])*x+(b.vy[i]-b.vy[j])*y);
    w.matter.loads?.swept(i,j,x,y,a,z,speed,depth,wx,wy);
    if(b.material[i]===IRON&&b.material[j]===IRON&&!w.matter.joint[i]&&!w.matter.joint[j]&&
       depth>.12*Math.min(this.span[i],this.span[j])){
      const left=this.clearance(w,i,j,-x,-y,depth),right=this.clearance(w,j,i,x,y,depth);
      // Transfer the entire separation. Split only the unavoidable
      // excess by inverse mass. The actual impact impulse stays intact.
      const shift=left+right<depth?left+(depth-left-right)*a:Math.min(left,Math.max(depth-right,depth*a));
      b.x[i]-=x*shift;b.y[i]-=y*shift;b.x[j]+=x*(depth-shift);b.y[j]+=y*(depth-shift);
    }else{
      b.x[i]-=x*a*depth;b.y[i]-=y*a*depth;b.x[j]+=x*z*depth;b.y[j]+=y*z*depth;
    }
    b.vx[i]-=x*a*speed;b.vy[i]-=y*a*speed;b.vx[j]+=x*z*speed;b.vy[j]+=y*z*speed;
    this.wall(w,b,i);this.wall(w,b,j);
    if(f.detail)f.pressurePairs++;
  }
  advance(w,i,t,stop){
    const b=w.s.rigid,h=t-this.time[i],u=h/(1-this.time[i]);
    const dx=(b.x[i]-this.x[i])*u,dy=(b.y[i]-this.y[i])*u,da=(b.angle[i]-this.angle[i])*u;
    if(w.s.sand.size)w.sand.trace.segment(i,this.time[i],h,this.x[i],this.y[i],this.angle[i],dx,dy,da);
    this.x[i]+=dx;this.y[i]+=dy;this.angle[i]+=da;this.time[i]=t;
    if(stop&&this.spin[i]){
      b.cached[i]=b.angle[i]=this.angle[i];b.cos[i]=Math.cos(b.angle[i]);b.sin[i]=Math.sin(b.angle[i]);b.spin[i]=0;
      this.spin[i]=0;
    }else this.spin[i]*=1-u;
  }
  // The graph for the next tick must not be torn down or renumbered
  // for a one-off deviation caused by the second mouse constraint.
  // Widen tree leaves transiently; existing edges remain valid subsets.
  expand(w,rt,i){
    const b=w.s.rigid,k=b.slot[i],q=rt.index.sweep,tree=rt.index.tree;
    this.mark[i]=1;
    const l=q.l[k],t=q.t[k],h=q.h[k],d=q.d[k];
    if(b.shape[i]===DISC){
      const r=b.r[i],x=b.x[i],y=b.y[i];
      if(x-r>=l&&y-r>=t&&x+r<=h&&y+r<=d){
        if(this.expanded[i])this.mark[i]=2;
        return;
      }
    }
    bounds(q,k,b,i,this.x[i],this.y[i],this.angle[i]);
    const grew=q.l[k]<l||q.t[k]<t||q.h[k]>h||q.d[k]>d;
    q.l[k]=Math.min(l,q.l[k]);q.t[k]=Math.min(t,q.t[k]);
    q.h[k]=Math.max(h,q.h[k]);q.d[k]=Math.max(d,q.d[k]);
    // Query the BVH only if the extrapolated part can cross a new
    // neighbour. A small protrusion beyond an existing proxy can at
    // most make a shallow overlap. Keep even those near sand or a tip.
    if(grew&&!this.expanded[i]&&!b.geometry[i]&&i!==w.solver.held){
      const margin=.22*this.span[i],sand=w.sand;
      if(q.l[k]>=l-margin&&q.t[k]>=t-margin&&q.h[k]<=h+margin&&q.d[k]<=d+margin&&
          (!w.s.sand.size||q.d[k]<sand.top||q.t[k]>sand.bottom||q.l[k]>sand.maxX||q.h[k]<sand.minX)){
        q.l[k]=l;q.h[k]=h;q.t[k]=t;q.d[k]=d;return;
      }
    }
    if(grew){
      q.leaf[k]=tree.update(q.leaf[k],k,q);
      if(!this.expanded[i]){this.expanded[i]=1;this.changes[this.changed++]=i}
    }
    if(this.expanded[i])this.mark[i]=2;
  }
  test(a,k,q){
    if(k===a||q.layer[k]!==1)return;
    const i=this.rows[a],j=this.rows[k];
    if(this.mark[j]===2&&j<i)return;
    if(q.l[a]>q.h[k]||q.h[a]<q.l[k]||q.t[a]>q.d[k]||q.d[a]<q.t[k])return;
    this.candidate(this.world,i,j,this.frame);
  }
  gather(w,rt,count){
    const p=rt.index.pairs,q=rt.index.sweep,b=w.s.rigid,rows=this.rows;
    this.nodes=0;
    for(let n=0;n<count;n++){
      const i=w.plan.live[n],k=b.slot[i];
      if(this.mark[i]===2){rt.index.tree.query(k,q,this);continue}
      for(let link=q.first[k];link;link=p.links.next[link]){
        const edge=link>>>1;
        if(!p.order[edge])continue;
        const j=rows[link&1?p.a[edge]:p.b[edge]];
        if(this.mark[j]===2||this.mark[j]===1&&j<i)continue;
        this.candidate(w,i,j,rt.frame);
      }
    }
    rt.frame.nodes+=this.nodes;
    for(let n=0;n<count;n++)this.mark[w.plan.live[n]]=0;
  }
  run(w,rt){
    const {plan,s}=w,b=s.rigid,f=rt.frame,q=rt.index.sweep;
    this.world=w;this.frame=f;this.rows=s.slots.row;this.changed=0;
    const begin=f.detail?rt.time():0,index=f.detail?f.spatial+f.neighbors:0;
    this.reserve(b.size);this.time.fill(0,0,b.size);
    let count=0;
    for(let n=0;n<b.active;n++){
      const i=b.live[n];
      const g=s.shapes[b.geometry[i]],r=this.span[i]=g?g.root.half:Math.min(b.r[i],b.halfY[i]);
      this.x[i]=b.px[i];this.y[i]=b.py[i];this.angle[i]=b.pa[i];
      const spin=this.spin[i]=b.shape[i]===DISC?0:Math.abs(b.angle[i]-b.pa[i])*b.radius[i];
      this.wall(w,b,i);
      const path=Math.abs(b.x[i]-b.px[i])+Math.abs(b.y[i]-b.py[i])+spin;
      if(path<.58*r){
        // A slow counterpart may nevertheless leave its guard.
        const k=b.slot[i];
        if(path<Math.min(1.1,.18*r))continue;
        if(!g&&i!==w.solver.held){
          const sand=w.sand,radius=b.radius[i]+path;
          if(!s.sand.size||b.x[i]+radius<sand.minX||b.x[i]-radius>sand.maxX||
             b.y[i]+radius<sand.top||b.y[i]-radius>sand.bottom)continue;
        }
        if(b.x[i]-b.radius[i]>=q.oldL[k]&&b.x[i]+b.radius[i]<=q.oldH[k]&&
           b.y[i]-b.radius[i]>=q.oldT[k]&&b.y[i]+b.radius[i]<=q.oldD[k])continue;
        this.expand(w,rt,i);
        this.mark[i]=0;
        if(!this.expanded[i])continue;
      }
      plan.live[count++]=i;
      if(this.expanded[i])this.mark[i]=2;else this.expand(w,rt,i);
    }
    const e=this.events;
    for(let pass=0;count&&pass<3;pass++){
      this.first.fill(1,0,b.size);this.count=0;
      if(pass&&this.changed){
        // Escaped targets that are no longer in the live set still have
        // a wider path than their stored edges. Query only nearby movers.
        let l=Infinity,r=-Infinity,t=Infinity,d=-Infinity;
        for(let n=0;n<this.changed;n++){
          const j=this.changes[n];if(this.mark[j])continue;
          const key=b.slot[j];
          l=Math.min(l,q.l[key]);r=Math.max(r,q.h[key]);t=Math.min(t,q.t[key]);d=Math.max(d,q.d[key]);
        }
        if(l<=r)for(let k=0;k<count;k++){
          const i=plan.live[k],a=b.slot[i];
          if(q.l[a]<=r&&q.h[a]>=l&&q.t[a]<=d&&q.d[a]>=t)this.mark[i]=2;
        }
      }
      this.gather(w,rt,count);
      if(!this.count)break;
      count=0;if(f.detail)f.localCCD++;
      for(let k=1;k<=this.count;k++){
        const i=e.i[k],j=e.j[k];
        if(this.edge[i]!==k||this.edge[j]!==k)continue;
        const residual=e.plane[k]-(b.x[j]-b.x[i])*e.nx[k]-(b.y[j]-b.y[i])*e.ny[k];
        if(residual<=0&&!e.rotate[k])continue;
        const wx=e.rotate[k]?b.spin[i]:0,wy=e.rotate[k]?b.spin[j]:0;
        this.advance(w,i,e.t[k],e.rotate[k]);this.advance(w,j,e.t[k],e.rotate[k]);
        this.project(w,i,j,e.nx[k],e.ny[k],Math.max(0,residual),f,wx,wy);
        if(f.detail){f.ccdBodies+=2;if(e.t[k]>0)f.speculative++}
        if(pass<2||s.sand.size){
          this.expand(w,rt,i);this.expand(w,rt,j);
          plan.live[count++]=i;plan.live[count++]=j;
        }
      }
    }
    if(s.sand.size)for(let i=0;i<b.size;i++)if(this.publish[i]){
      this.publish[i]=0;this.expand(w,rt,i);this.mark[i]=0;
    }
    for(let n=0;n<this.changed;n++){
      const i=this.changes[n],k=b.slot[i],sand=w.sand;
      this.expanded[i]=this.mark[i]=0;
      if(s.sand.size&&q.d[k]>=sand.top&&q.t[k]<=sand.bottom&&q.l[k]<=sand.maxX&&q.h[k]>=sand.minX){
        s.touch(k);
      }else{
        q.l[k]=q.oldL[k];q.h[k]=q.oldH[k];q.t[k]=q.oldT[k];q.d[k]=q.oldD[k];
      }
    }
    if(count)for(let n=0;n<count;n++)this.mark[plan.live[n]]=0;
    if(s.edits)w.index(rt);
    if(!f.detail)return;
    const total=rt.time()-begin;
    f.guardMs+=total;f.detect+=Math.max(0,total-(f.spatial+f.neighbors-index));
  }
}
