const $=q=>document.querySelector(q),go=$('#go'),status=$('#state'),canvas=$('canvas');
const frames=()=>new Promise(resolve=>requestAnimationFrame(resolve));
const names={fall:'Падение',dense:'Перемешивание'};
const versions=['2.0.3.11.4','2.0.3.11.5','2.0.3.11.6'];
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
// Independent SAT on final poses, after timing. The fall fixture uses
// equal squares. Count a body only once at each threshold.
function measure(b){
  const {x,y,c,s,r}=b,n=x.length;
  const depth=new Float64Array(n),lateral=new Float64Array(n);
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
    const u=x[j]-x[i],v=y[j]-y[i];
    if(u*u+v*v>=8*r*r)continue;
    const co=Math.abs(c[i]*c[j]+s[i]*s[j]),si=Math.abs(c[i]*s[j]-s[i]*c[j]);
    const d=r*(1+co+si)-Math.max(Math.abs(u*c[i]+v*s[i]),Math.abs(v*c[i]-u*s[i]),
      Math.abs(u*c[j]+v*s[j]),Math.abs(v*c[j]-u*s[j]));
    if(d<=0)continue;
    depth[i]=Math.max(depth[i],d);depth[j]=Math.max(depth[j],d);
    if(Math.abs(u)>Math.abs(v)){
      lateral[i]=Math.max(lateral[i],d);lateral[j]=Math.max(lateral[j],d);
    }
  }
  function count(include){
    let size=0,over2=0,over4=0,max=0,side2=0,sideMax=0;
    for(let i=0;i<n;i++)if(include(i)){
      size++;over2+=depth[i]>2;over4+=depth[i]>4;side2+=lateral[i]>2;
      max=Math.max(max,depth[i]);sideMax=Math.max(sideMax,lateral[i]);
    }
    return {size,over2,over4,max:+max.toFixed(3),side2,sideMax:+sideMax.toFixed(3)};
  }
  return {all:count(()=>true),bottom:count(i=>y[i]>=b.floor-2*r),initial:count(i=>i<40)};
}
function snapshot(rt){
  const b=rt.store.rigid,copy=col=>col.slice(0,b.size);
  return {x:copy(b.x),y:copy(b.y),c:copy(b.cos),s:copy(b.sin),r:b.r[0],floor:rt.world.h};
}
// Store final poses, not velocities. Keep two extra samples to test the
// direction on the first tick of the window as well as within it.
class MotionWindow {
  constructor(b){
    this.n=b.size;this.y=new Float64Array(122*b.size);
  }
  save(index,b){this.y.set(b.y.subarray(0,this.n),index*this.n)}
  finish(){
    const a=this.y,n=this.n;
    let flips=0,inside=0,bodies=0,first=0,last=0;
    for(let i=0;i<n;i++){
      let prev=a[i+n]-a[i],count=0;
      for(let t=1;t<=120;t++){
        const k=i+t*n,dy=a[k+n]-a[k];
        if(!Number.isFinite(dy))throw Error('Некорректное смещение');
        if(prev*dy<0&&Math.abs(prev)>.1&&Math.abs(dy)>.1){
          count++;if(t>1)inside++;
        }
        if(t<=30)first+=Math.abs(dy);
        if(t>90)last+=Math.abs(dy);
        prev=dy;
      }
      flips+=count;bodies+=count>0;
    }
    const avg=x=>+(x/(30*n)).toFixed(4);
    return {flips,inside,bodies,first30:avg(first),last30:avg(last)};
  }
}
function summary(ms,frames,elapsed,ticks){
  const f=stats(frames);
  return {fps:round(1000*frames.length/elapsed),p95:f.p95,pause:f.max,
    cost:stats(ms),speed:round(100000*ticks/60/elapsed),ticks,frames:frames.length};
}
async function fall(rt,runner,view,v){
  const b=rt.store.rigid,shots={},ms=[],intervals=[],step=rt.step,advance=rt.run.bind(rt);
  const window=new MotionWindow(b);
  rt.run=(now,f,end)=>advance(now,f,Math.min(end,480));
  rt.step=(tick,dt)=>{
    const start=performance.now();step(tick,dt);ms.push(performance.now()-start);
    const t=tick+1;
    if(t===229||t===480)shots[t]=snapshot(rt);
    if(t>=359)window.save(t-359,b);
  };
  await next();
  const start=performance.now();
  runner.update();
  let last=start;
  while(rt.clock.tick<480){
    await next();
    const before=view.version;
    runner.update();
    if(view.version!==before){
      const now=performance.now();intervals.push(now-last);last=now;
    }
  }
  const elapsed=performance.now()-start;
  return {id:'fall',v,...summary(ms,intervals,elapsed,rt.clock.tick),motion:window.finish(),
    checkpoints:{229:measure(shots[229]),480:measure(shots[480])}};
}
// Absolute target knots in a 1200 x 600 world, one turn every 250 ms.
const route=[[1150,555],[50,550],[1120,220],[60,460],[1150,470],
  [70,65],[1100,550],[60,520],[1150,120],[50,550],
  [1130,330],[55,420],[1150,555],[55,185],[1100,500],
  [55,565],[1140,60],[55,500],[1150,550],[50,320]];
