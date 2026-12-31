const fs=require('fs');
// Diagnostic copy of the archived build. Only the editor's spawn guard
// is removed for the 1,000-body fixture. No repository files are changed.
const path=require('node:path');
const src=fs.readFileSync(path.resolve(__dirname,'../../../versions/v127/index.html'),'utf8');
const parts=Array.from(src.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
const code=parts.slice(0,parts.findIndex(x=>x.includes('class Sandbox'))+1).join('\n;\n');
for(const id of ['dense','press','flick']){
 let z=112005;Math.random=()=>((z=Math.imul(z,1664525)+1013904223>>>0)/4294967296);
 const E={};new Function('globalThis','require','module','exports','define',id==='dense'?code.replace('this.bodies.length>=300||kind','kind'):code).call(E,E);
 const d=id==='dense',p=id==='press',n=d?1000:p?300:50;
 const s=new E.Sandbox(1200,600,d?20:p?60:40),b=[];
 function shape(x,y,circle=false){
  const a=s.add('cube',x,y),j=b.length;
  s.engine.world.remove(a);
  const api=E.RigidBodies.Bodies;
  const r=circle?api.circle(x,y,6.5,{label:'cube'}):api.rectangle(x,y,40,40,{label:'cube'});
  r.art=a.art;s.engine.world.add(r);s.bodies[j]=r;b.push(r);
 }
 if(d)for(let i=0;i<n;i++)b.push(s.add('cube',110+i%50*20,590-Math.floor(i/50)*20));
 else if(p){
  for(let i=0;i<299;i++)shape(885+i%23*14,593-Math.floor(i/23)*14,true);
  b.push(s.add('cube',822,570));
 }else{
  s.engine.gravity.y=1;
  for(let i=0;i<n;i++)shape(645+i%10*40,420+Math.floor(i/10)*40)
 }
 const k=d?525:p?299:40,a=b[k],length=d?60:p?10:9;
 for(let i=0;i<(d?60:p?125:185);i++)s.tick();
 const start={...a.position};
 s.hold(a,start,[a],0);
 let lag=0,max=0,crossed=0,last=b.map(u=>({...u.position})),after=0,base=0;
 for(let i=1;i<=length+(d?30:p?22:15);i++){
   const x=start.x+(d?240:p?1170-start.x:450)*Math.min(i/length,1),y=start.y+(!p&&!d?-5*Math.min(i/length,1):0);
   if(i<=length)s.move({x,y},i*1000/60);
   if(!p&&!d&&i===length+1)s.release(length*1000/60);
   s.tick();
   for(let j=0;j<n;j++){
    if(j===k)continue;
    const dx=last[k].x-last[j].x,u=a.position.x-b[j].position.x;
    if(dx<0&&u>=0&&Math.abs((last[k].y-last[j].y)*u/(u-dx)-(a.position.y-b[j].position.y)*dx/(u-dx))<(d?10:p?6.5:20))crossed++;
   }
   last=b.map(u=>({...u.position}));
   if(i<=length){const l=Math.hypot(a.position.x-x,a.position.y-y);lag+=l;max=Math.max(max,l);base=a.position.x-start.x}
   after=a.position.x-start.x;
 }
 console.log({id,n:s.bodies.length,start,base,after,lag:lag/length,max,crossed})
}
