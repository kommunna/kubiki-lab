'use strict';
// Compare live combustion against the last standalone release without
// touching either random stream. Only canvas upload is stubbed.
const assert=require('node:assert/strict'),fs=require('node:fs');
const {create,step}=require('./flame-scenes.js');
const before=require('../tools/reference.cjs')(142);
const game={Sandbox:require('../physics'),Shapes:require('../shapes'),RigidBodies:require('../bodies')};
const random=Math.random;
function fixture(E,key){
 let z=175;
 Math.random=()=>((z=Math.imul(z,1664525)+1013904223>>>0)/4294967296);
 return create(E,key)
}
function renderer(E){
 const html=fs.readFileSync(require.resolve('../versions/v142/test.html'),'utf8');
 const source=E===game?fs.readFileSync(require.resolve('../art.js'),'utf8'):
  [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)][19][1];
 const ctx={save(){},restore(){},drawImage(){},putImageData(){},
  createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}}};
 class OffscreenCanvas{getContext(){return ctx}}
 const v=new Function('Shapes','OffscreenCanvas',source.replace('return {badge,draw,range',
  'return {flames,firelight,badge,draw,range')+';return Art')(E.Shapes,OffscreenCanvas);
 return s=>{v.firelight(ctx,s.particles,s.size,s.t,s);return v.flames.get(s)}
}
function streams(){
 const scene=fixture(game,'large'),draw=[renderer(before),renderer(game)];
 const scores=[[],[]],feet=[[],[]],areas=[];
 for(let t=1;t<=360;t++){
  step(scene);
  for(const [index,paint] of draw.entries()){
   const f=paint(scene.s);
   if(t<90)continue;
   areas[index]=f.W*f.H;
   // Compare matched world coordinates on the lower half of the same slab.
   const sample=(x,y)=>f.light[Math.round(x/f.step+.5)+Math.round(y/f.step+.5)*f.W];
   let diff=0,power=0,best=-1,foot=0;
   for(let x=6;x<144;x+=3){
    let l=0,r=0;
    for(let y=231;y<=289;y+=3){
     const a=sample(270-x,y),b=sample(270+x,y);
     diff+=Math.abs(a-b);power+=a+b;
     if(y>=269){l+=a;r+=b}
    }
    if(l>best){best=l;foot=270-x}
    if(r>best){best=r;foot=270+x}
   }
   assert(power>0&&Number.isFinite(diff));
   scores[index].push(diff/power);feet[index].push(foot)
  }
 }
 const avg=a=>a.reduce((s,v)=>s+v,0)/a.length;
 const bins=feet.map(a=>new Set(a.map(x=>Math.floor((x-120)/30))).size);
 console.log('Mean mirror difference, 30 px bins of hottest foot, grid cells',scores.map(avg),bins,areas);
 assert(avg(scores[1])>avg(scores[0])*1.15);
 assert(bins[1]>=5);
 assert(areas[1]<areas[0]*.80)
}
function combustion(E,key){
 const scene=fixture(E,key),out=[];
 for(let t=0;t<118;t++){
  step(scene);
  const o=scene.objects[0].art;let mass=0,ages=0;
  for(const [id,age] of o.embers){mass+=id;ages+=age*(1+id)}
  out.push([o.embers.size,mass,ages,o.strength,scene.s.particles.length])
 }
 return out
}
function chips(E,key){
 const a=fixture(E,key),{s}=a;
 assert.equal(s.bodies.length,2);
 const removed=[],remove=s.remove;
 s.remove=function(p,...args){
  assert(p.area<=s.size**2*.105&&p.art.brittle&&!p.art.fire);
  removed.push([a.t,p.art.fade]);return remove.call(this,p,...args)
 };
 let fading=0,last=new Map();
 for(let t=1;t<=334;t++){
  step(a);
  for(const b of s.bodies)if(b.art.fade!=null){
   assert(b.art.fade>=0&&b.art.fade<=(last.get(b)??1));
   last.set(b,b.art.fade);fading++
  }
 }
 assert.equal(s.bodies.length,0);
 assert(s.pbd.items.length&&s.pbd.items.every(p=>p.cinder&&p.kind==='ash'&&p.loadFactor===.26));
 return {removed,fading}
}
function hold(){
 const a=fixture(game,'fade'),{s,objects:[b]}=a;
 while(!b.art.fade&&a.t<320)step(a);
 assert(b.art.fade>0&&b.art.fade<1);
 const snap=s.snapshot(),alpha=b.art.fade;
 s.paused=true;for(let i=0;i<70;i++)s.tick();
 assert.equal(b.art.fade,alpha);s.paused=false;
 s.hold(b,{...b.position},[b],0);for(let i=0;i<360;i++)s.tick();
 assert(s.grab&&s.bodies.includes(b)&&b.art.fade==null);
 s.release();for(let i=0;i<120;i++)s.tick();
 assert(s.bodies.includes(b));
 s.restore(snap);assert(s.bodies.some(q=>q.art.fade===alpha));
 for(let i=0;i<130;i++)s.tick();assert.equal(s.bodies.length,0)
}
function strike(speed){
 const {s,objects:[a,b],Body}=fixture(game,'fade');
 s.remove(b,true);
 const heavy=s.add('iron',a.bounds.min.x-s.size*.5-5,a.position.y);
 Body.setVelocity(heavy,{x:speed,y:0});
 for(let i=0;i<20;i++)s.tick();
 assert(s.bodies.includes(heavy));
 return s.bodies.includes(a)
}
try{
 const drop=chips(game,'fall'),slow=chips(game,'fade'),old=chips(before,'fall');
 console.log('Drop, no impact, archived drop',drop,slow,old);
 assert.equal(drop.fading,0);assert(drop.removed.every(([t])=>t<old.removed[0][0]));
 assert(slow.fading>=108&&slow.removed.every(([t,f])=>t>230&&f===0));
 assert(strike(.36));assert(!strike(5));hold();
 for(const key of ['large','wide']){
  assert.deepEqual(combustion(game,key),combustion(before,key));
  console.log(key,'118 matching steps of spread, fuel, strength and particle counts')
 }
 streams()
}finally{Math.random=random}
