// Load the published UI, renderer and live scheduler unchanged. Only the
// fixture's scripted tick command is replaced by a wall-clock pointer.
const query=new URLSearchParams(location.search);
const v=query.get('v'),scene=query.get('scene'),dense=scene==='dense';
const send=r=>parent.postMessage(r,location.origin);
const fail=e=>send({error:String(e)});
addEventListener('error',e=>fail(e.message));
addEventListener('unhandledrejection',e=>fail(e.reason));
document.addEventListener('visibilitychange',()=>{if(document.hidden)fail('Вкладка скрыта')});
if(!['2.0.3.11.1','2.0.3.11.2'].includes(v)||!['dense','press'].includes(scene))throw Error('Неизвестный сценарий');
const base=new URL('../../'+v+'/',location.href).href;
const response=await fetch(base+'index.html');
if(!response.ok)throw Error('HTTP '+response.status);
const page=new DOMParser().parseFromString(await response.text(),'text/html');
page.querySelectorAll('script').forEach(el=>el.remove());
const css=document.createElement('link');
css.rel='stylesheet';css.href=base+'ui/style.css';
const loaded=new Promise((ok,no)=>{css.onload=ok;css.onerror=no});
document.head.append(css);
document.body.replaceChildren(...page.body.children);
const [{Preview},{scenes}]=await Promise.all([import(base+'ui/preview.js'),import(base+'bench/scenes.js'),loaded]);
scenes.find(s=>s.id===scene).commands=[];
const canvas=document.getElementById('scene'),draw=Preview.prototype.draw;
const body=dense?525:299, duration=2000;
let start,tick,x,y,drop,timer,starting=false,moves=0;
const frames=[];
let integrated;
const ticks=[];
// A synthetic mouse has no OS capture ID. Every event goes directly to canvas.
canvas.setPointerCapture=()=>{};
function pointer(type,dx){
  const r=canvas.getBoundingClientRect();
  canvas.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerType:'mouse',pointerId:1,buttons:type==='pointerup'?0:1,
    clientX:r.left+(x+dx)*r.width/1200,clientY:r.top+y*r.height/600}));
}
function offset(t){
  if(dense)return 240*Math.min(t/1000,1);
  // Four pushes into the corner with three returns, then hold.
  const phase=Math.min(7,t/230);
  return (1170-x)*(1-Math.abs(1-phase%2));
}
function begin(rt){
  if(document.hidden)return fail('Вкладка скрыта');
  const b=rt.store.rigid;
  x=b.x[body];y=b.y[body];tick=rt.clock.tick;drop=rt.clock.droppedTotalMs??0;
  integrated=tick;
  // Observe the actual Runtime callback invoked by Clock. Include a step
  // straddling the deadline in cost, never credit it to displayed FPS.
  const step=rt.step;
  rt.step=(id,dt)=>{
    const f=rt.frame,ccd=f.ccd,passes=f.substeps,visits=f.visits,rows=f.positionRows;
    const t=performance.now();
    step(id,dt);
    const end=performance.now();
    if(t-start<duration)ticks.push({ms:end-t,ccd:f.ccd-ccd,passes:f.substeps-passes,
      visits:f.visits-visits,rows:f.positionRows-rows,end:end-start});
    if(end-start<=duration)integrated=id+1;
  };
  start=performance.now();
  pointer('pointerdown',0);
  if(rt.grip.row()!==body)return fail('Захват не состоялся');
  timer=setInterval(()=>{
    const at=performance.now()-start;
    if(at>=duration){
      clearInterval(timer);report(rt);
    }else{pointer('pointermove',offset(at));moves++}
  },8);
}
Preview.prototype.draw=function(rt){
  const changed=this.version!==rt.store.version;
  draw.call(this,rt);
  if(!starting&&rt.clock.tick>=(dense?60:125)){
    starting=true;setTimeout(()=>begin(rt),0);
  }
  if(start===undefined||!changed)return;
  const t=performance.now()-start,b=rt.store.rigid;
  if(t<=duration)frames.push({t,tick:rt.clock.tick,x:b.x[body],y:b.y[body],drop:rt.clock.droppedTotalMs??0});
};
function report(rt){
  // Use the same real-time window even if an old catch-up task is still
  // computing unseen states. Include stale pictures in the lag integral.
  const intervals=[],passes=[];
  let prev={t:0,tick,x,y,drop},sum=0,n=0;
  for(const f of frames){
    intervals.push(f.t-prev.t);passes.push(f.tick-prev.tick);prev=f;
  }
  let shown={x,y},i=0;
  for(let t=0;t<duration;t+=2){
    while(i<frames.length&&frames[i].t<=t)shown=frames[i++];
    sum+=Math.hypot(x+offset(t)-shown.x,y-shown.y);n++;
  }
  const round=a=>Math.round(a*100)/100;
  intervals.sort((a,b)=>a-b);
  const count=frames.length;
  const costs={};
  for(const key of ['ms','ccd','passes','visits','rows']){
    const values=ticks.map(row=>row[key]).sort((a,b)=>a-b);
    const n=values.length;
    costs[key]=n?{avg:round(values.reduce((a,b)=>a+b,0)/n),p95:round(values[Math.ceil(.95*n)-1]),peak:round(values[n-1])}:null;
  }
  const result={scene,v,ticks:ticks.length,completed:integrated-tick,costs,frames:count,moves,canvas:[canvas.width,canvas.height],fps:1000*count/duration,
    p95:count?round(intervals[Math.ceil(.95*count)-1]):null,max:round(Math.max(duration-prev.t,...intervals)),
    steps:count?round((prev.tick-tick)/count):0,peak:Math.max(0,...passes),
    speed:round(100*(integrated-tick)*1000/60/duration),visibleSpeed:round(100*(prev.tick-tick)*1000/60/duration),lag:round(sum/n),travel:round(prev.x-x),
    dropped:round(prev.drop-drop),tail:round(duration-prev.t),unshown:integrated-prev.tick};
  pointer('pointerup',offset(duration));send(result);
}
await import(base+'ui/main.js');
