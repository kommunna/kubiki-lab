import {Columns,BOX,DISC} from '../core/store.js';
import {skin} from './collision.js';
const F=Float64Array,B=Uint8Array;

// A cache entry describes the LAST full query. Neither the reference pose
// nor the two clipped anchor parameters are advanced on a refresh.
class Faces extends Columns {
  a;b;dx;dy;ai;aj;passive;fa;fb;flip;room;low;high;
  constructor(){
    super();
    this.init({a:F,b:F,dx:F,dy:F,ai:F,aj:F,passive:B,fa:B,fb:B,flip:B,room:F,low:F,high:F});
  }
}
export class ManifoldCache extends Columns {
  a;b;lx;ly;li;lj;passive;count;u;v;x;y;gap;x1;y1;gap1;
  constructor(){
    super();
    this.faces=new Faces();
    this.init({a:F,b:F,lx:F,ly:F,li:F,lj:F,passive:B,count:Uint32Array,
      u:F,v:F,x:F,y:F,gap:F,x1:F,y1:F,gap1:F});

  }
  // For a Matter pair the preceding contact buffer already owns the
  // anchors. Materialize a separate translation memo only on a hit.
  materialize(c,k,a,b){
    const old=c.old;
    if(!old.size)return false;
    const end=old.edgeHead[k]-1;
    if(!(end>=0)||old.idA[end]!==a||old.idB[end]!==b)return false;
    const n=this.count[k]-2;
    const first=end+1-n;
    if(first<0||old.next[end]!== (n===2?first+1:0))return false;
    this.copy(old,k,first,n);
    return true;
  }
  copy(c,k,z,n){
    this.count[k]=n;
    this.u[k]=c.x[z];this.v[k]=c.y[z];this.x[k]=c.ax[z];this.y[k]=c.ay[z];this.gap[k]=c.sep[z];
    if(n===2){this.x1[k]=c.ax[z+1];this.y1[k]=c.ay[z+1];this.gap1[k]=c.sep[z+1]}
  }
  // Replay an arbitrary number of adjacent polygon rows from the other
  // bank. The edge, both shape revisions and the full relative pose must
  // agree. Never reuse a partial manifold after an idle or skipped tick.
  polygon(d,s,i,j,k,f){
    const b=s.rigid,c=d.out,old=c.old,x=b.x[i],y=b.y[i];
    const dx=b.x[j]-x,dy=b.y[j]-y,ai=b.angle[i],aj=b.angle[j];
    const a=b.revision[i],z=b.revision[j],n=this.count[k];
    if(this.a[k]===a&&this.b[k]===z&&this.passive[k]===d.passive&&
       dx===this.lx[k]&&dy===this.ly[k]&&ai===this.li[k]&&aj===this.lj[k]){
      const end=old.edgeHead[k]-1,start=end+1-n;
      if(!n||end<old.size&&start>=0&&old.idA[end]===a&&old.idB[end]===z&&
         old.idA[start]===a&&old.idB[start]===z&&!old.next[start]){
        for(let r=start;r<=end;r++)
          c.add(i,j,old.x[r],old.y[r],x+old.ax[r],y+old.ay[r],old.sep[r],0,false,old.feature[r]);
        if(f.detail)f.saved++;
        return;
      }
    }
    const before=c.size;
    const left=s.shapes[b.geometry[i]],right=s.shapes[b.geometry[j]];
    if((left?left.small:b.shape[i]===BOX)&&(right?right.small:b.shape[j]===BOX)){
      if(f.detail){f.partChecks++;f.smallPairs++}
      d.small.endpoint(d,b,i,j,left,right,this.faces,k,this.a[k]===a&&this.b[k]===z);
    }else d.pair(s,i,j,false);
    this.count[k]=c.size-before;
    this.a[k]=a;this.b[k]=z;this.passive[k]=d.passive;
    this.lx[k]=dx;this.ly[k]=dy;this.li[k]=ai;this.lj[k]=aj;
  }
  detect(d,s,i,j,k,f){
    const b=s.rigid;
    if(f.detail)f.requests++;
    if(b.geometry[i]||b.geometry[j]){
      return this.polygon(d,s,i,j,k,f);
    }
    const discA=b.shape[i]===DISC,discB=b.shape[j]===DISC;
    const x=b.x[i],y=b.y[i],dx=b.x[j]-x,dy=b.y[j]-y;
    const ai=discA?0:b.angle[i],aj=discB?0:b.angle[j],c=d.out;
    const z=c.size;
    const revA=b.revision[i],revB=b.revision[j],same=this.a[k]===revA&&this.b[k]===revB;
    // A flush face has zero overlap. Both boxes advance by the same
    // gravity increment, so waiting for penetration sends a compression
    // wave through tall stacks. Retain the actual clipped support span.
    if(!discA&&!discB&&!ai&&!aj&&Math.abs(Math.abs(dy)-b.halfY[i]-b.halfY[j])<1e-9){
      const l=Math.max(x-b.r[i],b.x[j]-b.r[j]),r=Math.min(x+b.r[i],b.x[j]+b.r[j]);
      if(r>l){
        const ny=Math.sign(dy),py=y+ny*b.halfY[i];
        c.add(i,j,0,ny,l,py,0,0,true);
        c.add(i,j,0,ny,r,py,0,0,true);
      }
      return;
    }
    if(same&&this.passive[k]===d.passive&&dx===this.lx[k]&&dy===this.ly[k]&&ai===this.li[k]&&aj===this.lj[k]&&
       (this.count[k]<=2||this.materialize(c,k,revA,revB))){
      c.add(i,j,this.u[k],this.v[k],x+this.x[k],y+this.y[k],this.gap[k]);
      if(this.count[k]===2)c.add(i,j,this.u[k],this.v[k],x+this.x1[k],y+this.y1[k],this.gap1[k]);
      if(f.detail)f.saved++;
      return;
    }
    let reuse=false,h=-1;
    const g=this.faces;
    if(!discA&&!discB){
      h=k;
      if(g.a[h]===revA&&g.b[h]===revB&&g.passive[h]===d.passive&&g.room[h]){
        const spin=Math.abs(ai-g.ai[h])+Math.abs(aj-g.aj[h]);
        // The rotating axis sweeps the centre offset too. Both the
        // winner and a rival can move towards each other.
        const drift=Math.abs(dx-g.dx[h])+Math.abs(dy-g.dy[h])+
          spin*(Math.abs(g.dx[h])+Math.abs(g.dy[h])+b.radius[i]+b.radius[j]);
        if(spin<.12&&drift<g.room[h]&&this.refresh(d,b,i,j,h)){
          if(f.detail){f.saved++;f.refresh++}
          reuse=true;
        }
      }
    }
    if(!reuse){

      if(discA&&discB)d.discs(b,i,j,false);
      else if(!discA&&!discB)d.endpoint(b,i,j,dx,dy);
      else d.pair(s,i,j,false);
    }
    // A separate translation memo retains the most recent emitted
    // geometry bit-for-bit. It NEVER advances the SAT certificate.
    // Speculative points depend on the previous endpoint. Only their
    // feature indices are reusable, never the translated points.
    const real=z!==c.size&&c.sep[z]<=skin&&c.sep[c.size-1]<=skin;
    if(real){
      this.lx[k]=dx;this.ly[k]=dy;this.li[k]=ai;this.lj[k]=aj;
      this.a[k]=revA;this.b[k]=revB;this.passive[k]=d.passive;
      // 1/2 = copied, 3/4 = one/two rows available in Contacts.
      if(c.edge)this.count[k]=2+c.size-z;
      else this.copy(c,k,z,c.size-z);
    }else this.a[k]=0;
    if(!reuse&&h>=0){
      if(g.a[h]===revA&&g.b[h]===revB)g.a[h]=0;
      // Either face can become the reference. Require mutual incident
      // edges with enough angular clearance to the 45 degree switch.
      if(z!==c.size&&d.face===(d.flip?d.fb:d.fa)&&d.incident===(d.flip?d.fa:d.fb)&&
         Math.cos(aj-ai+(d.fb-d.fa-2)*Math.PI*.5)>.84){
        g.a[h]=revA;g.b[h]=revB;g.passive[h]=d.passive;
        g.dx[h]=dx;g.dy[h]=dy;g.ai[h]=ai;g.aj[h]=aj;
        g.flip[h]=+d.flip;g.fa[h]=d.fa;g.fb[h]=d.fb;
        g.low[h]=d.low;g.high[h]=d.high;
        g.room[h]=Math.max(0,(d.sep-d.other)*.5-1e-7);
      }
    }
  }
  refresh(d,b,i,j,k){
    const g=this.faces;
    d.i=i;d.j=j;
    d.boxAxes(b,i,j,g.fa[k],g.fb[k]);
    if(d.sep>skin)return false;
    d.margin=skin;
    const same=+d.flip===g.flip[k];
    d.boxClip(b,d.flip?g.fa[k]:g.fb[k],same?g.low[k]:0,same?g.high[k]:1);
    return true;
  }
}
