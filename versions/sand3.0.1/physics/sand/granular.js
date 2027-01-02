import {Sand3} from '../sand3/solver.js';
import {Rest} from './rest.js';
import {Batch} from './dense.js';
import {Slopes} from './slopes.js';
import {Wave} from './wave.js';
import {Bed,slop} from './bed.js';
import {Relax} from './relax.js';
import {bounds} from '../core/motion.js';
import {Columns} from '../core/store.js';
import {Grid} from '../spatial/grid.js';
import {wake} from '../rigid/sleep.js';
import {Trace,Surface} from './surface.js';
import {Pressure,Boundaries} from './pressure.js';
const F=Float64Array,U=Uint32Array,B=Uint8Array;
const pad=.81;
function layers(bits){
  bits-=(bits>>1)&0x55;
  bits=(bits&0x33)+((bits>>2)&0x33);
  return (bits+(bits>>4))&15;
}

// Index zero is reserved for rigid queries. The other indices are dense
// grain rows + 1. Stable identities protect warm starts across dense-row swaps.
export class Granular {
  constructor(w,h){
    this.rest=new Rest();this.batch=new Batch();this.driver=this.batch;this.field=null;this.slopes=new Slopes();this.wave=new Wave();this.bed=new Bed();this.relax=new Relax();this.w=w;this.h=h;this.grid=new Grid(w,h,4.5);
    this.q=new Columns({l:F,t:F,h:F,d:F,prev:U,next:U,cell:U,head:U,fresh:U,
      flow:F,uid:F,live:U,mode:B,u:F,v:F,im:F,visited:B,sleep:B,dx:F,dy:F});
    this.state=new Columns({wallX:F,wallY:F,sides:B,flank:B,normal:F,refX:F,refY:F,loose:B,child:U,cascade:U,next:U,prev:U,quiet:U,support:Int32Array,baseX:F,baseY:F,angle:F,rev:F,cx:F,cy:F,anchor:Int32Array,near:B,hitBody:U,published:B,up:U,link:U});
    this.proxy=new Columns({stationary:F,candidates:U,hit:F,dy:F,l:F,h:F,t:F,d:F,x:F,y:F,a:F,c:F,s:F});
    this.rows=new Uint32Array(Math.ceil(h)+1);this.trace=new Trace();this.surface=new Surface();
    this.late=new Boundaries();this.p=new Pressure();this.old=new Pressure();this.edges=new Boundaries();
    this.supported=new Columns({revision:F,touch:B,previous:B});
    this.watch=new Set();this.completed=0;this.reset();
  }
  get bytes(){return this.rest.work.byteLength+this.batch.bytes+(this.field?.bytes||0)+this.slopes.bytes+this.late.bytes+this.wave.bytes+(this.awake?.byteLength||0)+this.bed.bytes+this.supported.bytes+this.relax.first.byteLength+this.relax.bytes+this.proxy.bytes+this.rows.byteLength+this.state.bytes+this.grid.bytes+this.q.bytes+this.trace.bytes+this.trace.body.bytes+this.p.bytes+this.old.bytes+this.edges.bytes}
  reset(){
    this.field?.invalidate();this.driver=this.batch;
    this.batch.bulk.reset();this.batch.hybrid.reset();this.dense=this.batch.compressed=this.batch.flowing=false;this.slopes.time+=2;this.version=this.relax.version=-1;this.active=this.size=this.awakeCount=0;
    this.supported.revision.fill(0);this.watch.clear();this.wakes=0;this.serial=0;this.top=undefined;
  }
  restart(s){
    this.reset();this.grid.clear();s.grainIndex=this;
    this.old.size=this.p.size=0;
    this.extend(s);
  }
  // Active rows and reverse support links live across ticks. An append
  // never touches an old cell or a contact from the previous solve.
  extend(s){
    const g=s.sand,q=this.q,z=this.state,bed=this.bed,r=this.relax;
    const capacity=g.capacity+1;
    q.reserve(capacity);z.reserve(capacity);bed.reserve(capacity);
    if(!this.awake||this.awake.length<capacity){
      const a=new U(capacity);
      if(this.awake)a.set(this.awake.subarray(0,this.awakeCount));
      this.awake=a;
    }
    if(!this.size)this.radius=0;
    // Coordination is keyed by dense grain row. Never reuse the previous
    // occupant's neighbours on insertion or swap removal.
    this.driver.points.degree.fill(0,this.size+1,g.size+1);
    for(let i=this.size+1;i<=g.size;i++){
      z.published[i]=255;q.uid[i]=++this.serial;q.flow[i]=g.weight[i-1]<1?0:1-g.bond[i-1];
      q.sleep[i]=q.head[i]=q.fresh[i]=q.cell[i]=q.visited[i]=0;
      z.loose[i]=z.child[i]=z.prev[i]=z.next[i]=z.quiet[i]=z.support[i]=z.near[i]=z.hitBody[i]=0;
      bed.previous[i]=bed.pathLoad[i]=bed.rest[i]=bed.share[i]=bed.below[i]=0;
      this.radius=Math.max(this.radius,g.r[i-1]);
      q.live[i]=this.awakeCount+1;this.awake[this.awakeCount++]=i;
    }
    if(r.version!==-1&&r.version===this.version){
      if(this.radius*2>r.side)r.version=-1;
      else{
        r.reserve(capacity);r.cell.fill(0,this.size+1,g.size+1);r.version=s.grainVersion;
      }
    }
    this.size=g.size;this.version=s.grainVersion;
  }
  detach(i){
    const z=this.state,k=z.support[i],a=z.prev[i],b=z.next[i];
    if(k<0)this.watch.delete(i);
    if(k>0){
      if(a)z.next[a]=b;else z.child[k]=b;
      if(b)z.prev[b]=a;
    }
    z.support[i]=z.next[i]=z.prev[i]=0;
  }
  attach(i,k){
    const z=this.state;
    z.support[i]=k;
    if(k<0)this.watch.add(i);
    if(k>0){
      const j=z.child[k];
      if(j)z.prev[j]=i;
      z.next[i]=j;z.child[k]=i;
    }
  }
  // Once a foundation actually disappears a sleeping cap must not
  // act as a ceiling for its own support. Follow only reverse support
  // links. For an erased support the whole dependent branch lost
  // its base. A transient gap propagates only along wet bonds.
  unseat(root,removed=false){
    const z=this.state,bond=this.s.sand.bond;
    this.awaken(root);
    if(!z.child[root]||(!removed&&!bond[root-1]))return;
    const queue=z.cascade;
    queue[0]=root;
    for(let n=0,end=1;n<end;n++){
      for(let j=z.child[queue[n]],next;j;j=next){
        next=z.next[j]; // awaken unlinks this child
        if(!removed&&!bond[j-1])continue;
        if(z.child[j])queue[end++]=j;
        this.awaken(j);
      }
    }
  }
  // Only visit dependent grains. A disturbed base that still carries
  // the same chord need not wake the column on its first gravity prediction.
  release(i,removed=false){
    const z=this.state,g=this.s.sand;
    for(let j=z.child[i],next;j;j=next){
      next=z.next[j];
      const dx=g.x[i-1]-g.x[j-1],dy=g.y[i-1]-g.y[j-1],r=g.r[i-1]+g.r[j-1];
      if(removed||dy<.33*r||dx*dx+dy*dy-r*r>.095*r||
         z.anchor[i]===-2147483648&&g.bond[i-1]&&g.bond[j-1]&&
         g.y[i-1]+g.r[i-1]<this.h-.015&&z.quiet[i])this.unseat(j,removed);
      else if(dx*dx+dy*dy<(r-.095)**2||Math.abs(g.x[i-1]-z.baseX[j])>.12*r)this.awaken(j);
    }
  }
  erase(s,i){
    if(this.version<0||this.s!==s)return;
    this.field?.invalidate();
    const q=this.q,z=this.state,bed=this.bed,r=this.relax,n=s.sand.size;
    if(this.size!==n)this.extend(s);
    this.release(i,true);this.detach(i);
    if(q.cell[i])this.grid.unlink(q,i);
    if(q.live[i]){
      const a=q.live[i]-1,j=this.awake[--this.awakeCount];
      this.awake[a]=j;q.live[j]=a+1;
    }
    if(r.version!==-1)r.erase(i,n);
    if(i!==n){
      const k=z.support[n],cell=q.cell[n];
      if(i<this.driver.points.capacity)this.driver.points.degree[i]=this.driver.points.degree[n]||0;
      this.detach(n);
      if(cell)this.grid.unlink(q,n);
      for(const bank of [q,z,bed])for(const key of bank.keys){
        if(bank===bed&&key==='queue')continue;
        bank[key][i]=bank[key][n];
      }
      if(cell)this.grid.insert(q,i,cell);
      if(q.live[i])this.awake[q.live[i]-1]=i;
      this.attach(i,k);
      for(let j=z.child[i];j;j=z.next[j])z.support[j]=i;
    }
    this.size=n-1;this.version=s.grainVersion;
    if(r.version!==-1)r.version=this.version;
  }
  touches(i,k){
    const g=this.s.sand,a=i-1,b=k-1,r=g.r[a]+g.r[b],dy=g.y[b]-g.y[a];
    const d=(g.x[a]-g.x[b])**2+dy*dy;
    if(this.dense&&this.driver.compressed&&!this.q.sleep[i])return dy>.33*r&&Math.abs(d-r*r)<=.095*r;
    return dy>.33*r&&d<=r*r+.095*r&&d>=(r-.095)**2;
  }
  valid(i){
    const q=this.q,k=this.state.support[i],s=this.s,b=s.rigid,g=s.sand;
    if(g.vx[i-1]||g.vy[i-1])return false;
    if(!k)return g.y[i-1]+g.r[i-1]>=this.h-.01;
    if(k>0)return q.sleep[k]&&this.touches(i,k);
    if(s.slots.layer[-k]!==1)return false;
    const j=s.slots.row[-k];
    const z=this.state;
    if(b.revision[j]!==z.rev[i]||j===this.held)return false;
    if(b.x[j]===z.baseX[i]&&b.y[j]===z.baseY[i]&&b.angle[j]===z.angle[i])return true;
    // Keep an absolute reference pose. A sequence of tiny rotations
    // must not accumulate unnoticed. Confirm the contact at this grain.
    const dx=b.x[j]-z.baseX[i],dy=b.y[j]-z.baseY[i];
    if(Math.abs(dx)+Math.abs(dy)+b.radius[j]*Math.abs(b.angle[j]-z.angle[i])>.08)return false;
    const c=b.cos[j],t=b.sin[j],u=g.x[i-1]-b.x[j],v=g.y[i-1]-b.y[j],surface=this.surface;
    const gap=surface.distance(s,j,c*u+t*v,c*v-t*u)-g.r[i-1];
    return gap>=-.035&&gap<=.045&&t*surface.nx+c*surface.ny<-.48;
  }
  awaken(i){
    const q=this.q,g=this.s.sand;
    if(q.sleep[i]){
      const h=this.batch.hybrid;
      if(h.used){h.meta.mode[i]=h.meta.parent[i]=h.meta.history[i]=0}
      if(i<this.driver.points.capacity)this.driver.points.base[i]=0;
      this.state.published[i]=255;this.detach(i);this.wakes++;q.mode[i]=2;
      q.flow[i]=g.weight[i-1]<1?0:1-g.bond[i-1];
      if(!q.live[i]){q.live[i]=this.awakeCount+1;this.awake[this.awakeCount++]=i}
      q.visited[i]=q.head[i]=q.fresh[i]=this.state.hitBody[i]=this.state.near[i]=0;
      this.state.cx[i]=this.state.cy[i]=0;
    }
    q.sleep[i]=this.state.quiet[i]=0;this.state.wallX[i]=this.state.wallY[i]=this.state.flank[i]=this.state.normal[i]=this.state.sides[i]=0;this.state.anchor[i]=-2147483648;
    q.im[i]=1/(Math.PI*g.r[i-1]**2*g.weight[i-1]);
  }
  predict(rt,h){
    const q=this.q,g=this.s.sand,gravity=rt.world.gravity;
    if(this.lastY!==gravity||this.lastX!==this.s.gravityX){
      for(let i=1;i<=g.size;i++)if(q.sleep[i])this.awaken(i);
      this.lastY=gravity;this.lastX=this.s.gravityX;
    }
    for(const i of this.watch){
      if(this.valid(i))continue;
      // A revision or a grip invalidates the cached pose. It is not
      // itself a loss of footing. Check the actual supporting surface
      // before releasing a wet branch on the predicted motion.
      const k=-this.state.support[i],s=this.s,b=s.rigid;
      if(s.slots.layer[k]===1){
        const j=s.slots.row[k],p=this.proxy;
        const u=g.x[i-1]-p.x[j],v=g.y[i-1]-p.y[j],c=p.c[j],t=p.s[j];
        const gap=this.surface.distance(s,j,c*u+t*v,c*v-t*u)-g.r[i-1];
        if(gap<=.045&&t*this.surface.nx+c*this.surface.ny<-.48){
          this.awaken(i);
          continue;
        }
      }
      this.unseat(i,true);
    }
    // Compact before publishing new wakes. A just-slept row may still
    // be listed for the renderer and must not occupy two queue slots.
    let live=0;
    for(let n=0;n<this.awakeCount;n++){
      const i=this.awake[n];
      if(q.sleep[i]){q.live[i]=0;continue}
      if(live!==n){this.awake[live]=i;q.live[i]=live+1}
      live++;
    }
    this.awakeCount=live;
    if(this.driver===this.batch)this.batch.hybrid.begin(this);
    const bulk=(this.driver===this.field||this.batch.hybrid.choice!=='batch'&&this.batch.hybrid.choice!=='hybrid')&&this.dense&&gravity>0&&!this.s.gravityX;
    const degrees=bulk?this.driver.points.degree:null;
    this.advanceGrains(h,gravity,degrees);
    this.indexActive();
  }
  advanceGrains(h,gravity,degrees){
    const g=this.s.sand,q=this.q;
    const z=this.state,rows=this.awake,{base,brace}=this.driver.points;
    const {x:X,y:Y,r:R,vx,vy,weight,bond}=g;
    const {anchor,flank,normal,near,quiet,child,cx,cy,wallX,wallY,sides,hitBody}=z;
    const {visited,fresh,mode,u,v,dx,dy,im,flow}=q;
    const gx=(this.s.gravityX||0)*h,gy=gravity*h;
    const dense=this.dense;
    for(let n=0;n<this.awakeCount;n++){
      const i=rows[n],a=i-1,x=X[a],y=Y[a],r=R[a];
      const support=anchor[i],k=support-1;
      const packed=degrees&&degrees[i]>=3&&flank[i]===3&&normal[i]>.57&&
        !near[i]&&k>=0&&k<g.size;
      const ax=dx[i]=u[i]=(vx[a]+gx)*h,ay=dy[i]=v[i]=(vy[a]+gy)*h;
      // Only a braced contact that still exists can lend its bearing
      // to the next pressure packet. CCD retains the free trajectory.
      const linked=packed&&Y[k]>y+.6*r&&
        (x-X[k])**2+(y-Y[k])**2<=(r+R[k]+.045)**2;
      if(i<base.length){
        base[i]=(linked||normal[i]>.4&&k>=0&&k<g.size&&Y[k]>y&&
          (x-X[k])**2+(y-Y[k])**2<=(r+R[k]+.055)**2)?support:0;
        brace[i]=flank[i];
      }
      if(ay>0&&Math.abs(vy[a])*h<.04&&
         (packed?linked:dense&&support>=0&&quiet[i]&&
          (!support?y+r>=this.h-.015:k<g.size&&this.touches(i,support)))){
        const lower=support?Math.max(0,vy[k]*h):0;
        v[i]=Math.min(ay,lower+(packed?0:.003));
      }
      visited[i]=fresh[i]=hitBody[i]=near[i]=0;cx[i]=cy[i]=0;
      if(child[i])this.release(i);
      wallX[i]=wallY[i]=flank[i]=normal[i]=sides[i]=0;
      anchor[i]=-2147483648;mode[i]=1;
      flow[i]=weight[a]<1?0:1-bond[a];
      im[i]=1/(Math.PI*r**2*weight[a]);
    }
  }
  indexActive(){
    const g=this.s.sand,q=this.q,grid=this.grid,live=this.awakeCount;
    const all=this.top===undefined||live===g.size;
    let top=all?Infinity:this.top,left=all?Infinity:this.minX;
    let right=all?-Infinity:this.maxX,bottom=all?-Infinity:this.bottom;
    const low=grid.levels[0],side=low.side,span=2*side;
    const {x:X,y:Y,r:R}=g,{dx,dy,l,t,h:hi,d,cell}=q;
    for(let n=0;n<live;n++){
      const i=this.awake[n],a=i-1,x=X[a],y=Y[a],ax=dx[i],ay=dy[i];
      const margin=R[a]+pad;
      const x0=l[i]=Math.min(x,x+ax)-margin,x1=hi[i]=Math.max(x,x+ax)+margin;
      const y0=t[i]=Math.min(y,y+ay)-margin,y1=d[i]=Math.max(y,y+ay)+margin;
      top=Math.min(top,y0);bottom=Math.max(bottom,y1);
      left=Math.min(left,x0);right=Math.max(right,x1);
      const c=x1-x0<=side&&y1-y0<=side?
        low.base+Math.max(0,Math.min(low.x,Math.floor((x0+x1)/span)))+
        low.cols*Math.max(0,Math.min(low.y,Math.floor((y0+y1)/span))):grid.cell(q,i);
      if(cell[i]!==c){
        if(cell[i])grid.unlink(q,i);
        grid.insert(q,i,c);
      }
    }
    // Same swept bounds as the grid, including sleeping supports.
    this.top=top;this.minX=left;this.maxX=right;this.bottom=bottom;
  }
  grain(i,j){
    const g=this.s.sand,q=this.q;
    const x=g.x[i-1]-g.x[j-1],y=g.y[i-1]-g.y[j-1],r=g.r[i-1]+g.r[j-1];
    const u=q.dx[i]-q.dx[j],v=q.dy[i]-q.dy[j];
    const d=x*x+y*y,approach=-(x*u+y*v),speed=u*u+v*v;
    // A broad-phase padding overlap is not yet a solver constraint.
    const skin=Math.max(.055,r*.08);
    if(!this.state.near[i]&&!this.state.near[j]&&d>(r+skin)*(r+skin)){
      if(approach<=0||d-2*approach>(r+skin)*(r+skin))return;
    }
    let nx=x,ny=y,len=Math.sqrt(d),gap=len-r;
    if(gap>pad*2||speed>r*r*.04&&gap>0&&approach>gap*len){
      if(approach<=0)return;
      const disc=approach*approach-speed*(d-r*r);
      if(disc<0)return;
      const t=(d-r*r)/(approach+Math.sqrt(disc));
      if(t>1)return;
      nx=x+t*u;ny=y+t*v;len=r;this.casts++;
    }
    if(!len){nx=1;ny=0}else{nx/=len;ny/=len}
    gap=x*nx+y*ny-r;
    // Do not mistake the gravity predictor of a resting neighbour for
    // impact velocity. Use the actual incoming relative normal velocity.
    if(q.sleep[j]){
      const incoming=-(g.vx[i-1]*nx+g.vy[i-1]*ny)*this.dt;
      if(gap<-.09||incoming>.1&&gap<=Math.max(incoming,-u*nx-v*ny))this.awaken(j);
    }
    if(gap<.055){q.mode[i]=2;if(!q.sleep[j])q.mode[j]=2}
    const bed=this.bed;
    if(gap<0&&Math.abs(ny)>.8){
      const upper=ny<0?i:j,lower=ny<0?j:i;
      if(bed.below[upper]===lower&&bed.uid[upper]===q.uid[lower]&&bed.share[upper]>0)
        gap=Math.min(0,gap+bed.share[upper]);
    }
    // A wet bridge resists separation and sliding only at a touching pair.
    // These are equal and opposite impulses, never a second grain solver.
    const bond=Math.min(g.bond[i-1],g.bond[j-1]);
    if(bond&&gap<r*.08&&q.im[i]+q.im[j]>0){
      const pull=Math.min(.09*r,Math.max(0,u*nx+v*ny+Math.max(0,gap)*.24));
      const drag=(v*nx-u*ny)*.26,ratio=bond/(q.im[i]+q.im[j]);
      const fx=(nx*pull-ny*drag)*ratio,fy=(ny*pull+nx*drag)*ratio;
      q.u[i]-=fx*q.im[i];q.v[i]-=fy*q.im[i];
      q.u[j]+=fx*q.im[j];q.v[j]+=fy*q.im[j];
    }
    this.p.add(q,i,j,nx,ny,gap,this.old);
  }
  // Sample the undisturbed bed along three possible take-off corridors.
  // Thickness is occupied depth, not the height of the highest stray grain.
  // A grid bin owns the midpoint of a sweep, so expand by half its side.
  exposure(x,y,r){
    const {grid,q}=this,g=this.s.sand;
    const d=r+this.radius,depth=7*d,width=4*d;
    let left=0,centre=0,right=0;
    for(let a=0;a<=grid.top;a++){
      const z=grid.levels[a];
      if(!z.count)continue;
      const s=z.side,m=s*.5;
      const lo=Math.max(0,Math.floor((x-width-m)/s)),hi=Math.min(z.x,Math.floor((x+width+m)/s));
      const top=Math.max(0,Math.floor((y-depth-m)/s)),bottom=Math.min(z.y,Math.floor((y+m)/s));
      for(let v=bottom;v>=top;v--){
        const start=z.base+v*z.cols;
        for(let cell=start+lo;cell<=start+hi;cell++)for(let j=grid.head[cell];j;j=q.next[j]){
          const h=y-g.y[j-1];
          if(h<=.4*d||h>=depth)continue;
          const dx=g.x[j-1]-x,w=r+g.r[j-1],band=1<<Math.floor(h/d);
          if(Math.abs(dx)<w)centre|=band;
          if(Math.abs(dx+.43*h)<w)left|=band;
          if(Math.abs(dx-.43*h)<w)right|=band;
        }
        const roof=left&centre&right;
        if(roof&(roof>>1)&(roof>>2)&(roof>>3)&(roof>>4))return 0;
      }
    }
    if(this.driver===this.field){
      // A detached spray above a clear opening differs from an
      // almost closed throat. Test connected bands in the old pose.
      const sealed=left&centre&right;
      if(sealed&(sealed>>1))return 0;
      const roof=Math.min(layers(left),layers(centre),layers(right));
      const open=Math.max(0,1-.34*roof);
      return open*open;
    }
    const cover=Math.min(layers(left),layers(centre),layers(right));
    // Smooth rolloff through the upper few layers. This scales only
    // the extra scoop impulse; carried velocity is never attenuated.
    const free=Math.max(0,1-.2*cover);
    return free*free*(3-2*free);
  }
  body(i,j,post){
    const s=this.s,g=s.sand,b=s.rigid,q=this.q,z=this.surface;
    const x=g.x[i-1],y=g.y[i-1],r=g.r[i-1];
    const u=post?q.u[i]+this.state.cx[i]:q.dx[i],v=post?q.v[i]+this.state.cy[i]:q.dy[i];
    this.state.near[i]=1;
    if(!z.cast(s,j,this.trace,x,y,u,v,r)){
      // The rigid sleep solver accepts a narrow positive gap. A ray
      // with zero speed never crosses it. Keep a contact witness in
      // that same skin, without feeding a fictitious collision to CCD.
      if(this.post===2&&b.sleep[j]&&!b.fixed[j]){
        const c=b.cos[j],t=b.sin[j],dx=x-b.x[j],dy=y-b.y[j];
        const gap=z.distance(s,j,c*dx+t*dy,c*dy-t*dx)-r;
        if(gap<=.055&&t*z.nx+c*z.ny>.4){
          const rx=dx-r*(c*z.nx-t*z.ny);
          this.supported.touch[j]|=rx<-.01?1:rx>.01?2:4;
        }
      }
      return;
    }
    if(!post&&g.weight[i-1]===.44)s.game?.compactSnow(i-1,j);
    if(z.y>.4&&post){
      // Losing one side of the supporting span is sufficient to let
      // the island tip, even if a contact remains on the other side.
      this.supported.touch[j]|=z.rx<-.01?1:z.rx>.01?2:4;
    }
    if((!this.dense||j!==this.held)&&this.bed.pathLoad[i]&&(this.bed.base[i]-y<.03||this.bed.rest[i])&&z.y>.48&&
       (b.vy[j]*this.dt>.15*b.halfY[j]||Math.abs(b.vx[j]-b.spin[j]*z.ry)*this.dt<.5)){
      if(!post)return;
      if(q.sleep[i]&&z.depth<.006&&Math.abs(z.depth)<.055)return;
    }
    // A neighbouring, load-bearing hit shortens the *same body's*
    // trajectory. Glancing hits beyond it are speculative until CCD.
    if(!post&&b.vy[j]*this.dt>.15*b.halfY[j]&&z.hit>this.proxy.hit[j]&&z.y>0&&z.y<.48)return;
    if(q.sleep[i]){
      const normal=(b.vx[j]-z.ry*b.spin[j])*z.x+(b.vy[j]+z.rx*b.spin[j])*z.y;
      // Do not wake the floor under a quiescent load for a tangent
      // brush. Loss of a rigid support is tracked separately in watch.
      if(j!==this.held&&z.depth<.025&&normal*this.dt<.002&&
         (Math.abs(b.vx[j])+Math.abs(b.vy[j])+Math.abs(b.spin[j])*b.radius[j])*this.dt<.01)return;
      if(z.depth<.001&&!b.vx[j]&&!b.vy[j]&&!b.spin[j])return;
      this.awaken(i);
    }

    if(post){
      if(this.dense&&this.post===2)this.state.hitBody[i]=j+1;
      let fix=z.depth-u*z.x-v*z.y;
      // The first cast can be occluded by an earlier impact. Resolve
      // glancing impulses against the accepted path, once per rigid sweep.
      if(this.post===2&&z.y>0&&z.y<.48&&z.hit>this.proxy.hit[j]&&fix>0&&this.proxy.dy[j]>.15*b.halfY[j]){
        this.late.add(q,b,i,j,z.x,z.y,z.rx,z.ry,0);
      }
      if((!this.dense||j!==this.held)&&this.bed.pathLoad[i]&&z.y>.8&&this.bed.span[i]){
        const t=(z.depth-(q.u[i]+this.state.cx[i])*z.x)/z.y+y-this.bed.base[i];
        if(t>0){
          this.bed.share[i]=Math.min(slop,t/this.bed.span[i]);
          // A loaded chain deforms along its supported axis. Project
          // only excess compression along the contact normal.
          const elastic=Math.min(Math.max(0,fix),z.y*this.bed.share[i]*this.bed.span[i]);
          this.state.cy[i]+=elastic/z.y;
          fix-=elastic;
        }
      }
      if(fix>=-.012){
        this.state.wallX[i]=z.x;this.state.wallY[i]=z.y;
      }
      if(fix>0){
        if(this.dense&&j===this.held&&this.post===2&&z.y<-.3){
          const dx=b.x[j]-b.px[j]-z.ry*(b.angle[j]-b.pa[j]);
          const dy=b.y[j]-b.py[j]+z.rx*(b.angle[j]-b.pa[j]);
          // A lifted scoop supplies take-off momentum once. A sideways
          // swipe can displace the bed without launching a whole column.
          if(dy<-.12*r&&-dy>.34*Math.abs(dx)){
            const lift=.5*Math.max(0,(dy-v)*z.y)*this.exposure(x,y,r);
            q.u[i]+=lift*z.x;q.v[i]+=lift*z.y;
            this.state.cx[i]-=lift*z.x;this.state.cy[i]-=lift*z.y;
          }
        }
        if(z.x*fix>.1)this.right=true;
        if(z.x*fix<-.1)this.left=true;
        this.state.cx[i]+=z.x*fix;this.state.cy[i]+=z.y*fix;
        if(fix>.001)this.casts++;
      }
      return;
    }
    if(z.hit>0)this.casts++;
    const travel=this.dt*((b.vx[j]-z.ry*b.spin[j])*z.x+(b.vy[j]+z.rx*b.spin[j])*z.y);
    // Speculative gap for a future hit. Existing contacts use the
    // instantaneous surface velocity, including angular momentum.
    const gap=z.hit>0?Math.max(0,travel-z.depth):0;
    this.edges.add(q,b,i,j,z.x,z.y,z.rx,z.ry,gap);
  }
  test(i,j,q){
    if(this.post===4){
      if(q.l[i]>q.h[j]||q.h[i]<q.l[j]||q.t[i]>q.d[j]||q.d[i]<q.t[j])return;
      const g=this.s.sand,r=this.rigid,z=this.surface;
      if(z.cast(this.s,r,this.trace,g.x[j-1],g.y[j-1],q.dx[j],q.dy[j],g.r[j-1]+.055)){
        if(z.y>=.48){
          this.bed.seed(j);
          this.proxy.hit[r]=Math.min(this.proxy.hit[r],z.hit);
        }
        else if(!this.dense&&this.bed.previous[j]&&Math.abs(z.x)>.7)
          this.wave.emit(j,z.x*Math.max(0,z.depth-.055-z.x*q.dx[j]-z.y*q.dy[j]));
      }
      return;
    }
    if(this.post===1){
      const s=this.s;
      if(s.slots.layer[j]!==1)return;
      const row=s.slots.row[j];
      // The accepted trace already displaced this grain. Recasting
      // its start against the same face adds the tool stroke twice.
      if(this.dense&&this.state.hitBody[this.redirect]===row+1)return;
      this.body(this.redirect,row,true);
      return;
    }
    if(this.post===2){
      if(q.l[i]<=q.h[j]&&q.h[i]>=q.l[j]&&q.t[i]<=q.d[j]&&q.d[i]>=q.t[j])this.body(j,this.rigid,true);
      return;
    }

    if(!this.dense&&Boolean(this.bed.seeded[j])!==(this.post===5))return;
    this.checks++;
    if(q.l[i]>q.h[j]||q.h[i]<q.l[j]||q.t[i]>q.d[j]||q.d[i]<q.t[j])return;
    this.candidates++;
    this.body(j,this.rigid,false);
  }
  neighbours(i){
    const q=this.q,grid=this.grid,head=grid.head,next=q.next;
    const x=q.l[i],y=q.t[i],u=q.h[i],v=q.d[i];
    let tests=0,pairs=0;
    for(let level=0;level<=grid.top;level++){
      const z=grid.levels[level];if(!z.count)continue;
      const side=z.side,pad=side*.5+1e-9;
      const l=Math.max(0,Math.min(z.x,Math.floor((x-pad)/side)));
      const r=Math.max(0,Math.min(z.x,Math.floor((u+pad)/side)));
      const t=Math.max(0,Math.min(z.y,Math.floor((y-pad)/side)));
      const d=Math.max(0,Math.min(z.y,Math.floor((v+pad)/side)));
      for(let row=t;row<=d;row++){
        const start=z.base+row*z.cols;
        for(let cell=start+l;cell<=start+r;cell++)for(let j=head[cell];j;j=next[j]){
          if(q.visited[j])continue;
          tests++;
          if(q.l[j]>u||q.h[j]<x||q.t[j]>v||q.d[j]<y)continue;
          pairs++;this.grain(i,j);
        }
      }
    }
    this.checks+=tests;this.candidates+=pairs;
  }
  search(rt){
    const s=this.s,b=s.rigid,g=s.sand,q=this.q,z=this.proxy,e=this.edges;
    this.checks=this.candidates=this.casts=this.nodes=this.p.size=e.size=0;

    this.bed.begin(this);
    const held=this.held=rt.world.solver.held;
    // Amortise the counting grid only under bulk load. A deep bed
    // has more rows than the pair sweeps can span. A moving tool can
    // create that same load even in a shallow pile. Leave sparse rest
    // and isolated pours to the incremental support index.
    const bulk=this.old.size>1.5*g.size&&g.size*this.radius>8*this.w;
    if(this.driver===this.batch){
      if(bulk||this.nearCount&&(held>=0||this.awakeCount>=g.size/8))this.batch.flowing=true;
      else if(this.awakeCount<g.size*(this.batch.hybrid.used ? .045 : .125))this.batch.flowing=false;
    }
    const wasDense=this.dense;
    this.dense=this.driver.eligible(this,held);
    if(!this.dense)this.batch.hybrid.used=this.batch.hybrid.cache.valid=false;
    if(wasDense&&!this.dense){
      for(let a=0;a<this.awakeCount;a++){
        const i=this.awake[a];q.v[i]=q.dy[i];
      }
    }
    if(this.dense){
      this.relax.version=-1;
      z.hit.fill(Infinity,0,b.size);
      if(this.driver.loaded){
        this.post=4;this.queryBodies(b,q,z);
        if(this.bed.count){
          this.bed.prepare(this,this.driver.chains);
          this.driver.backed=this.bed.count;
        }
      }
      this.post=0;
      this.queryBodies(b,q,z);
      return;
    }
    z.hit.fill(Infinity,0,b.size);
    this.post=4;this.wave.begin(this);
    this.queryBodies(b,q,z);
    this.wave.run();
    this.post=0;this.queryBodies(b,q,z);
    // A lower support can wake after its row in the grid has passed.
    // Append it to this same traversal. The first visited end owns the pair.
    const start=this.awakeCount,dense=start>=g.size/3;
    const skip=dense?g.size-start:0;
    for(let k=0;k<this.awakeCount+skip;k++){
      const i=dense&&k<g.size?k+1:this.awake[k-skip];
      if(q.sleep[i]||q.visited[i])continue;
      q.visited[i]=1;
      this.neighbours(i);
      const x=g.x[i-1],y=g.y[i-1],r=g.r[i-1];
      if(q.l[i]<0)e.add(q,b,i,-1,1,0,0,0,x-r);
      if(q.h[i]>this.w)e.add(q,b,i,-1,-1,0,0,0,this.w-r-x);
      if(q.t[i]<0)e.add(q,b,i,-1,0,1,0,0,y-r);
      if(q.d[i]>this.h)e.add(q,b,i,-1,0,-1,0,0,this.h-r-y);
    }
    if(this.bed.count){
      this.bed.prepare(this);
      this.post=5;this.queryBodies(b,q,z);
    }
  }
  queryBodies(b,q,z){
    for(let n=0;n<this.nearCount;n++){
      const j=this.rigid=z.candidates[n];
      if(this.dense&&this.post===4&&(j===this.held||b.fixed[j]||b.sleep[j]))continue;
      q.l[0]=z.l[j];q.h[0]=z.h[j];q.t[0]=z.t[j];q.d[0]=z.d[j];
      this.grid.query(0,q,this);
    }
  }
  // Shock propagation along load-bearing edges. Bin by height instead
  // of sorting the pile. Sweep from floor to surface after symmetric
  // pressure iterations so a tall column cannot collapse in one tick.
  propagate(g){
    const q=this.q,c=this.p,z=this.state,rows=this.rows;
    const build=!this.bed.ready;
    if(build)rows.fill(0);
    z.up.fill(0,0,g.size+1);
    // Each lower endpoint needs just one bin, even for a sleeping
    // support. Bed.prepare already has them when there is a rigid load.
    for(let k=1;k<=c.size;k++){
      const y=c.y[k];if(Math.abs(y)<.48)continue;
      const i=y>0?c.i[k]:c.j[k],upper=y>0?c.j[k]:c.i[k];
      if(q.sleep[upper]||this.bed.pathLoad[upper])continue;
      if(build&&!z.up[i]){
        const row=Math.floor(g.y[i-1]);
        z.link[i]=rows[row];rows[row]=i;
      }
      c.above[k]=z.up[i];z.up[i]=k;
    }
    for(let row=rows.length-1;row>=0;row--){
      for(let i=rows[row];i;i=z.link[i]){
        for(let k=z.up[i];k;k=c.above[k]){
          const sign=c.i[k]===i?1:-1,j=sign>0?c.j[k]:c.i[k];
          if(q.sleep[j])continue;
          const nx=sign*c.x[k],ny=sign*c.y[k];
          const du=q.u[j]-q.u[i],dv=q.v[j]-q.v[i];
          const error=du*nx+dv*ny-c.gap[k];
          // This pass supports the bed against gravity. The two-way
          // velocity solve already exchanged impact momentum. Copying
          // an upward velocity into every row creates energy.
          if(error<=.0001||dv<=0||q.v[j]<=0)continue;
          const stop=Math.min(error/ny,dv,q.v[j]);
          q.v[j]-=stop;
          const drag=stop*(.62-.58*Math.min(q.flow[i],q.flow[j]));
          const shear=Math.min(drag,Math.max(-drag,du));
          q.u[j]-=shear;
        }
      }
    }
  }
  solve(rt,h){
    const s=this.s,b=s.rigid,q=this.q,c=this.p,e=this.edges;
    if(this.dense){
      this.slopes.begin(this);
      if(e.size){
        // Give the tool its normal reaction, but let the swept surface
        // move the grains. Do not also launch them at the speed of a
        // horizontal stroke. Preserve incoming blast and throw velocity.
        e.project(q,b,h);
        if(rt.frame.detail)rt.frame.grainIterations++;
        for(let k=0;k<e.size;k++){
          const i=e.i[k],j=e.j[k];
          if(e.n[k]>0){
            if(rt.frame.detail)rt.frame.sandBody++;
            if(b.sleep[j]&&!b.fixed[j])wake(s,b.slot[j]);
          }
          // Unheld bodies and fragments keep the equal and opposite
          // momentum applied by Boundaries, including angular leverage.
          if(j!==this.held||b.fixed[j])continue;
          const nx=e.x[k],ny=e.y[k];
          const closing=Math.min(0,nx*q.dx[i]+ny*q.dy[i]);
          q.u[i]=q.dx[i]-closing*nx;
          q.v[i]=q.dy[i]-closing*ny;
        }
      }
      if(this.bed.ready)this.bed.walk(false);
      return;
    }
    c.warm(q);
    for(let pass=0;pass<10&&(c.size||e.size);pass++){
      if(rt.frame.detail)rt.frame.grainIterations++;
      const residual=Math.max(c.project(q,pass&1),e.project(q,b,h));
      if(residual<.001)break;
    }
    if(this.bed.ready)this.bed.walk(false);else this.bed.share.fill(0);
    if(this.bed.count<s.sand.size&&c.size)this.propagate(s.sand);
    const z=this.state;
    this.slopes.begin(this);
    for(let k=1;k<=c.size;k++){
      const y=c.y[k];
      if(c.gap[k]>.022)continue;
      if(Math.abs(c.x[k])>.42){
        z.flank[c.i[k]]|=c.x[k]<0?1:2;
        z.flank[c.j[k]]|=c.x[k]<0?2:1;
      }
      if(Math.abs(y)<.33){
        z.sides[c.i[k]]|=c.x[k]<0?1:2;
        z.sides[c.j[k]]|=c.x[k]<0?2:1;
        continue;
      }
      const i=y<0?c.i[k]:c.j[k],j=y<0?c.j[k]:c.i[k];
      const x=y<0?c.x[k]:-c.x[k];
      if(!q.sleep[i]){
        if(Math.abs(y)>z.normal[i]){
          z.anchor[i]=j;z.normal[i]=Math.abs(y);
        }
        z.sides[i]|=x<-.01?1:x>.01?2:3;
      }
      if(q.sleep[j])this.slopes.sample(j);
    }
    for(let k=0;k<e.size;k++){
      const j=e.j[k],i=e.i[k];
      if(j>=0){
        if(e.n[k]>0){
          if(rt.frame.detail)rt.frame.sandBody++;
          if(b.sleep[j])wake(s,b.slot[j]);
        }
        if(e.y[k]<-.33&&(b.sleep[j]||b.fixed[j]))this.state.anchor[i]=-b.slot[j];
      }else if(e.y[k]===-1)this.state.anchor[i]=0;
    }
  }
  constrain(b,plan,c){if(!this.dense||this.bed.ready)this.bed.constrain(b,plan,c)}
  recheck(rt,i){
    const g=this.s.sand,q=this.q,r=g.r[i-1],x=g.x[i-1],y=g.y[i-1];
    const u=q.u[i]+this.state.cx[i],v=q.v[i]+this.state.cy[i];
    q.l[0]=Math.min(x,x+u)-r;q.h[0]=Math.max(x,x+u)+r;
    q.t[0]=Math.min(y,y+v)-r;q.d[0]=Math.max(y,y+v)+r;
    this.state.wallX[i]=this.state.wallY[i]=0;
    const tree=rt.index.tree,root=tree.root;
    if(!root||tree.h[root]<q.l[0]||tree.l[root]>q.h[0]||
       tree.d[root]<q.t[0]||tree.t[root]>q.d[0])return;
    this.redirect=i;tree.query(0,q,this);
  }
  sleepOn(i,k){
    const s=this.s,b=s.rigid,g=s.sand,q=this.q,a=i-1;
    const {sleep,mode,u:U,v:V}=q,{vx,vy}=g;
    if(this.batch.hybrid.used){
      const cache=this.batch.hybrid.cache;
      if(cache.valid)cache.pending[cache.waiting++]=i;
      this.batch.hybrid.meta.travelX[i]=this.batch.hybrid.meta.travelY[i]=0;
    }
    if(this.driver===this.field)this.driver.park(i,g);
    this.attach(i,k);
    if(k>0){this.state.baseX[i]=g.x[k-1];this.state.baseY[i]=g.y[k-1]}
    if(k<0){
      const j=s.slots.row[-k];this.state.rev[i]=b.revision[j];
      this.state.baseX[i]=b.x[j];this.state.baseY[i]=b.y[j];this.state.angle[i]=b.angle[j];
    }
    sleep[i]=1;mode[i]=q.visited[i]=q.head[i]=q.fresh[i]=0;q.im[i]=vx[a]=vy[a]=U[i]=V[i]=q.dx[i]=q.dy[i]=0;
  }
  commitGrains(rt,h){
    const s=this.s,g=s.sand,b=s.rigid,q=this.q,tree=rt.index.tree;
    let active=0;
    const state=this.state,{cx,cy,near,anchor}=state;
    const {x:X,y:Y,r:R,vx,vy}=g,{u:U,v:V,sleep,l:L,t:T,h:H,d:D}=q;
    const {quiet,sides,normal,flank,refX,refY}=state,{flow,mode}=q;
    const {w:width,h:height,dense,gravity,slopes}=this,loads=this.bed.pathLoad;
    const detail=rt.frame.detail,incremental=this.relax.version===this.version;
    const sparse=this.awakeCount<g.size/3;
    const meta=dense&&this.batch.hybrid.used?this.batch.hybrid.meta:null;
    for(let k0=0;k0<(sparse?this.awakeCount:g.size);k0++){
      const i=sparse?this.awake[k0]:k0+1;
      if(sleep[i])continue;
      const a=i-1,r=R[a],x=X[a],y=Y[a];
      // Renderer invalidation uses GrainPort, this layer is diagnostic.
      if(detail)rt.index.dirty.box(L[i],T[i],H[i],D[i],2);
      // A neighbouring grain may redirect the path outside its original
      // sweep. Only those paths (or near-surface paths) revisit rigid BVH.
      if(!dense&&!loads[i]&&tree.root&&(Math.abs(U[i]+cx[i]-q.dx[i])>pad||Math.abs(V[i]+cy[i]-q.dy[i])>pad)){
        this.recheck(rt,i);
      }
      const xx=x+U[i]+cx[i],yy=y+V[i]+cy[i];
      X[a]=Math.max(r,Math.min(width-r,xx));Y[a]=Math.max(r,Math.min(height-r,yy));
      if(xx<r&&U[i]<0||xx>width-r&&U[i]>0)U[i]=0;
      if(yy<r&&V[i]<0||yy>height-r&&V[i]>0)V[i]=0;
      if(incremental)this.relax.move(i,X[a],Y[a]);
      vx[a]=U[i]/h;vy[a]=V[i]/h;
      if(loads[i]||near[i])mode[i]=3;
      // Environmental queries use the same persistent sweep grid. A late
      // correction outside its skin must be published before water and heat.
      if(X[a]<L[i]+r||X[a]>H[i]-r||Y[a]<T[i]+r||Y[a]>D[i]-r){
        L[i]=X[a]-r-pad;H[i]=X[a]+r+pad;
        T[i]=Y[a]-r-pad;D[i]=Y[a]+r+pad;
        this.top=Math.min(this.top,T[i]);this.bottom=Math.max(this.bottom,D[i]);
        this.minX=Math.min(this.minX,L[i]);this.maxX=Math.max(this.maxX,H[i]);
        const cell=this.grid.cell(q,i);
        if(cell!==q.cell[i]){this.grid.unlink(q,i);this.grid.insert(q,i,cell)}
      }
      const k=anchor[i];
      const dx=X[a]-x,dy=Y[a]-y;
      if(meta){
        meta.travelX[i]=dx;meta.travelY[i]=dy;
        meta.history[i]=k>0&&k===meta.parent[i]?Math.min(3,meta.history[i]+1):0;
        meta.parent[i]=k>0?k:0;
      }
      const seated=k!==-2147483648&&(k<=0||sides[i]===3||
        normal[i]>=.36+.49*flow[i]||X[a]<=r+.01||X[a]>=width-r-.01);
      if(k!==-2147483648)slopes.sample(i);
      const bank=X[a]<r*1.3?1:X[a]>width-r*1.3?-1:0;
      // An isolated stack of discs cannot balance on a line. Test
      // both flanks, not just strips wide enough for a slope fit.
      const ledge=normal[i]>.95&&(bank?!(flank[i]&(bank>0?1:2)):!flank[i]);
      // A tangential impulse on a tilted bearing needs an open downhill
      // side. Otherwise the two flanks absorb it and keep resetting quiet.
      const rolling=(ledge||!seated)&&k>0&&flow[i]&&quiet[i]>3&&!near[i]&&gravity>0;
      const room=!rolling||dense&&this.driver.compressed?0:(!flank[i]||!seated)?this.rest.rim(this,i):flank[i];
      const blocked=rolling&&(room&(X[a]<X[k-1]?1:2));
      if(rolling&&!blocked){
        // Roll from a lone, inclined support. Keep the actual descent
        // in the swept solve and leave incoming kinetic energy intact.
        const offset=X[a]-g.x[k-1];
        const away=bank||Math.sign(offset)||(q.uid[i]%2?1:-1);
        const slope=ledge?away*3:offset/(r+g.r[k-1]);
        vx[a]+=slope*flow[i]*gravity*h*.36;
        quiet[i]=0;
      }
      // A rolling displacement budget excludes slow creep even if every
      // individual step looks quiet. Only a real settled contact may sleep.
      if(dx*dx+dy*dy>.009||U[i]**2+V[i]**2>.0144){
        quiet[i]=0;
      }else{
        if(!quiet[i]||(X[a]-refX[i])**2+(Y[a]-refY[i])**2>.035){
          refX[i]=X[a];refY[i]=Y[a];quiet[i]=0;
        }
        quiet[i]++;
      }
      if(seated&&quiet[i]>=12&&(k>0?q.sleep[k]&&this.touches(i,k):k<0||Y[a]>=height-r-.01)){
        this.sleepOn(i,k);
      }else active++;
    }

    return active;
  }
  finish(rt,h){
    const s=this.s,g=s.sand,b=s.rigid,q=this.q,tree=rt.index.tree;
    let active=0;if(this.bed.ready)this.bed.transmit();
    // Visit actual rigid paths, including bodies redirected by a late
    // island merge. Then propagate residual displacement through the pile.
    const z=rt.index.sweep;
    const sup=this.supported;
    sup.reserve(b.size);sup.touch.fill(0,0,b.size);
    // A pressure row can put a free body to sleep on the same step
    // that the final split projection opens its last supporting gap.
    if(this.bed.ready&&b.active<b.size){
      const c=rt.world.solver.current;
      for(let k=0;k<c.size;k++){
        if(!c.grain[k])continue;
        const j=c.i[k];
        if(b.sleep[j]&&!sup.previous[j]&&c.y[k]>=.48){
          sup.revision[j]=b.revision[j];
        }
      }
    }
    this.late.size=0;this.post=2;this.left=this.right=false;
    for(let j=0;j<b.size;j++){
      const k=b.slot[j];if(z.oldD[k]<this.top||z.oldT[k]>this.bottom||z.oldH[k]<this.minX||z.oldL[k]>this.maxX)continue;
      this.rigid=j;
      q.l[0]=z.oldL[k];q.h[0]=z.oldH[k];q.t[0]=z.oldT[k];q.d[0]=z.oldD[k];
      this.grid.query(0,q,this);
    }
    if(this.late.size){
      const late=this.late;
      // Preserve split positions while returning kinetic impulses.
      for(let k=0;k<late.size;k++){
        const i=late.i[k];
        if(this.state.near[i]===2)continue;
        this.state.near[i]=2;
        this.state.cx[i]+=q.u[i];this.state.cy[i]+=q.v[i];
      }
      late.project(q,b,h);
      for(let k=0;k<late.size;k++){
        const i=late.i[k];
        if(this.state.near[i]===2){
          this.state.near[i]=1;
          this.state.cx[i]-=q.u[i];this.state.cy[i]-=q.v[i];
        }
        if(late.n[k]){if(rt.frame.detail)rt.frame.sandBody++;if(b.sleep[late.j[k]])wake(s,b.slot[late.j[k]])}
      }
    }
    if(this.bed.ready)this.bed.compact();
    this.post=1;
    if(!this.dense&&this.right)this.relax.lateral(this,1);
    if(!this.dense&&this.left)this.relax.lateral(this,-1);
    // Resolve redirected paths before the final grain pass. A second
    // projection at commit would move a particle behind its neighbours.
    if(this.dense&&this.driver.multi&&tree.root){
      // Redirects caused by other surfaces belong BEFORE the pressure
      // solve. Afterwards a routed path is not a straight CCD segment.
      const state=this.state;
      for(let k=0;k<this.awakeCount;k++){
        const i=this.awake[k];
        if(Math.abs(q.u[i]+state.cx[i]-q.dx[i])>pad||Math.abs(q.v[i]+state.cy[i]-q.dy[i])>pad)
          this.recheck(rt,i);
      }
    }
    if(!this.dense&&this.bed.count&&tree.root){
      for(let k=0;k<this.awakeCount;k++){
        const i=this.awake[k];
        if(this.bed.pathLoad[i]&&(Math.abs(q.u[i]+this.state.cx[i]-q.dx[i])>pad||Math.abs(q.v[i]+this.state.cy[i]-q.dy[i])>pad))
          this.recheck(rt,i);
      }
    }
    const splitStart=rt.frame.detail?rt.time():0;
    this.relax.passes=0;
    if(this.dense)this.driver.solve(this,rt);
    else if(this.awakeCount&&(this.p.size||this.edges.size||this.late.size||this.left||this.right||this.nearCount))this.relax.split(this,rt);
    if(rt.frame.detail)rt.frame.relaxMs=rt.time()-splitStart-(this.dense?this.driver.findMs:0);
    active=this.commitGrains(rt,h);
    for(let i=0;i<b.size;i++){
      if(sup.revision[i]&&sup.revision[i]===b.revision[i]&&b.sleep[i]&&
         (!sup.touch[i]||sup.previous[i]&~sup.touch[i]))wake(s,b.slot[i]);
      sup.previous[i]=sup.touch[i];
      sup.revision[i]=sup.touch[i]?b.revision[i]:0;
    }
    this.active=active;
    this.slopes.release(this);
    this.rest.settle(this);
    const tmp=q.head;q.head=q.fresh;q.fresh=tmp;
    const p=this.old;this.old=this.p;this.p=p;
    if(rt.frame.detail)rt.frame.grainWakes=this.wakes;
    this.driver.work=this.awakeCount;
    this.completed++;this.lastWakes=this.wakes;this.wakes=0;s.version++;
  }
  // First predict unconstrained rigid motion. Return sand impulses before
  // rigid CCD starts, so pressure affects the body in this same tick.
  selectSolver(){
    const next=globalThis.sandStrategy==='sand3'?(this.field??=new Sand3()):this.batch;
    if(next===this.driver)return;
    // A switch keeps particle handles, velocities, local material data
    // and bearing links. Only the derived neighbourhoods are solver-specific.
    this.field?.invalidate();
    this.batch.hybrid.reset();this.batch.bulk.reset();
    next.points.degree.fill(0);this.batch.flowing=false;
    this.old.size=this.p.size=0;this.relax.version=-1;
    this.dense=false;
    this.driver=next;
  }
  prepare(rt,h){
    const f=rt.frame,s=this.s=rt.store,start=(f.detail?rt.time():0);this.dt=h;this.gravity=rt.world.gravity;
    if(this.version===-1||s.grainIndex!==this)this.restart(s);
    else if(s.grainVersion!==this.version)this.extend(s);
    this.selectSolver();
    const b=s.rigid,z=this.proxy,p=this.trace;
    p.begin(b);z.reserve(b.size);p.reserve(b.size+1);
    for(let i=0;i<b.size;i++){
      const k=i+1;
      // Reuse a stationary prediction only for the same unchanged pose.
      // The three sand passes share the same conservative query list.
      if(b.sleep[i]&&z.stationary[i]===b.revision[i]&&
         b.x[i]===z.x[i]&&b.y[i]===z.y[i]&&b.angle[i]===z.a[i])continue;
      z.stationary[i]=b.sleep[i]?b.revision[i]:0;
      p.next[k]=0;p.body.first[i]=k;p.t[k]=0;p.h[k]=1;
      const x=p.x[k]=z.x[i]=b.x[i],y=p.y[k]=z.y[i]=b.y[i],a=p.a[k]=z.a[i]=b.angle[i];
      z.c[i]=b.cos[i];z.s[i]=b.sin[i];
      b.x[i]+=p.dx[k]=b.vx[i]*h;b.y[i]+=z.dy[i]=p.dy[k]=b.vy[i]*h;b.angle[i]+=p.da[k]=b.spin[i]*h;
      b.cos[i]=Math.cos(b.angle[i]);b.sin[i]=Math.sin(b.angle[i]);
      bounds(z,i,b,i,x,y,a);
    }
    this.predict(rt,h);
    this.nearCount=0;
    for(let j=0;j<b.size;j++)if(z.d[j]>=this.top&&z.t[j]<=this.bottom&&z.l[j]<=this.maxX&&z.h[j]>=this.minX)z.candidates[this.nearCount++]=j;
    const a=(f.detail?rt.time():0);this.search(rt);
    for(let i=0;i<b.size;i++){
      b.x[i]=z.x[i];b.y[i]=z.y[i];b.angle[i]=z.a[i];b.cos[i]=z.c[i];b.sin[i]=z.s[i];
    }
    const mid=(f.detail?rt.time():0);this.solve(rt,h);
    const end=(f.detail?rt.time():0);
    f.grains+=end-start;f.sandSearch+=mid-start;f.sandSolve+=end-mid;
    f.sandIndex+=a-start;
  }
  step(rt,h){
    const f=rt.frame,start=(f.detail?rt.time():0),marks=rt.index.dirty.size;
    this.finish(rt,h);
    f.chunks+=rt.index.dirty.size-marks;
    const delta=(f.detail?rt.time():0)-start;
    const find=f.detail&&this.dense?this.driver.findMs:0;
    f.grains+=delta;f.sandSearch+=find;f.sandSolve+=delta-find;f.sandCCD+=this.casts;
    f.checks+=this.checks;f.candidates+=this.candidates;f.nodes+=this.nodes;
    f.sandActive=this.active;rt.active+=this.active;
    if(rt.level===0)return;
    if(this.dense)rt.contacts+=this.driver.count;
    for(let k=1;k<=this.old.size;k++)if(this.old.n[k]>0)rt.contacts++;
    for(let k=0;k<this.edges.size;k++)if(this.edges.n[k]>0)rt.contacts++;

  }
}
