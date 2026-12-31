import {Columns} from '../core/store.js';
const F=Float64Array,U=Uint32Array,B=Uint8Array;
const state=['x','y','angle','vx','vy','spin','quiet','sleep','group','nextSleep'];
// Conservative swept islands, independent from the tighter sleep graph.
// A proxy covers all visited segments of the current tick. The graph can
// grow but never splits before the clocks meet at the next tick boundary.
export class Schedule extends Columns {
  constructor(){
    super({live:U,parent:U,rank:B,left:F,h:F,limit:F,source:B,replay:B,cold:B,
      x:F,y:F,angle:F,vx:F,vy:F,spin:F,quiet:U,sleep:B,group:U,nextSleep:U,
      l:F,t:F,d:F,right:F,lag:F,hot:B,travel:F,rate:F,rounds:U,complex:B});
  }
  begin(s,dt,local=false){
    const b=s.rigid,n=b.size;
    this.reserve(n);this.dt=dt;this.rewind=false;
    this.local=local;this.partial=this.busy=false;this.round=0;
    this.lag.fill(0,0,n);this.rounds.fill(0,0,n);
    for(let i=0;i<n;i++){
      this.parent[i]=i;this.rank[i]=this.replay[i]=this.cold[i]=0;this.left[i]=dt;
    }
    for(const key of state){
      const a=this[key],src=b[key];
      for(let i=0;i<n;i++)a[i]=src[i];
    }
    for(let i=0;i<n;i++)if(b.group[i])this.join(i,s.slots.row[b.group[i]]);
  }
  root(i){
    const p=this.parent;
    while(p[i]!==i){p[i]=p[p[i]];i=p[i]}
    return i;
  }
  join(i,j){
    let a=this.root(i),b=this.root(j);
    if(a===b)return;
    if(this.rank[a]<this.rank[b]){const k=a;a=b;b=k}
    this.rounds[a]=Math.max(this.rounds[a],this.rounds[b]);
    this.parent[b]=a;if(this.rank[a]===this.rank[b])this.rank[a]++;
    if(this.left[a]!==this.left[b]||this.replay[b]){
      this.rewind=true;this.replay[a]=1;
    }
  }
  sync(s,f,post=false){
    const b=s.rigid;
    for(let i=0;i<b.size;i++){
      const g=this.parent[i]=this.root(i);
      this.limit[i]=1;this.source[i]=0;
      if(!this.rewind)continue;
      if(this.replay[g]){
        if(i===g)f.merges++;
        for(const key of state)b[key][i]=this[key][i];
        this.lag[i]=0;this.left[i]=this.dt;this.cold[i]=1;s.touch(b.slot[i]);
      }else if(!post&&this.left[i]&&!this.lag[i]){
        b.x[i]=b.px[i];b.y[i]=b.py[i];b.angle[i]=b.pa[i];
      }
      b.cos[i]=Math.cos(b.angle[i]);b.sin[i]=Math.sin(b.angle[i]);
    }
    if(!this.rewind)return true;
    this.replay.fill(0,0,b.size);this.rewind=false;
    return false;
  }
  // Only an impulse or a changed trajectory can introduce a new hazard
  // between two predictions. Deferred bodies keep their end poses and guards.
  focus(b,held){
    const n=b.size;
    this.hot.fill(0,0,n);this.rate.fill(0,0,n);this.complex.fill(0,0,n);
    for(let i=0;i<n;i++){
      const g=this.parent[i];
      if(b.geometry[i])this.complex[g]=1;
      if(!this.left[i]||b.sleep[i]){this.travel[i]=0;continue}
      const span=Math.min(b.r[i],b.halfY[i]);
      const turn=b.shape[i]===2?0:Math.abs(b.spin[i])*b.radius[i];
      const motion=this.travel[i]=(Math.abs(b.vx[i])+Math.abs(b.vy[i])+turn)*this.left[i];
      if(i===held||motion>.24*span)this.hot[i]=2;
    }
  }
  // Promote endpoints before integration, never after writing a contact.
  // A single extra ring transmits lateral pressure. Reclassify every slice.
  zone(p,rows,b){
    for(let n=0;n<p.count;n++){
      const e=p.fresh[n],i=rows[p.a[e]],j=rows[p.b[e]];
      if(this.hot[i]===2&&!this.hot[j])this.hot[j]=1;
      if(this.hot[j]===2&&!this.hot[i])this.hot[i]=1;
    }
    for(let i=0;i<b.size;i++){
      const g=this.parent[i];
      if(i!==g||this.limit[g]===1||this.complex[g])continue;
      // Coalesce near-zero hits only over a distance smaller than the
      // thinner support. This is a lower bound on progress, not speed.
      const stride=this.busy ? .74 : .46;
      if(this.rate[g]>0)this.limit[g]=Math.max(this.limit[g],Math.min(1,stride/this.rate[g]));
    }
  }
  advance(b,f,gravity){
    let split=false;
    for(let i=0;i<b.size;i++){
      const g=this.parent[i],left=this.left[i],limit=this.limit[g];
      if(!left){this.h[i]=0;continue}
      const h=this.h[i]=left*limit;
      if(!(h>0&&left-h<left))throw Error('Нулевой шаг CCD');
      if(limit<1&&i===g){
        f.splits++;split=true;this.rounds[g]++;
        if(this.source[g]===1)f.ccdDisc++;
        else if(this.source[g]===2)f.ccdBox++;
        else if(this.source[g]===4)f.ccdBed++;else f.ccdWall++;
      }
      if(this.local&&limit<1&&!this.complex[g]&&!this.hot[i]){
        this.lag[i]+=h;
        continue;
      }
      const elapsed=h+this.lag[i];this.lag[i]=0;
      if(b.sleep[i])continue;
      f.visits++;
      if(limit<1){
        b.x[i]=b.px[i]+elapsed*b.vx[i];b.y[i]=b.py[i]+elapsed*b.vy[i];
        if(b.spin[i]){
          b.angle[i]=b.pa[i]+elapsed*b.spin[i];b.cos[i]=Math.cos(b.angle[i]);b.sin[i]=Math.sin(b.angle[i]);
        }
      }
      b.vy[i]+=gravity*elapsed;
    }
    this.partial=this.local&&split;
    if(split)this.round++;
    return split;
  }
}
