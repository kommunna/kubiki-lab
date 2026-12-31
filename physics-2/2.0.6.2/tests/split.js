export function totals(s){
  const b=s.rigid;
  let mass=0,x=0,y=0,energy=0;
  for(let i=0;i<b.size;i++){
    const m=1/b.im[i];
    mass+=m;x+=m*b.vx[i];y+=m*b.vy[i];
    energy+=.5*((b.vx[i]**2+b.vy[i]**2)*m+b.spin[i]**2/b.ii[i]);
  }
  return {mass,x,y,energy};
}
