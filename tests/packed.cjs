'use strict';
// Replay the random narrow-room cases as well as a wall-to-wall grid.
// Optionally pass the v102 checkout to print its errors first.
const assert=require('node:assert/strict'),path=require('node:path');
const grids=[
 [11,6,340],[11,8,340],[11,8,-340],[9,4,270],[11,8,340,40,36],
 [11,8,340,9],[7,1,210],[16,8,460,60]
];
function trial(S,M,seed,cols,rows,dx,steps=40,space=0,dy=0){
 const loose=seed!=null;
 let state=42+(seed||0);
 Math.random=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
 const s=new S(loose?1500:60*cols+space,800,60);
 if(!loose)s.gravity(9.81,0);
 const ix=loose?5:dx>0?Math.floor(cols*.25):cols-1-Math.floor(cols*.25);
 const b=s.add('cube',loose?675:30+ix*60+space*.5,770);
 for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){
  if(!i&&j===ix)continue;
  if(loose){
   const q=s.add('cube',675+71*(j-ix)+Math.random()*16,746-76*i+Math.random()*12);
   M.Body.setAngle(q,(Math.random()-.5)*1.5)
  }else s.add('cube',30+60*j+space*.5,770-60*i)
 }
 for(let i=0;i<(loose?280:210);i++)s.tick();
 const at={...b.position},origin=s.bodies.map(a=>a.position.y);
 s.hold(b,{...at},[b],0);
 let err=0,max=0,rise=0;
 for(let f=1;f<=steps+10;f++){
  const t=Math.min(1,f/steps),p={x:at.x+dx*t,y:Math.min(770,at.y+dy*t)};
  if(f<=steps)s.move(p,16*f);
  s.tick();
  err=Math.hypot(p.x-b.position.x,p.y-b.position.y);max=Math.max(max,err);
  for(let i=1;i<s.bodies.length;i++){
   const a=s.bodies[i];
   rise=Math.max(rise,origin[i]-a.position.y);
   assert(Number.isFinite(a.position.x+a.position.y));
   assert(a.position.x>=0&&a.position.x<=s.w&&a.position.y>=0&&a.position.y<=s.h)
  }
 }
 return [err,max,rise]
}
function measure(dir,check){
 const S=require(path.join(dir,'physics')),M=require('../tools/checkout.cjs')(dir);
 console.log('jam: final pointer error, max lag and greatest lift in px');
 for(const args of grids){
  const values=trial(S,M,null,...args);
  console.log('grid',args.join('/'),values.map(x=>x.toFixed(2)).join(' '));
  // A pressed block may yield after the pointer stops. Test the final
  // error and the entire stroke, as well as displacement of the pile.
  if(check)assert(values[0]<6&&values[1]<12&&values[2]>45)
 }
 for(let i=0;i<12;i++){
  const [dx,dy]=[[340,0],[360,-360],[0,-520],[180,-600],[-250,-400]][i%5];
  const values=trial(S,M,i,11,8,dx,40,0,dy);
  console.log('pile',i,dx,dy,values.map(x=>x.toFixed(2)).join(' '));
  if(check)assert(values[0]<2&&values[1]<40)
 }
}
if(process.argv[2])measure(path.resolve(process.argv[2]),false);
measure(path.resolve(__dirname,'..'),true);
{
 // A jam with a solid roof has no escape route. Do not clip through it,
 // move a fixed neighbour, or store a throw when the pointer is stopped.
 const S=require('../physics'),{Body}=require('../bodies');
 const s=new S(540,480,60),b=s.add('cube',90,450);
 const roof=s.shapes.create(s,'iron','rectangle',{x:0,y:390,w:540,h:30});
 Body.setStatic(roof,true);
 for(let j=0;j<9;j++)if(j!==1)s.add('cube',30+60*j,450);
 s.hold(b,{...b.position},[b],0);
 for(let f=1;f<=32;f++){s.move({x:90+8*f,y:450},f*16);s.tick()}
 s.release(700);
 assert.equal(roof.position.y,405);
 assert(b.position.x<110&&b.speed===0);
 for(const a of s.bodies)if(a!==roof)assert(a.position.y>442)
}
console.log('OK: both directions, loose heaps, fast swipe and sealed row');
