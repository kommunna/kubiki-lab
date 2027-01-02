// Run with Node 24. Optional argument v2b3.9 or v2b3.10 loads the untouched baseline.
import {readFileSync} from 'node:fs';
import {runInThisContext} from 'node:vm';
import assert from 'node:assert/strict';
const version=process.argv[2],previous=['v2b3.9','v2b3.10'].includes(version);
const base=new URL(previous?'../../'+version+'/':'../',import.meta.url);
globalThis.sandStrategy=previous?'auto':version||'auto';
const html=readFileSync(new URL('index.html',base),'utf8');
for(const [,file] of html.matchAll(/<script src="(game\/[^"]+\.js)(?:\?[^"]*)?"/g)){
  if(file==='game/art.js')break;
  runInThisContext(readFileSync(new URL(file,base),'utf8'),{filename:file});
}
await import(new URL('game/port.js',base));
function reseed(seed){
  Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}
function init(sim,w,h,s){
  sim.clear();
  sim.resize(w,h,s);
  sim.gravity(9.81,0);
  sim.setFreeGrip(true);
  sim.paused=false;
}
const round=x=>+x.toFixed(3);
// Independent post-solve half list. Timers exclude the audit.
function audit(g){
  const pitch=2*Math.max(...g.r.subarray(0,g.size));
  const W=3+Math.ceil(Math.max(...g.x.subarray(0,g.size))/pitch)+5;
  let head=new Int32Array(W*(6+Math.ceil(Math.max(...g.y.subarray(0,g.size))/pitch)));
  const next=new Int32Array(g.size);
  return function(){
    let shallow=0,deep=0;
    head.fill(-1);
    for(let i=0;i<g.size;i++){
      const x=g.x[i],y=g.y[i],r=g.r[i];
      const id=Math.floor(y/pitch)*W+Math.floor(x/pitch)+1+W;
      if(id+W+1>=head.length){
        const prev=head;head=new Int32Array(2*(id+W+1));head.fill(-1);head.set(prev);
      }
      for(let u=id-W;u<=id+W;u+=W)for(let k=u-1;k<=u+1;k++){
        for(let j=head[k];j>=0;j=next[j]){
          const d2=(x-g.x[j])**2+(y-g.y[j])**2,rr=r+g.r[j];
          if(d2<(.9*rr)**2)shallow++;
          if(d2<(.75*rr)**2)deep++;
        }
      }
      next[i]=head[id];head[id]=i;
    }
    return [shallow,deep];
  }
}
// Wrap whole stages only. Gather reports the actual distance checks
// including local cache queries, excluding body sweeps and post-audit.
function profile(e){
  const p={checks:0},restore=[];
  const measure=(o,k)=>{
    if(!o?.[k])return;
    const f=o[k];p[k]=0;
    o[k]=function(...args){
      const t=performance.now(),checks=e.checks;
      const r=f.apply(this,args);
      p[k]+=performance.now()-t;
      if(k==='gather')p.checks+=e.checks-checks;
      return r;
    };
    restore.push(()=>{o[k]=f});
  };
  const b=e.batch;
  measure(e,'commitGrains');measure(e,'predict');measure(b.bulk,'transfer');measure(b.flow,'distribute');
  for(const k of ['gather','balance','prepare','pressure','project','supports','walls'])measure(b,k);
  return count=>{
    for(const f of restore)f();
    for(const k in p)p[k]=round(p[k]/count);
    return p;
  };
}
function sample(sim,count,command){
  const e=sim.p2.world.sand,g=sim.p2.s.sand;
  const times=[],x=g.x.slice(),y=g.y.slice(),scale=sim.p2.scale,size=g.size;
  const finish=profile(e),check=audit(g);
  let shallow=0,deep=0,skin=0,excluded=0;
  let links=0,internal=0,stable=0,group=0,full=0,cells=0,steps=0,tests=0,overlap=0;
  let active=0,peak=0,rise=0,far=0,batch=0,switches=0;
  for(let i=0;i<count;i++){
    command?.(i);
    const before=e.dense,t=performance.now();
    sim.tick();
    times.push(performance.now()-t);
    assert.equal(g.size,size);
    batch+=+e.dense;
    switches+=+(before!==e.dense);
    active+=e.active;
    const b=e.batch,h=b.hybrid;
    tests+=e.dense?b.tests:0;
    const bulk=b.bulk;
    if(e.dense&&bulk?.used){
      links+=bulk.links;internal+=bulk.internal;steps+=+(bulk.moving>0);cells+=bulk.moving;
      stable+=bulk.rest;group+=bulk.carried;full+=size-bulk.rest-bulk.carried;
    }else{stable+=size-e.active;full+=e.active}
    const result=check();
    shallow+=result[0];deep+=result[1];overlap=Math.max(overlap,result[1]);
    if(e.dense){skin+=bulk?.residual||0;excluded+=bulk?.excluded||0}
    for(let j=0;j<size;j++){
      const dx=(x[j]-g.x[j])/scale,dy=(y[j]-g.y[j])/scale,d=dx*dx+dy*dy;
      peak=Math.max(peak,d);
      rise=Math.max(rise,dy);
      if(d>2500)far++;
      x[j]=g.x[j];y[j]=g.y[j];
    }
  }
  assert.ok(Number.isFinite(peak));
  times.sort((a,b)=>a-b);
  return {ms:round((times[count>>1]+times[(count-1)>>1])/2),p95:round(times[Math.ceil(.95*count)-1]),
    max:round(times[count-1]),active:Math.round(active/count),end:e.active,batch,switches,
    peak:round(Math.sqrt(peak)),rise:round(rise),far,overlap,steps,cells:Math.round(cells/count),
    tests:Math.round(tests/count),skin:Math.round(skin/count),excluded:Math.round(excluded/count),avg10:round(shallow/count),avg25:round(deep/count),timing:finish(count),links:Math.round(links/count),internal:Math.round(internal/count),
    modes:[stable,group,full].map(x=>Math.round(x/count))};
}
function stir(sim,mixed){
  const s=52;
  init(sim,1280,720,s);
  reseed(112005);
  const p=sim.pbd;
  for(let i=0;i<10000;i++)p.put(sim,'sand',88+i%200*5.55,717-Math.floor(i/200)*5.55);
  for(let n=0;n<20;n++)sim.tick();
  if(mixed){
    for(let i=9000;i<10000;i++)p.setMoisture(p.items[i],.5,sim.t);
    for(let i=0;i<20;i++)p.put(sim,'ash',640+(i-10)*s*.11,414);
    for(const x of [320,960])sim.add('cube',x,389,0);
    sim.water.pour(640,320,s,120);
    // Materialize the additional rows before recording their initial positions.
    sim.p2.grains.sync(p);
  }
  const a=sim.add('cube',s*.53,sim.h-s*1.6,0);
  sim.hold(a,{...a.position},[a],0,true);
  const motion=sample(sim,112,i=>{
    const t=(i+1)*Math.PI/28;
    sim.move({x:sim.w*.5-(sim.w*.5-5)*Math.cos(t),y:sim.h-4-s*.5*Math.sin(t)**2},i*1000/60);
  });
  const lift=!mixed&&sample(sim,9,i=>sim.move({x:30,y:691-20*(i+1)},(112+i)*1000/60));
  sim.release(121*1000/60);
  sim.remove(a);
  console.log(JSON.stringify({mixed,motion,lift,settle:sample(sim,30)}));
}
function bed(seed){
  reseed(seed);
  const sim=new Sandbox(1280,624,32);
  init(sim,320,240,40);
  for(let i=0;i<2048;i++)sim.pbd.put(sim,'sand',(i%64+.5)*5,240-2.45-Math.floor(i/64)*5);
  const p=sim.pbd.items;

  for(let i=0;i<360;i++)sim.tick();
  const top=Math.min(...p.filter(p=>Math.abs(p.x-160)<=20).map(p=>p.y-p.r));
  const a=sim.add('cube',160,top-21,0);
  const depth=()=>round(a.position.y+20-top);
  let d20;
  const rest=sample(sim,2400,i=>{if(i===1200)d20=depth()});
  const d40=depth(),start=a.position.y;
  sim.pbd.items=p.filter(o=>o.y<200);
  for(let i=0;i<90;i++)sim.tick();
  console.log(JSON.stringify({seed,d20,d40,fall:round(a.position.y-start),rest}));
}
function local(sim){
  init(sim,1280,720,52);reseed(112005);
  for(let i=0;i<10000;i++)sim.pbd.put(sim,'sand',88+i%200*5.55,717-Math.floor(i/200)*5.55);
  sim.tick();const settling=sample(sim,299);
  const rest=sample(sim,48);
  const a=sim.add('cube',640,380,0);
  sim.hold(a,{...a.position},[a],0,true);
  const poke=sample(sim,72,i=>sim.move({x:640+45*Math.sin(i*Math.PI/18),y:380+110*Math.min(1,i/18)},i*1000/60));
  sim.release(1200);
  console.log(JSON.stringify({settling,rest,poke}));
}

const sim=new Sandbox(1280,624,32);
const only=process.argv[3]||'bdml';
if(only.includes('b'))bed(112005);
if(only.includes('d'))stir(sim,false);
if(only.includes('m'))stir(sim,true);
if(only.includes('l'))local(sim);
