'use strict';
// Exercise the production fire pass without a DOM or external packages.
// Only the final upload is stubbed. Transport, clipping and colour are real.
const assert=require('node:assert/strict'),fs=require('node:fs');
const reference=require('../tools/reference.cjs'),scenes=require('./flame-scenes.js');
const game={Sandbox:require('../physics'),Shapes:require('../shapes'),RigidBodies:require('../bodies')};
const before=reference(137);
const ctx={save(){},restore(){},drawImage(){},putImageData(){},
 createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}}};
class Canvas{getContext(){return ctx}}
function painter(engine,phone=false){
 const src=fs.readFileSync(require.resolve('../art.js'),'utf8').replace('return {badge,draw,range','return {firelight,flames,badge,draw,range');
 const art=new Function('Shapes','OffscreenCanvas','matchMedia',src+';return Art')(engine.Shapes,Canvas,()=>({matches:phone}));
 return s=>{
  const random=Math.random;
  Math.random=()=>{throw Error('The renderer consumed gameplay randomness')};
  try{art.firelight(ctx,s.particles,s.size,s.t,s)}finally{Math.random=random}
  return art.flames.get(s)
 }
}
const render=painter(game);
let seed;
const random=Math.random;
function reset(){
 seed=175;Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
}
function replay(E,paint){
 reset();
 const s=new E.Sandbox(540,320,60),b=s.add('wood',270,290,0,0,{seed:349});
 const trail=[],cuts=[];
 let count=1,previous=0,worst=0,lit,ash;
 for(let i=1;i<=2030;i++){
  if(i<=18)s.flame(270,290,3);
  if(i===1940)s.blast(270,290,false,false);
  s.tick();
  if(!lit&&b.art.fire)lit=i;
  const f=paint?.(s);
  const energy=f?.on?sum(f):0;
  if(count<s.bodies.length){
   cuts.push(i);
   if(previous>1)worst=Math.max(worst,energy/previous)
  }
  previous=energy;count=s.bodies.length;
  if(!ash&&s.pbd.items.length)ash=i;
  const pose=s.bodies.map(p=>{
   const o=p.art;
   let fuel=0,age=0;
   if(o.embers)for(const [id,t] of o.embers){fuel+=id;age+=t}
   return [p.position.x,p.position.y,p.angle,p.mass,o.strength,o.fire,o.charred?.size,o.embers?.size,fuel,age,o.carbon?.score]
  });
  trail.push(JSON.stringify([seed,s.particles.length,pose,s.pbd.items.map(p=>[p.x,p.y,p.vx,p.vy,p.r,p.loadFactor])]))
 }
 if(paint){
  console.log('ignition, cuts, first ash, peak ratio on a split',lit,cuts,ash,worst);
  assert(worst<1.17&&cuts.length>=6&&ash&&lit);
  assert(!s.bodies.length&&s.pbd.items.length&&s.pbd.items.every(p=>p.kind==='ash'&&p.loadFactor===.26))
 }
 return trail
}
function sum(f){let n=0;for(let i=0;i<f.prev.length;i++)n+=f.prev[i];return n}
function box(f,x0,y0,x1,y1){
 let n=0;
 for(let y=Math.max(1,Math.ceil(y0/f.step+.5));y<=Math.min(f.H-2,y1/f.step+.5);y++)
  for(let x=Math.max(1,Math.ceil(x0/f.step+.5));x<=Math.min(f.W-2,x1/f.step+.5);x++)n+=f.prev[x+y*f.W];
 return n
}
function run(scene,n,paint=render){
 let f;
 for(let j=0;j<n;j++){scenes.step(scene);f=paint(scene.s)}
 return f
}
try{
 // Chip retirement diverges from v137 in v143. Compare physics and
 // RNG on every step with and without drawing the current solver, and
 // keep the historical cross-check up to the old first ash deposit.
 const legacy=replay(before),expected=replay(game),actual=replay(game,render);
 for(let i=0;i<1503;i++)assert.equal(legacy[i],actual[i],'pre-ash divergence at '+(i+1));
 for(let i=0;i<actual.length;i++)assert.equal(actual[i],expected[i],'simulation divergence at '+(i+1));
 console.log('2030 identical physical steps and RNG states');
 reset();
 const pair=scenes.create(game,'pair');
 const gap=f=>box(f,250,0,290,214);
 assert.equal(gap(run(pair,55)),0);
 assert(gap(run(pair,101))>30);
 assert.equal(gap(run(pair,158)),0);
 const turn=scenes.create(game,'gravity');
 let f=run(turn,100);assert(box(f,0,0,540,121)>60);
 f=run(turn,95);assert(box(f,300,0,540,297)>60&&box(f,0,0,240,297)===0);
 f=run(turn,108);assert(box(f,0,175,540,297)>60&&box(f,0,0,540,104)===0);
 f=run(turn,165);assert(Math.abs(f.bx)+Math.abs(f.by)<.001);
 const spin=scenes.create(game,'spin');f=run(spin,103);
 assert(Math.abs(spin.objects[0].angularVelocity)>.01);
 assert(box(f,0,0,spin.objects[0].position.x-30,297)>20);
 const wind=scenes.create(game,'wind');
 f=run(wind,124);assert(box(f,285,0,540,176)>box(f,0,0,255,176));
 f=run(wind,120);assert(box(f,0,0,255,176)>box(f,285,0,540,176));
 const water=scenes.create(game,'water');
 const high=sum(run(water,128));assert(sum(run(water,118))<high*.8);
 const seam=scenes.create(game,'plank');
 f=run(seam,144);
 const mid=t=>box(t,245,0,295,265);
 assert(mid(f)>40);
 const board=seam.objects[0],o=board.art;
 // Controlled dry gap in an otherwise active plank.
 for(const id of o.embers.keys()){
  const x=id-65536*Math.round(id/65536)+.5-o.mesh.cx;
  if(Math.abs(x)<15)o.embers.delete(id)
 }
 o.edgeSources=new Set();f=run(seam,60);
 assert(mid(f)<1&&box(f,30,0,185,265)>50&&box(f,355,0,500,265)>50);
 const rock=scenes.create(game,'one');
 const plate=game.Shapes.create(rock.s,'iron','rectangle',{x:95,y:157,w:350,h:11});
 game.RigidBodies.Body.setStatic(plate,true);
 f=run(rock,130);
 assert(box(f,95,0,445,157)===0&&box(f,100,170,440,230)>10);
 const s=rock.s,saved=s.snapshot(),energy=sum(f);
 s.paused=true;run(rock,20);assert.equal(sum(render(s)),energy);s.paused=false;
 run(rock,12);s.restore(saved);assert.notEqual(render(s),f);
 s.resize(680,360,87);const changed=render(s);assert(changed.step>0&&changed.W*changed.H<55000);
 s.clear();assert(!render(s)?.on);
 const empty=new game.Sandbox(420,285,62);
 empty.add('iron',48,254);empty.flame(190,205,12,.24);assert(render(empty).on);
 empty.particles.length=0;empty.t+=1/60;assert(render(empty).on);
 for(let i=0;i<90;i++){empty.tick();render(empty)}
 assert(!render(empty).on);
 empty.gravity(0,0);const log=empty.add('wood',200,125);empty.ignite(log);
 empty.tick();assert(render(empty).on);
 for(let i=0;i<100;i++){empty.tick();render(empty)}
 assert.equal(log.label,'coal');
 const mobile=scenes.create(game,'many'),phone=painter(game,true);
 f=run(mobile,86,phone);
 assert(f.W*f.H<=32000&&mobile.s.bodies.length===24&&sum(f)>50);
 console.log('merge, separation, rotation, gravity, wind, quenching, local gap, shield, pause, restore, resize, clear, tool, charcoal and coarse display OK')
}finally{Math.random=random}
