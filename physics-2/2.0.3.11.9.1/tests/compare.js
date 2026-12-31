const $=q=>document.querySelector(q),go=$('#go'),status=$('#state'),canvas=$('canvas');
const frames=()=>new Promise(resolve=>requestAnimationFrame(resolve));
const names={dense:'Перемешивание'};
const versions=['2.0.3.11.9','2.0.3.11.9.1'];
const diagnostic=new URLSearchParams(location.search).get('trace')==='1';
let recording;
const schedule=[];
if(diagnostic){
  schedule.push(['dense',1]);
  $('h1').textContent='Диагностика Matter · 11.9.1';
  $('#guide').textContent='Один проход с записью этапов. Для сопоставления с V8 включите Performance в DevTools перед запуском. Длинные шаги отмечены в Timings.';
  go.textContent='Записать 5 секунд';
  $('#results').hidden=true;
  $('small').hidden=true;
  $('details').hidden=true;
  $('#alternate').textContent='Чистое сравнение FPS';
  $('#alternate').href='realtime.html';
}else{
  for(let round=0;round<3;round++)for(let i=0;i<versions.length;i++)schedule.push(['dense',i]);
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
function summary(ms,frames,elapsed,ticks){
  const f=stats(frames);
  return {fps:round(1000*frames.length/elapsed),p95:f.p95,pause:f.max,
    over50:frames.filter(t=>t>50).length,over100:frames.filter(t=>t>100).length,
    cost:stats(ms),speed:round(100000*ticks/60/elapsed),ticks,frames:frames.length};
}
// Production counters only. No instrumentation of individual contacts,
// hash buckets, memory growth, GC or JIT in the frame-rate test.
function instrument(rt){
  const step=rt.step;
  let detect=[],pairMs=[],neighbors=[],requests=[];
  rt.step=(tick,dt)=>{
    const f=rt.frame,d=f.detect,p=f.pairMs,n=f.neighbors,q=f.requests;
    const start=performance.now();
    step(tick,dt);
    const cost=performance.now()-start;
    detect.push(f.detect-d);pairMs.push(f.pairMs-p);
    neighbors.push(f.neighbors-n);requests.push(f.requests-q);
    return cost;
  };
  return ()=>{
    const result={detect:stats(detect),pairMs:stats(pairMs),neighbors:stats(neighbors),requests:stats(requests)};
    detect=[];pairMs=[];neighbors=[];requests=[];
    return result;
  };
}
// Absolute target knots in a 1200 x 600 world, one turn every 250 ms.
const route=[[1150,555],[50,550],[1120,220],[60,460],[1150,470],
  [70,65],[1100,550],[60,520],[1150,120],[50,550],
  [1130,330],[55,420],[1150,555],[55,185],[1100,500],
  [55,565],[1140,60],[55,500],[1150,550],[50,320]];
async function stir(rt,runner,view,v,collect){
  const b=rt.store.rigid,hand=rt.grip,dtMs=5000,advance=rt.run.bind(rt),step=rt.step;
  let end=36;
  rt.run=(now,f,limit)=>advance(now,f,Math.min(end,limit));
  while(rt.clock.tick<36){await next();runner.update()}
  collect();
  const x=b.x[525],y=b.y[525];
  if(!hand.pick(x,y)||hand.row()!==525)throw Error('Не удалось взять центральный кубик');
  const knots=[[x,y],...route];
  let tx=x,ty=y;
  function target(t){
    const j=Math.min(19,Math.floor(t/250)),a=knots[j],z=knots[j+1],u=t/250-j;
    tx=a[0]+u*(z[0]-a[0]);ty=a[1]+u*(z[1]-a[1]);
  }
  const ms=[],pictures=[],intervals=[];
  let completed=0;
  end=Infinity;
  rt.step=(tick,dt)=>{
    ms.push(step(tick,dt));
    if(performance.now()-start<=dtMs)completed++;
  };
  const start=performance.now();hand.lastTime=start;
  let last=0;
  while(true){
    await next();
    const now=performance.now(),at=now-start;
    if(at>=dtMs)break;
    target(at);hand.move(tx,ty,now);
    const version=view.version;
    runner.update();
    const time=performance.now()-start;
    if(time>=dtMs)break;
    if(version===view.version)continue;
    pictures.push({time,x:b.x[525],y:b.y[525]});
    intervals.push(time-last);last=time;
  }
  const released=performance.now();
  hand.release(released);
  const metrics=collect();
  const first15=ms.length>=15?round(ms.slice(0,15).reduce((sum,t)=>sum+t,0)):null;
  let k=0,px=x,py=y,lag=0,travel=0;
  for(let t=0;t<dtMs;t+=2){
    while(k<pictures.length&&pictures[k].time<=t){
      const p=pictures[k++];travel+=Math.hypot(p.x-px,p.y-py);px=p.x;py=p.y;
    }
    target(t);lag+=Math.hypot(tx-px,ty-py);
  }
  const result=summary(ms,intervals,dtMs,completed);
  // Include a freeze that straddles the release deadline, even when
  // there was no other presented frame during the final interval.
  const tail=released-start-last;
  result.pause=round(Math.max(result.pause||0,tail));
  if(tail>50)result.over50++;
  if(tail>100)result.over100++;
  return {id:'dense',v,metrics,first15,...result,lag:round(lag*2/dtMs),travel:round(travel)};
}
async function run({Runtime,Runner,Preview,scenes},id,v){
  const rt=new Runtime(),view=new Preview(canvas),runner=new Runner(rt,view);
  Object.assign(rt.world.solver,{gameMode:true,matterMode:true,legacy:false});
  runner.preview({...scenes.find(s=>s.id===id),commands:[]},112005);
  if(diagnostic){
    recording?.panel.remove();
    const {mount}=await import('../bench/step-trace.js');
    recording=mount(rt,status);
  }
  const collect=instrument(rt);
  return stir(rt,runner,view,v,collect);
}
go.onclick=async()=>{
  go.disabled=true;cancelled=false;$('tbody').replaceChildren();$('pre').textContent='';
  try{
    status.textContent='Загрузка движков…';
    const modules=await Promise.all(versions.map(load)),results=[];
    for(const [id,index] of schedule){
      const v=versions[index];
      status.textContent=names[id]+' · '+v+' · '+(results.length+1)+' / '+schedule.length;
      const r=await run(modules[index],id,v);
      if(diagnostic){recording.refresh();continue}
      results.push(r);
      const row=$('tbody').insertRow();
      for(const value of [Math.ceil(results.length/2),v,r.fps,r.p95,r.pause,r.over50,r.over100,r.speed+'%',r.lag,r.cost.mean,r.first15,r.metrics.pairMs.mean])
        row.insertCell().textContent=value??'—';
      $('pre').textContent=JSON.stringify(results,null,2);
    }
    status.textContent='Готово';
  }catch(e){status.textContent=e.message;console.error(e)}
  finally{go.disabled=false}
};
if(new URLSearchParams(location.search).get('run')==='1')go.click();
