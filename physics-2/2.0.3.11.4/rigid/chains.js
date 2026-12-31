import {Columns} from '../core/store.js';
const I=Int32Array,F=Float64Array;
// Selected active contact paths have a block tridiagonal effective mass.
// Each link uses at most two normals and one independent sticking tangent.
// All other rows are held at their current impulse for this correction only.
export class Chains extends Columns{
  constructor(){
    super({above:I,below:I,first:I,second:I,order:I});
    this.eq=new Columns({k:I,x:F,y:F,a:F,d:F,t:I,rhs:F,inv:F,l1:F,l2:F,l3:F,l4:F,l5:F});
  }
  row(c,k,dir,friction){
    const q=this.eq,r=this.count++;
    q.k[r]=k;q.t[r]=friction;
    q.x[r]=(friction?-c.y[k]:c.x[k])*dir;
    q.y[r]=(friction?c.x[k]:c.y[k])*dir;
    q.a[r]=(dir>0?(friction?c.ta[k]:c.armA[k]):(friction?c.tb[k]:c.armB[k]))*dir;
    q.d[r]=(dir>0?(friction?c.tb[k]:c.armB[k]):(friction?c.ta[k]:c.armA[k]))*dir;
  }
  // LDLᵀ with half-bandwidth 5. Rejected pivots leave the original
  // PGS impulses and body velocities untouched.
  project(b,c,top,frontier,stamp){
    const q=this.eq;
    const L=this.L??=[null,q.l1,q.l2,q.l3,q.l4,q.l5];
    let prev=0;
    this.count=0;
    for(let i=top;i>=0&&this.first[i]>=0;i=this.below[i]){
      const j=this.below[i],k=this.first[i],h=this.second[i],dir=c.i[k]===i?1:-1;
      const start=this.count;
      this.row(c,k,dir,0);
      if(h>=0)this.row(c,h,dir,0);
      const s=.54*c.n[k]-Math.abs(c.t[k]),z=h<0?-1:.54*c.n[h]-Math.abs(c.t[h]);
      if(Math.max(s,z)>1e-8)this.row(c,z>s?h:k,dir,1);
      const u=(j<0?0:b.vx[j])-b.vx[i],v=(j<0?0:b.vy[j])-b.vy[i],w=j<0?0:b.spin[j];
      const mi=b.im[i],ii=b.ii[i],mj=j<0?0:b.im[j],ij=j<0?0:b.ii[j];
      for(let r=start;r<this.count;r++){
        const x=q.x[r],y=q.y[r],a=q.a[r],d=q.d[r];
        let rhs=(q.t[r]?0:c.target[q.k[r]])-x*u-y*v+a*b.spin[i]-d*w;
        for(let l=1;l<=5;l++)L[l][r]=0;
        for(let p=prev;p<=r;p++){
          const dot=x*q.x[p]+y*q.y[p];
          let mass=p<start?-mi*dot-ii*a*q.d[p]:(mi+mj)*dot+ii*a*q.a[p]+ij*d*q.d[p];
          for(let l=prev;l<p;l++)mass-=L[r-l][r]*L[p-l][p]*q.inv[l];
          if(p<r){
            L[r-p][r]=mass/q.inv[p];
            rhs-=L[r-p][r]*q.rhs[p];
          }else{
            if(!(mass>1e-9*(mi+mj)))return 0;
            q.inv[r]=mass;q.rhs[r]=rhs;
          }
        }
      }
      prev=start;
    }
    const n=this.count;
    if(n<3)return 0;
    let scale=1,largest=0;
    for(let r=n-1;r>=0;r--){
      let v=q.rhs[r]/q.inv[r];
      for(let l=1;l<=5&&r+l<n;l++)v-=L[l][r+l]*q.rhs[r+l];
      q.rhs[r]=v;
      if(q.t[r])continue;
      const k=q.k[r],dt=r+1<n&&q.t[r+1]&&q.k[r+1]===k?q.rhs[r+1]:
        r+2<n&&q.t[r+2]&&q.k[r+2]===k?q.rhs[r+2]:0;
      const normal=c.n[k],t=c.t[k];
      if(v<0)scale=Math.min(scale,-normal/v);
      if(dt>.54*v)scale=Math.min(scale,Math.max(0,.54*normal-t)/(dt-.54*v));
      if(-dt>.54*v)scale=Math.min(scale,Math.max(0,.54*normal+t)/(-dt-.54*v));
      largest=Math.max(largest,Math.abs(v)/c.m[k],Math.abs(dt)/c.mt[k]);
    }
    if(!(largest*scale>.002&&Number.isFinite(largest)))return 0;
    for(let r=0;r<n;r++){
      const k=q.k[r],i=c.i[k],j=c.j[k],dir=c.y[k]>0?1:-1;
      const u=q.rhs[r]*scale,fx=u*q.x[r]*dir,fy=u*q.y[r]*dir;
      if(q.t[r])c.t[k]+=u;else c.n[k]=Math.max(0,c.n[k]+u);
      b.vx[i]-=fx*b.im[i];b.vy[i]-=fy*b.im[i];
      b.spin[i]-=u*(q.t[r]?c.ta[k]:c.armA[k])*b.ii[i];
      if(j>=0){
        b.vx[j]+=fx*b.im[j];b.vy[j]+=fy*b.im[j];
        b.spin[j]+=u*(q.t[r]?c.tb[k]:c.armB[k])*b.ii[j];
      }
      frontier.reopen(i,j,stamp);
    }
    return largest*scale;
  }
  run(b,c,list,size,frontier,stamp,f,shear){
    this.reserve(b.size);
    const q=this.eq;
    if(q.capacity<3*b.size){q.reserve(3*b.size);this.L=null}
    const {above,below,first,second}=this;
    above.fill(-1,0,b.size);below.fill(-1,0,b.size);first.fill(-1,0,b.size);
    let count=0,max=0;
    for(let z=0;z<size;z++){
      const k=list[z],y=c.y[k];
      if(!shear[c.plan.parent[c.i[k]]]||b.shape[c.i[k]]===2||c.n[k]<=1e-7||Math.abs(y)<.65)continue;
      const i=y>0?c.i[k]:c.j[k],j=y>0?c.j[k]:c.i[k];
      if(i<0||j>=0&&b.y[i]>=b.y[j])continue;
      const a=first[i];
      if(a>=0){
        if(below[i]!==j||c.i[k]!==c.i[a]||c.x[k]*c.x[a]+y*c.y[a]<.99999)continue;
        const h=second[i];
        if(h<0||c.n[k]>c.n[h])second[i]=k;
        if(c.n[k]>c.n[a]){second[i]=a;first[i]=k}
        continue;
      }
      if(j>=0&&above[j]!==-1)continue;
      if(j>=0)above[j]=i;
      first[i]=k;second[i]=-1;below[i]=j;
      this.order[count++]=i;
    }
    for(let l=0;l<count;l++){
      const i=this.order[l],j=below[i];
      if(above[i]!==-1||j<0||first[j]===-1)continue;
      const step=this.project(b,c,i,frontier,stamp);
      if(step){f.chainSteps++;max=Math.max(max,step)}
    }
    return max;
  }
}
