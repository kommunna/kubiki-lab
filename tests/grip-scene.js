'use strict';
// The same script drives the interactive comparison and the command-line run.
// Time a whole input + tick, with optional instrumentation outside game code.
function gripScene(api,name,stiffness,trace=false){
 const flick=name==='flick',rush=name==='rush',burst=name==='burst',fast=flick||rush||burst;
 const push=name==='push',wood=name==='wood';
 const M=api.Matter,stack=fast||push||name==='stack',lock=name==='lock',start=wood||name==='start';
 const n=stack?50:lock?6:start?9:+name;
 const size=stack?40:60,cols=stack?10:n===228?19:n===300?20:Math.min(n,10*(n>100?2:1));
 const w=stack?800:lock?900:start?1365:1500,h=stack?600:start?805:n===300?1000:800;
 const s=M?null:new api.Sandbox(w,h,size);
 const e=M?M.Engine.create():s.engine,Body=M?M.Body:api.RigidBodies.Body;
 const blocks=[],walls=[],add=b=>M?M.Composite.add(e.world,b):e.world.add(b);
 const box=(...args)=>(M||api.RigidBodies).Bodies.rectangle(...args);
 const gravity=stack?1:lock?0:start?.981:.9;
 e.gravity.y=gravity;
 if(stack&&s){
  for(const a of s.walls)e.world.remove(a);
  s.walls.length=0
 }
 const layout=[[-1.95,0,'cube'],[-.93,0,'wood'],[.09,0,'cube'],[1.11,0,'wood'],[2.13,0,'cube'],
  [-.65,1.05,'glass'],[.4,1.06,'wood'],[.02,2.25,'cube'],[2.67,1.92,'cube']];
 for(let i=0;i<n;i++){
  const col=i%cols,row=Math.floor(i/cols);
  const x=stack?220+40*col:lock?90+i*60:start?w*.54+60*layout[i][0]:300+60*col;
  const y=stack?400.75+40*row:lock?300:start?h-30-60*layout[i][1]:770-60*row+(h-800);
  const kind=start?layout[i][2]:'cube',angle=start&&layout[i][1]>1.8?-.21:0;
  let a;
  if(s){
   a=s.add(kind,x,y,0,angle,{seed:12});
   if(stack){
    // Use the example's sharp rectangles and surface parameters on all three.
    e.world.remove(a);
    const square=box(x,y,40,40,{label:'cube'});
    square.art=a.art;add(square);s.bodies[i]=a=square
   }
  }else{
   const radius=size*(kind==='glass'?.09:.196);
   a=box(x,y,size,size,stack?{}:{chamfer:{radius,quality:4},angle,
    density:kind==='wood'?.0007:kind==='glass'?.00085:.001,
    friction:.51,frictionStatic:.8,restitution:.18,frictionAir:.012});
   add(a)
  }
  if(lock&&i===5)Body.setStatic(a,true);
  blocks.push(a)
 }
 if(stack||M){
  const bounds=stack?[[400,0,800,50],[800,300,50,600],[0,300,50,600],[400,606,800,50.5]]:
   [[w/2,h+100,w+400,200],[w/2,-100,w+400,200],[-100,h/2,200,h],[w+100,h/2,200,h]];
  for(const a of bounds){
   const b=box(...a,{isStatic:true,friction:stack?.1:.62});
   walls.push(b);add(b);if(s)s.walls.push(b)
  }
 }
 const mouse={position:{x:0,y:0},button:-1,sourceEvents:{}};
 let mc;if(M){mc=M.MouseConstraint.create(e,{mouse,constraint:{stiffness:stiffness??.2}});add(mc)}
 else if(s.pointer&&stiffness)s.pointer.stiffness=stiffness;
 const frame=1000/60,step=()=>M?M.Engine.update(e,frame):s.tick();
 for(let i=0;i<185;i++)step();
 const block=blocks[stack?40:0],x0=block.position.x,y0=block.position.y;
 let pointer=null,held=null,offsetX=0,offsetY=0,startAngle=0;
 function hold(b,p,time){
  held=b;startAngle=b.angle;pointer={...p};offsetX=p.x-b.position.x;offsetY=p.y-b.position.y;
  if(M){Object.assign(mouse.position,p);mouse.button=0;M.MouseConstraint.update(mc,blocks)}
  else s.hold(b,p,[b],time)
 }
 function move(p,time){
  pointer=p;
  if(M)Object.assign(mouse.position,p);
  else s.move(p,time)
 }
 function release(time){
  if(M)mouse.button=-1;else s.release(time);
  held=pointer=null
 }
 const drag=flick?9:rush?6:burst?3:push?16:wood||n===228?18:stack?100:lock?193:45;
 const end=drag+(fast||push||wood?16:stack||lock?0:n===228?8:15);
 function depth(body=block){
  let d=0;
  for(const b of s?.bodies||blocks)if(b!==body){
   const value=M?M.Collision.collides(body,b)?.depth||0:api.Contours.firstDepth(body,b);
   if(value>d)d=value
  }
  return d
 }
 // Independent display diagnostic for identical cubes. During a horizontal
 // replay count changes of order through the central half of a neighbour.
 // Compare the same outer tick samples for engines with different substeps.
 const track=stack||n===228;
 const previous=track?new Float64Array(2*blocks.length):null;
 function crossings(){
  let count=0;
  if(!track)return count;
  for(let i=0;i<blocks.length;i++){
   const a=blocks[i].position,x=a.x-block.position.x,y=a.y-block.position.y;
   const k=i*2,u=previous[k],v=previous[k+1];
   if(u>0&&x<=0&&Math.abs(v+(y-v)*u/(u-x))<size*.5)count++;
   previous[k]=x;previous[k+1]=y
  }
  return count
 }
 crossings();
 let sweep=0,chain=0,core=0,grip=0;
 const restore=[];
 function hook(obj,key,fn){
  const original=obj[key];if(!original)return;
  const local=Object.hasOwn(obj,key);
  obj[key]=fn(original);
  restore.push(()=>{if(local)obj[key]=original;else delete obj[key]})
 }
 const now=()=>performance.now();
 if(trace&&s){
  hook(api.Contours,'sweep',f=>function(a,b,x,y,u,v,h,r,q){sweep++;return f(a,b,x,y,u,v,h,r,q)});
  hook(s,'pushChain',f=>function(...args){chain++;return f.apply(this,args)});
  hook(api.Rigid,'step',f=>function(...args){
   const t=now();f(...args);core+=now()-t
  });
  hook(e.joints,'pointer',f=>function(...args){
   const t=now();f.apply(this,args);grip+=now()-t
  });
  hook(s,'guide',f=>function(...args){
   const t=now();f.apply(this,args);grip+=now()-t
  });
  if(s.dragPath)hook(s,'dragPath',f=>function(...args){
   const t=now(),v=f.apply(this,args);grip+=now()-t;return v
  })
 }
 function run(i){
  sweep=chain=core=grip=0;
  if(i===1)hold(block,{x:x0,y:y0},0);
  // Two real sticking cases from v125. Continue measuring during the
  // stationary hold so a jam and a delayed jump cannot hide in a median.
  const f=Math.min(1,i/drag);
  const x=fast?450*f:lock?(i>192?-20:630):push?25*Math.min(i,drag):stack?2*i:(wood?400:n===228?900:300)*f;
  const y=flick?-5*f:wood||n===228?-20*f:0;
  const p={x:x0+x,y:y0+y};
  const t=now();
  if(i===end+1)release(frame*i);
  if(i<=drag&&(!lock||i===1||i===drag))move(p,i*frame);
  step();const ms=now()-t;
  return {i,ms,core:M?ms:core,grip,sweep,chain,lag:i<=end?Math.hypot(p.x-block.position.x,p.y-block.position.y):0,
   depth:depth(),passes:crossings(),x:block.position.x,y:block.position.y,speed:block.speed}
 }
 function anchor(){
  if(!held)return;
  const c=Math.cos(held.angle-startAngle),d=Math.sin(held.angle-startAngle);
  return {x:held.position.x+c*offsetX-d*offsetY,y:held.position.y+d*offsetX+c*offsetY}
 }
 return {s,e,blocks,walls,w,h,block,hold,move,release,step,depth,run,end,anchor,track,
  get target(){return pointer},get held(){return held},dispose(){for(const f of restore)f()}}
}
if(typeof module!=='undefined')module.exports=gripScene;
