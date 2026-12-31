// Fixed-point defect in px/s. Evaluate both projections from one final
// velocity field, even on constraints removed from the local frontier.
export function check(b,c,frontier,stamp,shear){
  let error=0;
  for(let k=0;k<c.size;k++){
    const i=c.i[k],j=c.j[k],x=c.x[k],y=c.y[k];
    if(shear&&!shear[c.plan.parent[i]])continue;
    const u=(j<0?0:b.vx[j])-b.vx[i],v=(j<0?0:b.vy[j])-b.vy[i];
    const a=b.spin[i],d=j<0?0:b.spin[j];
    const dn=c.target[k]-x*u-y*v-d*c.armB[k]+a*c.armA[k];
    const vt=x*v-y*u+d*c.tb[k]-a*c.ta[k],lim=.54*c.n[k];
    const rn=Math.abs(Math.max(-c.n[k]/c.m[k],dn));
    const rt=Math.abs(Math.min(lim,Math.max(-lim,c.t[k]-vt*c.mt[k]))-c.t[k])/c.mt[k];
    const value=Math.max(rn,rt);
    if(value>=.002&&frontier)frontier.reopen(i,j,stamp);
    error=Math.max(value,error);
  }
  return error;
}
