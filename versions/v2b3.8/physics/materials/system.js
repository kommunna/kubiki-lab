import {WOOD,IRON,POLYGON,BOX,Columns} from '../core/store.js';
import {wake} from '../rigid/sleep.js';
import {contains} from '../rigid/contour.js';
import {profiles,localLaw} from './profiles.js';
import {Loads} from './loads.js';
import {fracturePlan,front,weaken,detach} from './fracture.js';
import {tiny,sample} from './timber.js';
import {History,CUT_WINDOW} from './history.js';
import {Dust} from './dust.js';
import {Beam} from './metal.js';
import {Scratch,provision} from './pool.js';

function occupied(g,x,y){
  x-=g.cx;y-=g.cy;
  if(!contains(g.points,x,y))return false;
  for(let n=1;n<g.rings.length;n++)if(contains(g.rings[n],x,y))return false;
  return true;
}
function shiftGrip(hand,id,dx,dy,c,s){
  if(hand.handle===id){hand.u-=dx;hand.v-=dy}
  for(const entry of hand.group)if(entry.h===id){
    entry.dx+=c*dx-s*dy;entry.dy+=s*dx+c*dy;
  }
}
function pose(b,i,x,y,a,c,s,vx,vy,spin){
  b.px[i]=b.x[i]=x;b.py[i]=b.y[i]=y;
  b.pa[i]=b.angle[i]=b.cached[i]=a;b.cos[i]=c;b.sin[i]=s;
  b.vx[i]=vx;b.vy[i]=vy;b.spin[i]=spin;
}
function area(s,i){
  const b=s.rigid;
  return b.geometry[i]?s.shapes[b.geometry[i]].area:
    b.shape[i]===2?Math.PI*b.r[i]**2:4*b.r[i]*b.halfY[i];
}
export class Materials {
  loads=new Loads();
  history=new History();dust=new Dust();expired=[];
  pieces=[];extra=0;freeStates=[];states=[];moving=new Set();plans=new Map();cuts=[];
  pulses=new Columns({id:Float64Array,x:Float64Array,y:Float64Array,nx:Float64Array,ny:Float64Array,power:Float64Array});
  pool=new Scratch();hit={};touched=0;total=0;broken=0;
  reset(rt){
    this.rt=rt;
    this.s=this.loads.store=rt.store;
    this.s.materials=this;
    this.pieces.length=this.extra=this.freeStates.length=this.states.length=this.cuts.length=this.pulses.size=0;
    this.plans.clear();this.moving.clear();
    this.expired.length=this.dust.count=this.dusted=this.dustMass=this.chips=0;
    if(rt.store.reactive)this.history.reserve(rt.store.next);
    this.stateBytes=this.total=this.broken=this.rejected=this.deformed=this.touched=0;
    this.spareIndex=this.spareTarget=0;
  }
  // Optional slack work. A burst can grow the next scratch buffers
  // before the following wave. One cursor, no backlog of deferred cuts.
  spare(rt){
    const target=this.spareTarget;
    if(!target)return;
    const w=rt.world;
    switch(this.spareIndex++){
      case 0:w.matter.guard.events.reserve(target+1);break;
      case 1:w.solver.previous.reservePatches(target);break;
      case 2:w.solver.current.reservePatches(target);break;
      case 3:this.pulses.reserve(target);this.spareTarget=this.spareIndex=0;
    }
  }
  get bytes(){
    return this.history.bytes+this.dust.bytes+this.stateBytes+this.pulses.bytes+this.pool.bytes+this.loads.bytes;
  }
  forget(slot){
    const a=this.states[slot];
    if(!a)return;
    if(a.beam){this.stateBytes-=a.beam.bytes;this.pool.put(a.beam.block)}
    if(a.front)this.stateBytes-=a.front.health.byteLength;
    a.front=a.beam=null;a.q=a.v=0;
    this.freeStates.push(a);
    this.states[slot]=null;this.moving.delete(slot);
  }
  // An explicit player/fixture hammer blow. The body receives linear
  // and angular impulse once. No direct commands to create a fragment.
  strike(i,u,v,power=1620,nx=0,ny=1){
    const s=this.s,b=s.rigid,k=b.slot[i];
    if(!profiles[b.material[i]])return;
    wake(s,k);
    const c=b.cos[i],sn=b.sin[i],x=c*u-sn*v,y=sn*u+c*v;
    const arm=x*ny-y*nx,inv=b.im[i]+.25*b.ii[i]*arm*arm;
    const impulse=.115*power/inv;
    b.vx[i]+=nx*impulse*b.im[i];b.vy[i]+=ny*impulse*b.im[i];
    b.spin[i]+=arm*impulse*b.ii[i]*.25;
    const q=this.pulses,z=q.size++;
    if(z===q.capacity)q.reserve(z+1);
    q.id[z]=s.slots.id[k];q.x[z]=x;q.y[z]=y;q.nx[z]=nx;q.ny[z]=ny;
    q.power[z]=impulse*inv/.115;
  }
  wave(){
    const b=this.s.rigid;
    this.pulses.reserve(this.pulses.size+b.size);
    for(let i=0;i<b.size;i++)if(b.material[i]===WOOD){
      this.strike(i,0,0,1620,0,1);
    }
  }
  state(k,b,i){
    let a=this.states[k];
    if(a&&a.revision!==b.revision[i]){this.forget(k);a=null}
    if(!a){
      a=this.freeStates.pop()??{revision:0,q:0,v:0,dx:0,dy:0,beam:null,front:null};
      a.revision=b.revision[i];this.states[k]=a;
    }
    return a;
  }
  apply(i,f){
    const s=this.s,b=s.rigid,l=this.loads,k=b.slot[i],base=profiles[b.material[i]];
    if(!base)return;
    const p=l.power[i],pressure=l.back[i];
    const id=s.slots.id[k],hand=this.rt.grip,t=this.rt.clock.tick;
    if(b.material[i]===WOOD&&s.stock.chip[k]){
      if(t-s.stock.born[k]>=CUT_WINDOW&&l.collision[i]>=base.chipImpact&&
         id!==hand.handle&&!hand.group.some(entry=>entry.h===id)){
        this.expired.push(id);
        return;
      }
    }
    if(!s.sampleMaterial&&p<base.onset*.55&&pressure<24)return;
    const source=l.source[i];
    const drive=source===3&&!pressure?0:p;
    const squeeze=l.press[i]||(pressure>18?Math.sqrt(p*pressure):0);
    const shock=source===1||source>=4?drive:0;
    // A one-sided overlap already being projected apart can flex a
    // surface, but only opposed reactions can sustain compression.
    const sustained=squeeze;
    const force=Math.max(shock,sustained,source===2?drive*.45:0);
    if(!s.sampleMaterial&&force<base.onset*.55)return;
    const h=l.local(i,this.hit),law=localLaw(s,i,h.x,h.y,base);
    if(force<law.onset*.55)return;
    const size=b.material[i]===WOOD?area(s,i):0;
    this.touched++;
    if(b.material[i]===IRON){
      const a=this.spring(k,b,i,h,law,force);
      if(force<law.onset)return;
      // Gauge is measured in the material frame. A slender free span
      // bends at much less load than a thick cold billet. Only a
      // genuine shock or opposed load can leave a permanent dent.
      const gauge=2*Math.min(b.r[i],b.halfY[i]);
      const aspect=Math.max(b.r[i],b.halfY[i])*2/gauge;
      const section=.69+.39*Math.pow(gauge/20,1.35);
      const leverage=1+Math.min(1.35,(aspect-1)*.105)*(.42+h.bend);
      const limit=law.yield*section/leverage;
      const history=this.history;
      history.open(k,id);
      const plast=Math.max(0,shock/limit-1);
      const bend=Math.max(0,sustained/limit-1);
      const yieldRatio=Math.max(history.impact(k,t,h,l.other[i],plast,false,false),
        history.pressure(k,t,bend));
      // A broad, centred bearing squeezes a billet without a bending
      // moment. Do not excite a one-sided bending mode on every tick.
      const alongX=Math.abs(h.nx)>.999,alongY=Math.abs(h.ny)>.999;
      if(l.press[i]&&!shock&&!a.beam&&b.shape[i]===BOX&&(alongX||alongY)&&
         l.patch[i]>=1.4*(alongX?b.halfY[i]:b.r[i])&&
         Math.abs(alongX?h.y:h.x)<.12*gauge){
        if(yieldRatio>0)this.forge(i,k,a,alongX,yieldRatio,f);
        return;
      }
      // A sub-yield tap excites the existing render spring only. Never
      // suppress a local yield, including the leverage of a bent strip.
      if(!a.beam&&!yieldRatio&&force<law.elasticLimit)return;
      if(!a.beam){a.beam=new Beam(s,i,this.pool);this.stateBytes+=a.beam.bytes}
      const beam=a.beam;
      if(this.rt.grip.handle===s.slots.id[k]&&beam.anchor!==this.rt.grip.serial){
        beam.anchor=this.rt.grip.serial;
        beam.ax=this.rt.grip.u+beam.cx;beam.ay=this.rt.grip.v+beam.cy;
        beam.rest=beam.displacement(beam.ax,beam.ay);
      }
      const flow=shock>=limit?.56:h.source===3?.38:.23;
      beam.load(h,yieldRatio,flow);
      return;
    }
    if(size<6||s.stock.chip[k]||shock<law.onset*.58&&sustained<law.yield*.58){
      this.spring(k,b,i,h,law,force);return;
    }
    const along=sample(s,i,h);
    const length=2*Math.max(b.r[i],b.halfY[i]);
    const gauge=Math.min(2*Math.min(b.r[i],b.halfY[i]),size/length);
    const section=.78+.22*Math.sqrt(gauge/20);
    const cut=s.stock.born[k],young=cut>=0&&t-cut<CUT_WINDOW;
    const notch=cut<0?1:1-.23*b.wear[i]-.16*Math.max(0,1-size/160);
    const resistance=section*notch*(1+.21*h.knot-.17*h.rim);
    const opening=(.85+.22*along*along+.26*h.bend)*(h.tension?1.16:1);
    const impact=Math.max(0,(shock*opening/resistance-law.onset)/(law.rupture-law.onset));
    const press=Math.max(0,(sustained*opening/resistance-law.yield)/(law.crush-law.yield));
    const history=this.history,other=l.other[i];
    history.open(k,id);
    const sibling=young&&other&&s.planks[s.handles.get(other)]===s.planks[k];
    const pulse=history.impact(k,t,h,other,impact*impact,young,sibling);
    // Compare the two work targets rather than charging the same load
    // as pressure and again as a shock. A weak static clamp never creeps.
    // When a press breaks a board its fragments are still between the
    // same jaws. Translate the spent pressure to the child's section
    // before comparing peaks. An unloading or a new impact is independent.
    if(history.inherited[k]){
      if(t-history.last[k]<=CUT_WINDOW&&l.press[i]){
        const previous=Math.max(0,(history.inherited[k]*opening/resistance-law.yield)/(law.crush-law.yield));
        history.press[k]=Math.max(history.press[k],previous*previous);
        history.last[k]=t;
      }
      if(l.press[i]||t-history.last[k]>CUT_WINDOW)history.inherited[k]=0;
    }
    const compression=history.pressure(k,t,press*press);
    const work=Math.max(pulse,young&&t-cut<=1?0:compression);
    // Immediately separated blanks need neither an elastic state
    // nor insertion in, and removal from, the moving set.
    const a=work<1?this.spring(k,b,i,h,law,force):this.states[k];
    if(work<.001)return;
    let plan=a?.front?.plan;
    if(!plan){
      plan=fracturePlan(s,i,h,h.pattern,this.plans);
      if(!plan){if(work>=1)this.spring(k,b,i,h,law,force);return}
      if(work<1){a.front=front(plan,h.x,h.y);this.stateBytes+=a.front.health.byteLength}
    }
    b.damageRevision[i]++;s.version++;
    const crack=a?.front;
    if(work<1&&!weaken(crack,h,work))return;
    let parts=plan.parts;
    if(!parts){
      const t=f.detail?this.rt.time():0;
      parts=detach(plan,size);
      if(f.detail)f.geometryMs+=this.rt.time()-t;
    }
    if(!parts){
      if(crack){this.stateBytes-=crack.health.byteLength;a.front=null}
      if(work>=1)this.spring(k,b,i,h,law,force);
      this.rejected++;return;
    }
    this.pieces[i]=parts;
    this.extra+=parts.length-1;
    this.cuts.push(i);
  }
  // Uniform plastic upset at constant area. The change is proportional
  // to new work above yield. Preserve the material point under the hand.
  forge(i,k,a,alongX,work,f){
    const s=this.s,b=s.rigid,hand=this.rt.grip,id=s.slots.id[k];
    const start=f.detail?this.rt.time():0;
    const strain=Math.exp(-.09*Math.min(1,work));
    const scale=alongX?strain:1/strain;
    const im=b.im[i],x=b.r[i]*scale,y=b.halfY[i]/scale;
    s.reshape(id,BOX,x,y,0,true);
    b.im[i]=im;b.ii[i]=3*im/(x*x+y*y);
    if(hand.handle===id){hand.u*=scale;hand.v/=scale}
    a.revision=b.revision[i];
    this.deformed++;s.game?.metal(i,a);
    if(f.detail)f.geometryMs+=this.rt.time()-start;
  }
  spring(k,b,i,h,law,force){
    const a=this.state(k,b,i);
    a.dx=h.nx;a.dy=h.ny;
    a.v+=Math.min(.72,law.elastic*force*.019);
    this.moving.add(k);
    return a;
  }
  split(i){
    const s=this.s,b=s.rigid,k=b.slot[i],id=s.slots.id[k],hand=this.rt.grip;
    const parts=this.pieces[i];
    this.pieces[i]=null;
    const x=b.x[i],y=b.y[i],c=b.cos[i],sn=b.sin[i],angle=b.angle[i];
    const vx=b.vx[i],vy=b.vy[i],spin=b.spin[i],grain=b.grain[i],wear=b.wear[i];
    const inv=b.im[i],sum=parts.area;
    const plank=s.planks[k],stock=s.stock,x0=stock.x[k],y0=stock.y[k];
    const parent=this.loads.other[i],t=this.rt.clock.tick;
    // Keep the handle under the cursor. Otherwise retain the largest component.
    let keep=parts[0];
    for(const g of parts){
      if(hand.handle===id&&occupied(g,hand.u,hand.v)){keep=g;break}
      if(g.area>keep.area)keep=g;
    }
    const change=s.game?.beginSplit(k);
    for(const g of parts){
      const shape=g.box?0:s.register(g),kind=g.box?BOX:POLYGON,dx=c*g.cx-sn*g.cy,dy=sn*g.cx+c*g.cy;
      let j=i;
      if(g===keep){
        s.reshape(id,kind,g.x,g.y,shape);
        shiftGrip(hand,id,g.cx,g.cy,c,sn);
      }else{
        j=b.size;s.add(kind,WOOD,x+dx,y+dy,g.x,g.y,shape,plank);
      }
      pose(b,j,x+dx,y+dy,angle,c,sn,vx-spin*dy,vy+spin*dx,spin);
      b.im[j]=inv*sum/g.area;b.ii[j]=b.im[j]/g.inertia;
      b.grain[j]=grain;
      const slot=b.slot[j],child=s.slots.id[slot];
      stock.x[slot]=x0+g.cx;stock.y[slot]=y0+g.cy;stock.born[slot]=t;
      stock.chip[slot]=+tiny(g.area,g.x,g.y);this.chips+=stock.chip[slot];
      this.history.owner[slot]=0;this.history.open(slot,child);
      if(this.loads.press[i]){
        this.history.last[slot]=t;
        this.history.inherited[slot]=this.loads.press[i];
      }
      this.history.lastHit[slot]=t;this.history.other[slot]=parent;
      this.history.nx[slot]=this.loads.nx[i]*c+this.loads.ny[i]*sn;
      this.history.ny[slot]=this.loads.ny[i]*c-this.loads.nx[i]*sn;
      // Fracture leaves a weaker surface. Do not copy the open crack
      // itself into the children, which would split them without a load.
      b.wear[j]=wear+.22*(1-wear);
      if(change)s.game.fragment(change,j,g,g===keep);
    }
    if(change)s.game.endSplit(change);
    this.forget(k);this.total+=parts.length-1;this.broken++;
  }
  updateBeam(a,i,k,f){
    const beam=a.beam;
    if(beam.advance()){
      const rt=this.rt,s=this.s,b=s.rigid,id=s.slots.id[k];
      const start=f.detail?rt.time():0;
      // The exact pre-beam shape can itself be a previously yielded
      // polygon. Its own centroid, not the old cut offset, is the origin.
      const restore=beam.quiet&&!beam.plastic;
      const g=restore?beam.originalGeometry:beam.build();
      const cx=restore?0:g.cx,cy=restore?0:g.cy;
      const dx=cx-beam.cx,dy=cy-beam.cy,c=b.cos[i],v=b.sin[i],im=b.im[i];
      beam.cx=cx;beam.cy=cy;
      s.reshape(id,restore?beam.original:POLYGON,beam.originalW,beam.originalH,g?s.register(g):0,true);
      a.revision=b.revision[i];
      b.im[i]=im;b.ii[i]=restore?beam.originalII:im/g.inertia;
      b.x[i]+=c*dx-v*dy;b.y[i]+=v*dx+c*dy;
      shiftGrip(rt.grip,id,dx,dy,c,v);
      if(rt.grip.handle===id&&beam.anchor===rt.grip.serial){
        const flex=beam.displacement(beam.ax,beam.ay)-beam.rest;
        rt.grip.u=beam.ax-cx+(beam.vertical?flex:0);
        rt.grip.v=beam.ay-cy+(beam.vertical?0:flex);
      }
      this.deformed++;s.game?.metal(i,a);
      if(f.detail)f.geometryMs+=rt.time()-start;
    }
    if(beam.quiet>=2){
      this.stateBytes-=beam.bytes;this.pool.put(beam.block);
      a.beam=null;
    }
  }
  finish(rt){
    const s=this.s,b=s.rigid,l=this.loads,f=rt.frame;
    if(f.detail){
      f.impacts+=l.impacts;f.sampled+=l.samples;f.ccdHits+=l.ccd;
    }
    if(!l.count&&!this.pulses.size&&!this.moving.size)return;
    const start=f.detail?rt.time():0,g0=f.geometryMs;
    const q=this.pulses;
    for(let z=0;z<q.size;z++){
      const k=s.handles.get(q.id[z]);
      if(k)l.offer(s.slots.row[k],q.x[z],q.y[z],q.nx[z],q.ny[z],q.power[z],5);
    }
    this.pulses.size=0;
    this.extra=0;
    const previous=this.touched;
    for(let n=0;n<l.count;n++)this.apply(l.list[n],f);
    if(this.plans.size){
      for(const graph of this.plans.values())graph.parts=null;
      this.plans.clear();
    }
    const more=this.extra,marked=f.detail?rt.time():0,g1=f.geometryMs;
    for(const k of this.moving){
      const i=s.slots.row[k],a=this.states[k];
      if(this.pieces[i])continue;
      if(a.beam)this.updateBeam(a,i,k,f);
      a.v=(a.v-.39*a.q)*.57;a.q=Math.max(-.8,Math.min(.8,a.q+a.v));
      b.damageRevision[i]++;s.version++;
      if(!a.beam&&Math.abs(a.v)+Math.abs(a.q)<.018){
        a.q=a.v=0;
        if(a.front)this.moving.delete(k);
        else this.forget(k);
      }
    }
    const split=f.detail?rt.time():0;
    if(more){
      provision(rt,more);
      if(more*4>=b.size)this.spareTarget=Math.max(this.spareTarget,2**Math.ceil(Math.log2(b.size+more)));
      for(const i of this.cuts)this.split(i);
      this.cuts.length=0;
    }
    // Finalize removals by stable handle, only after all row-based
    // split jobs finished. Row compaction must not retarget any job.
    if(this.expired.length){
      for(const id of this.expired){
        const k=s.handles.get(id),i=s.slots.row[k];
        this.dust.emit(b,i,s.planks[k].seed,area(s,i));
        this.dustMass+=1/b.im[i];this.dusted++;
        rt.grip.selection.delete(id);
        s.game?.dust(k);
        s.remove(id);
      }
      this.expired.length=0;rt.active=b.active;
    }
    if(f.detail){
      f.damageMs+=marked-start-(g1-g0);f.flexMs+=split-marked-(f.geometryMs-g1);
      f.splitMs+=rt.time()-split;
      f.created+=more;f.events+=this.touched-previous;
    }
  }
}
