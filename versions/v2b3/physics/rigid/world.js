import {Materials} from '../materials/system.js';
import {MatterStep} from './matter-step.js';
import {Granular} from '../sand/granular.js';
import {ManifoldCache} from './manifold.js';
import {Schedule} from './schedule.js';
import {bounds,Motion} from '../core/motion.js';
import {Detector,skin} from './collision.js';
import {Islands,wake} from './sleep.js';

export class World {
  constructor(grip){
    this.id='rigid';
    this.grip=grip;
    this.plan=new Schedule();
    this.cache=new ManifoldCache();
    this.matter=new MatterStep();this.materials=new Materials();
    this.detector=new Detector();
    this.solver=new Islands();
    this.motion=new Motion();
    this.sand=null;

  }
  reset(rt){
    this.w=rt.indexWidth;this.h=rt.indexHeight;
    if(this.sand&&(this.sand.w!==this.w||this.sand.h!==this.h))this.sand=null;
    if(rt.store.sand.size&&!this.sand)this.sand=new Granular(this.w,this.h);
    this.materials.reset(rt);this.matter.reset();this.idleVersion=-1;this.sand?.reset();this.s=rt.store;rt.index.clear();
    this.s.supportIndex=rt.index;this.s.resolver=this.matter;
    this.s.beforeEdit=k=>wake(this.s,k);
    this.s.onCompact=(from,to)=>this.compact(from,to);
    this.lastGravity=rt.scene.gravity??820;
    // Each rigid proxy needs one leaf and at most one internal node.
    rt.index.tree.reserve(2*this.s.rigid.size);
    rt.index.sweep.reserve(this.s.next);
    this.solver.previous.size=this.solver.current.size=0;
    this.gravity=rt.scene.gravity??820;
    this.laboratory=rt.scene.indexOnly;rt.index.separateSand=!this.laboratory;
  }
  // Slot-based pairs and sleep links survive a swap. Transfer the
  // row-indexed caches without waking the unrelated last body.
  compact(from,to){
    const m=this.matter;
    for(const bank of [m,m.guard,this.plan]){
      if(from>=bank.capacity)continue;
      for(const field of bank.keys)bank[field][to]=bank[field][from];
    }
    if(this.sand){
      const ids=this.sand.supported;
      for(const field of ids.keys)ids[field][to]=ids[field][from];
    }
  }
  get bytes(){
    const m=this.matter,r=this.solver,s=this.sand;
    const sand=s?s.bytes+s.bed.reactions.bytes+s.bed.path.bytes+s.bed.path.body.bytes:0;
    return this.materials.bytes+sand+this.plan.bytes+r.bytes+r.patch.detector.bytes+r.links.byteLength+r.valid.byteLength+r.current.bytes+r.previous.bytes+r.current.patches.bytes+r.previous.patches.bytes+
      r.current.edgeHead.byteLength+r.previous.edgeHead.byteLength+
      this.cache.bytes+this.cache.faces.bytes+this.detector.bytes+m.bytes+m.rows.bytes+m.path.bytes+m.path.routes.bytes+m.guard.bytes+m.guard.events.bytes;
  }
  predict(rt){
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
    const dt=plan.dt;
    for(let n=0;n<b.active;n++){
      const i=b.live[n],k=b.slot[i];
      const x=b.px[i]=b.x[i],y=b.py[i]=b.y[i],a=b.pa[i]=b.angle[i];
      b.x[i]+=b.vx[i]*dt;b.y[i]+=b.vy[i]*dt;b.angle[i]+=b.spin[i]*dt;
      // Cache the trigonometry by actual angle, including locked grips,
      // CCD changes and arbitrary initial rotations.
      if(b.cached[i]!==b.angle[i]){
        b.cached[i]=b.angle[i];
        b.cos[i]=Math.cos(b.angle[i]);b.sin[i]=Math.sin(b.angle[i]);
      }
      bounds(q,k,b,i,x,y,a,true);
      const m=Math.max(skin,Math.min(1.1,.18*Math.min(b.r[i],b.halfY[i])));
      const l=plan.l[i]=q.l[k]-m,t=plan.t[i]=q.t[k]-m;
      const h=plan.right[i]=q.h[k]+m,d=plan.d[i]=q.d[k]+m;

      // Tight sweeps live in plan. The spatial proxy is a reusable guard.
      // CCD widens the proxy locally if a projected path escapes.
      const fit=!p.queued[k]&&q.layer[k]===1&&l>=q.oldL[k]&&t>=q.oldT[k]&&h<=q.oldH[k]&&d<=q.oldD[k];
      if(fit&&(q.oldH[k]-q.oldL[k]<h-l+5&&q.oldD[k]-q.oldT[k]<d-t+5)){
        q.l[k]=q.oldL[k];q.t[k]=q.oldT[k];q.h[k]=q.oldH[k];q.d[k]=q.oldD[k];
        if(rt.frame.detail)rt.frame.reused++;continue;
      }
      q.l[k]=l-.7;q.t[k]=t-.7;
      q.h[k]=h+.7;q.d[k]=d+.7;
      s.touch(k);
    }
    if(b.active)s.version++;
  }
  index(rt){
    const f=rt.frame,z=rt.index;
    if(!this.s.edits){
      z.dirty.begin();
      return z.pairs;
    }
    const start=f.detail?rt.time():0;
    z.update(this.s);
    const middle=f.detail?rt.time():0;
    const p=z.search(f.detail);
    if(f.detail){
      f.spatial+=middle-start;f.neighbors+=rt.time()-middle;
      f.chunks+=z.dirty.size;f.checks+=p.checks;f.nodes+=p.nodes;
    }
    return p;
  }
  dormant(s){
    return !s.rigid.active&&!s.edits&&this.idleVersion===s.version&&this.idleGravity===this.gravity;
  }
  step(rt,tick,dt){
    const s=this.s,b=s.rigid;
    if(this.laboratory){
      this.motion.step(rt,tick,dt);this.index(rt);rt.contacts=null;return;
    }
    if(this.gravity!==this.lastGravity){
      for(let i=0;i<b.size;i++)if(b.sleep[i])wake(s,b.slot[i]);
      this.lastGravity=this.gravity;
    }
    if(this.materials.dust.count){
      this.materials.dust.advance(dt);s.version++;
    }
    if(this.dormant(s)&&!this.materials.moving.size&&!this.materials.pulses.size){
      rt.index.dirty.begin();rt.active=rt.contacts=0;
      if(rt.frame.detail)rt.frame.idleSteps++;
      return;
    }
    this.idleVersion=-1;
    const held=this.solver.held=this.grip.row();
    if(s.sand.size){
      this.sand??=new Granular(this.w,this.h);
      this.sand.prepare(rt,dt);
      this.sand.trace.begin(b);
    }else if(this.sand&&this.sand.version!==-1){
      const ids=this.sand.supported.revision;
      for(let i=0;i<b.size;i++)if(ids[i]===b.revision[i])wake(s,b.slot[i]);
      this.sand.reset();
    }
    this.matter.tick(this,rt,dt,held);
    // Topology changes only here, after CCD, sleep and sand, before
    // the next fixed step or render. No stale row survives the commit.
    if(s.reactive)this.materials.finish(rt);
  }
}
