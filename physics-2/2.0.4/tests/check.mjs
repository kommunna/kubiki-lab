import {Runtime} from '../core/runtime.js';
import {scenes} from '../bench/scenes.js';
import {Runtime as Reference} from '../../2.0.3.11.9.1/core/runtime.js';
import assert from 'node:assert/strict';

const a=new Reference(),b=new Runtime();
Object.assign(a.world.solver,{gameMode:true,matterMode:true});
const scene={...scenes.find(s=>s.id==='dense'),commands:[]};
const f={},g={};
a.load(scene,112005);b.load(scene,112005);
const x=a.store.rigid,y=b.store.rigid;
for(let t=0;t<=52;t++){
  for(const rt of [a,b]){
    if(t===37)assert(rt.grip.pick(610,390));
    if(t>36&&t<=51)rt.grip.move(610+36*(t-36),390+11*(t-36),t*1000/60);
    if(t===52)rt.grip.release(t*1000/60);
    rt.run(t*1000/60,rt===a?f:g,t);
  }
  for(const key of ['x','y','vx','vy','angle','spin']){
    for(let i=0;i<1000;i++)if(x[key][i]!==y[key][i])
      throw Error([t,key,i,x[key][i],y[key][i]].join(' '));
  }
  assert.equal(a.contacts,b.contacts);
}
console.log('52 steps including first drag and release match');

// A removed support must wake the bodies it carried, even at full idle.
const tiny={id:'support',count:3,commands:[],build(s){
  s.add(1,1,100,590,10);
  s.add(1,1,100,570,10);
  s.add(1,1,300,590,10);
}};
b.load(tiny,112005);
const store=b.store,id=store.slots.id[y.slot[0]];
for(let t=0;t<=60;t++)b.run(t*1000/60,g,t);
assert.equal(y.active,0);
const before=y.y[1];
store.remove(id);
b.run(61*1000/60,g,61);
assert(y.y[1]>before);
assert.equal(y.sleep[0],1);
assert.equal(new Set(y.live.subarray(0,y.active)).size,y.active);
console.log('support loss and row compaction OK');
