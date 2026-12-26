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

// Hold the acid brush in a single place near the floor. Local repulsion
// alone used to let the bottom layers collapse as more parcels arrived.
{
 const basin=new Sandbox(360,360,60),ds=basin.water.drops;
 const random=Math.random;
 try{
  Math.random=rand;
  for(let i=0;i<1200;i++){
   if(i%3===0)basin.lab.pour('acid',180,335,3);
   basin.tick()
  }
  const check=(length,depth)=>{
   assert.equal(ds.length,1200);
   assert.ok(ds.every(p=>p.fluid==='acid'&&p.activity===1200&&Number.isFinite(p.x+p.y+p.vx+p.vy)));
   const heights=ds.map(depth).sort((a,b)=>a-b);
   const target=ds.length*step*step*.89/length;
   // Ignore isolated spray and also check the middle of the pool.
   assert.ok(Math.abs(heights[Math.floor(.99*ds.length)]-target)<target*.12);
   assert.ok(Math.abs(heights[ds.length/2]-target/2)<target*.12)
  };
  for(let i=0;i<180;i++)basin.tick();
  check(basin.w,p=>basin.h-p.y);
  basin.gravity(9,90);
  for(let i=0;i<300;i++)basin.tick();
  check(basin.h,p=>p.x)
 }finally{Math.random=random}
}
console.log('OK: acid poured at one point holds its depth under vertical and sideways gravity')

// Pour the heaviest liquid last. After the stream settles, check the
// actual parcels, not just the colour of the overlapping surface layers.
{
 const scene=new Sandbox(720,480,60),water=scene.water;
 const layers=['water','ferro','honey'];
 const check=height=>{
  const means=layers.map(kind=>{
   const ps=water.drops.filter(p=>(p.fluid||'water')===kind);
   assert.equal(ps.length,600);
   return ps.reduce((total,p)=>total+height(p),0)/ps.length
  });
  assert.ok(means[0]>means[1]+18&&means[1]>means[2]+18,means.join(','))
 };
 for(let i=0;i<600;i++){
  water.stream(360,140,60,scene.engine.gravity,layers[Math.floor(i/200)]);
  scene.tick()
 }
 for(let i=0;i<420;i++)scene.tick();
 check(p=>scene.h-p.y);
 scene.gravity(9,90);
 for(let i=0;i<430;i++)scene.tick();
 check(p=>p.x)
}
{
 const scene=new Sandbox(300,300,60),water=scene.water;
 scene.gravity(0,0);
 for(const [fluid,y] of [['acid',140],['water',140+step]]){
  scene.lab.pour(fluid,150,y,1);
  Object.assign(water.drops.at(-1),{x:150,y,vx:0,vy:0})
 }
 for(let i=0;i<60;i++)scene.tick();
 assert.ok(Math.abs(water.drops[0].y-140)<.1,'no preferred direction in zero gravity');
 scene.gravity(9,0);
 scene.tick();
 assert.ok(water.drops[0].vy>water.drops[1].vy,'acid should sink relative to water')
}
console.log('OK: density layers, sideways gravity, preserved volume and zero-gravity suspension')
