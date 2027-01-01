// Signed distance to the material boundary in body-local coordinates.
// Convex half-spaces determine membership. Only exposed segments can
// win the distance query, including the inward-facing walls of a hole.
export class Boundary {
  inside=false;best=Infinity;
  x=0;y=0;nx=0;ny=0;id=0;
  sample(root,x,y){
    this.inside=false;
    this.best=Infinity;
    this.visit(root,x,y);
    const gap=Math.sqrt(this.best)*(this.inside?-1:1);
    if(this.best>1e-22){
      this.nx=(x-this.x)/gap;
      this.ny=(y-this.y)/gap;
    }
    return gap;
  }
  visit(node,x,y){
    const dx=Math.max(0,node.l-x,x-node.h),dy=Math.max(0,node.t-y,y-node.d);
    if(dx*dx+dy*dy>this.best)return;
    const p=node.part;
    if(!p){
      const a=node.left,b=node.right;
      const first=(2*x-node.l-node.h)*(b.l+b.h-a.l-a.h)+
        (2*y-node.t-node.d)*(b.t+b.d-a.t-a.d)<0;
      this.visit(first?a:b,x,y);
      this.visit(first?b:a,x,y);
      return;
    }
    let inside=true;
    const normal=node.norm;
    for(let i=0;i<p.length;i+=2){
      const j=(i+2)%p.length,ax=p[i],ay=p[i+1],nx=normal[i],ny=normal[i+1];
      const u=x-ax,v=y-ay;
      if(u*nx+v*ny>0)inside=false;
      const t=v*nx-u*ny,spans=node.cuts?.[i/2];
      if(!spans){
        const len=(p[j+1]-ay)*nx-(p[j]-ax)*ny;
        this.offer(node.id,x,y,ax,ay,nx,ny,Math.max(0,Math.min(t,len)));
      }else for(let k=0;k<spans.length;k+=2){
        this.offer(node.id,x,y,ax,ay,nx,ny,Math.max(spans[k],Math.min(t,spans[k+1])));
      }
    }
    if(inside)this.inside=true;
  }
  offer(id,x,y,ax,ay,nx,ny,t){
    const qx=ax-t*ny,qy=ay+t*nx,dist=(qx-x)**2+(qy-y)**2;
    if(dist>=this.best)return;
    this.best=dist;this.id=id;
    this.x=qx;this.y=qy;
    this.nx=nx;this.ny=ny;
  }
}
