// Run with Node 24. Pass auto for Hybrid Sand or sand3 for the experiment.
import {readFileSync} from 'node:fs';
import {runInThisContext} from 'node:vm';
import assert from 'node:assert/strict';
const version=process.argv[2]||'sand3';
const base=new URL(process.argv[4]?'../../'+process.argv[4]+'/':'../',import.meta.url);
globalThis.sandStrategy=version;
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
  const W=3+Math.ceil(1280*20/52/pitch);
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

function sample(sim,count,command){
  const p=sim.pbd,g=sim.p2.s.sand;
  const airborne=new Set(),roof=new Set(),scale=sim.p2.scale;
  let corner=0,vtop=0;
  const times=[],x=g.x.slice(),y=g.y.slice(),size=g.size;
  const check=audit(g);
  let shallow=0,deep=0,peak=0,far=0,active=0,end=0,carried=0,calls=0;
  let blade=0,free=0,flux=0,pairs=0,bins=0;
  for(let i=0;i<count;i++){
    command?.(i);
    const t=performance.now();
    sim.tick();
    times.push(performance.now()-t);
    assert.equal(p.items.length,size);
    assert.equal(g.size,size);

    const [a,b]=check();
    shallow+=a;deep+=b;
    const e=sim.p2.world.sand;end=e.active;
    active+=end;
    if(!e.dense)pairs+=e.old.size;
    if(e?.dense&&e.active){
      assert.equal(!!e.field&&e.driver===e.field,version==='sand3');
      carried+=!!e.field&&e.field===e.driver?e.field.carried:e.batch.bulk.carried;
      calls+=!!e.field&&e.field===e.driver?e.field.kernel?.calls||0:e.batch.kernel.calls;
      pairs+=(e.driver||e.batch).count;
      if(!!e.field&&e.driver===e.field){flux+=e.field.field.flux;bins+=e.field.field.n}
    }
    let crowd=0;
    for(let j=0;j<size;j++){
      const dx=(x[j]-g.x[j])/scale,dy=(y[j]-g.y[j])/scale,d=dx*dx+dy*dy;
      {
        if(g.y[j]<340*scale)airborne.add(j);
        if(g.y[j]<g.r[j]+.001)roof.add(j);
        if(g.y[j]<52*scale&&Math.min(g.x[j],1280*scale-g.x[j])<52*scale)crowd++;
        if(j===size-1)corner=Math.max(corner,crowd);
        vtop=Math.max(vtop,-g.vy[j]/(60*scale));
      }
      peak=Math.max(peak,d);
      if(d>2500){
        far++;
        if(e?.state.near[j+1])blade++;
        else if(e&&Math.hypot(e.q.u[j+1],e.q.v[j+1])>50*scale)free++;
      }
      x[j]=g.x[j];y[j]=g.y[j];
    }
  }
  assert.ok(Number.isFinite(peak));
  times.sort((a,b)=>a-b);
  return {ms:round((times[count>>1]+times[(count-1)>>1])/2),p95:round(times[Math.ceil(.95*count)-1]),
    air:airborne.size,roof:roof.size,corner,vtop:round(vtop),active:Math.round(active/count),end,peak:round(Math.sqrt(peak)),far,blade,free,
    avg10:round(shallow/count),avg25:round(deep/count),carried:Math.round(carried/count),calls,flux,bins:Math.round(bins/count),pairs:Math.round(pairs/count)};
}

function setup(){
  const sim=new Sandbox(1280,624,32);
  init(sim,1280,720,52);sim.p2.reset();reseed(112005);
  const p=sim.pbd;
  for(let i=0;i<10000;i++)p.put(sim,'sand',88+i%200*5.55,657-Math.floor(i/200)*5.55);
  sim.p2.grains.sync(p);
  return sim;
}
function bearing(){
  const sim=setup();
  const settle=sample(sim,90);
  for(let n=0;n<570;n++)sim.tick();
  const rest=sample(sim,60);
  const top=Math.min(...sim.pbd.items.filter(p=>Math.abs(p.x-640)<=26).map(p=>p.y-p.r));
  const box=sim.add('cube',640,top-27,0);
  let at60;
  let at180;const load=sample(sim,600,t=>{if(t===60)at60=round(box.position.y+26-top);if(t===180)at180=round(box.position.y+26-top)});
  console.log(JSON.stringify({version,settle,rest,load,at60,at180,at600:round(box.position.y+26-top)}));
}
function stir(mixed){
  const sim=setup(),p=sim.pbd;
  for(let i=0;i<20;i++)sim.tick();
  if(mixed){
    for(let i=9000;i<10000;i++)p.setMoisture(p.items[i],.5,sim.t);
    for(let i=0;i<20;i++)p.put(sim,'ash',640+(i-10)*52*.11,414);
    for(const x of [320,960])sim.add('cube',x,389,0);
    sim.water.pour(640,320,52,120);
    sim.p2.grains.sync(p);
  }
  const a=sim.add('cube',52*.53,720-52*1.6,0);
  sim.hold(a,{...a.position},[a],0,true);
  const motion=sample(sim,mixed?84:112,i=>{
    const t=(i+1)*Math.PI/28;
    sim.move({x:640-635*Math.cos(t),y:716-26*Math.sin(t)**2},i*1000/60);
  });
  const lift=mixed?null:sample(sim,36,i=>{
    const t=Math.min(i,8);
    sim.move({x:25+t*39,y:680-t*70},(112+i)*1000/60);
  });
  sim.release((mixed?84:148)*1000/60);
  console.log(JSON.stringify({version,mixed,motion,lift}));
}
function buried(){
  const sim=new Sandbox(1280,624,32);
  init(sim,1280,720,52);sim.p2.reset();reseed(112005);
  for(let i=0;i<6500;i++)sim.pbd.put(sim,'sand',282+i%130*5.55,717-Math.floor(i/130)*5.55);
  for(let n=0;n<180;n++)sim.tick();
  const a=sim.add('cube',500,678,0);
  sim.hold(a,{...a.position},[a],0,true);
  const buried=sample(sim,54,i=>{
    const j=Math.min(i,24);
    sim.move({x:500+j*6,y:678-58*(1-Math.cos(j*Math.PI/4))},i*1000/60);
  });
  sim.release(900);
  console.log(JSON.stringify({version,buried}));
}
const only=process.argv[3]||'bdsm';
if(only.includes('b'))bearing();
if(only.includes('d'))stir(false);
if(only.includes('m'))stir(true);

if(only.includes('s'))buried();
