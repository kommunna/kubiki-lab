import {Columns} from '../core/store.js';
import {Field} from './bulk.js';
const U=Uint32Array,F=Float64Array;

// The coarse grid transports dry interiors. The contact grid sees the
// exposed grains, including those at the edges of two different packets.
// An interior is valid only for a common translation from the last pose.
// Surface loads, position corrections and swept boundaries break it up.
export class Packets extends Field {
  constructor(){
    super();
    this.rows=new Columns({group:U,drift:F,skip:U,rep:U,load:F,ids:U,dx:F,dy:F});
    this.leaders=new U(0);this.wave=new Uint8Array(0);this.sequence=this.tick=-1;
  }
  get bytes(){return super.bytes+this.rows.bytes+this.leaders.byteLength+this.wave.byteLength}
  transfer(e,p){
    this.used=true;
    const g=e.s.sand,q=e.q,z=e.state,t=this.field;
    const R=e.radius,pitch=8*R,inv=1/pitch,W=3+Math.ceil(e.w*inv);
    const N=W*(3+Math.ceil(e.h*inv)),n=g.size;
    this.rows.reserve(n+1);t.reserve(N);
    if(this.leaders.length<N){
      this.leaders=new Uint32Array(t.capacity);this.wave=new Uint8Array(t.capacity);
    }
    const wave=this.wave;
    if(this.cols!==W||this.sequence!==e.version||this.tick!==e.completed-1)wave.fill(0);
    this.cols=W;
    const leaders=this.leaders;
    const {list,count,packing,mass,u,v,energy,pressure,mix,du,dv}=t;
    const {group,drift}=this.rows,{x,y,degree,base}=p;
    const {pathLoad}=e.bed,{r,weight,bond,x:X,y:Y}=g;
    const {near}=z,{sleep,u:U,v:V}=q;
    this.rest=n-e.awakeCount;
    group.fill(0,0,n+1);
    if(this.sequence!==e.version||this.tick!==e.completed-1)drift.fill(0);
    this.sequence=e.version;this.tick=e.completed;
    // Sparse activity already has a cached Verlet stream. Never carry
    // old pressure across an interval without grid transport.
    if(e.batch.hybrid.local){wave.fill(0);return}
    const {rep,load,ids,dx,dy}=this.rows;
    const edge=R*1.6;
    const farX=e.w-edge,farY=e.h-edge;
    const nominal=pitch*pitch*.25,scale=R*R;
    // Volume includes the transition belt, even if it is wet or at rest.
    packing.fill(0,0,N);
    // A pressure front has a finite range and can only propagate
    // through occupied cells. Gravity predictions alone never seed it.
    const next=t.front;
    for(let k=0;k<N;k++)next[k]=wave[k]?wave[k]-1:0;
    let used=0;
    for(let i=1;i<=n;i++){
      const a=i-1;
      const k=1+Math.floor(x[i]*inv)+(1+Math.floor(y[i]*inv))*W;
      const m=r[a]*r[a];
      packing[k]+=m;
      if(!sleep[i]&&((g.vx[a]*g.vx[a]+g.vy[a]*g.vy[a])*e.dt*e.dt>.25*scale||
         Math.abs(x[i]-X[a])+Math.abs(y[i]-Y[a])>R))next[k]=12;
      rep[i]=i;load[i]=1;dx[i]=dy[i]=0;
      if(x[i]<edge||x[i]>farX||y[i]<edge||y[i]>farY||sleep[i]||near[i]||pathLoad[i]||!base[i]||degree[i]<2||
         weight[a]!==1||bond[a]||drift[i]>.05*R)continue;
      const vx=U[i],vy=V[i],vv=vx*vx+vy*vy;
      if(vy>.10*R&&vy-g.vy[a]*e.dt>.035*R||vv>.32*scale||
         Math.abs(x[i]-X[a]-vx)+Math.abs(y[i]-Y[a]-vy)>.01*R)continue;
      if(!count[k]){
        list[used++]=k;leaders[k]=0;
        mass[k]=u[k]=v[k]=energy[k]=0;
      }
      group[i]=k;count[k]++;
      mass[k]+=m;
      u[k]+=m*vx;v[k]+=m*vy;energy[k]+=m*vv;
    }
    if(e.nearCount)this.interface(e,inv,W);
    for(let k=W;k<N-W;k++){
      wave[k]=packing[k]>.35*nominal?
        Math.max(next[k],next[k-1],next[k+1],next[k-W],next[k+W]):next[k];
    }
    for(let a=0;a<used;a++){
      const k=list[a],m=mass[k],vx=u[k]/m,vy=v[k]/m;
      const density=packing[k]/nominal;
      if(!wave[k]||density<.62||m<.24*nominal||energy[k]<.0004*m||energy[k]/m-vx*vx-vy*vy>.026*scale)continue;
      u[k]=vx;v[k]=vy;mix[k]=1;du[k]=dv[k]=0;
      pressure[k]=Math.max(0,density-.65);
      this.moving++;this.carried+=count[k];
    }
    for(let a=0;a<used;a++){
      const k=list[a];
      if(!mix[k])continue;
      if(mix[k+1])this.face(t,k,k+1,false);
      if(mix[k+W])this.face(t,k,k+W,true);
    }
    let live=0;
    for(let i=1;i<=n;i++){
      const k=group[i];
      if(!k)continue;
      if(!mix[k]){group[i]=0;continue}
      const a=i-1;
      ids[live++]=i;
      if(!leaders[k])leaders[k]=i;
      const j=rep[i]=leaders[k];
      load[i]=r[a]*r[a]/mass[k];
      dx[i]=X[a]-X[j-1];dy[i]=Y[a]-Y[j-1];
      // Exact internal volume conservation. External constraints still
      // act on this grain, their displacement is debited on commit.
      x[i]=X[a]+(U[i]=u[k]+du[k]);
      y[i]=Y[a]+(V[i]=v[k]+dv[k]);
    }
    for(let a=0;a<used;a++){
      const k=list[a];count[k]=mix[k]=0;
    }
  }
  // Corrections of exposed rows are shared immediately within the region.
  scatter(p){
    const {ids,rep,dx,dy}=this.rows;
    for(let a=0;a<this.carried;a++){
      const i=ids[a],j=rep[i];
      p.x[i]=p.x[j]+dx[i];p.y[i]=p.y[j]+dy[i];
    }
  }
}
