import {Columns} from '../core/store.js';
const F=Float64Array;

// Independent caches also work when two bodies share one shape.
// Slots are local node ids and expire at the end of the pair query.
class Boxes extends Columns {
  epoch=0;
  constructor(){super({l:F,t:F,h:F,d:F,stamp:Uint32Array})}
  begin(b,i,g,cast){
    this.reserve(g?g.nodes:1);
    this.epoch=(this.epoch+1)>>>0;
    if(!this.epoch){this.stamp.fill(0);this.epoch=1}
    this.cast=cast;this.c=b.cos[i];this.s=b.sin[i];
    if(g?.frameS){
      const c=this.c,s=this.s;
      this.c=c*g.frameC-s*g.frameS;this.s=s*g.frameC+c*g.frameS;
    }
    this.x=b.x[i];this.y=b.y[i];this.r=b.r[i];this.v=b.halfY[i];
    if(cast){
      this.px=b.px[i];this.py=b.py[i];
      this.u=Math.cos(b.pa[i]);this.z=Math.sin(b.pa[i]);
      if(g?.frameS){
        const c=this.u,s=this.z;
        this.u=c*g.frameC-s*g.frameS;this.z=s*g.frameC+c*g.frameS;
      }
      this.pad=(b.angle[i]-b.pa[i])**2/8;
    }
  }
  load(n){
    const k=n?n.id:0;
    if(this.stamp[k]===this.epoch)return k;
    this.stamp[k]=this.epoch;
    const x=n?n.x:0,y=n?n.y:0,w=n?n.w:this.r,v=n?n.v:this.v;
    const cx=this.x+this.c*x-this.s*y,cy=this.y+this.s*x+this.c*y;
    const a=Math.abs(this.c)*w+Math.abs(this.s)*v,b=Math.abs(this.s)*w+Math.abs(this.c)*v;
    const eps=1e-10;
    let l=cx-a-eps,h=cx+a+eps,t=cy-b-eps,d=cy+b+eps;
    if(this.cast){
      const X=this.px+this.u*x-this.z*y,Y=this.py+this.z*x+this.u*y;
      const A=Math.abs(this.u)*w+Math.abs(this.z)*v,B=Math.abs(this.z)*w+Math.abs(this.u)*v;
      const pad=(n?n.radius:Math.hypot(w,v))*this.pad+1e-9;
      l=Math.min(l,X-A)-pad;h=Math.max(h,X+A)+pad;
      t=Math.min(t,Y-B)-pad;d=Math.max(d,Y+B)+pad;
    }
    this.l[k]=l;this.h[k]=h;this.t[k]=t;this.d[k]=d;
    return k;
  }
}
export class Traversal {
  a=new Boxes();b=new Boxes();
  run(d,b,i,j,g,h){
    const a=g?.root,z=h?.root;
    if(!a?.left&&!z?.left)return d.leaf(a,z);
    this.a.begin(b,i,g,d.continuous);this.b.begin(b,j,h,d.continuous);
    this.visit(d,a,z);
  }
  visit(d,a,b){
    const u=this.a,v=this.b,i=u.load(a),j=v.load(b),m=d.margin;
    if(u.l[i]>v.h[j]+m||u.h[i]+m<v.l[j]||u.t[i]>v.d[j]+m||u.d[i]+m<v.t[j])return;
    if(a?.left&&(!b?.left||a.w+a.v>=b.w+b.v)){
      this.visit(d,a.left,b);this.visit(d,a.right,b);
    }else if(b?.left){
      this.visit(d,a,b.left);this.visit(d,a,b.right);
    }else d.leaf(a,b);
  }
}

// A cut may coincide with a real boundary only on a subinterval.
// Positions here are the actual surface witnesses before averaging.
// Reject a response normal on the artificial part, including T joints.
export function exposed(node,leaf,x,y,nx,ny){
  if(!node?.cuts)return true;
  // At the endpoint the leaf pose already owns the world normals.
  // For a swept witness rotate only the relevant cut normal.
  const pose=leaf.pose,m=node.norm;
  for(let k=0;k<node.cuts.length;k++){
    const spans=node.cuts[k];
    if(!spans)continue;
    const ax=pose?pose.nx[k]:leaf.c*m[2*k]-leaf.s*m[2*k+1];
    const ay=pose?pose.ny[k]:leaf.s*m[2*k]+leaf.c*m[2*k+1];
    if(nx*ax+ny*ay<1e-6)continue;
    const rx=x-leaf.x[k],ry=y-leaf.y[k];
    if(Math.abs(rx*ax+ry*ay)>1e-6)continue;
    const along=ry*ax-rx*ay;
    for(let i=0;i<spans.length;i+=2)
      if(along>=spans[i]-1e-7&&along<=spans[i+1]+1e-7)return true;
    return false;
  }
  return true;
}

// Keep disjoint patches even if their normals are parallel. Only coincident
// witnesses with the same direction compete, and the deeper one survives.
export class Patches extends Columns {
  constructor(){super({x:F,y:F,nx:F,ny:F,gap:F,feature:F,next:Uint32Array,head:Uint32Array})}
  begin(){
    this.size=0;this.head.fill(0);
  }
  key(x,y){
    return (Math.imul(Math.round(x*1e5),73856093)^Math.imul(Math.round(y*1e5),19349663))&(this.capacity-1);
  }
  add(x,y,nx,ny,gap,feature){
    if(this.size===this.capacity){
      this.reserve(this.size+1);
      this.head.fill(0);
      for(let k=0;k<this.size;k++){
        const key=this.key(this.x[k],this.y[k]);
        this.next[k]=this.head[key];this.head[key]=k+1;
      }
    }
    const key=this.key(x,y);
    for(let u=this.head[key];u;u=this.next[u-1]){
      const k=u-1;
      if(nx*this.nx[k]+ny*this.ny[k]>.999999&&Math.abs(x-this.x[k])+Math.abs(y-this.y[k])<1e-6){
        if(gap<this.gap[k])this.gap[k]=gap;
        return;
      }
    }
    const k=this.size++;
    this.next[k]=this.head[key];this.head[key]=k+1;
    this.feature[k]=feature;this.x[k]=x;this.y[k]=y;this.nx[k]=nx;this.ny[k]=ny;this.gap[k]=gap;
  }
  emit(out,i,j){
    for(let k=0;k<this.size;k++)out.add(i,j,this.nx[k],this.ny[k],this.x[k],this.y[k],this.gap[k],0,false,this.feature[k]);
  }
}
