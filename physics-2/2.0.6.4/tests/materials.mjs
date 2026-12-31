import assert from 'node:assert/strict';
import {Runtime} from '../core/runtime.js';
import {Store,BOX,POLYGON,CUBE,WOOD,IRON} from '../core/store.js';
import {Store as Previous} from '../../2.0.6.3/core/store.js';
import {iron} from '../bench/materials.js';
import {totals} from './split.js';
import {contains} from '../rigid/contour.js';
import {overlap} from './compare.js';
const rt=new Runtime(),f={},s=rt.store,b=s.rigid,d=rt.world.materials,hand=rt.grip;
rt.level=2;
function boot(scene){
  rt.load({commands:[],gravity:0,...scene},112005);
  rt.run(0,f);
}
function advance(count){
  let ms=0,flex=0,geo=0,peak=0;
  for(let n=0;n<count;n++){
    const t=rt.clock.tick+1;
    rt.run(t*1000/60,f,t);
    ms+=f.tickMs;flex+=f.flexMs;geo+=f.geometryMs;peak=Math.max(peak,f.tickMs);
  }
  return {avg:ms/count,peak,flex,geo};
}
function close(a,b){assert(Math.abs(a-b)<Math.max(1,Math.abs(a),Math.abs(b))*1e-7,a+' != '+b)}
// Motion inherited across both cuts. Sample the transaction, not the
// dissipative solver step preceding or following it.
boot({count:1,build(s){s.add(BOX,WOOD,300,220,68,22);b.spin[0]=1.4}});
const split=d.split.bind(d);
d.split=i=>{
  const before=totals(s),row=hand.row();
  const x=b.x[row]+b.cos[row]*hand.u-b.sin[row]*hand.v,y=b.y[row]+b.sin[row]*hand.u+b.cos[row]*hand.v;
  split(i);
  const t=totals(s);
  for(const key in t)close(t[key],before[key]);
  close(x,b.x[row]+b.cos[row]*hand.u-b.sin[row]*hand.v);
  close(y,b.y[row]+b.sin[row]*hand.u+b.cos[row]*hand.v);
  assert(contains(s.shapes[b.geometry[row]].points,hand.u,hand.v));
};
assert(hand.pick(262,213));
for(let k=0;k<2;k++){
  const i=hand.row();d.strike(i,hand.u,hand.v,2000);advance(1);assert.equal(b.size,k+2);
  if(!k)assert(overlap(s).max<1e-6);
}
console.log('two generations, mass, momentum, energy, anchor',b.size,totals(s).mass);
d.split=split;
boot({count:2,build(s){
  s.add(BOX,WOOD,100,170,7,7);
  s.add(BOX,CUBE,300,170,1.2,70);
  b.vx[0]=24500;
}});
advance(1);
console.log('CCD',f.ccdHits,f.created,b.x[0],b.x[1]);
assert(f.ccdHits>0&&f.created&&b.x[0]<b.x[1]);
boot(iron);advance(15);
const mass=totals(s).mass;
assert(hand.pick(b.x[2],b.y[2]));
const start=performance.now();
for(let k=1;k<=20;k++){hand.move(600,384+4*k);advance(1)}
const press=performance.now()-start;
hand.release();
const rest=advance(45),first=b.geometry[2],rev=b.revision[2];
assert(first&&b.halfY[2]>18);
const after=b.halfY[2];
advance(5);
assert.equal(b.revision[2],rev);
console.log('metal',press/20,rest,after,d.moving.size,overlap(s));
d.strike(2,0,0,1460);
advance(1);assert.notEqual(b.revision[2],rev);close(totals(s).mass,mass);
console.log('second change',b.halfY[2],s.shapeCount);
for(const Impl of [Previous,Store]){
  const m=new Impl(),id=m.add(BOX,IRON,90,120,40);
  for(let k=0;k<1000;k++){
    const shape=m.polygon([0,0,90,0,88,10+(k%13),0,12]);
    m.reshape(id,POLYGON,1,1,shape);
  }
  const slots=m.shapes.length;
  m.remove(id);
  console.log(Impl===Store?'2.0.6.4':'2.0.6.3','slots',slots-1,'retained',m.shapes.filter(Boolean).length,'geometryBytes',m.geometryBytes);
  if(Impl===Store){
    assert.equal(m.geometryBytes,0);assert(slots<=3);
    const g=m.polygon([0,0,12,0,12,10,0,10]);
    const a=m.add(POLYGON,WOOD,100,100,1,1,g),z=m.add(POLYGON,WOOD,150,100,1,1,g);
    m.remove(a);assert.equal(m.shapes[g].owners,1);m.remove(z);assert.equal(m.geometryBytes,0);
  }
}
