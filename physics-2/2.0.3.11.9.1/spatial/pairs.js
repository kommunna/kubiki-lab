import {Columns} from '../core/store.js';
const U=Uint32Array;
// Edge i has two oriented links 2*i and 2*i+1. Link zero is null.
// Deleting a proxy only visits its incident pairs. Reuse indices via free list.
export class Pairs extends Columns {
  constructor(){
    super({a:U,b:U,freeId:U,dense:U,pos:U,rr:U,order:U,fresh:U,inBatch:Uint8Array});
    this.links=new Columns({prev:U,next:U});
    this.liveBits=new U(0);
    this.reset();
  }
  reset(){
    this.inBatch.fill(0);this.rigidCount=this.size=this.count=this.checks=this.nodes=this.free=this.high=0;
  }
  attach(q,k,e){
    const l=this.links,n=q.first[k];
    l.prev[e]=0;l.next[e]=n;if(n)l.prev[n]=e;q.first[k]=e;
  }
  unlink(q,k,e){
    const l=this.links,n=l.next[e],p=l.prev[e];
    if(p)l.next[p]=n;else q.first[k]=n;
    if(n)l.prev[n]=p;
  }
  // Every old overlap is already an edge. Walk changed endpoints
  // only. A surviving edge keeps its slot, links and manifold identity.
  prune(k,q){
    for(let link=q.first[k];link;){
      const i=link>>>1,j=link&1?this.a[i]:this.b[i];
      link=this.links.next[link];
      if(q.dirty[j]&&j<k)continue;
      if(q.keep[k]&&q.keep[j]&&q.l[k]<=q.h[j]&&q.h[k]>=q.l[j]&&
         q.t[k]<=q.d[j]&&q.d[k]>=q.t[j]){this.kept++;continue}
      this.removed++;
      this.unlink(q,this.a[i],2*i);this.unlink(q,this.b[i],2*i+1);
      if(this.order[i]){
        const end=this.rr[--this.rigidCount],pos=this.order[i]-1;
        this.rr[pos]=end;this.order[end]=pos+1;this.order[i]=0;
      }
      const last=this.dense[--this.size];
      this.dense[this.pos[i]]=last;this.pos[last]=this.pos[i];
      this.freeId[i]=this.free;this.free=i;
    }
  }
  // Only islands with time remaining need another contact pass.
  // Emit the same canonical edge order as rr (without sorting, duplicates
  // or changing solver order). The caller compacts fresh in place.
  gather(b,q,plan){
    const words=(this.rigidCount+31)>>>5;
    if(this.liveBits.length<words)this.liveBits=new U(words*2);
    const bits=this.liveBits;
    bits.fill(0,0,words);
    for(let n=0;n<plan.liveCount;n++){
      for(let edge=q.first[b.slot[plan.live[n]]];edge;edge=this.links.next[edge]){
        const index=this.order[edge>>>1]-1;
        if(index>=0)bits[index>>>5]|=1<<(index&31);
      }
    }
    let count=0;
    for(let w=0;w<words;w++){
      let m=bits[w];
      while(m){
        this.fresh[count++]=this.rr[(w<<5)+31-Math.clz32(m&-m)];
        m&=m-1;
      }
    }
    return count;
  }
  include(i){
    if(!this.inBatch[i]){
      this.inBatch[i]=1;this.fresh[this.count++]=i;
    }
  }
  // Existing neighbours of a newly awakened island enter the current
  // contact pass immediately, even when both were stationary at prediction.
  activate(s,k,q){
    const b=s.rigid,rows=s.slots.row;
    let v=b.group[rows[k]]||k;
    while(v){
      for(let e=q.first[v];e;e=this.links.next[e]){
        const i=Math.floor(e/2);
        if(q.layer[this.a[i]]===1&&q.layer[this.b[i]]===1)this.include(i);
      }
      v=b.nextSleep[rows[v]];
    }
  }
  test(a,b,q){
    if(a===b||a>b&&q.dirty[b]===1)return;
    this.checks++;
    if(q.l[a]>q.h[b]||q.h[a]<q.l[b]||q.t[a]>q.d[b]||q.d[a]<q.t[b])return;
    // Exact previous membership certificate. No hash table or
    // pair-key allocation; keep is false on creation or slot reuse.
    if(q.keep[a]&&q.keep[b]&&q.oldL[a]<=q.oldH[b]&&q.oldH[a]>=q.oldL[b]&&
       q.oldT[a]<=q.oldD[b]&&q.oldD[a]>=q.oldT[b])return;
    this.added++;
    const i=this.free||++this.high;
    if(this.free)this.free=this.freeId[i];
    else if(i>=this.capacity)this.reserve(i+1);
    if(2*i+1>=this.links.capacity)this.links.reserve(2*i+2);
    if(b<a){const z=a;a=b;b=z}
    this.pos[i]=this.size;this.dense[this.size++]=i;
    this.a[i]=a;this.b[i]=b;
    this.attach(q,a,2*i);this.attach(q,b,2*i+1);
    this.order[i]=0;
    if(q.layer[a]===1&&q.layer[b]===1){
      this.rr[this.rigidCount++]=i;this.order[i]=this.rigidCount;this.include(i);
    }
  }
}
