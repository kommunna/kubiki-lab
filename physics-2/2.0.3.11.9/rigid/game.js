import {DISC,BOX} from '../core/store.js';
// Fixed 60 Hz. CCD still chooses the length of each accepted interval.
// Only the contact solver changes. Reuse the two-point face kernel and
// the scalar rolling kernel; no secant history or global residual audits.
// Only use a longer settling pass for a pile that was already
// motionless before gravity. Never reduce or overwrite user velocity.
function resting(b,c,i){
  const max=7*c.plan.h[i];
  return Math.abs(b.x[i]-b.px[i])+Math.abs(b.y[i]-b.py[i])+
    b.radius[i]*Math.abs(b.angle[i]-b.pa[i])<=max;
}
export function gameVelocity(net,b,c,f,pointer){
  if(!c.size)return;
  const count=net.build(b,c);
  let depth=0;
  f.gameCalls++;f.graphGroups+=count;
  for(let a=0;a<count;a++){
    const g=net.order[a],lo=net.start[g],hi=lo+net.n[g];
    const joint=pointer&&net.parent[pointer.i]===g?pointer:null;
    const side=net.lateral[g],points=net.points[g];
    // Modest overrelaxation helps transmit a lateral push. Finish with
    // ordinary projections to avoid carrying overshoot into the cache.
    let settle=false;
    if(side&&!points&&hi-lo>=4){
      let grounded=false,moving=false;
      for(let z=lo;z<hi&&!moving;z++){
        const k=net.rows.index[z],j=c.j[k];
        if(j<0&&c.y[k]>.7&&c.sep[k]<=.055)grounded=true;
        moving=!resting(b,c,c.i[k])||j>=0&&!resting(b,c,j);
      }
      settle=grounded&&!moving;
    }
    // Moving piles use short sweeps; static load paths enter the
    // extra tail only if their impulse changes have not settled.
    const local=c.plan.partial&&c.plan.limit[c.plan.parent[c.i[net.rows.index[lo]]]]<1;
    let used=0,limit=local?(c.plan.busy?5:8):settle?32:side||points?16:12;
    for(let p=0;p<limit;p++){
      const drive=side&&p>=2&&p<(settle?25:14);
      const omega=drive?(settle?1.48:1.32):1,reverse=!drive&&(p&1);
      const jointChange=joint?joint.solve(b,net,p):0;
      const change=points?net.pointSweep(b,c,lo,hi,p,omega,reverse,true):
        net.sweep(b,c,lo,hi,p,omega,reverse,side&&!settle);
      used++;
      if(Math.max(change,jointChange)<(!settle&&(side||points) ? .08 : .035))break;
      // Preserve load-bearing columns, especially narrow stacks resting
      // on a bed of individual grains. Only unresolved grounded face
      // groups without lateral impacts can enter the active-row tail.
      if(p===11&&!points&&!side&&hi-lo>=4){
        for(let z=lo;z<hi;z++){
          const k=net.rows.index[z];
          if(c.j[k]<0&&c.y[k]>.7){limit=24;break}
        }
      }
    }
    f.supportExtra+=Math.max(0,used-(side||points?16:12));
    f.islandPasses+=used;
    depth=Math.max(depth,used);
  }
  f.velocityIterations+=depth;
}

