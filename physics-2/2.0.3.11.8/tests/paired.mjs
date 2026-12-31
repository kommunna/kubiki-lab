// Isolated fall audit. Keep this out of the real-time render benchmark.
const modules=await Promise.all([7,8].map(async id=>{
  const base='../../2.0.3.11.'+id+'/';
  const {Runtime}=await import(base+'core/runtime.js'),{scenes}=await import(base+'bench/scenes.js');
  const rt=new Runtime();
  Object.assign(rt.world.solver,{gameMode:true,matterMode:true,legacy:false});
  rt.load(scenes.find(s=>s.id==='fall'),112005);
  return {id,rt,f:{},batch:[],detect:[],hits:0,requests:0};
}));
const [a,b]=modules;
let rows=0;
const columns=['i','j','x','y','ax','ay','bx','by','sep','n','t'];
for(let tick=0;tick<=480;tick++){
  for(let n=0;n<2;n++){
    const m=modules[(n+tick)%2];
    m.rt.run(tick*1000/60,m.f,tick);
    if(!tick)continue;
    m.batch.push(m.f.pairMs);m.detect.push(m.f.detect);
    m.hits+=m.f.warm;m.requests+=m.f.requests;
  }
  if(!tick)continue;
  const x=a.rt.world.solver.current,y=b.rt.world.solver.current;
  if(x.size!==y.size||x.hits!==y.hits||a.f.requests!==b.f.requests)throw Error('Different row counts at '+tick);
  for(const name of columns){
    const u=x[name],v=y[name];
    for(let k=0;k<x.size;k++)if(u[k]!==v[k])throw Error([tick,k,name,u[k],v[k]].join(' '));
  }
  rows+=x.size;
}
function stats(v){
  v.sort((x,y)=>x-y);
  return [v.reduce((sum,t)=>sum+t,0)/480,(v[239]+v[240])/2,v[455]];
}
for(const m of modules)console.log({version:m.id,requests:m.requests,rows,warm:m.hits,pairMs:stats(m.batch),detect:stats(m.detect)});
