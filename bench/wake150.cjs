'use strict';
// The instrumented run counts candidate visits and every real wake in order.
// Timed samples use another, uninstrumented engine and exclude setup.
const V=require('./variant.cjs'),dense=require('./dense149.cjs'),assert=require('node:assert/strict');
function run(v,n,profile,settled){
 const trace={count:0};
 function probe(src){
  const at=v===149?src.indexOf('  const stack=new Set(parts.map'):src.indexOf('// Start wake grid');
  const key=v===149?'for(const other of this.bodies){':'function consider(a,other){';
  const p=src.indexOf(key,at)+key.length;
  assert(at>0&&p>at);
  return src.slice(0,p)+'globalThis.__K144.trace.count++;'+src.slice(p)
 }
 const E=V.engine(v,{trace,probe:profile?probe:null}),{s}=dense(V,E,n);
 if(settled)for(let i=0;i<90;i++)s.tick();
 const sleep=E.Contacts.Sleeping,order=[],ids=new Map(s.bodies.map((b,i)=>[b,i]));
 if(profile){
  const set=sleep.set;
  sleep.set=function(b,value){
   if(!value&&b.isSleeping)order.push(ids.get(b));
   return set.call(this,b,value)
  }
 }
 const cols=Math.round(Math.sqrt(n*1.25)),body=s.bodies[Math.floor(Math.ceil(n/cols)*.42)*cols+1],at={...body.position};
 const initial=s.bodies.map(b=>!settled||b.isSleeping),times=[];
 for(let i=0;i<(profile?1:27);i++){
  for(let j=0;j<s.bodies.length;j++)sleep.set(s.bodies[j],initial[j]);
  const start=performance.now();s.hold(body,at,[body],0);const ms=performance.now()-start;
  if(i>=7)times.push(ms);
  s.release()
 }
 return {order,checked:trace.count,times}
}
for(const settled of [false,true])for(const n of [8,500,1000]){
 const a=run(149,n,true,settled),d=run(150,n,true,settled);
 assert.deepEqual(d.order,a.order);
 const r={n,settled,woken:a.order.length,A:a.checked,D:d.checked};
 for(const v of +process.argv[2]===1?[150,149]:[149,150])r[v]=run(v,n,false,settled).times;
 console.log(JSON.stringify(r))
}
