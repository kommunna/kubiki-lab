// Node 24. Diagnostic replay of the same fall fixture, outside FPS timings.
// Measure two independent detectors on identical pre-solve body poses and
// candidate slots. Contacts.begin resets the old table's match flags for
// each replay. The actual solver uses the original, already emitted rows.
const root='../../2.0.3.11.';
const {Runtime}=await import(root+'7/core/runtime.js'),{scenes}=await import(root+'7/bench/scenes.js');
const rt=new Runtime(),w=rt.world;
Object.assign(w.solver,{gameMode:true,matterMode:true,legacy:false});rt.load(scenes.find(s=>s.id==='fall'),112005);
const jobs=await Promise.all([6,7].map(async id=>{
 const base=root+id+'/rigid/';
 const {ManifoldCache}=await import(base+'manifold.js'),{Detector}=await import(base+'collision.js'),{Contacts}=await import(base+'solver.js');
 const m=new ManifoldCache(),d=new Detector(),c=d.out=new Contacts();
 c.matter=true;
 const f={requests:0,saved:0,full:0,refresh:0,cacheSamples:0,cacheMs:0},elapsed=[],cpu=[];
 return {id,m,c,f,elapsed,cpu,go(b,old){
   c.begin(rt.store,old,w.plan);
   const ct=process.threadCpuUsage(),t=performance.now();
   d.corners?.begin(b.size);m.reserve(rt.index.pairs.high+1);
   for(let n=0;n<N;n+=4){
     d.passive=list[n+3];m.detect(d,rt.store,list[n],list[n+1],list[n+2],f);
   }
   elapsed.push(performance.now()-t);
   const now=process.threadCpuUsage(ct);cpu.push((now.user+now.system)/1000);
 }};
}));
const orig=w.cache.detect,position=w.matter.position;
let N=0,list=new Uint32Array(4096*4),ticks=0,bad=0,diff=0,peak=0,total=0;
w.cache.detect=function(d,s,i,j,k,f){
 if(N===list.length){const a=new Uint32Array(N*2);a.set(list);list=a}
 list[N++]=i;list[N++]=j;list[N++]=k;list[N++]=d.passive;
 return orig.call(this,d,s,i,j,k,f);
};
w.matter.position=function(b,c,r,f){
 const first=ticks++%2;
 jobs[first].go(b,c.old);jobs[1-first].go(b,c.old);
 N=0;
 const [x,y]=jobs.map(j=>j.c);
 if(x.size!==y.size)bad++;
 else for(let j=0;j<x.size;j++){
   total++;
   let delta=Math.max(Math.abs(x.sep[j]-y.sep[j]),Math.abs(x.x[j]-y.x[j]),Math.abs(x.y[j]-y.y[j]),Math.abs(x.ax[j]-y.ax[j]),Math.abs(x.ay[j]-y.ay[j]));
   if(x.i[j]!==y.i[j]||x.j[j]!==y.j[j]||delta>1e-8)diff++;
   peak=Math.max(peak,delta);
 }
 return position.call(this,b,c,r,f);
};
for(let i=0;i<=480;i++)rt.run(i*1000/60,{},i);
for(const j of jobs){
 const stats=a=>{
   a.sort((x,y)=>x-y);
   return {mean:a.reduce((x,y)=>x+y,0)/a.length,median:(a[239]+a[240])/2,p95:a[455]};
 };
 console.log(j.id,j.f.requests,j.f.saved,stats(j.elapsed),stats(j.cpu));
}
console.log({ticks,total,bad,diff,peak});
if(ticks!==480||bad||diff)throw Error('Различие контактной геометрии');
