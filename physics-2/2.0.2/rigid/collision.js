import {DISC} from '../core/store.js';
export const skin=.055;
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
// Two reusable transformed convex leaves. A zero vertex count denotes a disc.
class Leaf {
  constructor(){this.x=new Float64Array(4);this.y=new Float64Array(4);this.n=0}
  set(b,i,part,u){
    const x=this.cx=b.px[i]+(b.x[i]-b.px[i])*u,y=this.cy=b.py[i]+(b.y[i]-b.py[i])*u;
    this.r=b.r[i];
    if(b.shape[i]===DISC){this.n=0;return}
    const a=b.pa[i]+(b.angle[i]-b.pa[i])*u;
    const c=u===1?b.cos[i]:Math.cos(a),s=u===1?b.sin[i]:Math.sin(a);
    const n=this.n=part?part.length/2:4;
    for(let j=0;j<n;j++){
      const dx=part?part[2*j]:(j===0||j===3?-this.r:this.r),dy=part?part[2*j+1]:(j<2?-b.halfY[i]:b.halfY[i]);
      this.x[j]=x+c*dx-s*dy;this.y[j]=y+s*dx+c*dy;
    }
  }
}
export class Detector {
  constructor(){this.a=new Leaf();this.b=new Leaf()}
  // Outward face against the other shape's support point.
  axes(a,b,flip){
    for(let i=0;i<a.n;i++){
      const j=(i+1)%a.n,dx=a.x[j]-a.x[i],dy=a.y[j]-a.y[i],inv=1/Math.sqrt(dx*dx+dy*dy);
      const x=dy*inv,y=-dx*inv;
      let low=Infinity;
      for(let k=0;k<b.n;k++)low=Math.min(low,x*b.x[k]+y*b.y[k]);
      const sep=low-x*a.x[i]-y*a.y[i];
      if(sep>this.sep+1e-10){
        this.sep=sep;this.nx=flip?-x:x;this.ny=flip?-y:y;this.face=i;this.flip=flip;
      }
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
  manifold(){
    if(!this.a.n||!this.b.n){this.emit(this.cx,this.cy,this.sep);return}
    const a=this.flip?this.b:this.a,b=this.flip?this.a:this.b;
    const k=this.face,j=(k+1)%a.n,nx=this.flip?-this.nx:this.nx,ny=this.flip?-this.ny:this.ny;
    const tx=-ny,ty=nx,ax=a.x[k],ay=a.y[k],len=(a.x[j]-ax)*tx+(a.y[j]-ay)*ty;
    let best=Infinity,e=0;
    for(let i=0;i<b.n;i++){
      const t=(i+1)%b.n,u=b.x[t]-b.x[i],v=b.y[t]-b.y[i],dot=(nx*v-ny*u)/Math.sqrt(u*u+v*v);
      if(dot<best){best=dot;e=i}
    }
    const f=(e+1)%b.n,x=b.x[e],y=b.y[e],dx=b.x[f]-x,dy=b.y[f]-y;
    const d=(x-ax)*tx+(y-ay)*ty,r=dx*tx+dy*ty;
    let low=0,high=1;
    if(Math.abs(r)>1e-10){
      const l=-d/r,h=(len-d)/r;
      low=Math.max(low,Math.min(l,h));high=Math.min(high,Math.max(l,h));
    }else if(d<0||d>len)return;
    if(low>high+1e-8)return;
    for(let z=0;z<2;z++){
      const u=z?high:low,px=x+u*dx,py=y+u*dy,gap=(px-ax)*nx+(py-ay)*ny;
      if(gap<=this.margin)this.emit(px-.5*gap*nx,py-.5*gap*ny,gap);
      if(high-low<1e-7)break;
    }
  }
  // Conservative advancement along the current separating axis. Motion of
  // any support point due to spin is bounded by radius * |delta angle|.
  leaf(pa,pb){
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
        if(!u){
          // Already touching: refresh the manifold before a fast crossing.
          this.limit=Math.min(this.limit,.22*this.spacing/closing);
        }else{
          // Coalesce nearly simultaneous impacts only within a small fraction
          // of the supporting radius. Never step beyond the exiting face.
          this.limit=Math.min(this.limit,Math.max(u,.16*this.spacing/this.travel));
        }
        return;
      }
      const step=(gap-.001)/closing;
      if(u+step===u){this.limit=u;return}
      u+=step;
    }
  }
  visit(a,b){
    if(a&&(a.h<this.al||a.l>this.ah||a.d<this.at||a.t>this.ad))return;
    if(b&&(b.h<this.bl||b.l>this.bh||b.d<this.bt||b.t>this.bd))return;
    if(a?.left){this.visit(a.left,b);this.visit(a.right,b)}
    else if(b?.left){this.visit(a,b.left);this.visit(a,b.right)}
    else this.leaf(a?.part,b?.part);
  }
  local(i,j,first){
    const b=this.bank,c=b.cos[i],s=b.sin[i],dx=b.x[j]-b.x[i],dy=b.y[j]-b.y[i];
    const x=c*dx+s*dy,y=c*dy-s*dx;
    const r=b.radius[j]+skin+(this.continuous?this.travel:0);
    if(first){this.al=x-r;this.ah=x+r;this.at=y-r;this.ad=y+r}
    else{this.bl=x-r;this.bh=x+r;this.bt=y-r;this.bd=y+r}
  }
  pair(s,i,j,continuous){
    const b=this.bank=s.rigid;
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
      if(this.travel<this.spacing*.34&&!b.geometry[i]&&!b.geometry[j])return;
    }
    const a=s.shapes[b.geometry[i]],d=s.shapes[b.geometry[j]];
    if(!a&&!d)this.leaf(null,null);
    else{
      if(a)this.local(i,j,true);
      if(d)this.local(j,i,false);
      this.visit(a?.root,d?.root);
    }
  }
  walls(s,i,w,h,ccd){
    const b=s.rigid,r=b.radius[i],x=b.x[i],y=b.y[i];
    if(x>r+skin&&y>r+skin&&x<w-r-skin&&y<h-r-skin)return;
    const a=this.a;
    const margin=2.2+Math.abs(x-b.px[i])+Math.abs(y-b.py[i]);
    a.set(b,i,null,1);
    const poly=s.shapes[b.geometry[i]]?.points;
    for(let j=0;j<4;j++){
      const nx=j<2?2*j-1:0,ny=j<2?0:2*j-5,bound=j===1?w:j===3?h:0;
      if(x*nx+y*ny+r<bound-skin)continue;
      if(ccd){
        const speed=(x-b.px[i])*nx+(y-b.py[i])*ny+(b.shape[i]===DISC?0:Math.abs(b.angle[i]-b.pa[i])*r);
        const span=.26*Math.min(b.r[i],b.halfY[i]);
        if(speed>span){
          const dist=bound-(b.px[i]*nx+b.py[i]*ny)-r;
          this.limit=Math.min(this.limit,Math.max(.4*span,dist)/speed);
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
