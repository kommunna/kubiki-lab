'use strict';
// Pass a v102 checkout as the first argument to replay both engines.
const assert=require('node:assert/strict'),path=require('node:path');
const cases=[
 // columns, rows, requested movement, pointer frames, loose pile
 [7,6,330,0,42],[7,6,420,-270,9],[11,8,360,-180,42],[9,1,300,0,1],
 [11,8,340,0,40,true],[11,8,360,-360,40,true],[11,8,0,-520,40,true]
];
function trial(S,Body,[cols,rows,dx,dy,frames,loose],seed){
 let state=seed;
 Math.random=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
 const s=new S(loose?3100:1500,800,60),x=loose?1575:675;
 const b=s.add('cube',x,770);
 for(let i=0;i<rows;i++)for(let j=-(cols>>1);j<=(cols>>1);j++){
  if(!i&&!j)continue;
  if(loose){
   const q=s.add('cube',x+71*j+Math.random()*16,746-76*i+Math.random()*12);
   Body.setAngle(q,(Math.random()-.5)*1.5)
  }else s.add('cube',x+60*j,770-60*i)
 }
 for(let i=0;i<(loose?280:210);i++)s.tick();
 const at={...b.position};
 s.hold(b,{...at},[b],0);
 let err=0,max=0,contact=false;
 for(let f=1;f<=frames+18;f++){
  const t=Math.min(1,f/frames),p={x:at.x+dx*t,y:Math.min(770,at.y+dy*t)};
  if(f<=frames)s.move(p,16*f);
  s.tick();
  if(s.engine.pairs.list.some(p=>p.isActive&&[p.collision.parentA,p.collision.parentB].includes(b)&&!p.collision.parentA.isStatic&&!p.collision.parentB.isStatic))contact=true;
  err=Math.hypot(p.x-b.position.x,p.y-b.position.y);
  max=Math.max(max,err)
 }
 return [err,max,contact]
}
function measure(dir,check){
 const S=require(path.join(dir,'physics')),M=require('../tools/checkout.cjs')(dir);
 console.log('drag: final and worst pointer error (px)');
 for(const [i,args] of cases.entries()){
  const [err,max,contact]=trial(S,M.Body,args,i<4?71:42+i-4);
  console.log(args.join('/'),err.toFixed(2),max.toFixed(2));
  if(check){
   assert(err<2);
   // One 300 px event crosses five blocks. It must first form a real
   // contact and continue under pressure, not jump to the last block.
   if(args[4]===1)assert(contact&&max>200&&max<300);
   else assert(max<12)
  }
 }
}
if(process.argv[2])measure(path.resolve(process.argv[2]),false);
measure(path.resolve(__dirname,'..'),true);
{
 // The row is trapped by a fixed wall. Pulling away must immediately
 // cancel any outstanding target, including after releasing the handle.
 const S=require('../physics'),{Body}=require('../bodies');
 const s=new S(900,600,60);s.gravity(0,0);
 const b=s.add('cube',90,300),row=[b];
 for(let i=1;i<=5;i++)row.push(s.add('cube',90+i*60,300));
 const end=row.at(-1);Body.setStatic(end,true);
 s.hold(b,b.position,[b],0);
 s.move({x:720,y:300},16);
 for(let f=0;f<10;f++)s.tick();
 assert.equal(end.position.x,390);
 for(let i=1;i<row.length;i++)assert(row[i].position.x-row[i-1].position.x>54);
 s.move({x:70,y:300},200);s.tick();
 assert(Math.abs(b.position.x-70)<.01);
 s.release(201);
 assert(Math.abs(b.velocity.x)<3);
 console.log('OK: blocked row, retreat and bounded release')
}
