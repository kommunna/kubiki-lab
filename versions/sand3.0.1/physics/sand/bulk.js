import {Columns} from '../core/store.js';
const U=Uint32Array,F=Float64Array;

// A transient Eulerian momentum field, in solver units (distance/tick).
// No particle is replaced. A cell owns only the impulse of the grains
// selected in this step. The rigid sweep and external loads run first.
export class Field {
  constructor(){
    this.field=new Columns({list:U,count:U,packing:F,mass:F,u:F,v:F,energy:F,
      wet:F,pressure:F,mix:F,du:F,dv:F,front:Uint8Array});
    this.reset();
  }
  get bytes(){return this.field.bytes}
  reset(){
    this.used=false;this.excluded=0;this.residual=0;this.rest=this.moving=this.carried=this.links=this.internal=0;
  }
  // A coarse cell can straddle a thin moving vessel even when its
  // individual grains are outside the surface skin. Do not send flux
  // through either face of any such cell. Keep exact contacts there.
  interface(e,inv,W){
    const b=e.s.rigid,t=this.field;
    for(let n=0;n<e.nearCount;n++){
      const j=e.proxy.candidates[n],d=b.radius[j]+e.radius;
      const l=Math.max(0,Math.floor((Math.min(b.x[j],b.px[j])-d)*inv));
      const r=Math.min(W-3,Math.floor((Math.max(b.x[j],b.px[j])+d)*inv));
      const top=Math.max(0,Math.floor((Math.min(b.y[j],b.py[j])-d)*inv));
      const bottom=Math.min(Math.floor(e.h*inv),Math.floor((Math.max(b.y[j],b.py[j])+d)*inv));
      for(let y=top;y<=bottom;y++){
        const a=1+(y+1)*W;
        if(l<=r)t.packing.fill(0,a+l,a+r+1);
      }
    }
  }
  face(t,a,b,vertical){
    const x=t.u[b]-t.u[a],y=t.v[b]-t.v[a];
    const closing=vertical?-y:-x;
    if(closing<=0)return;
    const p=t.pressure[a]+t.pressure[b];
    const w=Math.min(t.mix[a],t.mix[b])*(.22+.6*Math.min(1,p));
    const normal=closing*w,mu=.26+.18*(t.wet[a]+t.wet[b]);
    const shear=Math.max(-mu*normal,Math.min(mu*normal,(vertical?x:y)*w));
    const dx=vertical?shear:-normal,dy=vertical?-normal:shear;
    const share=t.mass[b]/(t.mass[a]+t.mass[b]);
    // Bound the aggregate update through a reduced mass, not a velocity cap.
    const scale=.24;
    t.du[a]+=scale*share*dx;t.dv[a]+=scale*share*dy;
    t.du[b]-=scale*(1-share)*dx;t.dv[b]-=scale*(1-share)*dy;
    this.links++;
  }
}

// v2b3.10 reference implementation, selected explicitly on the bench.
export class Bulk extends Field {
  constructor(){
    super();
    this.skin=new Columns({i:U,j:U});
    this.members=new Columns({cell:U});
  }
  get bytes(){return this.skin.bytes+this.field.bytes+this.members.bytes}
  transfer(e,p){
    this.used=true;
    const g=e.s.sand,q=e.q,z=e.state,t=this.field;
    const R=e.radius,pitch=6*R,inv=1/pitch,W=3+Math.ceil(e.w*inv);
    const N=W*(3+Math.ceil(e.h*inv));
    this.members.reserve(g.size+1);t.reserve(N);
    const {list,count,packing,mass,u,v,energy,wet,pressure,mix,du,dv}=t;
    const {cell}=this.members,{x,y,degree}=p;
    const {pathLoad}=e.bed;
    const live=e.awakeCount;
    this.rest=g.size-live;
    cell.fill(0,0,g.size+1);
    t.front.fill(0,0,N);
    let used=0;
    // The swept interface, exposed crest, fast ejecta and any grains
    // displaced by the incompressible tool stay in the individual path.
    for(let n=0;n<live;n++){
      const i=e.awake[n],a=i-1;
      if(z.near[i]||pathLoad[i]||degree[i]<2||g.weight[a]<1)continue;
      const vx=q.u[i],vy=q.v[i],vv=vx*vx+vy*vy;
      const falling=vy>.10*R&&Math.abs(vy-g.vy[a]*e.dt)>.035*R;
      if(falling||vv>R*R||Math.abs(x[i]-g.x[a]-vx)+Math.abs(y[i]-g.y[a]-vy)>.06*R)continue;
      const k=1+Math.floor(x[i]*inv)+(1+Math.floor(y[i]*inv))*W;
      if(!count[k]){
        list[used++]=k;
        packing[k]=mass[k]=u[k]=v[k]=energy[k]=wet[k]=0;
      }
      const area=g.r[a]*g.r[a],m=area*g.weight[a];
      count[k]++;cell[i]=k;
      packing[k]+=area;mass[k]+=m;wet[k]+=m*g.bond[a];
      u[k]+=m*vx;v[k]+=m*vy;energy[k]+=m*vv;
    }
    // A chain of outlet reservations puts only its own neighbourhood
    // under compression. Grains in remote basins keep the same stencil.
    if(e.batch.routes){
      const flow=e.batch.flow;
      for(let n=0;n<flow.count;n++){
        const i=flow.ids[n],k=Math.floor(x[i]*inv)+Math.floor(y[i]*inv)*W;
        for(let a=k;a<=k+2*W;a+=W)t.front[a]=t.front[a+1]=t.front[a+2]=1;
      }
    }
    if(e.nearCount)this.interface(e,inv,W);
    const nominal=pitch*pitch*.25;
    for(let n=0;n<used;n++){
      const k=list[n],m=mass[k],vx=u[k]/m,vy=v[k]/m;
      const variance=Math.max(0,energy[k]/m-vx*vx-vy*vy);
      const density=packing[k]/nominal;
      if(density<.45||variance>.08*R*R||energy[k]<.0004*m)continue;
      // Continuous fade at both boundaries. Only velocity differences
      // are dissipated. Translating an entire packet costs no momentum.
      const share=Math.min(1,4*(density-.45),16*(.1-variance/(R*R)));
      wet[k]/=m;
      mix[k]=share*(.55+.22*wet[k]);
      u[k]=vx;v[k]=vy;du[k]=dv[k]=0;
      pressure[k]=Math.max(0,density-.7);
      if(variance>.002*R*R||vx*vx+vy*vy>.006*R*R)t.front[k]=1;
      this.moving++;this.carried+=count[k];
    }
    // A conservative face impulse opposes closing velocity. Tangential
    // momentum exchange is Coulomb-limited and stronger in wet material.
    // Jacobi weight < 1 / face count, including fully blocked corners.
    for(let n=0;n<used;n++){
      const k=list[n];
      if(!mix[k])continue;
      if(mix[k+1])this.face(t,k,k+1,false);
      if(mix[k+W])this.face(t,k,k+W,true);
    }
    for(let n=0;n<live;n++){
      const i=e.awake[n],k=cell[i];
      if(!k)continue;
      const f=mix[k];
      if(!f){cell[i]=0;continue}
      const dx=du[k]+f*(u[k]-q.u[i]),dy=dv[k]+f*(v[k]-q.v[i]);
      if(t.front[k])cell[i]=2;
      else cell[i]=1;
      x[i]+=dx;y[i]+=dy;q.u[i]+=dx;q.v[i]+=dy;
    }
    for(let n=0;n<used;n++){
      const k=list[n];
      count[k]=mix[k]=0;
    }
  }
}
