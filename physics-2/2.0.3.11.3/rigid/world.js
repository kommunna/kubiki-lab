import {MatterStep} from './matter-step.js';
import {Pointer} from './pointer.js';
import {spread} from './pressure.js';
import {SoftStep} from './soft.js';
import {Granular} from '../sand/granular.js';
import {ManifoldCache} from './manifold.js';
import {Schedule} from './schedule.js';
import {bounds,Motion} from '../core/motion.js';
import {Detector,skin} from './collision.js';
import {Solver,wake} from './solver.js';

export class World {
  constructor(grip,w,h){
    this.matter=new MatterStep();this.softSteps=0;this.soft=null;
    this.id='rigid';this.plan=new Schedule();this.cache=new ManifoldCache();this.pointer=new Pointer();this.grip=grip;this.w=w;this.h=h;
    this.sand=new Granular(w,h);this.detector=new Detector();this.solver=new Solver();this.motion=new Motion();
  }
  reset(rt){
    this.matter.reset();this.idleVersion=-1;this.sand.reset();this.s=rt.store;rt.index.clear();
    this.s.beforeEdit=k=>wake(this.s,k);
    this.solver.previous.size=this.solver.current.size=0;
    this.gravity=rt.scene.gravity??820;
    this.laboratory=rt.scene.indexOnly;rt.index.separateSand=!this.laboratory;
  }
  get bytes(){return this.matter.bytes+this.matter.rows.bytes+this.solver.network.bytes+this.solver.network.rows.bytes+this.solver.chains.bytes+this.solver.chains.eq.bytes+(this.soft?this.soft.bytes+this.soft.rows.bytes+this.soft.groups.bytes:0)+this.sand.bed.reactions.bytes+this.sand.bed.path.bytes+this.sand.bed.path.body.bytes+this.sand.bytes+this.cache.bytes+this.cache.faces.bytes+this.plan.bytes+this.solver.bytes+this.solver.frontier.bytes+this.solver.support.bytes+this.solver.current.bytes+this.solver.previous.bytes}
  predict(rt,first){
    const plan=this.plan;
    const s=this.s,b=s.rigid,q=rt.index.sweep,p=s.slots;
    q.reserve(s.next);
    // Physical grains have their own compact index. Never duplicate
    // their edges in the persistent rigid contact graph.
    let retained=0;
    for(let n=0;n<s.edits;n++){
      const k=p.edits[n],layer=p.layer[k];
      if(layer===2&&!q.layer[k]){p.queued[k]=0;continue}
      p.edits[retained++]=k;
      if(layer>1){
        const z=s.layers[layer],i=p.row[k];
        bounds(q,k,z,i,z.x[i],z.y[i],0);
      }
    }
    s.edits=retained;
    let moving=0;
    for(let i=0;i<b.size;i++){
      const k=b.slot[i];
      const dt=plan.left[i];if(!dt||plan.lag[i])continue;
      if(b.sleep[i]&&!p.queued[k]&&!q.travel[k])continue;
      const x=b.px[i]=b.x[i],y=b.py[i]=b.y[i],a=b.pa[i]=b.angle[i];
      if(!b.sleep[i]){
        b.x[i]+=b.vx[i]*dt;b.y[i]+=b.vy[i]*dt;b.angle[i]+=b.spin[i]*dt;plan.live[moving++]=i;
      }
      if(b.angle[i]!==a||first){
        b.cos[i]=Math.cos(b.angle[i]);b.sin[i]=Math.sin(b.angle[i]);
      }
      bounds(q,k,b,i,x,y,a);
      const m=Math.max(skin,Math.min(1.1,.18*Math.min(b.r[i],b.halfY[i])));
      const l=plan.l[i]=q.l[k]-m,t=plan.t[i]=q.t[k]-m;
      const h=plan.right[i]=q.h[k]+m,d=plan.d[i]=q.d[k]+m;
      q.travel[k]=1-b.sleep[i];
      // Tight sweeps live in plan. The spatial proxy is a reusable guard.
      // During a tick it also covers every earlier segment of this path.
      const fit=!p.queued[k]&&q.layer[k]===1&&l>=q.oldL[k]&&t>=q.oldT[k]&&h<=q.oldH[k]&&d<=q.oldD[k];
      if(fit&&(!first||q.oldH[k]-q.oldL[k]<h-l+5&&q.oldD[k]-q.oldT[k]<d-t+5)){
        q.l[k]=q.oldL[k];q.t[k]=q.oldT[k];q.h[k]=q.oldH[k];q.d[k]=q.oldD[k];
        rt.frame.reused++;continue;
      }
      q.l[k]=first?l-.7:Math.min(q.oldL[k],l-.7);
      q.t[k]=first?t-.7:Math.min(q.oldT[k],t-.7);
      q.h[k]=first?h+.7:Math.max(q.oldH[k],h+.7);
      q.d[k]=first?d+.7:Math.max(q.oldD[k],d+.7);
      s.touch(k);
    }
    if(moving)s.version++;
    plan.liveCount=moving;return moving;
  }
  index(rt){
    const f=rt.frame,z=rt.index,t=rt.time();
    z.update(this.s);
    const u=rt.time();f.spatial+=u-t;
    const p=z.search();f.neighbors+=rt.time()-u;
    f.chunks+=z.dirty.size;f.checks+=p.checks;f.nodes+=p.nodes;f.candidates+=p.size;
    return p;
  }
  // Projection can push an otherwise finished island outside its
  // predicted sweep. Publish that segment before retiring its clock.
  corrections(rt){
    const s=this.s,b=s.rigid,r=this.solver,q=rt.index.sweep,plan=this.plan;
    for(let i=0;i<b.size;i++){
      if(!plan.h[i]||plan.left[i]||b.sleep[i])continue;
      const dx=r.dx[i],dy=r.dy[i],da=r.da[i];
      if(Math.max(Math.abs(dx),Math.abs(dy))+Math.abs(da)*b.radius[i]<
         Math.max(skin,Math.min(1.1,.18*Math.min(b.r[i],b.halfY[i]))))continue;
      const k=b.slot[i];
      bounds(q,k,b,i,b.x[i]-dx,b.y[i]-dy,b.angle[i]-da);
      q.l[k]=Math.min(q.l[k],q.oldL[k]);q.h[k]=Math.max(q.h[k],q.oldH[k]);
      q.t[k]=Math.min(q.t[k],q.oldT[k]);q.d[k]=Math.max(q.d[k],q.oldD[k]);
      if(q.l[k]!==q.oldL[k]||q.h[k]!==q.oldH[k]||q.t[k]!==q.oldT[k]||q.d[k]!==q.oldD[k])s.touch(k);
    }
    if(!s.edits)return false;
    const p=this.index(rt),row=s.slots.row;
    for(let n=0;n<p.count;n++){
      const e=p.fresh[n],a=plan.root(row[p.a[e]]),z=plan.root(row[p.b[e]]);
      if(a!==z){plan.join(a,z);plan.replay[plan.root(a)]=1;plan.rewind=true}
    }
    if(!plan.rewind)return false;
    plan.sync(s,rt.frame,true);
    return true;
  }
  // Input and scene edits run first. Direct velocity writes are also
  // supported. No schedules, sand grid queries or solves in a sleeping world.
  dormant(s){
    const b=s.rigid,g=s.sand;
    if(s.version!==this.idleVersion||s.edits||this.gravity!==this.idleGravity)return false;
    for(let i=0;i<b.size;i++)if(!b.sleep[i]||b.vx[i]||b.vy[i]||b.spin[i])return false;
    for(let i=0;i<g.size;i++)if(g.vx[i]||g.vy[i]||!this.sand.q.sleep[i+1])return false;
    return true;
  }
  separating(c,b,offset){
    for(let k=offset;k<c.size;k++){
      const i=c.i[k],j=c.j[k];
      if(c.sep[k]<=0||Math.abs(c.y[k])>.1||
         (b.vx[j]-b.vx[i])*c.x[k]+(b.vy[j]-b.vy[i])*c.y[k]+
         b.spin[j]*c.armB[k]-b.spin[i]*c.armA[k]<0)return false;
    }
    return true;
  }
  step(rt,tick,dt){
    const f=rt.frame,s=this.s,b=s.rigid,d=this.detector,r=this.solver,rows=s.slots.row;
    if(this.laboratory){
      this.motion.step(rt,tick,dt);this.index(rt);rt.contacts=null;return;
    }
    d.selective=r.gameMode&&!this.softSteps;
    d.stats=f;d.bed=s.sand.size?this.sand.supported.revision:null;
    const held=this.grip.row(),inv=held>=0?b.ii[held]:0;
    r.held=held;
    if(d.selective&&held<0&&this.dormant(s)){
      rt.index.dirty.begin();rt.active=rt.contacts=f.sandActive=0;f.idleSteps++;return;
    }
    this.idleVersion=-1;
    const plan=this.plan;
    for(let i=0;i<b.size;i++)if(b.sleep[i]&&(b.vx[i]||b.vy[i]||b.spin[i]))wake(s,b.slot[i]);
    if(s.sand.size){this.sand.prepare(rt,dt);this.sand.trace.begin(b)}
    else if(this.sand.version!==-1){
      const ids=this.sand.supported.revision;
      for(let i=0;i<b.size;i++)if(ids[i]===b.revision[i])wake(s,b.slot[i]);
      this.sand.reset();
    }
    if(r.matterMode)return this.matter.tick(this,rt,dt,held);
    if(held>=0&&(!this.grip.free||this.grip.group.length))b.ii[held]=0;
    this.grip.lock(true);
    r.pointer=d.selective&&held>=0&&!this.grip.group.length?this.pointer:null;
    if(r.pointer)r.pointer.start(b,held,this.grip,dt,this.gravity);
    plan.begin(s,dt,d.selective&&!s.sand.size);
    const started=rt.time(),baseRows=f.positionRows;
    let first=true,finished=0;
    for(;;){
      const moving=this.predict(rt,first);
      const p=this.index(rt);
      if(!moving&&first){rt.active=rt.contacts=0;break}
      const start=rt.time();
      // Guards of sleeping neighbours remain indexed. A late overlap
      // between different clocks restarts only the joined component.
      const end=first?p.rigidCount:p.count;
      for(let n=0;n<end;n++){
        const edge=first?p.rr[n]:p.fresh[n];
        plan.join(rows[p.a[edge]],rows[p.b[edge]]);
      }
      first=false;
      if(!plan.sync(s,f)){f.detect+=rt.time()-start;continue;}
      for(let n=0;n<p.count;n++)p.inBatch[p.fresh[n]]=0;
      p.count=0;
      if(plan.local){
        plan.busy=plan.round>=3||f.positionRows-baseRows>5000||rt.time()-started>8;
        plan.focus(b,held);
      }
      const sparse=d.selective&&moving*4<b.size;
      const candidates=sparse?p.gather(b,rt.index.sweep,plan):p.rigidCount;
      const edges=sparse?p.fresh:p.rr;
      f.retired+=p.rigidCount-candidates;
      for(let n=0;n<candidates;n++){
        const edge=edges[n],i=rows[p.a[edge]],j=rows[p.b[edge]];
        if(!plan.left[i]||b.sleep[i]&&b.sleep[j])continue;
        if(plan.l[i]>plan.right[j]||plan.l[j]>plan.right[i]||plan.t[i]>plan.d[j]||plan.t[j]>plan.d[i])continue;
        p.include(edge);
        const g=plan.parent[i];d.limit=plan.limit[g];
        if(plan.local&&!plan.complex[g]){
          const span=Math.min(b.r[i],b.halfY[i],b.r[j],b.halfY[j]);
          const rate=(plan.travel[i]+plan.travel[j])/span;
          if(rate>plan.rate[g])plan.rate[g]=rate;
          if(rate<((plan.hot[i]===2||plan.hot[j]===2) ? .35 : .5)){f.fastSkip++;continue}
          if(rate>=.5){
            if(plan.travel[i]>=plan.travel[j])plan.hot[i]=2;else plan.hot[j]=2;
          }
          if(plan.rounds[g]>=8)continue; // Last pass uses swept contact planes.
          d.sweep(s,i,j);
        }else if(d.selective)d.sweep(s,i,j);
        else d.pair(s,i,j,true);
        if(d.limit<plan.limit[g]){
          plan.limit[g]=d.limit;plan.source[g]=b.shape[i]===2&&b.shape[j]===2?1:2;
        }
      }
      for(let a=0;a<moving;a++){
        const i=plan.live[a],g=plan.parent[i];
        if(plan.local&&!plan.complex[g]){
          const rate=plan.travel[i]/Math.min(b.r[i],b.halfY[i]);
          if(rate>plan.rate[g])plan.rate[g]=rate;
          if(rate<.24||plan.rounds[g]>=8)continue;
        }
        d.limit=plan.limit[g];d.walls(s,i,this.w,this.h,true);
        if(d.limit<plan.limit[g]){plan.limit[g]=d.limit;plan.source[g]=3}
      }
      if(s.sand.size)this.sand.constrain(b,plan,null);
      if(plan.local)plan.zone(p,rows,b);
      const more=plan.advance(b,f,this.gravity);
      if(more)f.ccd++;
      // Sparse gathers cover new sweeps. On the closing pass restore all
      // deferred edges in that component, including sleeping supports.
      if(plan.local&&plan.round&&sparse){
        let closing=false;
        for(let i=0;i<b.size&&!closing;i++)closing=plan.left[i]>0&&plan.limit[plan.parent[i]]===1;
        if(closing)for(let n=0;n<p.rigidCount;n++){
          const e=p.rr[n],i=rows[p.a[e]],j=rows[p.b[e]];
          if(plan.left[i]&&plan.limit[plan.parent[i]]===1&&(!b.sleep[i]||!b.sleep[j])&&
            plan.l[i]<=plan.right[j]&&plan.l[j]<=plan.right[i]&&plan.t[i]<=plan.d[j]&&plan.t[j]<=plan.d[i])p.include(e);
        }
      }
      const c=d.out=r.begin(s,plan);c.drive=r.pointer;this.cache.reserve(p.high+1);
      const cacheBefore=f.cacheMs,stamp=rt.time();
      for(let n=0;n<p.count;n++){
        const edge=p.fresh[n],a=p.a[edge],z=p.b[edge],i=rows[a],j=rows[z];
        if(plan.lag[i]||plan.lag[j]||b.sleep[i]&&b.sleep[j])continue;
        d.passive=b.sleep[i]||b.sleep[j];
        const before=c.real,offset=c.size,blocks=c.blocks,hits=c.hits;
        const g=plan.parent[i];
        const swept=plan.local&&plan.rounds[g]>=8&&plan.limit[g]===1&&!plan.complex[g]&&
          d.barrier(s,i,j);
        if(!swept)this.cache.detect(d,s,i,j,edge,f);
        if(c.real>before){
          if(d.selective&&d.passive&&held!==i&&held!==j&&this.separating(c,b,offset)){
            c.size=offset;c.real=before;c.blocks=blocks;c.hits=hits;continue;
          }
          if(b.sleep[i]){if(!plan.partial||plan.limit[g]===1)p.activate(s,a,rt.index.sweep);wake(s,a)}
          if(b.sleep[j]){if(!plan.partial||plan.limit[g]===1)p.activate(s,z,rt.index.sweep);wake(s,z)}
        }
      }
      // Sampled diagnostic cannot exceed the enclosing pair batch,
      // including when a timer tick or GC happens during a probe.
      const batch=rt.time()-stamp;
      f.pairMs+=batch;
      f.cacheMs=Math.min(f.cacheMs,cacheBefore+batch);
      for(let i=0;i<b.size;i++)if(plan.left[i]&&!plan.lag[i]&&!b.sleep[i])d.walls(s,i,this.w,this.h,false);
      if(s.sand.size)this.sand.constrain(b,plan,c);
      const t=rt.time();f.detect+=t-start;
      if(this.softSteps){
        this.soft??=new SoftStep();this.soft.bed=this.sand.bed;
        r.solve(b,f,this.soft,this.softSteps,this.gravity);
      }
      else r.solve(b,f,null,0,this.gravity);
      if(d.selective&&r.spreadSize&&!plan.partial)spread(rt,r,this.w,this.h,f);
      if(s.sand.size&&this.sand.bed.ready)this.sand.bed.collect(c);
      if(s.sand.size)this.sand.trace.record(b,plan);
      if(finished)c.retain();
      finished=0;
      for(let i=0;i<b.size;i++){
        plan.left[i]-=plan.h[i];plan.cold[i]=0;
        if(!plan.left[i])finished++;
      }
      f.warm+=c.hits;f.points+=c.real;f.substeps++;f.depth=Math.max(f.depth,c.depth);
      f.peakContacts=Math.max(f.peakContacts,c.real);
      f.solve+=rt.time()-t;
      if(this.corrections(rt))continue;
      if(!more){
        const sleepStart=rt.time();
        rt.active=r.sleep(s,held,this.gravity);f.islands=r.islands;rt.contacts=0;
        for(let k=0;k<c.size;k++)if(c.sep[k]<=skin)rt.contacts++;
        f.peakContacts=Math.max(f.peakContacts,rt.contacts);
        f.solve+=rt.time()-sleepStart;
      }
      if(!more)break;
    }
    if(s.sand.size)this.sand.step(rt,dt);
    if(d.selective&&!rt.active&&held<0){
      let valid=true;
      for(let i=1;i<=s.sand.size&&valid;i++)valid=this.sand.valid(i);
      if(valid){this.idleVersion=s.version;this.idleGravity=this.gravity}
    }
    this.grip.lock(false);if(held>=0)b.ii[held]=inv;
    if(this.grip.final)this.grip.detach();
  }
}
