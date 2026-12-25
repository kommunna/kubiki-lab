'use strict';
const S=require('../physics.js'),{Body}=require('../vendor/matter.min.js');
const assert=require('node:assert/strict');
let seed=21;
Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const earned=new Set();
const scene=()=>new S(800,600,60,id=>earned.add(id));
function run(s,n){for(let i=0;i<n;i++)s.tick()}
let s=scene();
s.add('portal',400,80);s.add('portal',400,500);s.add('cube',400,340);run(s,450);
assert.ok(s.endless);
s=scene();s.gravity(0,0);s.add('hole',400,300);
Body.setVelocity(s.add('cube',645,300),{x:-12,y:19});run(s,400);
assert.ok(s.orbital&&s.missing);
s=scene();
let board=s.shapes.create(s,'wood','rectangle',{x:200,y:570,w:200,h:30});
for(let i=0;i<8;i++){s.water.stream(300,550,60,s.engine.gravity);s.tick()}
s.water.clear();board.art.focus={x:-25,y:0};s.ignite(board);run(s,410);
assert.ok(s.firebreak);
s=scene();s.add('cube',400,513);s.explode(s.add('bomb',400,573));run(s,130);
assert.ok(s.rocket);
s=scene();
const lever=s.shapes.create(s,'iron','rectangle',{x:220,y:370,w:360,h:18});
s.nail(lever,{x:400,y:379});s.add('iron',550,340);
Body.setVelocity(s.add('iron',250,150),{x:0,y:16});
run(s,50);assert.ok(s.archimedes);
s=scene();s.add('wood',450,570);
const strip=s.shapes.create(s,'iron','rectangle',{x:275,y:489,w:205,h:50});
s.nail(strip,{x:285,y:515});
for(let i=0;i<1050&&!s.telephone;i++){s.heatAt(289,514,8,.1);s.tick()}
assert.ok(s.telephone);
s=scene();const gel=s.shapes.create(s,'jelly','rectangle',{x:200,y:430,w:240,h:170});
const bomb=s.add('bomb',320,510);s.pack();assert.equal(bomb.pocket.host,gel);
s.explode(bomb);assert.ok(s.trojan);
s=scene();
const icy=s.add('ice',350,450);icy.art.heat=1;run(s,10);
const snap=s.snapshot();s.restore(snap);assert.ok(s.water.drops.some(d=>d.fromIce));
s.remove(s.bodies[0]);
const wood=s.add('wood',350,570);wood.art.focus={x:0,y:-8};s.ignite(wood);
s.water.drops[0].x=350;s.water.drops[0].y=540;run(s,5);assert.ok(s.snowman);
s=scene();
s.shapes.castGlass(s,[{p:{x:350,y:400,vx:0,vy:0}}]);s.shatter(s.bodies[0]);assert.ok(s.cycle);
s=scene();s.gravity(0,0);
const plate=s.shapes.create(s,'iron','rectangle',{x:220,y:300,w:400,h:45});
s.nail(plate,{x:235,y:322});s.nail(plate,{x:605,y:322});
for(let i=0;i<200;i++){s.heatAt(310,305,6,.1);s.tick()}
Body.setVelocity(s.add('iron',310,145),{x:0,y:15});run(s,12);
assert.ok(plate.art.forged);
for(let i=0;i<130;i++){
 for(let x=225;x<620;x+=25)s.shapes.thermalContact(plate,{x,y:323},1,true);
 s.tick()
}
assert.ok(s.smith);
s=scene();let rock=s.add('stone',300,570);
for(let i=0;i<10;i++){
 s.paused=true;s.hold(rock,rock.position);s.move({x:300,y:480},60);s.release();s.paused=false;
 run(s,80)
}
assert.ok(s.sisyphus);
for(let i=0;i<20;i++){s.hold(rock,rock.position);s.release()}
assert.ok(s.hands);
s=scene();s.shapes.draw(s,'wood',[{x:60,y:70},{x:735,y:70},{x:735,y:525},{x:60,y:525},{x:60,y:70}],22,true);
assert.ok(s.artist);
s=scene();s.add('bomb',400,570,0,0,{seconds:60});run(s,3596);s.onPause();assert.ok(s.control&&!s.deadline);
run(s,5);assert.ok(s.deadline);
s=scene();for(let i=0;i<20;i++)s.add('bomb',60+(i%10)*70,100+90*Math.floor(i/10));
for(const b of [...s.bodies])s.explode(b);assert.ok(s.stress);
s=scene();for(let i=0;i<300;i++)s.add('cube',200,300);assert.ok(s.overload);
s=scene();s.materialsNeeded=()=>['cube','wood','ice','iron','rubber','glass','brick','sponge','slime','stone','plastic','jelly','sand','powder','honey','acid','ferro'];
for(const k of s.materialsNeeded())s.add(k,300,300);
s.checkField();assert.ok(s.orderly);
s=scene();const log=s.add('wood',400,525);
s.nail(log,log.position);s.water.pour(400,430,60,2200);run(s,55);
s.heatAt(log.position.x,log.position.y,10,.12);
assert.ok(s.underwater);
for(const id of 'snowman rocket cycle trojan smith firebreak endless telephone archimedes orbital missing artist sisyphus stress control hands deadline overload orderly underwater'.split(' '))assert.ok(earned.has(id),id);
console.log('OK: 10 discoveries and 10 secret achievements');
