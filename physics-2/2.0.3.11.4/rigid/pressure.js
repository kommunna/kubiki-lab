import {DISC,BOX} from '../core/store.js';
import {wake} from './solver.js';

// A position correction can reach the next sleeping row before it has
// any contact in the manifold. Follow the spatial edges of displaced
// discs only. Never convert overlap into new kinetic energy.
export function spread(rt,solver,w,h,f){
  const c=solver.current;
  if(!solver.spreadSize)return;
  const s=rt.store,b=s.rigid,p=rt.index.pairs,q=rt.index.sweep;
  const {dx,dy,changed}=solver,plan=c.plan;
  let queue=solver.frontier.queue,next=solver.frontier.other,size=solver.spreadSize;
  changed.fill(0,0,b.size);
  for(let pass=1;size&&pass<=10;pass++){
    let count=0;
    for(let n=0;n<size;n++){
      const i=queue[n],r=b.r[i],slot=b.slot[i];
      let moved=false;
      for(let edge=q.first[slot];edge;edge=p.links.next[edge]){
        const k=edge>>>1,other=edge&1?p.a[k]:p.b[k],j=s.slots.row[other];
        if(q.layer[other]!==1||!plan.left[j])continue;
        if(b.shape[j]!==DISC){
          // Do not redistribute a disc back through a face that the
          // rigid pass just resolved. Use the actual rotated rectangle.
          if(b.shape[j]!==BOX)continue;
          const co=b.cos[j],si=b.sin[j],rx=b.x[i]-b.x[j],ry=b.y[i]-b.y[j];
          const u=co*rx+si*ry,v=co*ry-si*rx;
          const a=u-Math.max(-b.r[j],Math.min(u,b.r[j]));
          const d=v-Math.max(-b.halfY[j],Math.min(v,b.halfY[j]));
          const len2=a*a+d*d,slop=Math.min(.11,r*.02);
          if(len2>=(r-slop)**2||len2<1e-14)continue;
          const k=(r-slop*.6)/Math.sqrt(len2)-1;
          const sx=(co*a-si*d)*k,sy=(co*d+si*a)*k;
          b.x[i]+=sx;b.y[i]+=sy;dx[i]+=sx;dy[i]+=sy;
          f.pressurePairs++;moved=true;
          continue;
        }
        const x=b.x[j]-b.x[i],y=b.y[j]-b.y[i],l=x*x+y*y,R=r+b.r[j];
        const gate=Math.min(.14,.02*r,.02*b.r[j]);
        if(l>=(R-gate)**2||l<1e-14)continue;
        const d=Math.sqrt(l),nx=x/d,ny=y/d,inv=1/(b.im[i]+b.im[j]);
        const overlap=R-d-gate*.4;
        const speed=(b.vx[i]-b.vx[j])*nx+(b.vy[i]-b.vy[j])*ny;
        if(b.sleep[j])wake(s,other);
        // Only remove incoming normal speed. The main solver already
        // handled restitution and friction for all previous impacts.
        if(speed>0){
          const u=speed*inv*b.im[i],v=speed*inv*b.im[j];
          b.vx[i]-=nx*u;b.vy[i]-=ny*u;b.vx[j]+=nx*v;b.vy[j]+=ny*v;
        }
        const u=overlap*inv*b.im[i],v=overlap*inv*b.im[j];
        b.x[i]-=nx*u;b.y[i]-=ny*u;dx[i]-=nx*u;dy[i]-=ny*u;
        b.x[j]+=nx*v;b.y[j]+=ny*v;dx[j]+=nx*v;dy[j]+=ny*v;
        f.pressurePairs++;moved=true;
        if(changed[j]!==pass){changed[j]=pass;next[count++]=j}
      }
      const x=Math.min(w-r,Math.max(r,b.x[i])),y=Math.min(h-r,Math.max(r,b.y[i]));
      if(x!==b.x[i]||y!==b.y[i]){
        dx[i]+=x-b.x[i];dy[i]+=y-b.y[i];b.x[i]=x;b.y[i]=y;moved=true;
      }
      if(moved&&changed[i]!==pass){changed[i]=pass;next[count++]=i}
    }
    const tmp=queue;queue=next;next=tmp;size=count;
  }
}
