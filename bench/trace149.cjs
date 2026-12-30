'use strict';
// Insert counters only in the separate diagnostic run. Durations are
// inclusive. Report total SAT time separately from the outer search.
module.exports=function trace(src){
 const inject=(head,body)=>{
  const at=src.indexOf(head);
  if(at<0)throw Error(head);
  src=src.slice(0,at+head.length)+body+src.slice(at+head.length)
 };
 const clock=(head,key)=>{
  const a=src.indexOf('\n'+head,head===' step(sim){'?src.indexOf('class PBDSand'):0),i=src.indexOf('\n',a+1);
  if(a<0||!src.slice(a,i).endsWith('{'))throw Error(head);
  const end=src.indexOf('\n'+head.match(/^ */)[0]+'}',i);
  if(end<0)throw Error(head);
  src=src.slice(0,i)+'const clock149=performance.now();try{'+src.slice(i,end)+
   '}finally{trace149.time("'+key+'",clock149)}'+src.slice(end)
 };
 for(const name of ['partition','approaching','promote','projectPressure','distributePressure','preparePositions','prepareVelocities','solveVelocity','integrate','search','wakeNearby','replace','rebuild','woodContact','divide','compound','contacts'])
  clock('function '+name+'(',name==='divide'?'fracture':name);
 for(const name of ['cutGeometry','divide','bisect'])clock(' function '+name+'(',name);
 for(const name of ['geometry(sim,solids','guard(sim)','assign(items,','flood()','transfer(a,budget)','bounds(sim,solids','step(sim){','flightSteps()','incomingSteps(g)','snapshot(){','update(hits,stamp)','transferHeat()'])
  clock(' '+name,name.startsWith('update')?'pairs':name.split('(')[0]);
 if(src.includes('function flush149(')){
  clock('function flush149(','packet');
  // Only the final partial packet lies outside the timed per-pair loop.
  src=src.replace('\n if(batch?.n)n=flush149(batch,det,n);\n out.length=n;',
   '\n if(batch?.n){const t=performance.now();n=flush149(batch,det,n);trace149.time("tailPacket",t)}\n out.length=n;');
  inject('function flush149(batch,det,n){','trace149.add("packedPairs",batch.n);');
  inject('this.expand149=true;', 'trace149.add("reroutes",1);');
  inject(' region149(sim){','trace149.add("regions",1);');
  inject('function shard149(a,b,det){','trace149.add("small",1);');
  inject('function islands149(z,count,left){','trace149.add("islands",1);');
 }
 inject('function advance(engine,bodies,links,event,stamp,grip,z){','trace149.slice(bodies,grip,z);');
 inject('function promote(z,first,engine){','trace149.add("promoted",z.queue.length-first);');
 inject('const steps=Math.max(this.flightSteps(),drive,g.refined&&g.touch?3:1);','trace149.reason(drive,incoming,g.refined&&g.touch?3:1);');
 inject('this.startSlices(n,null,0,0);','trace149.reason(1,1,1);');
 inject('this.localSteps=local;', 'trace149.local=local;');
 inject('steps=Math.max(steps,n);','trace149.flight=Math.max(trace149.flight,n);');
 inject('const x=a.parts.length,y=b.parts.length;','trace149.pair(a,b);const narrow149=performance.now();try{');
 const at=src.indexOf('trace149.pair(a,b)');const j=src.indexOf('\n  }\n }',at);
 if(j<0)throw Error('narrow');
 src=src.slice(0,j)+'}finally{trace149.time("narrow",narrow149)}'+src.slice(j);
 inject('sim.cutCells+=m.cells.size;','trace149.add("splits",1);');
 inject('geometry(sim,solids,occupancyOnly=false){','trace149.add(occupancyOnly?"lazy":"full",1);');
 return 'const trace149=globalThis.__K144.trace;\n'+src
}
