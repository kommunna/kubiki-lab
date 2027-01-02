import {Columns} from '../core/store.js';
const U=Uint32Array;

// Body rows can move during fracture. Rebuild only the occupied tiles
// from this tick's accepted poses. No retained contour or owner pointers.
export class Obstacles {
  constructor(){
    this.tiles=new Columns({head:U,stamp:U});
    this.links=new Columns({body:U,next:U});
    this.epoch=0;
  }
  get bytes(){return this.tiles.bytes+this.links.bytes}
  begin(e){
    const b=e.s.rigid,t=this.tiles,a=this.links;
    const inv=this.inv=1/(12*e.radius);
    const W=this.W=1+Math.floor(e.w*inv),H=1+Math.floor(e.h*inv);
    t.reserve(W*H);
    this.epoch=(this.epoch+1)>>>0;
    if(!this.epoch){t.stamp.fill(0);this.epoch=1}
    let n=0;
    for(let j=0;j<b.size;j++){
      const c=Math.abs(b.cos[j]),s=Math.abs(b.sin[j]);
      const ex=c*b.r[j]+s*b.halfY[j]+3*e.radius+.06;
      const ey=s*b.r[j]+c*b.halfY[j]+3*e.radius+.06;
      const l=Math.max(0,Math.floor((b.x[j]-ex)*inv)),r=Math.min(W-1,Math.floor((b.x[j]+ex)*inv));
      const top=Math.max(0,Math.floor((b.y[j]-ey)*inv)),bottom=Math.min(H-1,Math.floor((b.y[j]+ey)*inv));
      for(let y=top;y<=bottom;y++)for(let x=l;x<=r;x++){
        const cell=x+y*W;
        if(t.stamp[cell]!==this.epoch){t.head[cell]=0;t.stamp[cell]=this.epoch}
        if(++n>=a.capacity)a.reserve(n+1);
        a.body[n]=j;a.next[n]=t.head[cell];t.head[cell]=n;
      }
    }
  }
  head(x,y){
    const t=this.tiles,k=Math.floor(x*this.inv)+this.W*Math.floor(y*this.inv);
    return t.stamp[k]===this.epoch?t.head[k]:0;
  }
  // Test a site against the actual exterior (including holes). Used at
  // closing world boundaries, where a second body may seal the exit.
  free(e,x,y,r,ignore){
    const b=e.s.rigid,a=this.links;
    for(let k=this.head(x,y);k;k=a.next[k]){
      const j=a.body[k];if(j===ignore)continue;
      const c=b.cos[j],s=b.sin[j],u=x-b.x[j],v=y-b.y[j];
      if(e.surface.distance(e.s,j,c*u+s*v,c*v-s*u)<r)return false;
    }
    return true;
  }
  project(e,p,limit){
    const b=e.s.rigid,g=e.s.sand,z=e.state,s=e.surface,a=this.links;
    const ids=limit>=0?p.rim:e.awake,count=limit>=0?limit:e.awakeCount;
    for(let n=0;n<count;n++){
      const i=ids[n],r=g.r[i-1];
      let x=p.x[i],y=p.y[i];
      for(let k=this.head(x,y);k;k=a.next[k]){
        const j=a.body[k],c=b.cos[j],t=b.sin[j],u=x-b.x[j],v=y-b.y[j];
        const reach=b.radius[j]+r+.06;
        if(u*u+v*v>reach*reach)continue;
        const d=s.distance(e.s,j,c*u+t*v,c*v-t*u)-r;
        if(d>.055)continue;
        const nx=c*s.nx-t*s.ny,ny=t*s.nx+c*s.ny;
        // The rigid sleep flag can lag a stable pose. Use real movement
        // and a watched contact even when another body keeps it active.
        if(ny<-.48&&d<=.035&&j!==e.held&&(b.fixed[j]||b.sleep[j]||
           Math.abs(b.x[j]-b.px[j])+Math.abs(b.y[j]-b.py[j])+
           b.radius[j]*Math.abs(b.angle[j]-b.pa[j])<.003)){
          z.anchor[i]=-b.slot[j];z.normal[i]=1;
        }
        if(d<0){x-=d*nx;y-=d*ny;z.near[i]=1}
      }
      p.x[i]=Math.max(r,Math.min(e.w-r,x));p.y[i]=Math.max(r,Math.min(e.h-r,y));
    }
  }
}
