// Run with Node 24. Optional argument v2b3.12 loads the untouched baseline.
import {readFileSync} from 'node:fs';
import {runInThisContext} from 'node:vm';
import assert from 'node:assert/strict';
const version=process.argv[2],previous=version==='v2b3.12';
const base=new URL(previous?'../../v2b3.12/':'../',import.meta.url);
globalThis.sandStrategy='auto';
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
  const e=sim.p2.world.sand,p=sim.pbd,g=sim.p2.s.sand;
  const airborne=new Set(),roof=new Set(),scale=sim.p2.scale;
  let corner=0,vtop=0;
  const times=[],x=g.x.slice(),y=g.y.slice(),size=g.size;
  const check=audit(g);
  let shallow=0,deep=0,peak=0,far=0,active=0,end=0,carried=0,calls=0;
  let blade=0,free=0;
  for(let i=0;i<count;i++){
    command?.(i);
    const t=performance.now();
    sim.tick();
    times.push(performance.now()-t);
    assert.equal(p.items.length,size);
    assert.equal(g.size,size);

    const [a,b]=check();
    shallow+=a;deep+=b;
    end=e.active;
    active+=end;
    if(e?.dense&&e.active){
      carried+=e.batch.bulk.carried;calls+=e.batch.kernel?.calls||0;
    }
    let crowd=0;
    for(let j=0;j<size;j++){
      const dx=(x[j]-g.x[j])/scale,dy=(y[j]-g.y[j])/scale,d=dx*dx+dy*dy;
      if(size===6500){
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
    avg10:round(shallow/count),avg25:round(deep/count),carried:Math.round(carried/count),calls};
}
function stir(sim,mixed){
  const s=52;
  init(sim,1280,720,s);
  reseed(112005);
  const p=sim.pbd;
  for(let i=0;i<10000;i++)p.put(sim,'sand',88+i%200*5.55,717-Math.floor(i/200)*5.55);
  if(!mixed){
    for(let n=0;n<660;n++)sim.tick();
    const rest=sample(sim,60);
    console.log(JSON.stringify({rest}));
  }else for(let n=0;n<20;n++)sim.tick();
  if(mixed){
    for(let i=9000;i<10000;i++)p.setMoisture(p.items[i],.5,sim.t);
    for(let i=0;i<20;i++)p.put(sim,'ash',640+(i-10)*s*.11,414);
    for(const x of [320,960])sim.add('cube',x,389,0);
    sim.water.pour(640,320,s,120);
    // Materialize the additional rows before recording their initial positions.
    sim.p2?.grains.sync(p);
  }
  const a=sim.add('cube',s*.53,sim.h-s*1.6,0);
  sim.hold(a,{...a.position},[a],0,true);
  const motion=sample(sim,112,i=>{
    const t=(i+1)*Math.PI/28;
    sim.move({x:sim.w*.5-(sim.w*.5-5)*Math.cos(t),y:sim.h-4-s*.5*Math.sin(t)**2},i*1000/60);
  });
  sim.release(112*1000/60);sim.remove(a);
  console.log(JSON.stringify({mixed,motion}));
}

function scoop(sim,mode){
  init(sim,1280,720,52);
  reseed(112005);
  for(let i=0;i<6500;i++)sim.pbd.put(sim,'sand',282+i%130*5.55,717-Math.floor(i/130)*5.55);
  for(let i=0;i<180;i++)sim.tick();
  const top=Math.min(...sim.pbd.items.map(p=>p.y-p.r));
  function run(x,y,n,path){
    const a=sim.add('cube',x,y,0);
    sim.hold(a,{...a.position},[a],0,true);
    const motion=sample(sim,n,i=>sim.move(path(i),i*1000/60));
    sim.release(n*1000/60);sim.remove(a);
    return motion;
  }
  if(mode==='buried'){
    const buried=run(500,678,72,i=>({
      x:500+Math.min(i,48)*6,
      y:678-116*(1-Math.cos(Math.min(i,48)*Math.PI/4))*.5
    }));
    // This follow-up includes the plume already in the air. Record the
    // isolated surface throw on a fresh bed separately.
    const follow=run(580,525,54,i=>({
      x:580+Math.min(i,5)*48,
      y:525-Math.min(i,5)*77
    }));
    console.log(JSON.stringify({top,buried,follow}));
    return;
  }
  const throwUp=run(812,486,54,i=>({
    x:812+Math.min(i,5)*48,
    y:486-Math.min(i,5)*77
  }));
  console.log(JSON.stringify({top,throwUp}));
}
const sim=new Sandbox(1280,624,32);
const only=process.argv[3]||'stdm';
if(only.includes('s'))scoop(sim,'buried');
if(only.includes('d'))stir(sim,false);
if(only.includes('m'))stir(sim,true);
if(only.includes('t'))scoop(new Sandbox(1280,624,32),'throwUp');
