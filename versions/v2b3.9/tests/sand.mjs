// Run with Node 24. Optional argument v2b3.8 loads the untouched baseline.
import {readFileSync} from 'node:fs';
import {runInThisContext} from 'node:vm';
import assert from 'node:assert/strict';
const base=new URL(process.argv[2]==='v2b3.8'?'../../v2b3.8/':'../',import.meta.url);
globalThis.sandStrategy=process.argv[2]||'auto';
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
function deep(g){
 const h=new Map();let total=0,max=0;
 for(let i=0;i<g.size;i++){
  const x=g.x[i],y=g.y[i],r=g.r[i],id=Math.floor(y/3)*2048+Math.floor(x/3);
  for(let u=-1;u<=1;u++)for(let v=-1;v<=1;v++){
   const indices=h.get(id+u*2048+v);if(!indices)continue;
   for(const j of indices){
    const d2=(x-g.x[j])**2+(y-g.y[j])**2,rr=r+g.r[j];
    if(d2<(.75*rr)**2){total++;max=Math.max(max,1-Math.sqrt(d2)/rr)}
   }
  }
  if(!h.has(id))h.set(id,[]);h.get(id).push(i);
 }
 return [total,round(max)];
}
function sample(sim,count,command){
  const e=sim.p2.world.sand,g=sim.p2.s.sand;
  const times=[],x=g.x.slice(),y=g.y.slice(),scale=sim.p2.scale,size=g.size;
  let classify=0,skip=0,reuse=0,stable=0,group=0,full=0,hybrid=0,tests=0,overlap=0;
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
    if(e.dense&&h?.used){
      hybrid++;classify+=h.ms;skip+=h.saved;reuse+=h.reused;
      stable+=h.stable;group+=h.coherent;full+=size-h.stable-h.coherent;
    }else{stable+=size-e.active;full+=e.active}
    if((i+1)%(Math.ceil(count/4))===0||i===count-1)overlap=Math.max(overlap,deep(g)[0]);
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
    peak:round(Math.sqrt(peak)),rise:round(rise),far,overlap,hybrid,classify:round(classify/count),
    tests:Math.round(tests/count),skip:Math.round(skip/count),reuse:Math.round(reuse/count),
    modes:[stable,group,full].map(x=>Math.round(x/count))};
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
function bed(seed){
  reseed(seed);
  const sim=new Sandbox(1280,624,32);
  init(sim,320,240,40);
  for(let i=0;i<1152;i++)sim.pbd.put(sim,'sand',(i%64+.5)*5,240-2.45-Math.floor(i/64)*5);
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
  for(let i=0;i<300;i++)sim.tick();
  const rest=sample(sim,48);
  const a=sim.add('cube',640,380,0);
  sim.hold(a,{...a.position},[a],0,true);
  const poke=sample(sim,72,i=>sim.move({x:640+45*Math.sin(i*Math.PI/18),y:380+110*Math.min(1,i/18)},i*1000/60));
  sim.release(1200);
  console.log(JSON.stringify({rest,poke}));
}
function container(sim){
  init(sim,600,480,32);reseed(112005);
  const walls=[],B=RigidBodies.Body;
  function wall(x,y){
    const o=sim.add('cube',210+x,230+y);
    B.setStatic(o,true);walls.push({x,y,o});
  }
  for(let i=-3;i<=3;i++)wall(i*32,64);
  for(let i=0;i<4;i++){wall(-96,i*32-64);wall(96,i*32-64)}
  for(let i=0;i<600;i++)sim.pbd.put(sim,'sand',136+i%36*4.2,275-Math.floor(i/36)*4.2);
  for(let i=0;i<130;i++)sim.tick();
  const move=sample(sim,180,i=>{
    const a=Math.PI*Math.max(0,i-59)/120,c=Math.cos(a),s=Math.sin(a);
    for(const {x,y,o} of walls){
      B.setPosition(o,{x:210+2*Math.min(60,i+1)+x*c-y*s,y:230+y*c+x*s});
      B.setAngle(o,a);sim.p2.dirty.add(o);
    }
  });
  const settle=sample(sim,90);
  console.log(JSON.stringify({move,settle,below:sim.pbd.items.filter(o=>o.y>360).length}));
}
const sim=new Sandbox(1280,624,32);
stir(sim,true,false);
stir(sim,false,false);
stir(sim,false,true);
local(sim);
bed(112005);
container(sim);
