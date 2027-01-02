import {Runtime} from '../physics/core/runtime.js';
import {Clock} from '../physics/core/clock.js';
import {BOX,WOOD,IRON,CUBE} from '../physics/core/store.js';
import {wake} from '../physics/rigid/sleep.js';
import {geometry} from './shape-adapter.js';
import {GrainPort} from './grain-port.js';
import {LiquidPort} from './liquid-port.js';
import {board,splitBoard,updateMetal} from './material-port.js';

const {Body}=RigidBodies;
const {Sleeping}=Contacts;
const version='2.0.8';
const dt=1000/60;
const material=o=>o.label==='wood'&&!o.art.brittle?WOOD:o.label==='iron'?IRON:CUBE;
const entries=new WeakMap();
function mark(o){
  const a=entries.get(o);
  if(a&&!a.port.publishing)a.port.dirty.add(o);
}
function wall(sim,x,y){return sim.walls[Math.abs(y)>.5?(y>0?0:1):(x<0?2:3)]}
function interested(o){
  const a=o.art;
  return !!a&&(a.thrown||a.fire||a.brittle||a.carbon||a.heat||
    (o.label!=='wood'&&o.label!=='iron'&&(o.label!=='cube'||a.mesh)));
}
function pair(){
  const supports=[{x:0,y:0},{x:0,y:0}];
  return {isActive:true,isSensor:false,collision:{normal:{},supports,penetration:{},tangent:{}},
    contacts:supports.map(vertex=>({vertex,normalImpulse:0,tangentImpulse:0}))};
}
const fields='grainWakes relaxMs narrowMs woken grains sandSearch sandSolve sandBody sandIndex sandActive sandCCD checks nodes reused chunks guardMs pinchMs solve detect pairMs depth warm points refresh visits saved requests captureMs impacts sampled ccdHits events damageMs flexMs geometryMs splitMs created partChecks spatial neighbors localCCD ccdBodies positionRows velocityIterations positionIterations grainIterations relaxIterations idleSteps speculative casts fastSkip axisReuse axisReject smallPairs smallCasts pressurePairs'.split(' ');

