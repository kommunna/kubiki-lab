// Node 24, no bundled engine bench. Load the game's actual classes.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInThisContext} from 'node:vm';
const base=new URL('../',import.meta.url);
const html=readFileSync(new URL('index.html',base),'utf8');
for(const [,file] of html.matchAll(/<script src="(game\/[^"]+\.js)(?:\?[^"]*)?"/g)){
  if(file==='game/art.js')break;
  runInThisContext(readFileSync(new URL(file,base),'utf8'),{filename:file});
}
await import('../game/port.js');
let seed=112005;
Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const sim=new Sandbox(1200,600,20);
function advance(n){
  while(n--)sim.tick();
  assert.equal(sim.bodies.length,sim.p2.s.rigid.size);
  for(const o of sim.bodies){
    const row=sim.p2.row(o);
    assert.ok(row>=0&&sim.p2.owners[sim.p2.s.rigid.slot[row]]===o);
    assert.ok(Number.isFinite(o.position.x+o.position.y+o.angle+o.velocity.x+o.velocity.y));
  }
}
assert.equal(sim.p2.version,'2.0.6.4');
assert.equal(globalThis.Rigid,undefined);
const frame=Shapes.create(sim,'cube','ring',{x:200,y:200,w:100,h:100});
const drawn=Shapes.draw(sim,'wood',[[20,50],[100,50],[85,70],[85,110],[80,118]].map(([x,y])=>({x,y})),11,false);
const ball=Shapes.create(sim,'iron','ellipse',{x:380,y:140,w:44,h:44});
advance(2);
assert.equal(sim.p2.liquid.query(frame,0,0,2),null);
assert.ok(sim.p2.liquid.query(frame,48,0,2));
sim.hold(drawn,{...drawn.position},[drawn,ball],0,true);
sim.move({x:280,y:157},15);advance(3);sim.release(65);
assert.ok(drawn.speed>0);
const data=sim.copySelection(new Set([ball]));
sim.pasteSelection(data,640,150);advance(1);sim.remove(ball);advance(2);
for(const material of ['wood','iron']){
  sim.clear();
  const base=sim.add(material,600,590),top=sim.add('cube',600,570);
  sim.setFreeGrip(material==='wood');advance(20);
  sim.hold(top,{...top.position},[top],0,true);
  for(let n=1;n<=40;n++){
    sim.move({x:600,y:570+(material==='wood'?.8:1.5)*n},n*1000/60);
    advance(1);
    if(sim.bodies.length>2)break;
  }
  sim.release(680);advance(3);
  if(material==='wood')assert.ok(sim.bodies.length>2&&sim.manualCount===1);
  else assert.ok(base.art.width!==1||base.art.mesh);
}
sim.clear();
const held=sim.add('wood',470,250,0,0,{seed:112005});
advance(1);sim.hold(held,{...held.position},[held],0,true);
const mass=held.mass;
for(let i=0;i<35;i++){
  if(i%11===1){
    const o=sim.grab.parts[0].b;
    sim.p2.pulse(o,o.position,1,0,5000);
  }
  advance(1);
  assert.equal(sim.p2.rt.grip.handle,sim.p2.records.get(sim.grab.parts[0].b).id);
  assert.ok(Math.abs(sim.bodies.reduce((sum,o)=>sum+o.mass,0)-mass)<1e-8);
}
assert.ok(sim.bodies.length>2);
sim.clear();
for(let j=0;j<300;j++)sim.add(j===0?'wood':'cube',10+(j%50)*20,590-20*Math.floor(j/50));
assert.equal(sim.add('cube',900,70),null);advance(1);
const a=sim.bodies[0];
sim.p2.pulse(a,a.position,1,0,6200);advance(1);
assert.ok(sim.bodies.length>300&&sim.manualCount===299);
assert.ok(sim.add('cube',900,70));
sim.add('sand',140,100);
advance(1);
assert.equal(sim.p2.s.sand.size,sim.pbd.items.length);
assert.equal(sim.manualCount,300);
console.log('v2b1.1 / Physics',sim.p2.version,sim.manualCount,'manual',sim.p2.s.rigid.size,'bodies',sim.p2.s.sand.size,'grains');
