import assert from 'node:assert/strict';
import {Runtime as Old} from '../../2.0.2/core/runtime.js';
import {Runtime} from '../core/runtime.js';
import {scenes} from '../bench/scenes.js';
import {DISC,SAND} from '../core/store.js';
import {distribution} from '../bench/metrics.js';

const seed=112005;
const fixtures=id=>scenes.find(s=>s.id===id);
function start(Type,scene,free=true){
  const rt=new Type(),f={};
  rt.grip.free=free;rt.load(scene,seed);rt.run(0,f);
  return rt;
}
function advance(rt,t,rows){
  const f=rt.frame;
  rt.run((t+1)*1000/60,f);assert.equal(f.steps,1);
  if(rows)rows.push({...f,search:f.spatial+f.neighbors+(f.sandSearch||0),solver:f.solve+(f.sandSolve||0)});
}
function summary(label,rows,extra){
  const stats={};
  for(const key of ['physicsMs','search','grains','sandSearch','sandSolve','solver','ccd','nodes','sandBody','sandActive']){
    const d=distribution(rows.map(r=>r[key]).filter(Number.isFinite));
    if(d)stats[key]=[d.median,d.p95,d.mean,d.max].map(z=>+z.toFixed(3));
  }
  console.log(JSON.stringify({label,stats,...extra}));
}
function pairs(rt,reference){
  const p=rt.index.pairs;
  for(let n=0;n<p.size;n++){
    const e=p.dense[n],a=p.a[e],b=p.b[e],k=Math.min(a,b)*10001+Math.max(a,b);
    if(rt instanceof Old)reference.add(k);
    else assert.ok(reference.delete(k));
  }
  if(rt instanceof Old)assert.equal(reference.size,p.size);
  else assert.equal(reference.size,0);
}
for(const speed of [100,110,500]){
  const scene={id:'speed',indexOnly:true,gravity:0,count:10000,commands:[],build(s){
    for(let i=0;i<10000;i++){
      s.add(DISC,SAND,90+i%125*5.5,35+Math.floor(i/125)*6,2.1);
      s.sand.vx[i]=speed;
    }
  }};
  const a=start(Old,scene),b=start(Runtime,scene),c=start(Runtime,{...scene,indexOnly:false});
  const u=[],v=[],w=[],ref=new Set();
  for(let t=0;t<25;t++){
    advance(a,t,t>=5?u:null);advance(b,t,t>=5?v:null);advance(c,t,t>=5?w:null);
    pairs(a,ref);pairs(b,ref);
    assert.equal(b.index.tree.root,0);
    for(let i=0;i<10000;i++){
      assert.ok(Math.abs(c.store.sand.x[i]-a.store.sand.x[i])<1e-8);
      assert.ok(Math.abs(c.store.sand.vx[i]-speed)<1e-8);
    }
  }
  summary('old-grid-'+speed,u);summary('grid-'+speed,v,{pairs:b.index.pairs.size});summary('physical-'+speed,w);
}
function granular(id,Type,end){
  const rt=start(Type,fixtures(id)),s=rt.store,b=s.rigid,g=s.sand,rows=[],initial=b.x[0];
  const first=new Int32Array(243*123),next=new Int32Array(10000);
  let penetration=0,inside=0,bodyHits=0;
  for(let t=0;t<end;t++){
    advance(rt,t,rows);assert.equal(g.size,10000);
    bodyHits+=rt.frame.sandBody||0;
    for(let i=0;i<b.size;i++)assert.ok(Number.isFinite(b.x[i]+b.y[i]+b.angle[i]+b.spin[i]+b.vx[i]+b.vy[i]));
    const ca=b.cos[0],sa=b.sin[0];
    for(let i=0;i<10000;i++){
      const x=g.x[i],y=g.y[i];
      assert.ok(Number.isFinite(x+y+g.vx[i]+g.vy[i]));
      assert.ok(x>=2.1&&x<=1197.9&&y>=2.1&&y<=597.9);
      if(id==='sand'){
        const dx=x-b.x[0],dy=y-b.y[0];
        const u=Math.abs(dx*ca+dy*sa)-38,v=Math.abs(dy*ca-dx*sa)-38;
        inside=Math.max(inside,2.1-Math.hypot(Math.max(0,u),Math.max(0,v))-Math.min(0,Math.max(u,v)));
      }
    }
    if(Type===Runtime){
      first.fill(-1);
      for(let i=0;i<10000;i++){
        const cell=244+Math.floor(g.x[i]/5)+243*Math.floor(g.y[i]/5);
        for(let a=cell-243;a<=cell+243;a+=243)for(let k=a-1;k<=a+1;k++){
          for(let j=first[k];j>=0;j=next[j]){
            const d=(g.x[i]-g.x[j])**2+(g.y[i]-g.y[j])**2;
            if(d<4.2**2)penetration=Math.max(penetration,4.2-Math.sqrt(d));
          }
        }
        next[i]=first[cell];first[cell]=i;
      }
    }
  }
  if(Type===Runtime)assert.ok(bodyHits>0);
  summary((Type===Old?'old-':'')+id,rows,{bodyHits,inside,penetration,travel:b.x[0]-initial,grains:g.size});
}
granular('sand',Runtime,84);
granular('mixed',Old,72);
granular('mixed',Runtime,72);
for(const free of [true,false])for(const Type of [Old,Runtime]){
  const rt=start(Type,fixtures('press'),free),b=rt.store.rigid,initial=b.x[299],rows=[];
  for(let t=0;t<157;t++){
    advance(rt,t,t>=125?rows:null);
    assert.equal(b.size,300);
    if(!free)assert.equal(b.angle[299],0);
  }
  const travel=b.x[299]-initial;
  assert.ok(travel>325);
  summary((Type===Old?'old-':'')+(free?'free':'fixed'),rows,{travel});
}
