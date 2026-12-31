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
      travel:Uint8Array,layer:Uint8Array,leaf:U,dirty:Uint8Array,first:U,changes:U,prev:U,next:U,cell:U});
    this.clear();
  }
  clear(){
    const q=this.sweep;
    q.dirty.fill(0);q.first.fill(0);q.cell.fill(0);q.leaf.fill(0);q.layer.fill(0);q.travel.fill(0);
    this.grid.clear();this.tree.clear();this.dirty.begin();this.dirty.revision.fill(0);
    this.pairs.reset();this.n=0;
  }
  get bytes(){return this.grid.bytes+this.dirty.bytes+this.tree.bytes+this.sweep.bytes+this.pairs.bytes+this.pairs.links.bytes+this.pairs.liveBits.byteLength}
  update(s){
    const q=this.sweep,p=s.slots,marks=this.dirty,g=this.grid;
    marks.begin();this.n=0;this.extent=s.next;
    for(let j=0;j<s.edits;j++){
      const k=p.edits[j],layer=this.separateSand&&p.layer[k]===2?0:p.layer[k],old=q.layer[k];
      p.queued[k]=0;q.changes[this.n++]=k;q.dirty[k]=1;
      const cell=layer>1?g.cell(q,k):0;
      if(old)marks.box(q.oldL[k],q.oldT[k],q.oldH[k],q.oldD[k],old);
      if(q.cell[k]&&cell!==q.cell[k])g.unlink(q,k);
      if(q.leaf[k]&&(!layer||cell)){
        this.tree.drop(q.leaf[k]);q.leaf[k]=0;

      }
      q.layer[k]=layer;
      if(!layer){q.travel[k]=0;continue}
      marks.box(q.l[k],q.t[k],q.h[k],q.d[k],layer);
      if(cell){
        if(!q.cell[k])g.insert(q,k,cell);
      }else{
        q.leaf[k]=this.tree.update(q.leaf[k],k,q);
      }
      q.oldL[k]=q.l[k];q.oldT[k]=q.t[k];q.oldH[k]=q.h[k];q.oldD[k]=q.d[k];
    }
    s.edits=0;
  }
  search(){
    const q=this.sweep,p=this.pairs;
    if(this.n>0&&this.n===this.extent-1){
      // Every allocated proxy changed. No edge can survive. Clear the
      // heads in one pass instead of unlinking all edges individually.
      q.first.fill(0,0,this.extent);p.reset();
    }else{
      for(let i=0;i<p.count;i++)p.inBatch[p.fresh[i]]=0;
      p.checks=p.nodes=p.count=0;
      for(let i=0;i<this.n;i++)p.invalidate(q.changes[i],q);
    }
    for(let i=0;i<this.n;i++){
      const k=q.changes[i];
      if(!q.layer[k])continue;
      if(this.tree.root)this.tree.query(k,q,p);
      if(this.grid.nonempty)this.grid.query(k,q,p);
    }
    for(let i=0;i<this.n;i++)q.dirty[q.changes[i]]=0;
    this.n=0;
    return p;
  }
}
