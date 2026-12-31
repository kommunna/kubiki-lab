import {clampScene,stackScene} from "../bench/materials.js";
import {Runtime} from '../core/runtime.js';
import {Runtime as Reference} from '../../2.0.6.3/core/runtime.js';
import {Preview} from '../ui/preview.js';
import {Preview as Previous} from '../../2.0.6.3/ui/preview.js';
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
export function overlap(s,onDeep=null){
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
    order.push({l,r,h,d,faces,box:!g,rev:b.revision?.[i]});
  }
  order.sort((a,b)=>a.l-b.l);
  let two=0,five=0,max=0,deepBoxes=0;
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
      if(gap>2){
        two++;
        if(onDeep)onDeep(Math.min(a.rev,b.rev),Math.max(a.rev,b.rev),gap);
      }
      if(gap>5){five++;if(a.box&&b.box)deepBoxes++}
      max=Math.max(max,gap);
    }
  }
  return {two,five,max,deepBoxes};
}
// Test only. Capture immutable geometry references, not recycled slot
// identities. Offline SAT tracks the duration of a particular overlap
// even if row numbers change. A new shape starts a separate interval.
const keys=['x','y','r','halfY','angle','geometry','revision'];
function snapshot(b,count){
  const rigid={size:0};
  for(const key of keys)rigid[key]=new b[key].constructor(count);
  return {rigid,shapes:null};
}
function writePose(out,s){
  const b=s.rigid,d=out.rigid;
  d.size=b.size;
  for(const key of keys)d[key].set(b[key].subarray(0,b.size));
  out.shapes=s.shapes.slice();
}
function durations(samples){
  let peak=0,longest=0,longest5=0,stepsAbove2=0,stepsAbove5=0;
  let previous=new Map();
  for(const sample of samples){
    const current=new Map();
    const a=overlap(sample,(low,high,gap)=>{
      const key=low+'/'+high,old=previous.get(key);
      const two=(old?.two||0)+1,five=gap>5?(old?.five||0)+1:0;
      longest=Math.max(longest,two);longest5=Math.max(longest5,five);
      current.set(key,{two,five});
    });
    if(a.two)stepsAbove2++;
    if(a.five)stepsAbove5++;
    peak=Math.max(peak,a.max);
    previous=current;
  }
  return {peak,longest,longest5,stepsAbove2,stepsAbove5};
}

