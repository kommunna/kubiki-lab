// Fixed-tick order adapted from Matter.js 0.20.0 Engine.update.
// Copyright (c) Liam Brummitt and contributors. MIT, see ../Matter-LICENSE.txt.
import {PressurePath} from './pressure-path.js';
import {projectGrip,recordDrive,orientGrip} from './pinch.js';
import {wake} from './sleep.js';
import {SweepGuard} from './sweep-guard.js';
import {MatterResolver} from './matter-resolver.js';

import {canPair} from './filter.js';
export class MatterStep extends MatterResolver {
  guard;path=new PressurePath();
  constructor(){super();this.guard=new SweepGuard()}
  // Reserve on actual broad-phase demand. The hint is modest for
  // unusually wide sweeps. All buffers still grow on demand.
  prepare(w,p,n){
    const r=w.solver,cache=w.cache;
    if(p.high>=cache.capacity){
      const size=2**Math.ceil(Math.log2(p.high+1));
      cache.reserve(size);cache.faces.reserve(size);
    }
    if(r.current.edgeHead.length<=p.high){
      const size=cache.capacity;
      // Preserve last tick's heads when a new high-water mark is reached.
      const heads=new Uint32Array(size);
      heads.set(r.current.edgeHead);
      r.current.edgeHead=heads;r.previous.edgeHead=new Uint32Array(size);
    }
    const hint=Math.min(5*n,1.25*p.rigidCount);
    if(hint>r.current.capacity||hint>r.previous.capacity||hint>this.rows.capacity){
      const rows=2**Math.ceil(Math.log2(hint));
      r.current.reserve(rows);r.previous.reserve(rows);this.rows.reserve(rows);
    }
  }
  tick(w,rt,dt,held){
    const {plan,solver:r,detector:d,grip,s,sand}=w,b=s.rigid,f=rt.frame;
    const q=rt.index.sweep;
    this.loads=s.reactive?w.materials.loads:null;
    if(this.loads)this.loads.begin(b,dt);
    plan.discrete(s,dt);
    this.integrate(s,grip,held,dt,w.gravity,f);
    w.predict(rt);
    const p=w.index(rt);
    const start=f.detail?rt.time():0;
    for(let n=0;n<p.count;n++)p.inBatch[p.fresh[n]]=0;
    p.count=0;
    // Only a sparse pass can need extra edges on wake-up. In dense
    // mode the entire live set is already present in rr.
    const sparse=b.active<b.size;
    if(sparse){
      if(b.active*2>b.size){
        // A near-full wake would walk almost every link twice. One linear
        // pass preserves rr order. Wake appends previously sleeping edges.
        const row=s.slots.row;
        for(let n=0;n<p.rigidCount;n++){
          const e=p.rr[n];
          if(!b.sleep[row[p.a[e]]]||!b.sleep[row[p.b[e]]])p.include(e);
        }
      }else{
        const count=p.gather(b,q,plan);
        for(let n=0;n<count;n++)p.include(p.fresh[n]);
      }
    }
    const edges=sparse?p.fresh:p.rr;
    d.stats=r.patch.detector.stats=f.detail?f:null;
    d.corners.begin(b.size);
    this.prepare(w,p,b.size);
    const c=d.out=r.begin(s);
    const stamp=f.detail?rt.time():0;
    this.contacts(w,p,q,sparse,edges,f);
    if(f.detail)f.pairMs+=rt.time()-stamp;
    for(let n=0;n<b.active;n++)if(!b.fixed[b.live[n]])d.walls(s,b.live[n],w.w,w.h);
    s.game?.contacts(c,b);
    if(s.sand.size)sand.constrain(b,plan,c);
    const t=f.detail?rt.time():0;
    if(f.detail){f.narrowMs+=t-start;f.detect+=t-start}
    const capture=f.captureMs;
    if(held>=0)orientGrip(w,rt,held);
    this.position(b,c,r,f);
    this.second(b,dt);
    if(held>=0)recordDrive(w,held);
    this.velocity(b,c,r,dt,f);
    if(f.detail)f.solve+=rt.time()-t-(f.captureMs-capture);
    this.guard.run(w,rt);
    if(held>=0)projectGrip(w,rt,held,dt);
    if(f.detail){
      f.depth=Math.max(f.depth,c.depth);
      f.warm+=c.hits;f.points+=c.real;
    }
    if(s.sand.size){
      if(sand.bed.ready)sand.bed.collect(c);
      sand.trace.record(b,plan,this.guard);
    }
    const finish=f.detail?rt.time():0;
    rt.active=r.sleep(s,held,w.gravity,this);
    rt.contacts=c.real;
    if(f.detail)f.solve+=rt.time()-finish;
    if(s.sand.size)sand.step(rt,dt);
    if(!rt.active&&held<0){
      let valid=true;
      for(let i=1;i<=s.sand.size&&valid;i++)valid=sand.valid(i);
      if(valid){w.idleVersion=s.version;w.idleGravity=w.gravity}
    }
    if(grip.final)grip.clear();
  }
  // Keep the frequently repeated pair loop independent of pointer,
  // sleep and sweep dispatch. Live sparse batches can still grow here.
  contacts(w,p,q,sparse,edges,f){
    const {s,plan,detector:d}=w,b=s.rigid,rows=s.slots.row,c=d.out;
    for(let n=0;n<(sparse?p.count:p.rigidCount);n++){
      const e=edges[n],a=p.a[e],z=p.b[e],i=rows[a],j=rows[z];
      if(b.sleep[i]&&b.sleep[j]||b.fixed[i]&&b.fixed[j])continue;
      if(!canPair(b,i,j))continue;
      if(plan.l[i]>plan.right[j]||plan.l[j]>plan.right[i]||plan.t[i]>plan.d[j]||plan.t[j]>plan.d[i])continue;
      if(!b.geometry[i]&&!b.geometry[j]){
        const x=b.x[j]-b.x[i],y=b.y[j]-b.y[i],r=b.radius[i]+b.radius[j];
        if(x*x+y*y>=r*r)continue;
      }
      const before=c.size;
      d.passive=b.sleep[i]||b.sleep[j];
      c.edge=e;
      w.cache.detect(d,s,i,j,e,f);
      if(d.passive&&c.size>before){
        const moving=b.sleep[i]?j:i,sign=moving===i?1:-1;
        // Angular motion on the opposite tip is not a closing speed.
        // The resolver has not populated its Jacobian yet.
        const chip=this.fragment(b,i)||this.fragment(b,j);
        const turn=chip?0:Math.abs(b.spin[moving])*b.radius[moving];
        const span=Math.min(b.r[i],b.r[j],b.halfY[i],b.halfY[j]);
        for(let k=before;k<c.size;k++){
          const nx=c.x[k],ny=c.y[k];
          const arm=moving===i?c.ax[k]*ny-c.ay[k]*nx:c.bx[k]*ny-c.by[k]*nx;
          const closing=sign*(nx*b.vx[moving]+ny*b.vy[moving]+(chip?arm*b.spin[moving]:0))+turn;
          // Gravity alone adds ~13.7 px/s at 60 Hz. A supported boundary
          // can absorb this. Never swallow directed pressure or a hard hit.
          const downward=sign*c.y[k]*this.down>.55;
          const depth=-c.sep[k]-Math.max(0,sign*c.y[k]*this.fall);
          // Do not broadcast pressure from a different edge of a
          // slow splinter. Require closing motion at this witness.
          const drift=closing-Math.max(0,sign*ny*this.gravityVelocity);
          const local=chip&&this.resting[moving]>=16&&!this.joint[moving];
          const pressed=this.stressed[moving]&&(local?drift>2:
            !chip||depth>.08||closing>(downward?16:2));
          if(pressed||this.joint[moving]&&closing>0||closing>(downward?30:10)||
             depth>Math.min(1.23,span*.13)){
            wake(s,b.sleep[i]?a:z,p);
            break;
          }
        }
      }
    }
    c.edge=0;c.rigidEnd=c.size;
  }
}
