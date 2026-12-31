import {reference,attachReference} from './reference.js';
const $=q=>document.querySelector(q),go=$('#go'),status=$('#state'),canvas=$('canvas');
const frames=()=>new Promise(resolve=>requestAnimationFrame(resolve));
const names={dense:'1 000 кубиков',press:'299 шариков',flick:'Бросок'};
const round=v=>v==null?null:Math.round(v*100)/100;
function stats(a){
  const n=a.length;
  if(!n)return {mean:null,p95:null,max:null};
  a.sort((x,y)=>x-y);
  return {mean:round(a.reduce((x,y)=>x+y,0)/n),p95:round(a[Math.ceil(n*.95)-1]),max:round(a[n-1])};
}
async function load(v){
  const base='../../'+v+'/';
  const [{Runtime},{Runner},{Preview},{scenes}]=await Promise.all(
    ['core/runtime.js','bench/runner.js','ui/preview.js','bench/scenes.js'].map(x=>import(base+x)));
  return {Runtime,Runner,Preview,scenes};
}
let cancelled=false;
document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelled=true});
async function next(){
  await frames();
  if(cancelled||document.hidden)throw Error('Вкладка была скрыта. Запустите сравнение заново.');
}
async function run({Runtime,Runner,Preview,scenes},id,v,M){
  const rt=new Runtime(),view=new Preview(canvas),runner=new Runner(rt,view);
  rt.world.solver.gameMode=true;rt.world.solver.matterMode=v==='2.0.3.11.3';
  const scene={...scenes.find(s=>s.id===id),commands:[]};
  runner.preview(scene,112005);
  const b=rt.store.rigid,hand=rt.grip,ref=M?attachReference(M,rt):null;
  const dense=id==='dense',flick=id==='flick',i=dense?525:flick?40:299;
  const duration=flick?1150:1800,hold=flick?150:duration;
  const step=rt.step,ms=[],pictures=[],intervals=[];
  let start=Infinity,completed=0;
  rt.step=(tick,dt)=>{
    const t=performance.now();
    if(ref)ref.step();else step(tick,dt);
    const finish=performance.now();
    if(t>=start&&t-start<duration)ms.push(finish-t);
    if(finish>=start&&finish-start<=duration)completed++;
    if(ref)ref.sync();
  };
  // Actual live runner for warm-up and measurement. No direct tick loop.
  while(rt.clock.tick<(flick?48:36)){await next();runner.update()}
  const bx=b.x.slice(0,b.size),by=b.y.slice(0,b.size),x=bx[i],y=by[i];
  const target=t=>dense?240*Math.min(t/1000,1):flick?450*Math.min(t/150,1):
    (1170-x)*(1-Math.abs(1-Math.min(7,t/230)%2));
  if(!hand.pick(x,y))throw Error('Не удалось взять тело');
  if(hand.row()!==i)throw Error('Взято другое тело');
  ref?.down(i,x,y);
  start=performance.now();hand.lastTime=start;
  let released=false,last=0,up=0,shift=0,releaseX=null,peakX=0,maxY=0;
  while(true){
    await next();
    const now=performance.now(),at=now-start;
    if(at>=duration)break;
    if(!released){
      const dx=target(at),dy=flick?-dx/90:0;
      hand.move(x+dx,y+dy,now);ref?.move(x+dx,y+dy);
    }
    const before=rt.clock.tick,version=view.version;
    runner.update();
    const time=performance.now()-start;
    if(time>duration)break;
    if(before===rt.clock.tick||version===view.version)continue;
    if(flick&&at>=hold&&!released){
      releaseX=b.x[i]-x;hand.release(performance.now());ref?.up();released=true;
    }
    let raised=0,moved=0;
    for(let k=0;k<b.size;k++)if(k!==i){
      if(by[k]-b.y[k]>=10)raised++;
      if(Math.abs(b.x[k]-bx[k])>=5)moved++;
    }
    up=Math.max(up,raised);shift=Math.max(shift,moved);
    peakX=Math.max(peakX,b.x[i]-x);maxY=Math.max(maxY,y-b.y[i]);
    pictures.push({time,x:b.x[i]-x,y:b.y[i]-y});
    intervals.push(time-last);last=time;
  }
  let k=0,dx=0,dy=0,error=0,n=0;
  for(let t=0;t<hold;t+=2){
    while(k<pictures.length&&pictures[k].time<=t){dx=pictures[k].x;dy=pictures[k++].y}
    const u=target(t);error+=Math.hypot(u-dx,(flick?-u/90:0)-dy);n++;
  }
  const f=stats(intervals),cost=stats(ms),travel=pictures.at(-1)?.x??0;
  return {id,v,frames:pictures.length,ticks:completed,canvas:[canvas.width,canvas.height],
    fps:round(pictures.length*1000/duration),p95:f.p95,pause:round(Math.max(f.max||0,duration-last)),
    cost,speed:round(100*completed*1000/60/duration),lag:round(error/n),
    travel:round(travel),peakX:round(peakX),rise:round(maxY),releaseX:round(releaseX),
    afterRelease:releaseX==null?null:round(travel-releaseX),up,shift};
}
go.onclick=async()=>{
  go.disabled=true;cancelled=false;$('tbody').replaceChildren();$('pre').textContent='';
  try{
    status.textContent='Загрузка эталона и движков…';
    const [old,adapted,M]=await Promise.all([load('2.0.3.11.2'),load('2.0.3.11.3'),reference()]);
    const results=[];
    for(const id of Object.keys(names))for(const [v,modules,ref] of [
      ['2.0.3.11.2',old],['2.0.3.11.3',adapted],['Matter 0.20.0',adapted,M]]){
      status.textContent=names[id]+' · '+v+' · '+(results.length+1)+' / 9';
      const r=await run(modules,id,v,ref);
      results.push(r);
      const row=$('tbody').insertRow();
      for(const value of [names[id],v,r.fps,r.p95,r.pause,r.cost.mean,r.speed+'%',r.lag,r.travel,r.up,r.shift])
        row.insertCell().textContent=value??'—';
      $('pre').textContent=JSON.stringify(results,null,2);
    }
    status.textContent='Готово';
  }catch(e){status.textContent=e.message;console.error(e)}
  finally{go.disabled=false}
};
if(location.search==='?run=1')go.click();
