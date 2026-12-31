// Fixed-tick order adapted from Matter.js 0.20.0 Engine.update.
// Copyright (c) Liam Brummitt and contributors. MIT, see ../Matter-LICENSE.txt.
import {wake} from './solver.js';
import {SweepGuard} from './sweep-guard.js';
import {MatterResolver} from './matter-resolver.js';

export class MatterStep extends MatterResolver {
  constructor(){super();this.guard=new SweepGuard()}
  tick(w,rt,dt,held){
    const {plan,solver:r,detector:d,grip,s,sand}=w,b=s.rigid,f=rt.frame;
    const q=rt.index.sweep,rows=s.slots.row;
    plan.discrete(s,dt);
    this.integrate(s,grip,held,dt,w.gravity,f);
    const moving=w.predict(rt,true),p=w.index(rt);
    const start=rt.time();
    for(let n=0;n<p.count;n++)p.inBatch[p.fresh[n]]=0;
    p.count=0;
    // Only a sparse pass can need extra edges on wake-up. In dense
    // mode the entire live set is already present in rr.
    const sparse=moving*4<b.size;
    if(sparse){
      const count=p.gather(b,q,plan);
      for(let n=0;n<count;n++)p.include(p.fresh[n]);
    }
    const edges=sparse?p.fresh:p.rr;
    d.corners.begin(b.size);
    const c=d.out=r.begin(s,plan);c.drive=null;
    w.cache.reserve(p.high+1);
    const stamp=rt.time(),oldCost=f.cacheMs;
    for(let n=0;n<(sparse?p.count:p.rigidCount);n++){
      const e=edges[n],a=p.a[e],z=p.b[e],i=rows[a],j=rows[z];
      if(b.sleep[i]&&b.sleep[j])continue;
      if(plan.l[i]>plan.right[j]||plan.l[j]>plan.right[i]||plan.t[i]>plan.d[j]||plan.t[j]>plan.d[i])continue;
      if(!b.geometry[i]&&!b.geometry[j]){
        const x=b.x[j]-b.x[i],y=b.y[j]-b.y[i],r=b.radius[i]+b.radius[j];
        if(x*x+y*y>=r*r)continue;
      }
      const before=c.size;
      d.passive=b.sleep[i]||b.sleep[j];
      w.cache.detect(d,s,i,j,e,f);
      if(c.size>before){
        if(b.sleep[i]){if(sparse)p.activate(s,a,q);wake(s,a)}
        if(b.sleep[j]){if(sparse)p.activate(s,z,q);wake(s,z)}
      }
    }
    const batch=rt.time()-stamp;f.pairMs+=batch;
    f.cacheMs=Math.min(f.cacheMs,oldCost+batch);
    for(let i=0;i<b.size;i++)if(!b.sleep[i])d.walls(s,i,w.w,w.h,false);
    if(s.sand.size)sand.constrain(b,plan,c);
    const t=rt.time();f.detect+=t-start;
    this.position(b,c,r,f);
    this.second(b,dt);
    this.velocity(b,c,r,dt,f);
    f.solve+=rt.time()-t;
    this.guard.run(w,rt);
    f.depth=Math.max(f.depth,c.depth);f.peakContacts=Math.max(f.peakContacts,c.real);
    f.warm+=c.hits;f.points+=c.real;f.substeps++;
    if(s.sand.size){
      if(sand.bed.ready)sand.bed.collect(c);
      sand.trace.record(b,plan,this.guard);
    }
    const finish=rt.time();
    rt.active=r.sleep(s,held,w.gravity);f.islands=r.islands;rt.contacts=c.real;
    f.solve+=rt.time()-finish;
    if(s.sand.size)sand.step(rt,dt);
    if(!rt.active&&held<0){
      let valid=true;
      for(let i=1;i<=s.sand.size&&valid;i++)valid=sand.valid(i);
      if(valid){w.idleVersion=s.version;w.idleGravity=w.gravity}
    }
    if(grip.final)grip.clear();
  }
}
