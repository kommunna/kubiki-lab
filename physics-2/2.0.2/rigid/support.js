import {Columns} from '../core/store.js';
const I=Int32Array,F=Float64Array;

// Warm-start preconditioner for centred, flat support chains. Weighted
// isotonic projection gives the exact 1-D normal impulse for an isolated
// chain. Tangential constraints and any other contacts still use PGS.
export class Support extends Columns {
  constructor(){
    super({down:I,up:I,link:I,order:I,offset:F,weight:F,momentum:F,end:I});
  }
  prepare(b,c){
    this.reserve(b.size);
    const {up,down,link}=this;
    up.fill(-1,0,b.size);down.fill(-1,0,b.size);
    for(let k=0;k<c.size;k++){
      if(c.pair[k]!==1||Math.abs(c.y[k])!==1||c.x[k]!==0||
        Math.abs(c.armA[k]+c.armA[k+1])>1e-7||Math.abs(c.armB[k]+c.armB[k+1])>1e-7)continue;
      const i=c.y[k]>0?c.i[k]:c.j[k],j=c.y[k]>0?c.j[k]:c.i[k];
      if(i<0||down[i]!==-1||j>=0&&(up[j]!==-1||b.y[j]<=b.y[i]))continue;
      down[i]=j<0?-2:j;link[i]=k;
      if(j>=0)up[j]=i;
    }
    for(let i=0;i<b.size;i++)if(down[i]<0&&up[i]>=0)this.chain(b,c,i);
  }
  chain(b,c,base){
    let n=0,count=0,offset=0;
    const {link,up,end,weight,momentum,order}=this;
    for(let i=base;i>=0;i=up[i]){
      const mass=1/b.im[i];
      if(i!==base)offset+=c.target[link[i]];
      order[n]=i;this.offset[n]=offset;
      weight[count]=mass;momentum[count]=mass*(b.vy[i]+offset);
      end[count]=n++;count++;
      while(count>1){
        const j=count-1;
        if(momentum[j-1]*weight[j]>=momentum[j]*weight[j-1])break;
        weight[j-1]+=weight[j];momentum[j-1]+=momentum[j];end[j-1]=end[j];count--;
      }
    }
    const floor=this.down[base]===-2,limit=floor?-c.target[link[base]]:Infinity;
    let load=0;
    for(let k=count-1;k>=0;k--){
      const v=Math.min(limit,momentum[k]/weight[k]);
      for(let j=end[k];j>=(k?end[k-1]+1:0);j--){
        const i=order[j];
        load+=(b.vy[i]+this.offset[j]-v)/b.im[i];
        if(j||floor)c.n[link[i]]=c.n[link[i]+1]=Math.max(0,.5*load);
      }
    }
  }
  project(b,c,dy){
    for(let i=0;i<b.size;i++)if(this.down[i]===-2){
      let limit=0;
      for(let j=i;j>=0;j=this.up[j]){
        limit=dy[j]=Math.min(dy[j],limit+c.sep[this.link[j]]+.006);
      }
    }
  }
}
