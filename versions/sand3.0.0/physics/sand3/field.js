import {Columns} from '../core/store.js';
const U=Uint32Array,F=Float64Array;
const FULL=511;

// Each tile is three diameters across. Nine quadrature points measure
// available area. They are never permanent positions or particle IDs.
export class Field extends Columns {
  constructor(){
    super({head:U,count:U,area:F,mass:F,ux:F,uy:F,energy:F,live:U,
      seen:U,flags:U,mask:U,check:U,queue:U,from:U,visit:U,blocked:U,spent:U,
      vx:F,vy:F,pressure:F,core:Uint8Array});
    this.stamp=this.pass=0;
    this.dx=new Float64Array(9);this.dy=new Float64Array(9);
    this.dir=new Int32Array(4);
  }
  setup(e,p){
    const g=e.s.sand;
    // Keep the same lattice over edits. All sand materials share the
    // nominal length unit (20 engine units per block).
    const cols=Math.max(1,Math.round(e.w/6.1)),rows=Math.max(1,Math.round(e.h/6.1));
    const W=this.W=cols+2,H=this.H=rows+2;
    this.reserve(Math.max(W*H,g.size+1));
    this.head.fill(0);this.count.fill(0);this.area.fill(0);this.core.fill(0);
    this.sx=e.w/cols;this.sy=e.h/rows;
    this.dir.set([1,-1,W,-W]);
    for(let n=0;n<9;n++){
      this.dx[n]=((n%3)+.5)*this.sx/3;
      this.dy[n]=(Math.floor(n/3)+.5)*this.sy/3;
    }
    this.capacityArea=this.sx*this.sy*.268;
    p.cell.fill(0);
    for(let i=1;i<=g.size;i++){
      p.x[i]=g.x[i-1];p.y[i]=g.y[i-1];
      this.move(p,i,1+Math.floor(p.x[i]/this.sx)+(1+Math.floor(p.y[i]/this.sy))*W,g.r[i-1]**2);
    }
  }
  move(p,i,k,area){
    const {prev,next,cell}=p,old=cell[i];
    if(k===old)return;
    if(old){
      const a=prev[i],b=next[i];
      if(a)next[a]=b;else this.head[old]=b;
      if(b)prev[b]=a;
      this.count[old]--;this.area[old]-=area;
    }
    const a=this.head[k];
    if(a)prev[a]=i;
    prev[i]=0;next[i]=a;cell[i]=k;this.head[k]=i;
    this.count[k]++;this.area[k]+=area;
  }
  begin(p){
    this.stamp=(this.stamp+1)>>>0;
    if(!this.stamp){
      this.seen.fill(0);this.check.fill(0);this.blocked.fill(0);this.spent.fill(0);
      this.stamp=1;p.sent.fill(0);
    }
    this.n=this.flux=this.moving=0;
  }
  touch(k){
    if(this.seen[k]===this.stamp)return;
    this.seen[k]=this.stamp;this.live[this.n++]=k;
    this.flags[k]=this.core[k]=this.mass[k]=this.ux[k]=this.uy[k]=this.energy[k]=0;
  }
  // Rasterise only cells reached by the pressure front. Detailed
  // boundaries, including holes, come from the normal rigid SDF.
  capacityAt(k,e,obstacles){
    if(this.check[k]===this.stamp)return this.mask[k];
    this.check[k]=this.stamp;
    const u=k%this.W,v=Math.floor(k/this.W);
    if(!u||!v||u===this.W-1||v===this.H-1)return this.mask[k]=0;
    const x=(u-1)*this.sx,y=(v-1)*this.sy;
    let bits=FULL;
    if(obstacles.head(x+this.sx*.5,y+this.sy*.5)){
      for(let n=0;n<9;n++)if(!obstacles.free(e,x+this.dx[n],y+this.dy[n],e.radius*.92,-1))bits^=1<<n;
    }
    return this.mask[k]=bits;
  }
  space(k,e,obstacles){
    let b=this.capacityAt(k,e,obstacles),n=0;
    if(b===FULL)n=9;
    else while(b){b&=b-1;n++}
    return n-this.count[k];
  }
  // Send an integer flux to available neighbouring volume. One search
  // services a whole crowded cell. Only a local chain of interfaces is
  // involved. A material point can cross at most one such interface
  // under pressure; this does not constrain its actual swept motion.
  evacuate(e,p,k,need,obstacles){
    while(need>0)need=this.front(e,p,k,need,obstacles);
  }
  front(e,p,k,need,obstacles){
    const {queue,visit,from,dir,stamp}=this;
    this.pass=(this.pass+1)>>>0;
    if(!this.pass){visit.fill(0);this.pass=1}
    const pass=this.pass;
    queue[0]=k;visit[k]=pass;
    let end=1;
    for(let n=0;n<end;n++){
      const a=queue[n];
      if(this.spent[a]===stamp)continue;
      for(let d=0;d<4;d++){
        const b=a+dir[d];
        if(visit[b]===pass||this.blocked[b]===stamp)continue;
        visit[b]=pass;
        if(!this.capacityAt(b,e,obstacles)||this.spent[b]===stamp)continue;
        from[b]=a;
        let free=this.space(b,e,obstacles);
        while(free-->0){
          let dest=b;
          while(dest!==k){
            const src=from[dest];
            if(!this.exchange(e,p,src,dest,obstacles))break;
            dest=src;
          }
          if(dest!==k){
            const blocked=from[dest];
            this.spent[blocked]=stamp;
            if(blocked===k)return;
            // Another face can still carry volume. Restart only the local
            // search; never re-use the exhausted interface this step.
            return need;
          }
          if(!--need)return;
        }
        queue[end++]=b;
      }
    }
    // A closed vessel has no more available area this step.
    for(let a=0;a<end;a++)this.blocked[queue[a]]=stamp;
  }
  exchange(e,p,src,dest,obstacles){
    const {x,y,next}=p,g=e.s.sand;
    const cx=(dest%this.W-1)*this.sx,cy=(Math.floor(dest/this.W)-1)*this.sy;
    let bits=this.mask[dest];
    for(let j=this.head[dest];j;j=next[j]){
      const col=Math.min(2,Math.max(0,Math.floor((x[j]-cx)*3/this.sx)));
      const row=Math.min(2,Math.max(0,Math.floor((y[j]-cy)*3/this.sy)));
      bits&=~(1<<(col+3*row));
    }
    let id=0,best=Infinity,tx=0,ty=0;
    while(bits){
      const n=31-Math.clz32(bits&-bits);
      bits&=bits-1;
      const a=cx+this.dx[n],b=cy+this.dy[n];
      for(let i=this.head[src];i;i=next[i]){
        if(p.sent[i]===this.stamp)continue;
        const d=(x[i]-a)**2+(y[i]-b)**2+.35*((g.x[i-1]-a)**2+(g.y[i-1]-b)**2);
        if(d>=best)continue;
        if(e.driver.multi&&(this.mask[src]!==FULL||this.mask[dest]!==FULL||
           obstacles.head((x[i]+a)*.5,(y[i]+b)*.5))){
          const u=a-x[i],v=b-y[i],r=g.r[i-1];
          // Do not test both endpoints twice. Capacity already
          // tested the seat, and CCD handled the incoming grain.
          const steps=Math.max(2,Math.ceil(Math.sqrt(u*u+v*v)/(1.6*r)));
          let clear=true;
          for(let t=1;t<steps;t++)if(!obstacles.free(e,x[i]+u*t/steps,y[i]+v*t/steps,.92*r,-1)){clear=false;break}
          if(!clear)continue;
        }
        id=i;best=d;tx=a;ty=b;
      }
    }
    if(!id)return false;
    if(e.q.sleep[id])e.awaken(id);
    this.touch(dest);this.touch(src);
    this.flags[src]|=2;this.flags[dest]|=2;
    p.sent[id]=this.stamp;e.state.loose[id]=1;
    // Retain a continuous offset from the old trajectory. Flux changes
    // the positional reference only, never the incoming velocity.
    x[id]=tx+.09*(x[id]-tx);y[id]=ty+.09*(y[id]-ty);
    this.move(p,id,dest,g.r[id-1]**2);
    this.flux++;
    return true;
  }
  repack(k,e,p,obstacles){
    const {x,y,next}=p;
    const cx=(k%this.W-1)*this.sx,cy=(Math.floor(k/this.W)-1)*this.sy;
    let bits=this.capacityAt(k,e,obstacles);
    // Acquire nearest free samples first, then distribute remaining
    // excess within the tile. Preserve jitter and tangential offsets.
    let pending=0;
    for(let i=this.head[k];i;i=next[i]){
      const col=Math.min(2,Math.max(0,Math.floor((x[i]-cx)*3/this.sx)));
      const row=Math.min(2,Math.max(0,Math.floor((y[i]-cy)*3/this.sy)));
      const n=col+3*row;
      if(!(bits&(1<<n))){this.queue[pending++]=i;continue}
      bits^=1<<n;
      if(e.q.sleep[i])continue;
      x[i]+=.65*(cx+this.dx[n]-x[i]);
      y[i]+=.65*(cy+this.dy[n]-y[i]);
    }
    while(bits&&pending){
      let best=Infinity,at=-1,to=0;
      for(let a=0;a<pending;a++){
        const i=this.queue[a];
        if(e.q.sleep[i])continue;
        for(let mask=bits;mask;mask&=mask-1){
          const n=31-Math.clz32(mask&-mask);
          const d=(cx+this.dx[n]-x[i])**2+(cy+this.dy[n]-y[i])**2;
          if(d<best){best=d;at=a;to=n}
        }
      }
      if(at<0)break;
      const i=this.queue[at];
      this.queue[at]=this.queue[--pending];bits^=1<<to;
      x[i]+=.95*(cx+this.dx[to]-x[i]);y[i]+=.95*(cy+this.dy[to]-y[i]);
    }
  }
  resolve(e,p,obstacles){
    const {W,live,area,capacityArea:A}=this;
    if(e.driver.compressed){
      for(let n=0;n<this.n;n++){
        const k=live[n];
        if((!(this.flags[k]&2)&&this.count[k]<=10)||this.blocked[k]===this.stamp)continue;
        const need=-this.space(k,e,obstacles);
        if(need>0)this.evacuate(e,p,k,need,obstacles);
      }
    }
    // Regularise only the compressed interfaces, before collecting
    // surface pairs. Seats are local integration points, not render poses.
    if(this.flux)for(let n=0;n<this.n;n++){
      const k=live[n];
      if(this.flags[k]&2&&this.count[k]>1)this.repack(k,e,p,obstacles);
    }
    // Area-weighted velocity variance, independent of wall time.
    // Material exceptions are handled individually during transport.
    for(let n=0;n<this.n;n++){
      const k=live[n],m=this.mass[k];
      const u=this.vx[k]=m?this.ux[k]/m:0,v=this.vy[k]=m?this.uy[k]/m:0;
      const fill=area[k]/A;
      this.pressure[k]=Math.max(0,fill-1);
      if(this.flags[k]||fill<.62||fill>1.24||!m||
        this.energy[k]/m-u*u-v*v>.032||
        Math.min(area[k-1],area[k+1],area[k-W],area[k+W])<A*.42)continue;
      this.core[k]=1;
      this.moving++;
    }
    // Pairwise exchange of equal and opposite momentum between bulk
    // cells. Compression only generates a split position correction.
    for(let n=0;n<this.n;n++){
      const k=live[n];
      if(!this.core[k])continue;
      for(let t=0;t<2;t++){
        const b=k+(t?W:1);
        if(this.seen[b]!==this.stamp||!this.core[b])continue;
        const a=this.mass[k],d=this.mass[b],share=.16/(a+d);
        const dx=(this.vx[b]-this.vx[k])*share,dy=(this.vy[b]-this.vy[k])*share;
        this.vx[k]+=d*dx;this.vx[b]-=a*dx;
        this.vy[k]+=d*dy;this.vy[b]-=a*dy;
      }
    }
  }
}
