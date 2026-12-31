import {compile} from '../rigid/geometry.js';
import {contains} from '../rigid/contour.js';
import {outline,clamp} from './profiles.js';

// Paths run from a struck edge into the solid. Both daughter outlines
// consume the same path in opposite directions, including every splinter.
const trails=[
  [.24,.48,.43,-.32,.68,.75,.83,-.2],
  [.21,-.5,.51,.42,.55,-.75,.79,.19],
  [.35,.2,.58,-.38,.69,.8],
  [.25,-.2,.6,.62,.86,-.52]
].map(a=>Float64Array.from(a));
function crossing(ax,ay,bx,by,p){
  for(let i=0,j=p.length-2;i<p.length;j=i,i+=2){
    const u=p[i]-p[j],v=p[i+1]-p[j+1],x=bx-ax,y=by-ay;
    const den=x*v-y*u;
    if(Math.abs(den)<1e-10)continue;
    const s=p[j]-ax,t=p[j+1]-ay;
    const a=(s*v-t*u)/den,b=(s*y-t*x)/den;
    if(a>1e-8&&a<1-1e-8&&b>=0&&b<=1)return true;
  }
  return false;
}
function trail(a,b,shape,pattern,width){
  const x=b.x-a.x,y=b.y-a.y,len=Math.hypot(x,y);
  const pts=[a.x,a.y];
  const amp=Math.min(.09*len,.09*width,3.8);
  if(len>13&&width>23)for(let k=0;k<pattern.length;k+=2){
    const u=pattern[k],v=pattern[k+1]*amp/len;
    const px=a.x+u*x-v*y,py=a.y+u*y+v*x;
    if(shape.some((p,i)=>contains(p,px,py)!==!i||crossing(pts.at(-2),pts.at(-1),px,py,p))){
      pts.length=2;break;
    }
    pts.push(px,py);
  }
  if(pts.length>2&&shape.some(p=>crossing(pts.at(-2),pts.at(-1),b.x,b.y,p)))pts.length=2;
  pts.push(b.x,b.y);
  return Float64Array.from(pts);
}

// Only the intersected chord and any holes encountered on its route
// enter this graph. No intact-body Voronoi mesh or potential fragments.
function trace(rings,c,s,level,focus,pattern,width){
  const hits=[];
  for(const p of rings)for(let j=0;j<p.length;j+=2){
    const k=(j+2)%p.length,u=p[j+1]*c-p[j]*s-level,v=p[k+1]*c-p[k]*s-level;
    if(Math.abs(u)<1e-7)return null;
    if(u*v>=0)continue;
    const t=u/(u-v),x=p[j]+t*(p[k]-p[j]),y=p[j+1]+t*(p[k+1]-p[j+1]);
    hits.push({p,j,x,y,axis:x*c+y*s});
  }
  hits.sort((a,b)=>a.axis-b.axis);
  let start=-1,end=-1,best=Infinity;
  for(let j=0;j<hits.length;){
    const l=j++;
    while(j<hits.length&&hits[j].p!==rings[0])j++;
    if(j>=hits.length||hits[l].p!==rings[0])return null;
    const gap=Math.max(hits[l].axis-focus,focus-hits[j].axis,0);
    if(gap<best){best=gap;start=l;end=j}
    j++;
  }
  if(start<0||(end-start)%2!==1)return null;
  const portals=hits.slice(start,end+1),edges=[];
  for(let k=0;k<portals.length;k+=2){
    const a=portals[k],b=portals[k+1];
    if(b.axis-a.axis<.2)return null;
    a.twin=b;b.twin=a;
    const path=trail(a,b,rings,pattern,width);
    a.path=b.path=path;a.forward=true;
    edges.push(path);
  }
  // Rim successors only follow material. An opened ligament connects
  // its twin endpoints instead of crossing over to the opposite bank.
  for(const h of portals){
    const p=h.p;
    let j=(h.j+2)%p.length;
    const rim=[h.x,h.y];
    for(;;){
      rim.push(p[j],p[j+1]);
      const next=portals.find(k=>k.p===p&&k.j===j);
      if(next){h.next=next;break}
      j=(j+2)%p.length;
    }
    h.rim=rim;
  }
  return {rings,portals,edges};
}
function faces(graph){
  const {portals,rings}=graph,parts=[],unused=rings.slice(1).filter(p=>!portals.some(h=>h.p===p));
  const seen=new Set();
  for(const start of portals){
    if(seen.has(start))continue;
    let h=start;
    const p=[];
    do{
      seen.add(h);
      for(const v of h.rim)p.push(v);
      const e=h.next,q=e.path;
      if(e.forward)for(let j=0;j<q.length-2;j++)p.push(q[j]);
      else for(let j=q.length-2;j>0;j-=2)p.push(q[j],q[j+1]);
      h=e.twin;
    }while(h!==start);
    const holes=unused.filter(r=>contains(p,r[0],r[1]));
    parts.push(compile(p,holes));
  }
  return parts;
}
export function fracturePlan(s,i,hit,seed,patterns){
  const b=s.rigid,w=b.r[i],h=b.halfY[i],grain=b.grain[i];
  // A bending moment can break across the fibres. A blow on the end
  // grain preferentially opens a longitudinal split. Quantised local
  // curvature preserves the template cache for identical cuts.
  const transverse=hit.bend>.54&&hit.along<.82||hit.along<.32&&(hit.rim>.55||seed%3===0);
  const angle=grain+(transverse?Math.PI/2:0),c=Math.cos(angle),v=Math.sin(angle);
  const span=Math.abs(c)*h+Math.abs(v)*w;
  const location=(hit.y*c-hit.x*v)/span;
  const band=clamp(Math.round(location*3),-3,3);
  const style=(seed>>>8)%trails.length;
  const bend=transverse?0:hit.slope;
  // One cached dimension prefix per run of identical blanks. Fold
  // the finite cut variants into a numeric key for that run.
  let key=null;
  if(b.shape[i]===1){
    const variant=1+style+4*(band+3)+28*(+transverse)+56*(bend+3);
    if(!patterns.size){patterns.width=w;patterns.height=h;patterns.angle=grain}
    key=patterns.width===w&&patterns.height===h&&patterns.angle===grain?
      variant:w+'/'+h+'/'+grain+'/'+variant;
  }
  if(key&&patterns.has(key))return patterns.get(key);
  const rings=outline(s,i);
  // Longitudinal splitting is favoured. A bending load cuts across
  // fibres. Off-centre blows produce a thin chip at the struck side.
  const skew=(span<=12&&!transverse?[0,.065,.13,0]:[-.11,.065,.13,0])[style]*
    Math.min(1,span/Math.max(w,h));
  const a=angle+skew+bend/12,dx=Math.cos(a),dy=Math.sin(a);
  const levels=[-.21,.19,-.085,.11];
  const offset=clamp(band*.21+levels[style],-.78,.78)*span;
  for(const level of [offset,offset*.58+.071,-.12*span]){
    const graph=trace(rings,dx,dy,level,hit.x*dx+hit.y*dy,trails[style],2*span);
    if(graph){
      if(key)patterns.set(key,graph);
      return graph;
    }
  }
  return null;
}

