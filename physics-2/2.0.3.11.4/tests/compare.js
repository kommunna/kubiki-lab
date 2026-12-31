const $=q=>document.querySelector(q),go=$('#go'),status=$('#state'),canvas=$('canvas');
const frames=()=>new Promise(resolve=>requestAnimationFrame(resolve));
const names={dense:'1 000 кубиков',extra:'Куча + контур и песчинка',press:'299 шариков',thin:'Бросок · 2 px'};
function fixture(scenes,id){
  const dense=scenes.find(s=>s.id==='dense');
  if(id==='extra')return {...dense,commands:[],count:1001,build(s,seed){
    dense.build(s,seed);
    // One notched body along the stroke. The distant grain stays outside
    // the stack and runs on its own granular clock.
    const poly=s.polygon([-10,-10,-3,-10,-3,-4,3,-4,3,-10,10,-10,10,9,-10,9]);
    s.reshape(s.slots.id[s.rigid.slot[529]],3,1,1,poly);
    s.add(2,3,18,30,2.1);
  }};
  if(id==='thin')return {...dense,commands:[],count:2,gravity:0,build(s){
    s.add(1,1,100,300,10);s.add(1,1,620,300,1,240);
  }};
  return {...scenes.find(s=>s.id===id),commands:[]};
}
// Endpoint diagnostic, independent of each solver's own CCD counters.
// A full chord through a neighbour's inner disk, with both ends outside.
// The plate uses its moving local normal and the actual side at each tick.
function through(b,i,thin){
  if(thin){
    const x=(b.x[0]-b.x[1])*b.cos[1]+(b.y[0]-b.y[1])*b.sin[1];
    const y=(b.y[0]-b.y[1])*b.cos[1]-(b.x[0]-b.x[1])*b.sin[1];
    return +(b.px[0]<=b.px[1]&&x>0&&Math.abs(y)<240);
  }
  let misses=0;
  for(let j=0;j<b.size;j++)if(i!==j){
    const u=b.px[j]-b.px[i],v=b.py[j]-b.py[i],x=b.x[j]-b.x[i],y=b.y[j]-b.y[i];
    const r=b.r[i]+(b.geometry[j]?3:b.r[j]),r2=r*r;
    if(u*x+v*y>=0||u*u+v*v<r2||x*x+y*y<r2)continue;
    if((u*y-v*x)**2<.64*r2*((x-u)**2+(y-v)**2))misses++;
  }
  return misses;
}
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
async function run({Runtime,Runner,Preview,scenes},id,v){
  const rt=new Runtime(),view=new Preview(canvas),runner=new Runner(rt,view);
  rt.world.solver.gameMode=true;rt.world.solver.matterMode=true;
  const scene=fixture(scenes,id);
  runner.preview(scene,112005);
  const b=rt.store.rigid,hand=rt.grip;
  const dense=id==='dense'||id==='extra',flick=id==='thin',i=dense?525:flick?0:299;
  const duration=flick?650:1800,hold=flick?0:duration;
  const step=rt.step,ms=[],pictures=[],intervals=[];
  let start=Infinity,completed=0,misses=0,wallSpeed=0,minGap=Infinity;
  const samples={visits:[],ccd:[],localCCD:[],ccdBodies:[],casts:[],guard:[]};
  const guard=rt.world.matter,fn=guard.protect||guard.guard.run;
  let guardTime=0;
  (guard.protect?guard:guard.guard)[guard.protect?'protect':'run']=function(w,rt){
    const begin=performance.now();fn.call(this,w,rt);guardTime+=performance.now()-begin;
  };
  rt.step=(tick,dt)=>{
    const f=rt.frame,v0=f.visits,c0=f.ccd,l0=f.localCCD||0,b0=f.ccdBodies||0,a0=f.casts;
    guardTime=0;
    const t=performance.now();
    step(tick,dt);
    const finish=performance.now();
    if(t>=start&&t-start<duration){
      ms.push(finish-t);samples.visits.push(f.visits-v0);samples.ccd.push(f.ccd-c0);
      samples.localCCD.push((f.localCCD||0)-l0);samples.ccdBodies.push((f.ccdBodies||0)-b0);
      samples.casts.push(f.casts-a0);samples.guard.push(guardTime);
      misses+=through(b,i,flick);
      if(flick){wallSpeed=Math.max(wallSpeed,b.vx[1]);minGap=Math.min(minGap,b.x[1]-b.x[0]-11)}
      if(!Number.isFinite(b.x[i]+b.y[i]))throw Error('Некорректная координата');
    }
    if(finish>=start&&finish-start<=duration)completed++;

  };
  // Actual live runner for warm-up and measurement. No direct tick loop.
  while(rt.clock.tick<(flick?8:36)){await next();runner.update()}
  const bx=b.x.slice(0,b.size),by=b.y.slice(0,b.size),x=bx[i],y=by[i];
  const target=t=>dense?240*Math.min(t/1000,1):
    (1170-x)*(1-Math.abs(1-Math.min(7,t/230)%2));
  if(flick)hand.command(rt,{action:'launch',body:i,vx:12000,vy:0},rt.clock.tick);
  else if(!hand.pick(x,y))throw Error('Не удалось взять тело');
  if(!flick&&hand.row()!==i)throw Error('Взято другое тело');

  start=performance.now();hand.lastTime=start;
  let last=0,up=0,shift=0,peakX=0,maxY=0;
  while(true){
    await next();
    const now=performance.now(),at=now-start;
    if(at>=duration)break;
    if(!flick){
      const dx=target(at),dy=0;
      hand.move(x+dx,y+dy,now);
    }
    const before=rt.clock.tick,version=view.version;
    runner.update();
    const time=performance.now()-start;
    if(time>duration)break;
    if(before===rt.clock.tick||version===view.version)continue;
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
    const u=target(t);error+=Math.hypot(u-dx,dy);n++;
  }
  if(flick&&!wallSpeed&&!misses)throw Error('Бросок не достиг пластины');
  const f=stats(intervals),cost=stats(ms),travel=pictures.at(-1)?.x??0;
  const metrics=Object.fromEntries(Object.entries(samples).map(([k,a])=>[k,stats(a)]));
  return {id,v,metrics,misses,wallSpeed:round(wallSpeed),minGap:flick?round(minGap):null,frames:pictures.length,ticks:completed,canvas:[canvas.width,canvas.height],
    fps:round(pictures.length*1000/duration),p95:f.p95,pause:round(Math.max(f.max||0,duration-last)),
    cost,speed:round(100*completed*1000/60/duration),lag:n?round(error/n):null,
    travel:round(travel),peakX:round(peakX),rise:round(maxY),up,shift};
}
go.onclick=async()=>{
  go.disabled=true;cancelled=false;$('tbody').replaceChildren();$('pre').textContent='';
  try{
    status.textContent='Загрузка движков…';
    const [old,adapted]=await Promise.all([load('2.0.3.11.3'),load('2.0.3.11.4')]);
    const results=[];
    for(const id of Object.keys(names))for(const [v,modules] of [
      ['2.0.3.11.3',old],['2.0.3.11.4',adapted]]){
      status.textContent=names[id]+' · '+v+' · '+(results.length+1)+' / 8';
      const r=await run(modules,id,v);
      results.push(r);
      const row=$('tbody').insertRow();
      for(const value of [names[id],v,r.fps,r.p95,r.pause,r.cost.mean,r.speed+'%',r.lag,r.travel,r.metrics.guard.mean,r.metrics.localCCD.max,r.metrics.visits.mean,r.metrics.ccdBodies.mean,r.metrics.casts.mean,r.misses])
        row.insertCell().textContent=value??'—';
      $('pre').textContent=JSON.stringify(results,null,2);
    }
    status.textContent='Готово';
  }catch(e){status.textContent=e.message;console.error(e)}
  finally{go.disabled=false}
};
if(location.search==='?run=1')go.click();
