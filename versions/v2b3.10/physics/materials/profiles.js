// Unmodified bodies share these constants. A future field sampler is
// addressed in body coordinates and is never part of a collision shape.
export const wood=Object.freeze({onset:380,rupture:1430,yield:540,crush:1190,chipImpact:575,elastic:.028});
export const iron=Object.freeze({onset:210,rupture:Infinity,yield:675,elasticLimit:365,creep:.018,elastic:.018});
export const profiles=[null,null,wood,null,null,iron];
export function localLaw(s,i,x,y,base){
  return s.sampleMaterial?.(s.slots.id[s.rigid.slot[i]],x,y,base)??base;
}

export function outline(s,i){
  const b=s.rigid,g=s.shapes[b.geometry[i]];
  if(g)return g.rings;
  const w=b.r[i],h=b.halfY[i];
  if(b.shape[i]===2){
    // Only on a yielded disc. Equal-area regular polygon.
    const n=Math.max(24,Math.ceil(Math.PI*Math.sqrt(w/.16))),a=Math.PI*2/n;
    const r=w*Math.sqrt(a/Math.sin(a)),p=new Float64Array(2*n);
    for(let k=0;k<n;k++){p[2*k]=r*Math.cos(k*a);p[2*k+1]=r*Math.sin(k*a)}
    return [p];
  }
  return [new Float64Array([-w,-h,w,-h,w,h,-w,h])];
}
export const clamp=(v,l,h)=>Math.max(l,Math.min(v,h));
