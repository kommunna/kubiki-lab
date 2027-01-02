import {Packets} from '../sand/packets.js';

// A cell owns one translation while its grains move together. The
// contact layer sees the true disc positions at every interface. The
// shared contact kernel can therefore drop entire same-owner runs.
export class Field extends Packets {
  constructor(){
    super();
    this.n=this.flux=0;
  }
  transfer(e,p){
    this.used=true;
    const g=e.s.sand,q=e.q,t=this.field;
    const {x,y,degree,base}=p,{r,weight,bond,x:X,y:Y}=g;
    const {near,quiet}=e.state,{pathLoad}=e.bed;
    const {u:U,v:V,sleep}=q,n=g.size,R=e.radius;
    const pitch=9*R,inv=1/pitch,W=3+Math.ceil(e.w*inv);
    const N=W*(3+Math.ceil(e.h*inv));
    this.rows.reserve(n+1);t.reserve(N);
    if(this.leaders.length<N){
      this.leaders=new Uint32Array(t.capacity);
      this.wave=new Uint8Array(t.capacity);
    }
    const {wave,leaders}=this;
    const {list,count,packing,mass,u,v,energy,pressure,mix,du,dv}=t;
    const {group,drift,rep,load,ids,dx,dy}=this.rows;
    if(this.sequence!==e.version||this.tick!==e.completed-1||W!==this.cols){
      wave.fill(0);drift.fill(0);
    }
    this.sequence=e.version;this.tick=e.completed;this.cols=W;
    const A=pitch*pitch*.25,S=R*R,edge=1.65*R;
    const routed=e.driver.compressed?e.driver.flow.site:null;
    this.flux=routed?e.driver.flow.count:0;
    this.rest=n-e.awakeCount;
    packing.fill(0,0,N);
    group.fill(0,0,n+1);
    let used=0,candidates=0;
    const upright=e.gravity>0&&!e.s.gravityX;
    for(let i=1;i<=n;i++){
      const a=i-1,k=1+Math.floor(x[i]*inv)+(1+Math.floor(y[i]*inv))*W;
      const m=r[a]*r[a];
      packing[k]+=m;
      rep[i]=i;load[i]=1;dx[i]=dy[i]=0;
      // Preserve load paths, capillary bonds, unusual materials and
      // any grain already moved by the volume solve.
      if(!upright||sleep[i]||near[i]||pathLoad[i]||routed&&!routed[i]||bond[a]||weight[a]!==1||
         x[i]<edge||y[i]<edge||x[i]>e.w-edge||y[i]>e.h-edge||
         drift[i]>.075*R||degree[i]<2||quiet[i]>=10)continue;
      const ax=U[i],ay=V[i],vv=ax*ax+ay*ay;
      // Do not weld a stream in free fall onto the layer it is landing
      // on. Contacts must absorb the normal impact before joining it.
      if(ay>.1*R&&ay-g.vy[a]*e.dt>.035*R||vv>S||
         !base[i]&&vv<.002*S||Math.abs(x[i]-X[a]-ax)+Math.abs(y[i]-Y[a]-ay)>.015*R)continue;
      if(!count[k]){
        leaders[k]=0;list[used++]=k;mass[k]=u[k]=v[k]=energy[k]=0;
      }
      ids[candidates++]=i;group[i]=k;count[k]++;mass[k]+=m;
      u[k]+=m*ax;v[k]+=m*ay;energy[k]+=m*vv;
    }
    // Retire empty or disturbed cells. Only a continuous interval of
    // low strain is eligible for the relaxed retention criterion.
    for(let k=W;k<N-W;k++)if(!count[k])wave[k]=0;
    this.n=used;
    if(e.nearCount)this.interface(e,inv,W);
    for(let n=0;n<used;n++){
      const k=list[n],m=mass[k],vx=u[k]/m,vy=v[k]/m;
      const density=packing[k]/A,hot=energy[k]/m-vx*vx-vy*vy;
      // Hysteresis applies only to proven coherent cells. High shear,
      // disappearing feet and free surfaces stay fully articulated.
      const was=wave[k]===1;
      if(density<(was ? .55 : .66)||density>1.24||m<A*.22||hot>(was ? .032 : .019)*S||
        Math.min(packing[k-1],packing[k+1],packing[k-W],packing[k+W])<.18*A){
        wave[k]=0;continue;
      }
      wave[k]=1;
      u[k]=vx;v[k]=vy;mix[k]=1;du[k]=dv[k]=0;
      pressure[k]=Math.max(0,density-.74);
      this.moving++;this.carried+=count[k];
    }
    for(let n=0;n<used;n++){
      const k=list[n];
      if(!mix[k])continue;
      if(mix[k+1])this.face(t,k,k+1,false);
      if(mix[k+W])this.face(t,k,k+W,true);
    }
    let live=0;
    // Compact the candidate list in place. A rejected cell costs one
    // sequential read per candidate, independent of sleeping capacity.
    for(let t=0;t<candidates;t++){
      const i=ids[t],k=group[i];
      if(!mix[k]){group[i]=0;continue}
      const a=i-1;
      ids[live++]=i;
      if(!leaders[k])leaders[k]=i;
      const j=rep[i]=leaders[k];
      load[i]=r[a]*r[a]/mass[k];
      dx[i]=X[a]-X[j-1];dy[i]=Y[a]-Y[j-1];
      x[i]=X[a]+(U[i]=u[k]+du[k]);
      y[i]=Y[a]+(V[i]=v[k]+dv[k]);
    }
    for(let n=0;n<used;n++){
      const k=list[n];count[k]=mix[k]=0;
    }
  }
}
