export const CHUNK=48;
const clamp=(x,n)=>x<=0?0:x>=n?n:Math.floor(x);

// A sweep has a single owner. Its midpoint is indexed at the smallest
// scale covering its span. The last scale is a single overflow bin.
// Clamped outer bins also work for trajectories outside the preview.
export class Grid {
  constructor(w,h,baseSide=6){
    this.cols=Math.ceil(w/CHUNK);this.rows=Math.ceil(h/CHUNK);
    this.levels=[];
    let n=1;
    for(let side=baseSide;;side=side===baseSide?8:side*2){
      const cols=Math.ceil(w/side),rows=Math.ceil(h/side);
      this.levels.push({side,cols,x:cols-1,y:rows-1,base:n,count:0});
      n+=cols*rows;
      if(cols===1&&rows===1)break;
    }
    this.head=new Uint32Array(n);this.levelOf=new Uint8Array(n);
    for(let j=0;j<this.levels.length;j++)this.levelOf.fill(j,this.levels[j].base,this.levels[j+1]?.base??n);
    this.bytes=this.head.byteLength+this.levelOf.byteLength;
    this.clear();
  }
  clear(){
    this.head.fill(0);this.nonempty=this.top=0;
    for(const z of this.levels)z.count=0;
  }
  cell(q,k){
    const span=Math.max(q.h[k]-q.l[k],q.d[k]-q.t[k]);
    let j=0;
    while(span>this.levels[j].side&&j+1<this.levels.length)j++;
    const z=this.levels[j];
    return z.base+clamp((q.l[k]+q.h[k])/(2*z.side),z.x)+z.cols*clamp((q.t[k]+q.d[k])/(2*z.side),z.y);
  }
  unlink(q,k){
    const a=q.prev[k],b=q.next[k],cell=q.cell[k];
    if(a)q.next[a]=b;else this.head[cell]=b;
    if(b)q.prev[b]=a;
    if(!this.head[cell])this.nonempty--;
    q.cell[k]=0;
    this.levels[this.levelOf[cell]].count--;
    while(this.top&&!this.levels[this.top].count)this.top--;
  }
  insert(q,k,c){
    const first=this.head[c],level=this.levelOf[c];
    if(first)q.prev[first]=k;else this.nonempty++;
    q.prev[k]=0;q.next[k]=first;this.head[c]=k;q.cell[k]=c;
    this.levels[level].count++;if(level>this.top)this.top=level;
  }
  query(k,q,pairs){
    for(let a=0;a<=this.top;a++){
      const z=this.levels[a];if(!z.count)continue;
      const s=z.side,m=s*.5+1e-9;
      const l=clamp((q.l[k]-m)/s,z.x),r=clamp((q.h[k]+m)/s,z.x);
      const t=clamp((q.t[k]-m)/s,z.y),d=clamp((q.d[k]+m)/s,z.y);
      for(let y=t;y<=d;y++){
        const start=z.base+y*z.cols;
        for(let i=start+l;i<=start+r;i++)
          for(let b=this.head[i];b;b=q.next[b])pairs.test(k,b,q);
      }
    }
  }
}

export class DirtyChunks {
  constructor(grid){
    this.cols=grid.cols;this.rows=grid.rows;
    const n=this.cols*this.rows;
    this.list=new Uint32Array(n);this.mask=new Uint8Array(n);
    this.revision=new Uint32Array(n*3);
    this.bytes=this.list.byteLength+this.mask.byteLength+this.revision.byteLength;
    this.size=0;
  }
  begin(){
    for(let i=0;i<this.size;i++)this.mask[this.list[i]]=0;
    this.size=0;
  }
  mark(id,layer){
    const flag=1<<(layer-1),m=this.mask[id];
    if(m&flag)return;
    if(!m)this.list[this.size++]=id;
    this.mask[id]=m|flag;this.revision[3*id+layer-1]++;
  }
  box(l,t,r,b,layer){
    const left=Math.max(0,Math.floor(l/CHUNK)),right=Math.min(this.cols-1,Math.floor(r/CHUNK));
    const top=Math.max(0,Math.floor(t/CHUNK)),bottom=Math.min(this.rows-1,Math.floor(b/CHUNK));
    for(let y=top;y<=bottom;y++)for(let i=y*this.cols+left;i<=y*this.cols+right;i++)this.mark(i,layer);
  }
}
