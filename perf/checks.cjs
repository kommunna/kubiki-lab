'use strict';
const fs=require('fs'),assert=require('node:assert/strict');
const {E,A,B,newScene,make}=require('./geometry.cjs'),{seed,counts}=require('./variant.cjs');
const res={},tick=(s,n)=>{while(n-->0)s.tick()},size=65;
seed();
{
 const s=new E.Sandbox(3600,2400,size);s.gravity(0,0);
 const b=A.create(s,'wood','rectangle',{x:450,y:200,w:720,h:480},{seed:349});s.burnout(b);
 for(let i=0;i<299;i++)s.add('cube',60+(i%40)*85,1000+85*Math.floor(i/40));
 const n=s.bodies.length,total=b.art.mesh.cells.size,mass=b.mass;
 assert.equal(n,300);
 tick(s,135);
 const chips=s.bodies.filter(b=>b.label==='wood');
 const ids=chips.flatMap(b=>Array.from(b.art.mesh.cells));
 assert.equal(ids.length,total);assert.equal(new Set(ids).size,total);assert(chips.length>25);
 assert(Math.abs(chips.reduce((a,b)=>a+b.mass,0)/mass-1)<1e-6);
 let picked=0;
 for(const p of chips){
  const at={...p.parts[1].position};
  if(s.pick(at)===p){s.hold(p,at,[p],0);if(s.grab?.members.has(p))picked++;s.release()}
 }
 const q=chips.sort((a,b)=>b.area-a.area)[0],before=s.bodies.length;
 const where={...q.position};
 s.hold(q,where,[q],0);s.move({x:where.x-100,y:where.y-90},80);tick(s,8);s.release();
 const moved=Math.hypot(q.position.x-where.x,q.position.y-where.y);
 const k=s.bodies.length;
 s.blast(q.position.x,q.position.y,false,false);tick(s,3);
 assert(!s.bodies.includes(q)||s.bodies.length!==k||s.pbd.items.length);
 res.over300={n,before,wood:chips.length,total,unique:new Set(ids).size,picked,moved,afterBlast:s.bodies.length,ash:s.pbd.items.length}
}
{
 const s=new E.Sandbox(960,600,60);
 const b=A.create(s,'wood','rectangle',{x:196,y:325,w:470,h:273},{seed:349});s.ignite(b);tick(s,640);
 B.setVelocity(b,{x:.43,y:-.09});const velocity={...b.velocity};
 const p={x:b.position.x+210,y:b.position.y};
 const before=s.snapshot(),copy=structuredClone(before);
 s.hold(b,p,[b],0);assert.equal(b.velocity.x,0);s.release();
 assert.deepEqual(before,copy);
 s.hold(b,p,[b],0);s.move({x:p.x-12,y:p.y-20},50);
 let n=0;while(s.bodies.length===1&&n++<640)s.tick();
 assert(s.grab?.parts.length===1&&s.bodies.length>1);
 const part=s.grab.parts[0],anchor={x:part.b.position.x-part.dx,y:part.b.position.y-part.dy};
 const anchorInside=A.materialPick(part.b,anchor);
 const split=counts(s);s.release();
 A.wetFuel(s,part.b,anchor);tick(s,20);const wet=!!part.b.art.damp?.size||!!part.b.art.quenched?.size;
 for(const q of [...s.bodies])s.burnout(q);tick(s,40);
 const hit=s.bodies[0];s.blast(hit.position.x,hit.position.y,false,false);tick(s,12);
 const after=s.snapshot(),end=counts(s);assert.deepEqual(before,copy);s.restore(before);
 assert.deepEqual(s.bodies[0].velocity,velocity);assert.equal(s.bodies[0].art.embers.size,copy.bodies[0].art.embers.size);
 s.restore(after);const redo=counts(s);for(const k of ['ash','cells','n'])assert.equal(redo[k],end[k]);
 res.history={velocity,anchorInside,wet,split,end,redo}
}
{
 const notch=[[[0,0],[12,0],[12,17],[20,17],[20,0],[34,0],[34,21],[0,21]]];
 const {s}=newScene([make(notch,640,550)],true),b=s.bodies[0],m=b.art.mesh;
 B.setStatic(b,true);
 const well=A.world(b,16-m.cx,17-m.cy),p=s.pbd.put(s,'ash',well.x,well.y-90,0,0);p.cinder=true;
 assert(!s.pick({x:well.x,y:well.y-20}));tick(s,230);
 res.notch={gap:well.y-p.y-p.r,grain:p.r,x:p.x-well.x};assert(Math.abs(res.notch.gap)<1);
}
{
 const s=new E.Sandbox(740,600,60),board=A.create(s,'wood','rectangle',{x:70,y:450,w:600,h:7},{seed:349});B.setStatic(board,true);
 for(let i=0;i<100;i++){const p=s.pbd.put(s,'ash',302+11*(i%10),170+11*Math.floor(i/10),0,1.9);p.cinder=true}
 tick(s,310);
 const row=()=>({height:board.bounds.min.y-Math.min(...s.pbd.items.map(p=>p.y)),leaked:s.pbd.items.filter(p=>p.y>board.bounds.max.y).length,active:s.pbd.workCount});
 const first=row();tick(s,120);const settled=row();s.gravity(9.81,90);tick(s,160);
 const left=s.pbd.items.filter(p=>p.x<160).length;
 assert(!settled.leaked&&left>75);res.ash={first,settled,left}
}
{
 const s=new E.Sandbox(980,600,60);
 const obstacle=A.create(s,'wood','rectangle',{x:760,y:170,w:7,h:400});B.setStatic(obstacle,true);
 const b=A.create(s,'wood','rectangle',{x:150,y:240,w:30,h:12});s.gravity(0,0);
 const p={...b.position};s.hold(b,p,[b],0);let right=0;
 for(let i=0;i<10;i++){s.move({x:945,y:300+i*2},5+15*i);s.tick();right=Math.max(right,...b.vertices.map(v=>v.x))}
 s.release();tick(s,20);const drag=b.position.x;B.setPosition(b,{x:375,y:320});B.setVelocity(b,{x:169,y:0});b.art.thrown=true;
 let max=0;for(let i=0;i<8;i++){s.tick();max=Math.max(max,...s.bodies.filter(x=>x!==obstacle).map(x=>x.position.x))}
 res.ccd={right,drag,max,wall:obstacle.bounds.min.x};assert(drag<760&&max<760)
}
{
 const r=[[[0,0],[40,0],[40,2],[0,2]]];
 const {s}=newScene([make(r,450,460,.1,3,1.34,.009)],true);
 let nonfinite=0,under=0;
 const tail=[];
 for(let i=0;i<320;i++){
  s.tick();for(const b of s.bodies){
   if(!Number.isFinite(b.position.x+b.position.y+b.angle))nonfinite++;
   under=Math.max(under,...b.vertices.map(v=>v.y-720))
  }
  if(i>=260)tail.push(s.bodies[0].position.y)
 }
 res.edge={nonfinite,under,jitter:Math.max(...tail)-Math.min(...tail),n:s.bodies.length};
 assert(!nonfinite&&under<3)
}
fs.writeFileSync(__dirname+'/raw/checks.json',JSON.stringify(res,null,1));console.log(res);
