import {Columns} from '../physics/core/store.js';
const U=Uint32Array,F=Float64Array;

// Scratch for ONE transport tick. The Set is the ordered wet frontier,
// including sleepers. Rows are resolved again after each dense swap.
// Keep small exchanges in registers/columns until publication. Changing
// the order of exchanges or letting newly wet grains emit changes the wave.
export class Wick extends Columns {
  constructor(){
    super({rows:U,stamp:U,rank:U,value:F,expires:F});
    this.epoch=0;
  }
  run(system,port,t,margin){
    const e=port.port.world.sand,g=port.port.s.sand;
    this.reserve(g.size);
    this.epoch=(this.epoch+1)>>>0;
    if(!this.epoch){this.stamp.fill(0);this.epoch=1}
    const {epoch,rows,stamp,rank,value,expires}=this;
    let n=0;
    for(const p of system.moist){
      const time=p.wetUntil-p.wetTime;
      const w=time>0?p.moisture*Math.max(0,p.wetUntil-t)/time:0;
      const a=p.physical;
      if(w<.001||!a||!e){
        system.setMoisture(p,w<.001?0:w,t,false);
        continue;
      }
      const i=a.rows.row[a.slot];
      rows[n++]=i;stamp[i]=epoch;rank[i]=a.order;
      value[i]=w;expires[i]=p.wetUntil;
    }
    system.wet=!!system.moist.size;
    if(!n)return;
    const {x,y,r}=g,q=e.q;
    this.count=n;
    this.g=g;
    // Reuse the published, padded Physics grid and its visit order.
    // Only wet sources issue queries. No second index or dry-world scan.
    for(let k=0;k<n;k++){
      const i=rows[k],cx=x[i],cy=y[i],reach=r[i]+margin;
      this.source=i;this.cx=cx;this.cy=cy;this.reach=reach;
      q.l[0]=cx-reach;q.h[0]=cx+reach;
      q.t[0]=cy-reach;q.d[0]=cy+reach;
      e.grid.query(0,q,this);
    }
    for(let k=0;k<this.count;k++){
      const i=rows[k],p=port.objects[i];
      p.wetUntil=expires[i];
      system.setMoisture(p,value[i],t,false);
    }
    this.g=null;
  }
  test(_,row){
    const i=this.source,j=row-1,g=this.g;
    if(i===j)return;
    const dx=this.cx-g.x[j],dy=this.cy-g.y[j],reach=this.reach+g.r[j];
    if(dx*dx+dy*dy>reach*reach||g.weight[j]<1)return;
    const known=this.stamp[j]===this.epoch;
    if(known&&this.rank[j]<this.rank[i])return;
    const a=this.value[i],b=known?this.value[j]:0,diff=a-b;
    if(Math.abs(diff)<.025)return;
    if(!known){
      // A new receiver may exchange again, but is not a source this tick.
      this.rows[this.count++]=j;this.stamp[j]=this.epoch;
      this.rank[j]=0xffffffff;this.expires[j]=0;
    }
    const flow=diff*.085;
    this.value[i]=a-flow;this.value[j]=b+flow;
    const to=diff>0?j:i;
    this.expires[to]=Math.max(this.expires[i],this.expires[j]);
  }
}
