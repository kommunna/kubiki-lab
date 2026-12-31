// Fixed-tick order adapted from Matter.js 0.20.0 Engine.update.
// Copyright (c) Liam Brummitt and contributors. MIT, see ../Matter-LICENSE.txt.
import {wake} from './solver.js';
import {bounds} from '../core/motion.js';
import {DISC} from '../core/store.js';
import {MatterResolver} from './matter-resolver.js';

// The only engine-specific addition is a swept entry plane. Normal travel,
// including all ordinary pushing and sliding, uses the discrete resolver.
class Guard {
  add(i,j,x,y,px,py,gap){
    this.x=x;this.y=y;this.depth=-gap;
  }
  constructor(){this.size=0;this.target=new Float64Array(1)}
  hit(d,s,i,j){
    const b=s.rigid;
    this.depth=0;
    if(!b.geometry[i]&&!b.geometry[j])return d.barrier(s,i,j);
    d.limit=1;d.capture=true;
    d.pair(s,i,j,true);d.capture=false;
    if(d.limit>=1)return false;
    this.x=d.hitX;this.y=d.hitY;
    this.depth=(1-d.limit)*(d.dx*this.x+d.dy*this.y)+d.turn*(1-d.limit);
    return this.depth>0;
  }
}

export class MatterStep extends MatterResolver {
  constructor(){super();this.guard=new Guard()}
  tick(w,rt,dt,held){
    const {plan,solver:r,detector:d,grip,s,sand}=w,b=s.rigid,f=rt.frame;
    const q=rt.index.sweep,rows=s.slots.row;
    plan.begin(s,dt);
    plan.h.fill(dt,0,b.size);
    this.integrate(s,grip,held,dt,w.gravity,f);
    const moving=w.predict(rt,true),p=w.index(rt);
    const start=rt.time();
    for(let n=0;n<p.count;n++)p.inBatch[p.fresh[n]]=0;
    p.count=0;
    const sparse=moving*4<b.size;
    const count=sparse?p.gather(b,q,plan):p.rigidCount;
    for(let n=0;n<count;n++)p.include(sparse?p.fresh[n]:p.rr[n]);
    const c=d.out=r.begin(s,plan);c.drive=null;
    w.cache.reserve(p.high+1);
    const stamp=rt.time(),oldCost=f.cacheMs;
    for(let n=0;n<p.count;n++){
      const e=p.fresh[n],a=p.a[e],z=p.b[e],i=rows[a],j=rows[z];
      if(b.sleep[i]&&b.sleep[j])continue;
      if(plan.l[i]>plan.right[j]||plan.l[j]>plan.right[i]||plan.t[i]>plan.d[j]||plan.t[j]>plan.d[i])continue;
      const before=c.size;
      d.passive=b.sleep[i]||b.sleep[j];
      w.cache.detect(d,s,i,j,e,f);
      if(c.size>before){
        if(b.sleep[i]){p.activate(s,a,q);wake(s,a)}
        if(b.sleep[j]){p.activate(s,z,q);wake(s,z)}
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
    const check=rt.time();
    this.protect(w,rt);
    f.detect+=rt.time()-check;
    f.depth=Math.max(f.depth,c.depth);f.peakContacts=Math.max(f.peakContacts,c.real);
    f.warm+=c.hits;f.points+=c.real;f.substeps++;
    if(s.sand.size){
      if(sand.bed.ready)sand.bed.collect(c);
      sand.trace.record(b,plan);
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
  // Update only guards outgrown by the second link pass. Each dangerous
  // trajectory is visited once, even if it crosses a large contact island.
  protect(w,rt){
    const {s,plan,detector:d}=w,b=s.rigid,q=rt.index.sweep,p=rt.index.pairs;
    const g=this.guard,f=rt.frame,rows=s.slots.row;
    let count=0;
    for(let i=0;i<b.size;i++){
      if(b.sleep[i]){plan.travel[i]=0;continue}
      const x=b.x[i],y=b.y[i],rx=b.r[i],ry=b.halfY[i];
      const spin=b.shape[i]===DISC?0:Math.abs(b.angle[i]-b.pa[i])*b.radius[i];
      const path=plan.travel[i]=Math.abs(x-b.px[i])+Math.abs(y-b.py[i])+spin;
      if(path<.4*Math.min(rx,ry)&&!b.geometry[i])continue;
      const k=b.slot[i];
      plan.live[count++]=i;
      bounds(q,k,b,i,b.px[i],b.py[i],b.pa[i]);
      const l=q.oldL[k],t=q.oldT[k],h=q.oldH[k],u=q.oldD[k];
      const expand=q.l[k]<l||q.t[k]<t||q.h[k]>h||q.d[k]>u;
      q.l[k]=Math.min(l,q.l[k]);q.t[k]=Math.min(t,q.t[k]);
      q.h[k]=Math.max(h,q.h[k]);q.d[k]=Math.max(u,q.d[k]);
      if(expand)s.touch(k);
    }
    if(!count)return;
    if(s.edits)w.index(rt);
    plan.liveCount=count;
    for(let n=0;n<p.count;n++)p.inBatch[p.fresh[n]]=0;
    p.count=0;
    const size=p.gather(b,q,plan);
    const out=d.out;d.out=g;
    for(let n=0;n<size;n++){
      const e=p.fresh[n],i=rows[p.a[e]],j=rows[p.b[e]];
      const span=Math.min(b.r[i],b.r[j],b.halfY[i],b.halfY[j]);
      if(plan.travel[i]+plan.travel[j]<span&&!b.geometry[i]&&!b.geometry[j])continue;
      f.casts++;
      if(!g.hit(d,s,i,j))continue;
      const x=g.x,y=g.y,normal=(b.x[j]-b.x[i])*x+(b.y[j]-b.y[i])*y;
      const compound=b.geometry[i]||b.geometry[j];
      if(!compound&&normal>.3*span)continue;
      if(b.sleep[i])wake(s,b.slot[i]);
      if(b.sleep[j])wake(s,b.slot[j]);
      // Split only the missing normal displacement. Do not feed position
      // repair into throw velocity. Momentum is exchanged at the same plane.
      const mass=b.im[i]+b.im[j],a=b.im[i]/mass,z=b.im[j]/mass;
      const depth=compound?g.depth:.35*span-normal;
      const speed=Math.max(0,(b.vx[i]-b.vx[j])*x+(b.vy[i]-b.vy[j])*y);
      b.x[i]-=x*a*depth;b.y[i]-=y*a*depth;b.x[j]+=x*z*depth;b.y[j]+=y*z*depth;
      b.vx[i]-=x*a*speed;b.vy[i]-=y*a*speed;b.vx[j]+=x*z*speed;b.vy[j]+=y*z*speed;
      f.pressurePairs++;
    }
    d.out=out;
    // The four world planes cannot be crossed on the second link pass.
    for(let n=0;n<count;n++){
      const i=plan.live[n],co=Math.abs(b.cos[i]),si=Math.abs(b.sin[i]);
      const disc=b.shape[i]===DISC;
      const rx=disc?b.r[i]:co*b.r[i]+si*b.halfY[i];
      const ry=disc?b.r[i]:si*b.r[i]+co*b.halfY[i];
      if(b.geometry[i])continue;
      if(b.x[i]<rx){b.x[i]=rx;b.vx[i]=Math.max(0,b.vx[i])}
      if(b.y[i]<ry){b.y[i]=ry;b.vy[i]=Math.max(0,b.vy[i])}
      if(b.x[i]>w.w-rx){b.x[i]=w.w-rx;b.vx[i]=Math.min(0,b.vx[i])}
      if(b.y[i]>w.h-ry){b.y[i]=w.h-ry;b.vy[i]=Math.min(0,b.vy[i])}
    }
  }
}
