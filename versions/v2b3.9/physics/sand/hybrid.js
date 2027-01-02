import {Columns} from '../core/store.js';
const U=Uint32Array,B=Uint8Array,F=Float64Array;

// The only persistent state here is contact metadata. Body queries,
// support links and the motion of each grain still belong to Granular.
export class Hybrid {
  constructor(){
    this.work=new Columns({id:U});
    this.meta=new Columns({history:B,mode:B,weight:F,bond:F,travelX:F,travelY:F,parent:U});
    this.cache=new Verlet();
    this.reset();
  }
  get bytes(){return this.work.bytes+this.meta.bytes+this.cache.bytes}
  reset(){
    this.running=false;this.version=-1;this.used=false;this.cache.valid=false;
    this.slow=this.pause=this.cacheSlow=this.cooldown=this.probes=0;
    this.gatherMs=this.directMs=this.ms=this.saved=this.reused=0;
    this.stable=this.coherent=0;this.choice='';
  }
  begin(e){
    const choice=globalThis.sandStrategy||'auto',n=e.size;
    if(choice!==this.choice){this.reset();this.choice=choice}
    this.used=false;this.ms=this.saved=this.reused=0;
    this.local=false;
    if(choice==='batch'||!e.dense||e.gravity!==this.gravity||e.s.gravityX||
       e.version!==this.version||this.h!==e.dt){
      this.version=e.version;this.gravity=e.gravity;this.h=e.dt;
      if(this.running){
        this.meta.history.fill(0);this.meta.parent.fill(0);
        this.running=false;
      }
      this.cache.valid=false;
      return;
    }
    const live=e.awakeCount;
    if(choice==='auto'){
      // The control path wins on short lists and rapidly changing
      // neighbourhoods. Re-enter only after the moving fraction drops.
      if(n<1536||live>n*(this.running ? .66 : .51)||this.pause){
        if(this.pause)this.pause--;
        this.running=false;this.cache.valid=false;
        return;
      }
    }
    if(!this.running){this.meta.history.fill(0);this.meta.parent.fill(0)}
    this.used=this.running=true;
    // Calibrate once on the direct grid with a comparable moving
    // fraction. Never run two neighbour searches in the same step.
    this.probe=false;
    const available=live<n*(this.cache.valid ? .39 : .30);
    this.local=available;
    if(available&&choice==='auto'){
      if(this.cooldown>0){this.cooldown--;this.local=false}
      else if(this.probes<6){this.local=false;this.probe=true}
    }
    if(!this.local)this.cache.valid=false;
    this.meta.reserve(n+1);
  }
  measured(dt){
    this.gatherMs=dt;
    if(this.probe){
      this.directMs+=(dt-this.directMs)/(++this.probes);
    }else if(this.local&&this.choice==='auto'&&this.directMs>0){
      this.cacheSlow=Math.max(0,this.cacheSlow+(dt>this.directMs*1.1?1:-1));
      if(this.cacheSlow>=10){
        this.probes=this.cacheSlow=0;this.cooldown=90;
      }
    }
  }
  classify(e,batch){
    const t0=performance.now(),g=e.s.sand,m=this.meta,z=e.state;
    const {x,y,degree}=batch.points,q=e.q;
    const {mode,travelX,travelY}=m;
    // Density is the contact coordination number, temperature is the
    // pair velocity variance across the strongest supporting chord.
    // The drift budget is measured by Granular against a fixed pose.
    const r=e.radius,rr=.025*r*r;
    mode.fill(2,1,e.size+1);
    let stable=e.size-e.awakeCount,coherent=0;
    for(let a=0;a<e.awakeCount;a++){
      const i=e.awake[a],j=i-1;
      mode[i]=0;
      if(g.weight[j]!==m.weight[i]||g.bond[j]!==m.bond[i]){
        m.weight[i]=g.weight[j];m.bond[i]=g.bond[j];m.history[i]=0;continue;
      }
      const k=m.parent[i];
      if(!k||k>e.size||degree[i]<3||z.near[i]||e.bed.pathLoad[i]||
         z.near[k]||e.bed.pathLoad[k]||q.v[i]>.25*r||q.v[k]>.25*r)continue;
      const u=x[i]-g.x[j],v=y[i]-g.y[j],dx=x[i]-x[k],dy=y[k]-y[i];
      if(dy<.33*r||dx*dx+dy*dy>(g.r[j]+g.r[k-1]+.055)**2||
         (q.u[i]-q.u[k])**2+(q.v[i]-q.v[k])**2>.012*r*r||
         (u-travelX[i])**2+(v-travelY[i])**2>rr||
         (travelX[i]-travelX[k])**2+(travelY[i]-travelY[k])**2>.012*r*r)continue;
      if(z.quiet[i]>=5&&u*u+v*v<.0004*r*r&&
         (g.x[j]-z.refX[i])**2+(g.y[j]-z.refY[i])**2<.035){
        mode[i]=2;stable++;
      }else if(z.quiet[i]>=2||m.history[i]>=2){
        mode[i]=1;coherent++;
      }
    }
    this.stable=stable;this.coherent=coherent;
    this.ms=performance.now()-t0;
  }
  // Retain full contact order, including the stationary/moving
  // interface. Only the repeated sweeps use this compact list.
  reduce(batch,e){
    const t0=performance.now();
    const {i:I,j:J,span:r}=batch.pairs;
    const {x,y}=batch.points,mode=this.meta.mode;
    this.work.reserve(batch.count);
    const list=this.work.id;
    const awake=e.awake,points=batch.points;
    // The full first pass can inject a new load into a previously
    // quiet group. Promote before filtering, including both flanks.
    for(let n=0;n<e.awakeCount;n++){
      const i=awake[n];
      if(!mode[i])continue;
      if(e.state.near[i]||(x[i]-points.px[i]-e.q.u[i])**2+
         (y[i]-points.py[i]-e.q.v[i])**2>.0064){
        if(mode[i]===2)this.stable--;else this.coherent--;
        mode[i]=0;
      }
    }
    let n=0;
    for(let k=0;k<batch.count;k++){
      const i=I[k],j=J[k];
      if(mode[i]&&mode[j]){
        // Coherent contacts get a tighter deformation budget. Do not
        // discard compressed faces or contacts at active boundaries.
        const tolerance=mode[i]===2&&mode[j]===2 ? .025 : .014;
        if((x[i]-x[j])**2+(y[i]-y[j])**2>=(r[k]-tolerance)**2)continue;
      }
      list[n++]=k;
    }
    this.ms+=performance.now()-t0;
    this.n=n;
    // Use the measured cost of this tick's first full sweep as
    // an upper estimate of the return on subsequent skipped rows.
    if(this.choice==='auto'){
      const gain=3*this.first*(batch.count-n)/Math.max(1,batch.count);
      this.slow=Math.max(0,this.slow+(gain<this.ms?1:-1));
      if(this.slow>=12){this.slow=0;this.pause=90}
    }
  }
}

