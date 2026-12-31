import {DISC} from '../core/store.js';

// Both cursor passes have consumed the target, and bind() writes
// it afresh before the next tick. Reuse those two lanes only on joints.
function drive(m,i){
  if(m.loads)m.loads.joint(m,i);
  m.tx[i]=m.ux[i]-m.baseX[i];m.ty[i]=m.uy[i]-m.baseY[i];
}

export function recordDrive(w,i){
  const m=w.matter,group=w.grip.group,s=w.s;
  drive(m,i);
  for(let n=0;n<group.length;n++){
    const slot=s.handles.get(group[n].h);
    if(slot)drive(m,s.slots.row[slot]);
  }
}

export function projectGrip(w,rt,i,dt){
  const f=rt.frame,start=f.detail?rt.time():0;
  const group=w.grip.group,s=w.s;
  pinch(w,i,dt);
  for(let n=0;n<group.length;n++){
    const slot=s.handles.get(group[n].h);
    if(slot)pinch(w,s.slots.row[slot],dt);
  }
  if(f.detail){
    const elapsed=rt.time()-start;
    f.pinchMs+=elapsed;f.solve+=elapsed;
  }
}

// Distance from the centre to a real boundary in world direction (x,y).
// Used only for a pressure path from a grab, never for broad-phase pairs.
function reach(s,b,i,x,y,initial=false){
  if(b.shape[i]===DISC)return b.r[i];
  const turned=initial&&b.pa[i]!==b.angle[i];
  const c=turned?Math.cos(b.pa[i]):b.cos[i],sn=turned?Math.sin(b.pa[i]):b.sin[i];
  const u=x*c+y*sn,v=y*c-x*sn;
  if(!b.geometry[i])return Math.abs(u)*b.r[i]+Math.abs(v)*b.halfY[i];
  const p=s.shapes[b.geometry[i]].points;
  let d=-Infinity;
  for(let n=0;n<p.length;n+=2)d=Math.max(d,u*p[n]+v*p[n+1]);
  return d;
}

function wall(w,b,i,x,y){
  let dx=0,dy=0,gap;
  if(Math.abs(x)>.9){
    dx=Math.sign(x);gap=x>0?w.w-b.x[i]:b.x[i];
  }else if(Math.abs(y)>.9){
    dy=Math.sign(y);gap=y>0?w.h-b.y[i]:b.y[i];
  }else return false;
  return gap<=b.radius[i]+.06&&gap<=reach(w.s,b,i,dx,dy)+.06;
}

// An incident edge is still indexed by its proxy after the CCD query.
// A and B refer to the same contact midpoint at prediction. Their final
// difference measures translation relative to that pose, even for sleepers.
function overlap(c,b,k){
  const i=c.i[k],j=c.j[k];
  return -c.sep[k]+c.x[k]*(b.x[i]+c.ax[k]-b.x[j]-c.bx[k])+
    c.y[k]*(b.y[i]+c.ay[k]-b.y[j]-c.by[k]);
}

// Read the actual impulse on the opposite face, before the heuristic
// depth cap in Loads.face. A position-only wall projection proves a
// barrier but cannot by itself cause damage. A solid backing must still
// be touching, oppose the thrust and remain stationary along its axis.
function reaction(w,i,j,x,y){
  const s=w.s,b=s.rigid,m=w.matter,c=w.solver.current;
  const n=m.loads?m.rows.normal:c.n;
  if(wall(w,b,j,x,y)){
    let sum=0;
    if(m.loads&&!b.sleep[j]){
      // Wall rows follow active rank. Sand rows are appended last.
      // No wall map, per-body clear or scan of all contacts is needed.
      let lo=c.rigidEnd,hi=c.size;
      while(lo<hi){
        const mid=(lo+hi)>>>1;
        if(c.grain[mid]||b.pos[c.i[mid]]>=b.pos[j])hi=mid;
        else lo=mid+1;
      }
      for(let k=lo;k<c.size&&c.i[k]===j&&c.j[k]<0&&!c.grain[k];k++){
        const align=x*c.x[k]+y*c.y[k];
        if(align>.9)sum+=Math.max(0,n[k])*align;
      }
    }
    return sum;
  }
  if(Math.abs(x*(b.x[j]-b.px[j])+y*(b.y[j]-b.py[j]))>.35)return -1;
  const index=s.supportIndex,q=index.sweep,p=index.pairs;
  let sum=0;
  for(let l=q.first[b.slot[j]];l;l=p.links.next[l]){
    const e=l>>>1;
    if(!p.order[e])continue;
    const t=s.slots.row[l&1?p.a[e]:p.b[e]];
    if(t===i||m.joint[t])continue;
    for(let z=c.edgeHead[e];z;z=c.next[z-1]){
      const k=z-1,align=(c.i[k]===j?1:-1)*(x*c.x[k]+y*c.y[k]);
      if(align<.94||n[k]<=0||overlap(c,b,k)<-.055)continue;
      if(!b.sleep[t]&&!wall(w,b,t,x,y)&&
         (Math.abs(x*(b.x[t]-b.px[t])+y*(b.y[t]-b.py[t]))>.15||b.quiet[t]<2))continue;
      sum+=n[k]*align;
    }
  }
  return sum>0?sum:-1;
}

