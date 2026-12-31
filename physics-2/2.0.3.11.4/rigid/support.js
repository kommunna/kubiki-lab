import {Columns,DISC} from '../core/store.js';
const I=Int32Array,F=Float64Array;

// Warm start a chain of near-horizontal faces, also when the bottom
// contacts belong to different grains. The full angular/friction solve
// follows. An eccentric load cannot be carried by a negative pressure.
export class Support extends Columns {
  constructor(){
    super({pn:F,pt:F,pf:F,down:I,up:I,link:I,other:I,order:I,offset:F,weight:F,momentum:F,end:I,
      tag:F,above:F,leftId:F,rightId:F,ax0:F,ax1:F,normal:F,dt:F,load0:F,load1:F,drag0:F,drag1:F});
  }
  prepare(b,c,dy,game,gravity,held,f){
    if(this.generation!==c.generation||this.gravity!==gravity){
      this.tag.fill(0);this.generation=c.generation;this.gravity=gravity;
    }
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
      if(c.pair[k]!==1||Math.abs(c.target[k]-c.target[k+1])>1e-5&&
          !(game&&Math.abs(c.sep[k]-c.sep[k+1])<.08)||
          c.ax[k]*c.ax[k+1]>0||c.bx[k]*c.bx[k+1]>0||down[i]!==-1||
          j>=0&&(up[j]!==-1||b.y[j]<=b.y[i]))continue;
      down[i]=j<0?-2:j;link[i]=k;other[i]=k+1;
      if(j>=0)up[j]=i;
    }
    for(let i=0;i<b.size;i++)if(down[i]<0&&up[i]>=0){
      if(game&&down[i]===-2){
        // A compressed flat face has one closing speed. Mismatched
        // restitution at the two ends breaks the pressure path on impact.
        // Leave the free top, a held body and rocking contacts alone.
        for(let q=i;up[q]>=0;q=up[q]){
          if(q===held||down[q]===held)continue;
          const a=link[q],z=other[q];
          if(a===z||c.grain[a])continue;
          if(Math.abs(c.sep[a]-c.sep[z])>.08)continue;
          const target=Math.min(0,Math.max(c.target[a],c.target[z]));
          c.target[a]=c.target[z]=target;
        }
      }
      if(game&&down[i]===-2&&this.restore(b,c,i,held,f)){
        if(c.depth>.006)this.chain(b,c,i,dy);
        continue;
      }
      this.chain(b,c,i,null);
      if(c.depth>.006)this.chain(b,c,i,dy);
      if(down[i]===-2&&this.balance(b,c,i)&&game)this.save(b,c,i,held);
    }
  }
  // Cache only an impulse seed. The regular sweeps still see every
  // constraint. Check the entire load path before writing any impulse.
  calm(b,c,i,held){
    return i!==held&&!c.plan.cold[i]&&b.quiet[i]>0&&
      Math.abs(b.vx[i])+Math.abs(b.vy[i]-this.gravity*c.plan.h[i])+
      b.radius[i]*Math.abs(b.spin[i])<.001;
  }
  restore(b,c,base,held,f){
    let n=0;
    for(let i=base;i>=0;i=this.up[i]){
      const a=this.link[i],d=this.other[i],j=this.up[i];
      if(this.tag[i]!==b.revision[i]||!this.calm(b,c,i,held)||a===d||
        this.dt[i]!==c.plan.h[i]||this.above[i]!== (j<0?0:b.revision[j])||
        this.leftId[i]!==c.idB[a]||this.rightId[i]!==c.idB[d]||
        c.target[a]||c.target[d]||Math.max(c.sep[a],c.sep[d])>.055||
        c.x[a]!==this.normal[i]||c.x[d]!==c.x[a]||c.y[a]!==c.y[d]||
        Math.abs(c.ax[a]-this.ax0[i])+Math.abs(c.ax[d]-this.ax1[i])>.0001)return false;
      n++;
    }
    for(let i=base;i>=0;i=this.up[i]){
      const a=this.link[i],d=this.other[i];
      c.n[a]=this.load0[i];c.t[a]=this.drag0[i];c.n[d]=this.load1[i];c.t[d]=this.drag1[i];
    }
    f.bearingHits+=n;
    return true;
  }
  save(b,c,base,held){
    for(let i=base;i>=0;i=this.up[i])if(!this.calm(b,c,i,held))return;
    for(let i=base;i>=0;i=this.up[i]){
      const a=this.link[i],d=this.other[i],j=this.up[i];
      this.tag[i]=b.revision[i];this.dt[i]=c.plan.h[i];this.above[i]=j<0?0:b.revision[j];
      this.leftId[i]=c.idB[a];this.rightId[i]=c.idB[d];this.normal[i]=c.x[a];
      this.ax0[i]=c.ax[a];this.ax1[i]=c.ax[d];
      this.load0[i]=c.n[a];this.drag0[i]=c.t[a];this.load1[i]=c.n[d];this.drag1[i]=c.t[d];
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
    return true;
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
