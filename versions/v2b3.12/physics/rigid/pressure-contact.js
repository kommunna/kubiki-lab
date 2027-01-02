import {DISC} from '../core/store.js';

// Distance from the centre to a real boundary in world direction (x,y).
// Used only for a pressure path from a grab, never for broad-phase pairs.
export function reach(s,b,i,x,y,initial=false){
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

export function wall(w,b,i,x,y){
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
export function overlap(c,b,k){
  const i=c.i[k],j=c.j[k];
  return -c.sep[k]+c.x[k]*(b.x[i]+c.ax[k]-b.x[j]-c.bx[k])+
    c.y[k]*(b.y[i]+c.ay[k]-b.y[j]-c.by[k]);
}

export function wallImpulse(w,j,x,y){
  const m=w.matter,b=w.s.rigid,c=w.solver.current,n=m.rows.normal;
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

// The two witnesses of a clipped face represent one force and one gap.
export function mate(c,k){
  const n=c.next[k]-1;
  return n>=0&&c.feature[n]===c.feature[k]&&c.x[n]===c.x[k]&&c.y[n]===c.y[k]?n:-1;
}

export function gapLimit(b,i,j){
  return Math.min(.18,.05*Math.min(b.r[i],b.halfY[i],b.r[j],b.halfY[j]));
}

export function together(s,b,i,j,x,y){
  const tangent=(b.x[j]-b.x[i])*y-(b.y[j]-b.y[i])*x;
  return tangent<reach(s,b,i,y,-x)+reach(s,b,j,-y,x)&&
        -tangent<reach(s,b,i,-y,x)+reach(s,b,j,y,-x);
}

export function resolve(w,b,i,j,x,y,push){
  const m=w.matter;
  b.x[i]-=x*push;b.y[i]-=y*push;
  m.deltaX[i]-=x*push;m.correction[i]-=y*push;
  const closing=(b.vx[i]-b.vx[j])*x+(b.vy[i]-b.vy[j])*y;
  if(closing>0){b.vx[i]-=x*closing;b.vy[i]-=y*closing}
  m.guard.wall(w,b,i);
}

export function simple(s,b,i){
  return b.shape[i]!==DISC&&(!b.geometry[i]||s.shapes[b.geometry[i]].small);
}

// A newly cut or rotating face may select a lateral SAT axis during
// prediction. Intersect the actual planes at the final angles to find
// the first exit opposite the drive. A lateral escape separates on at
// least one axis and must remain free. Only simple convex leaves qualify.
export function exitDistance(s,b,i,j,x,y){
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
