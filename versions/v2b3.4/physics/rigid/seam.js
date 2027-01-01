import {Columns} from '../core/store.js';
import {Boundary} from './boundary.js';
import {exposed} from './traverse.js';

// Keep the source leaf of a rejected overlap until all neighbours
// have reported. Never restore the cut normal itself. A regular negative
// contact takes priority over recovery, including while sliding.
export class Seams extends Columns {
  boundary=new Boundary();
  size=0;real=false;
  constructor(){super({flip:Uint8Array,part:Uint32Array})}
  begin(){this.size=0;this.real=false}
  defer(flip,other){
    const id=other?other.id:0,k=this.size;
    if(k&&this.flip[k-1]===+flip&&this.part[k-1]===id)return;
    if(k===this.capacity)this.reserve(k+1);
    this.flip[k]=+flip;this.part[k]=id;this.size++;
  }
  resolve(d,a,b){
    for(let k=0;k<this.size;k++){
      const flip=!!this.flip[k],shape=flip?b:a,source=flip?a:b;
      const part=source?.leaves[this.part[k]],other=flip?d.a:d.b;
      other.set(d.bank,flip?d.i:d.j,part,1);
      const i=flip?d.j:d.i;
      this.project(d,shape,flip,part,other,d.bank.x[i],d.bank.y[i],d.bank.cos[i],d.bank.sin[i]);
    }
  }
  // Recover the exit plane nearest to the penetrating primitive or
  // convex leaf. Its support points give the true depth along this
  // normal. A centred face gets two witnesses, not a corner torque.
  project(d,shape,flip,part,other,x,y,c,s){
    let cx=other.cx,cy=other.cy;
    if(part){
      cx=cy=0;
      for(let k=0;k<other.n;k++){cx+=other.x[k];cy+=other.y[k]}
      cx/=other.n;cy/=other.n;
    }
    const u=cx-x,v=cy-y,q=this.boundary;
    const gap=q.sample(shape.root,c*u+s*v,c*v-s*u);
    const nx=c*q.nx-s*q.ny,ny=s*q.nx+c*q.ny;
    let low=Infinity,first=0,last=0;
    if(other.n){
      for(let k=0;k<other.n;k++){
        const delta=nx*(other.x[k]-cx)+ny*(other.y[k]-cy);
        if(delta<low-1e-9){low=delta;first=last=k}
        else if(Math.abs(delta-low)<=1e-9)last=k;
      }
    }else low=-other.r;
    const sep=gap+low;
    if(!(sep<0))return;
    const z=part?part.id:0;
    // Negative feature ids separate recovered planes from ordinary warm starts.
    const key=1+(flip?z*d.stride+q.id:q.id*d.stride+z);
    for(let n=0;n<=(first===last?0:1);n++){
      const k=n?last:first;
      const px=other.n?other.x[k]:cx-nx*other.r,py=other.n?other.y[k]:cy-ny*other.r;
      if(!exposed(part,other,px,py,-nx,-ny))continue;
      d.patches.add(px-.5*sep*nx,py-.5*sep*ny,flip?-nx:nx,flip?-ny:ny,sep,-key);
    }
  }
}
