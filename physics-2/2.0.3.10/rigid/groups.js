import {Columns} from '../core/store.js';
const U=Uint32Array,B=Uint8Array;
// The CCD forest owns time, the contact forest only owns work lists.
// The solver reuses its sleep connectivity scratch for the latter.
// A speculative bridge can become active; always retain it in the
// global unilateral correction, even when its endpoints are separate.
export class ContactGroups extends Columns {
  constructor(){
    super({offset:U,size:U,head:U,next:U,roots:U,moving:B,side:B,stack:B,invalid:B});
  }
  build(b,c,q,solver,f){
    solver.groups(b,c);
    const p=solver.parent,n=b.size;
    this.reserve(n+1);
    this.size.fill(0,0,n);this.head.fill(0,0,n);
    this.moving.fill(0,0,n);this.side.fill(0,0,n);
    this.stack.fill(0,0,n);this.invalid.fill(1,0,n);
    q.use.fill(0,0,c.size);q.fixed.fill(0,0,c.size);
    let groups=0;
    for(let k=0;k<c.size;k++){
      const i=c.i[k],j=c.j[k],g=p[i];
      if(j>=0&&p[j]!==g){f.bridges++;continue}
      if(!this.size[g]++){this.roots[groups++]=g;this.invalid[g]=0}
      if(c.pair[k]||c.grain[k])this.stack[g]=1;
      if(j>=0&&Math.abs(c.x[k])>.48&&c.sep[k]<=.055)this.side[g]=1;
    }
    for(let i=0;i<n;i++){
      const g=p[i];if(!this.size[g])continue;
      this.next[i]=this.head[g];this.head[g]=i+1;
      if((Math.abs(b.vx[i])+Math.abs(b.spin[i])*b.radius[i])*c.plan.dt>.055)this.moving[g]=1;
      if(b.geometry[i]||b.sleep[i]||!c.plan.h[i])this.invalid[g]=1;
    }
    let count=0,end=0;
    f.groups+=groups;
    for(let z=0;z<groups;z++){
      const g=this.roots[z];
      // An isolated scalar row has an analytic classical projection.
      if(this.size[g]===1||this.invalid[g]||!this.moving[g]||this.stack[g]&&!this.side[g]){
        if(this.invalid[g])f.unsupported++;else if(this.size[g]===1)f.singleGroups++;else f.supportGroups++;
        this.invalid[g]=1;
        f.skipGroups++;this.size[g]=0;continue;
      }
      this.roots[count++]=g;this.offset[g]=end;end+=this.size[g];this.size[g]=0;
    }
    if(!count)return 0;
    for(let k=0;k<c.size;k++){
      const g=p[c.i[k]],j=c.j[k];
      if(this.invalid[g]||!this.moving[g]||this.stack[g]&&!this.side[g]||j>=0&&p[j]!==g)continue;
      q.order[this.offset[g]+this.size[g]++]=k;
    }
    return count;
  }
}
