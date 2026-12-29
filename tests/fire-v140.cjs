'use strict';
// Run the real paint kernels on a shared scene, then test the new
// lifecycle separately against the real collider and granular solver.
const assert=require('node:assert/strict'),fs=require('node:fs');
const {create,step}=require('./flame-scenes.js');
const game={Sandbox:require('../physics'),Shapes:require('../shapes'),RigidBodies:require('../bodies')};
const old=require('../tools/reference.cjs')(139);
const html=fs.readFileSync(require.resolve('../versions/v139/test.html'),'utf8');
const ctx={save(){},restore(){},drawImage(){},putImageData(){},
 createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}}};
class Canvas {getContext(){return ctx}}
function paint(source,E){
 const src=source.replace('return {badge,draw,range','return {firelight,flames,badge,draw,range');
 const view=new Function('Shapes','OffscreenCanvas',src+';return Art')(E.Shapes,Canvas);
 return s=>{
  view.firelight(ctx,s.particles,s.size,s.t,s);
  return view.flames.get(s)
 }
}
const before=paint([...html.matchAll(/<script>([\s\S]*?)<\/script>/g)][19][1],old);
const now=paint(fs.readFileSync(require.resolve('../art.js'),'utf8'),game);
const random=Math.random;
function reset(){
 let z=175;Math.random=()=>((z=Math.imul(z,1664525)+1013904223>>>0)/4294967296)
}
function measure(f){
 let n=0,white=0,hot=0,l=Infinity,r=0,tip=Infinity,top=Infinity,edge=Infinity;
 for(let j=1;j<f.H-1;j++)for(let i=1;i<f.W-1;i++){
  const k=j*f.W+i,v=f.light[k];
  if(v>.12){
   tip=Math.min(tip,j);
   if(Math.abs(i-f.W/2)>115/f.step)edge=Math.min(edge,j)
  }
  if(f.skin[k]<.8)continue;
  top=Math.min(top,j);
  n++;hot+=v;
  if(v>.95){white++;l=Math.min(i,l);r=Math.max(i,r)}
 }
 return {white:white/n,heat:hot/n,width:(r-l)*f.step,tip:(top-tip)*f.step,side:(top-edge)*f.step}
}
function visual(){
 reset();
 const scene=create(game,'large'),rows=[];
 for(let i=1;i<=200;i++){
  step(scene);
  const a=before(scene.s),b=now(scene.s);
  if(i<90)continue;
  assert.equal(b.groups,1);
  rows.push([measure(a),measure(b)])
 }
 const mean=(j,k)=>rows.reduce((s,row)=>s+row[j][k],0)/rows.length;
 for(const i of [0,1])console.log(i?'current':'v139',...['white','heat','width','tip','side'].map(k=>[k,mean(i,k).toFixed(3)]));
 assert(mean(1,'white')<.25*mean(0,'white')&&mean(1,'white')>.001);
 assert(mean(1,'heat')<mean(0,'heat')*.75);
 assert(rows.every(([,b])=>b.width<90),'multiple bright columns');
 assert(mean(1,'tip')>1.5*mean(1,'side'));
 const tips=rows.map(([,b])=>b.tip);
 assert(Math.max(...tips)-Math.min(...tips)>20);
 reset();
 const pair=create(game,'pair');
 for(let i=0;i<60;i++)step(pair);
 assert.equal(now(pair.s).groups,2,'separate sources')
}
function cleanup(engine){
 reset();
 const {s}=create(engine,'breakup');
 const seen=new Set(),counts=[];
 let peak=0,cuts=0;
 for(let i=0;i<2650;i++){
  s.tick();
  if(s.cutCells>engine.Shapes.Ash.config.cutCells)assert.equal(s.coalCuts,1);
  if(s.coalCuts)for(const b of s.bodies){
   const o=b.art;
   seen.add(b);
   assert.equal((o.embers?.size||0)+(o.charred?.size||0),o.mesh.cells.size);
   if(o.mesh.carbonCut)assert(o.largeFire&&o.charPiece)
  }
  peak=Math.max(peak,s.bodies.length);cuts+=s.coalCuts;
  if(i===1920)assert(s.bodies.every(b=>b.art.brittle)&&s.bodies.length===50);
  if(i>1920){
   counts.push(s.bodies.length);
   if(engine===game)assert(s.bodies.every(b=>b.art.carbon.fade==null))
  }
 }
 assert.equal(peak,50);assert.equal(cuts,48);assert.equal(seen.size,50);
 if(engine===game){
  assert(counts.every(n=>n===50));
  assert(s.bodies.every(b=>seen.has(b)&&s.engine.world.bodies.includes(b)&&
   b.area>s.size*s.size*engine.Shapes.Ash.config.autoArea));
  assert.equal(s.pbd.items.length,0)
 }else{
  assert.equal(s.bodies.length,0);assert(!s.engine.world.bodies.some(b=>seen.has(b)));
  assert(new Set(counts).size>=10);
  assert(s.pbd===s.grains&&s.pbd.items.length>50);
  assert(s.pbd.items.every(p=>p.cinder&&p.loadFactor===.26&&p.r>=2.61&&p.r<=3.33))
 }
 console.log('cuts, peak, remaining, grains',cuts,peak,s.bodies.length,s.pbd.items.length)
}
function protect(engine){
 reset();
 const s=new engine.Sandbox(600,400,60);
 s.gravity(0,0);
 const b=engine.Shapes.create(s,'wood','rectangle',{x:120,y:100,w:290,h:105},{seed:349});
 s.burnout(b);
 const tick=n=>{while(n-->0)s.tick()};
 tick(90);
 const [held,pin,dry,doused]=s.bodies.filter(b=>b.art.largeFire&&b.art.brittle&&b.area>670&&!b.art.carbon.node);
 assert(held&&pin&&dry&&doused);
 // Isolate one unspent site after a seam passes through the fuel mask.
 // The doused control must retain its irreversible damage but not reignite.
 for(const piece of [dry,doused]){
  const o=piece.art,i=o.charred.keys().next().value;
  o.charred.delete(i);
  if(piece===doused)o.quenched=new Map([[i,.68]]);
  engine.Shapes.Ash.properties(piece,o.mesh);
  assert(!o.brittle)
 }
 engine.RigidBodies.Body.setStatic(pin,true);
 s.hold(held,{...held.position},[held],0);
 tick(490);
 assert(s.bodies.includes(pin)&&s.bodies.includes(held)&&s.grab);
 s.release();s.paused=true;tick(500);
 assert(s.bodies.includes(held));
 s.paused=false;tick(550);
 assert(s.bodies.includes(pin)&&s.bodies.includes(doused)&&!doused.art.fire&&!doused.art.brittle);
 assert(dry.art.brittle);
 assert.equal(s.bodies.includes(held),engine===game);
 assert.equal(s.bodies.includes(dry),engine===game)
}
try{
 visual();
 // Preserve the v140 control and compare the same cuts with the live solver.
 for(const engine of [require('../tools/reference.cjs')(140),game]){
  cleanup(engine);protect(engine)
 }
}finally{Math.random=random}
