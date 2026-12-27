'use strict';
const assert=require('node:assert/strict');
const S=require('../physics'),{Body}=require('../vendor/matter.min'),Scene=require('./slide');
const run=(s,n)=>{for(let f=0;f<n;f++)s.tick()};
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+' != '+y);
const original=Math.random;
let seed=23;
Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
{
 const s=new S(640,480,60),q=s.pbd;s.gravity(0,0);
 const a=q.put(s,'sand',200,240,0,0,.7),b=q.put(s,'sand',206,240),far=q.put(s,'sand',300,240);
 q.wick(s);
 assert.ok(b.moisture>0&&a.moisture<.7&&!far.moisture);
 near(a.moisture+b.moisture,.7);
 assert.equal(a.wetUntil,b.wetUntil);
 assert.ok(a.loadFactor>1&&a.bond>0);
 const ash=q.put(s,'ash',194,240);
 q.wick(s);assert.ok(!ash.moisture);
 s.t+=121;q.wick(s);
 assert.ok(!q.wet&&!a.moisture&&!b.moisture&&!b.bond)
}
{
 const s=new S(640,480,60),q=s.pbd;s.gravity(0,0);
 const p=q.put(s,'sand',200,240,0,0,.7);
 q.nextWick=s.t+.25;
 s.water.pour(203,240,60,1);
 s.tick();
 const d=s.water.drops[0];
 assert.ok(d&&d.remaining>0&&d.remaining<1);
 near(p.moisture,1);near(d.remaining+p.moisture,1.7);
 const state=s.snapshot();
 s.paused=true;run(s,10);near(p.moisture,1);s.paused=false;
 s.clear();s.restore(state);
 assert.equal(q.items.length,1);near(q.items[0].moisture,1);near(s.water.drops[0].remaining,.7);
 const t=s.t;
 s.water.clear();run(s,20);assert.ok(q.items[0].moisture<1&&q.items[0].wetUntil>t+110);
 const before=q.items[0].moisture;
 s.flame(q.items[0].x,q.items[0].y,15);run(s,4);assert.ok(q.items[0].moisture<before-.02)
}
{
 const s=new S(640,480,60),q=s.pbd;
 s.add('sand',200,160,0,0,{moisture:.6});s.add('powder',200,120);s.add('sand2',200,60);
 run(s,230);
 assert.equal(q.items.length,45);
 assert.equal(q.items.filter(p=>p.kind==='powder'&&!p.moisture).length,15);
 assert.ok(q.items.every(p=>Number.isFinite(p.x+p.y+p.vx+p.vy)&&p.y>350));
 assert.ok(q.items.some(p=>p.moisture>0));
 s.clear();s.add('sand',200,160);
 q.bindPairs=()=>assert.fail('dry path used wet contacts');
 q.wick=()=>assert.fail('dry path invoked wicking');
 run(s,60)
}
Math.random=original;
function test(kind,moisture){
 const t=new Scene(S,Body,{material:kind==='ball'?'wood':kind,ball:kind==='ball',
  angle:kind==='ball'?14:kind==='iron'?0:25,drop:kind==='iron'?65:3,moisture});
 while(t.warm()){}
 for(let f=0;f<720;f++)t.step();
 return t
}
const dry=test('iron',0),damp=test('iron',.2),full=test('iron',1);
assert.ok(damp.maxDepth+4<dry.maxDepth&&full.maxDepth>dry.maxDepth+4);
const ball=test('ball',.3);
assert.ok(ball.b.isSleeping&&ball.travel>10&&ball.travel<150&&test('ball',0).travel>350);
assert.ok(test('cube',.6).travel<20&&test('cube',0).travel>350);
console.log('OK: local water balance, evaporation, undo, mixed bed, dry path, penetration, rolling and sliding');
