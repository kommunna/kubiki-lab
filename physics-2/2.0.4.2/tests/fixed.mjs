// Fixed 60 Hz replay. Only this process annotates wake() in memory.
// Production modules and the reference files on disk remain untouched.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {pile} from '../bench/load.js';

const old=process.argv[2]==='old',version=old?'2.0.4.1':'2.0.4.2';
registerHooks({load(url,ctx,next){
  const mod=next(url,ctx);
  if(!url.endsWith('/rigid/sleep.js'))return mod;
  let source=mod.source.toString();
  if(old)source=source.replace('function wake(s,k,batch=null)','function wake(s,k,batch=null,reason="other")')
    .replace('>.14))wake(s,b.slot[i]);','>.14))wake(s,b.slot[i],null,!m.support[i]?"unbacked":m.control[i]?"grip":"watch");');
  assert(source.includes('s.woken++;'));
  return {...mod,source:source.replace('s.woken++;','s.woken++;s.sampleWake?.(row,batch?"contact":reason);')};
}});
const {Runtime}=await import('../../'+version+'/core/runtime.js');
const rt=new Runtime(),scene=pile(1000),f={};
rt.load(scene,112005);
const b=rt.store.rigid,N=b.size;
const route=[[610,384],[1152,546],[48,546],[1116,216],[60,468],[1152,486],
  [72,72],[1104,558],[60,522],[1152,120],[48,552]];
// Independent SAT using only actual final poses. Sweep on the X axis,
// including sleeping pairs absent from the current solver manifold.
function penetration(){
  const order=Array.from({length:N},(_,i)=>i).sort((a,d)=>b.x[a]-b.x[d]);
  let max=0,base=0,lateral=0,deep=0,sleepMax=0;
  for(let n=0;n<N;n++){
    const i=order[n],u=Math.cos(b.angle[i]),v=Math.sin(b.angle[i]);
    for(let o=n+1;o<N;o++){
      const j=order[o],dx=b.x[j]-b.x[i],dy=b.y[j]-b.y[i];
      if(dx>29)break;
      if(Math.abs(dy)>29)continue;
      const x=Math.cos(b.angle[j]),y=Math.sin(b.angle[j]);
      const overlap=10*(1+Math.abs(u*x+v*y)+Math.abs(u*y-v*x))-
        Math.max(Math.abs(dx*u+dy*v),Math.abs(dx*v-dy*u),Math.abs(dx*x+dy*y),Math.abs(dx*y-dy*x));
      if(overlap<=0)continue;
      max=Math.max(max,overlap);
      if(overlap>2)deep++;
      if(b.sleep[i]&&b.sleep[j])sleepMax=Math.max(sleepMax,overlap);
      if(Math.min(b.y[i],b.y[j])>580){
        base=Math.max(base,overlap);
        if(dx>Math.abs(dy))lateral=Math.max(lateral,overlap);
      }
    }
  }
  return {max,deep,base,lateral,sleepMax};
}
let tick=0;
function step(){
  tick++;rt.run(tick*1000/60,f,tick);
  assert.equal(rt.clock.tick,tick);
}
rt.run(0,f);
for(let t=0;t<90;t++)step();
assert(rt.grip.pick(610,390));
for(let t=1;t<=36;t++){rt.grip.move(610,390-t/6);step()}
let lag=0,dragMs=0;
for(let t=0;t<150;t++){
  const n=Math.floor(t/15),u=(t%15+1)/15,a=route[n],z=route[n+1];
  rt.grip.move(a[0]+u*(z[0]-a[0]),a[1]+u*(z[1]-a[1]));
  step();dragMs+=f.tickMs;
  const i=rt.grip.row();
  lag+=Math.hypot(rt.grip.x-b.x[i],rt.grip.y-b.y[i]);
}
rt.grip.release();
const rows=[],reasons={},repeats={},wakes=new Uint32Array(N),motion=new Float64Array(N);
let start,sum=0,total=0,last=0;
for(let t=1;t<=600;t++){
  if(t===541){
    start=[b.x.slice(),b.y.slice(),b.angle.slice()];
    rt.store.sampleWake=(row,cause)=>{
      reasons[cause]=(reasons[cause]||0)+1;
      if(++wakes[row]>1)repeats[cause]=(repeats[cause]||0)+1;
    };
  }
  step();sum+=f.tickMs;
  if(t>540){
    total+=f.woken;last+=f.tickMs;
    for(let i=0;i<N;i++)motion[i]=Math.max(motion[i],Math.hypot(b.x[i]-start[0][i],b.y[i]-start[1][i])+
      b.radius[i]*Math.abs(b.angle[i]-start[2][i]));
  }
  if([60,120,300,600].includes(t))rows.push({t,active:b.active,sleep:N-b.active,ms:sum/t,...penetration()});
}
assert.equal(total,wakes.reduce((s,n)=>s+n,0));
const count=fn=>Array.from(wakes).filter(fn).length;
console.log(JSON.stringify({version,drag:dragMs/150,lag:lag/150,rows,total,reasons,repeats,
  repeatedBodies:count(n=>n>=2),distinct:count(n=>n>0),lastMs:last/60,
  stillAwake:count((n,i)=>!b.sleep[i]&&motion[i]<1),stillSleeping:count((n,i)=>b.sleep[i]&&motion[i]<1)},null,2));