// The same half-stencil and tie order as Batch. Lists are local to
// individual owners. With a .44R skin the reference of either endpoint
// may move .22R. A bin crossing always invalidates both footprints.
// References are taken AFTER CCD, spill and Outlets, so accumulated
// split corrections are included even if a point has just fallen asleep.
class Verlet {
  constructor(){
    this.ref=new Columns({x:F,y:F,site:U,next:U,prev:U,length:U});
    this.grid=new Columns({head:U,changed:B});
    this.bits=new U(0);this.ids=new U(0);this.width=8;this.valid=false;this.pending=new U(0);this.waiting=0;
  }
  get bytes(){return this.ref.bytes+this.grid.bytes+this.pending.byteLength+this.bits.byteLength+this.ids.byteLength}
  mark(k){
    const W=this.W,b=this.bits;
    b[k>>>5]|=1<<(k&31);
    b[(k+1)>>>5]|=1<<((k+1)&31);
    k+=W;
    b[(k-1)>>>5]|=1<<((k-1)&31);
    b[k>>>5]|=1<<(k&31);
    b[(k+1)>>>5]|=1<<((k+1)&31);
  }
  prepare(e,p){
    const n=e.size,r=e.radius,h=this.ref,inv=1/(2.46*r);
    const W=3+Math.ceil(e.w*inv),N=W*(3+Math.ceil(e.h*inv));
    h.reserve(n+1);this.grid.reserve(N);
    const all=!this.valid||W!==this.W||N!==this.N||r!==this.radius;
    const {head,changed}=this.grid;
    if(all){
      const size=this.width*(n+1);
      if(this.ids.length<size)this.ids=new U(size);
      if(this.bits.length*32<N)this.bits=new U(Math.ceil(N/32));
      this.valid=true;this.W=W;this.N=N;this.radius=r;
      h.site.fill(0);head.fill(0);h.length.fill(0);
      if(this.pending.length<n)this.pending=new U(n);
      this.waiting=0;
    }
    const half2=(.22*r)**2;
    this.bits.fill(0);
    // A row that fell asleep on the last commit still owes its
    // final projected displacement to the neighbour index.
    const count=all?n:e.awakeCount+this.waiting;
    this.waiting=0;
    for(let a=0;a<count;a++){
      const i=all?a+1:a<e.awakeCount?e.awake[a]:this.pending[a-e.awakeCount];
      if(!all&&a>=e.awakeCount&&!e.q.sleep[i])continue;
      const x=p.x[i],y=p.y[i],old=h.site[i];
      const k=1+Math.floor(x*inv)+(1+Math.floor(y*inv))*W;
      if(!e.q.sleep[i])this.mark(k);
      if(old===k&&(x-h.x[i])**2+(y-h.y[i])**2<=half2)continue;
      h.x[i]=x;h.y[i]=y;
      changed[k]=changed[k+1]=changed[k+W-1]=changed[k+W]=changed[k+W+1]=1;
      if(old===k)continue;
      if(old){
        const prev=h.prev[i],next=h.next[i];
        if(prev)h.next[prev]=next;else head[old]=next;
        if(next)h.prev[next]=prev;
        changed[old]=changed[old+1]=changed[old+W-1]=changed[old+W]=changed[old+W+1]=1;
      }
      let prev=0,next=head[k];
      while(next&&next<i){prev=next;next=h.next[next]}
      if(prev)h.next[prev]=i;else head[k]=i;
      if(next)h.prev[next]=i;
      h.site[i]=k;h.prev[i]=prev;h.next[i]=next;
    }
  }
  rebuild(c){
    const h=this.ref,{head,changed}=this.grid,W=this.W;
    changed[c]=0;
    for(let i=head[c];i;i=h.next[i]){
      let m=0;
      for(let d=c-W-1;d<=c;d=d===c-W+1?c-1:d+1){
        for(let j=head[d];j&&j!==i;j=h.next[j]){
          if((h.x[i]-h.x[j])**2+(h.y[i]-h.y[j])**2>(2.901*this.radius)**2)continue;
          if(m===this.width){
            const w=this.width,ids=new U(2*this.ids.length);
            for(let a=0;a<this.ids.length;a+=w)for(let l=0;l<w;l++)ids[2*a+l]=this.ids[a+l];
            this.ids=ids;this.width*=2;
          }
          this.ids[i*this.width+m++]=j;
        }
      }
      h.length[i]=m;
    }
  }
  gather(e,b){
    const {x,y}=b.points,g=e.s.sand,q=e.q,ref=this.ref;
    const {head,changed}=this.grid,bits=this.bits;
    let checks=0,reused=0;
    for(let word=0;word<bits.length;word++){
      while(bits[word]){
        const v=bits[word],c=word*32+31-Math.clz32(v&-v);
        bits[word]=v&(v-1);
        if(!head[c])continue;
        const rebuild=changed[c];
        if(rebuild)this.rebuild(c);
        for(let i=head[c];i;i=ref.next[i]){
          const base=this.width*i,end=base+ref.length[i],a=x[i],y0=y[i];
          for(let l=base;l<end;l++){
            const j=this.ids[l];
            if(q.sleep[i]&&q.sleep[j])continue;
            checks++;if(!rebuild)reused++;
            const dx=a-x[j],dy=y0-y[j],d=dx*dx+dy*dy,rr=g.r[i-1]+g.r[j-1];
            if(d>(rr+.46*e.radius)**2)continue;
            const asleep=q.sleep[i]?i:q.sleep[j]?j:0;
            b.contact(e,i,j,dx,dy,d,rr);
            if(asleep&&!q.sleep[asleep]){
              // A new wake can add forward cells to the current word.
              // Do not revisit the current cell or already processed rows.
              const k=ref.site[asleep];
              if(k+this.W+1>c){
                const mask=bits[word];
                this.mark(k);
                bits[word]=mask|(bits[word]&(-2<<(c&31)));
              }
            }
          }
        }
      }
    }
    b.hybrid.reused=reused;e.checks+=checks;e.candidates+=b.count;
  }
}