export function front(plan,x,y){
  // Parallel ligaments for each span. Holes can leave a second load
  // path. Preserve the connected body until all routes have failed.
  const bonds=plan.bonds??[];
  if(!plan.bonds)for(const line of plan.edges){
    for(let k=2;k<line.length;k+=2){
      const dx=line[k]-line[k-2],dy=line[k+1]-line[k-1],len=Math.hypot(dx,dy);
      const n=Math.max(1,Math.ceil(len/9));
      for(let j=0;j<n;j++){
        const u=(j+.5)/n;
        bonds.push({x:line[k-2]+dx*u,y:line[k-1]+dy*u,area:len/n});
      }
    }
  }
  plan.bonds=bonds;
  const health=new Float64Array(bonds.length);
  for(let i=0;i<bonds.length;i++){
    const a=bonds[i];
    health[i]=a.area*(1+.25*Math.hypot(x-a.x,y-a.y)/Math.sqrt(plan.rings[0].length));
  }
  const strength=health.reduce((a,b)=>a+b,0);
  return {plan,bonds,health,strength,remaining:strength,x,y};
}
export function weaken(f,hit,work){
  // Fracture spreads from the loaded site. Consume energy once and
  // only traverse intact local bonds while a crack is extending.
  let budget=f.strength*work;
  if(budget>=f.remaining){f.remaining=0;return true}
  while(budget>0&&f.remaining>1e-8){
    let k=-1,min=Infinity;
    for(let j=0;j<f.bonds.length;j++)if(f.health[j]>0){
      const b=f.bonds[j],d=(hit.x-b.x)**2+(hit.y-b.y)**2;
      if(d<min){min=d;k=j}
    }
    if(k<0)break;
    const q=Math.min(f.health[k],budget);
    f.health[k]-=q;budget-=q;f.remaining-=q;
  }
  return f.remaining<=1e-8;
}
export function detach(plan,area){
  if(plan.parts)return plan.parts;
  let parts;
  try{parts=faces(plan)}catch(err){
    if(!/контур|границ|Вырожден|масса/.test(err.message))throw err;
    return null;
  }
  parts.area=parts.reduce((v,g)=>v+g.area,0);
  if(parts.length<2||parts.some(g=>g.area<3||g.root.half<1e-6)||
     Math.abs(parts.area-area)>1e-7*area)return null;
  for(const g of parts)g.box=g.rings.length===1&&g.points.length===8&&
    Math.abs(g.area-4*g.x*g.y)<1e-10*g.area;
  return plan.parts=parts;
}
