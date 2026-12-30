import {Columns} from '../core/store.js';
const U=Uint32Array;
// Edge i has two oriented links 2*i and 2*i+1. Link zero is null.
// Deleting a proxy only visits its incident pairs. Reuse indices via free list.
export class Pairs extends Columns {
  constructor(){
    super({a:U,b:U,freeId:U,dense:U,pos:U,rr:U,order:U,fresh:U,inBatch:Uint8Array});
    this.links=new Columns({prev:U,next:U});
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
  invalidate(k,q){
    while(q.first[k]){
      const i=Math.floor(q.first[k]/2);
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
    if(a===b||a>b&&q.dirty[b])return;
    this.checks++;
    if(q.l[a]>q.h[b]||q.h[a]<q.l[b]||q.t[a]>q.d[b]||q.d[a]<q.t[b])return;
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
