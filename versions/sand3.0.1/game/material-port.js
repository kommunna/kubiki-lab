import {BOX, DISC, WOOD} from '../physics/core/store.js';
import {tiny} from '../physics/materials/timber.js';
import {distribute,maskFor} from './shape-adapter.js';

// Only material fields cross this boundary. Physics owns mass and topology.
// Thermal erosion and explicit editor cuts still originate in the game.
export function board(port,o,i){
  const a=o.art,s=port.s,b=s.rigid,k=b.slot[i],d=a.s*port.scale/18;
  const m=a.mesh,source=a.sheet?.source,box=source?.box;
  b.grain[i]=Shapes.grainAngle(o);
  if(!source)return;
  s.planks[k]={seed:source.seed,w:(box.right-box.left)*d/2,h:(box.bottom-box.top)*d/2,
    field:null,sheet:a.sheet,scale:d};
  s.stock.x[k]=((m?.cx??9*a.width)-(box.left+box.right)/2)*d;
  s.stock.y[k]=((m?.cy??9*a.height)-(box.top+box.bottom)/2)*d;
  if(o.origin==='fragment'){
    const chip=+tiny(Shapes.area2(o)*port.scale**2,b.r[i],b.halfY[i]);
    s.materials.chips+=chip-s.stock.chip[k];s.stock.chip[k]=chip;
    if(s.stock.born[k]<0)s.stock.born[k]=port.rt.clock.tick;
  }
}
export function splitBoard(port,change){
  const {sim,s}=port,b=s.rigid,{parent,source,parts,d}=change;
  distribute(change);
  // Reuse the game's partitioning of the original sparse heat, moisture,
  // burning and charcoal maps. The retained physical handle comes first.
  const meshes=[],groups=[];
  for(const {i,g,cells} of parts){
    const m=maskFor(s,i,source.cx+g.cx/d,source.cy+g.cy/d,d,cells);
    meshes.push(m);groups.push(cells);
  }
  const created=Shapes.replace(sim,parent,source,groups,'edit',meshes);
  for(let n=0;n<parts.length;n++){
    const o=created[n],i=parts[n].i;
    o.origin='fragment';o.art.torn=true;o.art.fractures=(o.art.fractures||0)+1;
    delete o.art.chipAge;delete o.art.fade;
    port.adopt(o,i);
    port.massView(o,i);
    port.publish(i);
  }
}
export function updateMetal(port,i,a){
  const {s,sim}=port,b=s.rigid,o=port.owners[b.slot[i]],art=o.art;
  const rec=port.records.get(o),d=art.s*port.scale/18;
  if(!rec.rest)rec.rest={mesh:art.mesh,width:art.width,height:art.height};
  const rest=rec.rest;
  if(a.beam?.quiet&&!a.beam.plastic){
    if(rest.mesh)restoreMesh(port,i,o,rest.mesh);
    else resetBox(port,i,o,rest.width,rest.height);
    rec.rest=null;
  }else if(b.shape[i]===BOX&&!art.mesh){
    resetBox(port,i,o,b.r[i]*2/(18*d),b.halfY[i]*2/(18*d));
    rec.rest=null;
  }else{
    const m=rest.mesh;
    const cx=(m?.cx??9*rest.width)+(a.beam?.cx||0)/d;
    const cy=(m?.cy??9*rest.height)+(a.beam?.cy||0)/d;
    restoreMesh(port,i,o,maskFor(s,i,cx,cy,d));
    if(a.beam?.quiet||!a.beam)rec.rest=null;
  }
  port.adopt(o,i);port.massView(o,i);
}
function restoreMesh(port,i,o,m){
  const s=port.s,b=s.rigid;
  Shapes.rebuild(port.sim,o,m,{x:b.x[i]/port.scale,y:b.y[i]/port.scale},b.angle[i],{...o.velocity},o.angularVelocity);
}
function resetBox(port,i,o,width,height){
  const {Body,Bodies}=RigidBodies;
  const art=o.art;
  port.sim.origin150?.refit(o);
  const old=o.angle,position={...o.position};
  const template=Bodies.rectangle(0,0,width*art.s,height*art.s,
    {chamfer:{radius:.196*Math.min(width,height)*art.s,quality:4}});
  Body.place(o,0,{x:0,y:0});
  o.parts.length=1;o.circleRadius=0;
  Body.setVertices(o,template.vertices.map(({x,y})=>({x,y})));
  Body.place(o,old,position);
  art.mesh=null;art.width=width;art.height=height;
}
