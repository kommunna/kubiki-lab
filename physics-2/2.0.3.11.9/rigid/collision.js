import {DISC,Columns} from '../core/store.js';
export const skin=.055;
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
// Two reusable transformed convex leaves. A zero vertex count denotes a disc.
class Leaf {
  cx;cy;r;
  constructor(){this.x=new Float64Array(4);this.y=new Float64Array(4);this.n=0}
  set(b,i,part,u){
    const x=this.cx=b.px[i]+(b.x[i]-b.px[i])*u,y=this.cy=b.py[i]+(b.y[i]-b.py[i])*u;
    this.r=b.r[i];
    if(b.shape[i]===DISC){this.n=0;return}
    const a=b.pa[i]+(b.angle[i]-b.pa[i])*u;
    const c=u===1?b.cos[i]:Math.cos(a),s=u===1?b.sin[i]:Math.sin(a);
    if(!part){
      // Same operations as the generic transform. Reuse products for all four corners.
      const u=c*this.r,v=s*this.r,w=s*b.halfY[i],h=c*b.halfY[i];
      this.n=4;
      this.x[0]=x-u+w;this.x[1]=x+u+w;this.x[2]=x+u-w;this.x[3]=x-u-w;
      this.y[0]=y-v-h;this.y[1]=y+v-h;this.y[2]=y+v+h;this.y[3]=y-v+h;
      return;
    }
    const n=this.n=part.length/2;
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
  selective;bed;stats;capture=false;hitNormal=new Float64Array(2);corners;
  a;b;bank;out;i;j;continuous;passive;limit;margin;partA;partB;
  dx;dy;turn;travel;spacing;sep;nx;ny;cx;cy;face;flip;fa;fb;other;
  incident;low;high;al;ah;at;ad;bl;bh;bt;bd;
  constructor(){this.a=new Leaf();this.b=new Leaf();this.corners=new Corners()}
  // Outward face against the other shape's support point.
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
    if(a.n&&b.n){this.sep=-Infinity;this.axes(a,b,false);this.axes(b,a,true)}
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
    this.out.add(this.i,this.j,this.nx,this.ny,x,y,gap);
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
  // Budget is a distance in the relative frame, never a velocity cap.
  // An earlier hit in this island shortens the interval still at risk.
  // Discrete contact generation always runs on the chosen endpoint.
  sweep(s,i,j){
    const b=this.bank=s.rigid;
    if(b.geometry[i]||b.geometry[j]){
      this.stats.casts++;
      return this.pair(s,i,j,true);
    }
    const a=b.shape[i]===DISC,d=b.shape[j]===DISC;
    const dx=b.x[i]-b.px[i]-b.x[j]+b.px[j];
    const dy=b.y[i]-b.py[i]-b.y[j]+b.py[j];
    const r=Math.min(b.r[i],b.halfY[i],b.r[j],b.halfY[j]);
    const v2=dx*dx+dy*dy;
    if(a&&d){
      const pad=Math.min(3,.46*r),t=this.limit;
      if(v2*t*t<=pad*pad){this.stats.fastSkip++;return}
      const x=b.px[j]-b.px[i],y=b.py[j]-b.py[i];
      const dot=x*dx+y*dy;
      if(dot<=0){this.stats.fastSkip++;return}
      // Radial closure is maximal at the start. Grazing and separating
      // contacts therefore need no repeated quadratic sweep.
      const dist=x*x+y*y;
      if(dot*dot*t*t<=pad*pad*dist&&v2*t<=dot){this.stats.fastSkip++;return}
      this.stats.casts++;
      return this.discs(b,i,j,true,pad);
    }
    const turn=(a?0:Math.abs(b.angle[i]-b.pa[i])*b.radius[i])+
      (d?0:Math.abs(b.angle[j]-b.pa[j])*b.radius[j]);
    // Head-on vertical landings can transmit a pulse across many
    // touching faces. Keep the existing impact time for those.
    if(!a&&!d&&Math.abs(dy)>4*(Math.abs(dx)+turn)){
      if(Math.abs(dy)+Math.abs(dx)+turn<.34*r){this.stats.fastSkip++;return}
      this.stats.casts++;
      return this.pair(s,i,j,true);
    }
    const distance=Math.sqrt(v2)+turn;
    // Keep a narrow positional envelope where grains share the load.
    if(this.bed&&(this.bed[i]===b.revision[i]||this.bed[j]===b.revision[j])){
      if(Math.abs(dx)+Math.abs(dy)+turn<r*(a||d ? .15 : .34)){this.stats.fastSkip++;return}
      this.stats.casts++;
      return this.pair(s,i,j,true);
    }
    // Bound a single batch by the thinner collider, even at high spin.
    const pad=a||d ? Math.min(3,.46*r) : Math.min(2.55,.55*r);
    if(distance*this.limit<=pad){this.stats.fastSkip++;return}
    this.i=i;this.j=j;this.continuous=true;this.margin=skin;
    this.dx=dx;this.dy=dy;this.turn=turn;this.travel=distance;this.spacing=r;
    this.stats.casts++;
    this.leaf(null,null,pad);
  }
  // Conservative advancement along the current separating axis. Motion of
  // any support point due to spin is bounded by radius * |delta angle|.
  leaf(pa,pb,pad=0){
    this.partA=pa;this.partB=pb;
    if(!this.continuous){
      const gap=this.distance(1);
      if(gap<=skin||!this.passive&&gap<=2.2)this.manifold();
      else if(!this.passive&&gap<=this.margin&&this.distance(0)<=skin+.01){
        this.distance(1);this.manifold();
      }
      return;
    }
    let u=0;
    while(u<this.limit){
      const gap=this.distance(u);
      const closing=this.dx*this.nx+this.dy*this.ny+this.turn;
      if(closing<=0)return;
      if(gap<=.002){
        if(this.capture){
          // Return the actual first touch to the local path integrator.
          // The historical island solver instead needs a positive stride.
          this.hitNormal[0]=this.nx;this.hitNormal[1]=this.ny;this.limit=u;return;
        }
        if(!u){
          // Already touching: refresh the manifold before a fast crossing.
          const depth=pad?Math.max(.45*pad,pad+gap):.22*this.spacing;
          this.limit=Math.min(this.limit,depth/closing);
        }else{
          // Coalesce nearly simultaneous impacts only within a small fraction
          // of the supporting radius. Never step beyond the exiting face.
          if(pad&&this.spacing>=2){
            // Batch face entries only when the later pose still touches.
            // Retain the hit time on grazes, thin plates or rotating tips.
            const to=Math.min(this.limit,u+pad/this.travel);
            this.limit=this.distance(to)<=skin?to:u;
          }else if(pad||this.selective&&(pa||pb))this.limit=u;
          else this.limit=Math.min(this.limit,Math.max(u,.16*this.spacing/this.travel));
        }
        return;
      }
      const step=(gap-.001)/closing;
      if(u+step===u){this.hitNormal[0]=this.nx;this.hitNormal[1]=this.ny;this.limit=u;return}
      u+=step;
    }
  }
  visit(a,b){
    if(a&&(a.h<this.al||a.l>this.ah||a.d<this.at||a.t>this.ad))return;
    if(b&&(b.h<this.bl||b.l>this.bh||b.d<this.bt||b.t>this.bd))return;
    if(a?.left){this.visit(a.left,b);this.visit(a.right,b)}
    else if(b?.left){this.visit(a,b.left);this.visit(a,b.right)}
    else if(this.continuous&&this.selective){
      const spacing=this.spacing;
      this.spacing=Math.min(spacing,a?.half??Infinity,b?.half??Infinity);
      this.leaf(a?.part,b?.part);
      this.spacing=spacing;
    }else this.leaf(a?.part,b?.part);
  }
  local(i,j,first){
    const b=this.bank,c=b.cos[i],s=b.sin[i],dx=b.x[j]-b.x[i],dy=b.y[j]-b.y[i];
    const x=c*dx+s*dy,y=c*dy-s*dx;
    const r=b.radius[j]+skin+(this.continuous?this.travel:0);
    if(first){this.al=x-r;this.ah=x+r;this.at=y-r;this.ad=y+r}
    else{this.bl=x-r;this.bh=x+r;this.bt=y-r;this.bd=y+r}
  }
  // The relative path of two disc centres is a line segment. Solve
  // its entry into the Minkowski disc without iterative distance calls.
  discs(b,i,j,continuous,budget=0){
    const r=b.r[i]+b.r[j];
    if(continuous){
      const x=b.px[j]-b.px[i],y=b.py[j]-b.py[i];
      const u=x-b.x[j]+b.x[i],v=y-b.y[j]+b.y[i];
      const dot=x*u+y*v;
      if(dot<=0)return;
      const speed2=u*u+v*v,dist2=x*x+y*y,det=speed2*r*r-(x*v-y*u)**2;
      if(det<0)return;
      const t=(dist2-r*r)/(dot+Math.sqrt(det));
      if(t>=this.limit)return;
      // Solve for the inner radius. If the chord only grazes it,
      // preserve the closest approach unless an endpoint contact exists.
      const apex=dot/speed2,pad=budget||.14*Math.min(b.r[i],b.r[j]);
      const inner=det-speed2*pad*(2*r-pad);
      if(budget&&inner<=0){
        const end=this.limit;
        // A shallow graze which still touches at the chosen endpoint
        // is handled by the ordinary contact pass, even past its apex.
        if(dist2-end*(2*dot-end*speed2)<=r*r)return;
      }
      const safe=inner<=0?apex:(dist2-(r-pad)*(r-pad))/(dot+Math.sqrt(inner));
      if(t<=0){
        if(dist2<1e-16)return;
        const len=Math.sqrt(dist2);
        this.limit=Math.min(this.limit,(budget?Math.max(pad*.25,pad+len-r):pad)*len/dot);
      }else this.limit=Math.min(this.limit,safe);
      return;
    }
    const x=b.x[j]-b.x[i],y=b.y[j]-b.y[i],dist2=x*x+y*y;
    const reach=r+(this.passive?skin:2.2);
    if(dist2>reach*reach){
      if(this.passive)return;
      const u=b.px[j]-b.px[i],v=b.py[j]-b.py[i];
      if(u*u+v*v>(r+skin+.01)**2)return;
    }
    const dist=Math.sqrt(dist2),nx=dist?x/dist:1,ny=dist?y/dist:0;
    const gap=dist-r,a=b.r[i]+gap*.5;
    this.out.add(i,j,nx,ny,b.x[i]+nx*a,b.y[i]+ny*a,gap);
  }
  pair(s,i,j,continuous){
    const b=this.bank=s.rigid;
    if(b.shape[i]===DISC&&b.shape[j]===DISC)return this.discs(b,i,j,continuous);
    this.i=i;this.j=j;this.continuous=continuous;
    this.margin=skin;
    if(!continuous){
      this.margin=2.2+Math.abs(b.x[i]-b.px[i]-b.x[j]+b.px[j])+Math.abs(b.y[i]-b.py[i]-b.y[j]+b.py[j]);
    }
    if(continuous){
      this.dx=b.x[i]-b.px[i]-b.x[j]+b.px[j];this.dy=b.y[i]-b.py[i]-b.y[j]+b.py[j];
      this.turn=(b.shape[i]===DISC?0:Math.abs(b.angle[i]-b.pa[i])*b.radius[i])+(b.shape[j]===DISC?0:Math.abs(b.angle[j]-b.pa[j])*b.radius[j]);
      this.travel=Math.abs(this.dx)+Math.abs(this.dy)+this.turn;
      this.spacing=Math.min(b.r[i],b.halfY[i],b.r[j],b.halfY[j]);
      if(this.travel<this.spacing*(b.shape[i]===DISC||b.shape[j]===DISC?.15:.34)&&!b.geometry[i]&&!b.geometry[j])return;
    }
    const a=s.shapes[b.geometry[i]],d=s.shapes[b.geometry[j]];
    if(!a&&!d)this.leaf(null,null);
    else{
      if(a)this.local(i,j,true);
      if(d)this.local(j,i,false);
      this.visit(a?.root,d?.root);
    }
  }
  // Terminal sweep for large strokes. Keep an entry-side constraint if the
  // final pose has crossed the supporting plane. End-pose SAT alone would
  // either lose the hit or push a fully crossed pair in the wrong direction.
  barrier(s,i,j){
    const b=s.rigid,x=b.x[j]-b.x[i],y=b.y[j]-b.y[i];
    const u=b.px[j]-b.px[i],v=b.py[j]-b.py[i];
    const dx=u-x,dy=v-y,a=b.shape[i]===DISC,z=b.shape[j]===DISC;
    const turn=(a?0:Math.abs(b.angle[i]-b.pa[i])*b.radius[i])+
      (z?0:Math.abs(b.angle[j]-b.pa[j])*b.radius[j]);
    const span=Math.min(b.r[i],b.r[j],b.halfY[i],b.halfY[j]);
    if(Math.abs(dx)+Math.abs(dy)+turn<.5*span)return false;
    let nx,ny,depth;
    if(a&&z){
      const speed=dx*dx+dy*dy,dot=u*dx+v*dy,r=b.r[i]+b.r[j];
      if(dot<=0)return false;
      const det=speed*r*r-(u*dy-v*dx)**2;
      if(det<0)return false;
      const t=Math.max(0,(dot-Math.sqrt(det))/speed);
      if(t>=1)return false;
      nx=u-t*dx;ny=v-t*dy;
      const len=Math.sqrt(nx*nx+ny*ny);
      if(!len)return false;
      nx/=len;ny/=len;depth=r-x*nx-y*ny;
    }else{
      this.bank=b;this.i=i;this.j=j;this.partA=this.partB=null;
      let t=0;
      for(let iter=0;;iter++){
        const gap=this.distance(t);
        nx=this.nx;ny=this.ny;
        const closing=dx*nx+dy*ny;
        if(closing+turn<=0)return false;
        if(gap<=.002||iter===15){
          depth=(1-t)*closing-gap;
          break;
        }
        t+=(gap-.001)/(closing+turn);
        if(t>=1)return false;
      }
    }
    // Shallow contacts still receive the full end-pose manifold. For an
    // overrun use a central normal row, without artificial rebound or a
    // long moment arm from a point now far behind either centre.
    if(depth<=.45*span)return false;
    const c=this.out,k=c.size;
    c.add(i,j,nx,ny,b.x[i]+.5*x,b.y[i]+.5*y,-depth);
    c.target[k]=0;
    return true;
  }
  walls(s,i,w,h,ccd){
    const b=s.rigid,r=b.radius[i],x=b.x[i],y=b.y[i];
    const proximity=ccd||b.shape[i]!==DISC?skin:2.2;
    if(x>r+proximity&&y>r+proximity&&x<w-r-proximity&&y<h-r-proximity)return;
    const a=this.a;
    const margin=2.2+Math.abs(x-b.px[i])+Math.abs(y-b.py[i]);
    if(!ccd)a.set(b,i,null,1);
    const poly=s.shapes[b.geometry[i]]?.points;
    for(let j=0;j<4;j++){
      const nx=j<2?2*j-1:0,ny=j<2?0:2*j-5,bound=j===1?w:j===3?h:0;
      if(x*nx+y*ny+r<bound-proximity)continue;
      if(ccd){
        const speed=(x-b.px[i])*nx+(y-b.py[i])*ny+(b.shape[i]===DISC?0:Math.abs(b.angle[i]-b.pa[i])*r);
        const span=.26*Math.min(b.r[i],b.halfY[i]);
        const batch=this.selective&&!poly&&(j!==3||b.shape[i]===DISC||b.angle[i]!==b.pa[i]);
        const room=batch?Math.min(2,span*1.22):.35*span;
        if(batch?speed*this.limit>room:speed>span*.4){
          const angle=b.pa[i],extent=b.shape[i]===DISC?r:
            Math.abs(nx*Math.cos(angle)+ny*Math.sin(angle))*b.r[i]+Math.abs(ny*Math.cos(angle)-nx*Math.sin(angle))*b.halfY[i];
          const dist=bound-(b.px[i]*nx+b.py[i]*ny)-extent;
          if(dist<speed*this.limit)this.limit=Math.min(this.limit,
            (Math.max(0,dist)+room)/speed);
        }
        continue;
      }
      if(!a.n){
        const gap=bound-nx*x-ny*y-r;
        if(gap<=margin)this.out.add(i,-1,nx,ny,x+r*nx,y+r*ny,gap);
      }else{
        const n=poly?poly.length/2:a.n;
        for(let z=0;z<n;z++){
          const px=poly?x+b.cos[i]*poly[2*z]-b.sin[i]*poly[2*z+1]:a.x[z];
          const py=poly?y+b.sin[i]*poly[2*z]+b.cos[i]*poly[2*z+1]:a.y[z];
          const gap=bound-px*nx-py*ny;
          if(gap<=margin)this.out.add(i,-1,nx,ny,px,py,gap);
        }
      }
    }
  }
}
