'use strict';
// Direct comparison on identical arguments, before any collisions can diverge.
const {create}=require('./grains151.cjs'),V=require('./variant.cjs');
const w=create(151,'fire',false,'12'),old=V.engine(150).Shapes.probe,orig=w.s.shapes.probe;
let i=0,queries=0;
w.s.shapes.probe=function(b,u,v,r,s){
 const v1=orig(b,u,v,r,s);
 if(s&&b.art.mesh.carbonCut){
  queries++;
  const v0=old(b,u,v,r,s);
  if(!!v0!==!!v1||v0?.depth!==v1?.depth||v0?.nx!==v1?.nx||v0?.ny!==v1?.ny)
   throw Error(JSON.stringify({i,body:b.id,u,v,r,s,v0,v1}))
 }
 return v1
};
for(;i<=2084;i++)w.advance(i);
console.log({queries})
