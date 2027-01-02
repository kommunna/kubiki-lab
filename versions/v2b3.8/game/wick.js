import {Columns} from '../physics/core/store.js';
import {HZ} from '../physics/core/clock.js';

const period=HZ/4;
const U=Uint32Array,F=Float64Array;

// Slice an ordered wet frontier across a quarter second. Only the
// current slice has pending transfers. Water, heat, saves and erasure
// always see committed quantities between ticks.
export class Wick extends Columns {
  constructor(){
    super({rows:U,stamp:U,value:F,expires:F,done:F});
    this.epoch=0;
    this.round=0;
    this.reset();
  }
  reset(){
    this.sources=null;
    this.steps=0;
  }
  run(system,port,t,margin){
    const e=port.port.world.sand,g=port.port.s.sand;
    if(!this.steps||this.front!==system.moist){
      this.round++;
      this.front=system.moist;
      this.sources=this.front.values();
      this.remaining=this.front.size;
      this.steps=period;
    }
    const take=Math.ceil(this.remaining/this.steps--);
    this.remaining-=take;
    this.reserve(Math.max(g.size,port.port.s.slots.capacity));
    this.epoch=(this.epoch+1)>>>0;
    if(!this.epoch){this.stamp.fill(0);this.epoch=1}
    const {x,y,r}=g;
    this.count=0;this.g=g;this.list=port.objects;this.time=t;
    for(let k=0;k<take;k++){
      const p=this.sources.next().value;
      if(!p)break;
      const a=p.physical;
      if(!a||!e)continue;
      const i=a.rows.row[a.slot],q=e.q;
      // Slot survives dense swaps. A new receiver is not a source
      // until the next round, even if an old source was removed.
      if(a.wetRound===this.round)continue;
      this.done[a.slot]=this.round;
      if(!this.read(i))continue;
      const cx=x[i],cy=y[i],reach=r[i]+margin;
      this.source=i;this.cx=cx;this.cy=cy;this.reach=reach;
      q.l[0]=cx-reach;q.h[0]=cx+reach;
      q.t[0]=cy-reach;q.d[0]=cy+reach;
      e.grid.query(0,q,this);
    }
    for(let k=0;k<this.count;k++){
      const i=this.rows[k],p=this.list[i];
      p.wetUntil=this.expires[i];
      system.setMoisture(p,this.value[i],t,false);
    }
    this.g=null;this.list=null;
    system.wet=!!system.moist.size;
    if(!this.steps||!system.wet)this.reset();
  }
  read(i){
    if(this.stamp[i]===this.epoch)return this.value[i];
    const p=this.list[i],span=p.wetUntil-p.wetTime;
    const w=span>0?p.moisture*Math.max(0,p.wetUntil-this.time)/span:0;
    this.rows[this.count++]=i;this.stamp[i]=this.epoch;
    this.expires[i]=w>=.001?p.wetUntil:0;
    return this.value[i]=w>=.001?w:0;
  }
  test(_,row){
    const i=this.source,j=row-1,g=this.g;
    if(i===j)return;
    const dx=this.cx-g.x[j],dy=this.cy-g.y[j],reach=this.reach+g.r[j];
    if(dx*dx+dy*dy>reach*reach||g.weight[j]<1||this.done[g.slot[j]]===this.round)return;
    const a=this.value[i];
    if(a<.025&&g.weight[j]===1&&this.stamp[j]!==this.epoch)return;
    const b=this.read(j),diff=a-b;
    if(Math.abs(diff)<.025)return;
    const flow=diff*.085;
    this.value[i]=a-flow;this.value[j]=b+flow;
    const to=diff>0?j:i;
    this.expires[to]=Math.max(this.expires[i],this.expires[j]);
  }
}
