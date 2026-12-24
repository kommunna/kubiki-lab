'use strict';
const assert=require('node:assert/strict');
const Sandbox=require('../physics.js');
const Flip=require('../flip.js');

// A compressing flow inside a square patch with free surfaces. At four
// particles per cell the density correction is inactive.
const grid=new Flip(),particles=[];
grid.prepare({w:430,h:430},10);
for(let j=5;j<15;j++)for(let i=5;i<15;i++){
 for(const a of [.25,.75])for(const b of [.25,.75]){
  particles.push({x:(i+a)*grid.dx,y:(j+b)*grid.dy,vx:10-i-a,vy:10-j-b})
 }
}
grid.deposit(particles);
const divergence=()=>{
 let total=0;
 for(let j=6;j<=15;j++)for(let i=6;i<=15;i++){
  const k=j*grid.stride+i;
  total+=Math.abs(grid.u[k+1]-grid.u[k]+grid.v[k+grid.stride]-grid.v[k])
 }
 return total
};
const initial=divergence();
grid.project(10);
assert.ok(initial>100&&divergence()<initial*.15);
assert.equal(grid.count,100);

// Drop an iron slab into a settled pool. Use a fixed stagger to avoid
// relying on a particular random placement or a particular splash frame.
const w=780,h=490,s=60,sim=new Sandbox(w,h,s),water=sim.water;
const rows=22,step=s*.135,cols=Math.floor(w/step);
let seed=3;
const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
 water.pour(20,20,s,1);
 Object.assign(water.drops.at(-1),{x:step*(i+.48+rand()*.04),y:h-step*(.5+j*.91+rand()*.04),vx:0,vy:0})
}
function level(){
 const tops=Array(26).fill(h);
 for(const p of water.drops){
  const k=Math.floor(p.x/30);
  tops[k]=Math.min(tops[k],p.y)
 }
 return tops.reduce((a,b)=>a+b)/tops.length
}
for(let t=0;t<190;t++)sim.tick();
const surface=level();
const slab=sim.shapes.create(sim,'iron','rectangle',{x:315,y:20,w:150,h:90});
let left=false,right=false,spray=false;
for(let t=0;t<360;t++){
 sim.tick();
 if(t>100)continue;
 let a=0,b=0,c=0;
 for(const p of water.drops){
  if(p.y<surface-step*2&&p.x<200&&p.vx<-.4)a++;
  if(p.y<surface-step*2&&p.x>w-200&&p.vx>.4)b++;
  if(p.y<surface-1.6*s&&p.vy<-2)c++
 }
 left||=a>=5;right||=b>=5;spray||=c>=2
}
assert.ok(left&&right,'waves should travel away from both sides');
assert.ok(spray,'impact should launch drops above the pool');
assert.equal(water.drops.length,rows*cols);
const rise=surface-level(),expected=150*90/w;
assert.ok(Math.abs(rise-expected)<step,'displaced volume should raise the level');
const settled=level();
assert.ok(water.drops.every(p=>Number.isFinite(p.vx+p.vy)&&p.y>=settled-step*2&&
 !sim.shapes.contains(slab,p.x-slab.position.x,p.y-slab.position.y)));
console.log('OK: projection, displacement, two waves, spray, settling and water conservation');
