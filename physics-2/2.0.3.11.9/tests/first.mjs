// Fixed input, independent of display timing. Run each engine in a fresh
// process. A separate trace run enables tick markers and GC observation.
import {createHash} from 'node:crypto';
import {writeSync,readFileSync} from 'node:fs';
import {PerformanceObserver} from 'node:perf_hooks';
const route=JSON.parse(readFileSync(new URL('./compare.js',import.meta.url),'utf8').match(/const route=(\[.*?\]);/s)[1]);
const version=process.argv[2]||'9',base='../../2.0.3.11.'+version+'/';
const trace=process.argv.includes('--markers'),gc=[];
if(trace)new PerformanceObserver(list=>{
  for(const e of list.getEntries())gc.push([e.startTime,e.duration]);
}).observe({entryTypes:['gc']});
const {Runtime}=await import(base+'core/runtime.js'),{scenes}=await import(base+'bench/scenes.js');
const scene={...scenes.find(s=>s.id==='dense'),commands:[]};
function record(b,c){
  const hash=createHash('sha256');
  for(const key of b.keys)hash.update(b[key].subarray(0,b.size));
  for(const key of ['i','j','x','y','ax','ay','bx','by','sep','n','t'])
    hash.update(c[key].subarray(0,c.size));
  return hash.digest('hex');
}
async function run(pass){
  const rt=new Runtime(),w=rt.world,f={},hand=rt.grip;
  Object.assign(w.solver,{gameMode:true,matterMode:true,legacy:false});
  rt.load(scene,112005);
  const b=rt.store.rigid;hand.free=!process.argv.includes('--locked');
  for(let tick=0;tick<=36;tick++)rt.run(tick*1000/60,f,tick);
  const x=b.x[525],y=b.y[525],steps=[],poses=[];
  if(process.argv.includes("--group")){hand.pick(x,y,true);hand.pick(b.x[526],b.y[526],true)}
  if(trace)writeSync(1,'PICK '+pass+'\n');
  const start=performance.now();
  if(!hand.pick(x,y)||hand.row()!==525)throw Error('pick');
  if(process.argv.includes("--group")&&hand.group.length!==1)throw Error("group");
  const pick=performance.now()-start;
  hand.lastTime=600;
  for(let n=1;n<=16;n++){
    const t=n+36,now=t*1000/60;
    if(trace)writeSync(1,'TICK '+t+'\n');
    if(n===16)hand.release(now);
    else hand.move(x+(route[0][0]-x)*n/15,y+(route[0][1]-y)*n/15,now);
    const begin=performance.now();
    rt.run(now,f,t);
    const end=performance.now();
    if(rt.clock.tick!==t||f.steps!==1)throw Error('tick');
    if(n<=15)steps.push({t,begin,end,ms:f.physicsMs,pairs:f.pairMs,detect:f.detect,solve:f.solve,requests:f.requests});
    if(process.argv.includes('--verify'))poses.push(record(b,w.solver.current));
  }
  const sum=k=>steps.reduce((s,f)=>s+f[k],0);
  writeSync(1,'RESULT '+JSON.stringify({pass,pick,ms:sum('ms'),pairs:sum('pairs'),requests:sum('requests'),steps,poses})+'\n');
}
for(let pass=0;pass<(trace||process.argv.includes('--verify')?1:3);pass++)await run(pass);
if(trace){await new Promise(r=>setTimeout(r,25));writeSync(1,'GC '+JSON.stringify(gc)+'\n')}
