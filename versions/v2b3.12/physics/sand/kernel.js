import {contacts,lanes} from './binary.js';

// Optional single-threaded acceleration. Both JS and Wasm address the
// actual solver columns. Changing the backend never changes row order.
let scalar,vector;
function compile(code){
  try{return new WebAssembly.Module(Uint8Array.from(atob(code),c=>c.charCodeAt(0)))}
  catch{return null}
}
export class Kernel {
  constructor(){
    const arg=new URLSearchParams(globalThis.location?.search).get('sandWasm');
    this.choice=globalThis.sandWasm??arg??'auto';
    this.calls=this.vectors=this.rows=this.rebinds=0;
    this.label='JS';
    if(this.choice==='0')return;
    if(scalar===undefined)scalar=compile(contacts);
    if(scalar&&vector===undefined)vector=compile(lanes);
    this.supported=!!scalar;this.simdAvailable=!!vector;
  }
  begin(b,e,n){
    this.calls=this.vectors=this.rows=0;
    this.label='JS';
    if(!this.supported||n<256||b.hybrid.choice!=='auto')return false;
    const g=e.s.sand,p=b.points,c=b.cells,r=b.pairs,h=b.packets.rows;
    h.reserve(n+1);b.stencil.reserve(n*3);
    const mem=this.memory?.buffer;
    if(!mem||p.x.buffer!==mem||c.start.buffer!==mem||g.r.buffer!==mem||
       e.q.u.buffer!==mem||r.i.buffer!==mem||b.stencil.a.buffer!==mem||h.group.buffer!==mem){
      if(!this.bind([p,c,r,h,b.stencil,e.q,g]))return false;
    }
    return true;
  }
  bind(banks){
    // Growth is a transaction. Allocate a replacement arena and construct
    // all views first. An allocation failure leaves every JS column valid.
    try{
      let bytes=64;
      for(const bank of banks)bytes+=bank.bytes+bank.keys.length*16;
      const memory=new WebAssembly.Memory({initial:Math.ceil(bytes/65536)});
      const imports={sand:{memory}};
      const fn=new WebAssembly.Instance(scalar,imports).exports;
      const simd=vector&&this.choice==='simd'?new WebAssembly.Instance(vector,imports).exports:null;
      const views=[];
      let offset=64;
      for(const bank of banks){
        for(const key of bank.keys){
          const a=bank[key];
          offset=Math.ceil(offset/16)*16;
          const v=new a.constructor(memory.buffer,offset,a.length);
          v.set(a);views.push([bank,key,v]);
          offset+=a.byteLength+(bank.capacity>=512?64:0);
        }
      }
      for(const [bank,key,v] of views)bank[key]=v;
      this.memory=memory;this.fn=fn;this.simd=simd;
      this.stats=new Uint32Array(memory.buffer,0,2);this.rebinds++;
      return true;
    }catch{this.supported=false;return false}
  }
  delta(p,q,n){
    const m=this.simd?n&~1:n;
    (this.simd||this.fn).delta(m,p.x.byteOffset,p.y.byteOffset,q.u.byteOffset,
      q.v.byteOffset,p.px.byteOffset,p.py.byteOffset);
    if(m<n){p.px[n]=p.x[n]-q.u[n];p.py[n]=p.y[n]-q.v[n]}
    this.calls++;this.vectors+=this.simd?m/2:0;
    this.label=this.vectors?'WASM + SIMD':'WASM';
  }
  scan(b,e,W,core){
    const p=b.points,r=b.pairs,h=b.packets.rows,g=e.s.sand;
    const n=this.fn.scan(e.size,W,r.capacity,p.x.byteOffset,p.y.byteOffset,g.r.byteOffset,
      p.ids.byteOffset,p.site.byteOffset,b.cells.start.byteOffset,b.cells.end.byteOffset,
      h.group.byteOffset,h.skip.byteOffset,r.i.byteOffset,r.j.byteOffset,r.span.byteOffset,
      r.dist.byteOffset,.46*e.radius);
    this.calls++;
    // A burst can outgrow the candidate estimate. No contact has yet
    // modified a grain. Replay with the dynamically growing JS lists.
    if(n<0)return false;
    b.bulk.excluded=this.stats[1];e.checks+=this.stats[0];
    const {x,y,degree}=p,{i:I,j:J,ratio,blend,span,dist}=r;
    const {sleep,flow}=e.q,{weight,bond}=g,{load}=h;
    let count=0;
    for(let k=0;k<n;k++){
      const i=I[k],j=J[k];
      if(sleep[i]&&sleep[j])continue;
      const d=dist[k],rr=span[k];
      if(d<(rr+.055)**2){
        degree[i]++;degree[j]++;
        if(sleep[i]||sleep[j])b.wakeAtContact(e,i,j,x[i]-x[j],y[i]-y[j],rr);
      }
      if(core&&(core[i]||core[j])){
        const a=load[i]*weight[j-1],m=load[j]*weight[i-1];
        ratio[count]=a/(a+m);blend[count]=1-Math.min(flow[i],flow[j]);
      }else if(b.special&&(weight[i-1]!==1||weight[j-1]!==1||bond[i-1]||bond[j-1])){
        b.material(e,count,i,j,d,rr);
      }else ratio[count]=0;
      if(k!==count){I[count]=i;J[count]=j;span[count]=rr}
      count++;
    }
    b.count=count;e.candidates+=count;
    return true;
  }
  solve(b,e,pass){
    const p=b.points,t=b.stencil,r=b.pairs,bulk=b.collective;
    this.calls++;this.rows+=b.count;b.tests+=b.count;
    return this.fn.solve(b.count,pass&1?-1:1,+bulk,+(bulk||!!b.special),+!!b.backed,
      p.x.byteOffset,p.y.byteOffset,r.i.byteOffset,r.j.byteOffset,
      (bulk?t.a:r.i).byteOffset,(bulk?t.b:r.j).byteOffset,r.span.byteOffset,r.ratio.byteOffset,
      t.ox.byteOffset,t.oy.byteOffset,t.tx.byteOffset,t.ty.byteOffset,t.mu.byteOffset,
      p.px.byteOffset,p.py.byteOffset,p.degree.byteOffset,p.braced.byteOffset,r.blend.byteOffset,
      e.q.sleep.byteOffset);
  }
  get status(){
    return this.label+(this.simdAvailable&&!this.vectors?' · SIMD доступен, выкл.':'')+' · вызовов '+this.calls+' · строк '+this.rows+' · SIMD ×2 '+this.vectors;
  }
}