const path=[[600,410],[1080,554],[120,524],[1030,305],[148,550],[1030,540],[1160,585],[1160,585]];
const phases=['pairMs','guardMs','pinchMs','geometryMs','captureMs','damageMs','flexMs','splitMs','solve',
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
// Keep the previous runtime untouched. Both engines use the same scene
// and tick-indexed inputs. The materials determine the actual body counts.
export async function compare(id,old,canvas,next){
  if(!['wood300','pile1000','wood1000','iron1000','debris'].includes(id))throw Error(id);
  const timber300=id==='wood300',mass=id==='debris',scene=scenes.find(s=>s.id===(mass?'wood1000':id));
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
    if(rt.clock.tick!==1)throw Error('Неверный такт раскола');
  }
  // Start at the same instant in physical time; preconditioning is
  // outside FPS. No synthetic ticks inside the timed stir.
  await prepare(mass?8:60);view.draw(rt);
  const target=timber300?150:525;
  if(!hand.pick(b.x[target],b.y[target]))throw Error('Промах захвата');
  if(!mass)await prepare(12);
  const initialCount=b.size,frames=[],length=mass?4:timber300?5:7;
  const rounds=1,history=[];
  const cycle=length*(path.length-1);
  const steps=cycle*rounds,begin=rt.clock.tick,end=begin+steps;
  const tick=hand.step.bind(hand);
  // Snapshot before the last material commit. Run the independent
  // penetration test only after timing the real-time interaction.
  let preMetal=null;
  if(id==='iron1000'){
    const finish=material.finish.bind(material);
    const rigid={size:b.size};
    for(const key of ['x','y','r','halfY','angle','geometry'])rigid[key]=new b[key].constructor(b.size);
    material.finish=(rt)=>{
      if(rt.clock.tick===end-1){
        for(const key of ['x','y','r','halfY','angle','geometry'])rigid[key].set(b[key].subarray(0,b.size));
        preMetal={rigid,shapes:rt.store.shapes.slice()};
      }
      finish(rt);
    };
  }
  const poses=timber300||id==='pile1000'?
    Array.from({length:steps},()=>snapshot(b,b.capacity)):null;
  let measurement=0,tickLag=0;
  const simulate=rt.step;
  rt.step=(k,dt)=>{
    simulate(k,dt);
    const mark=performance.now();
    const row=hand.row();
    if(row<0)throw Error('Потерян захват');
    const co=b.cos[row],si=b.sin[row];
    tickLag+=Math.hypot(hand.x-b.x[row]-hand.u*co+hand.v*si,hand.y-b.y[row]-hand.u*si-hand.v*co);
    if(poses){
      const index=k-begin;
      if(poses[index].rigid.x.length<b.size)poses[index]=snapshot(b,b.capacity);
      writePose(poses[index],rt.store);
    }
    measurement+=performance.now()-mark;
    if(timber300&&(k-begin+1)%cycle===0){
      let fragments=0,tiny=0;
      for(let j=0;j<b.size;j++)if(b.wear[j]>0){
        fragments++;
        const area=1/(.7*b.im[j]),length=2*Math.max(b.r[j],b.halfY[j]);
        if(area<12&&length<=10&&area/length<=3.4)tiny++;
      }
      history.push({count:b.size,fragments,tiny,dust:material.dusted||0});
    }
  };
  hand.step=(rt,k,dt)=>{
    const local=(k-begin)%cycle;
    const a=Math.floor(local/length),u=(local%length+1)/length;
    if(!timber300)hand.move(path[a][0]+u*(path[a+1][0]-path[a][0]),path[a][1]+u*(path[a+1][1]-path[a][1]));
    else hand.move((path[a][0]+u*(path[a+1][0]-path[a][0]))*rt.indexWidth/1200,
              (path[a][1]+u*(path[a+1][1]-path[a][1]))*rt.indexHeight/600);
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
    const i=hand.row();
    if(i<0)throw Error('Потерян захват');
    const co=b.cos[i],si=b.sin[i];
    lag+=(now-last)*Math.hypot(hand.x-b.x[i]-hand.u*co+hand.v*si,hand.y-b.y[i]-hand.u*si-hand.v*co);
    time+=f.tickMs;area+=b.size*f.steps;
    for(const key of phases)per[key]+=f[key]??0;
    bytes=Math.max(bytes,rt.bytes);last=now;
  }
  const elapsed=last-start;
  rt.step=simulate;hand.step=tick;
  const count=b.size,forms=counts(b,rt.store),pressed=overlap(rt.store);
  hand.release();
  const final=totals(rt.store);
  if(Math.abs(final.mass+(material.dustMass||0)-initial.mass)>initial.mass*1e-7)throw Error('Потеря массы');
  if(b.size+(material.dusted||0)<initialCount||![b.x,b.y,b.angle,b.vx,b.vy,b.spin].every(a=>a.subarray(0,b.size).every(Number.isFinite)))throw Error('Некорректное состояние');
  for(const key of phases)per[key]/=steps;
  return {id,version:old?'2.0.6.3':'2.0.6.4',initialCount,count,meanCount:area/steps,forms,
    bytes,split:splitStats,steps,frames:frames.length,fps:1000*frames.length/elapsed,...distribution(frames),
    speed:100000*steps/(elapsed*60),physics:(time-measurement)/steps,first,worst,lag:lag/elapsed,
    measurement:measurement/steps,tickLag:tickLag/steps,duration:poses?durations(poses):null,draw:draw/frames.length,
    per,pressed,beforeMetal:preMetal?overlap(preMetal):null,mass:final.mass,active:b.active,history,erodedMass:material.dustMass||0,energy:final.energy};
}

