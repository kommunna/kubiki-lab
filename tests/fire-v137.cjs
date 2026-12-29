'use strict';
// All clocks here count 60 Hz simulation ticks. Use both actual games,
// including their collision handlers and real PBD particles.
const assert=require('node:assert/strict');
const reference=require('../tools/reference.cjs')(136);
const current={Sandbox:require('../physics'),Shapes:require('../shapes')};
const {Sandbox,Shapes}=current,config=Shapes.Ash.config;
const random=Math.random;
function reset(){
 let z=175;
 Math.random=()=>((z=Math.imul(z,1664525)+1013904223>>>0)/4294967296)
}
function tick(s,n){while(n-->0)s.tick()}
function observe({Sandbox,Shapes},kind){
 reset();
 const s=new Sandbox(900,600,60);s.space=true;
 const b=s.add(kind,450,570,0,0,{seed:349});
 let start,cover,line,across,split,firstAsh,end,maxRate=1;
 const retired=[],remove=s.remove;
 s.remove=function(p,...args){
  assert(p.art.brittle&&!p.art.fire);
  retired.push(p.area/3600);
  return remove.call(this,p,...args)
 };
 let prev=0;
 for(let t=1;t<=3000;t++){
  if(t<=(kind==='wood'?18:42))s.flame(450,570,3);
  s.tick();
  if(!start&&b.art.fire)start=t;
  if(!cover&&b.art.embers?.size>=.75*312)cover=t;
  const a=b.art.carbon;
  if(!split&&s.bodies.length>1)split=t;
  if(!split&&a?.node){
   const f=Shapes.Ash.trace?Shapes.Ash.trace(b.art):(a.score-a.node.start)/(a.node.at-a.node.start);
   if(f>0&&!line)line=t;
   if(f>=1&&!across)across=t;
   if(f>0){assert(f>=prev&&f-prev<.12);prev=f}
  }
  if(Shapes.Ash.fuelStep)for(const p of s.bodies)if(p.art.fire)maxRate=Math.max(maxRate,Shapes.Ash.fuelStep(s,p));
  if(!firstAsh&&s.pbd.items.length)firstAsh=t;
  if(start&&!end&&s.bodies.every(p=>!p.art.fire))end=t;
  if(end&&t>end+Math.max(180,60*(config.ashDelay+config.ashJitter+config.ashFade+.3)))break
 }
 assert(cover&&start&&line&&split&&end);
 assert(s.bodies.length&&s.bodies.every(p=>p.art.brittle));
 if(Shapes.Ash.trace){
  assert(firstAsh>split&&firstAsh<end&&maxRate>=8);
  assert(retired.some(a=>a<=config.autoArea));
  assert(s.bodies.every(p=>p.area/3600>config.autoArea));
  assert(across-line>=42&&across-line<=52&&across<split);
  if(kind==='wood')assert(retired.every(a=>a<=config.autoArea))
 }
 const retained=s.bodies.length,grains=s.pbd.items.length;
 s.blast(450,570,false,false);tick(s,55);
 assert(!s.bodies.length);
 assert(s.pbd.items.every(p=>p.kind==='ash'&&p.r>=2.61&&p.r<=3.33&&p.loadFactor===.26));
 return {start,cover,line,across:across||split,split,end,maxRate,retained,grains,total:s.pbd.items.length}
}
function carry(){
 reset();
 const s=new Sandbox(900,600,60);
 s.gravity(0,0);
 const b=s.add('wood',450,370,0,0,{seed:349});
 s.burnout(b);tick(s,33);
 const chip=s.bodies.find(p=>p.area<config.autoArea*3600&&p.art.brittle&&!p.art.carbon.node);
 assert(chip);
 s.hold(chip,{...chip.position},[chip],0);
 tick(s,120);
 assert(s.grab&&s.bodies.includes(chip));
 s.release();s.paused=true;tick(s,50);
 assert(s.bodies.includes(chip));
 s.paused=false;tick(s,60);
 assert(s.bodies.includes(chip));
 tick(s,Math.ceil(60*(config.ashDelay+config.ashJitter+config.ashFade)));
 assert(!s.bodies.includes(chip)&&!s.engine.world.bodies.includes(chip));
 assert(s.bodies.length&&s.pbd.items.length&&s.pbd.items.every(p=>p.cinder))
}
function pile({Sandbox},count,seed,fire,iron=false){
 reset();
 const s=new Sandbox(1200,540,60);
 for(let i=0;i<count;i++){
  const b=s.add('wood',295+(i%6)*61,510-Math.floor(i/6)*61,0,0,{seed:seed+i});
  if(fire)s.ignite(b);else s.burnout(b)
 }
 if(iron)s.add('iron',1030,510);
 tick(s,85);
 if(fire){
  // Skip the long uniform middle of the fire. Do not edit the cut
  // graph, initial velocities, contacts, glow or particle arrays.
  for(const b of s.bodies)if(b.art.embers)for(const [id,t] of b.art.embers)b.art.embers.set(id,Math.floor(t+fire*960));
  tick(s,75)
 }
 return s
}
function sweep(game,seed,speed,fire=0){
 const s=pile(game,12,seed,fire);
 const b=s.bodies.filter(b=>b.art.mesh&&b.position.x<390&&b.position.y>478).sort((a,b)=>a.position.x-b.position.x)[0];
 const {x,y}=b.position,count=s.bodies.length;
 const end=Math.ceil(350/speed);
 s.hold(b,{x,y},[b],0);
 let lag=0,max=0,stuck=0,stall=0,peakStep=0,last=x;
 for(let i=1;i<=end+10;i++){
  if(i<=end)s.move({x:x+i*speed,y},i*1000/60);
  s.tick();
  if(!s.grab)return {count,lost:true,max,stuck};
  const g=s.grab,p=g.parts[0],xx=p.b.position.x-p.dx;
  lag=Math.hypot(g.x-xx,g.y-p.b.position.y+p.dy);
  max=Math.max(lag,max);
  peakStep=Math.max(peakStep,Math.abs(xx-last));
  stall=lag>8&&Math.abs(xx-last)<.6?stall+1:0;
  stuck=Math.max(stuck,stall);last=xx
 }
 return {count,lag,max,stuck,peakStep}
}
function time(game,iron,drag){
 const s=pile(game,drag?12:8,349,drag?.75:.85,iron),frames=[];
 let x,y;
 if(drag){
  const b=s.bodies.filter(b=>b.art.mesh&&b.position.x<390&&b.position.y>478).sort((a,b)=>a.position.x-b.position.x)[0];
  ({x,y}=b.position);
  s.hold(b,{x,y},[b],0)
 }
 let bodies=0,flames=0;
 const count=drag?50:100;
 for(let i=0;i<count;i++){
  if(drag)s.move({x:x+7*(i+1),y},(i+1)*1000/60);
  const t=performance.now();s.tick();frames.push(performance.now()-t);
  if(drag)assert(s.grab)
  bodies+=s.bodies.length;flames+=s.particles.length
 }
 frames.sort((a,b)=>a-b);
 return [bodies/count,flames/count,frames[Math.ceil(count*.5)-1],frames[Math.ceil(count*.95)-1]]
}
function benchmark(){
 const {fastArea,autoArea}=config;
 for(const matched of [true,false]){
  if(matched)config.fastArea=config.autoArea=0;
  else Object.assign(config,{fastArea,autoArea});
  for(const mode of (matched?[0,1]:[0,1,2,3])){
   const iron=!!(mode&1),drag=mode>=2;
   const rows=[[],[]];
   for(let r=0;r<6;r++)for(let k=0;k<2;k++){
    const i=(r+k)%2;
    const run=time(i?current:reference,iron,drag);
    if(r)rows[i].push(run)
   }
   for(const [i,data] of rows.entries()){
    const median=data[0].map((_,j)=>+data.map(d=>d[j]).sort((a,b)=>a-b)[2].toFixed(3));
    console.log(matched?'same geometry':drag?'drag':'default',iron?'iron':'alone',136+i,'bodies, particles, median and p95 ms',median)
   }
  }
 }
}
// Ash follows the ordinary PBD path. Force both an empty routing pass
// and actual transfers through a packed pocket, with identical grains.
function residue(cinder,dense){
 reset();
 const s=new Sandbox(900,480,60),q=s.pbd;
 for(let j=0;j<8;j++)s.add('wood',350+61*j,450);
 const driver=s.add('iron',100,450);
 s.hold(driver,{...driver.position},[driver],0);
 for(let i=0;i<36;i++){
  const p=q.put(s,'ash',dense?164:145+i%12*12,dense?465:390+Math.floor(i/12)*10,0,0);
  if(cinder)p.cinder=true
 }
 let transfers=0;
 const data=[];
 for(let i=0;i<75;i++){
  q.overload=true;
  s.move({x:100+i*2.7,y:450},i*1000/60);
  s.tick();
  transfers+=q.flow.transfers;
  for(const p of q.items)data.push(p.x,p.y,p.vx,p.vy,p.rest)
 }
 return {transfers,data}
}
function verifyAsh(){
 for(const dense of [false,true]){
  const actual=residue(true,dense),control=residue(false,dense);
  assert.deepEqual(actual,control);
  console.log('ash equivalence',dense,actual.transfers);
  if(dense)assert(actual.transfers>0)
 }
}
function checks(){
 for(const kind of ['wood','coal']){
  const old=observe(reference,kind),next=observe(current,kind);
  for(const key of ['start','cover','line','split'])assert.equal(next[key],old[key]);
  assert(Math.abs(next.end-old.end)<old.end*.07&&next.retained<old.retained&&next.total===old.total);
  console.log(kind,{old,next})
 }
 carry();verifyAsh();
 // Force the entire pile to persist for the A/B control. Neither
 // release gets a lighter grip test by silently removing tiny pieces.
 const {ashDelay,chipShock}=config;
 // Keep the same obstacle population for paired grip measurements.
 // The following default sweeps use live impact crumbling and timers.
 config.ashDelay=60;config.chipShock=Infinity;
 const seeds=[349,501,2,33],speeds=[3,7,12,20];
 let peak=0,lost=0,worst=0;
 for(const speed of speeds)for(const seed of seeds){
  const before=sweep(reference,seed,speed),after=sweep(current,seed,speed);
  if(before.lost)lost++;
  assert.equal(after.count,before.count);
  assert(!after.lost&&after.max<8&&!after.stuck&&after.lag<4&&after.peakStep<speed+8,JSON.stringify({seed,speed,after}));
  peak=Math.max(peak,after.max);worst=Math.max(worst,before.max)
 }
 Object.assign(config,{ashDelay,chipShock});
 console.log('16 matched sweeps',{lost,worst,peak});
 for(const fire of [0,.75])for(const speed of speeds){
  const r=sweep(current,349,speed,fire);
  console.log('default',fire,speed,r);
  assert(!r.lost&&!r.stuck&&r.lag<5&&r.max<15)
 }
}
try{
 if(process.argv.includes('--bench'))benchmark();
 else checks()
}finally{Math.random=random}
