import {Columns} from '../core/store.js';
const I=Int32Array,F=Float64Array;

// Warm-start preconditioner for flat support chains. Weighted
// isotonic projection gives the exact 1-D normal impulse for an isolated
// chain. Tangential constraints and any other contacts still use PGS.
export class Support extends Columns {
  constructor(){
    super({down:I,up:I,link:I,order:I,offset:F,weight:F,momentum:F,end:I});
  }
  prepare(b,c,dy){
    this.reserve(b.size);
    const {up,down,link}=this;
    up.fill(-1,0,b.size);down.fill(-1,0,b.size);
    for(let k=0;k<c.size;k++){
      if(c.pair[k]!==1||Math.abs(c.x[k])>1e-10||Math.abs(c.y[k])<.9999999999||
        Math.abs(c.sep[k]-c.sep[k+1])>1e-8||Math.abs(c.target[k]-c.target[k+1])>1e-6)continue;
      const i=c.y[k]>0?c.i[k]:c.j[k],j=c.y[k]>0?c.j[k]:c.i[k];
      if(i<0||c.armA[k]*c.armA[k+1]>0||c.armB[k]*c.armB[k+1]>0||down[i]!==-1||j>=0&&(up[j]!==-1||b.y[j]<=b.y[i]))continue;
      down[i]=j<0?-2:j;link[i]=k;
      if(j>=0)up[j]=i;
    }
    for(let i=0;i<b.size;i++)if(down[i]<0&&up[i]>=0){
      this.chain(b,c,i,null);
      if(c.depth>.006)this.chain(b,c,i,dy);
    }
  }
  chain(b,c,base,dy){
    let n=0,count=0,offset=0;
    const {link,up,end,weight,momentum,order}=this;
    for(let i=base;i>=0;i=up[i]){
      const mass=1/b.im[i];
      if(i!==base)offset+=dy?-c.sep[link[i]]-.006:c.target[link[i]];
      order[n]=i;this.offset[n]=offset;
      weight[count]=mass;momentum[count]=mass*((dy?0:b.vy[i])+offset);
      end[count]=n++;count++;
      while(count>1){
        const j=count-1;
        if(momentum[j-1]*weight[j]>=momentum[j]*weight[j-1])break;
        weight[j-1]+=weight[j];momentum[j-1]+=momentum[j];end[j-1]=end[j];count--;
      }
    }
    const floor=this.down[base]===-2,limit=floor?(dy?c.sep[link[base]]+.006:-c.target[link[base]]):Infinity;
    let load=0,moment=0;
    for(let k=count-1;k>=0;k--){
      const v=Math.min(limit,momentum[k]/weight[k]);
      for(let j=end[k];j>=(k?end[k-1]+1:0);j--){
        const i=order[j];
        const force=((dy?0:b.vy[i])+this.offset[j]-v)/b.im[i];
        load+=force;moment+=force*(b.x[i]-b.x[base]);
        if(dy){dy[i]=v-this.offset[j];continue}
        if(!j&&!floor)continue;
        // Match both the resultant and its moment. An unbalanced load
        // cannot be supported by a negative normal impulse: use PGS.
        const h=link[i],x=b.x[c.i[h]]-b.x[base];
        const a=x+c.armA[h]*c.y[h],d=x+c.armA[h+1]*c.y[h];
        const u=(moment-load*d)/(a-d);
        if(u< -1e-7||load-u< -1e-7){
          c.n[h]=Math.max(0,Math.min(load,u));c.n[h+1]=Math.max(0,load-c.n[h]);
          if(load<1e-7){load=0;moment=0}
          continue;
        }
        if(!dy){c.n[h]=Math.max(0,u);c.n[h+1]=Math.max(0,load-u)}
      }
    }
  }
}
