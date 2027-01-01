import {Columns} from '../core/store.js';
const U=Uint32Array;

// A second, directed stream only for the load paths below free rigid
// bodies. It is built before rigid CCD. Never solve a disc pair twice.
// Bed.walk and the Matter contact rows consume these edges as supports.
export class Bearings extends Columns {
  constructor(){super({i:U,j:U,above:U})}
  build(e){
    const bed=e.bed,z=e.state;
    this.e=e;this.size=0;
    for(let n=0;n<bed.count;n++){
      const i=bed.queue[n];
      z.up[i]=0;
      if(e.q.sleep[i]){
        const j=z.support[i];
        if(j>0)this.mark(j);
      }else e.grid.query(i,e.q,this);
    }
  }
  mark(j){
    const bed=this.e.bed;
    if(!bed.pathLoad[j]){
      bed.pathLoad[j]=1;
      bed.queue[bed.count++]=j;
    }
  }
  test(i,j,q){
    const e=this.e,g=e.s.sand;
    if(i===j)return;
    e.checks++;
    const a=i-1,b=j-1,dy=g.y[b]-g.y[a],r=g.r[a]+g.r[b];
    if(dy<.48*r||dy>r+.1)return;
    const dx=g.x[a]-g.x[b];
    if(dx*dx+dy*dy>(r+.1)**2)return;
    const u=dx+q.u[i]-q.u[j],v=dy+q.v[j]-q.v[i];
    if(v<=0||u*u+v*v>(r+.1)**2)return;
    const k=++this.size;
    if(k>=this.capacity)this.reserve(k+1);
    this.i[k]=i;this.j[k]=j;
    this.above[k]=e.state.up[i];e.state.up[i]=k;
    this.mark(j);
  }
}
