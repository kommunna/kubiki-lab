'use strict';
// Probe the production field. Only canvas upload is stubbed.
const assert=require('node:assert/strict'),fs=require('node:fs');
const {create,step}=require('./flame-scenes.js');
const game={Sandbox:require('../physics'),Shapes:require('../shapes'),RigidBodies:require('../bodies')};
const code=fs.readFileSync(require.resolve('../art.js'),'utf8');
const ctx={save(){},restore(){},drawImage(){},putImageData(){},
 createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}}};
class Canvas {getContext(){return ctx}}
function paint(soft=true,mobile=false){
 const src=code.replace('return {badge,draw,range','return {firelight,flames,plume,badge,draw,range');
 const view=new Function('Shapes','OffscreenCanvas','matchMedia',src+';return Art')(game.Shapes,Canvas,()=>({matches:mobile}));
 assert.equal(view.plume.softSides,true);view.plume.softSides=soft;
 return s=>{
  const rng=Math.random;Math.random=()=>{throw Error('renderer used simulation RNG')};
  try{view.firelight(ctx,s.particles,s.size,s.t,s)}finally{Math.random=rng}
  return view.flames.get(s)
 }
}
function setup(key,n=0){
 let z=175;Math.random=()=>((z=Math.imul(z,1664525)+1013904223>>>0)/4294967296);
 const t=create(game,key);while(n--)step(t);return t
}
function impulse(){
 const t=setup('large',100),a=paint(),b=paint(),path=[];
 let last=Infinity;
 for(let i=-16;i<=56;i++){
  step(t);const ref=a(t.s),f=b(t.s);
  if(i<0)continue;
  let m=0,cx=0,cy=0,peak=0;
  for(let y=1;y<f.H-1;y++)for(let x=1;x<f.W-1;x++){
   const k=y*f.W+x,X=(x-.5)*f.step,Y=(y-.5)*f.step;
   // One small heat impulse in the old field. All active emitters stay on.
   if(!i)f.prev[k]=Math.min(1.23,f.prev[k]+.72*Math.max(0,1-((X-172)**2+(Y-277)**2)/270));
   const v=Math.max(0,f.prev[k]-ref.prev[k]);
   m+=v;cx+=v*X;cy+=v*Y;peak=Math.max(peak,v)
  }
  cx/=m;cy/=m;
  assert(peak>.015&&cy<last&&(!i||last-cy<9),'discontinuity at tick '+i);
  if(!(i%8))path.push([Math.round(cx),Math.round(cy)]);
  last=cy
 }
 console.log('impulse x,y (px, 8 ticks apart)',JSON.stringify(path));
 assert(path[0][1]>270&&path[4][1]>151&&path[5][1]<151&&path[7][1]<100&&path[7][0]>220)
}
function sensitivity(){
 const t=setup('large',112),{s,Body,objects:[body]}=t;
 const v=paint(),w=paint(),r=paint(),slow=paint();
 const p={...body.position};
 let diff=0,n=0,left=0,right=0;
 for(let i=-10;i<8;i++){
  s.t+=1/60;
  Body.setVelocity(body,{x:0,y:0});Body.setAngularVelocity(body,0);const a=v(s);
  Body.setVelocity(body,{x:i<0?0:4,y:0});const b=w(s);
  body.timeScale=.5;Body.setVelocity(body,{x:i<0?0:8,y:0});const h=slow(s);
  body.timeScale=1;Body.setVelocity(body,{x:0,y:0});
  Body.setAngularVelocity(body,i<0?0:.036);const c=r(s);
  if(i!==7)continue;
  assert.deepEqual(p,body.position);
  assert.deepEqual(b.skin,a.skin);
  assert.deepEqual(b.prev,h.prev,'body time scale');
  for(let y=1;y<a.H;y++)for(let x=1;x<a.W;x++){
   const k=y*a.W+x;
   if(a.skin[k]<.9||Math.abs((y-.5)*a.step-p.y)>32||Math.abs((x-.5)*a.step-p.x)>90)continue;
   diff+=Math.abs(b.prev[k]-a.prev[k]);n++
  }
  const j=Math.round((p.y/a.step+.5)/a.grid)*a.nx;
  for(const d of [-72,72]){
   const k=j+Math.round(((p.x+d)/a.step+.5)/a.grid);
   if(d<0)left=c.fy[k]-a.fy[k];else right=c.fy[k]-a.fy[k]
  }
 }
 console.log('fixed pose, samples, mean delta, rotational delta',n,...[diff/n,left,right].map(v=>v.toFixed(4)));
 assert(n>100&&diff/n>.012&&left<-.25&&right>.25)
}
function scenarios(){
 const a=paint(),b=paint(false);
 let tone=false;
 for(const [key,n] of Object.entries({large:156,drag:218,corner:162,spin:133,turn:360,wind:244,water:255,split:150,pair:310})){
  const t=setup(key),o=t.objects[0];let max=0;
  for(let i=0;i<n;i++){
   step(t);const f=a(t.s),bright=b(t.s);
   if(!f)continue;
   assert.deepEqual(f.prev,bright.prev,key+' tone changed transport');
   if(i%20===0){
    assert(f.prev.every(Number.isFinite));
    if(!tone&&f.light.some((v,k)=>v<bright.light[k]-.01))tone=true
   }
   if(key==='drag'&&i===83)assert(t.s.grab&&o.velocity.x>5);
   if(key==='drag'&&i===101)assert(t.s.grab&&Math.abs(o.velocity.x)<.01&&o.position.x>390);
   if(key==='corner'||key==='spin')max=Math.max(max,Math.abs(o.angularVelocity));
   if(key==='turn'){
    if(i===85)assert(f.bx>0&&f.by<-.8&&f.gy<-.95&&f.gx>0);
    if(i===105)assert(f.bx>.9&&Math.abs(f.by)<.1);
    if(i===177)assert(f.by>0&&f.bx>.8);
    if(i===359)assert(!f.bx&&!f.by&&!f.gx&&!f.gy)
   }
   if(key==='pair'&&i===309)assert.equal(f.groups,2)
  }
  if(key==='corner'||key==='spin')assert(max>.02);
  console.log(key,'both tones',n)
 }
 assert(tone)
}
function extinguish(){
 const t=setup('one',92),{s,objects:[b]}=t,draw=paint(true,true);
 for(let i=0;i<18;i++){step(t);draw(s)}
 for(let y=-.45;y<.51;y+=.16)for(let x=-.45;x<.51;x+=.16){
  game.Shapes.wetFuel(s,b,{x:b.position.x+s.size*x,y:b.position.y+s.size*y})
 }
 assert(!b.art.fire);
 let dark=0;
 for(let i=0;i<150;i++){
  step(t);const f=draw(s);
  assert(!b.art.fire&&!f.skin.some(v=>v>0));
  const lit=f.prev.some(v=>v>0);
  if(!lit&&!dark)dark=i+1;
  if(dark)assert(!lit,'wake reignited')
 }
 console.log('empty wake since tick',dark);
 assert(dark>0&&dark<90)
}
const random=Math.random;
try{impulse();sensitivity();extinguish();scenarios()}finally{Math.random=random}
