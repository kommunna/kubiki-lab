'use strict';
// Short-range position projection. Regular cells are visited once per pair.
// In a compressed source project the excess density, not O(n²) overlapping
// point constraints. The MAC grid remains responsible for long-range flow.
(function(root){
// Discrete exit lanes. Rank adjacent cells by available volume. Opposed
// exits must split a group rather than cancel into a zero pressure vector.
function squeeze(w,sim,step){
 const a=w.store,{start,end,index,cells,used,width,pitch}=w.grid;
 const radius=step*.46;
 const lanes=w.lanes??=new Float64Array(24);
 for(let j=0;j<used;j++){
  const k=cells[j],count=end[k]-start[k];
  if(count<7)continue;
  w.crowded++;
  const cx=(k%width-2.5)*pitch,cy=(Math.floor(k/width)-2.5)*pitch;
  let m=0,total=0;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
   if(!dx&&!dy)continue;
   const cell=k+dx+dy*width,n=end[cell]-start[cell];
   if(n>=count)continue;
   const x=cx+dx*pitch,y=cy+dy*pitch;
   if(!w.open(sim,x,y,radius))continue;
   const len=dx&&dy?Math.SQRT1_2:1;
   total+=(count-n)*len/(n+1);
   lanes[m++]=total;lanes[m++]=dx*len;lanes[m++]=dy*len
  }
  const span=step*(1-2/count);
  for(let q=start[k];q<end[k];q++){
   const i=index[q];
   if(a.sleep[i])continue;
   const x=a.x[i],y=a.y[i];
   // Do not turn the positional density correction into a launch impulse.
   const fraction=(i*.61803398875)%1;
   let dx,dy;
   if(m){
    let u=0;
    while(lanes[u]<total*fraction)u+=3;
    const spread=(q-start[k]+.5)/count-.5;
    dx=lanes[u+1]-spread*lanes[u+2];dy=lanes[u+2]+spread*lanes[u+1]
   }else{
    dx=Math.cos(fraction*6.283185307);dy=Math.sin(fraction*6.283185307)
   }
   const scale=span*(.55+.45*((i*.41421356)%1));
   dx*=scale;dy*=scale;
   // Both the midpoint and endpoint must be free. Relative CCD guards
   // thin walls in the same pass as all other positional corrections.
   if(w.open(sim,x+dx,y+dy,radius)&&w.open(sim,x+dx*.5,y+dy*.5,radius*.7)){
    a.x[i]+=dx;a.y[i]+=dy;a.freeX[i]+=dx;a.freeY[i]+=dy
   }
  }
 }
}
// A compressed patch exchanges buoyant drift with a representative of
// each local phase. Rotate the samples, so a standing column cannot keep
// spending the same acid parcel. Solubility still requires actual contact.
function mixedPatches(w,sim,margin,reactive){
 const a=w.store,g=w.grid,{type,x,y,drift,density}=a;
 const {index,start,end,mask,width,keys,pitch}=g;
 const samples=w.samples??=new Map(),pool=w.pool??=[];
 let cursor=0;
 const gravity=sim.engine.gravity;
 for(let i=0;i<a.size;i++){
  const k=keys[i];
  const dense=end[k]-start[k]>=7;
  for(let row=k-width;row<=k+width;row+=width)for(let c=row-1;c<=row+1;c++){
   if(!mask[c]||mask[c]===1<<type[i]||!dense&&end[c]-start[c]<7)continue;
   let phases=samples.get(c);
   if(!phases){
    phases=pool[cursor]??=new Int32Array(20);cursor++;
    phases.fill(-1);samples.set(c,phases);
    const n=end[c]-start[c],offset=w.regions.frame%n;
    for(let b=0;b<n;b++){
     const j=index[start[c]+(b+offset)%n];
     const quadrant=+(x[j]/pitch%1>.5)+2*(y[j]/pitch%1>.5);
     phases[type[j]*4+quadrant]=j
    }
   }
   for(let j=0;j<20;j++){
    const other=phases[j];
    if(other<0||type[other]===type[i])continue;
    const dx=x[other]-x[i],dy=y[other]-y[i];
    w.checks++;
    if(dx*dx+dy*dy>=pitch*pitch)continue;
    if(reactive&&type[other]===1&&(type[i]===2||type[i]===3)){
     react(w,sim,w.drops[other],w.drops[i])
    }
    if(!margin||density[i]<=density[other]||gravity.x*dx+gravity.y*dy<=-margin)continue;
    const offset=Math.min(.25,1-drift[i],1+drift[other]);
    drift[i]+=offset;drift[other]-=offset
   }
  }
 }
 samples.clear()
}
function react(w,sim,acid,liquid){
 if(acid.absorbed||liquid.absorbed||liquid.touched===sim.t)return;
 liquid.etchTicks=sim.t-liquid.touched<.12?liquid.etchTicks+1:1;
 liquid.touched=sim.t;w.spend(acid,liquid.fluid,sim.t);
 if(liquid.etchTicks>=(liquid.fluid==='ferro'?22:12)){
  liquid.absorbed=true;w.stain(sim,acid,liquid.fluid)
 }
}
function exchange(w,sim,i,j,dx,dy,reactive,margin){
 const {type,density,drift}=w.store,drops=w.drops;
 if(reactive&&((type[i]===1&&(type[j]===2||type[j]===3))||
   (type[j]===1&&(type[i]===2||type[i]===3)))){
  const acid=drops[type[i]===1?i:j],liquid=drops[type[i]===1?j:i];
  react(w,sim,acid,liquid);
  if(liquid.absorbed)return true
 }
 if(margin&&!drops[i].absorbed&&!drops[j].absorbed){
  const g=sim.engine.gravity,diff=density[i]-density[j],along=g.x*dx+g.y*dy;
  if(diff>0?along>-margin:along<margin){
   const amount=Math.max(-1-drift[i],drift[j]-1,Math.min(1-drift[i],drift[j]+1,diff/(.25+Math.abs(diff))));
   drift[i]+=amount;drift[j]-=amount
  }
 }
 return false
}
function activate(w,i){
 const a=w.store;
 if(!a.sleep[i])return;
 a.wallX[i]=a.freeX[i]=a.x[i];a.wallY[i]=a.freeY[i]=a.y[i];
 a.tile[i]=a.sleep[i]=0;w.sleeping--
}
function project(w,step,sim,reactive,thick,margin){
 const a=w.store,grid=w.grid;
 grid.build(a);
 w.peak=Math.max(w.peak,grid.peak);
 if(grid.peak>=7){
  squeeze(w,sim,step);
  if(reactive||margin)mixedPatches(w,sim,margin,reactive)
 }
 const {start,end,index,width,pitch:r,keys}=grid;
 const {x:X,y:Y,vx:U,vy:V,type,tension,visc,sleep}=a;
 const limit=r*r,rest=step*step,mixed=!!(margin||reactive),hasRest=w.sleeping>0;
 let checks=0;
 for(let i=0;i<a.size;i++){
  const k=keys[i];
  if(end[k]-start[k]>=7)continue;
  let x=X[i],y=Y[i],vx=U[i],vy=V[i];
  const px=(k%width-2.5)*r-x,py=(Math.floor(k/width)-2.5)*r-y;
  for(let dy=-1;dy<=1;dy++){
   const gap=Math.max(0,Math.abs(py+dy*r)-r*.5);
   for(let dx0=-1;dx0<=1;dx0++){
    const c=k+dy*width+dx0,last=end[c],begin=start[c];
    if(last===begin||index[begin]>=i)continue;
    const edge=Math.max(0,Math.abs(px+dx0*r)-r*.5);
    // Allow a skin for earlier Gauss-Seidel corrections.
    if(edge*edge+gap*gap>1.3*limit)continue;
    if(last-begin>=7)continue;
    for(let n=begin;n<last;n++){
     const j=index[n];
     if(j>=i)break;
     if(hasRest&&sleep[i]&&sleep[j])continue;
     checks++;
     const dx=X[j]-x,dy=Y[j]-y,d2=dx*dx+dy*dy;
     if(d2>=limit)continue;
     if(mixed&&type[i]!==type[j]&&exchange(w,sim,i,j,dx,dy,reactive,margin))continue;
     if(hasRest&&(sleep[i]||sleep[j])){
      // Weak pressure at the quiet boundary is a unilateral constraint.
      // A real incoming impulse reactivates the pair before projection.
      const closing=dx*(vx-U[j])+dy*(vy-V[j]);
      if(d2>=.045*rest&&closing<.31*rest){
       if(d2<rest){
        const correction=.8*(step/Math.sqrt(d2)-1);
        if(sleep[j]){x-=dx*correction;y-=dy*correction}
        else {X[j]+=dx*correction;Y[j]+=dy*correction}
       }
       continue
      }
      activate(w,i);activate(w,j)
     }
     if(d2<.000001){
      const off=(i&1?1:-1)*step*.04;
      if(i&2){x+=off;X[j]-=off}else{y+=off;Y[j]-=off}
     }else if(d2>rest){
      const h=(1-Math.sqrt(d2)/r)*.006,f=thick?(tension[i]+tension[j])*.5:1;
      const ix=(dx*f+U[j]-vx)*h,iy=(dy*f+V[j]-vy)*h;
      vx+=ix;vy+=iy;U[j]-=ix;V[j]-=iy
     }else{
      const h=.43*(step/Math.sqrt(d2)-1),sx=dx*h,sy=dy*h;
      x-=sx;y-=sy;X[j]+=sx;Y[j]+=sy;
      const f=thick&&type[i]===type[j] ? .012+(visc[i]+visc[j])*.132:.012;
      const ix=(U[j]-vx)*f,iy=(V[j]-vy)*f;
      vx+=ix;vy+=iy;U[j]-=ix;V[j]-=iy
     }
    }
   }
  }
  X[i]=x;Y[i]=y;U[i]=vx;V[i]=vy
 }
 w.checks+=checks
}
root.WaterPressure={project}
})(globalThis);
