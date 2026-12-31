import {Runtime} from '../core/runtime.js';
import {Runtime as Reference} from '../../2.0.6/core/runtime.js';
import {Preview} from '../ui/preview.js';
import {Preview as Previous} from '../../2.0.6/ui/preview.js';
import {scenes} from '../bench/scenes.js';
import {distribution} from '../bench/metrics.js';
import {totals} from './split.js';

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
const path=[[600,410],[1080,554],[120,524],[1030,305],[148,550],[1030,540],[1160,585],[1160,585]];
const phases=['pairMs','guardMs','geometryMs','captureMs','damageMs','flexMs','splitMs','solve',
  'smallPairs','smallCasts','axisReuse','axisReject','casts','requests','partChecks','points','growths','events'];
function counts(b,s){
  let box=0,tri=0,quad=0,other=0;
  for(let i=0;i<b.size;i++){
    const g=s.shapes[b.geometry[i]];
    if(!g)box++;
    else if(!g.root.left&&g.points.length===8)quad++;
    else if(!g.root.left&&g.points.length===6)tri++;
    else other++;
  }
  return {box,tri,quad,other};
}
// Keep the previous runtime untouched. Both engines create and break
// the same 1000 blanks, including all of their subsequent fractures.
export async function compare(id,old,canvas,next){
  if(!['pile1000','wood1000','iron1000','debris'].includes(id))throw Error(id);
  const mass=id==='debris',scene=scenes.find(s=>s.id===(mass?'wood1000':id));
  const Engine=old?Reference:Runtime,Render=old?Previous:Preview;
  const rt=new Engine(),view=new Render(canvas),f={};
  const b=rt.store.rigid,hand=rt.grip,material=rt.world.materials;
  rt.level=2;
  rt.load(scene,112005);view.prepare(rt);
  const initial=totals(rt.store);
  // Identical clock, step count and draw calls during preconditioning.
  async function prepare(n){
    rt.clock.suspend();rt.clock.debt=0;rt.run(0,f,rt.clock.tick);
    const start=rt.clock.tick;
    let last=performance.now();
    for(let j=1;j<=n;j++){
      rt.run(j*1000/60,f,start+j);
      if(rt.clock.tick!==start+j)throw Error('Пропущен такт');
      if(typeof window!=='undefined'&&performance.now()-last>100){await next();last=performance.now()}
    }
  }
  let splitStats=null;
  view.draw(rt);
  if(mass){
    await next();
    const t0=performance.now();
    rt.run(t0,f);
    let now;
    do{await next();now=performance.now()}while(now-t0<1000/60);
    material.wave();
    const t=performance.now();
    rt.run(t,f,1);
    const mark=performance.now();
    view.draw(rt);
    const end=performance.now();
    splitStats={launch:t-now,ms:f.tickMs,interval:end-t0,draw:end-mark,geometry:f.geometryMs,
      create:f.splitMs,damage:f.damageMs,bytes:rt.bytes,growths:f.growths,count:b.size,forms:counts(b,rt.store)};
    if(rt.clock.tick!==1||b.size!==2000)throw Error('Неэквивалентное разделение');
  }
  // Start at the same instant in physical time; preconditioning is
  // outside FPS. No synthetic ticks inside the timed stir.
  await prepare(mass?8:60);view.draw(rt);
  if(!hand.pick(b.x[525],b.y[525]))throw Error('Промах захвата');
  if(!mass)await prepare(12);
  const i=hand.row(),initialCount=b.size,frames=[],length=mass?4:7;
  const steps=length*(path.length-1),begin=rt.clock.tick,end=begin+steps;
  const tick=hand.step.bind(hand);
  hand.step=(rt,k,dt)=>{
    const a=Math.floor((k-begin)/length),u=((k-begin)%length+1)/length;
    hand.move(path[a][0]+u*(path[a+1][0]-path[a][0]),path[a][1]+u*(path[a+1][1]-path[a][1]));
    tick(rt,k,dt);
  };
  const per={},worst={ms:0};
  for(const key of phases)per[key]=0;
  let time=0,lag=0,draw=0,bytes=0,area=0,first=null;
  // The split and warmup are independently timed. Carry no leftover
  // wall time into the first measured command of either engine.
  rt.clock.suspend();rt.clock.debt=0;await next();
  const start=performance.now();
  rt.run(start,f);
  if(rt.clock.tick!==begin)throw Error("Смещение начала измерения");
  let last=start;
  while(rt.clock.tick<end){
    await next();
    const frameStart=performance.now();
    rt.run(frameStart,f,end);
    const mark=performance.now();
    view.draw(rt);
    const done=performance.now();
    if(material.spareTarget&&done-frameStart<10)material.spare(rt);
    const now=performance.now();
    frames.push(now-last);draw+=done-mark;
    if(now-last>worst.ms)Object.assign(worst,{ms:now-last,at:rt.clock.tick-begin,
      draw:done-mark,physics:f.tickMs,pairs:f.pairMs,ccd:f.guardMs,geometry:f.geometryMs,steps:f.steps});
    if(f.steps&&first===null)first=f.tickMs/f.steps;
    const co=b.cos[i],si=b.sin[i];
    lag+=(now-last)*Math.hypot(hand.x-b.x[i]-hand.u*co+hand.v*si,hand.y-b.y[i]-hand.u*si-hand.v*co);
    time+=f.tickMs;area+=b.size*f.steps;
    for(const key of phases)per[key]+=f[key]??0;
    bytes=Math.max(bytes,rt.bytes);last=now;
  }
  const elapsed=last-start;
  hand.step=tick;
  const count=b.size,forms=counts(b,rt.store),pressed=overlap(rt.store);
  // Compare identical post-run poses under both painters. Pixel readback
  // must never force a synchronization during the measured interval.
  let pixelDelta=null;
  if(!old){
    const sample=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    const prev=new Previous(canvas);
    prev.prepare(rt);prev.draw(rt);
    const ref=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    pixelDelta=0;
    for(let n=0;n<sample.length;n+=4)if(sample[n]!==ref[n]||sample[n+1]!==ref[n+1]||sample[n+2]!==ref[n+2]||sample[n+3]!==ref[n+3])pixelDelta++;
  }
  hand.release();
  const final=totals(rt.store);
  if(Math.abs(final.mass-initial.mass)>initial.mass*1e-7)throw Error('Потеря массы');
  if(b.size<initialCount||![b.x,b.y,b.angle,b.vx,b.vy,b.spin].every(a=>a.subarray(0,b.size).every(Number.isFinite)))throw Error('Некорректное состояние');
  for(const key of phases)per[key]/=steps;
  return {id,version:old?'2.0.6':'2.0.6.1',initialCount,count,meanCount:area/steps,forms,
    bytes,split:splitStats,steps,frames:frames.length,fps:1000*frames.length/elapsed,...distribution(frames),
    speed:100000*steps/(elapsed*60),physics:time/steps,first,worst,lag:lag/elapsed,draw:draw/frames.length,
    per,pressed,mass:final.mass,active:b.active,pixelDelta,energy:final.energy};
}
