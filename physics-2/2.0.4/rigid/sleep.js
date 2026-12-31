import {Columns} from '../core/store.js';
import {Contacts} from './contacts.js';

function root(parent,i){
  while(parent[i]!==i){
    parent[i]=parent[parent[i]];
    i=parent[i];
  }
  return i;
}

// Groups are built from real contacts only, and only if a body is ready
// to rest. A swept neighbour or a tangential seam cannot join two stacks.
export class Islands extends Columns {
  constructor(){
    super({roots:Uint32Array,parent:Uint32Array,rank:Uint8Array,head:Uint32Array,still:Uint8Array,
      low:Float64Array,high:Float64Array,weight:Float64Array,moment:Float64Array});
    this.current=new Contacts();
    this.previous=new Contacts();
    this.held=-1;
  }
  begin(s){
    const spare=this.previous;
    this.previous=this.current;
    this.current=spare;
    spare.begin(s.rigid,this.previous);
    return spare;
  }
  groups(b,c){
    const p=this.parent,r=this.rank;
    for(let n=0;n<b.active;n++){
      const i=b.live[n];
      p[i]=i;r[i]=0;this.still[i]=1;this.head[i]=0;
      this.weight[i]=this.moment[i]=0;
      this.low[i]=Infinity;this.high[i]=-Infinity;
    }
    for(let k=0;k<c.rigidEnd;k++){
      let i=c.i[k],j=c.j[k];
      if(k&&i===c.i[k-1]&&j===c.j[k-1])continue;
      let a=root(p,i),d=root(p,j);
      if(a===d)continue;
      if(r[a]<r[d]){const u=a;a=d;d=u}
      p[d]=a;
      if(r[a]===r[d])r[a]++;
    }
    for(let n=0;n<b.active;n++){
      const i=b.live[n],g=p[i]=root(p,i);
      if(b.quiet[i]<24)this.still[g]=0;
      this.weight[g]+=1/b.im[i];
      this.moment[g]+=b.x[i]/b.im[i];
    }
  }
  sleep(s,held,gravity,m){
    const b=s.rigid,p=this.parent,c=this.current;
    let eligible=false;
    for(let n=0;n<b.active;n++){
      const i=b.live[n],r=b.radius[i];
      // Internal projection cancels gravity even on an immobile stack.
      // Test actual endpoint travel, including angular motion, and speed.
      const speed=b.vx[i]**2+b.vy[i]**2+(r*b.spin[i])**2;
      const travel=(b.x[i]-b.px[i])**2+(b.y[i]-b.py[i])**2+(r*(b.angle[i]-b.pa[i]))**2;
      if(i===held||m.joint[i]||speed>2.25||travel>.000225)b.quiet[i]=0;
      else if(++b.quiet[i]>=24)eligible=true;
    }
    if(!eligible)return b.active;
    this.reserve(b.size);
    this.groups(b,c);
    // Reject a moving load, an unsupported overhang or a deep unresolved
    // contact. A side wall alone cannot certify support against gravity.
    for(let k=0;k<c.size;k++){
      const i=c.i[k],j=c.j[k],g=p[i];
      if(!this.still[g])continue;
      const span=Math.min(b.r[i],b.halfY[i],j<0?Infinity:b.r[j],j<0?Infinity:b.halfY[j]);
      if(-c.sep[k]>Math.min(1.2,.12*span)){
        this.still[g]=0;continue;
      }
      if(j>=0||c.y[k]*Math.sign(gravity)<.48)continue;
      const x=b.x[i]+c.ax[k];
      this.low[g]=Math.min(this.low[g],x);
      this.high[g]=Math.max(this.high[g],x);
    }
    let count=0,groups=0;
    for(let n=0;n<b.active;n++){
      const i=b.live[n],g=p[i];
      const x=this.moment[g]/this.weight[g];
      if(!this.still[g]||gravity&&(x<this.low[g]-1e-8||x>this.high[g]+1e-8)){
        b.pos[i]=count;b.live[count++]=i;continue;
      }
      b.spin[i]=b.vx[i]=b.vy[i]=0;b.sleep[i]=1;
      b.px[i]=b.x[i];b.py[i]=b.y[i];b.pa[i]=b.angle[i];
      b.nextSleep[i]=this.head[g];this.head[g]=b.slot[i];
      m.retire(b,i);
      if(!b.nextSleep[i])this.roots[groups++]=g;
    }
    for(let n=0;n<groups;n++)this.link(s,this.roots[n]);
    b.active=count;
    return count;
  }
  link(s,g){
    const b=s.rigid,head=this.head[g];
    for(let k=head;k;k=b.nextSleep[s.slots.row[k]])b.group[s.slots.row[k]]=head;
    this.head[g]=0;
  }
}

// Stable slot links survive dense-row compaction. Only a real contact,
// a grip, an external edit or a change of support calls this function.
export function wake(s,k){
  const b=s.rigid,p=s.slots;
  if(p.layer[k]!==1)return;
  let v=b.group[p.row[k]]||k;
  while(v){
    const i=p.row[v];v=b.nextSleep[i];
    if(b.sleep[i]){
      b.pos[i]=b.active;b.live[b.active++]=i;
      s.woken++;
    }
    b.quiet[i]=b.sleep[i]=b.nextSleep[i]=b.group[i]=0;
  }
}
