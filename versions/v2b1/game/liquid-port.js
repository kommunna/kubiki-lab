import {Boundary} from '../physics/rigid/boundary.js';
import {DISC} from '../physics/core/store.js';

// FLIP uses px/tick. Query the same exposed faces as sand and CCD.
// Buoyancy integrates the submerged sections once. Dynamic normal exchange
// is accumulated per rigid body, after the parcel solve (including spin).
export class LiquidPort {
  edge=new Boundary();
  hit={nx:0,ny:0,depth:0};
  pending=new Map();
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
    let out=this.pending.get(o);
    if(!out)this.pending.set(o,out={x:0,y:0,t:0});
    out.x-=ax*impulse;out.y-=ay*impulse;out.t-=arm*impulse;
    return impulse/weight;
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
    this.pending.clear();
  }
}
