'use strict';
const assert=require('node:assert/strict');
const Sandbox=require('../physics.js'),{Body}=require('../bodies');
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8, a+' != '+b);
const area=grid=>grid.cells.reduce((a,b)=>a+b,0)*grid.dx*grid.dy;
function grain(s,x,y,r=3){
 const p=s.pbd.put(s,'sand2',x,y);
 Object.assign(p,{x,y,r});
 return p
}
{
 const s=new Sandbox(300,180,60),q=s.pbd;
 assert.equal(q.density,undefined);
 assert.equal(q.measureDensity(s).peak,0);
 const p=grain(s,30,30),d=q.measureDensity(s),g=d.field;
 assert.equal(g.cols,10);assert.equal(g.rows,6);
 for(const i of [0,1,10,11])close(g.cells[i],9*Math.PI/3600);
 close(area(g),9*Math.PI);
 p.x+=.01;
 q.measureDensity(s);
 assert.ok(g.cells[0]<g.cells[1]);
 close(area(g),9*Math.PI);
 grain(s,3,177);grain(s,297,3);grain(s,295,175,3.3);
 for(let i=0;i<80;i++)grain(s,45,75);
 const before=structuredClone(q.items),version=q.revision;
 q.measureDensity(s);
 assert.equal(g.index,21);close(d.peak,80*Math.PI*9/900);
 close(area(g),q.items.reduce((a,p)=>a+Math.PI*p.r*p.r,0));
 assert.deepEqual(q.items,before);assert.equal(q.revision,version);
 q.clear();assert.equal(q.measureDensity(s).peak,0);
}
{
 const s=new Sandbox(300,180,60),q=s.pbd;
 const bar=s.shapes.create(s,'iron','rectangle',{x:30,y:160,w:240,h:10});
 s.hold(bar,bar.position,[bar],0);
 for(let i=0;i<100;i++)grain(s,45,175);
 grain(s,45,155);grain(s,20,175);
 const d=q.measureDensity(s);
 close(d.face.dy,10);close(d.face.mean,100*Math.PI*9/(240*10));
 close(d.peak,100*Math.PI*9/(30*10));
 assert.ok(d.peak>d.field.peak);
 s.release();assert.equal(q.measureDensity(s).face,null);
}
{
 const s=new Sandbox(600,600,60),q=s.pbd;
 const bar=s.shapes.draw(s,'iron',[{x:120,y:300},{x:480,y:300}],44,false);
 assert.ok(bar.art.mesh.rects.length>1);
 Body.setAngle(bar,Math.PI/2);
 s.hold(bar,bar.position,[bar],0);grain(s,330,300);
 const d=q.measureDensity(s);
 close(area(d.face),9*Math.PI);close(d.face.dx,30);
 s.release();Body.setAngle(bar,.4);s.hold(bar,bar.position,[bar],0);
 assert.equal(q.measureDensity(s).face,null);
 assert.ok(d.peak>0);
}
{
 const s=new Sandbox(299,181,60),q=s.pbd;
 s.gravity(9.81,0);grain(s,120,178);
 for(let i=0;i<180&&!q.idle;i++)s.tick();
 assert.ok(q.idle);assert.equal(q.density,undefined);
 const saved=s.snapshot(),d=q.measureDensity(s),cells=d.field.cells;
 for(let i=0;i<6;i++)s.tick();
 assert.equal(q.measureDensity(s).field.cells,cells);
 assert.ok(q.idle);close(area(d.field),9*Math.PI);
 q.items.length=0;assert.equal(q.measureDensity(s).peak,0);
 s.restore(saved);close(area(q.measureDensity(s).field),9*Math.PI);
 s.size=30;
 assert.equal(q.measureDensity(s).field.cols,20);
 close(area(d.field),9*Math.PI);
}
{
 // Drive the same blade towards each boundary. No debug sampling before
 // the move. Several mouse events between physics ticks still share a bed.
 for(const vertical of [true,false])for(const direction of [1,-1]){
  const s=new Sandbox(480,480,60),q=s.pbd;
  const point=(u,v)=>{
   if(direction<0)v=480-v;
   return vertical?{x:u,y:v}:{x:v,y:u}
  };
  const b=s.shapes.create(s,'iron','rectangle',{x:60,y:235,w:360,h:10});
  if(!vertical)Body.setAngle(b,Math.PI/2);
  Body.setPosition(b,point(240,160));
  for(let u=28;u<=452;u+=6.5)for(let v=300;v<=477;v+=6.5){
   const {x,y}=point(u,v);grain(s,x,y)
  }
  const along=p=>{const v=vertical?p.y:p.x;return direction>0?v:480-v};
  const depth=()=>along(b.position);
  const count=q.items.length;
  s.hold(b,b.position,[b],0);
  const initial=depth();
  s.move(point(240,225),5);close(depth(),initial);
  s.move(point(240,465),10);
  close(depth(),initial);
  assert.ok(direction*(vertical?s.grab.vy:s.grab.vx)>0,'sand cancelled the release velocity');
  s.move(point(240,465),15);close(depth(),initial);
  assert.equal(q.density,undefined);
  s.tick();
  close(depth(),465);
  assert.ok(Number.isFinite(q.measureDensity(s).peak));
  assert.ok(q.items.every(p=>Number.isFinite(p.x+p.y+p.vx+p.vy)));
  assert.equal(q.items.length,count);
  assert.ok(q.items.every(p=>Math.abs((vertical?p.x:p.y)-240)>180||along(p)>=depth()+5));
  s.move(point(266,depth()),30);s.tick();close(vertical?b.position.x:b.position.y,266);
  s.tick();s.move(point(266,160),45);s.tick();close(depth(),160)
 }
}
{
 // Tilted and drawn tools also track a deep stroke and retain release velocity.
 for(const angle of [.1,-.03,null]){
  const s=new Sandbox(480,480,60),q=s.pbd;
  const b=angle===null?s.shapes.draw(s,'iron',[{x:60,y:150},{x:420,y:170}],15,false)
    :s.shapes.create(s,'iron','rectangle',{x:60,y:155,w:360,h:10});
  if(angle!==null)Body.setAngle(b,angle);
  for(let x=28;x<=452;x+=6.5)for(let y=300;y<=477;y+=6.5)grain(s,x,y);
  s.hold(b,b.position,[b],0);s.move({x:240,y:415},16);s.tick();
  close(b.position.y,415);
  close(b.position.x,240);
  s.release(17);assert.ok(b.velocity.y>0)
 }
}
{
 // Sand on the far side of a fixed shelf cannot stop the blade in air.
 const s=new Sandbox(480,480,60);
 const plate=y=>s.shapes.create(s,'iron','rectangle',{x:30,y,w:420,h:10});
 const b=plate(60),shelf=plate(280);
 Body.setStatic(shelf,true);
 for(let x=45;x<435;x+=6.5)for(let y=296;y<477;y+=6.5)grain(s,x,y);
 s.hold(b,b.position,[b],0);s.move({x:240,y:274},16);s.tick();close(b.position.y,274);
}
// With a plate, pressure must not disturb the far side. With two free
// exits, mirror the bar and check that the wider channel wins both ways.
function sideExit(left=90,plate=true){
 let seed=13;
 Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const s=new Sandbox(600,460,60),q=s.pbd;
 s.gravity(9.81,0);
 const right=left+420;
 if(plate){
  const wall=s.shapes.create(s,'iron','rectangle',{x:78,y:125,w:10,h:335});
  Body.setStatic(wall,true)
 }
 for(let y=174;y<380;y+=6.85)for(let x=6;x<598;x+=6.7){
  if(!plate||x<74||x>94)q.put(s,'sand2',x,y)
 }
 for(let f=0;f<450&&!q.idle;f++)s.tick();
 assert.ok(q.idle);
 const count=q.items.length,start=Math.min(...q.items.map(p=>p.y-p.r))-30;
 const isolated=q.items.filter(p=>p.x<76).map(p=>[p,p.x,p.y]);
 const tracked=q.items.filter(p=>p.x>left&&p.x<right);
 assert.ok(isolated.length&&tracked.length);
 const bar=s.shapes.create(s,'iron','rectangle',{x:left,y:start-5,w:420,h:10});
 s.hold(bar,bar.position,[bar],0);
 for(let f=1;f<=30;f++){
  // Isolate route preference from the deep compression test below.
  const goal=plate?305:445;
  s.move({x:left+210,y:start+(goal-start)*f/30},16.667*f);
  s.tick()
 }
 const L=tracked.filter(p=>p.x<left).length,R=tracked.filter(p=>p.x>right).length;
 if(plate){
  assert.ok(R>0,'sand did not reach the free edge');
  assert.equal(L,0,'sand crossed the plate');
  for(const [p,x,y] of isolated){close(p.x,x);close(p.y,y)}
 }else{
  const [wide,narrow]=left<600-right?[R,L]:[L,R];
  assert.ok(narrow>0&&wide>2*narrow,'expected flow to favour the wider channel')
 }
 assert.equal(q.items.length,count)
}
{
 const random=Math.random;
 try{sideExit()}finally{Math.random=random}
}
console.log('OK: compression, sand packing, side outlet, thin gaps, straight strokes, idle, undo and scale');

