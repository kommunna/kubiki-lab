import {Runtime} from '../core/runtime.js';
import {Runtime as Reference} from '../../2.0.5.1/core/runtime.js';
import {Preview} from '../ui/preview.js';
import {Preview as Previous} from '../../2.0.5.1/ui/preview.js';
import {scenes} from '../bench/scenes.js';
import {distribution} from '../bench/metrics.js';
import {split,totals} from './split.js';

function depth(a,b){
  let low=Infinity;
  for(let i=0,j=a.length-2;i<a.length;j=i,i+=2){
    const u=a[i+1]-a[j+1],v=a[j]-a[i];
    let best=-Infinity;
    for(let k=0;k<b.length;k+=2)best=Math.max(best,u*(a[i]-b[k])+v*(a[i+1]-b[k+1]));
    if(best<=0)return 0;
    low=Math.min(low,best/Math.hypot(u,v));
  }
  return low;
}
// Independent post-step SAT. Maximum convex witness depth per body pair.
export function overlap(s){
  const b=s.rigid,order=[];
  for(let i=0;i<b.size;i++){
    const g=s.shapes[b.geometry[i]];
    const w=b.r[i],v=b.halfY[i];
    const parts=!g?[[-w,-v,w,-v,w,v,-w,v]]:g.leaves.map(n=>n.part);
    const c=Math.cos(b.angle[i]),t=Math.sin(b.angle[i]);
    let l=Infinity,r=-Infinity,h=Infinity,d=-Infinity;
    const faces=parts.map(p=>{
      const a=[];
      for(let j=0;j<p.length;j+=2){
        const x=b.x[i]+p[j]*c-p[j+1]*t,y=b.y[i]+p[j]*t+p[j+1]*c;
        l=Math.min(l,x);r=Math.max(r,x);h=Math.min(h,y);d=Math.max(d,y);a.push(x,y);
      }
      return a;
    });
    order.push({l,r,h,d,faces});
  }
  order.sort((a,b)=>a.l-b.l);
  let two=0,five=0,max=0;
  for(let i=0;i<order.length;i++){
    const a=order[i];
    for(let j=i+1;j<order.length&&order[j].l<a.r;j++){
      const b=order[j];
      if(b.d<=a.h||b.h>=a.d)continue;
      let gap=0;
      for(const u of a.faces)for(const v of b.faces){
        const first=depth(u,v);
        if(first>0)gap=Math.max(gap,Math.min(first,depth(v,u)));
      }
      if(gap>2)two++;
      if(gap>5)five++;
      max=Math.max(max,gap);
    }
  }
  return {two,five,max};
}
export async function compare(id,old,canvas,next){
  const mass=id==='debris',sample=mass?split(old):null;
  const rt=old?new Reference():sample?.rt??new Runtime(),view=old?new Previous(canvas):new Preview(canvas);
  const scene=sample?.reference??sample?.rt?.scene??scenes.find(s=>s.id===id);
  const f={},comb=id==='combs',cube=id==='pile1000'||id==='wood1000';
  if(!['shards','combs','pile1000','wood1000','debris'].includes(id))throw Error(id);
  rt.level=2;
  if(!sample?.rt)rt.load(scene,112005);
  view.prepare(rt);
  const initial=totals(rt.store);
  const b=rt.store.rigid,hand=rt.grip;
  async function advance(n,sample=false){
    rt.clock.suspend();rt.run(0,f,rt.clock.tick);
    const start=rt.clock.tick,prior=b.sleep.slice(),wakes=new Uint32Array(b.size);
    const causes={},again={},seen=new Uint32Array(b.size);
    let sum=0,last=performance.now(),first=0,tail=0,cost=0;
    for(let j=1;j<=n;j++){
      if(sample&&j===Math.max(1,n-59))rt.store.traceWake=(row,cause)=>{
        causes[cause]=(causes[cause]||0)+1;
        if(++seen[row]>1)again[cause]=(again[cause]||0)+1;
      };
      rt.run(j*1000/60,f,start+j);
      if(rt.clock.tick!==start+j)throw Error("Step mismatch");
      cost+=(f.captureMs||0)+(f.damageMs||0)+(f.splitMs||0)+(f.flexMs||0);
      sum+=f.tickMs;if(j===1)first=f.tickMs;if(j>n-12)tail+=f.tickMs;
      if(sample&&j>n-60)for(let k=0;k<b.size;k++){
        if(prior[k]&&!b.sleep[k])wakes[k]++;
        prior[k]=b.sleep[k];
      }else if(j===n-60)prior.set(b.sleep);
      if(typeof window!=='undefined'&&performance.now()-last>100){await next();last=performance.now()}
    }
    rt.store.traceWake=null;
    return {active:b.active,steps:n,material:cost/n,ms:sum/n,first,tail:tail/Math.min(12,n),bytes:rt.bytes,causes,again,repeated:wakes.filter(n=>n>1).length};
  }
  const before=await advance(mass?8:comb?5:cube?60:120);
  view.draw(rt);
  let i=comb?0:525;
  if(!comb&&!cube&&!mass){
    let best=Infinity;
    for(let k=0;k<b.size;k++){
      const d=(b.x[k]-600)**2+(b.y[k]-480)**2;
      if(d<best){best=d;i=k}
    }
  }
  const x=b.x[i],y=b.y[i]+(comb?12:0);
  const path=comb?[[600,355],[602,316],[640,307],[585,321],[600,309]]:
    [[600,410],[1080,554],[120,524],[1030,305],[148,550],[1030,540],[1160,585],[1160,585]];
  const length=comb?8:mass?4:7,steps=length*(path.length-1);
  if(!hand.pick(x,y))throw Error('Grip missed');
  i=hand.row();
  const gentle=cube?await advance(12):null;
  const initialCount=b.size;
  const frames=[],begin=rt.clock.tick,end=begin+steps;
  const tick=hand.step.bind(hand);
  hand.step=(rt,k,dt)=>{
    const a=Math.floor((k-begin)/length),u=(k-begin)%length/length+1/length;
    hand.move(path[a][0]+u*(path[a+1][0]-path[a][0]),path[a][1]+u*(path[a+1][1]-path[a][1]));
    tick(rt,k,dt);
  };
  rt.clock.suspend();await next();
  const start=performance.now();
  rt.run(start,f);
  let time=0,checks=0,lag=0,first=null,draw=0,last=start;
  const worst={ms:0};
  let bytes=0,events=0,sampled=0,loads=0,growths=0;
  while(rt.clock.tick<end){
    await next();
    rt.run(performance.now(),f,end);
    const mark=performance.now();
    view.draw(rt);
    const now=performance.now();
    frames.push(now-last);draw+=now-mark;
    if(now-last>worst.ms){
      Object.assign(worst,{ms:now-last,at:rt.clock.tick-begin,draw:now-mark,physics:f.tickMs,
        detect:f.detect,solve:f.solve,neighbors:f.neighbors,spatial:f.spatial,steps:f.steps});
    }
    if(f.steps&&first===null)first=f.tickMs/f.steps;
    const co=b.cos[i],si=b.sin[i];
    lag+=(now-last)*Math.hypot(hand.x-b.x[i]-hand.u*co+hand.v*si,hand.y-b.y[i]-hand.u*si-hand.v*co);
    time+=f.tickMs;checks+=f.partChecks||0;
    bytes=Math.max(bytes,rt.bytes);events+=f.events||0;sampled+=f.sampled||0;
    loads+=f.impacts||0;growths+=f.growths||0;
    last=now;
  }
  const elapsed=last-start;
  hand.release();hand.step=tick;
  const parts=checks/steps,pressed=overlap(rt.store);
  const count=b.size;
  const after=await advance(12,true);
  const final=totals(rt.store);
  if(Math.abs(final.mass-initial.mass)>initial.mass*1e-7)throw Error('Потеря массы');
  if(b.size<initialCount||![b.x,b.y,b.angle,b.vx,b.vy,b.spin].every(a=>a.subarray(0,b.size).every(Number.isFinite)))throw Error('Invalid state');
  return {id,version:old?'2.0.5.1':'2.0.6',before,gentle,initialCount,count,bytes,events,loads,sampled,growths,split:sample?.splitStats,steps,frames:frames.length,
    fps:1000*frames.length/elapsed,...distribution(frames),speed:100000*steps/(elapsed*60),
    physics:time/steps,first,worst,lag:lag/elapsed,draw:draw/frames.length,parts,
    pressed,after,rest:overlap(rt.store)};
}
