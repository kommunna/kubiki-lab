'use strict';
// Each treatment starts with exactly the same settled bed for each seed.
const S=require('../physics'),{Body}=require('../vendor/matter.min'),Scene=require('../tests/slide');
for(const kind of process.argv.length>2?process.argv.slice(2):['ball','cube','iron']){
 const options={ball:kind==='ball',material:kind==='ball'?'wood':kind,
  angle:kind==='ball'?14:kind==='iron'?0:25,drop:kind==='iron'?65:3};
 for(const seed of [52,21,73])for(const moisture of [0,.1,.2,.3,.6,1]){
  const t=new Scene(S,Body,{...options,moisture,seed});
  while(t.warm()){}
  for(let f=0;f<720;f++)t.step();
  console.log(kind,seed,Math.round(moisture*100),...[t.travel,t.maxDepth,t.spin*180/Math.PI].map(v=>v.toFixed(2)),t.last,t.b.isSleeping)
 }
}
