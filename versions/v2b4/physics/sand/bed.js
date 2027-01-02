import {Trace} from './surface.js';
import {Columns,BOX} from '../core/store.js';
// Share the rigid position solver tolerance along supported contacts.
export const slop=.006;
const F=Float64Array,U=Uint32Array;

// A loaded, sticking chain transmits a vertical impulse all the way to
// its support. Eliminate the intermediate normal constraints only for
// the supported direction. Every grain retains its mass and lateral DOF.
export class Bed extends Columns {
  constructor(){super({included:U,uid:F,atBase:F,below:U,base:F,share:F,shear:F,load:F,span:F,rest:U,previous:U,pathLoad:U,seeded:U,queue:U,second:U,foot:Uint8Array});this.path=new Trace();
    this.reactions=new Columns({head:U,next:U,id:U,x:F,y:F});
  }
  begin(engine){
    this.reserve(engine.s.sand.size+1);
    this.engine=engine;this.ready=false;this.count=0;this.seeded.fill(0,0,engine.s.sand.size+1);
    const last=this.previous;this.previous=this.pathLoad;this.pathLoad=last;
    this.pathLoad.fill(0,0,engine.s.sand.size+1);
  }
  seed(i){
    if(this.pathLoad[i])return;
    this.queue[this.count++]=i;this.seeded[i]=this.pathLoad[i]=1;
  }
  // Descend only through compressive edges reached from real swept
  // underside contacts. Sleeping links are retained by their support.
  spread(){
    const {q,g,z,c}=this;
    for(let n=0;n<this.count;n++){
      const i=this.queue[n];
      if(q.sleep[i]){
        const j=z.support[i];
        if(j>0&&!this.pathLoad[j]){this.pathLoad[j]=1;this.queue[this.count++]=j}
      }
      for(let k=z.up[i];k;k=c.above[k]){
        const j=c.i[k]===i?c.j[k]:c.i[k];
        if(this.pathLoad[j]||g.y[j-1]<=g.y[i-1])continue;
        const dx=g.x[i-1]+q.u[i]-g.x[j-1]-q.u[j];
        const dy=g.y[i-1]+q.v[i]-g.y[j-1]-q.v[j];
        if(dx*dx+dy*dy>(g.r[i-1]+g.r[j-1]+.055)**2&&c.gap[k]>.055)continue;
        this.pathLoad[j]=1;this.queue[this.count++]=j;
      }
    }
  }
  prepare(engine,chains=null){
    this.ready=true;
    const g=engine.s.sand,c=chains||engine.p,z=engine.state,rows=engine.rows,q=engine.q;
    this.reserve(g.size+1);
    const impulses=this.reactions;
    impulses.reserve(engine.s.rigid.size);impulses.head.fill(0,0,engine.s.rigid.size);impulses.size=0;
    rows.fill(0);
    if(chains)chains.build(engine);
    else z.up.fill(0,0,g.size+1);
    if(!chains)for(let k=1;k<=c.size;k++){
      const y=c.y[k];if(Math.abs(y)<.48)continue;
      const i=y>0?c.j[k]:c.i[k];
      c.above[k]=z.up[i];z.up[i]=k;
    }
    this.rows=rows;this.z=z;this.g=g;this.q=q;this.c=c;this.engine=engine;
    if(chains){
      this.local=true;
      this.included.fill(0,0,g.size+1);
      for(let k=0;k<this.count;k++)this.include(this.queue[k]);
      this.walk(true);
      return;
    }
    this.spread();
    this.local=engine.awakeCount<g.size/3;
    if(this.local){
      this.included.fill(0,0,g.size+1);
      // Include reaction chains and both ends of dynamic contacts,
      // including their static backing. Keep unrelated columns asleep.
      for(let k=0;k<this.count;k++)this.include(this.queue[k]);
      for(let k=0;k<engine.awakeCount;k++)this.include(engine.awake[k]);
      for(let k=1;k<=c.size;k++){this.include(c.i[k]);this.include(c.j[k])}
    }else for(let i=1;i<=g.size;i++){
      const y=Math.floor(g.y[i-1]);
      z.link[i]=rows[y];rows[y]=i;
    }
    this.walk(true);
  }
  include(i){
    const {g,z,q,rows}=this;
    while(i>0&&!this.included[i]){
      this.included[i]=1;
      const y=Math.floor(g.y[i-1]);
      z.link[i]=rows[y];rows[y]=i;
      i=q.sleep[i]?z.support[i]:0;
    }
  }
  walk(first){
    const {g,c,z,rows,q,engine}=this;
    for(let row=rows.length-1;row>=0;row--){
      for(let i=rows[row];i;i=z.link[i]){
        // Between predictor and corrector, an unchanged sleeping link
        // has exactly the same chord. Its base may have moved below it.
        if(!first&&q.sleep[i]&&!z.up[i]){
          const j=z.support[i];
          if(j<=0||q.sleep[j]&&this.below[i]===j&&this.base[j]===this.atBase[i])continue;
        }
        const a=i-1;
        let y=engine.h-g.r[a],below=0,second=0,other=Infinity;
        this.shear[i]=this.load[i]=0;
        for(let k=z.up[i];k;k=c.above[k]){
          const j=c.i[k]===i?c.j[k]:c.i[k];
          if(g.y[j-1]<=g.y[a])continue;
          const dx=g.x[a]+q.u[i]-g.x[j-1]-q.u[j],r=g.r[a]+g.r[j-1];
          if(Math.abs(dx)>=r)continue;
          const chord=Math.sqrt(r*r-dx*dx);
          const top=this.base[j]-chord;
          if(top<y){second=below;other=y;below=j;y=top}
          else if(top<other){second=j;other=top}
        }
        if(q.sleep[i]){
          const j=Math.max(0,z.support[i]);
          if(!j&&z.support[i]<0)y=g.y[a];
          else if(j){
            const r=g.r[a]+g.r[j-1],du=g.x[a]-g.x[j-1];
            if(du*du<r*r){y=this.base[j]-Math.sqrt(r*r-du*du);below=j}
          }
        }
        // Seated contacts already include their elastic compression.
        // Reconstructing an ideal chord down every resting link again
        // amplifies small gaps into a fictitious sink at the surface.
        const seated=q.sleep[i]&&(!below?z.support[i]<0||g.y[a]+g.r[a]>=engine.h-.01:
          q.sleep[below]&&engine.touches(i,below));
        if(seated)y=g.y[a];
        // Compliant packed beds can have small overlaps at every level.
        // Never accumulate these into a fictitious support above the surface.
        if(engine.dense){
          const stable=below?this.foot[below]:z.support[i]<0||g.y[a]+g.r[a]>=engine.h-.05;
          this.foot[i]=+(stable&&y<=g.y[a]+.06&&Math.abs(q.u[i])<.13&&Math.abs(g.vy[a])*engine.dt<.17);
          y=Math.max(g.y[a]-(this.foot[i] ? .08 : .03)*g.r[a],y);
        }
        this.second[i]=other<=y+slop&&second!==below?second:0;
        this.span[i]=!seated&&below?this.span[below]+1:0;
        this.share[i]=0;
        this.below[i]=below;this.uid[i]=q.uid[below];this.base[i]=y;
        if(first&&q.sleep[i]&&below)this.atBase[i]=this.base[below];
        const dy=y-g.y[a];
        // Gravity alone can close this column. The kinematic projection
        // is available locally even before an external load arrives.
        if(first)this.rest[i]=q.sleep[i]||dy<=q.v[i]+.0001&&Math.abs(q.u[i]-q.u[below])<.025;
        if(!this.pathLoad[i]||q.sleep[i])continue;
        if(!first||q.v[i]>=dy){
          if(dy<=q.v[i]+.0001){
            z.anchor[i]=below;
            const normal=q.v[i]-dy;
            if(!below||Math.abs(g.x[a]-g.x[below-1])<=.62*(g.y[below-1]-g.y[a])){
              // Static friction cancels relative lateral velocity only
              // when the compressive impulse can support it.
              const u=q.u[i]-q.u[below];
              if(Math.abs(u)<=(below?.35-.31*q.flow[i]:.35)*normal)q.u[i]-=u;
              q.v[i]=Math.min(q.v[i],Math.max(0,dy));
              if(!first)z.cy[i]=Math.max(-g.r[a]*.45,dy-q.v[i]);
            }
          }
        }
      }
    }
  }
  // Requery at the actual endpoint. Impulses from above can
  // create a contact absent from the unconstrained start-of-step sweep.
  constrain(b,plan,c){
    const e=this.engine,q=e.q;
    this.out=c;
    const path=this.path;
    path.begin(b);path.reserve(b.size+1);
    for(let j=0;j<b.size;j++){
      if(e.dense&&(j===e.held||b.fixed[j]))continue;
      if(b.sleep[j]||plan.d[j]<e.top||plan.t[j]>e.bottom||plan.l[j]>e.maxX||plan.right[j]<e.minX)continue;

      // A face on the floor cannot bear a grain from below. Exclude
      // only this body's downward pass. Side forces still use the full cast.
      if(b.shape[j]===BOX){
        const ca=Math.abs(b.cos[j]),sa=Math.abs(b.sin[j]);
        const bottom=ca<.48?sa*b.r[j]-ca*b.halfY[j]:
          sa<.48?ca*b.halfY[j]-sa*b.r[j]:-Math.abs(ca*b.halfY[j]-sa*b.r[j]);
        if(Math.min(b.y[j],b.py[j])+bottom-Math.abs(b.angle[j]-b.pa[j])*b.radius[j]>=e.h)continue;
      }
      const k=j+1;
      path.body.first[j]=k;path.t[k]=0;path.h[k]=1;path.next[k]=0;
      path.x[k]=b.px[j];path.y[k]=b.py[j];path.a[k]=b.pa[j];
      path.dx[k]=b.x[j]-b.px[j];path.dy[k]=b.y[j]-b.py[j];path.da[k]=b.angle[j]-b.pa[j];
      this.body=j;
      q.l[0]=plan.l[j];q.t[0]=plan.t[j];q.h[0]=plan.right[j];q.d[0]=plan.d[j];
      e.grid.query(0,q,this);
    }
  }
  test(_,i,q){
    if(q.l[i]>q.h[0]||q.h[i]<q.l[0]||q.t[i]>q.d[0]||q.d[i]<q.t[0])return;
    // A redirect during a rigid substep may create the first vertical
    // contact. Build the support geometry lazily in this case.
    if(this.engine.dense&&(!this.ready||!this.pathLoad[i]))return;
    if(!this.ready){
      const e=this.engine,g=e.s.sand,z=e.surface;
      if(!z.cast(e.s,this.body,this.path,g.x[i-1],g.y[i-1],q.u[i],q.v[i],g.r[i-1]+.055)||z.y<.48)return;
      this.prepare(e);
    }
    if(this.local&&!this.included[i]){
      // A late CCD redirect can be the first contact outside prediction.
      if(!q.sleep[i])return;
      let k=i;
      while(k>0&&!this.included[k]){
        this.included[k]=1;
        const row=Math.floor(this.g.y[k-1]),j=this.z.support[k];
        this.z.link[k]=this.rows[row];this.rows[row]=k;
        this.base[k]=this.g.y[k-1];this.below[k]=j>0?j:0;
        this.share[k]=this.load[k]=this.shear[k]=this.second[k]=0;
        this.rest[k]=1;this.span[k]=0;k=j;
      }
    }
    if(!this.pathLoad[i]&&!this.rest[i])return;
    const e=this.engine,j=this.body,g=this.g,b=e.s.rigid,r=g.r[i-1];
    const y=this.base[i],x=g.x[i-1]+q.u[i];
    if(y-g.y[i-1]>r+Math.max(0,q.v[i]))return;
    const dx=x-b.x[j],dy=y-b.y[j],u=b.cos[j]*dx+b.sin[j]*dy,v=b.cos[j]*dy-b.sin[j]*dx;
    const z=e.surface;
    let d=z.distance(e.s,j,u,v)-r;
    let nx=b.cos[j]*z.nx-b.sin[j]*z.ny,ny=b.sin[j]*z.nx+b.cos[j]*z.ny;
    if(this.path.dy[j+1]>r*.4&&z.cast(e.s,j,this.path,x,y,0,0,r)){
      d=-z.depth;nx=z.x;ny=z.y;
    }
    if(d>.055||ny<.48)return;
    const c=this.out;
    c.add(j,-1,nx,ny,x-nx*r,y-ny*r,d,i);
    // Batch already resolves compression between the grains. Charging
    // the entire span again at the rigid endpoint causes steady creep.
    c.compliance[c.size-1]=Math.min(e.dense?slop:this.span[i]*slop,Math.max(0,-d));

  }
  // Keep the accepted reactions per body, just like Trace. A rewind
  // of one CCD island must not charge its previous impulses twice.
  collect(c){
    const a=this.reactions;

    for(let k=0;k<c.size;k++){
      const i=c.grain[k];if(!i||!c.n[k])continue;
      const j=c.i[k],v=++a.size;
      if(v>=a.capacity)a.reserve(v+1);
      a.next[v]=a.head[j];a.head[j]=v;a.id[v]=i;
      a.y[v]=c.n[k]*c.y[k]+c.t[k]*c.x[k];
      a.x[v]=c.n[k]*c.x[k]-c.t[k]*c.y[k];
    }
  }
  compact(){
    const {z,rows,q,g}=this;
    for(let row=0;row<rows.length;row++)for(let i=rows[row];i;i=z.link[i]){
      const j=this.below[i],s=this.share[i];
      if(!s||!j||q.sleep[j])continue;
      this.share[j]=Math.max(this.share[j],s);
      const target=this.base[j]+this.span[j]*s-g.y[j-1]-q.v[j];
      if(target>z.cy[j])z.cy[j]=target;
    }
  }
  transmit(){
    const {g,z,rows,q,engine}=this;
    const a=this.reactions;
    for(let j=0;j<engine.s.rigid.size;j++)for(let k=a.head[j];k;k=a.next[k]){
      this.load[a.id[k]]+=a.y[k];this.shear[a.id[k]]+=a.x[k];
    }
    for(let row=0;row<rows.length;row++)for(let i=rows[row];i;i=z.link[i]){
      const normal=this.load[i];if(normal<=0)continue;
      const j=this.below[i],shear=this.shear[i];
      const slope=j?(g.x[j-1]-g.x[i-1])/(this.base[j]-this.base[i]):0;
      const other=this.second[i];
      if(j&&other){
        // Resolve a compressive resultant into two actual, simultaneous
        // contact normals. No tensile force and no additional friction.
        const s=(g.x[other-1]-g.x[i-1])/(this.base[other]-this.base[i]);
        const part=(shear-normal*s)/(slope-s);
        if(part>=0&&part<=normal){
          this.load[j]+=part;this.shear[j]+=part*slope;
          this.load[other]+=normal-part;this.shear[other]+=(normal-part)*s;
          continue;
        }
      }
      // Use the same static cone as Batch while sticking. The first
      // shear outside it wakes the grain and restores dynamic friction.
      const mu=q.sleep[i] ? .64 : j ? .62-.36*Math.min(q.flow[i],q.flow[j]) : .57;
      const accepted=Math.min(normal*(slope+mu)/Math.max(.001,1-mu*slope),
        Math.max(normal*(slope-mu)/Math.max(.001,1+mu*slope),shear));
      if(j){this.load[j]+=normal;this.shear[j]+=accepted}
      if(accepted!==shear){
        // A slipping chain has finite effective mass. Recompute the
        // dynamic response next tick from relative speed, never turn a
        // full stack's support impulse into one particle's velocity.
        if(q.sleep[i])engine.awaken(i);
      }
    }
  }
}
