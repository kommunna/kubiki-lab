import {Boundary} from '../physics/rigid/boundary.js';
import {DISC} from '../physics/core/store.js';

// FLIP uses px/tick. Query the same exposed faces as sand and CCD.
// Buoyancy integrates the submerged sections once. Dynamic normal exchange
// is accumulated per rigid body, after the parcel solve (including spin).
export class LiquidPort {
  edge=new Boundary();
  hit={nx:0,ny:0,depth:0};
  pending=new Map();
  pool=[];
  impulses(o){
    let out=this.pending.get(o);
    if(!out){
      out=this.pool.pop()||{x:0,y:0,t:0};
      this.pending.set(o,out)
    }
    return out
  }
  constructor(port){this.port=port}
  query(o,u,v,r){
    const {port,edge,hit}=this,entry=port.records.get(o);
    if(!entry||entry.mesh!==o.art.mesh)return o.art.mesh&&Shapes.probe(o,u,v,r);
    const s=port.s,b=s.rigid,i=s.slots.row[entry.k],z=port.scale;
    const g=s.shapes[b.geometry[i]];
    const x=u*z-entry.cx,y=v*z-entry.cy;
    let gap;
    if(g){
      gap=edge.sample(g.root,x,y);
      hit.nx=edge.nx;hit.ny=edge.ny;
    }else if(b.shape[i]===DISC){
      const l=Math.hypot(x,y);
      gap=l-b.r[i];hit.nx=l?x/l:1;hit.ny=l?y/l:0;
    }else{
      const dx=Math.abs(x)-b.r[i],dy=Math.abs(y)-b.halfY[i];
      const a=Math.max(0,dx),c=Math.max(0,dy),l=Math.hypot(a,c);
      gap=l+Math.min(0,Math.max(dx,dy));
      hit.nx=(x<0?-1:1)*(l?a/l:+(dx>dy));
      hit.ny=(y<0?-1:1)*(l?c/l:+(dy>=dx));
    }
    hit.depth=r-gap/z;
    return hit.depth>0?hit:null;
  }
  // Conservative advancement over a relative chord. Distance to the
  // exposed boundary is a safe step even across a decomposition seam.
  cast(o,x,y,tx,ty,r,p){
    const {min,max}=o.bounds;
    if(Math.max(x,tx)<min.x-r||Math.min(x,tx)>max.x+r||
       Math.max(y,ty)<min.y-r||Math.min(y,ty)>max.y+r)return false;
    const entry=this.port.records.get(o);
    if(!entry||entry.mesh!==o.art.mesh)return false;
    const {s,scale:z}=this.port,i=s.slots.row[entry.k];
    const g=s.shapes[s.rigid.geometry[i]];
    const dx=tx-x,dy=ty-y,len=Math.hypot(dx,dy);
    if(!len)return false;
    const c=Math.cos(o.angle),sn=Math.sin(o.angle),edge=this.edge;
    for(let d=0;d<len;){
      const u=x+dx*(d/len)-o.position.x,v=y+dy*(d/len)-o.position.y;
      const a=u*c+v*sn,b=v*c-u*sn;
      let gap,nx,ny;
      if(g){
        gap=edge.sample(g.root,a*z-entry.cx,b*z-entry.cy)/z;
        nx=edge.nx;ny=edge.ny
      }else{
        const q=this.query(o,a,b,len+r);
        if(!q)return false;
        gap=len+r-q.depth;nx=q.nx;ny=q.ny
      }
      const ax=c*nx-sn*ny,ay=sn*nx+c*ny;
      if(gap<=r*.001){
        if(!d&&gap<0||ax*dx+ay*dy>=0)return false;
        p.x=o.position.x+u+ax*(r*.999-gap);
        p.y=o.position.y+v+ay*(r*.999-gap);
        return true
      }
      d+=gap
    }
    return false
  }
  relative(o,p,dx,dy,ax,ay,velocity){
    // Include momentum already delivered by preceding parcels. Repeated
    // projections see the same surface velocity as a single coupled solve.
    const sum=this.pending.get(o);
    const vx=velocity.x+(sum?sum.x*o.inverseMass:0);
    const vy=velocity.y+(sum?sum.y*o.inverseMass:0);
    const spin=o.angularVelocity+(sum?sum.t*o.inverseInertia:0);
    return (p.vx-vx+dy*spin)*ax+(p.vy-vy-dx*spin)*ay;
  }
  exchange(o,p,dx,dy,ax,ay,v,r){
    if(o.isStatic||o.pocket)return v;
    const weight=.0011*Math.PI*r*r*(p.density||1);
    const arm=dx*ay-dy*ax;
    const impulse=v*weight/(1+weight*(o.inverseMass+arm*arm*o.inverseInertia));
    const out=this.impulses(o);
    out.x-=ax*impulse;out.y-=ay*impulse;out.t-=arm*impulse;
    return impulse/weight;
  }
  // Only dissipate incoming normal motion against a compacted patch.
  // Accumulated impulses include all previous contacts in the patch.
  // Never push a receding or stationary wall, or override the grip.
  compress(o,dx,dy,nx,ny,r,excess){
    if(o.isStatic||o.pocket||o.isSleeping)return;
    const arm=dx*ny-dy*nx;
    let v=this.pending.get(o);
    const speed=o.velocity.x*nx+o.velocity.y*ny+o.angularVelocity*arm+
      (v?(v.x*nx+v.y*ny)*o.inverseMass+v.t*arm*o.inverseInertia:0);
    if(speed<=0)return;
    const mass=.0011*4*r*r*excess;
    const impulse=speed/(1/mass+o.inverseMass+arm*arm*o.inverseInertia);
    if(!v)v=this.impulses(o);
    v.x-=nx*impulse;v.y-=ny*impulse;v.t-=arm*impulse
  }
  flush(){
    for(const [o,a] of this.pending){
      if(!this.port.sim.hasBody(o)||o.isStatic)continue;
      const dx=a.x*o.inverseMass,dy=a.y*o.inverseMass;
      const spin=a.t*o.inverseInertia;
      if(o.isSleeping&&dx*dx+dy*dy+spin*spin*o.area<.0004)continue;
      Contacts.Sleeping.set(o,false);
      RigidBodies.Body.setVelocity(o,{x:o.velocity.x+dx,y:o.velocity.y+dy});
      RigidBodies.Body.setAngularVelocity(o,o.angularVelocity+spin);
    }
    for(const a of this.pending.values()){
      a.x=a.y=a.t=0;
      this.pool.push(a)
    }
    this.pending.clear();
  }
}
