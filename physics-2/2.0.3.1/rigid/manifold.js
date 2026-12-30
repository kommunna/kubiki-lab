import {Columns} from '../core/store.js';
import {DISC} from '../core/store.js';
const F=Float64Array;
// Cache geometry, never impulses or velocity-dependent constraints. A proxy
// can be recycled, so both generation IDs are part of the key. Translation
// of both objects leaves the local manifold valid. A disc's angle is immaterial.
export class ManifoldCache extends Columns {
  constructor(){
    super({a:F,b:F,dx:F,dy:F,ai:F,aj:F,passive:Uint8Array,count:Uint8Array,
      u:F,v:F,x:F,y:F,gap:F,x1:F,y1:F,gap1:F});
  }
  detect(d,s,i,j,k,f){
    const b=s.rigid;
    if(b.geometry[i]||b.geometry[j])return d.pair(s,i,j,false);
    const x=b.x[i],y=b.y[i],dx=b.x[j]-x,dy=b.y[j]-y;
    const ai=b.shape[i]===DISC?0:b.angle[i],aj=b.shape[j]===DISC?0:b.angle[j];
    const c=d.out;
    if(this.a[k]===b.revision[i]&&this.b[k]===b.revision[j]&&
      dx===this.dx[k]&&dy===this.dy[k]&&ai===this.ai[k]&&aj===this.aj[k]&&
      this.passive[k]===d.passive){
      f.saved++;
      if(this.count[k])c.add(i,j,this.u[k],this.v[k],x+this.x[k],y+this.y[k],this.gap[k]);
      if(this.count[k]===2)c.add(i,j,this.u[k],this.v[k],x+this.x1[k],y+this.y1[k],this.gap1[k]);
      return;
    }
    const z=c.size;
    d.pair(s,i,j,false);
    // Speculative margins depend on the previous endpoint. Cache only
    // true contact geometry in this path.
    if(z===c.size||c.sep[z]>.055||c.sep[c.size-1]>.055){this.a[k]=0;return}
    this.a[k]=b.revision[i];this.b[k]=b.revision[j];this.dx[k]=dx;this.dy[k]=dy;
    this.ai[k]=ai;this.aj[k]=aj;this.passive[k]=d.passive;this.count[k]=c.size-z;
    this.u[k]=c.x[z];this.v[k]=c.y[z];this.x[k]=c.ax[z];this.y[k]=c.ay[z];this.gap[k]=c.sep[z];
    if(c.size-z===2){this.x1[k]=c.ax[z+1];this.y1[k]=c.ay[z+1];this.gap1[k]=c.sep[z+1]}
  }
}
