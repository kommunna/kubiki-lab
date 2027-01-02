// Run with Node 24. Optional argument v2b3.7 loads the untouched baseline.
import {readFileSync} from 'node:fs';
import {runInThisContext} from 'node:vm';
import assert from 'node:assert/strict';
const base=new URL(process.argv[2]==='v2b3.7'?'../../v2b3.7/':'../',import.meta.url);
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
function sample(sim,count,command){
  const e=sim.p2.world.sand,g=sim.p2.s.sand;
  const times=[],x=g.x.slice(),y=g.y.slice(),scale=sim.p2.scale,size=g.size;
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
    peak:round(Math.sqrt(peak)),rise:round(rise),far};
}
function stir(sim,small,mixed){
  const s=small?40:52;
  init(sim,small?400:1280,small?240:720,s);
  reseed(112005);
  const p=sim.pbd;
  if(small){
    for(let n=0;n<300;n++){
      if(n%3===0&&n<120)p.pour(sim,200,62,15,'sand',0);
      sim.tick();
    }
  }else{
    for(let i=0;i<10000;i++)p.put(sim,'sand',88+i%200*5.55,717-Math.floor(i/200)*5.55);
    for(let n=0;n<20;n++)sim.tick();
  }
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
  const lift=small&&sample(sim,9,i=>sim.move({x:30,y:218-15*(i+1)},(112+i)*1000/60));
  sim.release(121*1000/60);
  sim.remove(a);
  console.log(JSON.stringify({small,mixed,motion,lift,settle:sample(sim,small?150:30)}));
}
function bed(seed,reverse,order=0){
  reseed(seed);
  const sim=new Sandbox(1280,624,32);
  init(sim,320,240,40);
  for(let i=0;i<1152;i++)sim.pbd.put(sim,'sand',(i%64+.5)*5,240-2.45-Math.floor(i/64)*5);
  const p=sim.pbd.items;
  if(reverse)p.reverse();
  for(let i=0;i<360;i++)sim.tick();
  const top=Math.min(...p.filter(p=>Math.abs(p.x-160)<=20).map(p=>p.y-p.r));
  const a=sim.add('cube',160,top-21,0),b=sim.p2.world.sand.batch;
  // Vary only the projection sweep after the same preparation.
  const project=b.project;
  if(order)b.project=function(e,pass){
    return project.call(this,e,pass^(order===1?1:e.completed&1));
  };
  const depth=()=>round(a.position.y+20-top);
  let d20;
  const rest=sample(sim,2400,i=>{if(i===1200)d20=depth()});
  const d40=depth(),start=a.position.y;
  sim.pbd.items=p.filter(o=>o.y<200);
  for(let i=0;i<90;i++)sim.tick();
  console.log(JSON.stringify({seed,reverse,order,d20,d40,fall:round(a.position.y-start),rest}));
}
const sim=new Sandbox(1280,624,32);
stir(sim,true,false);
stir(sim,false,false);
stir(sim,false,true);
for(const reverse of [false,true])for(const seed of [112005,112006,112007])bed(seed,reverse);
for(const order of [1,2])bed(112005,true,order);
