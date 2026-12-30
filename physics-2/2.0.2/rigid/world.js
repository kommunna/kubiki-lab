import {bounds,Motion} from '../core/motion.js';
import {Detector,skin} from './collision.js';
import {Solver,wake} from './solver.js';

export class World {
  constructor(grip,w,h){
    this.id='rigid';this.grip=grip;this.w=w;this.h=h;
    this.detector=new Detector();this.solver=new Solver();this.motion=new Motion();
  }
  reset(rt){
    this.s=rt.store;rt.index.clear();
    this.s.beforeEdit=k=>wake(this.s,k);
    this.solver.previous.size=this.solver.current.size=0;
    this.gravity=rt.scene.gravity??820;
    this.laboratory=rt.scene.indexOnly;
  }
  get bytes(){return this.solver.bytes+this.solver.support.bytes+this.solver.current.bytes+this.solver.previous.bytes}
  predict(rt,dt){
    const s=this.s,b=s.rigid,q=rt.index.sweep,p=s.slots;
    q.reserve(s.next);
    // Passive sand and water proxies only enter the index when edited.
    for(let n=0;n<s.edits;n++){
      const k=p.edits[n],layer=p.layer[k];
      if(layer>1){
        const z=s.layers[layer],i=p.row[k];
        bounds(q,k,z,i,z.x[i],z.y[i],0);
      }
    }
    let moving=0;
    for(let i=0;i<b.size;i++){
      const k=b.slot[i];
      if(b.sleep[i]&&(b.vx[i]||b.vy[i]||b.spin[i]))wake(s,k);
      if(b.sleep[i]&&!p.queued[k]&&!q.travel[k])continue;
      const x=b.px[i]=b.x[i],y=b.py[i]=b.y[i],a=b.pa[i]=b.angle[i];
      if(!b.sleep[i]){
        b.x[i]+=b.vx[i]*dt;b.y[i]+=b.vy[i]*dt;b.angle[i]+=b.spin[i]*dt;moving++;
      }
      b.cos[i]=Math.cos(b.angle[i]);b.sin[i]=Math.sin(b.angle[i]);
      bounds(q,k,b,i,x,y,a);
      // An overlap here is only a candidate. The extra margin lets a
      // split impulse reach a neighbouring support in the same solve.
      const m=Math.max(skin,Math.min(1.1,.18*Math.min(b.r[i],b.halfY[i])));
      q.l[k]-=m;q.h[k]+=m;q.t[k]-=m;q.d[k]+=m;
      q.travel[k]=1-b.sleep[i];s.touch(k);
    }
    if(moving)s.version++;
    return moving;
  }
  index(rt){
    const f=rt.frame,z=rt.index,t=rt.time();
    z.update(this.s);
    const u=rt.time();f.spatial+=u-t;
    const p=z.search();f.neighbors+=rt.time()-u;
    f.chunks+=z.dirty.size;f.checks+=p.checks;f.nodes+=p.nodes;f.candidates+=p.size;
    return p;
  }
  step(rt,tick,dt){
    const f=rt.frame,s=this.s,b=s.rigid,d=this.detector,r=this.solver,rows=s.slots.row;
    if(this.laboratory){
      this.motion.step(rt,tick,dt);this.index(rt);rt.contacts=null;return;
    }
    const held=this.grip.row(),inv=held>=0?b.ii[held]:0;
    if(held>=0&&(!this.grip.free||this.grip.group.length))b.ii[held]=0;
    this.grip.lock(true);
    let left=dt;
    while(left>0){
      const moving=this.predict(rt,left);
      const p=this.index(rt);
      if(!moving){rt.active=rt.contacts=0;break}
      const start=rt.time();
      d.limit=1;
      for(let n=0;n<p.count;n++){
        const edge=p.fresh[n],i=rows[p.a[edge]],j=rows[p.b[edge]];
        if(!b.sleep[i]||!b.sleep[j])d.pair(s,i,j,true);
      }
      for(let i=0;i<b.size;i++)if(!b.sleep[i])d.walls(s,i,this.w,this.h,true);
      const sub=left*d.limit;
      if(!(sub>0&&left-sub<left))throw Error('Нулевой шаг CCD');
      if(d.limit<1)f.ccd++;
      for(let i=0;i<b.size;i++)if(!b.sleep[i]){
        if(d.limit<1){
          b.x[i]=b.px[i]+sub*b.vx[i];b.y[i]=b.py[i]+sub*b.vy[i];b.angle[i]=b.pa[i]+sub*b.spin[i];
          b.cos[i]=Math.cos(b.angle[i]);b.sin[i]=Math.sin(b.angle[i]);
        }
        b.vy[i]+=this.gravity*sub;
      }
      const c=d.out=r.begin(s,sub);
      for(let n=0;n<p.count;n++){
        const edge=p.fresh[n],a=p.a[edge],z=p.b[edge],i=rows[a],j=rows[z];
        if(b.sleep[i]&&b.sleep[j])continue;
        d.passive=b.sleep[i]||b.sleep[j];
        const before=c.real;
        d.pair(s,i,j,false);
        if(c.real>before){
          if(b.sleep[i]){p.activate(s,a,rt.index.sweep);wake(s,a)}
          if(b.sleep[j]){p.activate(s,z,rt.index.sweep);wake(s,z)}
        }
      }
      for(let i=0;i<b.size;i++)if(!b.sleep[i])d.walls(s,i,this.w,this.h,false);
      const t=rt.time();f.detect+=t-start;
      r.solve(b);
      left-=sub;
      if(!left)rt.active=r.sleep(s,held);
      f.solve+=rt.time()-t;
      f.peakContacts=Math.max(f.peakContacts,c.real);f.warm+=c.hits;f.points+=c.real;f.islands=r.islands;f.substeps++;
      f.depth=Math.max(f.depth,c.depth);rt.contacts=c.real;
    }
    this.grip.lock(false);if(held>=0)b.ii[held]=inv;
  }
}
