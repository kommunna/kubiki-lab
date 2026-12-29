'use strict';
// node tools/bench-grip.cjs [runs] [stack 228 lock ...] > grip.csv
const scene=require('../tests/grip-scene.js'),reference=require('./reference.cjs');
const A=reference(129),B={Matter:reference(121).Matter},C={
 Sandbox:require('../physics'),RigidBodies:require('../bodies'),Contours:require('../contours'),Rigid:require('../rigid')
};
const runs=Number(process.argv[2]||3);
const names=process.argv.length>3?process.argv.slice(3):['flick','rush','burst','push','wood','stack','228','lock','2','start','50','100','200','300'];
const emit=row=>console.log(row.map(x=>typeof x==='number'?+x.toFixed(5):x).join(','));
let header=false;
for(const name of names){
 const variants=[['129',A],['Matter',B,.2],['130',C]];
 if(name==='stack'||name==='228')variants.push(['M01',B,.1],['K01',C,.1],['K02',C,.2]);
 for(let round=0;round<=runs;round++){
  for(const [id,api,setting] of variants){
   const t=scene(api,name,setting,true);
   const rows=[];
   try{
    for(let i=1;i<=t.end+60;i++){
     const v=t.run(i);
     if(!Object.values(v).every(Number.isFinite))throw Error([name,id,round,i]);
     if(!header){header=true;emit(['scene','engine','run','held',...Object.keys(v)])}
     if(round)rows.push([name,id,round,+(i<=t.end),...Object.values(v)])
    }
   }finally{t.dispose()}
   rows.forEach(emit)
  }
  variants.push(variants.shift())
 }
}
