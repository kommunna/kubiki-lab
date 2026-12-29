'use strict';
// Each painter runs against the same physical state. No forced half rate
// when moving rapidly or when the other interpolation guards say no.
const {setup,engine,steer,controller,Canvas}=require('./variant.cjs'),fs=require('fs');
const variants=[['old',{no4:true}],['surface',{}],['half',{half:true}],['adaptive',{}]].map(([key,flags])=>{
 const E=engine(144,{...flags,probe:s=>s.replace('if(f.endpoint)f.ctx.putImageData(f.endpoint,0,0);','globalThis.interp++;$&')});
 return {E,key,c:new Canvas(1280,720).getContext('2d')}
});
const cpu=()=>{const t=process.threadCpuUsage();return (t.user+t.system)*.001};
const base=variants[1].E,warm=setup(base),rows=[];
for(let i=0;i<245;i++){if(i>=60&&i<80)warm.flame(640,360,3,.18);warm.tick()}
const s=setup(base),ctrl=controller(s);
for(let i=0;i<=1708;i++){
 steer(s,i,ctrl);s.tick();
 const at=[249,1050,1286,1496,1690].find(a=>i>=a-6&&i<a+19);if(!at)continue;
 for(let j=0;j<variants.length;j++){
  const {E,key,c}=variants[(i+j)%variants.length];E.interp=0;
  s.visualLevel=key==='adaptive'?1:0;c.reset();
  const start=cpu(),t=performance.now();E.Art.draw(c,s);const submit=cpu()-start;c.getImageData(0,0,1,1);
  const draw=performance.now()-t,ms=cpu()-start;
  if(i>=at)rows.push({i,at,key,draw,ms,submit,interp:E.interp,n:s.bodies.length})
 }
 if(i===at+18){fs.writeFileSync(__dirname+'/raw/ablate.json',JSON.stringify(rows));console.log(at)}
}
