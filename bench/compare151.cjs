'use strict';
// Each variant has its own engine, identifier sequence, seed and object pools.
// Alternate the first world after every block. Validation is outside all timers.
const {create}=require('./grains151.cjs'),{state,check}=require('./check151.cjs');
const [scene='fire',mode='pair',rev='0']=process.argv.slice(2);
const variants=mode==='four'?['150','1','2','12']:mode==='rest'?['150','123','1234','1236','151']:['150','151'];
const worlds=variants.map(k=>create(k==='150'?150:151,scene,false,k.length===3&&k.startsWith('15')?'':k));
const n=worlds[0].fire?(mode==='four'?2280:scene==='fire'?3480:2380):220;
const rows=variants.map(()=>[]),order=variants.map((_,k)=>k);
if(+rev)order.reverse();
function run(w,k,i){
 const r=w.advance(i);
 if(i>=1830||!w.fire)rows[k].push([i,r.ms,r.pbd,r.input,r.n,r.bodies,r.work,r.hold]);
}
for(let i=0;i<n;){
 const end=Math.min(n,i<1830?1830:i+15);
 for(const k of order)for(let t=i;t<end;t++)run(worlds[k],k,t);
 const a=state(worlds[0]);
 for(let k=1;k<worlds.length;k++)check(a,state(worlds[k]),end-1);
 i=end;
 if(i>1830)order.push(order.shift())
}
console.log(JSON.stringify({scene,mode,rev,variants,columns:['step','tick','pbd','input','grains','bodies','work','grab'],rows}))
