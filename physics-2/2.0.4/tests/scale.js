// External A/B fixture. No patches to either runtime, one camera, same
// physical dimensions, input path, drawing calls and real-time clock.
import {Runtime} from '../core/runtime.js';
import {Runtime as Reference} from '../../2.0.3.11.9.1/core/runtime.js';
import {Preview} from '../ui/preview.js';
import {pile} from '../bench/load.js';
import {distribution} from '../bench/metrics.js';

const route=[[.96,.91],[.04,.91],[.93,.36],[.05,.78],[.96,.81],
  [.06,.12],[.92,.93],[.05,.87],[.96,.2],[.04,.92]];

export async function compare(count,reference,canvas,next){
  const scene=pile(count),{width:w,height:h}=scene;
  const rt=reference?new Reference(null,()=>performance.now(),w,h):new Runtime();
  if(reference){
    Object.assign(rt.world.solver,{gameMode:true,matterMode:true});
    rt.indexWidth=w;rt.indexHeight=h;
  }else rt.level=2; // Collect the same coarse stage timings as the reference.
  const view=new Preview(canvas),f={};
  rt.load(scene,112005);view.prepare(rt);
  const b=rt.store.rigid,hand=rt.grip;
  const sleeping=()=>{
    let n=0;
    for(let i=0;i<b.size;i++)n+=b.sleep[i];
    return n;
  };
  const memory=()=>rt.store.allocated+rt.index.bytes+rt.world.bytes;
  const result={version:reference?'11.9.1':'2.0.4',count,w,h};
  // Equal physical duration per A/B pair. Exclude fixture preparation
  // from real-time frame statistics. Yield to the browser on long setups.
  const settle=Math.ceil(90*Math.sqrt(count/1000));
  let start=performance.now(),yielded=start;
  for(let t=0;t<=settle;t++){
    rt.run(t*1000/60,f,t);
    if(performance.now()-yielded>120){await next();yielded=performance.now()}
  }
  view.draw(rt);
  result.settle={ticks:rt.clock.tick,asleep:sleeping(),memory:memory()};
  const center=Math.floor(scene.rows/2)*scene.cols+Math.floor(scene.cols/2);
  const x=b.x[center],y=b.y[center];
  const knots=[[x/w,(y-6)/h],...route];
  rt.clock.suspend();await next();
  rt.run(performance.now(),f);
  for(const [name,duration] of [['rest',350],['local',500],['stir',2500],['release',900]]){
    const frames=[],stages={spatial:0,neighbors:0,detect:0,guardMs:0,solve:0};
    let physics=0,ticks=0,lag=0,peak=0,woken=0;
    start=performance.now();
    let last=start;
    if(name==='local'){
      if(!hand.pick(x,y)||hand.row()!==center)throw Error('Centre miss');
      hand.lastTime=start;
      result.wakeAtPick=count-sleeping();
    }
    if(name==='release')hand.release(start);
    while(last-start<duration){
      await next();
      const now=performance.now(),elapsed=Math.min(duration,now-start);
      if(name==='local')hand.move(x,y-6*elapsed/duration,now);
      if(name==='stir'){
        const t=elapsed/250,j=Math.min(9,Math.floor(t)),u=t-j,a=knots[j],z=knots[j+1];
        hand.move(w*(a[0]+u*(z[0]-a[0])),h*(a[1]+u*(z[1]-a[1])),now);
      }
      rt.run(now,f);
      view.draw(rt);
      const end=performance.now();
      frames.push(end-last);
      if(hand.handle)lag+=(end-last)*Math.hypot(hand.x-b.x[center],hand.y-b.y[center]);
      last=end;
      ticks+=f.steps;physics+=f.tickMs;
      peak=Math.max(peak,rt.active||0);
      woken+=f.woken;
      for(const key in stages)stages[key]+=f[key];
    }
    const elapsed=last-start;
    for(const key in stages)stages[key]/=ticks;
    result[name]={fps:1000*frames.length/elapsed,...distribution(frames),
      speed:100000*ticks/60/elapsed,ticks,frames:frames.length,physics:physics/ticks,
      peak,woken,asleep:sleeping(),lag:lag/elapsed,memory:memory(),...stages};
    if(b.size!==count||!b.x.subarray(0,count).every(Number.isFinite)||
       !b.y.subarray(0,count).every(Number.isFinite))throw Error('Invalid body state');
  }
  return result;
}
