import {Columns} from '../core/store.js';
import {reach,wall,overlap,wallImpulse,mate,gapLimit,together,resolve,simple,exitDistance} from './pressure-contact.js';

const U=Uint32Array,F=Float64Array;

// No persistent contact IDs here: a cut can invalidate the shape and
// even move another body into its row. The next query gets a new stamp.
// Sparse DFS uses proxy adjacency, then only THIS tick's narrow phase
// rows. All paths progress along one axis inside the loaded face's strip.
export class PressurePath extends Columns {
  epoch=0;count=0;nx=0;ny=0;
  routes=new Columns({from:U,to:U,row:U,share:F});
  constructor(){
    super({stamp:U,parent:U,cursor:U,back:F,flow:F});
  }
  open(j,parent,link){
    this.stamp[j]=this.epoch;
    this.parent[j]=parent;this.cursor[j]=link;
    this.back[j]=-1;this.flow[j]=0;
  }
  seam(s,b,i,j,x,y){
    const dx=b.px[j]-b.px[i],dy=b.py[j]-b.py[i];
    let best=-Infinity;
    for(let side=0;side<2;side++){
      const t=side?j:i,n=s.shapes[b.geometry[t]]?.root.norm;
      const co=Math.cos(b.pa[t]),si=Math.sin(b.pa[t]);
      for(let k=0;k<(n?n.length:4);k+=2){
        const u=n?n[k]:+(k===0),v=n?n[k+1]:+(k===2);
        let a=co*u-si*v,d=si*u+co*v;
        if(a*dx+d*dy<0){a=-a;d=-d}
        const gap=a*dx+d*dy-reach(s,b,i,a,d,true)-reach(s,b,j,-a,-d,true);
        if(gap>.055)return false;
        if(gap>best){best=gap;this.nx=a;this.ny=d}
      }
    }
    return best>=-.2&&this.nx*x+this.ny*y>.94&&exitDistance(s,b,i,j,this.nx,this.ny)>0;
  }
  // Returns negative for an open path. Zero confirms a positional
  // stop only. Neither penetration nor a sleeping neighbour can by
  // itself be a source of fracture work.
  project(w,held,first,x,y,lo,hi,dt){
    const s=w.s,b=s.rigid,m=w.matter,c=w.solver.current;
    const index=s.supportIndex,q=index.sweep,p=index.pairs;
    const links=p.links.next,rows=s.slots.row,route=this.routes;
    this.reserve(b.size);
    this.epoch=(this.epoch+1)>>>0;
    if(!this.epoch){this.stamp.fill(0);this.epoch=1}
    this.count=0;
    this.open(first,held,q.first[b.slot[first]]);
    let j=first;
    while(j!==held){
      const l=this.cursor[j];
      if(!l){j=this.parent[j];continue}
      const e=l>>>1;
      this.cursor[j]=links[l];
      if(!p.order[e]||!c.edgeHead[e]&&!b.wear[j])continue;
      const t=rows[l&1?p.a[e]:p.b[e]];
      if(m.joint[t])continue;
      const dx=b.px[t]-b.px[j],dy=b.py[t]-b.py[j];
      if(dx*x+dy*y<=0)continue;
      const radius=b.radius[t],across=b.x[t]*y-b.y[t]*x;
      if(across+radius<lo||across-radius>hi)continue;
      // Use the most aligned loaded face of a compound pair. Never
      // turn a side seam or a nearby broad-phase proxy into a support.
      let k=-1,n=-1,nx=0,ny=0,best=.94;
      for(let z=c.edgeHead[e];z;z=c.next[z-1]){
        const a=z-1,sign=c.i[a]===j?1:-1;
        const u=sign*c.x[a],v=sign*c.y[a],align=u*x+v*y;
        if(align<best||dx*u+dy*v<=0)continue;
        const h=mate(c,a);
        if(h>=0)z=h+1;
        if(Math.max(overlap(c,b,a),h>=0?overlap(c,b,h):-Infinity)<-.055)continue;
        const ax=sign>0?c.ax:c.bx,ay=sign>0?c.ay:c.by;
        const mid=b.x[j]*y-b.y[j]*x;
        const left=mid+ax[a]*y-ay[a]*x,right=h>=0?mid+ax[h]*y-ay[h]*x:left;
        // An inclined bearing shifts the contact strip across the
        // thickness of the transmitting body. Do not grow it per hop.
        const lateral=Math.abs(x*v-y*u)*Math.min(b.r[j],b.halfY[j]);
        if(Math.min(left,right)>hi+lateral||Math.max(left,right)<lo-lateral)continue;
        if(dx*u+dy*v>reach(s,b,j,u,v,true)+reach(s,b,t,-u,-v,true)+.06)continue;
        if(!together(s,b,j,t,u,v))continue;
        k=a;n=h;nx=u;ny=v;best=align;
        if(align>.9999)break;
      }
      if(k<0){
        // A fresh cut initially has an exact shared edge. Narrow phase
        // correctly emits no row for two separating or tangent faces,
        // but the second grip projection may now have closed the seam.
        // Confirm old contact AND new overlap on the actual convex pieces.
        if(c.edgeHead[e]||!b.wear[j]||!b.wear[t]||
           s.planks[b.slot[j]]!==s.planks[b.slot[t]]||
           !simple(s,b,j)||!simple(s,b,t)||!this.seam(s,b,j,t,x,y))continue;
        nx=this.nx;ny=this.ny;
      }
      if(this.stamp[t]!==this.epoch){
        if(wall(w,b,t,nx,ny)){
          this.open(t,j,0);
          this.back[t]=wallImpulse(w,t,nx,ny)*m.im[held];
        }else if(b.sleep[t]){
          if(ny*m.down<.9||!(b.parentA[t]||b.parentB[t]))continue;
          this.open(t,j,0);this.back[t]=0;
        }else{
          if(m.total[t]<2)continue;
          // Revisit this one edge after its supports. Monotonic centre
          // projections rule out cycles even with more than one branch.
          this.cursor[j]=l;
          this.open(t,j,q.first[b.slot[t]]);
          j=t;continue;
        }
      }
      if(this.back[t]<0)continue;
      const depth=k<0?exitDistance(s,b,j,t,nx,ny):
        Math.max(overlap(c,b,k),n>=0?overlap(c,b,n):-Infinity);
      const closing=(b.vx[j]-b.vx[t])*nx+(b.vy[j]-b.vy[t])*ny;
      if(depth<-.055||depth<0&&closing<=0)continue;
      const push=Math.max(0,depth-gapLimit(b,j,t));
      const impulse=m.loads&&k>=0?m.rows.normal[k]+(n>=0?m.rows.normal[n]:0):0;
      // A wall has already removed its body's normal velocity. Measure
      // remaining approach BEFORE projecting the next body. Convert to
      // resolver displacement units, exactly once per bearing.
      const supported=Math.min(impulse*m.im[held],this.back[t]);
      const load=supported>0?best*(supported+Math.max(0,closing)*dt):0;
      this.back[j]=Math.max(0,this.back[j])+load;
      if(push>0||closing>0)resolve(w,b,j,t,nx,ny,push);
      if(load>0){
        const id=this.count++;
        if(id===route.capacity)route.reserve(id+1);
        route.from[id]=j;route.to[id]=t;route.row[id]=k;route.share[id]=load;
      }
    }
    return this.back[first];
  }
  // Reverse postorder distributes an upstream resultant between the
  // actual loaded branches, merging their shares on a common support.
  // The first body already receives its single load from the driver.
  transmit(w,first,force){
    const m=w.matter,c=w.solver.current,b=w.s.rigid,r=this.routes;
    this.flow[first]=force;
    for(let id=this.count-1;id>=0;id--){
      const i=r.from[id],j=r.to[id],k=r.row[id];
      const amount=this.flow[i]*(r.share[id]/this.back[i]);
      this.flow[j]+=amount;
      if(!this.flow[j])continue;
      const sign=c.i[k]===i?1:-1,x=sign*c.x[k],y=sign*c.y[k];
      const a=sign>0?c.bx:c.ax,d=sign>0?c.by:c.ay,n=mate(c,k);
      const p=a[k]*y-d[k]*x,q=n>=0?a[n]*y-d[n]*x:p;
      const offset=(p+q)*.5;
      m.loads.pinch(j,i,x,y,y*offset,-x*offset,this.flow[j],Math.abs(q-p));
    }
  }
}
