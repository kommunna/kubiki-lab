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
      return a.bank[name][a.rows.row[a.slot]]/(a.port.scale*rate);
    },
    set(value){
      const a=this.physical;
      const i=a.rows.row[a.slot];
      a.bank[name][i]=value*a.port.scale*rate;
      const sand=a.port.world.sand;
      if(sand&&sand.version===a.port.s.grainVersion&&sand.q.sleep[i+1])sand.awaken(i+1);
      a.port.world.idleVersion=-1;
    }
  };
}
export class GrainPort {
  constructor(port){this.port=port;this.objects=[];this.epoch=0}
  add(p){
    const port=this.port,s=port.s,z=port.scale,b=s.sand;
    const id=s.add(DISC,SAND,p.x*z,p.y*z,p.r*z);
    const slot=s.handles.get(id),i=s.slots.row[slot];
    b.vx[i]=p.vx*z*60;b.vy[i]=p.vy*z*60;
    const a={bank:b,rows:s.slots,port,slot,id,epoch:this.epoch};
    Object.defineProperty(p,'physical',{value:a,configurable:true});
    Object.defineProperties(p,views);
    this.objects[i]=p;
    this.material(p);
  }
  material(p){
    const a=p.physical;if(!a)return;
    const i=a.rows.row[a.slot];
    a.bank.weight[i]=p.loadFactor||1;
    a.bank.bond[i]=p.bond||0;
    this.port.world.idleVersion=-1;
  }
  detach(p){
    const {x,y,vx,vy}=p;
    for(const name in views)delete p[name];
    delete p.physical;
    Object.assign(p,{x,y,vx,vy});
  }
  clear(){
    for(const p of this.objects)this.detach(p);
    this.objects.length=0;this.list=null;
  }
  sync(system){
    const list=system.items,s=this.port.s;
    if(list===this.list&&list.length===this.objects.length&&system.revision===this.version)return;
    this.epoch++;
    for(const p of list){
      if(!p.physical)this.add(p);
      else {
        const a=p.physical;
        a.epoch=this.epoch;
        a.bank.r[a.rows.row[a.slot]]=p.r*this.port.scale;
      }
    }
    for(let i=this.objects.length-1;i>=0;i--){
      const p=this.objects[i],a=p.physical;
      if(a.epoch===this.epoch)continue;
      this.detach(p);s.remove(a.id);
      const last=this.objects.pop();
      if(last!==p)this.objects[i]=last;
    }
    this.version=system.revision;this.list=list;
  }
  finish(system){
    const sand=this.port.world.sand;
    if(!sand||!this.objects.length)return;
    system.idle=!sand.active;
    if(sand.active)system.revision++;
    for(let a=0;a<sand.awakeCount;a++){
      const row=sand.awake[a],p=this.objects[row-1];
      p.rest=!!sand.q.sleep[row];
      p.support=p.rest||sand.state.anchor[row]!==-2147483648;
    }
  }
}