function resolve(w,b,i,j,x,y,push){
  const m=w.matter;
  b.x[i]-=x*push;b.y[i]-=y*push;
  m.deltaX[i]-=x*push;m.correction[i]-=y*push;
  const closing=(b.vx[i]-b.vx[j])*x+(b.vy[i]-b.vy[j])*y;
  if(closing>0){b.vx[i]-=x*closing;b.vy[i]-=y*closing}
  m.guard.wall(w,b,i);
}

// A newly cut or rotating face may select a lateral SAT axis during
// prediction. Intersect the actual planes at the final angles to find
// the first exit opposite the drive. A lateral escape separates on at
// least one axis and must remain free. Only simple convex leaves qualify.
function exitDistance(s,b,i,j,x,y){
  const dx=b.x[j]-b.x[i],dy=b.y[j]-b.y[i];
  let depth=Infinity;
  for(let side=0;side<2;side++){
    const t=side?j:i,n=s.shapes[b.geometry[t]]?.root.norm;
    for(let k=0;k<(n?n.length:4);k+=2){
      const u=n?n[k]:+(k===0),v=n?n[k+1]:+(k===2);
      let nx=b.cos[t]*u-b.sin[t]*v,ny=b.sin[t]*u+b.cos[t]*v;
      if(nx*x+ny*y<0){nx=-nx;ny=-ny}
      const d=nx*dx+ny*dy;
      const front=reach(s,b,i,nx,ny)+reach(s,b,j,-nx,-ny)-d;
      if(front<=0||reach(s,b,i,-nx,-ny)+reach(s,b,j,nx,ny)+d<=0)return 0;
      const rate=nx*x+ny*y;
      if(rate>1e-8)depth=Math.min(depth,front/rate);
    }
  }
  return depth;
}

function recover(w,b,i,j,u,v){
  const s=w.s;
  if(b.shape[i]===DISC||b.shape[j]===DISC||
     b.geometry[i]&&!s.shapes[b.geometry[i]].small||
     b.geometry[j]&&!s.shapes[b.geometry[j]].small)return;
  const x=Math.abs(u)>Math.abs(v)?Math.sign(u):0,y=x?0:Math.sign(v);
  const old=(b.px[j]-b.px[i])*x+(b.py[j]-b.py[i])*y;
  const gap=(b.x[j]-b.x[i])*x+(b.y[j]-b.y[i])*y;
  if(old<=0||old-gap<.35||!wall(w,b,j,x,y))return;
  if(old>reach(s,b,i,x,y,true)+reach(s,b,j,-x,-y,true)+.06)return;
  // Only an actual approach from the incident side. In particular
  // a body dragged across the top of a pile cannot catch a rear corner.
  const tx=(b.px[j]-b.px[i])*y-(b.py[j]-b.py[i])*x;
  if(tx>=reach(s,b,i,y,-x,true)+reach(s,b,j,-y,x,true)||
     -tx>=reach(s,b,i,-y,x,true)+reach(s,b,j,y,-x,true))return;
  const depth=exitDistance(s,b,i,j,x,y);
  if(depth>.3&&depth<=old-gap+.5+b.radius[i]*Math.abs(b.angle[i]-b.pa[i])+
      b.radius[j]*Math.abs(b.angle[j]-b.pa[j]))
    resolve(w,b,i,j,x,y,depth-.18);
}

