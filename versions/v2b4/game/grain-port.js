import {Wick} from './wick.js';
import {DISC,SAND} from '../physics/core/store.js';

// Material channels and edit history see screen units. The sole live
// position and velocity columns belong to Granular. No JS vector mirror.
const views={};
for(const name of ['x','y','vx','vy']){
  const rate=name.length===2?60:1;
  views[name]={
    enumerable:true,configurable:true,
    get(){
      const a=this.physical;
      return a.bank[name][a.index]/(a.port.scale*rate);
    },
    set(value){
      const a=this.physical;
      const i=a.index;
      const v=value*a.port.scale*rate;
      if(a.bank[name][i]===v)return;
      a.bank[name][i]=v;
      const sand=a.port.world.sand;
      if(sand&&i<sand.size&&sand.q.sleep[i+1])sand.awaken(i+1);
      a.port.world.idleVersion=-1;
    }
  };
}
export class GrainPort {
  constructor(port){this.wick=new Wick();this.reactive=0;this.port=port;this.objects=[];this.epoch=0;this.lastTick=-1}
  add(p){
    const port=this.port,s=port.s,z=port.scale,b=s.sand;
    const id=s.add(DISC,SAND,p.x*z,p.y*z,p.r*z);
    const slot=s.handles.get(id),i=s.slots.row[slot];
    b.vx[i]=p.vx*z*60;b.vy[i]=p.vy*z*60;
    if(p.kind!=='ash'&&p.kind!=='sand')this.reactive++;
    const a={bank:b,rows:s.slots,port,slot,id,index:i,order:0,wetRound:this.wick.round,stamp:-1,visual:-1,epoch:this.epoch};
    Object.defineProperty(p,'physical',{value:a,configurable:true});
    Object.defineProperties(p,views);
    this.objects[i]=p;
    this.material(p);
  }
  material(p){
    const a=p.physical;if(!a)return;
    const i=a.index;
    a.bank.weight[i]=p.loadFactor||1;
    a.bank.bond[i]=p.bond||0;
    const world=this.port.world,e=world.sand;
    if(!e||i>=e.size)return;
    const row=i+1,flow=a.bank.weight[i]<1?0:1-a.bank.bond[i];
    const previous=e.q.flow[row];
    e.q.flow[row]=flow;
    // Drying can unseat an exposed slope. A flat or braced bearing
    // stays asleep, including when a visual moisture band changes.
    if(!e.q.sleep[row])return;
    const z=e.state,k=z.support[row];
    // Loss of support is checked by release/watch on the physical
    // step. Do not cascade wakes through a still touching, active base.
    if(k<=0||flow<=previous||z.sides[row]===3||
       z.normal[row]>=.36+.49*flow||z.normal[row]<.36+.49*previous)return;
    e.awaken(row);p.rest=false;world.idleVersion=-1;
  }
  detach(p){
    if(p.kind!=='ash'&&p.kind!=='sand')this.reactive--;
    const {x,y,vx,vy}=p;
    for(const name in views)delete p[name];
    delete p.physical;
    Object.assign(p,{x,y,vx,vy});
  }
  clear(){
    this.wick.reset();
    for(const p of this.objects)this.detach(p);
    this.objects.length=0;this.tail=this.list=null;this.lastTick=-1;
  }
  sync(system){
    const list=system.items,s=this.port.s;
    const start=this.objects.length;
    if(list===this.list&&list.length>=start&&(!start||list[start-1]===this.tail)){
      if(list.length===start)return;
      for(let i=start;i<list.length;i++){
        this.add(list[i]);list[i].physical.order=i;
      }
      this.tail=list.at(-1);system.revision++;return;
    }
    let order=0;
    system.invalidate();
    this.epoch++;
    for(const p of list){
      if(!p.physical)this.add(p);
      else {
        const a=p.physical;
        a.epoch=this.epoch;
        a.bank.r[a.index]=p.r*this.port.scale;
      }
      p.physical.order=order++;
    }
    for(let i=this.objects.length-1;i>=0;i--){
      const p=this.objects[i],a=p.physical;
      if(a.epoch===this.epoch)continue;
      system.moist.delete(p);this.detach(p);s.remove(a.id);
      const last=this.objects.pop();
      if(last!==p){this.objects[i]=last;last.physical.index=i}
    }
    this.tail=list.at(-1);this.list=list;system.revision++;
  }
  // Physical and display order diverge on swap removal. Borrow the
  // bank, not its views, so memory growth cannot leave a stale slice.
  surface(system){
    const list=system.items;
    return this.list===list&&this.objects.length===list.length&&(!list.length||this.tail===list[list.length-1])?
      this.port.s.sand:null;
  }
  finish(system){
    const sand=this.port.world.sand;
    if(!sand||!this.objects.length)return;
    system.idle=!sand.active;
    if(this.lastTick===sand.completed)return;
    this.lastTick=sand.completed;
    if(sand.awakeCount)system.revision++;
    if(sand.awakeCount>this.objects.length/3)system.fullPaint=true;
    const {published,anchor}=sand.state,{sleep}=sand.q;
    for(let a=0;a<sand.awakeCount;a++){
      const row=sand.awake[a];
      const flags=sleep[row]?3:anchor[row]!==-2147483648?2:0;
      if(!system.fullPaint)system.mark(this.objects[row-1]);
      if(published[row]===flags)continue;
      published[row]=flags;
      const p=this.objects[row-1];
      p.rest=!!(flags&1);p.support=!!(flags&2);
    }
  }
}
