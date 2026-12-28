'use strict';
// Exercise the same handles used by the editor. Distances are in local
// material coordinates, independent of the canvas and zoom level.
const assert=require('node:assert/strict');
const S=require('../physics'),A=require('../shapes'),Surface=require('../surface');
const {Body}=require('../vendor/matter.min');
const p=(x,y)=>({x,y});
function world(){
 const s=new S(1280,920,60);
 s.gravity(0,0);s.space=true;return s
}
function near(x,y,eps=2e-4){assert(Math.abs(x-y)<eps,x+' vs '+y)}
function drag(s,g,w,h,lock=false){
 const u=w*g.sx,v=h*g.sy,c=Math.cos(g.angle),d=Math.sin(g.angle);
 A.resize(s,g,p(g.anchor.x+u*c-v*d,g.anchor.y+u*d+v*c),lock);
 const again=A.startResize(s,g.b,g.sx,g.sy);
 near(again.anchor.x,g.anchor.x);near(again.anchor.y,g.anchor.y);
 assert(Number.isFinite(g.b.inertia)&&g.b.inertia>0);
 return again
}
function pattern(sheet){
 // Rendering groups bands before eyes, independent of packing order.
 return sheet.source.paths.map(({start,end,style,tile})=>
  [tile||'',style,...sheet.xy.subarray(start,end)]).sort((a,b)=>a[0].localeCompare(b[0]))
}
for(const angle of [0,45,90,135,'auto','stone']){
 for(const [sx,sy] of [[1,1],[-1,1],[1,-1],[-1,-1]]){
  const s=world(),stone=angle==='stone',k=stone?'stone':'wood';
  const b=s.add(k,620,440,0,.387,{seed:725});
  if(!stone)A.setGrain(b,angle);
  const old=b.art.sheet,ref=structuredClone(old);
  const start=A.startResize(s,b,sx,sy);
  const large=drag(s,start,280,170),{sheet,mesh}=b.art;
  assert.equal(sheet.source.seed,old.source.seed);
  assert.equal(sheet.source.unit,old.source.unit);
  assert.equal(sheet.source.angle,old.source.angle);
  assert.equal(b.parts.length,2);
  assert(sheet.source.paths.length>old.source.paths.length);
  for(const path of old.source.paths){
   if(stone&&!path.radius)continue;
   for(let j=path.start;j<path.end;j+=2){
    near(sheet.xy[j],old.xy[j]+(sx<0?mesh.right-18:0));
    near(sheet.xy[j+1],old.xy[j+1]+(sy<0?mesh.bottom-18:0))
   }
  }
  // The field used by the solver must cover the newly exposed area.
  if(stone){
   const q=sheet.source.paths.find(t=>t.tile&&t.radius&&
    mesh.cells.has(Math.floor(sheet.xy[t.start])+65536*Math.floor(sheet.xy[t.start+1])));
   assert(q);near(Surface.rim(sheet,sheet.xy[q.start],sheet.xy[q.start+1],1),1)
  }else{
   const a=sheet.source.angle;
   for(const path of sheet.source.paths.slice(0,sheet.source.bands)){
    const j=(path.start+path.end)/2-2;
    const u=sheet.xy[j]-sheet.xy[path.start],v=sheet.xy[j+1]-sheet.xy[path.start+1];
    assert(Math.abs(u*Math.cos(a)+v*Math.sin(a))>.96*Math.hypot(u,v))
   }
  }
  const retrace=drag(s,large,40,40);
  assert(b.art.sheet.xy.length<sheet.xy.length);
  drag(s,retrace,280,170);
  const actual=pattern(b.art.sheet),expected=pattern(sheet);
  assert.equal(actual.length,expected.length);
  for(const [j,row] of actual.entries()){
   assert.equal(row[0],expected[j][0]);assert.equal(row.length,expected[j].length);
   for(let i=1;i<row.length;i++)near(row[i],expected[j][i])
  }
  assert.deepEqual(old,ref);
  assert.deepEqual(b.art.mesh.cells,mesh.cells);
  const snapshot=s.snapshot();s.restore(snapshot);
  assert.deepEqual(s.bodies[0].art.sheet,b.art.sheet)
 }
}
for(const kind of A.pens){
 const s=world(),b=s.add(kind,250,250);
 const g=A.startResize(s,b,1,1);
 drag(s,g,360,245);
 const m=b.art.mesh;
 assert(m.rim&&m.rim.length>=24);
 assert.equal(m.rects.length,1);
 // A scaled stock corner must stay on the ellipse, not on cell edges.
 const rx=m.rim[8][0]-m.rim[0][0],ry=m.rim[8][1];
 for(const [x,y] of m.rim.slice(0,9))near(((x-m.right+rx)/rx)**2+((y-ry)/ry)**2,1);
 if(!b.art.sheet)assert.deepEqual(b.art.patternSize,[g.mask.right,g.mask.bottom]);
 assert.equal(s.pick(b.position),b);
 assert.equal(s.pick(p(g.anchor.x+1,g.anchor.y+1)),undefined);
 s.tick();assert(Number.isFinite(b.position.x))
}
{
 const s=world(),b=A.draw(s,'iron',[p(230,300),p(310,179)],18,false);
 const g=drag(s,A.startResize(s,b,1,1),440,336);
 const rim=b.art.mesh.rim;
 assert.equal(rim.length,34);assert.equal(b.parts.length,2);
 const short=drag(s,g,74,60);
 drag(s,short,440,336);
 for(const [i,[x,y]] of b.art.mesh.rim.entries()){
  near(x,rim[i][0]);near(y,rim[i][1])
 }
}
{
 const s=world(),pts=[p(110,150),p(214,145),p(219,232),p(110,230),p(110,150)];
 const b=A.draw(s,'wood',pts,18,false);
 drag(s,A.startResize(s,b,1,1),440,345);
 assert.equal(b.art.mesh.loops.length,2);
 assert.equal(s.pick(b.position),undefined);
 assert(A.bendHandle(s,b,p(b.position.x,b.bounds.min.y+10)))
}
{
 const s=world(),b=A.create(s,'stone','ring',{x:360,y:310,w:90,h:90});
 Body.setAngle(b,.73);
 drag(s,A.startResize(s,b,1,1),20,20,true);
 assert.equal(s.pick(b.position),undefined);
 drag(s,A.startResize(s,b,-1,-1),180,240,true);
 assert.equal(s.pick(b.position),undefined);
 assert.equal(b.art.width,b.art.height)
}
{
 const s=world(),b=A.create(s,'wood','rectangle',{x:300,y:200,w:240,h:120},{seed:12});
 for(let j=0;j<6;j+=2)A.displace(s,b,p(408,220+j),p(408,222+j),36);
 assert(b.art.flex&&b.art.mesh.loops);
 const g=A.startResize(s,b,1,1),before=g.frame;
 drag(s,g,430,210);
 const m=b.art.mesh;
 for(const [i,[x,y]] of before.loops[0].entries()){
  near(m.rim[i][0],(x-before.left)*m.right/(before.right-before.left));
  near(m.rim[i][1],(y-before.top)*m.bottom/(before.bottom-before.top))
 }
 A.displace(s,b,b.position,p(b.position.x+3,b.position.y+2),34);
 assert(b.art.flex);assert.equal(b.art.flex.timber,b.art.sheet)
}
{
 const s=world(),b=s.add('wood',260,230,0,0,{seed:12});
 const g=A.startResize(s,b,1,1),base=b.art.sheet;
 drag(s,g,201,155);const before=b.art.sheet;
 drag(s,g,205,155);assert.equal(before,b.art.sheet);
 A.setGrain(b,45);
 assert.equal(b.art.sheet.source.unit,base.source.unit);
 near(b.art.sheet.source.angle,Math.PI/4);
 assert(b.art.sheet.source.bands>base.source.bands)
}
{
 // Changing size after a real impact must keep the visible partial crack.
 const s=new S(900,600,60),b=s.add('wood',450,65,0,0,{seed:3507691905});
 for(let i=0;i<105;i++)s.tick();
 assert(b.art.flex.front.advance>0&&b.art.flex.front.advance<1);
 const g=A.startResize(s,b,1,-1);
 A.resize(s,g,p(g.anchor.x+150,g.anchor.y-100),false);
 assert(b.art.mesh.lines?.length);
 assert(b.art.mesh.scars?.length);
 const next=A.bendHandle(s,b,b.position);
 assert(next.r.fronts?.length)
}
console.log('OK: 4 handles, 5 grain modes, mineral rims, texture scale, round trips, templates, strokes, holes, bend and undo')