// Separate geometric projection; never turn a depenetration into a kick.
// Four base sweeps. Reopen only contacts adjacent to a material correction,
// then continue locally for large residuals, keeping the walls tighter.
export function gamePosition(s,b,c,f,pointer){
  const dx=s.dx,dy=s.dy,da=s.da,work=s.frontier;
  const pair=c.pair,m=c.m,ra=c.armA,rb=c.armB;
  const im=b.im,ii=b.ii;
  const budget=c.plan.partial?(c.plan.busy?4:7):c.plan.busy&&c.plan.round?16:64;
  if(c.depth>.006)work.begin(c,b.size);
  for(let pass=0;c.depth>.006&&work.size;pass++){
    const local=pass>=4;
    if(local)f.localPass++;
    f.positionIterations++;f.positionRows+=work.size;
    work.count=0;
    for(let z=0;z<work.size;z++){
      const k=work.queue[pass&1?work.size-1-z:z],i=c.i[k],j=c.j[k];
      const x=c.x[k],y=c.y[k],dual=pair[k]===1,h=dual?k+1:k;
      const size=j<0?0:Math.min(b.r[i],b.halfY[i],b.r[j],b.halfY[j]);
      const slop=j<0||dual&&Math.abs(y)>.985 ? .006 : Math.min(.12,.004*size);
      const shift=slop-dx[i]*x-dy[i]*y+(j<0?0:dx[j]*x+dy[j]*y);
      const gap=c.sep[k]+shift-da[i]*ra[k]+(j<0?0:da[j]*rb[k]);
      const other=dual?c.sep[h]+shift-da[i]*ra[h]+(j<0?0:da[j]*rb[h]):gap;
      const error=-Math.min(gap,other);
      if(error<=0)continue;
      let u=-gap*m[k],v=0;
      if(dual){
        const cross=c.cross[k];
        v=(-other+cross*gap*m[k])*m[h]*c.det[k];
        u=(-gap+cross*other*m[h])*m[k]*c.det[k];
        if(u<0||v<0){
          u=0;v=Math.max(0,-other*m[h]);
          if(gap+cross*v<0){v=0;u=Math.max(0,-gap*m[k])}
        }
      }
      // Relax the positional pressure faster along loaded round contacts.
      // No bias is fed to linear/angular velocity or to warm starting.
      const rate=j<0 ? 1 : dual ? .96 : ra[k]===0&&rb[k]===0 ?
        (error>.08&&pass<12 ? 1.48 : 1.24) : 1;
      const n=(u+v)*rate;
      // Do not bias corrections against discs, walls or thin compound
      // parts. The joint still supplies pressure through the velocity solve.
      const driven=pointer&&j>=0&&b.shape[i]===BOX&&b.shape[j]===BOX&&(i===pointer.i||j===pointer.i);
      let a=1,d=1,tx=x,ty=y;
      if(driven){
        // Eliminate the point constraint from the split position row.
        // Redistribute only this contact's translation, retaining finite
        // compliance on the handle and leaving world contacts unchanged.
        // Give the handle more recoil if the receiving body jams.
        const yieldRatio=.065+.38*Math.max(0,Math.min(1,error/size-.22));
        const h=i===pointer.i?yieldRatio:1,l=j===pointer.i?yieldRatio:1;
        const scale=(im[i]+im[j])/(h*im[i]+l*im[j]);
        a=h*scale;d=l*scale;
        const tilt=pointer.slope(b,i,j,x,y,error,n*(im[i]+im[j]),dx,dy);
        tx-=tilt*y;ty+=tilt*x;
      }
      dx[i]-=tx*n*im[i]*a;dy[i]-=ty*n*im[i]*a;da[i]-=(ra[k]*u+ra[h]*v)*rate*ii[i];
      if(j>=0){
        dx[j]+=tx*n*im[j]*d;dy[j]+=ty*n*im[j]*d;da[j]+=(rb[k]*u+rb[h]*v)*rate*ii[j];
      }
      const gate=pass<3 ? .004 : j<0 ? .018 : Math.min(.14,.009*size);
      // Large residuals after a hard shove get a small, isolated
      // rescue queue. Never reopen the whole component.
      if(pass+1<budget&&error>gate&&(pass<27||pass<63&&error>(j<0 ? .035 : Math.min(.20,.014*size)))){work.mark(i,pass+1);work.mark(j,pass+1)}
    }
    if(pass+1<budget&&c.blocks&&work.linkedCount&&(pass===1||pass===7))work.lift(dx,dy,da,s.changed,0,pass+1);
    work.next();
  }
  s.spreadSize=0;
  for(let i=0;i<b.size;i++)if(!b.sleep[i]&&c.plan.left[i]&&!c.plan.lag[i]){
    // Reuse the now-empty position frontier, including newly awake discs.
    if(c.depth>=.14&&b.shape[i]===DISC&&dx[i]*dx[i]+dy[i]*dy[i]>.0144)
      work.queue[s.spreadSize++]=i;
    b.x[i]+=dx[i];b.y[i]+=dy[i];
    if(da[i]){
      b.angle[i]+=da[i];b.cos[i]=Math.cos(b.angle[i]);b.sin[i]=Math.sin(b.angle[i]);
    }
  }
}
