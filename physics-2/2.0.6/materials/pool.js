// One high-water buffer per size class, no retained bodies or contours.
export class Scratch {
  bins=new Map();bytes=0;
  take(n){
    const capacity=2**Math.ceil(Math.log2(n));
    const a=this.bins.get(capacity);
    if(!a)return new Float64Array(capacity);
    this.bins.delete(capacity);this.bytes-=a.byteLength;
    a.fill(0);return a;
  }
  put(a){
    if(this.bins.has(a.length))return;
    this.bins.set(a.length,a);this.bytes+=a.byteLength;
  }
}
export function provision(rt,more){
  const s=rt.store,w=rt.world,z=rt.index,m=w.matter,r=w.solver;
  const n=s.rigid.size+more,keys=s.next+more;
  s.rigid.reserve(n);s.slots.reserve(keys);
  z.sweep.reserve(keys);z.tree.reserve(2*n);
  m.reserve(n);m.guard.reserve(n);w.plan.reserve(n);r.reserve(n);
  w.materials.loads.reserve(n);
  w.detector.corners.reserve(4*n);
  const pairs=z.pairs,expected=pairs.high+Math.ceil(more*Math.max(3,pairs.rigidCount/s.rigid.size));
  const size=2**Math.ceil(Math.log2(expected+1));
  pairs.reserve(size);pairs.links.reserve(2*size);
  // Contact heads are power-of-two hash tables. Let prepare handle
  // existing heads so that the previous step stays available.
  m.prepare(w,{high:expected,rigidCount:expected},n);
}
