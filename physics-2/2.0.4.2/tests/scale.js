import {Runtime} from '../core/runtime.js';
import {Runtime as Reference} from '../../2.0.4.1/core/runtime.js';
import {Preview} from '../ui/preview.js';
import {Preview as Full} from '../../2.0.4.1/ui/preview.js';
import {pile} from '../bench/load.js';
import {distribution} from '../bench/metrics.js';

const route=[[.96,.91],[.04,.91],[.93,.36],[.05,.78],[.96,.81],
  [.06,.12],[.92,.93],[.05,.87],[.96,.2],[.04,.92]];

export async function compare(count,reference,canvas,next,layout='offset',observe=null){
  const scene=pile(count,layout),{width:w,height:h}=scene;
  const rt=reference?new Reference():new Runtime();
  const view=reference?new Full(canvas):new Preview(canvas),f={};
  rt.level=2;
  rt.load(scene,112005);view.prepare(rt);
  const b=rt.store.rigid,hand=rt.grip;
  const result={version:reference?'2.0.4.1':'2.0.4.2',count,layout};
  // Equal tick windows independent of rendering and event-loop speed.
  async function settle(steps){
    let start=performance.now(),sum=0,lastActive=0;
    rt.clock.suspend();rt.run(0,f);
    for(let n=1;n<=steps;n++){
      rt.run(n*1000/60,f);
      sum+=f.tickMs;
      if(b.active)lastActive=n;
      if(observe&&[60,120,300,600].includes(n))observe(rt,n);
      if(typeof window!=='undefined'&&performance.now()-start>120){
        await next();start=performance.now();
      }
    }
    return {steps,active:b.active,asleep:count-b.active,sleepTick:lastActive===steps?null:lastActive+1,physics:sum/steps};
  }
  result.before=await settle(Math.ceil(90*Math.sqrt(count/1000)));
  view.draw(rt);
  const center=Math.floor(scene.rows/2)*scene.cols+Math.floor(scene.cols/2);
  const x=b.x[center],y=b.y[center],knots=[[x/w,(y-6)/h],...route];
  rt.clock.suspend();await next();
  rt.run(performance.now(),f);
  if(!hand.pick(x,y)||hand.row()!==center)throw Error('Centre miss');
  result.wakeAtPick=b.active;
  for(const name of layout==='offset'||count!==1000?['local']:['local','stir']){
    const duration=name==='local'?600:2500;
    const frames=[],stages={spatial:0,neighbors:0,detect:0,guardMs:0,solve:0};
    let physics=0,ticks=0,lag=0,peak=0,woken=0,draw=0;
    const start=performance.now();
    let last=start;
    while(last-start<duration){
      await next();
      const now=performance.now(),elapsed=Math.min(duration,now-start);
      if(name==='local')hand.move(x,y-6*elapsed/duration,now);
      else{
        const t=elapsed/250,j=Math.min(9,Math.floor(t)),u=t-j,a=knots[j],z=knots[j+1];
        hand.move(w*(a[0]+u*(z[0]-a[0])),h*(a[1]+u*(z[1]-a[1])),now);
      }
      rt.run(now,f);
      const mark=performance.now();
      view.draw(rt);
      const end=performance.now();
      draw+=end-mark;
      frames.push(end-last);
      lag+=(end-last)*Math.hypot(hand.x-b.x[center],hand.y-b.y[center]);
      last=end;
      ticks+=f.steps;physics+=f.tickMs;
      peak=Math.max(peak,b.active);
      woken+=f.woken;
      for(const key in stages)stages[key]+=f[key];
    }
    const elapsed=last-start;
    for(const key in stages)stages[key]/=ticks;
    result[name]={fps:1000*frames.length/elapsed,...distribution(frames),
      speed:100000*ticks/60/elapsed,ticks,frames:frames.length,physics:physics/ticks,
      peak,woken,asleep:count-b.active,lag:lag/elapsed,draw:draw/frames.length,...stages};
  }
  hand.release(performance.now());
  result.after=await settle(120);
  if(b.size!==count||!b.x.subarray(0,count).every(Number.isFinite)||
     !b.y.subarray(0,count).every(Number.isFinite))throw Error('Invalid body state');
  return result;
}
