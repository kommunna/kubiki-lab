import {BOX, DISC, POLYGON} from '../physics/core/store.js';
import {compile} from '../physics/rigid/geometry.js';
import {contains} from '../physics/rigid/contour.js';
import {outline} from '../physics/materials/profiles.js';

// Extract the external rings once on a topology edit. The clockwise edge
// rule separates two holes meeting at a corner. No triangles or hull fill.
function trace(mask) {
  const edges=Shapes.boundary(mask),out=new Map(),loops=[];
  for(const [x,y,u,v] of edges){
    const from=x+y*65536;
    let a=out.get(from);
    if(!a)out.set(from,a=[]);
    a.push([u,v]);
  }
  while(out.size){
    const start=out.keys().next().value;
    let k=start,dx=0,dy=0;
    const ring=[];
    do {
      const y=Math.round(k/65536),x=k-y*65536,a=out.get(k);
      if(!a)throw Error('Разомкнутая граница маски');
      const n=a.length===1||dx*(a[0][1]-y)-dy*(a[0][0]-x)>0?0:1;
      const [u,v]=a.splice(n,1)[0];
      if(!a.length)out.delete(k);
      if(!ring.length||u-x!==dx||v-y!==dy)ring.push([x,y]);
      dx=u-x;dy=v-y;k=u+v*65536;
    }while(k!==start);
    loops.push(ring);
  }
  return loops;
}

function signed(p){
  let sum=0;
  for(let i=0,j=p.length-2;i<p.length;j=i,i+=2)sum+=p[j]*p[i+1]-p[j+1]*p[i];
  return sum;
}
export function geometry(o,scale) {
  const a=o.art,m=a?.mesh,d=(a?.s||1)*scale/18;
  const w=(a?.width||1)*9*d,h=(a?.height||1)*9*d;
  if(!m)return o.circleRadius?{kind:DISC,x:o.circleRadius*scale,y:o.circleRadius*scale}:
    {kind:BOX,x:w,y:h};
  if(m.primitive==='ellipse'&&Math.abs(w-h)<1e-8)return {kind:DISC,x:w,y:w};
  if(!m.loops&&!m.rim&&m.rects.length===1&&m.primitive!=='ellipse')return {kind:BOX,x:w,y:h};
  let rings;
  if(m.primitive==='ellipse'||m.primitive==='ring'){
    const p=[];
    for(let i=0;i<40;i++){const t=2*Math.PI*i/40;p.push(w*Math.cos(t),h*Math.sin(t))}
    rings=[p];
    if(m.inner)rings.push(p.map(v=>v*m.inner));
  }else{
    rings=(m.loops||(m.rim?[m.rim]:trace(m))).map(row=>{
      const p=[];
      for(const [x,y] of row)p.push((x-m.cx)*d,(y-m.cy)*d);
      return p;
    }).filter(p=>p.length>5&&Math.abs(signed(p))>1e-12);
    rings.sort((a,b)=>Math.abs(signed(b))-Math.abs(signed(a)));
  }
  const g=compile(rings[0],rings.slice(1));
  return {kind:POLYGON,x:g.x,y:g.y,g};
}

// Local cell keys stay in the original sheet frame across every cut.
// Editor masks and temperature are not physics proxies. Clip the visible
// edge and liquid contacts to the exact floating-point contour.
export function maskFor(s,i,cx,cy,d,cells){
  const b=s.rigid,shape=s.shapes[b.geometry[i]];
  const loops=(shape?.visual||outline(s,i)).map(p=>{
    const loop=[];
    for(let u=0;u<p.length;u+=2)loop.push([cx+p[u]/d,cy+p[u+1]/d]);
    return loop;
  });
  const left=cx+(shape?.root.l??-b.r[i])/d,right=cx+(shape?.root.h??b.r[i])/d;
  const top=cy+(shape?.root.t??-b.halfY[i])/d,bottom=cy+(shape?.root.d??b.halfY[i])/d;
  const rects=[];
  if(shape)for(const leaf of shape.leaves){
    const points=[];
    for(let z=0;z<leaf.part.length;z+=2)points.push([cx+leaf.part[z]/d,cy+leaf.part[z+1]/d]);
    rects.push({points});
  }else rects.push({x:left,y:top,w:right-left,h:bottom-top});
  if(!cells){
    cells=new Set();
    for(let y=Math.floor(top);y<bottom;y++)for(let x=Math.floor(left);x<right;x++){
      const u=(x+.5-cx)*d,v=(y+.5-cy)*d;
      if(shape?inside(shape,u,v):Math.abs(u)<=b.r[i]&&Math.abs(v)<=b.halfY[i])cells.add(x+y*65536);
    }
  }
  if(!cells.size)cells.add(Math.floor(cx)+65536*Math.floor(cy));
  // Keep the map extent integral for thermal rasters, even when the cut
  // passes through a boundary cell. The render path still uses loops.
  let L=Math.floor(left),T=Math.floor(top),R=Math.ceil(right),B=Math.ceil(bottom);
  for(const id of cells){
    const y=Math.round(id/65536),x=id-65536*y;
    L=Math.min(L,x);R=Math.max(R,x+1);T=Math.min(T,y);B=Math.max(B,y+1);
  }
  return {cells,rects,cx,cy,loops,rim:loops[0],exact:true,left:L,top:T,right:R,bottom:B,
    metric:{area:(shape?.area??4*b.r[i]*b.halfY[i])/(d*d)}};
}
function inside(g,x,y){
  if(!contains(g.points,x,y))return false;
  for(let j=1;j<g.rings.length;j++)if(contains(g.rings[j],x,y))return false;
  return true;
}
export function distribute(change){
  const {source,parts,d}=change;
  for(const key of source.cells){
    const y=Math.round(key/65536),x=key-65536*y;
    const u=(x+.5-source.cx)*d,v=(y+.5-source.cy)*d;
    let best=Infinity,owner;
    for(const piece of parts){
      const g=piece.g,dx=u-g.cx,dy=v-g.cy;
      if(inside(g,dx,dy)){owner=piece;break}
      const dist=Math.max(0,g.root.l-dx,dx-g.root.h)**2+Math.max(0,g.root.t-dy,dy-g.root.d)**2;
      if(dist<best){best=dist;owner=piece}
    }
    owner.cells.add(key);
  }
}
