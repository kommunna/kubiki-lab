'use strict';
const assert=require('node:assert/strict');
const Sandbox=require('../physics.js'),{Body}=require('../vendor/matter.min.js');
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
console.log('OK: sand packing, local peaks, thin gaps, straight strokes, idle, undo and scale');

// Optional stress scene. Keep wall motion fixed across versions, but don't
// require the current failure (thousands of grains trapped in a 10px gap).
function press(seed){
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
 for(let tick=0;tick<=360;tick++){
  if(tick>0){
   if(tick<=30)s.move({x:450,y:595-(start+(10-start)*tick/30)},16.667*tick);
   s.tick()
  }
  const d=q.measureDensity(s);
  if(![0,5,10,20,30,120,360].includes(tick))continue;
  const gap=595-bar.position.y;
  let under=0,sum=0;
  for(const p of q.items)if(p.x>=90&&p.x<=810&&p.y>bar.position.y+5){
   under++;sum+=Math.PI*p.r*p.r
  }
  if(gap>0&&gap<=30)close(d.second.mean,sum/(720*gap));
  assert.equal(q.items.length,5400);
  rows.push({seed,tick,gap:gap.toFixed(1),under,facePct:Math.round(100*d.second.mean),peakPct:Math.round(100*d.peak)})
 }
 return rows
}
if(process.argv.includes('--press')){
 const random=Math.random;
 try{console.table([52,134,455].flatMap(press))}finally{Math.random=random}
}
