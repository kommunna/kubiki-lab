// The grain lives in the rest coordinates of the original board. Splits
// change only the offset of a fragment's centre in that coordinate frame.
export function hash(x){
  x=Math.imul(x^(x>>>16),0x7feb352d);
  x=Math.imul(x^(x>>>15),0x846ca68b);
  return (x^(x>>>16))>>>0;
}
export function tiny(area,w,h){
  const length=2*Math.max(w,h);
  return area<.03*20*20&&length<=10&&area/length<=3.4;
}

export function grain(s,i){
  const b=s.rigid,k=b.slot[i],plank=s.planks[k];
  const angle=b.grain[i];
  if(plank.field?.angle===angle)return plank.field;
  const c=Math.cos(angle),v=Math.sin(angle),{seed,w,h}=plank;
  const along=w*Math.abs(c)+h*Math.abs(v),across=h*Math.abs(c)+w*Math.abs(v);
  const reach=Math.min(4.5,across*.16,along*.13);
  const knots=[];
  // The game supplies its original painted ribbons in board space.
  if(plank.sheet){
    const sheet=plank.sheet,scale=plank.scale,box=sheet.source.box;
    for(const n of sheet.source.knots)knots.push({u:n.u*scale,y:n.v*scale,a:n.h*scale,w:n.w*scale});
    return plank.field={angle,c,v,along,across,knots,seed,sheet,scale,
      ox:(box.left+box.right)*.5,oy:(box.top+box.bottom)*.5};
  }
  // Nonoverlapping longitudinal cells make a local lookup constant time.
  const cells=Math.max(1,Math.floor(along/37)),pitch=2*along/cells;
  for(let n=0;n<cells;n++){
    const r=hash(seed+Math.imul(n,0x9e3779b1));
    const a=reach*(.72+.28*((r>>>24)/255));
    const u=pitch*(n+.32+.36*(r&4095)/4095)-along;
    const y=across*(.94*((r>>>12)&4095)/4095-.47);
    knots.push({u,y,a});
  }
  return plank.field={angle,c,v,along,across,pitch,knots,seed,
    phase:seed/4294967296*Math.PI*2,amp:Math.min(1.05,across*.043)};
}
function knot(field,u){
  if(field.sheet){
    let best=null,dist=Infinity;
    for(const n of field.knots)if(Math.abs(u-n.u)<dist){best=n;dist=Math.abs(u-n.u)}
    return best;
  }
  const n=Math.floor((u+field.along)/field.pitch);
  return field.knots[Math.max(0,Math.min(field.knots.length-1,n))];
}
// Shared by the vector painter and the local strength sampler. This
// is a spatial field, independent of screen zoom, world pose or time.
export function wave(field,u,y){
  if(field.sheet){
    return 0; // band index in the original board frame
  }
  const k=knot(field,u);
  const x=(u-k.u)/(3*k.a),d=(y-k.y)/(2*k.a);
  const bend=Math.max(0,1-x*x);
  return field.amp*Math.sin(.126*u+field.phase+.04*y)+
    1.15*k.a*d*bend*bend/(.52+d*d);
}
export function sample(s,i,h){
  const b=s.rigid,k=b.slot[i],f=grain(s,i);
  const x=h.x+s.stock.x[k],y=h.y+s.stock.y[k];
  const u=x*f.c+y*f.v,v=y*f.c-x*f.v;
  const n=knot(f,u),du=n?(u-n.u)/(n.w||1.9*n.a):Infinity,dv=n?(v-n.y)/n.a:0;
  const r=du*du+dv*dv;
  // A hard core with a weaker rim and locally curved grain.
  h.knot=r<1?1-r:0;
  h.rim=Math.max(0,1-Math.abs(r-1.6)/1.6);
  const slope=f.sheet?globalThis.Surface.tangent(f.sheet,f.ox+x/f.scale,f.oy+y/f.scale,f.c,f.v):wave(f,u+.5,v)-wave(f,u-.5,v);
  h.slope=Math.max(-3,Math.min(3,Math.round(slope*9)));
  const normal=h.nx*f.c+h.ny*f.v,cross=h.ny*f.c-h.nx*f.v;
  h.along=Math.abs(normal+cross*slope)/Math.sqrt(1+slope*slope);
  h.band=Math.round((v-wave(f,u,v))/Math.min(8,Math.max(1,f.across*.52)));
  h.pattern=hash(f.seed^Math.imul(h.band,0x85ebca6b));
  return Math.min(1,h.along);
}
