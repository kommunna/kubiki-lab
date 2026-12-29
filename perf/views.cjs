'use strict';
// Each variant has its own canvas, plume and surface caches. All render
// the very same live objects. Advance once after the six permutations.
const {setup,engine,steer,controller,Canvas}=require('./variant.cjs'),fs=require('fs');
const v=+process.argv[2],diag=process.argv.includes('diag'),tag=v+(diag?'-diag':'')+'-views';
const names=['all','noLight','noScorch','noDecor','flat','cheap'],rows=[];
const now=()=>performance.now();
function make(mode){
 const E=engine(v,{diag,probe(src){
 const wrap=(key,label)=>{const find='function '+key+'(';if(!src.includes(find))throw Error(key);
  src=src.replace(find,'function '+key+'(...args){const start=performance.now();try{return _'+key+'(...args)}finally{globalThis.cost.'+label+'+=performance.now()-start}}\nfunction _'+key+'(')};
 if(mode===1||mode===5)src=src.replace(' firelight(c,particles,s,sim.t,sim);','');
 if(mode===2||mode===5)src=src.replace('function scorch(c,b,time=0,materialSpace=false,crowded=false){','$&return;');
 if(mode===3||mode===5)src=src.replace(' contactShade(c,sim);','').replace(' if(sim.ashFx?.length)drawCinders(c,sim);','').replace("  if(p.type==='flame')continue;\n  const f=p.life/p.total","  continue;\n  const f=p.life/p.total").replace('dist=h-y-s/2;if(dist','dist=h-y-s/2;continue;if(dist');
 if(mode===4||mode===5)src=src.replace('function shaped(c,b,t){',"$&if(b.label==='wood'){c.save();c.scale(b.art.s/18,b.art.s/18);c.fillStyle='#be7f45';c.fill(Shapes.outline(b.art.mesh),'evenodd');c.restore();return}");
 for(const k of ['shaped','scorch','firelight','surfacePaths','surfaceFace','stamped','contactShade','fireSources','thermalLayer','charcoal'])wrap(k,k);
 return src
 }});
 return {E,c:new Canvas(1280,720).getContext('2d')}
}
const list=names.map((k,j)=>make(j)),base=list[0].E,warm=setup(base);
for(let i=0;i<245;i++){if(i>=60&&i<80)warm.flame(640,360,3,.18);warm.tick()}
const s=setup(base),ctrl=controller(s);
for(let i=0;i<=1514;i++){
 steer(s,i,ctrl);s.tick();
 const at=[249,1050,1286,1496].find(a=>i>=a-6&&i<a+19);if(!at)continue;
 for(let j=0;j<6;j++){
  const mode=(j+i)%6,{E,c}=list[mode];
  const r=E.cost={i,at,mode:names[mode],n:s.bodies.length,shaped:0,scorch:0,firelight:0,surfacePaths:0,surfaceFace:0,stamped:0,contactShade:0,fireSources:0,thermalLayer:0,charcoal:0};
  const t=now();E.Art.draw(c,s);const a=now();c.getImageData(0,0,1,1);
  r.draw=now()-t;r.submit=a-t;
  if(i>=at)rows.push(r)
 }
 if(i===at+18){fs.writeFileSync(__dirname+'/raw/'+tag+'.json',JSON.stringify(rows));console.log(tag,i)}
}
