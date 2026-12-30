import {Columns,DISC} from '../core/store.js';
const I=Int32Array,F=Float64Array;

// Warm start a chain of near-horizontal faces, also when the bottom
// contacts belong to different grains. The full angular/friction solve
// follows. An eccentric load cannot be carried by a negative pressure.
export class Support extends Columns {
  constructor(){
    super({pn:F,pt:F,pf:F,down:I,up:I,link:I,other:I,order:I,offset:F,weight:F,momentum:F,end:I});
  }
  prepare(b,c,dy,game){
    this.reserve(b.size);
    const {up,down,link,other}=this;
    up.fill(-1,0,b.size);down.fill(-1,0,b.size);
    for(let k=0;k<c.size;k++){
      if(Math.abs(c.y[k])<.985)continue;
      const i=c.y[k]>0?c.i[k]:c.j[k],j=c.y[k]>0?c.j[k]:c.i[k];
      if(i<0)continue;
      if(j<0&&c.grain[k]){
        if(c.sep[k]>.055||down[i]>=0)continue;
        c.n[k]=c.t[k]=0;
        if(down[i]===-1){down[i]=-2;link[i]=other[i]=k}
        if(c.ax[k]<c.ax[link[i]])link[i]=k;
        if(c.ax[k]>c.ax[other[i]])other[i]=k;
        continue;
      }
      // Coaxial discs transmit the vertical load through their centres.
      // Seed these as a single-row column, without introducing a torque.
      if(game&&b.shape[i]===DISC&&(j<0||b.shape[j]===DISC)&&Math.abs(c.x[k])<1e-8&&
          down[i]===-1&&(j<0||up[j]===-1&&b.y[j]>b.y[i])){
        down[i]=j<0?-2:j;link[i]=other[i]=k;
        if(j>=0)up[j]=i;
        continue;
      }
      if(c.pair[k]!==1||Math.abs(c.target[k]-c.target[k+1])>1e-5||
          c.ax[k]*c.ax[k+1]>0||c.bx[k]*c.bx[k+1]>0||down[i]!==-1||
          j>=0&&(up[j]!==-1||b.y[j]<=b.y[i]))continue;
      down[i]=j<0?-2:j;link[i]=k;other[i]=k+1;
      if(j>=0)up[j]=i;
    }
    for(let i=0;i<b.size;i++)if(down[i]<0&&up[i]>=0){
      this.chain(b,c,i,null);
      if(c.depth>.006)this.chain(b,c,i,dy);
      if(down[i]===-2)this.balance(b,c,i);
    }
  }
  // Solve the sticking branch as a force and moment balance. This is
  // only an impulse seed. The two endpoints must actually touch, their
  // pressures must be nonnegative and each must satisfy Coulomb friction.
  // PGS still sees every row and resolves sliding and outside impacts.
  balance(b,c,base){
    let top=base;
    while(this.up[top]>=0)top=this.up[top];
    let x=0,y=0,moment=0;
    for(let i=top;i>=0;i=this.down[i]){
      const a=this.link[i],d=this.other[i];
      if(a===d||c.sep[a]>.055||c.sep[d]>.055||c.target[a]||c.target[d])return;
      if(Math.abs(c.x[a]-c.x[d])+Math.abs(c.y[a]-c.y[d])>1e-8)return;
      const vx=b.vx[i]/b.im[i],vy=b.vy[i]/b.im[i];
      x+=vx;y+=vy;
      moment+=(b.x[i]-b.x[base])*vy-(b.y[i]-b.y[base])*vx+(b.ii[i]?b.spin[i]/b.ii[i]:0);
      const sign=Math.sign(c.y[a]),nx=c.x[a]*sign,ny=c.y[a]*sign;
      const n=x*nx+y*ny,t=y*nx-x*ny;
      if(n<=0||Math.abs(t)>.54*n)return;
      const dx=b.x[c.i[a]]-b.x[base],dy=b.y[c.i[a]]-b.y[base];
      const ma=(dx+c.ax[a])*y-(dy+c.ay[a])*x;
      const md=(dx+c.ax[d])*y-(dy+c.ay[d])*x;
      if(Math.abs(ma-md)<1e-10)return;
      const fraction=(moment-md)/(ma-md);
      if(fraction<0||fraction>1)return;
      this.weight[i]=n;this.momentum[i]=t;this.offset[i]=fraction;
    }
    for(let i=top;i>=0;i=this.down[i]){
      const a=this.link[i],d=this.other[i],u=this.offset[i];
      c.n[a]=this.weight[i]*u;c.t[a]=this.momentum[i]*u;
      c.n[d]=this.weight[i]*(1-u);c.t[d]=this.momentum[i]*(1-u);
    }
  }
  // If the centre of impulse is outside the bearing span, the
  // sticking solution rocks around an endpoint. Solve for its actual
  // angular velocity using the parallel-axis theorem over the loaded
  // pool. The ordinary solver handles any slip or separation.
  pivot(b,c,last,contact){
    const px=b.x[c.i[contact]]+c.ax[contact],py=b.y[c.i[contact]]+c.ay[contact];
    let inertia=0,L=0;
    for(let k=0;k<=last;k++){
      const i=this.order[k],x=b.x[i]-px,y=b.y[i]-py;
      if(!b.ii[i])return;
      inertia+=(x*x+y*y)/b.im[i]+1/b.ii[i];
      L+=(x*(b.vy[i]+this.offset[k])-y*b.vx[i])/b.im[i]+b.spin[i]/b.ii[i];
    }
    const w=L/inertia;
    let X=0,Y=0,M=0;
    for(let k=last;k>=0;k--){
      const i=this.order[k],x=b.x[i]-px,y=b.y[i]-py;
      const vx=(b.vx[i]+w*y)/b.im[i],vy=(b.vy[i]+this.offset[k]-w*x)/b.im[i];
      X+=vx;Y+=vy;M+=x*vy-y*vx+(b.spin[i]-w)/b.ii[i];
      const a=this.link[i],d=this.other[i],s=Math.sign(c.y[a]);
      const n=(X*c.x[a]+Y*c.y[a])*s,t=(Y*c.x[a]-X*c.y[a])*s;
      if(n<0||Math.abs(t)>.54*n)return;
      const dx=b.x[c.i[a]]-px,dy=b.y[c.i[a]]-py;
      const ma=(dx+c.ax[a])*Y-(dy+c.ay[a])*X,md=(dx+c.ax[d])*Y-(dy+c.ay[d])*X;
      const f=k?(M-md)/(ma-md):+(contact===a);
      if(!(f>=0&&f<=1))return;
      this.pn[k]=n;this.pt[k]=t;this.pf[k]=f;
    }
    for(let k=0;k<=last;k++){
      const i=this.order[k],a=this.link[i],d=this.other[i],f=this.pf[k];
      c.n[a]=this.pn[k]*f;c.t[a]=this.pt[k]*f;
      if(a!==d){c.n[d]=this.pn[k]*(1-f);c.t[d]=this.pt[k]*(1-f)}
    }
  }
  gap(c,i){
    const l=this.link[i],r=this.other[i];
    return (Math.min(c.sep[l],c.sep[r])+.006)/Math.abs(c.y[l]);
  }
  chain(b,c,base,dy){
    let n=0,count=0,offset=0;
    const {link,other,up,end,weight,momentum,order}=this;
    for(let i=base;i>=0;i=up[i]){
      const mass=1/b.im[i];
      if(i!==base)offset+=dy?-this.gap(c,i):c.target[link[i]]/Math.abs(c.y[link[i]]);
      order[n]=i;this.offset[n]=offset;
      weight[count]=mass;momentum[count]=mass*((dy?0:b.vy[i])+offset);
      end[count]=n++;count++;
      while(count>1){
        const j=count-1;
        if(momentum[j-1]*weight[j]>=momentum[j]*weight[j-1])break;
        weight[j-1]+=weight[j];momentum[j-1]+=momentum[j];end[j-1]=end[j];count--;
      }
    }
    const floor=this.down[base]===-2,limit=floor?(dy?this.gap(c,base):-c.target[link[base]]):Infinity;
    let load=0,moment=0;
    for(let k=count-1;k>=0;k--){
      const v=Math.min(limit,momentum[k]/weight[k]);
      for(let j=end[k];j>=(k?end[k-1]+1:0);j--){
        const i=order[j];
        const force=((dy?0:b.vy[i])+this.offset[j]-v)/b.im[i];
        load+=force;moment+=force*(b.x[i]-b.x[base]);
        if(dy){dy[i]=v-this.offset[j];continue}
        if(!j&&!floor)continue;
        const h=link[i],l=other[i],x=b.x[c.i[h]]-b.x[base];
        const a=x+c.ax[h],d=x+c.ax[l];
        // Separated isotonic pools transmit neither load nor torque.
        // Never warm a separating row with the preceding impact.
        if(load<1e-7){
          c.n[h]=c.t[h]=c.n[l]=c.t[l]=0;
          load=moment=0;
          continue;
        }
        if(h===l&&!c.grain[h]&&b.shape[i]===DISC){
          c.n[h]=load;c.t[h]=0;
          continue;
        }
        if(Math.abs(a-d)<1e-8)continue;
        const u=(moment-load*d)/(a-d);
        if(u< -1e-7||load-u< -1e-7){
          if(!j&&floor)this.pivot(b,c,end[k],u<0?l:h);
          continue;
        }
        c.n[h]=Math.max(0,u)*Math.abs(c.y[h]);c.t[h]=u*c.x[h]*Math.sign(c.y[h]);
        c.n[l]=Math.max(0,load-u)*Math.abs(c.y[l]);c.t[l]=(load-u)*c.x[l]*Math.sign(c.y[l]);
      }
    }
  }
}