// A single, unilateral correction after the second cursor constraint and
// CCD. Follow only the grabbed body's contact edges, never an entire island.
function pinch(w,i,dt){
  const m=w.matter,b=w.s.rigid,s=w.s,c=w.solver.current;
  const index=s.supportIndex,q=index.sweep,p=index.pairs;
  const u=m.tx[i],v=m.ty[i];
  if(u*u+v*v<.01)return;
  for(let l=q.first[b.slot[i]];l;l=p.links.next[l]){
    const e=l>>>1;
    if(!p.order[e])continue;
    const j=s.slots.row[l&1?p.a[e]:p.b[e]];
    if(m.joint[j])continue;
    // A squeeze has an incident side at the start of the tick.
    // New hits from a distance stay on the ordinary sweep path.
    const dx=b.px[j]-b.px[i],dy=b.py[j]-b.py[i],rad=b.radius[i]+b.radius[j]+.06;
    if(dx*dx+dy*dy>rad*rad)continue;
    // Interior pairs cannot need wall recovery. Unless a second
    // contact exists there is no support to transmit pressure either.
    const r=b.radius[j]+.06;
    const rim=b.x[j]<=r||b.y[j]<=r||b.x[j]>=w.w-r||b.y[j]>=w.h-r;
    const head=c.edgeHead[e];
    if(!rim&&(!head||m.total[j]<2))continue;
    let solved=false;
    for(let z=head;z;z=c.next[z-1]){
      const k=z-1,sign=c.i[k]===i?1:-1;
      const x=sign*c.x[k],y=sign*c.y[k],drive=x*u+y*v;
      if(drive<=.1)continue;
      if(dx*x+dy*y<=0)continue;
      if(!rim&&Math.abs(x*(b.x[j]-b.px[j])+y*(b.y[j]-b.py[j]))>.35)continue;
      const a=sign>0?c.ax:c.bx,d=sign>0?c.ay:c.by;
      const next=c.next[k]-1;
      const two=next>=0&&c.feature[next]===c.feature[k]&&c.x[next]===c.x[k]&&c.y[next]===c.y[k];
      const depth=Math.max(overlap(c,b,k),two?overlap(c,b,next):-Infinity);
      const span=Math.min(b.r[i],b.halfY[i],b.r[j],b.halfY[j]);
      const push=depth-Math.min(.18,.05*span);
      if(push<=0)continue;
      const gap=dx*x+dy*y-reach(s,b,i,x,y,true)-reach(s,b,j,-x,-y,true);
      if(gap>.06)continue;
      const backstop=reaction(w,i,j,x,y);
      if(backstop<0)continue;
      const tangent=(b.x[j]-b.x[i])*y-(b.y[j]-b.y[i])*x;
      if(tangent>=reach(s,b,i,y,-x)+reach(s,b,j,-y,x)||
         -tangent>=reach(s,b,i,-y,x)+reach(s,b,j,y,-x))continue;
      if(m.loads&&backstop>0){
        const normal=m.rows.normal[k]+(two?m.rows.normal[next]:0);
        // Both faces carry the same through-load. Converting to the
        // change in velocity of the driver makes the calibration
        // independent of which body is the piece of timber.
        const impulse=Math.max(0,Math.min(normal*m.im[i],backstop*m.im[i],drive));
        // Half the rejected positional displacement represents the
        // blocked half of the two-body correction. Bound that addition
        // by the measured reaction so overlap alone cannot do work.
        const force=(impulse+.5*Math.min(impulse,push))/dt;
        const width=two?Math.abs((a[k]-a[next])*y-(d[k]-d[next])*x):0;
        const tx=two ? .5*(a[k]+a[next]):a[k],ty=two ? .5*(d[k]+d[next]):d[k];
        const offset=tx*y-ty*x;
        m.loads.pinch(i,j,-x,-y,y*offset,-x*offset,force,width);
        const back=offset-tangent;
        m.loads.pinch(j,i,x,y,y*back,-x*back,force,width);
      }
      resolve(w,b,i,j,x,y,push);
      solved=true;
      if(two)z=next+1;
    }
    if(rim&&!solved&&Math.max(Math.abs(u),Math.abs(v))>.3*Math.min(b.r[i],b.r[j],b.halfY[i],b.halfY[j]))
      recover(w,b,i,j,u,v);
  }
}
