import {SmallHull} from './small.js';
import {Seams} from './seam.js';
import {Traversal,Patches,exposed} from './traverse.js';
import {DISC,Columns} from '../core/store.js';
export const skin=.055;
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
// Two reusable transformed convex leaves. A zero vertex count denotes a disc.
class Leaf {
  cx;cy;r;c;s;wx;wy;pose;
  reserve(n){
    if(n>this.wx.length){
      this.wx=new Float64Array(n);this.wy=new Float64Array(n);
    }
  }
  constructor(){this.wx=new Float64Array(4);this.wy=new Float64Array(4);this.x=this.wx;this.y=this.wy;this.n=0}
  set(b,i,part,u){
    const x=this.cx=b.px[i]+(b.x[i]-b.px[i])*u,y=this.cy=b.py[i]+(b.y[i]-b.py[i])*u;
    this.r=b.r[i];
    if(b.shape[i]===DISC){this.n=0;return}
    const a=b.pa[i]+(b.angle[i]-b.pa[i])*u;
    const c=u===1?b.cos[i]:Math.cos(a),s=u===1?b.sin[i]:Math.sin(a);
    this.pose=null;
    if(!part){
      this.x=this.wx;this.y=this.wy;
      // Same operations as the generic transform. Reuse products for all four corners.
      const u=c*this.r,v=s*this.r,w=s*b.halfY[i],h=c*b.halfY[i];
      this.n=4;
      this.x[0]=x-u+w;this.x[1]=x+u+w;this.x[2]=x+u-w;this.x[3]=x-u-w;
      this.y[0]=y-v-h;this.y[1]=y+v-h;this.y[2]=y+v+h;this.y[3]=y-v+h;
      return;
    }
    this.c=c;this.s=s;
    const n=this.n=part.part.length/2;
    if(u===1&&b.poses[b.slot[i]]){
      const pose=this.pose=b.poses[b.slot[i]].leaves[part.id];
      this.x=pose.x;this.y=pose.y;
      if(pose.tx===x&&pose.ty===y&&pose.c===c&&pose.s===s)return;
      pose.tx=x;pose.ty=y;pose.c=c;pose.s=s;
      const norm=part.norm;
      for(let j=0;j<n;j++){
        pose.nx[j]=c*norm[j*2]-s*norm[j*2+1];
        pose.ny[j]=s*norm[j*2]+c*norm[j*2+1];
      }
    }else{
      this.reserve(n);this.x=this.wx;this.y=this.wy;
    }
    part=part.part;
    for(let j=0;j<n;j++){
      const dx=part[2*j],dy=part[2*j+1];
      this.x[j]=x+c*dx-s*dy;this.y[j]=y+s*dx+c*dy;
    }
  }
}
// Endpoint geometry is immutable between prediction and position solving.
// Four consecutive lanes per box. Never reuse this scratch in a CCD sweep.
class Corners extends Columns {
  constructor(){super({x:Float64Array,y:Float64Array,stamp:Uint32Array});this.epoch=0}
  begin(n){
    this.reserve(4*n);
    this.epoch=(this.epoch+1)>>>0;
    if(!this.epoch){this.stamp.fill(0);this.epoch=1}
  }
  load(b,i){
    if(this.stamp[i]===this.epoch)return;
    this.stamp[i]=this.epoch;
    const k=4*i,c=b.cos[i],s=b.sin[i],u=c*b.r[i],v=s*b.r[i],w=s*b.halfY[i],h=c*b.halfY[i];
    const x=b.px[i]+(b.x[i]-b.px[i]),y=b.py[i]+(b.y[i]-b.py[i]);
    this.x[k]=x-u+w;this.x[k+1]=x+u+w;this.x[k+2]=x+u-w;this.x[k+3]=x-u-w;
    this.y[k]=y-v-h;this.y[k+1]=y+v-h;this.y[k+2]=y+v+h;this.y[k+3]=y-v+h;
  }
}
export class Detector {
  hitNormal=new Float64Array(2);corners;
  a;b;bank;out;i;j;continuous;passive;limit;margin;partA;partB;
  dx;dy;turn;travel;spacing;sep;nx;ny;cx;cy;face;flip;fa;fb;other;
  incident;low;high;multi=false;probe=false;valid=false;
  traversal=new Traversal();
  small=new SmallHull();
  patches=new Patches();
  seams=new Seams();
  stride=1;stats=null;hitHalf=0;hitTurn=0;
  get bytes(){
    return this.small.bytes+this.small.pose.bytes+this.corners.bytes+this.hitNormal.byteLength+this.patches.bytes+this.seams.bytes+
      this.traversal.a.bytes+this.traversal.b.bytes+2*(this.a.wx.byteLength+this.b.wx.byteLength);
  }
  constructor(){this.a=new Leaf();this.b=new Leaf();this.corners=new Corners()}
  // Outward face against the other shape's support point.
  // The convex support projections use precomputed outward normals.
  // A separated face ends a discrete test. A cast needs a lower
  // bound on the gap and must retain the closest approach direction.
  convexAxes(a,b,leaf,flip){
    const norm=leaf?.norm;
    for(let i=0;i<a.n;i++){
      let x,y;
      if(a.pose){x=a.pose.nx[i];y=a.pose.ny[i]}
      else if(norm){
        x=a.c*norm[2*i]-a.s*norm[2*i+1];
        y=a.s*norm[2*i]+a.c*norm[2*i+1];
      }else{
        const j=(i+1)%a.n;
        x=a.y[j]-a.y[i];y=a.x[i]-a.x[j];
        const inv=1/Math.sqrt(x*x+y*y);x*=inv;y*=inv;
      }
      const plane=x*a.x[i]+y*a.y[i];
      let low=Infinity;
      if(b.n===4){
        // Convex shards and boxes share this four-vertex projection.
        const u=b.x,v=b.y;
        low=Math.min(x*u[0]+y*v[0],x*u[1]+y*v[1],x*u[2]+y*v[2],x*u[3]+y*v[3]);
      }else for(let k=0;k<b.n;k++){
        const v=x*b.x[k]+y*b.y[k];
        if(v<low)low=v;
        if(low-plane<=this.sep)break;
      }
      const gap=low-plane;
      if(gap>this.sep+1e-10){
        this.sep=gap;this.nx=flip?-x:x;this.ny=flip?-y:y;this.face=i;this.flip=flip;
        if(!this.continuous&&gap>this.margin)return false;
      }
    }
    return true;
  }
  axes(a,b,flip){
    let best=-Infinity,runner=-Infinity,face=0;
    for(let i=0;i<a.n;i++){
      const j=(i+1)%a.n,dx=a.x[j]-a.x[i],dy=a.y[j]-a.y[i],inv=1/Math.sqrt(dx*dx+dy*dy);
      const x=dy*inv,y=-dx*inv;
      let low=Infinity;
      for(let k=0;k<b.n;k++)low=Math.min(low,x*b.x[k]+y*b.y[k]);
      const sep=low-x*a.x[i]-y*a.y[i];
      if(sep>best){runner=best;best=sep;face=i}
      else if(sep>runner)runner=sep;
      if(sep>this.sep+1e-10){
        this.sep=sep;this.nx=flip?-x:x;this.ny=flip?-y:y;this.face=i;this.flip=flip;
      }
    }
    if(flip){this.fb=face;this.other=Math.max(this.other,runner)}
    else{this.fa=face;this.other=runner}
  }
  // Matter needs actual penetration at the endpoint. Reject separated
  // swept candidates without constructing either rectangle. Keep the two
  // winning faces and runner-up distances for the manifold cache.
  endpoint(b,i,j,dx,dy){
    const u=b.cos[i],v=b.sin[i],m=b.cos[j],n=b.sin[j];
    // Exactly aligned boxes sharing a seam produce zero Matter rows.
    if(v===0&&n===0&&(Math.abs(dx)>=b.r[i]+b.r[j]||
       Math.abs(dy)>=b.halfY[i]+b.halfY[j]))return;
    const c=Math.abs(u*m+v*n),s=Math.abs(u*n-v*m);
    const wi=b.r[i],hi=b.halfY[i],wj=b.r[j],hj=b.halfY[j];
    const x=dx*u+dy*v,ax=Math.abs(x)-wi-c*wj-s*hj;
    if(ax>1e-9)return;
    const y=dy*u-dx*v,ay=Math.abs(y)-hi-s*wj-c*hj;
    if(ay>1e-9)return;
    const z=dx*m+dy*n,h=dy*m-dx*n;
    const bx=Math.abs(z)-wj-c*wi-s*hi;
    const by=Math.abs(h)-hj-s*wi-c*hi;
    if(bx>1e-9||by>1e-9)return;
    this.i=i;this.j=j;this.margin=skin;
    this.fa=ax>ay?(x>0?1:3):(y>0?2:0);
    this.fb=bx>by?(z<0?1:3):(h<0?2:0);
    this.other=Math.max(Math.min(ax,ay),Math.min(bx,by),
      Math.max(ax,ay)-2*(ax>ay?Math.abs(x):Math.abs(y)),
      Math.max(bx,by)-2*(bx>by?Math.abs(z):Math.abs(h)));
    // SAT already compared both support distances. For a clear winner
    // project only that edge, retaining 11.7's exact vertex arithmetic.
    // Close ties, thin boxes or large coordinates take both projections.
    const delta=Math.max(bx,by)-Math.max(ax,ay);
    const scale=1+Math.abs(b.x[i])+Math.abs(b.y[i])+Math.abs(dx)+Math.abs(dy)+wi+hi+wj+hj;
    // The projected face selector has exactly three integer states.
    const guard=1e-9+64*Number.EPSILON*scale*scale/Math.min(wi,hi,wj,hj);
    this.boxAxes(b,i,j,this.fa,this.fb,delta>guard?1:delta< -guard?-1:0);
    if(this.sep<=skin)this.boxClip(b);
  }
  boxAxes(b,i,j,fa,fb,winner=0){
    const c=this.corners;
    c.load(b,i);c.load(b,j);
    if(winner<=0)this.project(c,c,fa,false,i*4,j*4);
    else this.sep=-Infinity;
    if(winner>=0)this.project(c,c,fb,true,j*4,i*4);
  }
  boxClip(b,e=-1,low=0,high=1){
    this.multi=false;this.probe=false;
    const {x,y}=this.corners,i=this.flip?this.j:this.i,j=this.flip?this.i:this.j;
    const nx=this.flip?-this.nx:this.nx,ny=this.flip?-this.ny:this.ny;
    if(e<0){
      // Incident edge opposes the reference normal in the other box's frame.
      const u=nx*b.cos[j]+ny*b.sin[j],v=ny*b.cos[j]-nx*b.sin[j];
      if(Math.abs(Math.abs(u)-Math.abs(v))<1e-10){
        this.a.set(b,this.i,null,1);this.b.set(b,this.j,null,1);
        return this.manifold();
      }
      e=Math.abs(u)>Math.abs(v)?(u>0?3:1):(v>0?0:2);
    }
    this.incident=e;
    const a=4*i+this.face,z=4*i+((this.face+1)&3),p=4*j+e,q=4*j+((e+1)&3);
    const len=(x[z]-x[a])*(-ny)+(y[z]-y[a])*nx;
    this.clip(nx,ny,-ny,nx,x[a],y[a],len,x[p],y[p],x[q]-x[p],y[q]-y[p],low,high);
  }
  // Exact projection on a certified box face. Match axes() arithmetic
  // and its A-before-B tie rule even for nearly parallel resting faces.
  project(a,b,face,flip,base=0,h=0){
    const k=base+face,j=base+((face+1)&3),dx=a.x[j]-a.x[k],dy=a.y[j]-a.y[k],inv=1/Math.sqrt(dx*dx+dy*dy);
    const x=dy*inv,y=-dx*inv;
    const low=Math.min(x*b.x[h+0]+y*b.y[h+0],x*b.x[h+1]+y*b.y[h+1],
      x*b.x[h+2]+y*b.y[h+2],x*b.x[h+3]+y*b.y[h+3]);
    const gap=low-x*a.x[k]-y*a.y[k];
    if(!flip||gap>this.sep+1e-10){
      this.sep=gap;this.nx=flip?-x:x;this.ny=flip?-y:y;this.face=face;this.flip=flip;
    }
  }
  circle(a,b,flip){
    let best=Infinity,inside=-Infinity,x=0,y=0,fx=0,fy=0;
    for(let k=0;k<a.n;k++){
      const j=(k+1)%a.n,u=a.x[j]-a.x[k],v=a.y[j]-a.y[k],len=u*u+v*v;
      const dx=b.cx-a.x[k],dy=b.cy-a.y[k],t=clamp((dx*u+dy*v)/len,0,1);
      const sx=dx-u*t,sy=dy-v*t,d=sx*sx+sy*sy;
      if(d<best){best=d;x=sx;y=sy}
      const inv=1/Math.sqrt(len),gap=(v*dx-u*dy)*inv;
      if(gap>inside){inside=gap;fx=v*inv;fy=-u*inv}
    }
    const l=Math.sqrt(best);
    if(inside<=0||l<1e-10){x=fx;y=fy;this.sep=inside-b.r}
    else{x/=l;y/=l;this.sep=l-b.r}
    this.nx=flip?-x:x;this.ny=flip?-y:y;
    this.cx=b.cx-x*(b.r+this.sep*.5);this.cy=b.cy-y*(b.r+this.sep*.5);
  }
  distance(u){
    const a=this.a,b=this.b;
    const body=this.bank,i=this.i,j=this.j;
    if(!this.partA&&!this.partB&&(body.shape[i]===DISC||body.shape[j]===DISC)){
      const flip=body.shape[i]===DISC,z=flip?j:i,h=flip?i:j;
      const px=body.px[h]+u*(body.x[h]-body.px[h]),py=body.py[h]+u*(body.y[h]-body.py[h]);
      const dx=px-body.px[z]-u*(body.x[z]-body.px[z]),dy=py-body.py[z]-u*(body.y[z]-body.py[z]);
      const angle=body.pa[z]+u*(body.angle[z]-body.pa[z]);
      const c=u===1?body.cos[z]:Math.cos(angle),s=u===1?body.sin[z]:Math.sin(angle);
      const x=dx*c+dy*s,y=dy*c-dx*s,w=body.r[z],l=body.halfY[z],r=body.r[h];
      let q=x-clamp(x,-w,w),v=y-clamp(y,-l,l),len=Math.sqrt(q*q+v*v);
      if(len){q/=len;v/=len}
      else if(Math.abs(x)-w>Math.abs(y)-l){len=Math.abs(x)-w;q=x>=0?1:-1}
      else {len=Math.abs(y)-l;v=y>=0?1:-1}
      const nx=q*c-v*s,ny=q*s+v*c;
      a.n=b.n=0;this.nx=flip?-nx:nx;this.ny=flip?-ny:ny;
      this.cx=px-nx*(r+len)*.5;this.cy=py-ny*(r+len)*.5;
      return this.sep=len-r;
    }
    a.set(this.bank,this.i,this.partA,u);b.set(this.bank,this.j,this.partB,u);
    if(a.n&&b.n){
      this.sep=-Infinity;
      if(this.partA||this.partB){
        if(this.convexAxes(a,b,this.partA,false))this.convexAxes(b,a,this.partB,true);
      }else{this.axes(a,b,false);this.axes(b,a,true)}
    }
    else if(a.n)this.circle(a,b,false);
    else if(b.n)this.circle(b,a,true);
    else{
      const dx=b.cx-a.cx,dy=b.cy-a.cy,l=Math.sqrt(dx*dx+dy*dy);
      this.nx=l?dx/l:1;this.ny=l?dy/l:0;this.sep=l-a.r-b.r;
      this.cx=a.cx+this.nx*(a.r+.5*this.sep);this.cy=a.cy+this.ny*(a.r+.5*this.sep);
    }
    return this.sep;
  }
  emit(x,y,gap){
    if(this.multi)return this.compoundPoint(x,y,gap);
    this.out.add(this.i,this.j,this.nx,this.ny,x,y,gap);
  }
  compoundPoint(x,y,gap){
    const nx=this.nx,ny=this.ny,u=.5*gap*nx,v=.5*gap*ny;
    const cutA=!exposed(this.partA,this.a,x-u,y-v,nx,ny);
    const cutB=!exposed(this.partB,this.b,x+u,y+v,-nx,-ny);
    if(cutA||cutB){
      // A sweep must not hit a partition. Only a proven endpoint
      // overlap can request recovery, never a speculative skin point.
      if(!this.probe&&!this.seams.real&&this.sep<0&&gap<0){
        if(cutA)this.seams.defer(false,this.partB);
        if(cutB)this.seams.defer(true,this.partA);
      }
      return;
    }
    if(this.probe)this.valid=true;
    else{
      if(gap<0)this.seams.real=true;
      this.patches.add(x,y,nx,ny,gap,1+(this.partA?.id||0)*this.stride+(this.partB?.id||0));
    }
  }
  manifold(incident=-1,low=0,high=1){
    if(!this.a.n||!this.b.n){this.emit(this.cx,this.cy,this.sep);return}
    const a=this.flip?this.b:this.a,b=this.flip?this.a:this.b;
    const k=this.face,j=(k+1)%a.n,nx=this.flip?-this.nx:this.nx,ny=this.flip?-this.ny:this.ny;
    const tx=-ny,ty=nx,ax=a.x[k],ay=a.y[k],len=(a.x[j]-ax)*tx+(a.y[j]-ay)*ty;
    let best=Infinity,e=incident;
    if(e<0)for(let i=0;i<b.n;i++){
      const t=(i+1)%b.n,u=b.x[t]-b.x[i],v=b.y[t]-b.y[i],dot=(nx*v-ny*u)/Math.sqrt(u*u+v*v);
      if(dot<best){best=dot;e=i}
    }
    this.incident=e;
    const f=(e+1)%b.n,x=b.x[e],y=b.y[e],dx=b.x[f]-x,dy=b.y[f]-y;
    this.clip(nx,ny,tx,ty,ax,ay,len,x,y,dx,dy,low,high);
  }
  clip(nx,ny,tx,ty,ax,ay,len,x,y,dx,dy,low,high){
    const d=(x-ax)*tx+(y-ay)*ty,r=dx*tx+dy*ty;

    if(Math.abs(r)>1e-10){
      // Endpoint anchors remain valid only while strictly inside.
      // Reclip any cut end, including when a vertex is about to leave.
      if(r<0){
        if(low!==0||d>=len-1e-8)low=Math.max(0,(len-d)/r);
        if(high!==1||d+r<=1e-8)high=Math.min(1,-d/r);
      }else{
        if(low!==0||d<=1e-8)low=Math.max(0,-d/r);
        if(high!==1||d+r>=len-1e-8)high=Math.min(1,(len-d)/r);
      }
    }else if(d<0||d>len)return;
    if(low>high+1e-8)return;
    this.low=low;this.high=high;
    for(let z=0;z<2;z++){
      const u=z?high:low,px=x+u*dx,py=y+u*dy,gap=(px-ax)*nx+(py-ay)*ny;
      if(gap<=this.margin)this.emit(px-.5*gap*nx,py-.5*gap*ny,gap);
      if(high-low<1e-7)break;
    }
  }
  // Conservative advancement stops at the earliest local hit.
  // Discrete contact generation always runs on the chosen endpoint.
  leaf(pa,pb,u=0,until=this.limit){
    this.partA=pa;this.partB=pb;
    if(!u&&this.stats&&(pa||pb))this.stats.partChecks++;
    if(!this.continuous){
      if(this.distance(1)<=skin)this.manifold();
      return;
    }
    const body=this.bank,i=this.i,j=this.j;
    const turn=pa||pb?Math.abs(body.angle[i]-body.pa[i])*(pa?pa.radius:body.radius[i])+
      Math.abs(body.angle[j]-body.pa[j])*(pb?pb.radius:body.radius[j]):this.turn;
    const half=Math.min(pa?pa.half:Math.min(body.r[i],body.halfY[i]),
      pb?pb.half:Math.min(body.r[j],body.halfY[j]));
    const epsilon=Math.min(.002,.02*half);
    while(u<until){
      const gap=this.distance(u);
      const closing=this.dx*this.nx+this.dy*this.ny+turn;
      if(closing<=0)return;
      if(gap<=epsilon){
        if(this.multi){
          this.probe=true;this.valid=false;
          this.manifold();this.probe=false;
          if(!this.valid)return;
        }
        this.hitNormal[0]=this.nx;this.hitNormal[1]=this.ny;
        this.hitHalf=half;this.hitTurn=turn;
        this.limit=u;return;
      }
      const step=(gap-epsilon*.5)/closing;
      if(u+step===u)return;
      u+=step;
    }
  }
  // Disc time of impact is handled by SweepGuard.
  discs(b,i,j){
    const r=b.r[i]+b.r[j];
    const x=b.x[j]-b.x[i],y=b.y[j]-b.y[i],dist2=x*x+y*y;
    if(dist2>=r*r)return;
    const dist=Math.sqrt(dist2),nx=dist?x/dist:1,ny=dist?y/dist:0;
    const gap=dist-r,a=b.r[i]+gap*.5;
    this.out.add(i,j,nx,ny,b.x[i]+nx*a,b.y[i]+ny*a,gap);
  }
  pair(s,i,j,continuous){
    const b=this.bank=s.rigid;
    if(b.shape[i]===DISC&&b.shape[j]===DISC)return this.discs(b,i,j,continuous);
    this.i=i;this.j=j;this.continuous=continuous;
    this.margin=skin;
    const a=s.shapes[b.geometry[i]],d=s.shapes[b.geometry[j]];
    this.multi=!!(a?.root.left||d?.root.left);
    if(this.multi&&!continuous){this.stride=d?d.leaves.length:1;this.patches.begin();this.seams.begin()}
    if(continuous){
      this.dx=b.x[i]-b.px[i]-b.x[j]+b.px[j];this.dy=b.y[i]-b.py[i]-b.y[j]+b.py[j];
      this.turn=(b.shape[i]===DISC?0:Math.abs(b.angle[i]-b.pa[i])*b.radius[i])+(b.shape[j]===DISC?0:Math.abs(b.angle[j]-b.pa[j])*b.radius[j]);
      this.travel=Math.abs(this.dx)+Math.abs(this.dy)+this.turn;
      this.spacing=Math.min(b.r[i],b.halfY[i],b.r[j],b.halfY[j]);
      if(this.travel<this.spacing*(b.shape[i]===DISC||b.shape[j]===DISC?.15:.34)&&!b.geometry[i]&&!b.geometry[j])return;
    }
    if(!a&&!d)this.leaf(null,null);
    else this.traversal.run(this,b,i,j,a,d);
    if(this.multi&&!continuous){
      if(!this.seams.real&&this.seams.size)this.seams.resolve(this,a,d);
      this.patches.emit(this.out,i,j);
    }
  }
  walls(s,i,w,h){
    const b=s.rigid,r=b.radius[i],x=b.x[i],y=b.y[i];
    const proximity=skin;
    if(x>r+proximity&&y>r+proximity&&x<w-r-proximity&&y<h-r-proximity)return;
    const a=this.a;

    a.set(b,i,null,1);
    const poly=s.shapes[b.geometry[i]]?.points;
    for(let j=0;j<4;j++){
      const nx=j<2?2*j-1:0,ny=j<2?0:2*j-5,bound=j===1?w:j===3?h:0;
      if(x*nx+y*ny+r<bound-proximity)continue;
      if(!a.n){
        const gap=bound-nx*x-ny*y-r;
        if(gap<0)this.out.add(i,-1,nx,ny,x+r*nx,y+r*ny,gap);
      }else{
        const n=poly?poly.length/2:a.n;
        for(let z=0;z<n;z++){
          const px=poly?x+b.cos[i]*poly[2*z]-b.sin[i]*poly[2*z+1]:a.x[z];
          const py=poly?y+b.sin[i]*poly[2*z]+b.cos[i]*poly[2*z+1]:a.y[z];
          const gap=bound-px*nx-py*ny;
          if(gap<0)this.out.add(i,-1,nx,ny,px,py,gap);
        }
      }
    }
  }
}
