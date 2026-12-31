const $=q=>document.querySelector(q),go=$('#go'),status=$('#state'),canvas=$('canvas');
const frames=()=>new Promise(resolve=>requestAnimationFrame(resolve));
const names={fall:'Падение',dense:'Расталкивание',extra:'Контур + песчинка'};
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
  return {...scenes.find(s=>s.id===id),commands:[]};
}
// Endpoint diagnostic, independent of each solver's own CCD counters.
// A full chord through a neighbour's inner disk, with both ends outside.
function through(b,i){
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
async function fall(rt,runner,view,v){
  const b=rt.store.rigid,shots={},ms=[],intervals=[],step=rt.step,advance=rt.run.bind(rt);
  rt.run=(now,f,end)=>advance(now,f,Math.min(end,480));
  rt.step=(tick,dt)=>{
    const start=performance.now();step(tick,dt);ms.push(performance.now()-start);
    if(tick===228||tick===479){
      const copy=col=>col.slice(0,b.size);
      shots[tick+1]={x:copy(b.x),y:copy(b.y),c:copy(b.cos),s:copy(b.sin),r:b.r[0],floor:rt.world.h};
    }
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
  const elapsed=performance.now()-start,frame=stats(intervals);
  return {id:'fall',v,fps:round(1000*intervals.length/elapsed),p95:frame.p95,pause:frame.max,
    cost:stats(ms),speed:round(800000/elapsed),ticks:rt.clock.tick,frames:intervals.length,
    checkpoints:{229:measure(shots[229]),480:measure(shots[480])}};
}
async function run({Runtime,Runner,Preview,scenes},id,v){
  const rt=new Runtime(),view=new Preview(canvas),runner=new Runner(rt,view);
  rt.world.solver.gameMode=true;rt.world.solver.matterMode=true;rt.world.solver.legacy=false;
  const scene=fixture(scenes,id);
  runner.preview(scene,112005);
  const b=rt.store.rigid,hand=rt.grip;
  if(id==='fall')return fall(rt,runner,view,v);
  const i=525,duration=1800,hold=duration;
  const step=rt.step,ms=[],pictures=[],intervals=[];
  let start=Infinity,completed=0,misses=0;
  rt.step=(tick,dt)=>{
    const t=performance.now();
    step(tick,dt);
    const finish=performance.now();
    if(t>=start&&t-start<duration){
      ms.push(finish-t);misses+=through(b,i);
      if(!Number.isFinite(b.x[i]+b.y[i]))throw Error('Некорректная координата');
    }
    if(finish>=start&&finish-start<=duration)completed++;
  };
  while(rt.clock.tick<36){await next();runner.update()}
  const bx=b.x.slice(0,b.size),by=b.y.slice(0,b.size),x=bx[i],y=by[i];
  const target=t=>240*Math.min(t/1000,1);
  if(!hand.pick(x,y)||hand.row()!==i)throw Error('Не удалось взять центральный кубик');
  start=performance.now();hand.lastTime=start;
  let last=0,up=0,shift=0,peakX=0,maxY=0;
  while(true){
    await next();
    const now=performance.now(),at=now-start;
    if(at>=duration)break;
    hand.move(x+target(at),y,now);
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
  let k=0,dx=0,dy=0,error=0,n=0,motion=0;
  for(let t=0;t<hold;t+=2){
    while(k<pictures.length&&pictures[k].time<=t){dx=pictures[k].x;dy=pictures[k++].y}
    const gap=Math.hypot(target(t)-dx,dy);error+=gap;n++;if(t<1000)motion+=gap;
  }
  const f=stats(intervals),cost=stats(ms),travel=pictures.at(-1)?.x??0;
  return {id,v,misses,movingLag:round(motion/500),frames:pictures.length,ticks:completed,canvas:[canvas.width,canvas.height],
    fps:round(pictures.length*1000/duration),p95:f.p95,pause:round(Math.max(f.max||0,duration-last)),
    cost,speed:round(100*completed*1000/60/duration),lag:n?round(error/n):null,
    travel:round(travel),peakX:round(peakX),rise:round(maxY),up,shift};
}
go.onclick=async()=>{
  go.disabled=true;$('#depth').replaceChildren();cancelled=false;$('tbody').replaceChildren();$('pre').textContent='';
  try{
    status.textContent='Загрузка движков…';
    const [old,adapted]=await Promise.all([load('2.0.3.11.4'),load('2.0.3.11.5')]);
    const results=[];
    for(const id of Object.keys(names))for(const [v,modules] of [
      ['2.0.3.11.4',old],['2.0.3.11.5',adapted]]){
      status.textContent=names[id]+' · '+v+' · '+(results.length+1)+' / 6';
      const r=await run(modules,id,v);
      results.push(r);
      const row=$('tbody').insertRow();
      for(const value of [names[id],v,r.fps,r.p95,r.pause,r.cost.mean,r.cost.p95,r.speed+'%',r.movingLag,r.travel,r.shift])
        row.insertCell().textContent=value??'—';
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
