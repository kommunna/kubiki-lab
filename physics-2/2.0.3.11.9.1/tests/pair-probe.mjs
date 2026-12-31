// Isolated Node 24 probe. No profiling imports or per-pair timers in the game.
// Run with --trace-opt --trace-deopt --trace-file-names. Each STEP line
// closes the preceding tick. Use the same mixed-direction drag as compare.js.
import {registerHooks} from 'node:module';
import {PerformanceObserver} from 'node:perf_hooks';
import {writeSync,readFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
const route=JSON.parse(readFileSync(new URL('./compare.js',import.meta.url),'utf8').match(/const route=(\[.*?\]);/s)[1]);
const gc=[],obs=new PerformanceObserver(events=>{
  for(const e of events.getEntries())gc.push([e.startTime,e.duration]);
});
obs.observe({entryTypes:['gc']});
const names=['detect','endpoint','boxAxes','boxClip','add','match'];
const calls=new Uint32Array(6),own=new Float64Array(6),longest=new Float64Array(6);
const times=new Float64Array(12),child=new Float64Array(12);
let level=0;
const probe=globalThis.pairProbe={
  chain:0,visits:0,
  enter(i){calls[i]++;child[++level]=0;times[level]=performance.now()},
  exit(i){
    const t=performance.now()-times[level],exclusive=t-child[level];
    own[i]+=exclusive;longest[i]=Math.max(longest[i],exclusive);child[--level]+=t;
  }
};
// Insert try/finally in a transient copy of each hot method, including
// early returns. The matching loop is a separate nested sample.
registerHooks({load(url,ctx,next){
  const res=next(url,ctx);
  if(!/\/rigid\/(manifold|collision|solver)\.js$/.test(url))return res;
  let src=Buffer.from(res.source).toString();
  for(let id=0;id<5;id++){
    const sig='\n  '+names[id]+'(',pos=src.indexOf(sig);
    if(pos<0)continue;
    const a=src.indexOf('{',pos)+1,b=src.indexOf('\n  }',a);
    src=src.slice(0,a)+'probe.enter('+id+');try{'+src.slice(a,b)+'}finally{probe.exit('+id+')}'+src.slice(b);
  }
  src=src.replace('let best=2.25,match=-1;', 'let best=2.25,match=-1,scanned=0;probe.enter(5);')
    .replace('const z=u-1;', 'scanned++;const z=u-1;')
    .replace('const dt=this.duration[k]=', 'probe.exit(5);probe.visits+=scanned;probe.chain=Math.max(probe.chain,scanned);const dt=this.duration[k]=');
  return {...res,source:'const probe=globalThis.pairProbe;\n'+src};
}});
const version=process.argv[2]||'9.1',base='../../2.0.3.11.'+version+'/';
const {Runtime}=await import(base+'core/runtime.js'),{scenes}=await import(base+'bench/scenes.js');
const rt=new Runtime(),w=rt.world,f={},hand=rt.grip,p=rt.index.pairs;
Object.assign(w.solver,{gameMode:true,matterMode:true,legacy:false});
rt.load({...scenes.find(s=>s.id==='dense'),commands:[]},112005);
const banks=[p,p.links,w.cache,w.cache.faces,w.solver.current,w.solver.previous,w.matter.rows,w.detector.corners];
const step=rt.step,log=[];
rt.step=(tick,dt)=>{
  calls.fill(0);own.fill(0);longest.fill(0);probe.chain=probe.visits=0;
  const before=banks.map(o=>o.growths),pair=f.pairMs,detect=f.detect;
  const cpu=process.threadCpuUsage(),start=performance.now();
  step(tick,dt);
  const end=performance.now(),spent=process.threadCpuUsage(cpu);
  const grew=banks.map((o,i)=>o.growths-before[i]);
  log.push({tick,start,end,cpu:(spent.user+spent.system)/1000,pair:f.pairMs-pair,detect:f.detect-detect,
    own:[...own],longest:[...longest],calls:[...calls],chain:probe.chain,visits:probe.visits,grew,
    rows:w.solver.current.size,edges:p.high});
  writeSync(1,'STEP '+tick+'\n');
};
while(rt.clock.tick<36){rt.run(performance.now(),f,36);await delay(2)}
const b=rt.store.rigid,x=b.x[525],y=b.y[525];
if(!hand.pick(x,y)||hand.row()!==525)throw Error('pick');
const knots=[[x,y],...route],start=hand.lastTime=performance.now();
for(;;){
  const now=performance.now(),t=now-start;
  if(t>=5000)break;
  const j=Math.floor(t/250),a=knots[j],z=knots[j+1],u=t/250-j;
  hand.move(a[0]+u*(z[0]-a[0]),a[1]+u*(z[1]-a[1]),now);
  rt.run(now,f);
  await delay(Math.max(1,Math.ceil(now+1000/60-performance.now())));
}
hand.release(performance.now());await delay(30);
obs.disconnect();
writeSync(1,'RESULT '+JSON.stringify({names,log,gc})+'\n');
