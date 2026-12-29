'use strict';
// Additional paired experiments on the main JS thread. Time spent waiting
// for the scheduler and background workers is deliberately not included.
const fs=require('fs'),{engine,setup,controller,steer,seed,counts}=require('./variant.cjs');
const rows=[],matched=process.argv.includes('matched');
const cpu=()=>{const t=process.threadCpuUsage();return (t.user+t.system)*.001};
function snapshot(){
 const flags={},E=engine(144,flags),w=setup(E);
 for(let i=0;i<245;i++){if(i>=60&&i<80)w.flame(640,360,3,.18);w.tick()}
 const s=setup(E),ctrl=controller(s);
 for(let i=0;i<=2180;i++){
  if([1000,1220,1450,1550,1650,1768,1865,1970,2070,2180].includes(i)){
   for(let j=0;j<5;j++)for(const opt of j%2?[true,false]:[false,true]){
    flags.no3=!opt;
    const t=cpu(),a=performance.now(),data=s.snapshot(),wall=performance.now()-a,ms=cpu()-t;
    if(j)rows.push({name:'snapshot',opt,i,j,ms,wall,n:data.bodies.length})
   }
  }
  steer(s,i,ctrl);s.tick()
 }
}
function pbd(){
 const worlds=[false,true].map(opt=>{
  const E=engine(144,{no5:!opt,probe:text=>matched?text.replace("if(this.ashOnly&&b.isStatic&&b.label==='wood'","if(items[i].cinder&&b.isStatic&&b.label==='wood'"):text}),s=new E.Sandbox(1280,720,65);seed();s.gravity(9.81,0);
  for(let n=0;n<100;n++){
   const b=E.Shapes.create(s,'wood','rectangle',{x:16+54*(n%20),y:80+Math.floor(n/20)*50,w:48,h:23},{seed:349});E.RigidBodies.Body.setStatic(b,true)
  }
  for(let n=0;n<5;n++){
   const b=E.Shapes.create(s,'wood','rectangle',{x:333+101*n,y:610,w:98,h:19},{seed:349});E.RigidBodies.Body.setStatic(b,true)
  }
  for(let j=0;j<380;j++){
   const p=s.pbd.put(s,'ash',415+10*(j%20),350+10*Math.floor(j/20),.005*(j%7),.12);p.cinder=true
  }
  let contact=0;
  for(const key of ['bounds','ashCandidates']){
   const fn=s.pbd[key];
   s.pbd[key]=function(...p){const a=performance.now();try{return fn.apply(this,p)}finally{contact+=performance.now()-a}}
  }
  const old=s.pbd.step;
  s.pbd.step=function(...args){
   contact=0;const t=cpu(),a=performance.now();old.apply(this,args);const wall=performance.now()-a,ms=cpu()-t;
   if(i>=30)rows.push({name:'pbd',opt,i,ms,wall,contact,active:this.workCount,n:s.bodies.length,low:Math.max(...this.items.map(x=>x.y))})
  };
  return s
 });
 let i;
 for(i=0;i<240;i++)for(const j of (i%2?[0,1]:[1,0]))worlds[j].tick()
 const a=worlds[0].pbd.items,b=worlds[1].pbd.items;
 console.log('pbd',a.length,b.length,Math.max(...a.map((p,i)=>Math.hypot(p.x-b[i].x,p.y-b[i].y))));
}
pbd();if(!matched)snapshot();
fs.writeFileSync(__dirname+(matched?'/raw/matched.json':'/raw/cpu.json'),JSON.stringify(rows))
