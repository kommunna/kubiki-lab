'use strict';
// Deliberately aggressive variant, never linked by the game. Compare the
// limited first wave plus v148 promotion against the full pressure chain.
const V=require('./variant.cjs'),dense=require('./dense149.cjs');
const signature=s=>require('node:crypto').createHash('sha256').update(V.state148(s)).digest('hex');
function run(truncate,base){
 const E=V.engine(149,{probe:src=>truncate?src.replace('z.roots=count;', 'if(grip&&driveSteps>1)z.buffered=true;z.roots=count;'):src});
 const {s,input}=dense(V,E);
 const hashes=[],poses=[],timings=[];
 let first=null;
 for(let i=0;i<200;i++){
  input(i);const t=performance.now();s.tick();
  if(i>=90&&i<167)timings.push(performance.now()-t);
  const h=signature(s);hashes.push(h);
  const coords=s.bodies.map(b=>[b.position.x,b.position.y,b.angle,b.velocity.x,b.velocity.y,b.angularVelocity]);
  if(!base)poses.push(coords);
  if(base&&!first&&h!==base.hashes[i]){
   const k=coords.findIndex((a,k)=>a.some((x,j)=>x!==base.poses[i][k]?.[j]));
   first={step:i,bodies:s.bodies.length,index:k,normal:base.poses[i][k],limited:coords[k]}
  }
 }
 timings.sort((a,b)=>a-b);
 console.log(JSON.stringify({truncate,first,end:s.bodies.length,median:timings[38],p95:timings[73]}));
 return {hashes,poses}
}
run(true,run(false));
