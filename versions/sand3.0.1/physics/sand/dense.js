import {Kernel} from './kernel.js';
import {Packets} from './packets.js';
import {Bulk} from './bulk.js';
import {Hybrid} from './hybrid.js';
import {BOX,Columns} from '../core/store.js';
import {Bearings} from './bearings.js';
import {Obstacles} from './obstacles.js';
import {Outlets} from './outlets.js';
const U=Uint32Array,F=Float64Array;

// Shared position solver for mixed grains. Keep the
// persistent swept index for interactions outside this position solve.
export class Batch {
  constructor(packets=new Packets()){
    this.kernel=new Kernel();this.native=false;
    this.hybrid=new Hybrid();this.legacy=new Bulk();this.packets=packets;this.bulk=this.packets;
    this.points=new Columns({x:F,y:F,px:F,py:F,degree:U,base:U,brace:Uint8Array,rim:U,braced:Uint8Array,ids:U,site:U});
    this.cells=new Columns({start:U,end:U});
    this.pairs=new Columns({i:U,j:U,span:F,dist:F,blend:Float32Array,ratio:Float32Array});
    this.stencil=new Columns({a:U,b:U,ox:F,oy:F,tx:F,ty:F,mu:F});
    this.bridges=new Columns({pair:U,strength:Float32Array});
    this.obstacles=new Obstacles();this.chains=new Bearings();
    this.previousW=this.previousN=this.previousSize=this.work=0;
    this.rimCount=-1;this.collective=false;
    this.reason='';this.special=this.backed=this.bridged=0;
    this.flow=new Outlets();this.flowing=false;
    this.routes=this.tests=this.count=0;
  }
  get bytes(){return this.stencil.bytes+this.packets.bytes+this.legacy.bytes+this.hybrid.bytes+this.chains.bytes+this.obstacles.bytes+this.bridges.bytes+this.points.bytes+this.cells.bytes+this.pairs.bytes+this.flow.bytes}
  eligible(e,held){
    const b=e.s.rigid;
    this.routes=this.tests=this.count=this.special=this.backed=this.bridged=0;
    this.bulk=this.hybrid.choice==='auto'?this.packets:this.legacy;
    this.bulk.reset();
    this.tool=held;
    this.multi=b.size>(held>=0?1:0)||held>=0&&!!b.geometry[held];
    this.loaded=false;
    // The unilateral load graph is oriented with gravity. The coupled
    // solver still owns sideways and inverted gravity and sparse trickles.
    this.reason=e.s.gravityX||e.gravity<=0?'gravity':!this.flowing?'sparse':'';
    if(this.reason)return false;
    for(let n=0;n<e.nearCount;n++){
      const j=e.proxy.candidates[n];
      if(j!==held&&!b.fixed[j]&&!b.sleep[j])this.loaded=true;
    }
    return true;
  }

