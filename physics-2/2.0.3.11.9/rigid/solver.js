import {gameVelocity,gamePosition} from './game.js';
import {Network} from './network.js';
import {Chains} from './chains.js';
import {check} from './residual.js';
import {Frontier} from './frontier.js';
import {Support} from './support.js';
import {Columns} from '../core/store.js';
const F=Float64Array,U=Uint32Array,I=Int32Array;
const hash=(a,b)=>Math.imul(a,73856093)^Math.imul(b,19349663);
const fields={slip:F,compliance:F,grain:U,tested:U,duration:F,i:U,j:I,x:F,y:F,ax:F,ay:F,bx:F,by:F,n:F,t:F,sep:F,armA:F,armB:F,
  pair:Uint8Array,cross:F,det:F,ta:F,tb:F,m:F,mt:F,target:F,idA:F,idB:F,used:U,next:U,head:U};

// Double-buffered manifolds. Generation keys change on slot reuse or reshape.
// A matching point contributes its previous normal and friction impulses once.
export class Contacts extends Columns {
  // In Matter, rigid rows form a prefix. Link them in reverse emission
  // order, exactly like the previous hash bucket, without unrelated rows.
  edge=0;rigidEnd=0;edgeHead=new U(0);matter=false;rotateWarm=false;shift=0;
  drive;slip;compliance;grain;tested;duration;i;j;x;y;ax;ay;bx;by;n;t;sep;armA;armB;
  pair;cross;det;ta;tb;m;mt;target;idA;idB;used;next;head;
  s;b;old;dt;blocks;size;real;hits;depth;plan;generation;
  constructor(){super();this.init(fields);this.size=0;this.dt=0}
  begin(s,old,dt){
    this.s=s;this.b=s.rigid;this.old=old;this.dt=dt;this.blocks=0;this.size=this.real=this.hits=this.depth=0;
    this.shift=0;this.plan=dt;this.generation=s.grainVersion;
    this.edge=this.rigidEnd=0;
    this.edgeHead.fill(0);
    old.head.fill(0);old.used.fill(0,0,old.size);
    // Walls, sand and the historical solvers retain their hash lookup.
    for(let i=this.matter&&old.matter?old.rigidEnd:0;i<old.size;i++){
      const h=hash(old.idA[i],old.idB[i])&(old.capacity-1);
      old.next[i]=old.head[h];old.head[h]=i+1;
    }
  }
  add(i,j,x,y,px,py,gap,grain=0){
    if(this.matter&&!grain&&gap>=0)return;
    const b=this.b,old=this.old,k=this.size++;
    if(k>=this.capacity)this.reserve(k+1);
    this.slip[k]=0;this.compliance[k]=0;this.grain[k]=grain;
    const ax=px-b.x[i],ay=py-b.y[i],bx=j<0?0:px-b.x[j],by=j<0?0:py-b.y[j];
    this.i[k]=i;this.j[k]=j;this.x[k]=x;this.y[k]=y;
    this.ax[k]=ax;this.ay[k]=ay;this.bx[k]=bx;this.by[k]=by;this.sep[k]=gap;
    if(gap<=.055)this.real++;
    this.depth=Math.max(this.depth,-gap);
    const a=this.idA[k]=b.revision[i],d=this.idB[k]=j<0?-grain:b.revision[j];
    const e=this.edge;
    if(e){
      this.next[k]=this.edgeHead[e];this.edgeHead[e]=k+1;
    }
    let best=2.25,match=-1;
    // The slot locates candidates only. Both geometry revisions, normal,
    // anchor distance and single-use flags still decide the match.
    let u=e?(old.size&&old.matter?old.edgeHead[e]||0:0):old.head[hash(a,d)&(old.capacity-1)];
    for(;u;u=old.next[u-1]){
      const z=u-1;
      if(grain&&old.generation!==this.generation||old.used[z]||old.idA[z]!==a||old.idB[z]!==d||x*old.x[z]+y*old.y[z]<.97)continue;
      const dist=(ax-old.ax[z])**2+(ay-old.ay[z])**2+(bx-old.bx[z])**2+(by-old.by[z])**2;
      if(dist<best){best=dist;match=z}
    }
    const dt=this.duration[k]=this.plan.h[i];
    // Matter's pair warm start uses tick impulses. The host solver uses
    // impulses per second. Never share them across solvers or sand rows.
    if(this.matter){
      if(match>=0&&!grain){
        old.used[match]=1;this.hits++;
        this.n[k]=old.n[match];this.t[k]=old.t[match];
      }else this.n[k]=this.t[k]=0;
      return;
    }
    if(match>=0&&!this.plan.cold[i]){
      if(gap<=.055&&old.sep[match]<=.055)this.hits++;old.used[match]=1;
      const scale=Math.min(1,dt/old.duration[match]);
      this.n[k]=old.n[match]*scale;this.t[k]=old.t[match]*scale;
      // Preserve the world impulse of an enduring lateral contact in
      // its new basis. Never extrapolate an impact into a separating pair.
      if(this.rotateWarm&&j>=0&&Math.abs(x)>.48&&this.n[k]){
        if(gap>.055||old.sep[match]>.055){this.n[k]=this.t[k]=0}
        else{
          const dot=x*old.x[match]+y*old.y[match],cross=x*old.y[match]-y*old.x[match];
          const n=this.n[k],t=this.t[k],limit=.54*(this.n[k]=Math.max(0,dot*n-cross*t));
          this.t[k]=Math.max(-limit,Math.min(limit,cross*n+dot*t));
          this.shift++;
        }
      }
    }else this.n[k]=this.t[k]=0;
    const ra=this.armA[k]=b.shape[i]===2?0:ax*y-ay*x,rb=this.armB[k]=j<0||b.shape[j]===2?0:bx*y-by*x;
    const ta=this.ta[k]=ax*x+ay*y,tb=this.tb[k]=bx*x+by*y;
    const m=b.im[i]+(j<0?0:b.im[j]),ii=b.ii[i],ij=j<0?0:b.ii[j];
    this.m[k]=1/(m+ra*ra*ii+rb*rb*ij);
    this.mt[k]=1/(m+ta*ta*ii+tb*tb*ij);
    this.pair[k]=0;
    // Couple the two normal rows of a face. Invert only well-conditioned
    // blocks; at a rocking edge the unilateral solution uses one point.
    if(k&&this.pair[k-1]===0&&this.i[k-1]===i&&this.j[k-1]===j&&
       this.x[k-1]===x&&this.y[k-1]===y){
      const cross=m+ra*this.armA[k-1]*ii+rb*this.armB[k-1]*ij;
      const det=1-cross*cross*this.m[k-1]*this.m[k];
      if(det>1e-5){
        this.blocks++;this.pair[k-1]=1;this.pair[k]=2;this.cross[k-1]=cross;this.det[k-1]=1/det;
      }
    }
    const vn=(j<0?0:b.vx[j]*x+b.vy[j]*y+b.spin[j]*rb)-b.vx[i]*x-b.vy[i]*y-b.spin[i]*ra;
    this.target[k]=gap>.055?-gap/dt:vn< -70?-.12*vn:0;
    const drive=this.drive;
    if(drive&&j>=0&&gap<=.055&&(i===drive.i||j===drive.i)){
      const sign=i===drive.i?1:-1;
      if(sign*(x*drive.vx+y*drive.vy)>0){
        this.target[k]=0;
        this.slip[k]=drive.glide(b,i,j,x,y,gap);
      }
    }
  }
  // Carry only the cache fields of completed islands. They never enter
  // the next velocity or position solve. A replay discards stale impulses.
  retain(){
    const a=this.old,left=this.plan.left;
    for(let z=0;z<a.size;z++){
      const i=a.i[z];if(left[i])continue;
      const k=this.size++;if(k>=this.capacity)this.reserve(k+1);
      this.grain[k]=a.grain[z];this.i[k]=i;this.j[k]=a.j[z];this.sep[k]=a.sep[z];this.duration[k]=a.duration[z];
      this.idA[k]=a.idA[z];this.idB[k]=a.idB[z];this.n[k]=a.n[z];this.t[k]=a.t[z];
      this.x[k]=a.x[z];this.y[k]=a.y[z];this.ax[k]=a.ax[z];this.ay[k]=a.ay[z];
      this.bx[k]=a.bx[z];this.by[k]=a.by[z];
    }
  }
}
function impulse(b,i,j,x,y,ra,rb,u){
  b.vx[i]-=x*u*b.im[i];b.vy[i]-=y*u*b.im[i];b.spin[i]-=ra*u*b.ii[i];
  if(j>=0){b.vx[j]+=x*u*b.im[j];b.vy[j]+=y*u*b.im[j];b.spin[j]+=rb*u*b.ii[j]}
}
function root(p,i){
  while(p[i]!==i){p[i]=p[p[i]];i=p[i]}
  return i;
}
export class Solver extends Columns {
  constructor(){
    super({activity:F,tracked:F,shear:Uint8Array,low:F,high:F,weight:F,moment:F,until:U,changed:U,parent:U,rank:U,still:U,head:U,dx:F,dy:F,da:F});
    this.gameMode=false;this.networkMode=false;this.network=new Network();this.frontier=new Frontier();this.chains=new Chains();this.support=new Support();this.current=new Contacts();this.previous=new Contacts();
  }
  begin(s,dt){
    const z=this.previous;this.previous=this.current;this.current=z;
    this.current.matter=!!this.matterMode;
    this.current.begin(s,this.previous,dt);
    this.current.rotateWarm=(this.gameMode||this.networkMode)&&!this.legacy;
    this.reserve(s.rigid.size);
    return this.current;
  }
  groups(b,c){
    const p=this.parent,r=this.rank;
    for(let i=0;i<b.size;i++){p[i]=i;r[i]=0}
    for(let k=0;k<c.size;k++){
      if(c.j[k]<0||c.sep[k]>.055)continue;
      // Proximity across an unloaded lateral seam is not a shared support.
      if(this.gameMode&&c.sep[k]>0&&!c.n[k]&&Math.abs(c.y[k])<.1)continue;
      let a=root(p,c.i[k]),d=root(p,c.j[k]);
      if(a===d)continue;
      if(r[a]<r[d]){const u=a;a=d;d=u}
      p[d]=a;if(r[a]===r[d])r[a]++;
    }
    this.islands=0;
    for(let i=0;i<b.size;i++){
      p[i]=root(p,i);
      if(i===p[i]&&!b.sleep[i])this.islands++;
    }
  }
  solve(b,f,soft,count,gravity){
    const c=this.current;
    const left=c.plan.left;
    for(let i=0;i<b.size;i++)if(left[i])this.dx[i]=this.dy[i]=this.da[i]=0;
    for(let k=0;k<c.size;k++)if(c.grain[k])c.sep[k]+=c.compliance[k];
    if(!c.plan.partial&&(c.blocks||this.gameMode&&c.size))this.support.prepare(b,c,this.dy,this.gameMode,gravity,this.held,f);
    // Keep the calibrated axial stack solve. Select the accelerated
    // path independently for each CCD component carrying a side load.
    let improved=false;
    const shear=this.shear;
    shear.fill(0,0,b.size);
    if(!this.gameMode&&!soft&&!this.legacy){
      for(let k=0;k<c.size;k++)if(c.j[k]>=0&&Math.abs(c.x[k])>.48&&c.sep[k]<=.055){
        shear[c.plan.parent[c.i[k]]]=1;improved=true;
      }
    }
    const accepted=soft&&c.size&&soft.trial(b,c,f,count,gravity,this);
    const rows=accepted?soft.rows:null;
    const c_armA=c.armA,c_armB=c.armB,c_i=c.i,c_j=c.j,c_m=c.m,c_mt=c.mt,c_n=c.n,c_sep=c.sep,c_t=c.t,c_ta=c.ta,c_target=c.target,c_tb=c.tb,c_x=c.x,c_y=c.y;
    const b_angle=b.angle,b_ii=b.ii,b_im=b.im,b_sleep=b.sleep,b_spin=b.spin,b_vx=b.vx,b_vy=b.vy,b_x=b.x,b_y=b.y;
    for(let k=0;k<c.size;k++){
      const i=c_i[k],j=c_j[k],x=c_x[k],y=c_y[k];
      if(c_n[k])impulse(b,i,j,x,y,c_armA[k],c_armB[k],c_n[k]);
      if(c_t[k])impulse(b,i,j,-y,x,c_ta[k],c_tb[k],c_t[k]);
    }
    if(this.gameMode&&!soft){
      const pointer=this.pointer?.begin(b,c.plan)?this.pointer:null;
      gameVelocity(this.network,b,c,f,pointer);
      gamePosition(this,b,c,f,pointer);
      return;
    }
    const frontier=this.frontier;
    frontier.reserve(Math.max(2*c.size,b.size)+1);
    // Stop each island at its own tolerance. Otherwise an unrelated
    // wall impact can keep applying small friction impulses elsewhere.
    const pair=c.pair,crosses=c.cross,dets=c.det;
    const list=frontier.order,until=this.until,island=c.plan.parent;
    until.fill(0,0,b.size);
    if(this.networkMode&&!soft&&!this.legacy){
      f.warmShift+=c.shift;
      if(c.size)this.network.solve(b,c,f);
    }else{
      let size=c.size;
      // The endpoint check uses the exact projected block equations.
      // Once rows stabilise, carry only the residual and its neighbours.
      // Retain full sweeps on strongly coupled contact blocks until
      // reactions have propagated in both directions. No tolerance change.
      const frontierPass=rows&&!c.blocks?3:15;
      let last=Infinity,factor=1.6,bad=0;
      if(c.size)f.pgsCalls++;
      // Use ordered projected over-relaxation between plain sweeps.
      // Back off on growing updates and finish with undamped projection.
      // Alternate sweep direction to reduce bias across stacks.
      for(let pass=0;pass<256&&size;pass++){
        if(pass===frontierPass)frontier.velocity(c,b.size);
        f.velocityIterations++;
        const ordered=improved&&pass>frontierPass&&pass<240;
        const reverse=pass&1;
        let orderedList=list;
        if(ordered&&reverse){
          // Keep axial components in the original alternating order.
          // Pack by direction, preserving the adjacency of face pairs.
          let a=0,z=size;
          orderedList=frontier.queue;
          for(let l=0;l<size;l++){
            const k=list[l];
            if(shear[island[c_i[k]]])orderedList[--z]=k;
            else orderedList[a++]=k;
          }
        }
        let residual=0;
        for(let z=0;z<size;z++){
          let k=reverse?size-z-1:z;
          if(pass>frontierPass)k=orderedList[k];
          if(pair[k]===2)k--;
          const block=pair[k]===1;
          const i=c_i[k],j=c_j[k],x=c_x[k],y=c_y[k],ra=c_armA[k],rb=c_armB[k];
          if(pass&&pass<=frontierPass&&until[island[i]]<pass){if(block)z++;continue}
          const omega=ordered&&shear[island[i]]?factor:1;
          let error=0;
          if(j>=0&&!block&&ra===0&&rb===0){
            const u=b_vx[j]-b_vx[i],v=b_vy[j]-b_vy[i];
            const dv=c_target[k]-u*x-v*y;
            if(dv<=0&&c_n[k]===0&&c_t[k]===0)continue;
            const n=Math.max(-c_n[k],omega*dv*c_m[k]);c_n[k]+=n;
            const ta=c_ta[k],tb=c_tb[k],max=.54*c_n[k];
            const vt=v*x-u*y+b_spin[j]*tb-b_spin[i]*ta;
            const t=Math.max(-max,Math.min(max,c_t[k]-omega*vt*c_mt[k]))-c_t[k];c_t[k]+=t;
            const fx=x*n-y*t,fy=y*n+x*t;
            b_vx[i]-=fx*b_im[i];b_vy[i]-=fy*b_im[i];b_spin[i]-=ta*t*b_ii[i];
            b_vx[j]+=fx*b_im[j];b_vy[j]+=fy*b_im[j];b_spin[j]+=tb*t*b_ii[j];
            const change=Math.max(Math.abs(n)/c_m[k],Math.abs(t)/c_mt[k]);
            if(change>.002||improved&&change===.002){
              if(rows&&!rows.fixed[k])rows.fixed[k]=1;
              if(pass>=frontierPass)frontier.reopen(i,j,pass+1);else until[island[i]]=pass+1;
            }
            residual=Math.max(residual,change);
            continue;
          }
          // Keep both velocities in registers through the normal block
          // and both tangent rows. Commit once, before the next constraint.
          let ux=b_vx[i],uy=b_vy[i],us=b_spin[i];
          let vx=j<0?0:b_vx[j],vy=j<0?0:b_vy[j],vs=j<0?0:b_spin[j];
          const speed=(j<0?0:vx*x+vy*y)-ux*x-uy*y;
          const diff=c_target[k]-speed+us*ra-(j<0?0:vs*rb);
          if(!block&&diff<=0&&c_n[k]===0&&c_t[k]===0)continue;
          const mi=b_im[i],ii=b_ii[i],mj=j<0?0:b_im[j],ij=j<0?0:b_ii[j];
          let n=Math.max(-c_n[k],diff*c_m[k]);
          if(block){
            const h=k+1,rc=c_armA[h],rd=c_armB[h],cross=crosses[k];
            const d2=c_target[h]-speed+us*rc-(j<0?0:vs*rd);
            let u=(diff-cross*d2*c_m[h])*c_m[k]*dets[k];
            let v=(d2-cross*diff*c_m[k])*c_m[h]*dets[k];
            if(u< -c_n[k]||v< -c_n[h]){
              u=-c_n[k];v=Math.max(-c_n[h],(d2-cross*u)*c_m[h]);
              if(diff-cross*v>u/c_m[k]){
                v=-c_n[h];u=Math.max(-c_n[k],(diff-cross*v)*c_m[k]);
              }
            }
            if(omega!==1){
              u=Math.max(-c_n[k],omega*u);
              v=Math.max(-c_n[h],omega*v);
            }
            n=u;c_n[h]+=v;
            error=Math.abs(v)/c_m[h];
            if(v){
              ux-=x*v*mi;uy-=y*v*mi;us-=rc*v*ii;
              vx+=x*v*mj;vy+=y*v*mj;vs+=rd*v*ij;
            }
            z++;
          }
          if(!block&&omega!==1)n=Math.max(-c_n[k],omega*n);
          c_n[k]+=n;
          error=Math.max(error,Math.abs(n)/c_m[k]);
          if(n){
            ux-=x*n*mi;uy-=y*n*mi;us-=ra*n*ii;
            vx+=x*n*mj;vy+=y*n*mj;vs+=rb*n*ij;
          }
          const end=block?k+1:k;
          for(;k<=end;k++){
            const ta=c_ta[k],tb=c_tb[k],max=.54*c_n[k];
            const vt=(j<0?0:-vx*y+vy*x+vs*tb)+ux*y-uy*x-us*ta;
            const t=Math.max(-max,Math.min(max,c_t[k]-omega*vt*c_mt[k]))-c_t[k];
            c_t[k]+=t;
            error=Math.max(error,Math.abs(t)/c_mt[k]);
            if(t){
              ux-=-y*t*mi;uy-=x*t*mi;us-=ta*t*ii;
              vx+=-y*t*mj;vy+=x*t*mj;vs+=tb*t*ij;
            }
          }
          b_vx[i]=ux;b_vy[i]=uy;b_spin[i]=us;
          if(j>=0){b_vx[j]=vx;b_vy[j]=vy;b_spin[j]=vs}
          residual=Math.max(residual,error);
          if(error>.002||improved&&error===.002){
            if(rows&&!rows.fixed[end]){rows.fixed[end]=1;if(block)rows.fixed[end-1]=1}
            if(pass>=frontierPass)frontier.reopen(i,j,pass+1);else until[island[i]]=pass+1;
          }
        }
        if(improved&&c.blocks&&pass>frontierPass&&(pass&31)===23&&pass<240){
          residual=Math.max(residual,this.chains.run(b,c,list,size,frontier,pass+1,f,shear));
        }
        if(improved){
          if(pass>=18&&residual>last*1.15&&++bad>=3)factor=1;
          last=residual;
          if(residual<.002||pass===255||pass>=frontierPass&&(pass&63)===63){
            const exact=check(b,c,pass>=frontierPass?frontier:null,pass+1,shear);
            if(exact>=.002&&pass<frontierPass)until.fill(pass+1,0,b.size);
            residual=Math.max(residual,exact);
          }
        }
        if(!soft&&(pass===255||residual<.002)){
          // Report the full error, including the unaccelerated axial rows.
          const finalError=check(b,c,null,0);
          f.pgsPeak=Math.max(f.pgsPeak,finalError);
          if(finalError>=.002)f.pgsUnmet++;
        }
        if(pass===255)f.pgsLimit++;
        if(residual<.002)break;
        if(pass>=frontierPass)size=frontier.gather(c.size);
      }
    }
    if(rows)for(let k=0;k<c.size;k++)if(rows.use[k]&&!rows.fixed[k])f.cleanRows++;
    // Split position impulses never enter kinetic energy. Update each
    // separation with the corrections already made by neighbouring rows.
    const dx=this.dx,dy=this.dy,da=this.da;
    // A row needs rechecking only if one endpoint received a correction
    // since this row last separated. Newly transferred pressure reopens it.
    const changed=this.changed,tested=c.tested;
    changed.fill(1,0,b.size);tested.fill(0,0,c.size);
    const work=this.frontier;
    if(c.depth>.006)work.begin(c,b.size);
    let stamp=1;until.fill(0,0,b.size);
    // A different island may still be running CCD when this one
    // finishes. Do not truncate a local solve at its neighbour's split.
    // When the normal budget ends with a live residual, follow
    // only the remaining pressure frontier while it still improves.
    let prior=Infinity,stalled=0;
    for(let pass=0;(pass<128||(rows||improved)&&stalled<2)&&c.depth>.006&&work.size;pass++){
      f.positionIterations++;f.positionRows+=work.size;
      let deepest=0;
      work.count=0;
      for(let z=0;z<work.size;z++){
        const k=work.queue[pass&1?work.size-1-z:z];
        const i=c_i[k],j=c_j[k],x=c_x[k],y=c_y[k],ra=c_armA[k],rb=c_armB[k];
        if(until[island[i]]<pass||pass>=128&&!rows&&!shear[island[i]])continue;
        if(tested[k]>=changed[i]&&(j<0||tested[k]>=changed[j]))continue;
        tested[k]=stamp;
        const shift=.006-dx[i]*x-dy[i]*y+(j<0?0:dx[j]*x+dy[j]*y);
        const gap=c_sep[k]+shift-da[i]*ra+(j<0?0:da[j]*rb);
        let n=-gap*c_m[k];
        if(pair[k]===1){
          const h=k+1,rc=c_armA[h],rd=c_armB[h],cross=crosses[k];
          const other=c_sep[h]+shift-da[i]*rc+(j<0?0:da[j]*rd);
          if(gap>=0&&other>=0)continue;
          deepest=Math.max(deepest,-other,-gap);
          if(Math.min(gap,other)<=-.002)until[island[i]]=pass+1;
          if(Math.min(gap,other)<-.0001){work.mark(i,pass+1);work.mark(j,pass+1)}
          let v=(-other+cross*gap*c_m[k])*c_m[h]*dets[k];
          n=(-gap+cross*other*c_m[h])*c_m[k]*dets[k];
          if(n<0||v<0){
            // Complementarity at a rocking edge. If the second
            // endpoint alone leaves the first penetrating, switch.
            n=0;v=Math.max(0,-other*c_m[h]);
            if(gap+cross*v<0){v=0;n=Math.max(0,-gap*c_m[k])}
          }
          v*=.94;changed[i]=++stamp;if(j>=0)changed[j]=stamp;
          dx[i]-=x*v*b_im[i];dy[i]-=y*v*b_im[i];da[i]-=rc*v*b_ii[i];
          if(j>=0){dx[j]+=x*v*b_im[j];dy[j]+=y*v*b_im[j];da[j]+=rd*v*b_ii[j]}
        }
        if(n<=0)continue;
        if(gap<=-.002)until[island[i]]=pass+1;
        if(gap<-.0001){work.mark(i,pass+1);work.mark(j,pass+1)}
        changed[i]=++stamp;if(j>=0)changed[j]=stamp;
        deepest=Math.max(deepest,-gap);n*=j<0&&ra===0?1:!pair[k]&&ra===0&&rb===0?1.02:.94;
        dx[i]-=x*n*b_im[i];dy[i]-=y*n*b_im[i];da[i]-=ra*n*b_ii[i];
        if(j>=0){dx[j]+=x*n*b_im[j];dy[j]+=y*n*b_im[j];da[j]+=rb*n*b_ii[j]}
      }
      if(deepest<.002)break;
      if(pass>=127&&pass%8===7){
        stalled=deepest>=prior*.999?stalled+1:0;prior=Math.min(prior,deepest);
      }
      if(work.linkedCount&&(pass===1||pass%8===7&&deepest>.008))stamp=work.lift(dx,dy,da,changed,stamp,pass+1);
      work.next();
    }

    for(let i=0;i<b.size;i++)if(!b_sleep[i]&&left[i]){
      b_x[i]+=dx[i];b_y[i]+=dy[i];b_angle[i]+=da[i];
      if(da[i]){b.cos[i]=Math.cos(b_angle[i]);b.sin[i]=Math.sin(b_angle[i])}
    }
  }
  sleep(s,held,gravity){
    const b=s.rigid,p=this.parent;
    this.groups(b,this.current);
    this.still.fill(1,0,b.size);this.head.fill(0,0,b.size);
    for(let i=0;i<b.size;i++)if(!b.sleep[i]){
      const speed=b.vx[i]**2+b.vy[i]**2+(b.radius[i]*b.spin[i])**2;
      if(speed>2.25||held===i||this.dx[i]**2+this.dy[i]**2>.0064)b.quiet[i]=0;
      else b.quiet[i]++;
      // Shorter dwell only for a sustained, near-motionless island.
      // Reset the history on wake, slot reuse and any material motion.
      if(this.gameMode){
        const correction=this.dx[i]**2+this.dy[i]**2+(b.radius[i]*this.da[i])**2;
        const motion=speed+3600*correction;
        this.activity[i]=b.quiet[i]<=1||this.tracked[i]!==b.revision[i]?motion:.8*this.activity[i]+.2*motion;
        this.tracked[i]=b.revision[i];
        if(b.quiet[i]>=20&&motion<.09&&this.activity[i]<.09)continue;
      }
      if(b.quiet[i]<32)this.still[p[i]]=0;
    }
    // Slow rolling about an edge is not static equilibrium. For
    // gravity-supported islands with no side reactions require a
    // compressive support span containing the actual centre of mass.
    if(gravity>0){
      const c=this.current,{low,high,weight,moment}=this;
      this.shear.fill(0,0,b.size);
      low.fill(Infinity,0,b.size);high.fill(-Infinity,0,b.size);
      weight.fill(0,0,b.size);moment.fill(0,0,b.size);
      for(let i=0;i<b.size;i++)if(!b.sleep[i]&&this.still[p[i]]){
        const g=p[i];weight[g]+=1/b.im[i];moment[g]+=b.x[i]/b.im[i];
      }
      for(let k=0;k<c.size;k++){
        if(c.j[k]>=0||c.sep[k]>.055)continue;
        const i=c.i[k],g=p[i];
        if(!this.still[g])continue;
        if(c.y[k]<.48){low[g]=-Infinity;high[g]=Infinity;continue}
        this.shear[g]=1;
        const x=b.x[i]+c.ax[k];
        low[g]=Math.min(low[g],x);high[g]=Math.max(high[g],x);
      }
      for(let i=0;i<b.size;i++)if(weight[i]){
        const x=moment[i]/weight[i];
        if(this.gameMode&&!this.shear[i]||x<low[i]-1e-8||x>high[i]+1e-8)this.still[i]=0;
      }
    }
    let count=0;
    for(let i=0;i<b.size;i++)if(!b.sleep[i]){
      const g=p[i];
      if(!this.still[g]){count++;continue}
      b.spin[i]=b.vx[i]=b.vy[i]=0;b.sleep[i]=1;
      b.nextSleep[i]=this.head[g];this.head[g]=b.slot[i];
    }
    for(let i=0;i<b.size;i++)if(b.sleep[i]&&!b.group[i])b.group[i]=this.head[p[i]];
    return count;
  }
}
// Sleeping groups are linked by stable proxy slots, independent of row swaps.
export function wake(s,k){
  const b=s.rigid,p=s.slots;
  if(p.layer[k]!==1)return;
  let v=b.group[p.row[k]]||k;
  while(v){
    const i=p.row[v];v=b.nextSleep[i];
    if(b.sleep[i])s.woken++;
    b.quiet[i]=b.sleep[i]=b.nextSleep[i]=b.group[i]=0;
  }
}
