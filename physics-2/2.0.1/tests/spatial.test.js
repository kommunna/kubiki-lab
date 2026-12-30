import test from 'node:test';
import assert from 'node:assert/strict';
import {Runtime} from '../core/runtime.js';
import {BOX,DISC,CUBE,WOOD,SAND,WATER} from '../core/store.js';
import {scenes,DEFAULT_SEED,fingerprint} from '../bench/scenes.js';
import {sample,summarize,distribution} from '../bench/metrics.js';

function start(rt,scene){
  rt.load(scene,DEFAULT_SEED);
  rt.run(0,sample());
}
function step(rt,f=sample()){
  rt.run((rt.clock.tick+1)*1000/60,f);
  assert.equal(f.steps,1);
  return f;
}
// Independent O(n²) reference. Slot pairs are unordered, inclusive at contact.
function check(rt){
  const {sweep:q,pairs:p}=rt.index,s=rt.store;
  const seen=new Set(),key=(a,b)=>Math.min(a,b)*s.next+Math.max(a,b);
  for(let i=0;i<p.size;i++)seen.add(key(p.a[i],p.b[i]));
  assert.equal(seen.size,p.size);
  for(let a=1;a<s.next;a++)if(s.slots.layer[a])
    for(let b=a+1;b<s.next;b++)if(s.slots.layer[b]&&
      q.h[a]>=q.l[b]&&q.h[b]>=q.l[a]&&q.d[a]>=q.t[b]&&q.d[b]>=q.t[a])
      assert.ok(seen.delete(key(a,b)),`miss at step ${rt.clock.tick}: ${a}, ${b}`);
  assert.equal(seen.size,0);
}

test('small world, mixed indices, removal, buffer reuse and 60 Hz precision',()=>{
  const rt=new Runtime(),s=rt.store;
  const scene={id:'small',count:160,commands:[],build(s){
    for(let i=0;i<160;i++){
      const mat=[CUBE,SAND,WATER,WOOD][i%4];
      s.add(mat===WOOD?BOX:DISC,mat,(i*17)%90-6,(i*47)%110,mat===WOOD?18:3,2);
    }
    s.rigid.spin[1]=0;
  }};
  start(rt,scene);
  const a=s.slots.id[s.sand.slot[0]],other=s.slots.id[s.sand.slot[39]];
  step(rt);check(rt);
  assert.equal(step(rt).checks,0);
  check(rt);
  const old=s.handles.get(a);
  assert.ok(s.remove(a));assert.equal(s.slots.row[s.handles.get(other)],0);
  assert.equal(s.handles.get(s.add(BOX,WOOD,48,48,4)),old);
  assert.equal(s.remove(a),false);
  for(let i=0;i<24;i++){
    s.water.vx[0]=[3300,-3300,0][i%3];
    s.rigid.spin[1]=i%4?80:-15;
    step(rt);check(rt);
  }
  s.rigid.spin[1]=0;step(rt);check(rt);
  step(rt);check(rt);
  assert.equal(rt.index.dirty.size,0);
  s.sand.vx[3]=3;
  const rev=rt.index.dirty.revision.slice();
  step(rt);check(rt);
  assert.ok(rt.index.dirty.size>0&&rt.index.dirty.size<=4);
  rev.forEach((v,i)=>{if(i%3!==1)assert.equal(rt.index.dirty.revision[i],v)});
  const rows=Array.from({length:600},(_,i)=>({start:i*1000/60,interval:(i+1)*1000/60-i*1000/60,steps:1}));
  assert.equal(summarize(rows).overBudget,0);
  rows[2].interval+=.001;
  assert.equal(summarize(rows).overBudget,1);
});

for(const scene of scenes.filter(s=>['mixed','press','outline'].includes(s.id))){
  test(scene.id,()=>{
    const rt=new Runtime(),s=rt.store,f=sample();
    start(rt,scene);
    const hash=fingerprint(rt),frames=[];
    const b=s.rigid;
    if(scene.id==='press'){
      assert.ok(b.shape.subarray(0,299).every(x=>x===DISC));assert.equal(b.shape[299],BOX);
    }
    for(let t=0;t<190;t++){
      step(rt,f);
      frames.push({...f});
      if(scene.id==='mixed')assert.equal(f.active,21000);
      else if(t%20===0||[41,125,130,134,135,189].includes(t))check(rt);
      if(scene.id==='outline'&&t===40){
        const q=rt.index.sweep,k=b.slot[0],pts=s.shapes[1].points;
        for(let j=0;j<=8;j++){
          const a=b.angle[0]-b.spin[0]*(1-j/8)/60,c=Math.cos(a),v=Math.sin(a);
          for(let i=0;i<pts.length;i+=2){
            const x=b.x[0]-b.vx[0]*(1-j/8)/60+c*pts[i]-v*pts[i+1],y=b.y[0]+v*pts[i]+c*pts[i+1];
            assert.ok(x>=q.l[k]&&x<=q.h[k]&&y>=q.t[k]&&y<=q.d[k]);
          }
        }
        assert.equal(q.l[b.slot[301]],22);
        assert.equal(q.h[b.slot[301]],1178);
        assert.ok(rt.index.pairs.size>0);
      }
    }
    const stats={};
    for(const key of ['tickMs','spatial','neighbors','checks','nodes','candidates','chunks','allocated']){
      const d=distribution(frames.map(f=>f[key]));
      stats[key]=[d.mean,d.median,d.p95,d.max].map(x=>+x.toFixed(4));
    }
    console.log(scene.id,hash,'mean / median / p95 / max',stats);
    if(scene.id==='mixed'){
      const buffers=()=>[s.sand,s.water,b,s.slots,rt.index.sweep,rt.index.tree,rt.index.pairs]
        .flatMap(x=>x.keys.map(k=>x[k].buffer)).concat(rt.index.grid.head.buffer,rt.index.dirty.list.buffer);
      const old=buffers(),bytes=f.allocated;
      start(rt,scene);assert.equal(fingerprint(rt),hash);
      step(rt,f);
      assert.equal(f.candidates,frames[0].candidates);
      assert.equal(f.allocated,bytes);
      buffers().forEach((a,i)=>assert.ok(a===old[i]));
      console.log(old.length,'buffers retained');
    }
  });
}
