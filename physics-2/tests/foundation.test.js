import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Clock} from '../core/clock.js';
import {Runtime} from '../core/runtime.js';
import {CUBE,SAND,WATER} from '../core/store.js';
import {finish,distribution,sample} from '../bench/metrics.js';
import {Runner} from '../bench/runner.js';
import {scenes,DEFAULT_SEED,fingerprint} from '../bench/scenes.js';

test('60 ticks on 30, 60 and 144 Hz displays, stutter and explicit pause',()=>{
  for(const hz of [30,60,144]){
    let n=0;
    const c=new Clock(),step=(tick,dt)=>{assert.equal(n++,tick);assert.equal(dt,1/60)};
    for(let i=0;i<=hz;i++)c.advance(i*1000/hz,step);
    assert.equal(n,60);assert.equal(c.advance(1500,step),30);
    c.advance(1505,step);c.suspend();c.advance(9010,step);
    assert.equal(n,90);assert.equal(c.advance(9022,step),1);
  }
});
test('all fixtures reset deterministically and the mixed fixture keeps 21 000 records',()=>{
  const rt=new Runtime();
  const ids=new Set();
  for(const scene of scenes){
    rt.load(scene,DEFAULT_SEED);
    assert.equal(scene.count,rt.store.size);
    const first=fingerprint(rt);ids.add(first);
    const buffer=rt.store.x;
    rt.load(scene,DEFAULT_SEED);
    assert.equal(fingerprint(rt),first);assert.equal(buffer,rt.store.x);
    if(scene.id==='mixed'){
      assert.equal(first,'1105f8f2');
      for(const [k,n] of [[CUBE,1000],[SAND,10000],[WATER,10000]])
        assert.equal(rt.store.kind.subarray(0,rt.store.size).filter(x=>x===k).length,n);
      rt.load(scene,0);assert.notEqual(first,fingerprint(rt));
      const x=rt.store.x[0];rt.store.reserve(rt.store.capacity+1);
      assert.equal(rt.store.x[0],x);
    }
  }
  assert.equal(ids.size,9);
});
test('identical clock schedule produces identical runs, including a restart',()=>{
  const run=()=>{
    let t=0;
    const runner=new Runner(new Runtime([],()=>t),{prepare(){},draw(){}},()=>t);
    runner.start(scenes,DEFAULT_SEED);
    for(let i=0;i<3000&&runner.running;i++){
      t=i*1000/60;
      if(i===50)runner.suspend();
      runner.update();
    }
    assert.equal(runner.results.length,9);assert.equal(runner.phase,'done');
    return runner.results.map(r=>{
      assert.equal(r.summary.physicsStepMs,null);assert.equal(r.summary.workerWaitMs,null);
      assert.equal(r.summary.contacts,null);assert.equal(r.summary.active,null);
      assert.equal(r.summary.steps,190);
      assert.ok(Math.abs(r.summary.fps-60)<1e-6);
      return [r.hash,r.summary.interval,r.summary.steps];
    });
  };
  assert.deepEqual(run(),run());
});
test('all intervals accounted for, optional modules, inputs ordered by tick',()=>{
  assert.deepEqual(distribution([10,1,3,2]),{mean:4,median:2.5,p95:10,p99:10,max:10});
  const commands=[];
  let time=0;
  const rt=new Runtime([{id:'input',step(){time+=.1},command(_,c,tick){commands.push([tick,c.action])}},
    {id:'detect',step(w){time+=.5;w.contacts=3}}],()=>time);
  rt.load(scenes.find(s=>s.id==='press'),0);
  rt.run(0,sample());
  const f=sample();rt.run(3200,f);
  assert.deepEqual(commands,[[125,'hold'],[126,'move'],[186,'release']]);
  assert.equal(f.steps,192);assert.equal(f.contacts,3);
  assert.ok(Math.abs(f.detect-96)<1e-6);
  Object.assign(f,{start:3200,workMs:117,drawMs:1});
  finish(f,3400);
  assert.equal(f.drawMs+f.tickMs+f.otherMs,f.interval);
  assert.ok(f.lagMs>=3183);
});
