import {Columns} from '../core/store.js';
const F=Float64Array,U=Uint32Array,I=Int32Array;
const hash=(a,b)=>Math.imul(a,73856093)^Math.imul(b,19349663);
const fields={
  persist:Uint8Array,feature:F,i:U,j:I,x:F,y:F,ax:F,ay:F,bx:F,by:F,n:F,t:F,sep:F,grain:U,compliance:F,
  armA:F,armB:F,ta:F,tb:F,idA:F,idB:F,used:Uint8Array,next:U,head:U
};

// Double-buffered manifolds. Generation keys change on slot reuse or reshape.
// A matching point contributes its previous normal and friction impulses once.
export class Contacts extends Columns {
  // In Matter, rigid rows form a prefix. Link them in reverse emission
  // order, exactly like the previous hash bucket, without unrelated rows.
  edge=0;rigidEnd=0;edgeHead=new U(0);
  grain;compliance;i;j;x;y;ax;ay;bx;by;n;t;sep;armA;armB;ta;tb;
  idA;idB;used;next;head;b;old;size=0;real=0;hits=0;depth=0;
  // Only compound pairs need this second, sparse index. Its keys are
  // local to one shape revision, and candidates still pass all point tests.
  recovery=-1;
  patches=new Columns({head:U,next:U,row:U});
  constructor(){super();this.init(fields)}
  reservePatches(n){
    const p=this.patches;
    if(n<=p.capacity)return;
    p.reserve(n);
    p.head.fill(0);
    for(let z=0;z<p.size;z++){
      const j=p.row[z],h=hash(this.idA[j],this.feature[j])&(p.capacity-1);
      p.next[z]=p.head[h];p.head[h]=z+1;
    }
  }
  remember(k,key){
    const p=this.patches;
    if(key<0&&this.recovery<0)this.recovery=p.size;
    if(p.size===p.capacity)this.reservePatches(p.size+1);
    const h=hash(this.idA[k],key)&(p.capacity-1),z=p.size++;
    p.row[z]=k;p.next[z]=p.head[h];p.head[h]=z+1;
  }
  matchPatch(k,feature,a,d,x,y,ax,ay,bx,by){
    this.remember(k,feature);
    const old=this.old,p=old.patches;
    let best=2.25,match=-1;
    for(let u=p.head[hash(a,feature)&(p.capacity-1)];u;u=p.next[u-1]){
      const z=p.row[u-1];
      if(old.feature[z]!==feature||old.used[z]||old.idA[z]!==a||old.idB[z]!==d||
         x*old.x[z]+y*old.y[z]<.97)continue;
      const dist=(ax-old.ax[z])**2+(ay-old.ay[z])**2+(bx-old.bx[z])**2+(by-old.by[z])**2;
      if(dist<best){best=dist;match=z}
    }
    return match;
  }
  begin(b,old){
    this.b=b;this.old=old;
    if(this.patches.size)this.patches.head.fill(0);
    this.patches.size=0;this.recovery=-1;
    this.size=this.real=this.hits=this.depth=this.edge=this.rigidEnd=0;
    this.edgeHead.fill(0);
    old.head.fill(0);old.used.fill(0,0,old.size);
    // Only wall contacts use the fallback table. Grain reactions never
    // warm start rigid rows. Their impulses belong to the sand solver.
    for(let i=old.rigidEnd;i<old.size;i++){
      if(old.grain[i])continue;
      const h=hash(old.idA[i],0)&(old.capacity-1);
      old.next[i]=old.head[h];old.head[h]=i+1;
    }
  }
  add(i,j,x,y,px,py,gap,grain=0,bearing=false,feature=0){
    if(!grain&&gap>=0&&!bearing)return;
    const b=this.b,old=this.old,k=this.size++;
    if(k>=this.capacity)this.reserve(k+1);
    this.feature[k]=feature;this.compliance[k]=0;this.grain[k]=grain;
    const ax=px-b.x[i],ay=py-b.y[i],bx=j<0?0:px-b.x[j],by=j<0?0:py-b.y[j];
    this.i[k]=i;this.j[k]=j;this.x[k]=x;this.y[k]=y;
    this.ax[k]=ax;this.ay[k]=ay;this.bx[k]=bx;this.by[k]=by;this.sep[k]=gap;
    if(gap<=.055)this.real++;
    this.depth=Math.max(this.depth,-gap);
    if(grain){this.n[k]=this.t[k]=0;return}
    const a=this.idA[k]=b.revision[i],d=this.idB[k]=j<0?-grain:b.revision[j];
    const e=this.edge;
    if(e){
      this.next[k]=this.edgeHead[e];this.edgeHead[e]=k+1;
    }
    let best=2.25,match=-1;
    // The slot locates candidates only. Both geometry revisions, normal,
    // anchor distance and single-use flags still decide the match.
    let u=e?(old.size?old.edgeHead[e]||0:0):old.head[hash(a,d)&(old.capacity-1)];
    if(feature)match=this.matchPatch(k,feature,a,d,x,y,ax,ay,bx,by);
    else for(;u;u=old.next[u-1]){
      const z=u-1;
      if(old.used[z]||old.idA[z]!==a||old.idB[z]!==d||x*old.x[z]+y*old.y[z]<.97)continue;
      const dist=(ax-old.ax[z])**2+(ay-old.ay[z])**2+(bx-old.bx[z])**2+(by-old.by[z])**2;
      if(dist<best){best=dist;match=z}
    }
    this.persist[k]=+(match>=0);
    if(match>=0){
      old.used[match]=1;this.hits++;
      this.n[k]=old.n[match];this.t[k]=old.t[match];
    }else this.n[k]=this.t[k]=0;
  }
}
