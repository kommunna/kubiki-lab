// Node 24. Isolated diagnostic only. stdout markers bracket the actual step
// inside the V8 event stream. CPU samples and GC use monotonic timestamps.
import {spawnSync} from 'node:child_process';
import {writeSync,readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {PerformanceObserver} from 'node:perf_hooks';
import {Session} from 'node:inspector/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {attach} from '../bench/step-trace.js';
import {Runtime} from '../core/runtime.js';
import {scenes} from '../bench/scenes.js';

if(process.argv[2]==='--record')await record();
else collect(process.argv[2]||'physics-1191');

async function record(){
  const route=JSON.parse(readFileSync(new URL('./compare.js',import.meta.url),'utf8').match(/const route=(\[.*?\]);/s)[1]);
  const gc=[],steps=[],rt=new Runtime(),hand=rt.grip,f={};
  const obs=new PerformanceObserver(events=>{
    for(const e of events.getEntries())gc.push({start:e.startTime,end:e.startTime+e.duration,kind:e.detail.kind});
  });
  obs.observe({entryTypes:['gc']});
  Object.assign(rt.world.solver,{gameMode:true,matterMode:true,legacy:false});
  hand.free=true;
  attach(rt,{
    cpu(){const t=process.threadCpuUsage();return (t.user+t.system)/1000},
    marker(id,phase){writeSync(1,'\n@'+phase+' '+id+'\n')},
    onStep(row){steps.push(row)}
  });
  rt.load({...scenes.find(s=>s.id==='dense'),commands:[]},112005);
  const session=new Session();
  session.connect();
  await session.post('Profiler.enable');
  await session.post('Profiler.setSamplingInterval',{interval:500});
  const offset=Number(process.hrtime.bigint())/1e6-performance.now();
  const startLo=performance.now();
  await session.post('Profiler.start');
  const startHi=performance.now();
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
  hand.release(performance.now());
  const {profile}=await session.post('Profiler.stop');
  session.disconnect();await delay(30);obs.disconnect();
  // On platforms with different clock epochs keep the uncertainty explicit.
  const aligned=profile.startTime/1000-offset;
  const shared=aligned>=startLo-1&&aligned<=startHi+1;
  const timing={startLo,startHi,shared,offset:shared?offset:profile.startTime/1000-(startHi+startLo)/2};
  const payload=Buffer.from(JSON.stringify({profile,timing,steps,gc}));
  for(let i=0;i<payload.length;)i+=writeSync(3,payload,i,payload.length-i);
}

function collect(prefix){
  const run=spawnSync(process.execPath,['--trace-file-names','--trace-opt','--trace-deopt',
    '--trace-generalization',fileURLToPath(import.meta.url),'--record'],
    {stdio:['ignore','pipe','inherit','pipe'],encoding:'utf8',maxBuffer:128*1024*1024});
  if(run.status!==0)throw run.error||Error('V8 profiler failed '+run.status);
  const {profile,timing,steps,gc}=JSON.parse(run.output[3]);
  const events=[];
  let id=0;
  for(const line of run.stdout.split('\n')){
    if(line.startsWith('@BEGIN ')){id=Number(line.slice(7));continue}
    if(line.startsWith('@END ')){
      if(!id||id!==Number(line.slice(5)))throw Error('Lost marker');
      steps[id-1].closed=true;id=0;continue;
    }
    if(!/\/(rigid|spatial|core|sand)\//.test(line))continue;
    const type=line.includes('deoptimizing ')?'deopt':line.includes('[completed')?'jit':
      /\[generalizing\].*:s\{.*->d\{/.test(line)?'smiToDouble':null;
    if(type)events.push({id,type,line:line.replace(/file:.*?\/(rigid|spatial|core|sand)\//g,'$1/')});
  }
  const names=new Map(profile.nodes.map(n=>[n.id,n.callFrame.functionName||'(anonymous)']));
  let t=profile.startTime;
  const samples=profile.samples.map((node,i)=>[(t+=profile.timeDeltas[i])/1000-timing.offset,node]).sort((a,b)=>a[0]-b[0]);
  let cursor=0;
  for(const row of steps){
    if(!row.closed||Math.abs(Object.values(row.ms).reduce((a,b)=>a+b,0)-row.wall)>1e-5)throw Error('Span accounting');
    delete row.closed;
    row.events=events.filter(e=>e.id===row.id);
    row.gcMs=0;
    let end=row.start;
    for(const pause of gc){
      if(pause.start>=row.end)break;
      row.gcMs+=Math.max(0,Math.min(row.end,pause.end)-Math.max(end,pause.start));
      end=Math.max(end,pause.end);
    }
    while(cursor<samples.length&&samples[cursor][0]<row.start)cursor++;
    row.samples={};
    for(const [stage,,until] of row.spans){
      while(cursor<samples.length&&samples[cursor][0]<row.start+until){
        const node=samples[cursor++][1],key=node+' '+names.get(node);
        const bins=row.samples[stage]??={};
        bins[key]=(bins[key]||0)+1;
      }
    }
  }
  writeFileSync(prefix+'.cpuprofile',JSON.stringify(profile));
  writeFileSync(prefix+'.json',JSON.stringify({node:process.version,v8:process.versions.v8,
    units:'ms',timing,steps,gc,between:events.filter(e=>!e.id)}));
  console.log(steps.length,'steps. Main thread CPU, GC and wall overlap. Shared clock:',timing.shared);
  for(const r of steps.slice(36).sort((a,b)=>b.wall-a.wall).slice(0,6)){
    const [stage,ms]=Object.entries(r.ms).sort((a,b)=>b[1]-a[1])[0];
    console.log(r.tick,'wall',r.wall.toFixed(2),'cpu',r.cpu.toFixed(2),'gc',r.gcMs.toFixed(2),
      stage,ms.toFixed(2),'growth',r.growth.length,'deopts',r.events.filter(e=>e.type==='deopt').length);
  }
}
