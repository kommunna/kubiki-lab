import test from 'node:test';
import assert from 'node:assert/strict';
import {Runtime} from '../core/runtime.js';
import {scenes,DEFAULT_SEED,fingerprint} from '../bench/scenes.js';
import {distribution} from '../bench/metrics.js';
import {Spatial as Earlier} from '../../2.0.1/spatial/index.js';
import {BOX,DISC,CUBE} from '../core/store.js';

// Feed 2.0.1 the exact same proxy edits, including CCD splits. The older
// version has no solver. Exclude all replay and assertion time from timers.
function compare(rt){
  let excluded=0;
  const old=new Earlier(1200,600),original=rt.world.index.bind(rt.world);
  const s=rt.store,z=rt.index,q=z.sweep,ref=old.sweep;
  ref.reserve(s.next+16);
  const shadow={slots:{queued:new Uint8Array(s.next+16)}};
  rt.time=()=>performance.now()-excluded;
  rt.world.index=runtime=>{
    const f=rt.frame,stamp=performance.now(),p=s.slots;
    shadow.edits=s.edits;shadow.slots.edits=p.edits;shadow.slots.layer=p.layer;
    for(let i=0;i<s.edits;i++){
      const k=p.edits[i];
      ref.l[k]=q.l[k];ref.h[k]=q.h[k];ref.t[k]=q.t[k];ref.d[k]=q.d[k];
    }
    const start=performance.now();old.update(shadow);
    const mid=performance.now(),a=old.search();
    f.oldSearch+=performance.now()-mid;f.oldUpdate+=mid-start;
    f.oldChecks+=a.checks;f.oldNodes+=a.nodes;
    excluded+=performance.now()-stamp;
    const b=original(runtime),t=performance.now();
    assert.equal(a.size,b.size,'candidate count mismatch');
    excluded+=performance.now()-t;
    return b;
  };
  return old;
}
function exact(rt,old,k){
  const z=rt.index,p=z.pairs,q=z.sweep,s=rt.store;
  const keys=new Set(),key=(a,b)=>Math.min(a,b)*s.next+Math.max(a,b);
  for(let n=0;n<p.size;n++){
    const i=p.dense[n];keys.add(key(p.a[i],p.b[i]));
  }
  assert.equal(keys.size,p.size);
  for(let n=0;n<old.pairs.size;n++)assert.ok(keys.has(key(old.pairs.a[n],old.pairs.b[n])));
  for(let j=1;j<s.next;j++)if(k!==j){
    const hit=!!(s.slots.layer[k]&&s.slots.layer[j]&&q.l[k]<=q.h[j]&&q.l[j]<=q.h[k]&&q.t[k]<=q.d[j]&&q.t[j]<=q.d[k]);
    assert.equal(keys.has(key(k,j)),hit);
  }
}
function stats(rows){
  const out={};
  for(const key of ['tickMs','spatial','neighbors','oldUpdate','oldSearch','detect','solve','checks','oldChecks','nodes','oldNodes','points','peakContacts','contacts','active','depth','ccd','warm']){
    const d=distribution(rows.map(r=>r[key]).filter(Number.isFinite));
    if(d)out[key]=[d.mean,d.median,d.p95,d.max].map(x=>+x.toFixed(5));
  }
  return out;
}

for(const [id,n,from,grip='free'] of [['fall',100,0],['press',157,125],['press',157,125,'fixed'],['outline',44,0],['local',33,1]]){
  test(id+(id==='press'?' '+grip:''),()=>{
    const rt=new Runtime(),scene=scenes.find(s=>s.id===id);
    rt.grip.free=grip==='free';rt.load(scene,DEFAULT_SEED);
    const hash=fingerprint(rt),s=rt.store,b=s.rigid,rows=[],f={};
    const old=compare(rt);
    rt.run(0,f);
    let stopped=null,maxOverlap=0,impact=false;
    const solver=rt.world.solver,solve=solver.solve.bind(solver);
    if(id==='outline')solver.solve=bank=>{
      const c=solver.current;
      for(let i=0;i<c.size;i++)if(c.i[i]===0&&c.j[i]===301&&c.sep[i]<=.055)impact=true;
      solve(bank);
    };
    function tick(){
      f.oldChecks=f.oldNodes=f.oldSearch=f.oldUpdate=0;
      rt.run((rt.clock.tick+1)*1000/60,f);assert.equal(f.steps,1);
    }
    for(let t=0;t<n;t++){
      tick();
      if(t>=from)rows.push({...f});
      for(let i=0;i<b.size;i++)assert.ok(Number.isFinite(b.x[i]+b.y[i]+b.vx[i]+b.vy[i]+b.angle[i]+b.spin[i]));
      if(id==='fall'){
        if(!f.active&&stopped===null)stopped=t+1;
        for(let i=0;i<1000;i++){
          const gap=i<40?600-b.y[i]-7:b.y[i-40]-b.y[i]-14;
          maxOverlap=Math.max(maxOverlap,-gap);assert.ok(gap> -14,'order inversion');
        }
      }
      if(id==='press'&&t>=125){
        const x=b.x[299],y=b.y[299],c=Math.cos(b.angle[299]),v=Math.sin(b.angle[299]);
        for(let i=0;i<299;i++){
          const dx=b.x[i]-x,dy=b.y[i]-y;
          const a=Math.abs(dx*c+dy*v)-30,d=Math.abs(dy*c-dx*v)-30;
          const separation=Math.hypot(Math.max(0,a),Math.max(0,d))+Math.min(0,Math.max(a,d))-6.5;
          maxOverlap=Math.max(maxOverlap,-separation);
          assert.ok(separation> -6.5,'centre entered pusher');
          assert.ok(b.x[i]>=0&&b.x[i]<=1200&&b.y[i]>=0&&b.y[i]<=600);
        }
      }
      if(id==='outline'&&t===40){
        assert.ok(impact&&f.ccd>0&&b.vx[301]<68400&&b.vy[301]<0);
        const u=(b.y[301]-b.y[0])*Math.cos(b.angle[0])-(b.x[301]-b.x[0])*Math.sin(b.angle[0]);
        assert.ok(u<0,'projectile crossed contour');
      }
      if(id==='local'&&(t===1||t===n-1))exact(rt,old,b.slot[1000]);
    }
    if(id==='local'){
      const k=b.slot[1000],handle=s.slots.id[k];
      s.reshape(handle,DISC,26);tick();exact(rt,old,k);
      s.remove(handle);tick();exact(rt,old,k);
      const next=s.add(BOX,CUBE,640,425,15);assert.equal(s.handles.get(next),k);tick();exact(rt,old,k);
      assert.ok(rows.every(r=>r.active===1&&r.checks<r.oldChecks));
    }
    if(id==='fall')assert.equal(f.active,0);
    if(id==='press'){assert.ok(b.x[299]>1000);if(grip==='fixed')assert.equal(b.angle[299],0)}
    console.log(JSON.stringify({id,grip,hash,stopped,maxOverlap,impact,x:b.x[299],stats:stats(rows)}));
  });
}