// UI identities survive row compaction. Physics handles are never serialized
// as references to dense rows. The display, undo and tools share one facade.
export class Port {
  version=version;
  constructor(sim){
    this.sim=sim;this.rt=new Runtime();this.world=this.rt.world;this.s=this.rt.store;
    this.liquid=new LiquidPort(this);this.grains=new GrainPort(this);
    this.dirty=new Set();this.pending=new Set();this.owners=[];this.records=new WeakMap();
    this.rt.level=0;this.pairPool=[];this.departed=[];this.sleepList=[];this.frame={detail:false};
    this.actions=[];this.linked=new Set();this.handParts=null;
    this.rt.frame=this.frame;this.s.game=this;this.s.gravityX=0;
    this.sim.engine.world.port=this;
    this.reset();
  }
  reset(){
    const sim=this.sim;
    this.grains.clear();
    this.dirty.clear();this.pending.clear();this.owners.length=this.departed.length=this.sleepList.length=0;
    this.liquid.pending.clear();this.linked.clear();this.handParts=null;this.actions.length=0;
    this.records=new WeakMap();this.sim.engine.pairs.list.length=0;this.pairPool.length=0;
    this.scale=20/sim.size;
    this.rt.load({width:sim.w*this.scale,height:sim.h*this.scale,count:0,commands:[],build(){}},112005);
    this.rt.clock.tick=Math.round(sim.t*60);
    for(const o of sim.engine.world.bodies)this.queue(o);
  }
  queue(o){
    if(!this.records.has(o)&&o.type==='body'&&(o.art||o.label==='balloon'))this.pending.add(o);
  }
  observe(o){
    const a=this.records.get(o);
    if(o.isSensor||o.pocket){if(a||this.pending.has(o))this.remove(o);return}
    if(!a){this.queue(o);return}
    const t=o.art;
    // Sleeping pairs are absent from the narrow phase. A newly hot face
    // must publish a contact for conduction, even on a stationary pile.
    if(o.isSleeping&&o.label==='iron'&&t.heat>.35)Sleeping.set(o,false);
    if(a.mesh!==t.mesh||a.sheet!==t.sheet||a.grain!==t.grainAngle||a.scale!==t.s||a.w!==t.width||a.h!==t.height||
       a.static!==o.isStatic||o.force.x||o.force.y||o.torque||a.kind!==o.label||
       a.mask!==o.collisionFilter.mask||a.category!==o.collisionFilter.category||a.group!==o.collisionFilter.group||material(o)!==this.s.rigid.material[this.s.slots.row[a.k]])this.dirty.add(o);
  }
  remove(o){
    this.pending.delete(o);this.dirty.delete(o);
    const rec=this.records.get(o);if(!rec)return;
    this.s.remove(rec.id);this.owners[rec.k]=null;
    entries.delete(o);this.records.delete(o);
  }
  row(o){const a=this.records.get(o);return a?this.s.slots.row[a.k]:-1}
  adopt(o,i){
    const s=this.s,b=s.rigid,k=b.slot[i],art=o.art;
    const a=this.records.get(o)||{port:this,rest:null};
    Object.assign(a,{k,id:s.slots.id[k],mesh:art?.mesh,grain:art?.grainAngle,sheet:art?.sheet,scale:art?.s,
      w:art?.width,h:art?.height,cx:0,cy:0,kind:o.label,static:o.isStatic,mask:o.collisionFilter.mask});
    this.records.set(o,a);entries.set(o,a);this.owners[k]=o;
    this.pending.delete(o);this.dirty.delete(o);
    this.options(i,o);
    return a;
  }
  options(i,o){
    const b=this.s.rigid,layer=o.collisionFilter;
    const rec=this.records.get(o);if(rec){rec.mask=layer.mask;rec.category=layer.category;rec.group=layer.group}
    b.mask[i]=layer.mask;b.category[i]=layer.category;b.group[i]=layer.group;
    b.fixed[i]=+o.isStatic;
    b.friction[i]=o.label==='ice'?.009:o.label==='slime'?.38:o.label==='rubber'?.22:.1;
    b.drag[i]=o.label==='rubber'||o.label==='balloon'?1-o.frictionAir:.99;
    b.elastic[i]=['rubber','sponge','jelly','bomb','balloon'].includes(o.label)?o.restitution:0;
    if(o.isStatic)b.im[i]=b.ii[i]=0;
    else if(!o.inverseInertia)b.ii[i]=0;
  }
  // Refresh edited proxies before the next liquid solve, including bodies
  // created by cuts and fusion since the rigid phase finished.
  syncEdits(){
    for(const o of this.pending)if(!o.isSensor&&!o.pocket)this.build(o,null);
    this.pending.clear();
    for(const o of this.dirty){
      const a=this.records.get(o);
      if(a&&a.mesh!==o.art?.mesh&&!o.isSensor&&!o.pocket)this.build(o,a);
    }
  }
  massView(o,i){
    if(o.isStatic)return;
    const b=this.s.rigid,z=this.scale;
    o.area=Shapes.area2(o);
    Body.setMass(o,.001/(b.im[i]*z*z));
    Body.setInertia(o,.004/(b.ii[i]*z**4));
    o.wear2=b.wear[i];
  }
  build(o,old){
    const s=this.s,b=s.rigid,a=o.art,z=this.scale,mat=material(o);
    if(old)s.rematerial(old.k,mat);
    const shape=geometry(o,z),slot=shape.g?s.register(shape.g):0;
    if(old)s.reshape(old.id,shape.kind,shape.x,shape.y,slot);
    else s.add(shape.kind,mat,o.position.x*z,o.position.y*z,shape.x,shape.y,slot);
    const i=old?s.slots.row[old.k]:b.size-1,rec=this.adopt(o,i);
    if(shape.g){rec.cx=shape.g.cx;rec.cy=shape.g.cy}
    if(mat===WOOD){board(this,o,i);rec.grain=a.grainAngle;b.wear[i]=o.wear2||0}
    if(mat===WOOD||mat===IRON)this.massView(o,i);
    else this.density(o,i);
    this.read(o,rec,true);
  }
  density(o,i){
    if(o.isStatic)return;
    const b=this.s.rigid,z=this.scale;
    const density=o.density*1000;
    const inv=b.im[i];
    if(o.label==='sponge'||o.label==='ice'||o.label==='mud'){
      b.im[i]=.001*o.inverseMass/(z*z);
      b.ii[i]=.004*o.inverseInertia/z**4;
      if(this.world.matter.im?.length>i)this.world.matter.im[i]=1000*b.im[i];
    }else if(density>0&&Number.isFinite(density)&&inv){
      b.im[i]/=density;b.ii[i]/=density;
    }
  }
  read(o,a,initial=false){
    const s=this.s,b=s.rigid,i=s.slots.row[a.k],art=o.art,z=this.scale;
    if(!initial&&(a.mesh!==art?.mesh||a.scale!==art?.s||a.w!==art?.width||a.h!==art?.height||
        a.kind!==o.label||material(o)!==b.material[i]||a.static!==o.isStatic)){
      this.build(o,a);return;
    }
    if(!initial){
      this.options(i,o);
      if(o.label==='sponge'||o.label==='ice'||o.label==='mud')this.density(o,i);
      if(b.material[i]===WOOD&&(a.sheet!==art.sheet||a.grain!==art.grainAngle)){board(this,o,i);a.sheet=art.sheet;a.grain=art.grainAngle}
    }
    const rotated=initial||o.angle!==b.angle[i];
    const co=rotated?Math.cos(o.angle):b.cos[i],sn=rotated?Math.sin(o.angle):b.sin[i];
    const u=a.cx*co-a.cy*sn,v=a.cx*sn+a.cy*co;
    const x=o.position.x*z+u,y=o.position.y*z+v;
    if(b.sleep[i]&&(!o.isSleeping||o.force.x||o.force.y||o.torque||x!==b.x[i]||y!==b.y[i]||o.angle!==b.angle[i]))wake(s,a.k);
    if(initial||x!==b.x[i]||y!==b.y[i]||o.angle!==b.angle[i]){
      b.x[i]=b.px[i]=x;b.y[i]=b.py[i]=y;b.angle[i]=b.pa[i]=b.cached[i]=o.angle;
      b.cos[i]=co;b.sin[i]=sn;s.touch(a.k);
    }
    const spin=o.isStatic?0:(o.angularVelocity+o.torque*o.inverseInertia*dt*dt)*60;
    b.spin[i]=spin;
    b.vx[i]=o.isStatic?0:(o.velocity.x+o.force.x*o.inverseMass*dt*dt)*60*z-v*spin;
    b.vy[i]=o.isStatic?0:(o.velocity.y+o.force.y*o.inverseMass*dt*dt)*60*z+u*spin;
    o.force.x=o.force.y=o.torque=0;
  }
  publish(i){
    const s=this.s,b=s.rigid,k=b.slot[i],o=this.owners[k];
    if(!o||o.isStatic)return;
    const a=this.records.get(o),z=this.scale,co=b.cos[i],sn=b.sin[i];
    const u=a.cx*co-a.cy*sn,v=a.cx*sn+a.cy*co;
    const x=(b.x[i]-u)/z,y=(b.y[i]-v)/z;
    const dx=x-o.position.x,dy=y-o.position.y,angle=b.angle[i]-o.angle;
    const vx=o.velocity.x=(b.vx[i]+v*b.spin[i])/(60*z);
    const vy=o.velocity.y=(b.vy[i]-u*b.spin[i])/(60*z);
    o.angularVelocity=b.spin[i]/60;
    o.speed=Math.hypot(vx,vy);o.angularSpeed=Math.abs(o.angularVelocity);
    if(dx||dy||angle){
      if(angle)Geometry.transform(o,dx,dy,angle,true);
      else Geometry.translate(o,dx,dy);
      o.position.x=x;o.position.y=y;o.angle=b.angle[i];
    }
    if(o.isSleeping!==!!b.sleep[i])Sleeping.set(o,!!b.sleep[i]);
    o.positionPrev.x=x-vx;o.positionPrev.y=y-vy;o.anglePrev=o.angle-o.angularVelocity;
    if(o.art){
      const state=s.materials.states[k];
      o.art.spring2=state?.q||0;o.art.springAngle=state?.q?Math.atan2(state.dy,state.dx):0;
      if(b.material[i]===WOOD)o.wear2=b.wear[i];
    }
  }
  sleeping(i){this.sleepList.push(this.s.rigid.slot[i])}
  beginSplit(k){
    const parent=this.owners[k];
    this.publish(this.s.slots.row[k]);
    return {parent,source:Shapes.fuelMask(parent),parts:[],d:parent.art.s*this.scale/18};
  }
  fragment(change,i,g,keep){
    const item={i,g,cells:new Set()};
    if(keep)change.parts.unshift(item);else change.parts.push(item);
  }
  endSplit(change){splitBoard(this,change)}
  metal(i,a){updateMetal(this,i,a)}
  dust(k){
    const o=this.owners[k];
    entries.delete(o);this.records.delete(o);this.owners[k]=null;
    this.departed.push(o);
  }
  compactSnow(n,i){
    const p=this.grains.objects[n],o=this.owners[this.s.rigid.slot[i]];
    if(o&&p)this.sim.grains.press(this.sim,o,p,Math.hypot(p.vx-o.velocity.x,p.vy-o.velocity.y));
  }
  // Constraints on devices are converted to velocity changes before CCD.
  // They never run another collision pass or operate on a pointer joint.
  devices(){
    const e=this.sim.engine,list=e.world.constraints;
    if(!list.length)return;
    const members=this.linked;members.clear();
    for(const j of list){if(j.bodyA)members.add(j.bodyA);if(j.bodyB)members.add(j.bodyB)}
    e.joints.drive(members,list,dt);
    for(const o of members)this.dirty.add(o);
    members.clear();
  }
  controls(g){
    const hand=this.rt.grip,z=this.scale;
    if(!g){if(hand.handle)hand.clear();this.handParts=null;return}
    const lead=g.parts[0],o=lead.b;
    if(o.isSensor){
      for(const part of g.parts)if(part.b.isSensor){
        Body.setPosition(part.b,{x:g.x+part.dx,y:g.y+part.dy});this.sim.contain(part.b);
      }
    }
    const row=this.row(o);
    if(row<0){hand.clear();this.handParts=null;return}
    const rec=this.records.get(o);
    if(this.handParts!==lead||hand.handle!==rec.id||hand.group.length!==g.parts.length-1){
      hand.clear();hand.hold(row,(o.position.x-lead.dx)*z,(o.position.y-lead.dy)*z);
      hand.manual=true;this.handParts=lead;
      for(let n=1;n<g.parts.length;n++){
        const p=g.parts[n],a=this.records.get(p.b);if(!a)continue;
        wake(this.s,a.k);
        hand.group.push({h:a.id,dx:p.dx*z,dy:p.dy*z,a:p.angle});
      }
    }
    hand.free=g.swivel;hand.move(g.x*z,g.y*z);
    hand.final=g===this.sim.finalSweep;
    g.target.x=g.x;g.target.y=g.y;
  }
  contacts(c,b){
    const sim=this.sim,list=sim.engine.pairs.list,z=this.scale,all=sim.lab.joints.length;

    const impulseScale=z**3;
    let used=0;
    for(let n=0;n<c.size;n++){
      if(c.grain[n])continue;
      const i=c.i[n],j=c.j[n],a=this.owners[b.slot[i]],h=j<0?wall(sim,c.x[n],c.y[n]):this.owners[b.slot[j]];
      if(!a||!h||!all&&!interested(a)&&!interested(h))continue;
      const two=n+1<c.size&&c.i[n+1]===i&&c.j[n+1]===j&&c.x[n+1]===c.x[n]&&c.y[n+1]===c.y[n];
      const p=this.pairPool[used]??=pair(),q=p.collision;
      list[used++]=p;
      p.row=n;p.isSensor=false;p.bodyA=q.parentA=q.bodyA=a;p.bodyB=q.parentB=q.bodyB=h;
      p.restitution=Math.max(a.restitution,h.restitution);
      q.normal.x=p.nx=-c.x[n];q.normal.y=p.ny=-c.y[n];
      q.tangent.x=-q.normal.y;q.tangent.y=q.normal.x;
      q.depth=Math.max(0,-c.sep[n]/z);q.penetration.x=q.depth*q.normal.x;q.penetration.y=q.depth*q.normal.y;
      q.supportCount=p.contactCount=two?2:1;
      for(let u=0;u<p.contactCount;u++){
        const point=q.supports[u];
        point.x=(b.x[i]+c.ax[n+u])/z;point.y=(b.y[i]+c.ay[n+u])/z;
        p.contacts[u].normalImpulse=c.n[n+u]/impulseScale;
      }
      if(!c.persist[n]&&(!two||!c.persist[n+1]))sim.contact(p);
      if(two)n++;
    }
    list.length=used;
  }
  pulse(o,point,nx,ny,power){
    this.actions.push({o,point,nx,ny,power});
  }
  step(){
    const sim=this.sim,e=sim.engine,g=sim.grab||sim.finalSweep;
    if(sim.w*this.scale!==this.rt.indexWidth||sim.h*this.scale!==this.rt.indexHeight||this.scale!==20/sim.size)this.reset();
    const {rt,s,world:w,frame:f,scale:z}=this,b=s.rigid,profile=sim.profile;
    f.detail=!!profile;
    if(f.detail)for(const key of fields)f[key]=0;
    // A pool must not pin removed pieces, texture sheets or ember maps.
    for(const p of e.pairs.list){
      p.bodyA=p.bodyB=p.collision.parentA=p.collision.parentB=p.collision.bodyA=p.collision.bodyB=null;
    }
    e.pairs.list.length=0;e.timing.timestamp+=dt;
    sim.water.motion.clear();sim.buoyancy.prepare(sim);
    KubikiWorld.Events.emit(e,'beforeUpdate');
    this.devices();
    for(const o of this.pending)if(!o.isSensor&&!o.pocket)this.build(o,null);
    this.pending.clear();
    for(const o of this.dirty){
      const a=this.records.get(o);
      if(a){
        if(o.pocket||o.isSensor)this.remove(o);else this.read(o,a);
      }
    }
    this.dirty.clear();
    this.grains.sync(sim.pbd);
    w.gravity=e.gravity.y*1000*z;
    const gx=e.gravity.x*1000*z;
    if(s.gravityX!==gx){
      s.gravityX=gx;
      for(let i=0;i<b.size;i++)if(b.sleep[i])wake(s,b.slot[i]);
      w.idleVersion=-1;
    }
    this.controls(g);
    for(const a of this.actions){
      const i=this.row(a.o);if(i<0)continue;
      const q=w.materials.pulses,k=q.size++;
      if(k===q.capacity)q.reserve(k+1);
      q.id[k]=s.slots.id[b.slot[i]];
      q.x[k]=a.point.x*z-b.x[i];q.y[k]=a.point.y*z-b.y[i];
      q.nx[k]=a.nx;q.ny[k]=a.ny;q.power[k]=a.power;
    }
    this.actions.length=0;
    this.publishing=true;
    try{
      rt.step(rt.clock.tick,1/60);rt.clock.tick++;
      for(const k of this.sleepList)if(this.owners[k])this.publish(s.slots.row[k]);
      this.sleepList.length=0;
      for(let n=0;n<b.active;n++)this.publish(b.live[n]);
      for(const o of this.departed)sim.remove(o,true);
      this.departed.length=0;
    }finally{this.publishing=false}
    this.grains.finish(sim.pbd);
    if(e.pairs.list.length){
      const normal=w.matter.loads?w.matter.rows.normal:w.solver.current.n,impulseScale=z**3;
      for(const p of e.pairs.list)for(let n=0;n<p.contactCount;n++)
        p.contacts[n].normalImpulse=normal[p.row+n]/impulseScale;
    }
    KubikiWorld.Events.emit(e,'afterUpdate');
    if(g&&g.parts.length){
      const lead=g.parts[0],o=lead.b,h=rt.grip,rec=this.records.get(o);
      if(h.handle===rec?.id)this.handParts=lead;
      if(h.handle&&rec){
        const x=(h.u+rec.cx)/z,y=(h.v+rec.cy)/z,c=Math.cos(o.angle),t=Math.sin(o.angle);
        lead.dx=y*t-x*c;lead.dy=-y*c-x*t;
        lead.joint.pointB.x=-lead.dx;lead.joint.pointB.y=-lead.dy;lead.joint.angleB=o.angle;
      }
      g.fromX=o.position.x-lead.dx;g.fromY=o.position.y-lead.dy;
      g.pending=false;
    }
    sim.finalSweep=null;sim.lastSubsteps=1+(f.detail?f.localCCD:0);
    if(profile)this.profile(profile,f);
  }
  profile(p,f){
    const d=p.detail161,r=p.solver160;
    d.bend+=f.flexMs;d.mesh+=f.geometryMs;d.breaks+=f.damageMs+f.splitMs+f.captureMs;
    d.search+=f.detect+f.spatial+f.neighbors;
    r.ms+=f.solve;r.pairs+=f.requests;r.hits+=f.saved;r.repeat+=f.warm;
    r.islands=this.s.rigid.active;
    p.pbd+=f.grains;
    const q=p.sand;
    if(q){
      q.solve+=f.grains;q.predict+=f.sandIndex;q.find+=f.sandSearch-f.sandIndex;
      q.pairs+=f.sandSolve-f.relaxMs;q.flow+=f.relaxMs;
      q.relax+=f.relaxIterations;q.wakes+=f.grainWakes;
      q.passes+=f.grainIterations+f.relaxIterations;q.work+=f.sandActive;q.cycles++;
      const sand=this.world.sand;
      if(this.s.sand.size&&sand&&!f.idleSteps){
        const mode=sand.batch;
        if(sand.dense){
          q.batch+=mode.work;
          q.bridges+=mode.bridged;q.bearings+=mode.backed;
        }else q[mode.reason]+=mode.work;
      }
      q.pairCount+=this.s.sand.size?(this.world.sand.dense?this.world.sand.batch.count:this.world.sand.old.size):0;
      q.probes+=f.sandBody;q.reused+=f.sandCCD;
    }
    p.port??={step:0,detect:0,ccd:0,damage:0};
    p.port.step++;p.port.detect+=f.narrowMs;p.port.ccd+=f.guardMs;
    p.port.damage+=f.damageMs+f.captureMs;
  }
}
function create(){
  const gravity={x:0,y:.9,scale:.001};
  return {gravity,world:new KubikiWorld.World(gravity),timing:{timestamp:0,timeScale:1},
    events:Object.create(null),joints:new Joints.Solver(),
    pairs:{list:[],collisionEnd:[],protectedParts:()=>null}};
}
globalThis.Kubiki2={Port,create,mark,Clock,version};
