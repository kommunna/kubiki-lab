import {reach,wall,overlap,wallImpulse,mate,gapLimit,together,resolve,simple,exitDistance} from './pressure-contact.js';

// Both cursor passes have consumed the target, and bind() writes
// it afresh before the next tick. Reuse those two lanes only on joints.
function drive(m,i){
  if(m.loads){
    m.loads.joint(m,i);
    // Requested displacement of this particular anchor. link() has
    // finished using local anchors until the next bind().
    const b=m.loads.b,x=m.ax[i],y=m.ay[i];
    m.ax[i]=m.tx[i]-b.px[i]-b.cos[i]*x+b.sin[i]*y;
    m.ay[i]=m.ty[i]-b.py[i]-b.sin[i]*x-b.cos[i]*y;
  }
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

// Read the actual impulse on the opposite face, before the heuristic
// depth cap in Loads.face. A position-only wall projection proves a
// barrier but cannot by itself cause damage. A solid backing must still
// be touching, oppose the thrust and remain stationary along its axis.
function reaction(w,i,j,x,y){
  const s=w.s,b=s.rigid,m=w.matter,c=w.solver.current;
  const n=m.loads?m.rows.normal:c.n;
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

// A fast grip can move a predicted centre beyond its neighbour even
// though CCD returns it to the incident side. A backwards SAT normal
// would inject an opening velocity before CCD and lose the next row of
// the chain. Retain the old face only for an unbroken, closing contact.
export function orientGrip(w,rt,i){
  const f=rt.frame,start=f.detail?rt.time():0;
  orient(w,i);
  for(const entry of w.grip.group){
    const slot=w.s.handles.get(entry.h);
    if(slot)orient(w,w.s.slots.row[slot]);
  }
  if(f.detail)f.pinchMs+=rt.time()-start;
}

function orient(w,i){
  const s=w.s,b=s.rigid,idx=s.supportIndex,p=idx.pairs,c=w.solver.current;
  const dx=b.x[i]-b.px[i],dy=b.y[i]-b.py[i];
  const gauge=Math.min(b.r[i],b.halfY[i]);
  if(dx*dx+dy*dy<gauge*gauge||!c.old.size||!simple(s,b,i))return;
  for(let l=idx.sweep.first[b.slot[i]];l;l=p.links.next[l]){
    const e=l>>>1;
    if(!p.order[e]||!c.edgeHead[e]||!c.old.edgeHead[e])continue;
    const j=s.slots.row[l&1?p.a[e]:p.b[e]];
    if(w.matter.joint[j]||!simple(s,b,j))continue;
    const k=c.edgeHead[e]-1,old=c.old,h=old.edgeHead[e]-1;
    if(c.idA[k]!==old.idA[h]||c.idB[k]!==old.idB[h]||
       c.x[k]*old.x[h]+c.y[k]*old.y[h]>-.99)continue;
    const sign=c.i[k]===i?1:-1,x=-sign*c.x[k],y=-sign*c.y[k];
    const along=(b.px[j]-b.px[i])*x+(b.py[j]-b.py[i])*y;
    if(along<=0||along>reach(s,b,i,x,y,true)+reach(s,b,j,-x,-y,true)+.06||
       dx*x+dy*y<=0||!together(s,b,i,j,x,y))continue;
    const dist=(b.x[j]-b.x[i])*x+(b.y[j]-b.y[i])*y;
    if(dist>0)continue;
    const front=reach(s,b,i,x,y),rear=reach(s,b,j,-x,-y);
    const mid=.5*(dist+front-rear);
    const a=sign>0?c.ax:c.bx,d=sign>0?c.ay:c.by;
    for(let z=c.edgeHead[e];z;z=c.next[z-1]){
      const row=z-1;
      const shift=mid-(a[row]*x+d[row]*y);
      c.ax[row]+=shift*x;c.ay[row]+=shift*y;c.bx[row]+=shift*x;c.by[row]+=shift*y;
      c.x[row]=sign*x;c.y[row]=sign*y;c.sep[row]=dist-front-rear;
      c.n[row]=c.t[row]=0;
    }
  }
}

function recover(w,b,i,j,u,v){
  const s=w.s;
  if(!simple(s,b,i)||!simple(s,b,j))return;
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

// Seed a directed pressure path from each driven patch, after CCD.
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
    // Distant hits stay on the ordinary sweep path.
    const dx=b.px[j]-b.px[i],dy=b.py[j]-b.py[i],rad=b.radius[i]+b.radius[j]+.06;
    if(dx*dx+dy*dy>rad*rad)continue;
    // Interior pairs cannot need wall recovery. Unless a second
    // contact exists there is no support to transmit pressure either.
    const r=b.radius[j]+.06;
    const rim=b.x[j]<=r||b.y[j]<=r||b.x[j]>=w.w-r||b.y[j]>=w.h-r;
    const head=c.edgeHead[e];
    if(!rim&&(!head||m.total[j]<2))continue;
    if(!rim&&!b.wear[j]&&m.total[j]===2&&mate(c,head-1)>=0)continue;
    let solved=false;
    for(let z=head;z;z=c.next[z-1]){
      const k=z-1,sign=c.i[k]===i?1:-1;
      let x=sign*c.x[k],y=sign*c.y[k];
      const reversed=dx*x+dy*y<0;
      if(reversed){
        if(!simple(s,b,i)||!simple(s,b,j)||x*u+y*v>=-.1)continue;
        x=-x;y=-y;
      }
      const drive=x*u+y*v;
      if(drive<=.1||dx*x+dy*y<=0)continue;
      const next=mate(c,k),two=next>=0;
      if(two)z=next+1;
      let depth=reversed?exitDistance(s,b,i,j,x,y):Math.max(overlap(c,b,k),two?overlap(c,b,next):-Infinity);
      const limit=gapLimit(b,i,j);
      if(depth<-.055)continue;
      const anchored=rim&&wall(w,b,j,x,y);
      if(anchored&&depth<=limit)continue;
      const gap=dx*x+dy*y-reach(s,b,i,x,y,true)-reach(s,b,j,-x,-y,true);
      if(!together(s,b,i,j,x,y))continue;
      // A fragment can expose the next layer during the current tick.
      // Let a confirmed new hit receive positional support, but let CCD
      // account for its impact. It has no history of compression yet.
      const fresh=gap>.06;
      // A crossing under lateral sweep is not a press. If the
      // predicted plane was already buried before this tick, it may
      // point at an entirely different face. Keep the 6.3 local
      // response there unless the incident pose confirms the bearing.
      const lateral=Math.abs(y*u-x*v);
      const directed=drive>=lateral*.8;
      // Subtract the ordinary contact slop before testing residual depth.
      const seated=gap+limit>=-Math.min(1.2,.12*Math.min(b.r[i],b.halfY[i],b.r[j],b.halfY[j]));
      if(fresh){
        if(!directed)continue;
        // A newly cut chip directly on a wall must be able to turn
        // and escape. Retain the original swept response for that case.
        if(anchored&&(b.wear[i]||b.wear[j]))continue;
        if(depth<=limit||!simple(s,b,i)||!simple(s,b,j)||exitDistance(s,b,i,j,x,y)<=limit)continue;
      }
      const a=sign>0?c.ax:c.bx,d=sign>0?c.ay:c.by;
      const start=a[k]*y-d[k]*x,end=two?a[next]*y-d[next]*x:start;
      let backstop,chain=false;
      if(anchored)backstop=wallImpulse(w,j,x,y)*m.im[i];
      else{
        if(directed&&seated){
          const origin=b.x[i]*y-b.y[i]*x;
          backstop=m.path.project(w,i,j,x,y,origin+Math.min(start,end)-.055,origin+Math.max(start,end)+.055,dt);
          chain=backstop>=0;
        }
        if(!chain){
          if(fresh||reversed)continue;
          backstop=reaction(w,i,j,x,y)*m.im[i];
          if(backstop<0)continue;
        }else{
          depth=reversed?exitDistance(s,b,i,j,x,y):Math.max(overlap(c,b,k),two?overlap(c,b,next):-Infinity);
        }
      }
      const push=depth-limit;
      if(push<=0)continue;
      if(!fresh&&!reversed&&m.loads&&backstop>0){
        const normal=(m.rows.normal[k]+(two?m.rows.normal[next]:0))*m.im[i];
        const closing=Math.max(0,(b.vx[i]-b.vx[j])*x+(b.vy[i]-b.vy[j])*y);
        const impulse=Math.max(0,Math.min(normal,backstop,drive));
        const blocked=.5*Math.min(impulse,push);
        // Keep the 6.3 direct clamp calibration. On a longer path
        // neither the link budget nor the requested travel may be
        // multiplied by the number of bodies carrying the same load.
        const effort=chain?Math.max(0,Math.min(m.ax[i]*x+m.ay[i]*y,
          drive+blocked,impulse+closing*dt+blocked)):impulse+blocked;
        const force=impulse>0?effort/dt:0;
        const width=Math.abs(start-end),offset=(start+end)*.5;
        m.loads.pinch(i,j,-x,-y,y*offset,-x*offset,force,width);
        const back=offset-((b.x[j]-b.x[i])*y-(b.y[j]-b.y[i])*x);
        m.loads.pinch(j,i,x,y,y*back,-x*back,force,width);
        if(chain&&force>0)m.path.transmit(w,j,force);
      }
      resolve(w,b,i,j,x,y,push);
      solved=true;
    }
    if(rim&&!solved&&Math.max(Math.abs(u),Math.abs(v))>.3*Math.min(b.r[i],b.r[j],b.halfY[i],b.halfY[j]))
      recover(w,b,i,j,u,v);
  }
}
