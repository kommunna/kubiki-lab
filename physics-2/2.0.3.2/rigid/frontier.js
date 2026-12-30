import {Columns} from '../core/store.js';
const U=Uint32Array;
// Row adjacency is built once per position solve. A block always travels
// as one item. Two queues alternate so a corrected neighbour reopens it.
export class Frontier extends Columns {
  constructor(){super({bits:U,base:U,order:U,head:U,nextA:U,nextB:U,tag:U,queue:U,other:U,visited:U})}
  // Compact residual rows in canonical order, including both endpoints
  // of a two-point manifold. A bit represents one contact row.
  velocity(c,n){
    this.c=c;
    this.head.fill(0,0,n);this.visited.fill(0,0,n);
    this.bits.fill(0,0,(c.size+31)>>>5);
    for(let k=0;k<c.size;k++){
      const i=c.i[k],j=c.j[k];
      this.nextA[k]=this.head[i];this.head[i]=k+1;
      if(j>=0){this.nextB[k]=this.head[j];this.head[j]=k+1}
    }
  }
  reopen(i,j,pass){
    this.flag(i,pass);
    if(j>=0)this.flag(j,pass);
  }
  flag(i,pass){
    if(this.visited[i]===pass)return;
    this.visited[i]=pass;
    for(let e=this.head[i];e;){
      const k=e-1;
      this.bits[k>>>5]|=1<<(k&31);
      e=this.c.i[k]===i?this.nextA[k]:this.nextB[k];
    }
  }
  gather(n){
    let size=0;
    for(let w=0;w<(n+31)>>>5;w++){
      let m=this.bits[w];
      if(!m)continue;
      this.bits[w]=0;
      while(m){
        this.order[size++]=(w<<5)+31-Math.clz32(m&-m);
        m&=m-1;
      }
    }
    return size;
  }
  begin(c,n){
    this.reserve(Math.max(n,c.size)+1);
    this.head.fill(0,0,n);this.tag.fill(0,0,c.size);this.visited.fill(0,0,n);
    this.c=c;this.size=0;this.fixed=0;this.linkedCount=0;
    this.base.fill(0,0,n);
    for(let k=0;k<c.size;k++){
      if(c.pair[k]===2)continue;
      const i=c.i[k],j=c.j[k];
      this.nextA[k]=this.head[i];this.head[i]=k+1;
      if(j>=0){this.linkedCount++;this.nextB[k]=this.head[j];this.head[j]=k+1}
      if(j<0&&c.y[k]>.7&&c.sep[k]<=.055&&!this.base[i]){
        this.base[i]=1;this.order[this.fixed++]=i;
      }
      this.queue[this.size++]=k;
    }
  }
  lift(dx,dy,da,changed,stamp,pass){
    const c=this.c;
    for(let p=0;p<this.fixed;p++){
      const i=this.order[p];
      if(this.base[i]===1){
        let rise=0;
        for(let e=this.head[i];e;){
          const k=e-1;
          e=c.i[k]===i?this.nextA[k]:this.nextB[k];
          if(c.j[k]>=0||c.y[k]<.7)continue;
          for(let t=k;t<=k+(c.pair[k]===1);t++)
            rise=Math.max(rise,dy[i]+(dx[i]*c.x[t]+da[i]*c.armA[t]-c.sep[t]-.006)/c.y[t]);
        }
        if(rise>.0001){dy[i]-=rise;changed[i]=++stamp;this.mark(i,pass)}
      }
      for(let e=this.head[i];e;){
        const k=e-1,flip=c.i[k]===i,j=flip?c.j[k]:c.i[k];
        e=flip?this.nextA[k]:this.nextB[k];
        if(j<0||(flip?-1:1)*c.y[k]<.7||this.base[j]&&this.base[j]<=this.base[i])continue;
        let rise=0;
        for(let t=k;t<=k+(c.pair[k]===1);t++){
          const a=c.i[t],b=c.j[t];
          const gap=c.sep[t]+.006+(dx[b]-dx[a])*c.x[t]+(dy[b]-dy[a])*c.y[t]+da[b]*c.armB[t]-da[a]*c.armA[t];
          rise=Math.max(rise,-gap/Math.abs(c.y[t]));
        }
        if(rise>.0001){dy[j]-=rise;changed[j]=++stamp;this.mark(j,pass)}
        if(!this.base[j]&&(rise||c.sep[k]<.055)){
          this.base[j]=this.base[i]+1;this.order[this.fixed++]=j;
        }
      }
    }
    return stamp;
  }
  mark(i,pass){
    if(i<0||this.visited[i]===pass)return;
    this.visited[i]=pass;
    const c=this.c;
    for(let e=this.head[i];e;){
      const k=e-1;
      if(this.tag[k]!==pass){
        this.tag[k]=pass;this.other[this.count++]=k;
      }
      e=c.i[k]===i?this.nextA[k]:this.nextB[k];
    }
  }
  next(){
    const a=this.queue;this.queue=this.other;this.other=a;this.size=this.count;
  }
}
