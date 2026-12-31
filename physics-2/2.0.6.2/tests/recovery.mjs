import {Runtime as Reference} from '../../2.0.6.1/core/runtime.js';
import {Runtime} from '../core/runtime.js';
import {BOX,DISC,IRON} from '../core/store.js';
import assert from 'node:assert/strict';

for(const Engine of [Reference,Runtime]){
  for(const power of [340,410]){
    const rt=new Engine(),s=rt.store,b=s.rigid,f={};
    rt.load({count:2,gravity:0,commands:[],build(s){
      s.add(BOX,IRON,300,120,12);s.add(DISC,IRON,800,120,12);
    }},112005);
    const before=[b.ii[0],b.ii[1],b.im[0],b.im[1]];
    rt.run(0,f);
    for(let i=0;i<2;i++)rt.world.materials.strike(i,0,-12,power);
    let peak=0;
    for(let t=1;t<=24;t++){
      rt.run(t*1000/60,f,t);
      peak=Math.max(peak,s.shapeCount);
    }
    console.log(Engine===Runtime?'2.0.6.2':'2.0.6.1',power,peak,b.shape[0],b.shape[1],s.shapeCount);
    if(Engine===Runtime){
      if(power===340)assert.equal(peak,0);
      if(power===410)assert(peak>0);
      assert.equal(s.shapeCount,0);
      assert.deepEqual([b.shape[0],b.shape[1]],[BOX,DISC]);
      assert.deepEqual([b.ii[0],b.ii[1],b.im[0],b.im[1]],before);
      assert.equal(rt.world.materials.moving.size,0);
    }
  }
}
