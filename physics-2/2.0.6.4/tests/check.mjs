import {Runtime} from '../core/runtime.js';
import {Runtime as Reference} from '../../2.0.6.3/core/runtime.js';
import assert from 'node:assert/strict';

for(const Engine of [Reference,Runtime]){
  const rt=new Engine(),s=rt.store,b=s.rigid,f={};
  // Separate columns. Removing the foot must not wake the distant one.
  rt.load({id:'support',count:5,commands:[],build(s){
    for(let i=0;i<4;i++)s.add(1,1,100,590-i*20,10);
    s.add(1,1,300,590,10);
  }},112005);
  const id=s.slots.id[b.slot[0]];
  for(let t=0;t<=100;t++)rt.run(t*1000/60,f,t);
  assert.equal(b.active,0);
  const before=b.y[1];
  s.remove(id);
  assert.equal(b.active,3);
  rt.run(101*1000/60,f,101);
  assert(b.y[1]>before);
  assert.equal(b.sleep[0],1);
  assert.equal(new Set(b.live.subarray(0,b.active)).size,b.active);
  for(let t=102;t<=123;t++)rt.run(t*1000/60,f,t);
  assert(b.y[1]-before>18);
  console.log(Engine===Runtime?'2.0.6.4':'2.0.6.3','drop',b.y[1]-before);
}
