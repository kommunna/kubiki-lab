'use strict';
// Shoot real iron blocks. All angles, positions and speeds refer to the
// unrotated specimen. No artificial pressure or hand-authored crack paths.
const assert=require('node:assert/strict');
const S=require('../physics'),{Body,Sleeping}=require('../vendor/matter.min');
function trial(grain,speed,options={}){
 const {w=240,h=155,side=false,reverse=false,angle=0,seed=12,shape='rectangle',offset=0}=options;
 const sim=new S(1100,900,60);sim.gravity(0,0);
 const b=sim.shapes.create(sim,'wood',shape,{x:450-w/2,y:400-h/2,w,h},{seed,settings:{grain}});
 const {mass}=b,{source}=b.art.sheet,count=b.art.mesh.cells.size;
 const co=Math.cos(angle),si=Math.sin(angle),sign=reverse?-1:1;
 const x=side?-sign*(w/2+32):offset,y=side?offset:-sign*(h/2+32);
 Body.setAngle(b,angle);
 const hammer=sim.add('iron',450+x*co-y*si,400+x*si+y*co);
 Body.setAngle(hammer,angle);
 Body.setVelocity(hammer,{x:sign*speed*(side?co:-si),y:sign*speed*(side?si:co)});
 let r,peak=0,front,displacement=0,advance=0;
 for(let i=0;i<12;i++){
  sim.tick();
  r??=b.art.flex;
  if(!r)continue;
  const c=r.cloud;
  for(let j=0;j<c.n;j++)displacement=Math.max(displacement,Math.hypot(c.dx[j],c.dy[j]));
  peak=Math.max(peak,r.peak);front=r.front;
  if(front){assert(front.advance>=advance);advance=front.advance}
 }
 const parts=sim.bodies.filter(b=>b.label==='wood');
 assert(Math.abs(parts.reduce((v,p)=>v+p.mass,0)-mass)<1e-6);
 assert.equal(parts.reduce((v,p)=>v+p.art.mesh.cells.size,0),count);
 assert(parts.every(p=>p.art.sheet.source===source&&Number.isFinite(p.position.x+p.position.y+p.angle)));
 const fraction=Math.min(...parts.map(p=>p.mass))/mass;
 return {peak,displacement,advance,front,parts,fraction,r}
}
module.exports=trial;
if(require.main===module){
 for(const grain of [0,45,90,135])assert(!trial(grain,10).front);
 const cross=trial(0,19),along=trial(90,19);
 assert(cross.displacement<along.displacement*.7&&cross.advance<along.advance);
 assert(along.advance<1&&cross.advance>0);
 assert.equal(trial(0,24).parts.length,1);
 assert.equal(trial(90,24).parts.length,2);
 for(const angle of [0,.62,Math.PI/2])for(const reverse of [false,true]){
  const opts={angle,reverse};
  const split=trial(90,30,opts),chip=trial(0,30,opts);
  assert.equal(split.front.mode,'split');
  assert.equal(chip.front.mode,'chip');
  assert(split.fraction>.3&&split.fraction<.51);
  assert(chip.fraction>0&&chip.fraction<.05);
  const [small,large]=chip.parts.slice().sort((a,b)=>a.mass-b.mass);
  assert(Math.hypot(small.position.x-large.position.x,small.position.y-large.position.y)>80,'chip left the notch');
  for(const {parts,front:f} of [chip,split]){
   assert.equal(parts.length,2);assert.equal(f.advance,1);
   assert.deepEqual(f.trail,f.guide);
   assert(!f.fork&&parts.every(b=>b.art.sheet.cuts.length===2))
  }
 }
 for(const grain of [45,135]){
  const {front:f,parts}=trial(grain,30);
  assert.equal(parts.length,2);
  assert.equal(f.mode,'split');
  const angle=grain*Math.PI/180;
  assert(Math.abs(((f.b[0]-f.a[0])*Math.cos(angle)+(f.b[1]-f.a[1])*Math.sin(angle))/f.size)>.96)
 }
 const paths=new Set();
 for(const seed of [1,2,7,12,42,61,73,91]){
  const {front:f}=trial(90,30,{seed});
  paths.add(JSON.stringify(f.trail));
  assert.equal(f.mode,'split');
  assert(f.trail.every(([t,h])=>Math.abs(h)<.17))
 }
 assert.equal(paths.size,8);
 for(const side of [true,false]){
  const opts={w:side?360:32,h:side?32:360,side};
  const {front:f,parts,r}=trial('auto',20,opts);
  assert.equal(f.mode,'split');assert(f.size>.96*r.width);assert.equal(parts.length,2);
  const flake=trial('auto',20,{...opts,side:!side});
  assert.equal(flake.front.mode,'chip');assert(flake.fraction<.04)
 }
 const ring=trial(90,23,{shape:'ring'});
 assert.equal(ring.parts.length,1);assert.equal(ring.front.mode,'split');
 assert.notEqual(ring.front.from.loop,ring.front.to.loop);
 assert(ring.front.size<ring.r.depth*.4&&ring.parts[0].art.torn);
 // A second impact on the same spot completes the stored path.
 for(const grain of [0,90]){
  // The higher drop at 90° leaves only a thin hinge in v111 (tested
  // separately in wood-debris). Leave a wider support for this case.
  const s=new S(900,600,60),b=s.add('wood',450,grain===90?110:65,0,0,{seed:12,settings:{grain}});
  for(let i=0;i<105;i++)s.tick();
  const f=b.art.flex.front,initial=f.advance;
  const saved=structuredClone(f.guide);assert(initial>0&&initial<1);
  const state=s.snapshot();s.restore(state);
  const part=s.bodies[0],restored=part.art.flex.front;
  Body.setPosition(part,{x:450,y:65});Sleeping.set(part,false);
  for(let i=0;i<105;i++)s.tick();
  assert.equal(s.bodies.length,2);assert.deepEqual(restored.trail,saved)
 }
 console.log('OK: impact, grain, rotation, reverse, chips, end splits, holes, repeat, undo, texture, mass')
}
if(require.main===module&&process.argv.includes('--sweep')){
 const counts={along:0,across:0,diagonal:0,corner:0};
 for(const [w,h,speed] of [[60,60,21],[340,32,22],[200,160,29],[30,330,21]]){
  for(const grain of [0,90,45,135])for(let i=0;i<12;i++){
   const offset=[.43,.30,.15,.02][i%4]*w*(i%3?-1:1);
   const {front,parts}=trial(grain,speed,{w,h,seed:i+1,angle:[0,.4,-.92][i%3],offset});
   assert.equal(parts.length,2);
   if(grain===90){assert.equal(front.mode,'split');counts.along++}
   else if(grain===0){assert.equal(front.mode,'chip');counts.across++}
   else if(front.mode==='split')counts.diagonal++;
   else{assert.equal(front.mode,'chip');counts.corner++}
  }
 }
 console.log(counts)
}
