import {Columns} from '../core/store.js';
import {Grid,DirtyChunks} from './grid.js';
import {Tree} from './tree.js';
const U=Uint32Array,F=Float64Array;
class Pairs extends Columns {
  constructor(){super({a:U,b:U});this.reset()}
  reset(){this.size=this.checks=this.nodes=0}
  test(a,b,q){
    this.checks++;
    if(q.l[a]>q.h[b]||q.h[a]<q.l[b]||q.t[a]>q.d[b]||q.d[a]<q.t[b])return;
    if(this.size===this.capacity)this.reserve(this.size+1);
    const i=this.size++;
    this.a[i]=a;this.b[i]=b;
  }
}

export class Spatial {
  constructor(w,h){
    this.grid=new Grid(w,h);this.dirty=new DirtyChunks(this.grid);
    this.tree=new Tree();this.pairs=new Pairs();
    this.sweep=new Columns({l:F,t:F,h:F,d:F,oldL:F,oldT:F,oldH:F,oldD:F,
      travel:Uint8Array,layer:Uint8Array,leaf:U,members:U,pos:U,prev:U,next:U,cell:U});
    this.clear();
  }
  clear(){
    const q=this.sweep;
    q.cell.fill(0);q.leaf.fill(0);q.layer.fill(0);q.travel.fill(0);
    this.grid.clear();this.tree.clear();this.dirty.begin();this.dirty.revision.fill(0);
    this.pairs.reset();this.n=0;this.changed=true;
  }
  get bytes(){return this.grid.bytes+this.dirty.bytes+this.tree.bytes+this.sweep.bytes+this.pairs.bytes}
  update(s){
    const q=this.sweep,p=s.slots,marks=this.dirty,g=this.grid;
    marks.begin();this.changed=this.changed||s.edits>0;
    for(let j=0;j<s.edits;j++){
      const k=p.edits[j],layer=p.layer[k],old=q.layer[k];
      p.queued[k]=0;
      const cell=layer>1?g.cell(q,k):0;
      if(old)marks.box(q.oldL[k],q.oldT[k],q.oldH[k],q.oldD[k],old);
      if(q.cell[k]&&cell!==q.cell[k])g.unlink(q,k);
      if(q.leaf[k]&&(!layer||cell)){
        this.tree.drop(q.leaf[k]);q.leaf[k]=0;
        const last=q.members[--this.n];
        q.members[q.pos[k]]=last;q.pos[last]=q.pos[k];
      }
      q.layer[k]=layer;
      if(!layer){q.travel[k]=0;continue}
      marks.box(q.l[k],q.t[k],q.h[k],q.d[k],layer);
      if(cell){
        if(!q.cell[k])g.insert(q,k,cell);
      }else{
        if(!q.leaf[k]){q.pos[k]=this.n;q.members[this.n++]=k}
        q.leaf[k]=this.tree.update(q.leaf[k],k,q);
      }
      q.oldL[k]=q.l[k];q.oldT[k]=q.t[k];q.oldH[k]=q.h[k];q.oldD[k]=q.d[k];
    }
    s.edits=0;g.refresh(marks);
  }
  search(){
    const q=this.sweep,p=this.pairs;
    if(!this.changed){p.checks=p.nodes=0;return p}
    p.reset();
    if(this.grid.nonempty)this.grid.particles(q,p);
    for(let j=0;j<this.n;j++){
      const k=q.members[j];
      this.tree.query(k,q,p);
      if(this.grid.nonempty)this.grid.query(k,q,p);
    }
    this.changed=false;
    return p;
  }
}

export class UpdateIndex {
  constructor(){this.id='spatial'}
  reset(rt){rt.index.clear()}
  step(rt){
    rt.index.update(rt.store);
    rt.frame.chunks+=rt.index.dirty.size;
  }
}
export class FindPairs {
  constructor(){this.id='neighbors'}
  step(rt){
    const pairs=rt.index.search(),f=rt.frame;
    f.candidates+=pairs.size;f.checks+=pairs.checks;f.nodes+=pairs.nodes;
  }
}