async function stir(rt,runner,view,v){
  const b=rt.store.rigid,hand=rt.grip,dtMs=5000,advance=rt.run.bind(rt),step=rt.step;
  let end=36;
  rt.run=(now,f,limit)=>advance(now,f,Math.min(end,limit));
  while(rt.clock.tick<36){await next();runner.update()}
  const x=b.x[525],y=b.y[525];
  if(!hand.pick(x,y)||hand.row()!==525)throw Error('Не удалось взять центральный кубик');
  const knots=[[x,y],...route];
  let tx=x,ty=y;
  function target(t){
    const j=Math.min(19,Math.floor(t/250)),a=knots[j],z=knots[j+1],u=t/250-j;
    tx=a[0]+u*(z[0]-a[0]);ty=a[1]+u*(z[1]-a[1]);
  }
  const ms=[],pictures=[],intervals=[],after=[],postFrames=[],window=new MotionWindow(b);
  let stop=-1,completed=0;
  end=Infinity;
  rt.step=(tick,dt)=>{
    const t=performance.now();step(tick,dt);
    const now=performance.now();
    if(stop<0){
      ms.push(now-t);
      if(now-start<=dtMs)completed++;
    }else{
      after.push(now-t);window.save(tick-stop+2,b);
    }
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
  stop=rt.clock.tick;end=stop+120;
  // No pre-release reversal counts in the settling metric.
  window.save(0,b);window.save(1,b);
  let prev=released;
  while(rt.clock.tick<end){
    const version=view.version;
    runner.update();
    if(view.version!==version){
      const now=performance.now();postFrames.push(now-prev);prev=now;
    }
    if(rt.clock.tick<end)await next();
  }
  if(hand.row()>=0)throw Error('Захват не отпущен');
  const post=summary(after,postFrames,performance.now()-released,120);
  post.motion=window.finish();post.active=rt.active;post.overlap=measure(snapshot(rt)).all;
  let k=0,px=x,py=y,lag=0,travel=0;
  for(let t=0;t<dtMs;t+=2){
    while(k<pictures.length&&pictures[k].time<=t){
      const p=pictures[k++];travel+=Math.hypot(p.x-px,p.y-py);px=p.x;py=p.y;
    }
    target(t);lag+=Math.hypot(tx-px,ty-py);
  }
  const result=summary(ms,intervals,dtMs,completed);
  result.pause=round(Math.max(result.pause||0,dtMs-last));
  return {id:'dense',v,...result,lag:round(lag*2/dtMs),travel:round(travel),post};
}
async function run({Runtime,Runner,Preview,scenes},id,v){
  const rt=new Runtime(),view=new Preview(canvas),runner=new Runner(rt,view);
  Object.assign(rt.world.solver,{gameMode:true,matterMode:true,legacy:false});
  runner.preview({...scenes.find(s=>s.id===id),commands:[]},112005);
  return id==='fall'?fall(rt,runner,view,v):stir(rt,runner,view,v);
}
go.onclick=async()=>{
  go.disabled=true;$('#depth').replaceChildren();cancelled=false;$('tbody').replaceChildren();$('pre').textContent='';
  try{
    status.textContent='Загрузка движков…';
    const modules=await Promise.all(versions.map(load)),results=[];
    for(const id of Object.keys(names))for(const [index,v] of versions.entries()){
      status.textContent=names[id]+' · '+v+' · '+(results.length+1)+' / 6';
      const r=await run(modules[index],id,v);
      results.push(r);
      function add(name,m){
        const row=$('tbody').insertRow();
        for(const value of [name,v,m.fps,m.p95,m.pause,m.cost.mean,m.cost.p95,m.speed+'%',m.lag,m.travel,m.motion?.flips,m.motion?.last30])
          row.insertCell().textContent=value??'—';
      }
      add(names[id],r);
      if(r.post)add('После отпускания',r.post);
      if(r.checkpoints)for(const [tick,shot] of Object.entries(r.checkpoints)){
        for(const [key,label] of [['all','Вся куча'],['bottom','Внизу'],['initial','Исходный ряд']]){
          const m=shot[key],line=$('#depth').insertRow();
          for(const value of [v,tick,label,m.size,m.over2,m.over4,m.max,m.side2,m.sideMax])
            line.insertCell().textContent=value;
        }
      }
      $('pre').textContent=JSON.stringify(results,null,2);
    }
    status.textContent='Готово';
  }catch(e){status.textContent=e.message;console.error(e)}
  finally{go.disabled=false}
};
if(location.search==='?run=1')go.click();
