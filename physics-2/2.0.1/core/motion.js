import {DISC} from './store.js';

// Swept bounds are valid for linear centre motion with a simultaneous turn.
// An arc departs from its endpoint chord by at most R * angle² / 8.
// For large turns the circumscribed circle is a tighter independent bound.
export function bounds(out,k,b,i,x0,y0,angle0){
  const x=b.x[i],y=b.y[i],r=b.r[i];
  let loX=Math.min(x,x0),loY=Math.min(y,y0),hiX=Math.max(x,x0),hiY=Math.max(y,y0);
  if(b.shape[i]===DISC){
    out.l[k]=loX-r;out.t[k]=loY-r;out.h[k]=hiX+r;out.d[k]=hiY+r;
    return;
  }
  const a=b.angle[i],s=b.halfY[i],c=Math.abs(Math.cos(a)),v=Math.abs(Math.sin(a));
  const ex=c*r+v*s,ey=v*r+c*s;
  if(a===angle0){
    out.l[k]=loX-ex;out.t[k]=loY-ey;out.h[k]=hiX+ex;out.d[k]=hiY+ey;return;
  }
  const u=Math.abs(Math.cos(angle0)),w=Math.abs(Math.sin(angle0));
  const px=u*r+w*s,py=w*r+u*s,rad=Math.sqrt(r*r+s*s);
  const pad=rad*(a-angle0)**2/8+1e-10;
  out.l[k]=Math.max(loX-rad,Math.min(x0-px,x-ex)-pad);
  out.h[k]=Math.min(hiX+rad,Math.max(x0+px,x+ex)+pad);
  out.t[k]=Math.max(loY-rad,Math.min(y0-py,y-ey)-pad);
  out.d[k]=Math.min(hiY+rad,Math.max(y0+py,y+ey)+pad);
}

export class Motion {
  constructor(){this.id='rigid'}
  step(rt,tick,dt){
    const s=rt.store, p=s.slots, out=rt.index.sweep;
    out.reserve(s.next);
    let active=0;
    // The preview retraces its route, so the open world stays visible.
    // This parameter belongs to the fixture and never depends on frame load.
    const delta=rt.scene.reverseEvery&&Math.floor(tick/rt.scene.reverseEvery)%2?-dt:dt;
    for(let layer=1;layer<=3;layer++){
      const b=s.layers[layer],rigid=layer===1;
      for(let i=0;i<b.size;i++){
        const k=b.slot[i],x=b.x[i],y=b.y[i],a=rigid?b.angle[i]:0;
        const vx=b.vx[i],vy=b.vy[i],w=rigid?b.spin[i]:0;
        const moving=vx!==0||vy!==0||w!==0;
        // A stopped object must lose the previous sweep on the next tick.
        if(!moving&&!out.travel[k]&&!p.queued[k])continue;
        if(moving){
          b.x[i]=x+vx*delta;b.y[i]=y+vy*delta;
          if(w)b.angle[i]=a+w*delta;
          active++;
        }
        bounds(out,k,b,i,x,y,a);
        out.travel[k]=+moving;s.touch(k);
      }
    }
    rt.active=active;
    if(active)s.version++;
  }
}

// Fixture input, not a cursor constraint. The handle is resolved once per scene.
export class ScriptInput {
  constructor(){this.id='input'}
  reset(rt){
    this.targets=rt.scene.commands.map(c=>rt.store.slots.id[rt.store.rigid.slot[c.body]]||0);
  }
  command(rt,c){
    if(c.action!=='sweep')return;
    const s=rt.store,k=s.handles.get(this.targets[rt.nextCommand-1]);
    if(k)s.rigid.vx[s.slots.row[k]]=c.vx;
  }
  step(){}
}
