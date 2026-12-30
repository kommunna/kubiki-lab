const CELL=6,TILE=8;
export const CHUNK=CELL*TILE;

// One centre per particle. Large or long sweeps are routed to the BVH.
// A one-cell halo permits branch-free half-stencil reads at the boundary.
export class Grid {
  constructor(w,h){
    const cols=this.cols=Math.ceil(w/CHUNK), rows=this.rows=Math.ceil(h/CHUNK);
    this.stride=cols*TILE+2;
    const n=this.stride*(rows*TILE+2),m=rows*cols;
    this.head=new Uint32Array(n);
    this.modified=new Uint8Array(m);
    this.list=new Uint32Array(m*TILE*TILE);
    this.count=new Uint8Array(m);
    this.nonempty=0;

    this.bytes=this.head.byteLength+this.modified.byteLength+this.list.byteLength+
      this.count.byteLength;
  }
  clear(){this.modified.fill(0);this.head.fill(0);this.count.fill(0);this.nonempty=0}
  cell(q,k){
    if(q.h[k]-q.l[k]>CELL||q.d[k]-q.t[k]>CELL)return 0;
    const x=Math.floor((q.l[k]+q.h[k])/(2*CELL)),y=Math.floor((q.t[k]+q.d[k])/(2*CELL));
    return x>=0&&y>=0&&x<this.cols*TILE&&y<this.rows*TILE?(y+1)*this.stride+x+1:0;
  }
  markCell(c){
    const row=Math.floor(c/this.stride)-1,col=c%this.stride-1;
    this.modified[(row>>3)*this.cols+(col>>3)]=1;
  }
  unlink(q,k){
    const a=q.prev[k],b=q.next[k],cell=q.cell[k];
    if(a)q.next[a]=b;else this.head[cell]=b;
    if(b)q.prev[b]=a;
    if(!this.head[cell]){this.nonempty--;this.markCell(cell)}
    q.cell[k]=0;
  }
  insert(q,k,c){
    const first=this.head[c];
    if(first)q.prev[first]=k;else {this.nonempty++;this.markCell(c)}
    q.prev[k]=0;q.next[k]=first;this.head[c]=k;q.cell[k]=c;
  }
  // Regenerate compact occupied-cell lists only in modified particle tiles.
  refresh(dirty){
    for(let j=0;j<dirty.size;j++){
      const id=dirty.list[j];
      if(!this.modified[id])continue;
      this.modified[id]=0;
      const base=(Math.floor(id/this.cols)*TILE+1)*this.stride+(id%this.cols)*TILE+1;
      let n=0;
      for(let y=0;y<TILE;y++){
        const row=base+y*this.stride;
        for(let x=row;x<row+TILE;x++)if(this.head[x])this.list[id*64+n++]=x;
      }
      this.count[id]=n;
    }
  }
  particles(q,pairs){
    const heads=this.head,next=q.next,L=q.l,T=q.t,H=q.h,D=q.d;
    let checks=0,size=pairs.size,A=pairs.a,B=pairs.b;
    for(let id=0;id<this.count.length;id++){
      const end=id*64+this.count[id];
      for(let j=id*64;j<end;j++){
        const c=this.list[j],below=c+this.stride;
        // A neighbour's centre lies in its own cell, and its half-size is
        // at most CELL/2. Test the separating midlines before chasing links.
        const mx=(c%this.stride-.5)*CELL,my=(Math.floor(c/this.stride)-.5)*CELL;
        for(let a=heads[c];a;a=next[a]){
          const l=L[a],t=T[a],h=H[a],d=D[a];
          // Same-cell suffix, right, then the three forward neighbours.
          for(let u=0;u<=(d>=my?4:1);u++){
            if((u===1||u===4)&&h<mx||u===2&&l>mx)continue;
            let b=u===0?next[a]:heads[u===1?c+1:below+u-3];
            for(;b;b=next[b]){
              checks++;
              if(l>H[b]||h<L[b]||t>D[b]||d<T[b])continue;
              if(size===A.length){
                pairs.reserve(size+1);A=pairs.a;B=pairs.b;
              }
              A[size]=a;B[size++]=b;
            }
          }
        }
      }
    }
    pairs.checks+=checks;pairs.size=size;
  }
  // The maximum half reach of a grid member is CELL/2.
  query(k,q,pairs){
    const l=Math.max(0,Math.floor((q.l[k]-CELL/2)/CELL)),h=Math.min(this.cols*TILE-1,Math.floor((q.h[k]+CELL/2)/CELL));
    const t=Math.max(0,Math.floor((q.t[k]-CELL/2)/CELL)),d=Math.min(this.rows*TILE-1,Math.floor((q.d[k]+CELL/2)/CELL));
    for(let j=t;j<=d;j++){
      const start=(j+1)*this.stride+1;
      for(let i=start+l;i<=start+h;i++)
        for(let b=this.head[i];b;b=q.next[b])pairs.test(k,b,q);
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
