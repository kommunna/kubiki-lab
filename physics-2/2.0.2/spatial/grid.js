const CELL=6,TILE=8;
export const CHUNK=CELL*TILE;

// One centre per particle. Large or long sweeps are routed to the BVH.
// A one-cell halo separates row boundaries.
export class Grid {
  constructor(w,h){
    const cols=this.cols=Math.ceil(w/CHUNK), rows=this.rows=Math.ceil(h/CHUNK);
    this.stride=cols*TILE+2;
    const n=this.stride*(rows*TILE+2);
    this.head=new Uint32Array(n);
    this.nonempty=0;this.bytes=this.head.byteLength;
  }
  clear(){this.head.fill(0);this.nonempty=0}
  cell(q,k){
    if(q.h[k]-q.l[k]>CELL||q.d[k]-q.t[k]>CELL)return 0;
    const x=Math.floor((q.l[k]+q.h[k])/(2*CELL)),y=Math.floor((q.t[k]+q.d[k])/(2*CELL));
    return x>=0&&y>=0&&x<this.cols*TILE&&y<this.rows*TILE?(y+1)*this.stride+x+1:0;
  }
  unlink(q,k){
    const a=q.prev[k],b=q.next[k],cell=q.cell[k];
    if(a)q.next[a]=b;else this.head[cell]=b;
    if(b)q.prev[b]=a;
    if(!this.head[cell]){this.nonempty--;}
    q.cell[k]=0;
  }
  insert(q,k,c){
    const first=this.head[c];
    if(first)q.prev[first]=k;else {this.nonempty++;}
    q.prev[k]=0;q.next[k]=first;this.head[c]=k;q.cell[k]=c;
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