// Real grip and ordinary world step. Neither version receives synthetic
// impacts. Record the intact stack separately from detached pieces.
export async function squeeze(old,canvas,next,dist=24,top=false,free=true,metal=false,id="clamp"){
  const Engine=old?Reference:Runtime,Render=old?Previous:Preview;
  const rt=new Engine(),s=rt.store,b=s.rigid,d=rt.world.materials,hand=rt.grip,f={},view=new Render(canvas);
  rt.level=2;
  const stack=id==='stackWood'||id==='stackCubes';
  const scene=stack?stackScene(id==='stackCubes'):clampScene(top,metal);
  const y=stack?550:570,initial=scene.count;
  rt.load(scene,112005);view.prepare(rt);
  hand.free=free;
  rt.run(0,f);
  for(let n=1;n<=20;n++)rt.run(n*1000/60,f,n);
  view.draw(rt);
  if(rt.clock.tick!==20||!hand.pick(600,y))throw Error('Не удалось захватить верхний блок');
  const step=rt.step,frames=[];
  let before=0,after=0,firstSplit=0,damage=0,flip=false,probe=0,elapsedStep=0;
  let height=20,lag=0,contactLost=false,moving=0;
  let deep=0,severe=0,streak=0,longest=0,fullHold=0,postDeep=0,moveY=0;
  let pressMs=0;
  rt.step=(k,dt)=>{
    hand.move(600,y+dist*Math.min(1,(k-19)/30));
    step(k,dt);
    const start=performance.now(),i=stack?1:+top;
    const depth=overlap(s).max;
    if(b.size>initial&&!firstSplit)firstSplit=k+1;
    if(!Number.isFinite(depth))throw Error('Некорректная глубина');
    if(depth>2){
      if(firstSplit)postDeep++;
      else deep++;
      longest=Math.max(longest,++streak);
    }else streak=0;
    if(depth>5)severe++;
    if(k>=50&&depth>=19.99)fullHold++;
    if(firstSplit)after=Math.max(after,depth);
    else{
      before=Math.max(before,depth);
      for(let j=1;j<initial;j++){
        if(b.y[j]>=b.y[j-1]&&Math.abs(b.x[j]-b.x[j-1])<20)flip=true;
      }
      const front=d.states[b.slot[i]]?.front;
      if(front)damage=Math.max(damage,1-front.remaining/front.strength);
      height=2*b.halfY[i];
    }
    const j=hand.row();
    if(j<0)contactLost=true;
    else{
      const px=b.x[j]+hand.u*b.cos[j]-hand.v*b.sin[j];
      const py=b.y[j]+hand.u*b.sin[j]+hand.v*b.cos[j];
      const error=Math.hypot(hand.x-px,hand.y-py);
      lag+=error;
      if(k<50)moving+=error;
      if(k===49)moveY=py-y;
    }
    probe+=performance.now()-start;
  };
  rt.clock.suspend();rt.clock.debt=0;
  await next();
  const start=performance.now();
  rt.run(start,f);
  let last=start;
  while(rt.clock.tick<110){
    await next();
    rt.run(performance.now(),f,110);
    elapsedStep+=f.tickMs;pressMs+=f.pinchMs;
    view.draw(rt);
    const now=performance.now();
    frames.push(now-last);last=now;
  }
  const elapsed=last-start;
  return {id,version:old?'2.0.6.3':'2.0.6.4',dist,top,free,metal,frames:frames.length,
    fps:1000*frames.length/elapsed,...distribution(frames),speed:150000/elapsed,
    physics:(elapsedStep-probe)/90,lag:lag/90,before,after,flip,contactLost,firstSplit,
    damage:firstSplit?1:damage,fragments:firstSplit?b.size-initial+1:0,count:b.size,height,
    deep,postDeep,severe,fullHold,longest,moveY,movingLag:moving/30,pinchMs:pressMs/90};
}