  // Compute material coefficients once, only on incident pairs. Wet
  // adhesion is unilateral on separation, never a fourfold spring.
  material(e,k,i,j,d,span){
    const {weight,bond}=e.s.sand,p=this.pairs;
    const a=weight[i-1],b=weight[j-1];
    p.blend[k]=1-Math.min(e.q.flow[i],e.q.flow[j]);
    p.ratio[k]=b/(a+b);
    const strength=Math.min(bond[i-1],bond[j-1]);
    if(strength&&d<(1.08*span)**2){
      const t=this.bridged++,list=this.bridges;
      if(t>=list.capacity)list.reserve(t+1);
      list.pair[t]=k;list.strength[t]=strength;
    }
  }
  bind(e){
    const {x,y,px,py}=this.points,q=e.q,r=e.s.sand.r;
    for(let n=0;n<this.bridged;n++){
      const k=this.bridges.pair[n],i=this.pairs.i[k],j=this.pairs.j[k];
      const dx=x[i]-x[j],dy=y[i]-y[j],d=Math.sqrt(dx*dx+dy*dy);
      const span=r[i-1]+r[j-1],w=q.im[i]+q.im[j];
      if(!w||d<1e-8||d>1.08*span)continue;
      const nx=dx/d,ny=dy/d,u=dx-px[i]+px[j],v=dy-py[i]+py[j];
      const pull=Math.min(.09*span,Math.max(0,u*nx+v*ny+Math.max(0,d-span)*.24));
      const drag=.26*(v*nx-u*ny),scale=this.bridges.strength[n]/w;
      const fx=(nx*pull-ny*drag)*scale,fy=(ny*pull+nx*drag)*scale;
      x[i]-=fx*q.im[i];y[i]-=fy*q.im[i];
      x[j]+=fx*q.im[j];y[j]+=fy*q.im[j];
    }
  }
  // Count, prefix and scatter once. The four alternating sweeps share
  // one contiguous pair stream and use current positions, not stale normals.
  gather(e){
    const {x,y,degree,ids,site,px,py,braced}=this.points;
    const g=e.s.sand,n=g.size,q=e.q;
    const pitch=e.radius*2.46,inv=1/pitch,W=3+Math.ceil(e.w*inv);
    const N=W*(3+Math.ceil(e.h*inv));

    const {start,end}=this.cells;
    const bed=e.bed;
    let unchanged=this.previousW===W&&this.previousN===N&&this.previousSize===n;
    degree.fill(0,0,n+1);
    const local=this.hybrid.used&&this.hybrid.local;

    if(this.native)this.kernel.delta(this.points,q,n);
    else for(let i=1;i<=n;i++){px[i]=x[i]-q.u[i];py[i]=y[i]-q.v[i]}
    if(!local)for(let i=1;i<=n;i++){
      const k=1+Math.floor(x[i]*inv)+(1+Math.floor(y[i]*inv))*W;
      if(site[i]!==k){unchanged=false;site[i]=k}
    }
    // Only the graph reached from an unheld body needs anchored
    // friction. Its membership is constant across the four passes.
    if(this.backed){
      braced.fill(0,0,n+1);
      for(let a=0;a<bed.count;a++){
        const i=bed.queue[a];
        if(!bed.foot[i])continue;
        braced[i]=1;
        if(Math.abs(x[i]-g.x[i-1])+Math.abs(y[i]-g.y[i-1])<.25*g.r[i-1]){
          px[i]=g.x[i-1];py[i]=g.y[i-1];
        }
      }
    }
    if(local){
      this.previousSize=0;
      const cache=this.hybrid.cache;
      cache.prepare(e,this.points);cache.gather(e,this);
      return;
    }
    // The scatter order depends only on cell membership, not on
    // velocity, moisture, rest flags or geometry revisions.
    if(!unchanged){
      this.previousW=W;this.previousN=N;this.previousSize=n;
      end.fill(0,0,N);
      for(let i=1;i<=n;i++)end[site[i]]++;
      let offset=0;
      for(let k=0;k<N;k++){
        const size=end[k];start[k]=end[k]=offset;offset+=size;
      }
      for(let i=1;i<=n;i++)ids[end[site[i]]++]=i;
    }
    this.scan(e,W);
  }
  runs(ids,core,skip,degree,n){
    let last=0;
    for(let l=n-1;l>=0;l--){
      const id=ids[l],k=core[id];
      skip[l]=k===last&&k?skip[l+1]:l+1;
      if(k)degree[id]=3;
      last=k;
    }
  }
  scan(e,W){
    const {x,y,degree,ids,site}=this.points;
    const {start,end}=this.cells,g=e.s.sand,n=g.size,q=e.q;
    const pairs=this.pairs;
    const cell=this.bulk===this.legacy&&this.bulk.carried?this.bulk.members.cell:null;
    const core=this.bulk===this.packets&&this.bulk.carried?this.packets.rows.group:null;
    // A skip entry is the end of a same-region run in spatial order.
    // The half stencil clips it before accessing any individual poses.
    const {skip,load}=this.packets.rows;
    const {sleep,flow}=q,{weight,bond,r:R}=g;
    const padding=.46*e.radius;
    let excluded=0;
    if(core)this.runs(ids,core,skip,degree,n);
    if(this.native&&this.kernel.scan(this,e,W,core))return;
    let count=0,checks=0;
    const residual=this.legacy.skin;
    if(cell)residual.reserve(n*3);
    let internal=0;
    // Previous row and the prefix of this row form the half stencil.
    // Neighbours reached from both ends used to cost two list walks.
    for(let index=0;index<n;index++){
      const i=ids[index],c=site[i],a=x[i],b=y[i],r=R[i-1];
      const owner=core?core[i]:0;
      const packet=cell&&cell[i]&&(!this.special||!bond[i-1]);
      for(let band=0;band<2;band++){
        const stop=band?index:end[c-W+1];
        for(let l=band?start[c-1]:start[c-W-1];l<stop;l++){
          const j=ids[l];
          if(owner&&core[j]===owner){
            const next=Math.min(skip[l],stop);
            excluded+=next-l;
            l=next-1;continue;
          }
          if(sleep[i]&&sleep[j])continue;
          checks++;
          const dx=a-x[j],dy=b-y[j],d=dx*dx+dy*dy,rr=r+R[j-1];
          if(d>(rr+padding)**2)continue;
          if(d<(rr+.055)**2){
            degree[i]++;degree[j]++;
            if(sleep[i]||sleep[j])this.wakeAtContact(e,i,j,dx,dy,rr);
          }
          if(packet&&cell[j]&&(!this.special||!bond[j-1])&&
              d>=(rr-((cell[i]|cell[j])===1 ? .014 : .065))**2){
            // Volume and friction already travelled through the field.
            // Retain a geometric support witness, never a hanging grain.
            if((cell[i]|cell[j])===1){
              if(d<(rr+.055)**2)this.chord(e,i,j,dx,dy,rr);
              this.bulk.internal++;
              continue;
            }
            if(internal>=residual.capacity)residual.reserve(internal+1);
            residual.i[internal]=i;residual.j[internal++]=j;
            continue;
          }
          if(count>=pairs.capacity)pairs.reserve(count+1);
          if(core&&(owner||core[j])){
            const a=load[i]*weight[j-1],b=load[j]*weight[i-1];
            pairs.ratio[count]=a/(a+b);pairs.blend[count]=1-Math.min(flow[i],flow[j]);
          }else if(this.special){
            if(weight[i-1]!==1||weight[j-1]!==1||bond[i-1]||bond[j-1])this.material(e,count,i,j,d,rr);
            else pairs.ratio[count]=0;
          }
          else if(core)pairs.ratio[count]=0;
          pairs.span[count]=rr;pairs.i[count]=i;pairs.j[count++]=j;
        }
      }
    }
    this.bulk.excluded=excluded;
    this.bulk.internal+=internal;this.bulk.residual=internal;
    this.count=count;e.checks+=checks;e.candidates+=count;
  }
  // List owner insertion. The direct grid inlines this operation on the
  // bulk path and keeps the count in a register across the two spans.
  contact(e,i,j,dx,dy,d,rr){
    const {degree}=this.points,q=e.q,g=e.s.sand,pairs=this.pairs;
    const count=this.count++;
    if(d<(rr+.055)**2){
      degree[i]++;degree[j]++;
      if(q.sleep[i]||q.sleep[j])this.wakeAtContact(e,i,j,dx,dy,rr);
    }
    if(count>=pairs.capacity)pairs.reserve(count+1);
    if(this.special){
      if(g.weight[i-1]!==1||g.weight[j-1]!==1||g.bond[i-1]||g.bond[j-1])this.material(e,count,i,j,d,rr);
      else pairs.ratio[count]=0;
    }
    pairs.span[count]=rr;pairs.i[count]=i;pairs.j[count]=j;
  }
  wakeAtContact(e,i,j,dx,dy,rr){
    const q=e.q,g=e.s.sand;
    // A free-fall predictor can travel farther than the wake
    // skin in a single tick. Test actual overlap, normal speed
    // and imposed displacement, excluding predicted gravity.
    const u=g.x[i-1]-g.x[j-1],v=g.y[i-1]-g.y[j-1];
    const closing=-e.dt*(u*(g.vx[i-1]-g.vx[j-1])+v*(g.vy[i-1]-g.vy[j-1]));
    const push=(u-dx)*u+(v-dy)*v;
    const live=q.sleep[i]?j:i;
    const predicted=Math.max(0,Math.min(e.gravity*e.dt*e.dt,
      q.v[live]-g.vy[live-1]*e.dt));
    const gravity=v*(q.sleep[i]?1:-1)*predicted;
    if(u*u+v*v<(rr-.12)**2||closing>.18*rr||push-gravity>.12*rr){
      e.awaken(q.sleep[i]?i:j);
    }
  }
  // Keep the pressure path branch-free in the repeated sweeps. A row
  // addresses two translations and stores the original surface levers.
  prepare(){
    const t=this.stencil;
    t.reserve(this.count);
    const {a,b,ox,oy,tx,ty,mu}=t;
    const {i:I,j:J,ratio,blend}=this.pairs;
    const {rep,dx,dy}=this.packets.rows;
    const {degree,braced,px,py}=this.points;
    const loaded=this.backed;
    for(let k=0;k<this.count;k++){
      const i=I[k],j=J[k];
      a[k]=rep[i];b[k]=rep[j];
      ox[k]=dx[i]-dx[j];oy[k]=dy[i]-dy[j];
      tx[k]=px[i]-px[j];ty[k]=py[i]-py[j];
      const dry=loaded&&(braced[i]|braced[j]) ? .64 : degree[i]<3||degree[j]<3 ? .145 : .26;
      mu[k]=ratio[k]?dry+(.62-dry)*blend[k]:dry;
    }
  }
  pressure(e,pass){
    const {x,y}=this.points;
    const {a,b,ox,oy,tx,ty,mu}=this.stencil;
    const {span,ratio,i:I}=this.pairs,sleep=e.q.sleep;
    const dir=pass&1?-1:1,stop=dir>0?this.count:-1;
    let active=0;
    for(let k=dir>0?0:this.count-1;k!==stop;k+=dir){
      const i=a[k],j=b[k],r=span[k];
      let dx=x[i]-x[j]+ox[k],dy=y[i]-y[j]+oy[k];
      const d2=dx*dx+dy*dy;
      if(d2>=r*r)continue;
      const d=Math.sqrt(d2);
      if(d<1e-8){dx=I[k]&1?1:-1;dy=0}else{dx/=d;dy/=d}
      const depth=r-d,limit=depth*mu[k];
      const f=Math.max(-limit,Math.min(limit,dy*tx[k]-dx*ty[k]));
      const u=dx*depth+dy*f,v=dy*depth-dx*f;
      const s=.5-.22*dy,m=ratio[k];
      const w=sleep[i]?0:sleep[j]?1:m?s*m/(s*m+(1-s)*(1-m)):s;
      x[i]+=u*w;y[i]+=v*w;x[j]-=u*(1-w);y[j]-=v*(1-w);
      if(depth>.008)active++;
    }
    this.tests+=this.count;
    return active;
  }
  project(e,pass,list=null,count=this.count){
    const {x,y,px,py,degree,braced}=this.points,{i:I,j:J,span}=this.pairs;
    const {sleep}=e.q,loaded=this.backed!==0;
    const ratioByPair=this.special?this.pairs.ratio:null,blend=this.pairs.blend;
    const dir=pass&1?-1:1,stop=dir>0?count:-1;
    let active=0;
    for(let a=dir>0?0:count-1;a!==stop;a+=dir){
      const k=list?list[a]:a;
      const i=I[k],j=J[k],r=span[k];
      let dx=x[i]-x[j],dy=y[i]-y[j];
      const d2=dx*dx+dy*dy;
      if(d2>=r*r)continue;
      const d=Math.sqrt(d2);
      if(d<1e-8){dx=i&1?1:-1;dy=0}else{dx/=d;dy/=d}
      const depth=r-d;
      const bearing=loaded&&(braced[i]|braced[j]);
      const dry=bearing ? .64 : degree[i]<3||degree[j]<3 ? .145 : .26;
      const ratio=ratioByPair?ratioByPair[k]:0;
      const limit=depth*(ratio?dry+(.62-dry)*blend[k]:dry);
      const slide=dy*(px[i]-px[j])-dx*(py[i]-py[j]);
      const friction=Math.max(-limit,Math.min(limit,slide));
      const u=dx*depth+dy*friction,v=dy*depth-dx*friction;
      const share=.5-.22*dy;
      const w=sleep[i]?0:sleep[j]?1:ratio?share*ratio/(share*ratio+(1-share)*(1-ratio)):share;
      x[i]+=u*w;y[i]+=v*w;x[j]-=u*(1-w);y[j]-=v*(1-w);
      if(depth>.008)active++;
    }
    this.tests+=count;
    return active;
  }
  // If the moving face closes the last grain-width of a slit,
  // follow the *world edge* to the nearest admissible opening.
  edge(e,i,u,v,r){
    const b=e.s.rigid;
    // A successful spill terminates outside the tool. Only search
    // for a rim exit if the clamped point is still inside it.
    const vertical=(u<=r||u>=e.w-r)&&v>r&&v<e.h-r;
    const j=this.tool;
    if(j>=0&&!b.geometry[j]){
      const c=b.cos[j],s=b.sin[j],x=u-b.x[j],y=v-b.y[j],reach=b.radius[j]+r;
      if(x*x+y*y>=reach*reach||e.surface.distance(e.s,j,c*x+s*y,c*y-s*x)>=r)return;
      let blocked=0;
      scan:for(let shift=r;blocked!==3&&shift<=2*reach;shift+=r){
        for(let side=1;side>=-1;side-=2){
          const a=vertical?u:u+side*shift,d=vertical?v+side*shift:v;
          if(a<r||a>e.w-r||d<r||d>e.h-r)continue;
          const bit=side>0?1:2;
          if(blocked&bit)continue;
          if(this.multi&&!this.obstacles.free(e,a,d,r,j)){blocked|=bit;continue}
          if(e.surface.distance(e.s,j,c*(a-b.x[j])+s*(d-b.y[j]),c*(d-b.y[j])-s*(a-b.x[j]))<r)continue;
          u=a;v=d;break scan;
        }
      }
    }
    this.points.x[i]=u;this.points.y[i]=v;
  }
  // Under a fast sweep, slide around the nearer lip when the
  // surface would otherwise drag the grain farther along the normal.
  // Never project through an adjacent wall or another body.
  spill(e,i,j,r){
    const b=e.s.rigid;
    if(b.shape[j]!==BOX)return;
    const c=b.cos[j],s=b.sin[j],z=e.state,g=e.s.sand;
    const du=c*z.cx[i]+s*z.cy[i],dv=c*z.cy[i]-s*z.cx[i];
    const horizontal=Math.abs(du)>Math.abs(dv);
    const cost=Math.abs(horizontal?du:dv);
    if(cost<2*r)return;
    const x=g.x[i-1]+e.q.u[i],y=g.y[i-1]+e.q.v[i];
    const tx=horizontal?-s:c,ty=horizontal?c:s;
    const reach=(horizontal?b.halfY[j]:b.r[j])+r;
    const t=tx*(x-b.x[j])+ty*(y-b.y[j]);
    // A diagonal sweep can close the nearer lip against the floor.
    // Follow the rim to its intersection with the world instead of
    // transporting the grain the full stroke and projecting it again.
    let best=cost*cost;
    for(let side=t<0?-1:1,attempt=0;attempt<2;attempt++,side=-side){
      const d=side*reach-t;
      if(d*d>=best)break;
      let u=x+d*tx,v=y+d*ty;
      if(u<r||u>e.w-r||v<r||v>e.h-r){
        if(u<r||u>e.w-r){
          if(Math.abs(ty)<1e-6)continue;
          const a=u<r?r:e.w-r;
          v-=(a-u)*tx/ty;u=a;
        }
        if(v<r||v>e.h-r){
          if(Math.abs(tx)<1e-6)continue;
          const a=v<r?r:e.h-r;
          u-=(a-v)*ty/tx;v=a;
        }
        if(u<r||u>e.w-r)continue;
      }
      const dx=u-x,dy=v-y,len=dx*dx+dy*dy;
      if(len>=best)continue;
      if(this.multi){
        const steps=Math.ceil(Math.sqrt(len)/r);
        let clear=true;
        for(let m=1;m<=steps;m++){
          if(!this.obstacles.free(e,x+dx*m/steps,y+dy*m/steps,r,j)){clear=false;break}
        }
        if(!clear)continue;
      }
      this.points.x[i]=u;this.points.y[i]=v;
      best=len;
    }
  }
  walls(e){
    if(this.multi)return this.obstacles.project(e,this.points,this.rimCount);
    const {x,y}=this.points,g=e.s.sand,b=e.s.rigid;
    const z=e.state,s=e.surface,j=this.tool;
    const margin=e.radius;
    const left=j>=0?b.x[j]-b.radius[j]-margin:Infinity;
    const right=j>=0?b.x[j]+b.radius[j]+margin:-Infinity;
    const ids=this.rimCount>=0?this.points.rim:e.awake;
    const size=this.rimCount>=0?this.rimCount:e.awakeCount;
    for(let a=0;a<size;a++){
      const i=ids[a],r=g.r[i-1];
      let u=x[i],v=y[i];
      if(u>r&&v>r&&u<e.w-r&&v<e.h-r&&(u<left||u>right))continue;
      if(u>=left&&u<=right){
        const dx=u-b.x[j],dy=v-b.y[j],reach=b.radius[j]+r;
        if(dx*dx+dy*dy<reach*reach){
          const c=b.cos[j],t=b.sin[j],d=s.distance(e.s,j,c*dx+t*dy,c*dy-t*dx)-r;
          if(d<0){
            u-=d*(c*s.nx-t*s.ny);v-=d*(t*s.nx+c*s.ny);z.near[i]=1;
          }
        }
      }
      x[i]=Math.max(r,Math.min(e.w-r,u));y[i]=Math.max(r,Math.min(e.h-r,v));
    }
  }
  // A single geometric check after transport keeps pressure from the
  // interface from opening a hole or closing a previously clear gap.
  balance(e){
    const {x,y}=this.points,{i:I,j:J}=this.bulk.skin,r=e.s.sand.r;
    for(let n=0;n<this.bulk.residual;n++){
      const i=I[n],j=J[n],dx=x[i]-x[j],dy=y[i]-y[j],d=dx*dx+dy*dy;
      const span=r[i-1]+r[j-1];
      if(d>(span+.055)**2)continue;
      if(d<span*span){
        const w=.5*(span/Math.sqrt(Math.max(1e-14,d))-1);
        x[i]+=dx*w;y[i]+=dy*w;x[j]-=dx*w;y[j]-=dy*w;
      }
      this.chord(e,i,j,dx,dy,span);
    }
  }
  chord(e,i,j,dx,dy,r){
    const {flank,anchor,sides,normal}=e.state;
    if(Math.abs(dx)>r*.42){
      flank[i]|=dx<0?1:2;flank[j]|=dx<0?2:1;
    }
    const t=dy<0?i:j,b=dy<0?j:i,ny=Math.abs(dy)/r;
    if(ny<.33)return;
    if((anchor[t]>=0||anchor[t]===-2147483648)&&ny>normal[t]){anchor[t]=b;normal[t]=ny}
    const u=t===i?dx:-dx;
    sides[t]|=u<-.01?1:u>.01?2:3;
  }
  supports(e){
    const {x,y}=this.points,{i:I,j:J,span}=this.pairs;
    const z=e.state,q=e.q;
    const {anchor,normal,flank,sides,quiet}=z,{sleep}=q;
    for(let k=0;k<this.count;k++){
      const i=I[k],j=J[k],dx=x[i]-x[j],dy=y[i]-y[j],r=span[k];
      const distance2=dx*dx+dy*dy;
      if(distance2>(r+.055)**2)continue;
      // Do not put a compressed pair to sleep if the next gather
      // would immediately wake it. Keep the seated gravity reaction.
      if(distance2<(r-.12)**2){
        if(this.bulk===this.packets)this.packets.rows.drift[i]=this.packets.rows.drift[j]=1;
        if(!sleep[i]&&quiet[i]>=11)quiet[i]=10;
        if(!sleep[j]&&quiet[j]>=11)quiet[j]=10;
      }
      if(Math.abs(dx)>r*.42){
        flank[i]|=dx<0?1:2;flank[j]|=dx<0?2:1;
      }
      const t=dy<0?i:j,b=dy<0?j:i,ny=Math.abs(dy)/r;
      if(ny<.33||sleep[t])continue;
      const score=ny+(sleep[b]&&ny>.65 ? .4 : 0);
      if((anchor[t]>=0||anchor[t]===-2147483648)&&score>normal[t]+(anchor[t]>0&&sleep[anchor[t]]&&normal[t]>.65 ? .4 : 0)){
        anchor[t]=b;normal[t]=ny;
      }
      sides[t]|=x[t]<x[b]-.01?1:x[t]>x[b]+.01?2:3;
      if(sleep[b])e.slopes.sample(b);
    }
  }
  solve(e,rt){
    const g=e.s.sand,n=g.size,z=e.state,q=e.q;
    this.points.reserve(n+1);
    // Resize and rebind before any stage borrows column views.
    this.pairs.reserve(n*4);
    const pitch=e.radius*2.46;
    this.cells.reserve((3+Math.ceil(e.w/pitch))*(3+Math.ceil(e.h/pitch)));
    this.native=this.kernel.begin(this,e,n);
    const {x,y,px,py,degree}=this.points;
    if(this.multi)this.obstacles.begin(e);
    let press=false,area=0;
    for(let i=1;i<=n;i++){
      const r=g.r[i-1];
      area+=r*r;
      if(g.weight[i-1]!==1||g.bond[i-1])this.special++;
      x[i]=Math.max(r,Math.min(e.w-r,g.x[i-1]+q.u[i]+z.cx[i]));
      y[i]=Math.max(r,Math.min(e.h-r,g.y[i-1]+q.v[i]+z.cy[i]));
      if(z.near[i]){
        if(e.held>=0&&z.hitBody[i]===e.held+1)this.spill(e,i,e.held,r);
        if(x[i]<=r||y[i]<=r||x[i]>=e.w-r||y[i]>=e.h-r)this.edge(e,i,x[i],y[i],r);
        const shift=Math.abs(z.cx[i])+Math.abs(z.cy[i]);
        if(shift>.15*r){
          const j=z.hitBody[i]-1,b=e.s.rigid;
          if(j>=0&&j===e.held||shift>.5*r||j>=0&&
             Math.abs(b.x[j]-b.px[j])+Math.abs(b.y[j]-b.py[j])+b.radius[j]*Math.abs(b.angle[j]-b.pa[j])>.04*r)press=true;
        }
      }
    }
    // Effective area lies between a square and a staggered packing.
    this.pitch=1.94*Math.sqrt(area/n);
    this.compressed=press;
    if(press)this.routes=this.flow.distribute(e,x,y,this.pitch);
    const begin=rt.frame.detail?rt.time():0;
    if(this.bulk===this.packets||this.hybrid.choice==='bulk')this.bulk.transfer(e,this.points);
    this.gather(e);
    if(rt.frame.detail)this.findMs=rt.time()-begin;
    if(this.bridged)this.bind(e);
    this.collective=this.bulk===this.packets&&this.packets.carried>0;
    const hybrid=this.hybrid.used&&!this.collective?this.hybrid:null;
    if(hybrid)hybrid.classify(e,this);

    if(this.collective)this.prepare();
    this.rimCount=-1;
    // Project the boundary belt on intermediate sweeps. The final sweep
    // tests every live endpoint, including newly displaced interiors.
    if(this.collective){
      const b=e.s.rigid,j=this.tool,margin=3*e.radius,rim=this.points.rim;
      const reach=j<0?0:b.radius[j]+margin;
      const l=j<0?Infinity:b.x[j]-reach,r=j<0?-Infinity:b.x[j]+reach;
      const top=j<0?Infinity:b.y[j]-reach,bot=j<0?-Infinity:b.y[j]+reach;
      const group=this.packets.rows.group;
      let m=0;
      for(let a=0;a<e.awakeCount;a++){
        const i=e.awake[a];
        if(!group[i]&&(x[i]<margin||y[i]<margin||x[i]>e.w-margin||y[i]>e.h-margin||
           (this.multi?this.obstacles.head(x[i],y[i]):x[i]>=l&&x[i]<=r&&y[i]>=top&&y[i]<=bot)))rim[m++]=i;
      }
      this.rimCount=m;
    }
    const full=this.count;
    const nativeSolve=this.native&&full>0&&this.pairs.i.buffer===this.kernel.memory.buffer&&
      (!this.collective||this.stencil.a.buffer===this.kernel.memory.buffer);
    for(let pass=0;pass<4;pass++){
      const changes=nativeSolve&&!(hybrid&&pass)?this.kernel.solve(this,e,pass):this.collective?this.pressure(e,pass):hybrid&&pass?this.project(e,pass,hybrid.work.id,hybrid.n):this.project(e,pass);
      if(this.bulk.residual&&(pass===3||!changes&&pass))this.balance(e);
      if(!this.collective||!(pass===3||!changes&&pass))this.walls(e);
      e.relax.passes++;
      if(hybrid&&!pass)hybrid.reduce(this,e);
      if(hybrid&&pass)hybrid.saved+=full-hybrid.n;
      if(!changes&&pass)break;
    }
    if(this.collective){
      this.packets.scatter(this.points);
      this.collective=false;this.rimCount=-1;
      this.walls(e);
    }
    if(this.bulk===this.packets)this.packets.rows.drift.fill(0,0,n+1);
    this.supports(e);
    this.commit(e);
    if(rt.frame.detail)rt.frame.relaxIterations+=e.relax.passes;
  }
  commit(e){
    const {x,y,px,py,degree}=this.points,g=e.s.sand,z=e.state,q=e.q;
    const core=this.bulk===this.packets&&this.packets.carried?this.packets.rows:null;
    const {u:U,v:V,mode}=q,{anchor,normal,sides,flank,cx,cy,near}=z;
    const {r:R,x:X,y:Y}=g;
    const {w:width,h:height}=e;
    const friction=.57*e.gravity*e.dt*e.dt;
    const routed=this.compressed?this.flow.site:null;
    for(let a=0;a<e.awakeCount;a++){
      const i=e.awake[a],j=i-1;
      let u=x[i]-px[i],v=y[i]-py[i];
      if(core&&core.group[i]){
        const k=this.points.base[i];
        const dx=x[i]-x[k],dy=y[i]-y[k],r=R[j]+R[k-1];
        if(dy<-.33*r&&dx*dx+dy*dy<=(r+.045)**2){
          this.chord(e,i,k,dx,dy,r);
          if(core.group[k]===core.group[i])flank[i]|=this.points.brace[i];
        }
        core.drift[i]+=Math.abs(u-U[i])+Math.abs(v-V[i]);
      }
      const incoming=U[i]*U[i]+V[i]*V[i],out=u*u+v*v;
      const transfer=routed&&routed[i]===0;
      if(degree[i]||near[i]||transfer){
        // A displacement bought by a volume constraint carries no
        // extra launch energy. Direct impacts use the original impulse.
        const energy=transfer||core&&core.group[i]?incoming:Math.max(.018,incoming);
        if(out>energy){
          const m=Math.sqrt(energy/out);u*=m;v*=m;
        }
        if(degree[i]>=3)v-=.65*Math.min(0,v-Math.min(0,V[i]));
        if(anchor[i]!==-2147483648){
          if(v>0&&v<.14)v=0;
          if(degree[i]>=3&&u*u+v*v<.0064){u*=.55;v*=.55}
          const resistance=Math.min(.06,.26*Math.max(0,V[i]-v));
          u-=Math.max(-resistance,Math.min(resistance,u));
        }
        mode[i]=2;
      }
      // Two real lateral bearings also brace a packed grain on an
      // oblique support. A free edge still rolls using the slope rules.
      if(degree[i]>=3&&flank[i]===3&&normal[i]>.57)sides[i]=3;
      if(y[i]+R[j]>=height-.01){
        anchor[i]=0;v=Math.min(0,v);
        u-=Math.sign(u)*Math.min(Math.abs(u),friction);
      }
      // Dissipate tangential momentum in proportion to the incoming
      // normal impulse. A static squeeze is not a friction budget.
      const r=R[j];
      if(v>0&&Y[j]+V[i]>=height-r)v=0;
      if(y[i]<=r||Y[j]+V[i]<=r){
        const drag=.57*Math.max(0,-V[i]);
        u-=Math.max(-drag,Math.min(drag,u));
        if(v<0)v=0;
      }
      if(x[i]<=r||X[j]+U[i]<=r||x[i]>=width-r||X[j]+U[i]>=width-r){
        const sign=x[i]<width*.5?1:-1;
        const drag=.57*Math.max(0,-sign*U[i]);
        v-=Math.max(-drag,Math.min(drag,v));
        if(u*sign<0)u=0;
      }
      U[i]=u;V[i]=v;
      cx[i]=x[i]-X[j]-u;cy[i]=y[i]-Y[j]-v;
    }
  }
}
