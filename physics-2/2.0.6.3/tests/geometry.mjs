import assert from 'node:assert/strict';
import {Runtime} from '../core/runtime.js';
import {POLYGON,BOX,DISC,CUBE} from '../core/store.js';
import {compile} from '../rigid/geometry.js';
import {shapes,combs} from '../bench/complex.js';
const eq=(a,b)=>assert(Math.abs(a-b)<1e-7,a+' != '+b);
const rt=new Runtime(),s=rt.store,b=s.rigid,d=rt.world.detector;
const out={points:[],add(i,j,nx,ny,x,y,gap){this.points.push({nx,ny,x,y,gap})}};
function query(i,j){
  out.points.length=0;d.out=out;
  d.pair(s,i,j,false);return out.points;
}
function pose(i,x,y,a=0){
  b.px[i]=b.x[i]=x;b.py[i]=b.y[i]=y;b.pa[i]=b.angle[i]=b.cached[i]=a;
  b.cos[i]=Math.cos(a);b.sin[i]=Math.sin(a);
}
const ring=compile([0,0,10,0,10,0,20,0,20,20,0,20,0,0],[[5,5,15,5,15,15,5,15]]);
eq(ring.cx,10);eq(ring.cy,10);eq(ring.area,300);eq(ring.inertia,250/3);
assert.equal(ring.points.length,8);
const oblique=compile([0,0,10,0,10,10,0,10],[[5,2,8,5,5,8,2,5]]);
eq(oblique.area,82);
let area=0;
for(const {part:p} of oblique.leaves)for(let i=0,j=p.length-2;i<p.length;j=i,i+=2)
  area+=(p[j]*p[i+1]-p[j+1]*p[i])/2;
eq(area,82);
rt.load(shapes,112005);
assert(!rt.grip.pick(190,531));
assert(rt.grip.pick(68,505));rt.grip.release();
pose(3,190,503);assert.equal(query(0,3).length,0);
pose(3,292,503);assert(query(0,3).some(c=>c.nx<-.99));
pose(4,585,510);assert.equal(query(1,4).length,0);
pose(5,1000,462);assert.equal(query(2,5).length,0);
const k=s.add(BOX,CUBE,0,0,5),i=b.size-1;
for(let y=418;y<=436;y+=.25){
  pose(i,55.25,y);
  const hits=query(0,i);
  assert(hits.length&&hits.every(c=>c.nx<-.99),'seam '+y+' '+JSON.stringify(hits));
  assert.equal(new Set(hits.map(c=>c.y.toFixed(5))).size,hits.length);
}
pose(i,190,402);
s.reshape(k,BOX,124,8);
assert(query(0,i).length>=2);
const g=s.polygon([-126,-10,125,-10,126,0,125,10,-125,10,-126,0]);
s.reshape(k,POLYGON,1,1,g);
assert.equal(s.shapes[g].leaves.length,1);assert(query(0,i).length);
rt.load(combs,112005);
assert.equal(s.shapes[1].leaves.length,299);
pose(0,600,319);pose(1,600,281,Math.PI);
const pruned=query(0,1).map(c=>JSON.stringify(c)).sort();
assert(pruned.length>=298);
out.points.length=0;d.patches.begin();
for(const a of s.shapes[1].leaves)for(const z of s.shapes[1].leaves)d.leaf(a,z);
d.patches.emit(out,0,1);
assert.deepEqual(out.points.map(c=>JSON.stringify(c)).sort(),pruned);
console.log('Complete BVH vs brute force',pruned.length);
import {Runtime as Old} from '../../2.0.6.2/core/runtime.js';
import {comb} from '../bench/complex.js';
for(const Engine of [Old,Runtime]){
  const world=new Engine(),f={};
  world.level=2;
  world.load({id:'tip',count:2,gravity:0,commands:[],build(s){
    const g=s.polygon(comb());
    s.add(POLYGON,CUBE,600,300+s.shapes[g].cy,1,1,g);
    s.add(BOX,CUBE,60,278,3);s.rigid.vx[1]=27000;
  }},112005);
  world.run(0,f);world.run(1000/60,f);
  const a=world.store.rigid,relative=a.x[1]-a.x[0];
  console.log(Engine===Old?'2.0.6.2':'2.0.6.3','thin tip, x',a.x[1],relative,f.casts);
  if(Engine===Runtime)assert(relative< -449,'through tooth');
  world.load({id:'arm',count:2,gravity:0,commands:[],build(s){
    const g=s.polygon([-120,-.6,120,-.6,120,.6,-120,.6]);
    s.add(POLYGON,CUBE,300,300,1,1,g);
    s.add(DISC,CUBE,400,300,2);
    s.rigid.angle[0]=-.38;s.rigid.spin[0]=48;
  }},112005);
  world.run(0,f);world.run(1000/60,f);
  console.log('Rotating 1.2 px arm',a.angle[0]);
  if(Engine===Runtime)assert(a.angle[0]<0&&a.angle[0]>-.38);
}