// Optional stress scene. Same pointer targets and seeds as the original
// compression repro. Check normal packing separately from the deep stress case.
function press(seed,target,continuous=false,steps=30){
 const s=new Sandbox(900,600,60),q=s.pbd,rows=[];
 let state=seed;
 Math.random=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
 s.gravity(9.81,0);
 for(let i=0;i<5400;i++)q.put(s,'sand2',30+i%126*6.7,100+Math.floor(i/126)*6.75);
 for(let i=0;i<500&&!q.idle;i++)s.tick();
 const y=Math.min(400,Math.min(...q.items.map(p=>p.y-p.r))-25);
 const bar=s.shapes.create(s,'iron','rectangle',{x:90,y:y-5,w:720,h:10});
 s.hold(bar,bar.position,[bar],0);
 const start=595-bar.position.y;
 let peak=0;
 const tagged=q.items.filter(p=>p.x>=90&&p.x<=810&&p.y>bar.position.y+5);
 const prevX=q.items.map(p=>p.x),prevY=q.items.map(p=>p.y-bar.position.y);
 let drained=false;
 for(let tick=0;tick<=360;tick++){
  if(tick>0){
   if(tick<=steps||continuous)s.move({x:450,y:595-(start+(target-start)*Math.min(tick,steps)/steps)},16.667*tick);
   s.tick()
  }
  const d=q.measureDensity(s);
  peak=Math.max(peak,d.peak);
  assert.ok(Number.isFinite(peak));
  close(595-bar.position.y,start+(target-start)*Math.min(tick,steps)/steps);
  if(tick>steps&&q.flow?.time===s.t&&q.flow.count)drained=true;
  for(let i=0;i<q.items.length;i++){
   const p=q.items[i],dy=p.y-bar.position.y;
   if(prevX[i]>90&&prevX[i]<810&&p.x>90&&p.x<810){
    assert.ok(prevY[i]*dy>=0,'a grain switched sides inside the blade span')
   }
   prevX[i]=p.x;prevY[i]=dy
  }
  if(![0,steps,5,10,20,30,120,360].includes(tick))continue;
  const gap=595-bar.position.y;
  let left=0,right=0;
  for(const p of tagged){
   if(p.x<90)left++;
   if(p.x>810)right++
  }
  if(tick===30){
   assert.ok(left>0&&right>0,'sand did not reach both open edges');
   assert.ok(gap<start-40,'the blade stopped before displacing the bed')
  }
  let under=0,sum=0;
  for(const p of q.items)if(p.x>=90&&p.x<=810&&p.y>bar.position.y+5){
   under++;sum+=Math.PI*p.r*p.r
  }
  if(gap>0&&gap<=30)close(d.second.mean,sum/(720*gap));
  assert.equal(q.items.length,5400);
  if(target===10&&tick>=30)assert.ok(under<160,'overfilled slot under blade');
  if(steps===1&&tick===20)assert.ok(drained&&d.peak<1.25,'queued sand must drain without new mouse input');
  rows.push({seed,target,tick,gap:gap.toFixed(1),under,left,right,facePct:Math.round(100*d.second.mean),peakPct:Math.round(100*d.peak)})
 }
 // Keep the packing and settling checks. Report all seeds before failing
 // so that a jam on the first deep stroke cannot hide the remaining data.
 // The single-tick teleport is a separate recovery test. All ordinary
 // presses retain their original per-step peak and rest requirements.
 if((steps===30&&peak>=1.25)||!q.idle){
  console.error('Compression check failed',{seed,target,continuous,steps,peak,idle:q.idle});
  process.exitCode=1
 }
 return rows
}
if(process.argv.includes('--press')){
 const random=Math.random;
 try{
  console.table([52,134,455].flatMap(seed=>press(seed,230)));
  sideExit(30,false);sideExit(150,false);
  console.table([52,134,455].flatMap(seed=>press(seed,10)));
  console.table(press(52,10,true));
  if(process.argv.includes('--instant'))console.table(press(52,10,false,1))
 }finally{Math.random=random}
}
