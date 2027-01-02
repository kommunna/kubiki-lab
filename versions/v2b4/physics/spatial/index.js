import {Columns} from '../core/store.js';
import {Grid,DirtyChunks} from './grid.js';
import {Tree} from './tree.js';
const U=Uint32Array,F=Float64Array;
import {Pairs} from './pairs.js';
export class Spatial {
  constructor(w,h){
    this.grid=new Grid(w,h);this.dirty=new DirtyChunks(this.grid);
    this.tree=new Tree();this.pairs=new Pairs();
    this.sweep=new Columns({l:F,t:F,h:F,d:F,oldL:F,oldT:F,oldH:F,oldD:F,
      handle:F,keep:Uint8Array,travel:Uint8Array,layer:Uint8Array,leaf:U,dirty:Uint8Array,first:U,changes:U,prev:U,next:U,cell:U});
    this.clear();
  }
  clear(){
    const q=this.sweep;
    q.keep.fill(0);q.dirty.fill(0);q.first.fill(0);q.cell.fill(0);q.leaf.fill(0);q.layer.fill(0);q.travel.fill(0);
    this.grid.clear();this.tree.clear();this.dirty.begin();this.dirty.revision.fill(0);
    this.pairs.reset();this.n=0;
  }
  get bytes(){return this.grid.bytes+this.dirty.bytes+this.tree.bytes+this.sweep.bytes+this.pairs.bytes+this.pairs.links.bytes+this.pairs.liveBits.byteLength}
  // Called after wake() has visited the supporting neighbours.
  // Discard all incident edges now, even if a new body reuses this slot
  // before the next search. Old contacts are keyed by shape generation.
  retire(k){
    const q=this.sweep;
    if(!q.layer[k])return;
    q.keep[k]=0;
    if(q.first[k])this.pairs.prune(k,q);
    if(q.cell[k])this.grid.unlink(q,k);
    if(q.leaf[k]){this.tree.drop(q.leaf[k]);q.leaf[k]=0}
    q.layer[k]=q.travel[k]=0;
  }
  update(s){
    const q=this.sweep,p=s.slots,marks=this.dirty,g=this.grid;
    marks.begin();this.n=0;this.extent=s.next;
    for(let j=0;j<s.edits;j++){
      const k=p.edits[j],layer=this.separateSand&&p.layer[k]===2?0:p.layer[k],old=q.layer[k];
      p.queued[k]=0;q.changes[this.n++]=k;q.dirty[k]=1;
      // Keep old bounds valid until all deltas have been consumed.
      // Slot reuse is a deletion and insertion even at an identical pose.
      q.keep[k]=+(old!==0&&old===layer&&q.handle[k]===p.id[k]);
      q.handle[k]=p.id[k];
      if(q.keep[k]&&q.l[k]>=q.oldL[k]&&q.t[k]>=q.oldT[k]&&
         q.h[k]<=q.oldH[k]&&q.d[k]<=q.oldD[k])q.dirty[k]=2;
      // In simulation the multi-level grid indexes midpoint owners of
      // rigid sweeps too. BVH remains available for sand and local CCD.
      const cell=layer&&(this.separateSand||layer>1)?g.cell(q,k):0;
      if(old)marks.box(q.oldL[k],q.oldT[k],q.oldH[k],q.oldD[k],old);
      if(q.cell[k]&&cell!==q.cell[k])g.unlink(q,k);
      if(q.leaf[k]&&layer!==1){
        this.tree.drop(q.leaf[k]);q.leaf[k]=0;

      }
      q.layer[k]=layer;
      if(!layer){q.travel[k]=0;continue}
      marks.box(q.l[k],q.t[k],q.h[k],q.d[k],layer);
      if(cell){
        if(!q.cell[k])g.insert(q,k,cell);
      }
      if(layer===1){
        q.leaf[k]=this.tree.update(q.leaf[k],k,q);
      }
    }
    s.edits=0;
  }
  search(detail=false){
    const q=this.sweep,p=this.pairs;
    for(let i=0;i<p.count;i++)p.inBatch[p.fresh[i]]=0;
    p.detail=detail;
    p.checks=p.nodes=p.count=0;
    for(let i=0;i<this.n;i++){
      const k=q.changes[i];
      if(q.first[k])p.prune(k,q);
    }
    for(let i=0;i<this.n;i++){
      const k=q.changes[i];
      if(!q.layer[k]||q.dirty[k]===2)continue;
      if(!this.separateSand&&this.tree.root)this.tree.query(k,q,p);
      if(this.grid.nonempty)this.grid.query(k,q,p);
    }
    for(let i=0;i<this.n;i++){
      const k=q.changes[i];
      q.oldL[k]=q.l[k];q.oldT[k]=q.t[k];q.oldH[k]=q.h[k];q.oldD[k]=q.d[k];
      q.keep[k]=+(q.layer[k]!==0);q.dirty[k]=0;
    }
    this.n=0;
    return p;
  }
}
