'use strict';
// Exercise the production grid without relying on a particular tool pose.
const assert=require('node:assert/strict'),S=require('../physics.js');
const sim=new S(1280,720,60),q=sim.pbd;
q.put(sim,'sand2',200,200);q.overload=true;sim.tick();
const Flow=q.flow.constructor,unreachable=0x3fffffff;
let state=237,checks=0;
function rnd(n){state=(Math.imul(state,1664525)+1013904223)>>>0;return Math.floor(state*n/4294967296)}
function grid(a,w,h){
 a.prepare({w,h,size:60},w*h/20|0);
 a.free.fill(0);a.links.fill(0);a.blade=false;
 return a
}
// Independent search from every vacant site over reversed directed links.
function reference(a){
 const {W,free,links,owner}=a,dist=new Int32Array(free.length),todo=[];
 dist.fill(unreachable);
 for(let k=0;k<free.length;k++)if(free[k]&&!owner[k]){dist[k]=0;todo.push(k)}
 const delta=[1,-1,W,-W];
 for(let i=0;i<todo.length;i++){
  const k=todo[i];
  for(let d=0;d<4;d++){
   const j=k-delta[d];
   if((links[j]&(1<<d))&&dist[j]===unreachable){dist[j]=dist[k]+1;todo.push(j)}
  }
 }
 return dist
}
function verify(a,refresh=true){
 a.dist.fill(862); // simulate routing costs left by the last transfer
 a.distances(refresh);
 assert.deepEqual(a.dist,reference(a));
 assert.deepEqual(a.field,a.dist);
 checks++
}
{
 const a=grid(new Flow(),256,96),row=4*a.W;
 for(let i=1;i<=35;i++){
  a.free[row+i]=1;
  if(i<35){a.owner[row+i]=i;a.links[row+i]=1}
 }
 verify(a,false);
 assert.equal(a.dist[row+1],34);
 a.links[row+17]=0;
 a.changed(row+17);a.changed(row+17);
 assert.equal(a.dirty,1);verify(a);
 assert.equal(a.dist[row+1],unreachable);assert.equal(a.dist[row+18],17);
 a.owner[row+35]=35;a.changed(row+35);
 verify(a);assert.equal(a.dist[row+18],unreachable)
}
{
 // One outlet serves the entire bed. Closing it must trigger a full search.
 const a=grid(new Flow(),180,140);
 a.geometry(sim,[]);
 for(let i=0;i<a.free.length;i++)a.owner[i]=a.free[i];
 const k=a.W+1;a.owner[k]=0;
 verify(a,false);
 let full=0;
 a.flood=function(){full++;Flow.prototype.flood.call(this)};
 a.owner[k]=1;a.changed(k);verify(a);
 assert.equal(full,1);assert.ok(a.dist.every(v=>v===unreachable))
}
let a=new Flow();
for(let run=0;run<80;run++){
 grid(a,run%2?480:95,run%2?390:101);
 const {W,H,free,links,owner}=a,open=[];
 for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){
  const k=y*W+x;
  if(!rnd(7))continue;
  free[k]=1;owner[k]=rnd(17)?k:0;open.push(k)
 }
 for(const k of open)for(let d=0;d<4;d++){
  if(free[k+a.offset[d]]&&rnd(6))links[k]|=1<<d
 }
 verify(a,false);
 for(let batch=0;batch<24;batch++){
  for(let j=0;j<20;j++){
   const k=open[rnd(open.length)];
   if(!owner[k])owner[k]=k;
   else links[k]&=~(1<<rnd(4));
   a.changed(k)
  }
  verify(a)
 }
}
// Compare the fast search with the JS implementation. Include tied costs,
// byte wrap, timeouts, dead ends, stale routes and repeated reservations.
const b=grid(new Flow(),560,400);a=grid(new Flow(),560,400);
assert.ok(a.fast);b.fast=null;
a.geometry(sim,[]);b.geometry(sim,[]);
const N=a.free.length,extra=N;
for(let k=0;k<N;k++)if(a.free[k]){
 const owned=rnd(13),traffic=rnd(4)?rnd(6):255;
 for(const t of [a,b]){
  if(owned){t.owner[k]=k+1;t.at[k]=k}
  t.load[k]=traffic
 }
}
for(let round=0;round<24;round++){
 a.distances(round>0);b.distances();
 assert.deepEqual(a.dist,b.dist);
 a.cost.fill(0);b.cost.fill(0);
 let budget=12000;
 for(let i=0;i<48;i++){
  let k;
  do{k=rnd(N)}while(!a.owner[k]);
  const id=extra+48*round+i;
  a.at[id]=b.at[id]=k;
  const left=i?budget:1;
  const rem=a.transfer(id,left);
  assert.equal(rem,b.transfer(id,left));
  if(!i){assert.equal(rem,a.dist[k]===unreachable?1:-1);continue}
  if(rem<1)break;
  budget=rem
 }
 for(const name of ['at','dist','owner','moved','cost','load','dx','dy'])assert.deepEqual(a[name],b[name],name);
 assert.equal(a.count,b.count);assert.equal(a.transfers,b.transfers)
}
assert.ok(a.count>100);
console.log('OK:',checks,'pressure fields,',a.count,'JS/Wasm transfers, directed gates, resize and sealed bed');

// Optional v83 comparison of the horizontal shortcut with the full grid.
if(process.argv[2]){
 const Base=require(require('node:path').resolve(process.argv[2])),s=new Base(1280,720,60);
 s.pbd.put(s,'sand2',200,200);s.pbd.overload=true;s.tick();
 const previous=s.pbd.flow,current=new Flow();
 state=372;
 const rand=()=>rnd(4294967296)/4294967296;
 for(let f=0;f<400;f++){
  const w=30+rand()*920,h=10+rand()*560,size=10+rand()*140;
  const tool={angle:f%6?0:-Math.PI/2,position:{x:w*rand(),y:h*rand()},art:{width:1+5*rand(),height:.5,s:size}};
  if(tool.angle)[tool.art.width,tool.art.height]=[tool.art.height,tool.art.width];
  const prev={x:w*rand(),y:h*rand()};
  const test={size,w,h,grab:{parts:[{b:tool}]},barriers:{list:f%3?[tool]:[],old:new Map([[tool,prev]])}};
  for(const flow of [previous,current])flow.prepare(test,1);
  for(let i=0;i<current.free.length;i++){
   previous.free[i]=current.free[i]=rand()<.6?1:0;
   previous.links[i]=current.links[i]=rnd(16)
  }
  for(const flow of [previous,current])flow.guard(test);
  for(const key of ['mouth','links'])assert.deepEqual(previous[key],current[key],'case '+f+' '+key)
 }
 console.log('OK: 400 pressure gate maps with obstacles, resizing and rotated tools')
}
