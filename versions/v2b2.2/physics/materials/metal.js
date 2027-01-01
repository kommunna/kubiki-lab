import {compile} from '../rigid/geometry.js';
import {outline,clamp} from './profiles.js';

// Cross sections are inserted at the same stations on both sides and
// in any holes. A common bend translates an entire section. A dent
// changes one skin only, preserving the order of the two faces.
function sample(p,vertical,lo,pitch){
  const q=[],a=+vertical;
  for(let i=0;i<p.length;i+=2){
    const j=(i+2)%p.length,u=(p[i+a]-lo)/pitch,v=(p[j+a]-lo)/pitch;
    q.push(p[i],p[i+1]);
    const d=v>u?1:-1;
    for(let n=d>0?Math.floor(u+1):Math.ceil(u-1);d*(v-n)>1e-6;n+=d){
      const t=(n-u)/(v-u);
      if(t<1e-6)continue;
      q.push(p[i]+t*(p[j]-p[i]),p[i+1]+t*(p[j+1]-p[i+1]));
    }
  }
  return Float64Array.from(q);
}
export class Beam {
  constructor(s,i,pool){
    const b=s.rigid;
    this.original=b.shape[i];this.originalW=b.r[i];this.originalH=b.halfY[i];
    this.originalII=b.ii[i];this.originalGeometry=s.shapes[b.geometry[i]];
    this.current=null;
    this.vertical=Math.abs(Math.sin(b.grain[i]))>.707;
    this.r=this.vertical?b.halfY[i]:b.r[i];
    this.h=this.vertical?b.r[i]:b.halfY[i];
    const n=this.n=Math.max(4,Math.ceil(this.r*2/12));
    this.pitch=2*this.r/n;
    this.base=outline(s,i).map(p=>sample(p,this.vertical,-this.r,this.pitch));
    this.out=this.base.map(p=>new Float64Array(p.length));
    const a=this.block=pool.take(6*(n+1)),len=n+1;
    this.offset=a.subarray(0,len);this.dent=a.subarray(len,2*len);
    this.flex=a.subarray(2*len,3*len);this.vel=a.subarray(3*len,4*len);
    this.last=a.subarray(4*len,5*len);
    this.changed=a.subarray(5*len,6*len);
    this.changed.fill(1);
    this.bytes=this.base.reduce((v,p)=>v+2*p.byteLength,a.byteLength);
    this.cx=this.cy=0;this.quiet=0;this.plastic=false;this.dirty=false;
  }
  load(hit,yielding,flow){
    const vert=this.vertical,r=this.r,h=this.h;
    const pos=(vert?hit.y+this.cy:hit.x+this.cx);
    const transverse=vert?hit.nx:hit.ny;
    const side=(vert?hit.x+this.cx:hit.y+this.cy)>0?1:-1;
    const radius=Math.max(1.6*this.pitch,Math.min(.6*r,h*1.65),hit.source===3?.46*r:0);
    const slender=r/h>2;
    const depth=clamp(flow*yielding,0,1)*Math.min(.28*h,6);
    this.quiet=0;
    const first=Math.max(0,Math.floor((pos-radius+r)/this.pitch));
    const last=Math.min(this.n,Math.ceil((pos+radius+r)/this.pitch));
    for(let k=first;k<=last;k++){
      const u=k*this.pitch-r,d=Math.abs(pos-u)/radius;
      if(d>=1)continue;
      const weight=(1-d*d)**2;
      const force=transverse*weight;
      this.vel[k]+=force*Math.min(.92,hit.power/1200);
      if(depth>0){
        const bend=slender?force*(1+.35*hit.bend):.12*force;
        this.offset[k]+=depth*bend;
        const inward=Math.max(0,-side*transverse);
        const previous=this.dent[k];
        this.dent[k]=clamp(previous+depth*weight*(inward*(slender?.1:1)+.08),0,h*.65);
        this.offset[k]-=side*(this.dent[k]-previous)*inward;
        // Longitudinal compression buckles a slender strip.
        if(slender&&Math.abs(transverse)<.4)this.offset[k]-=side*depth*weight*.75;
        this.dirty=this.plastic=true;this.changed[k]=1;
      }
    }
  }
  advance(){
    let peak=0,moved=0;
    for(let k=0;k<=this.n;k++){
      const q=this.flex[k],lap=(this.flex[k-1]??q)+(this.flex[k+1]??q)-2*q;
      const v=this.vel[k]=(this.vel[k]+.14*lap-.32*q)*.62;
      peak=Math.max(peak,Math.abs(q),Math.abs(v));
    }
    if(peak<.025)this.quiet++;else this.quiet=0;
    for(let k=0;k<=this.n;k++){
      this.flex[k]=this.quiet?0:this.flex[k]+this.vel[k];
      moved=Math.max(moved,Math.abs(this.flex[k]-this.last[k]));
    }
    return this.dirty||moved>.24||this.quiet&&moved>0;
  }
  displacement(x,y){
    const d=(this.vertical?y:x)+this.r,v=this.vertical?x:y;
    const t=clamp(d/this.pitch,0,this.n),l=Math.min(this.n-1,Math.floor(t));
    const a=this.offset[l]+this.flex[l]-v*this.dent[l]/this.h;
    const b=this.offset[l+1]+this.flex[l+1]-v*this.dent[l+1]/this.h;
    return a+(b-a)*(t-l);
  }
  build(){
    this.dirty=false;
    // Only resample vertices whose adjacent stations changed since
    // the last published pose. The two sides share the same stations.
    const a=+this.vertical;
    for(let j=0;j<this.base.length;j++){
      const p=this.base[j],q=this.out[j];
      for(let k=0;k<p.length;k+=2){
        const x=p[k+a],y=p[k+1-a];
        const f=clamp((x+this.r)/this.pitch,0,this.n),l=Math.min(this.n-1,Math.floor(f)),d=f-l;
        if(!this.changed[l]&&!this.changed[l+1]&&this.flex[l]===this.last[l]&&
           this.flex[l+1]===this.last[l+1])continue;
        const u=this.offset[l]+this.flex[l]-this.dent[l]*y/this.h;
        const v=this.offset[l+1]+this.flex[l+1]-this.dent[l+1]*y/this.h;
        q[k+a]=x;q[k+1-a]=y+(1-d)*u+d*v;
      }
    }
    this.last.set(this.flex);this.changed.fill(0);
    return this.current=compile(this.out[0],this.out.slice(1),this.vertical?2:1,this.current);
  }
}
