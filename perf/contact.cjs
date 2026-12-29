'use strict';
const fs=require('fs'),{newScene,make,B,A}=require('./geometry.cjs'),rows=[];
const tick=(s,n)=>{while(n-->0)s.tick()};
for(const compact of [false,true]){
 for(const gap of [1.32,2.4]){
  const edge=16+gap;
  const {s}=newScene([make([[[0,0],[16,0],[16,20],[0,20]]],450,450),make([[[edge,0],[edge+16,0],[edge+16,20],[edge,20]]],450+edge*65/18,450)],compact);
  for(const b of s.bodies)B.setStatic(b,true);
  const x=(s.bodies[0].bounds.max.x+s.bodies[1].bounds.min.x)/2;
  const p=s.pbd.put(s,'ash',x,340,0,.2);p.cinder=true;
  tick(s,260);rows.push({compact,name:'gap',gap:gap*65/18,diameter:p.r*2,y:p.y,passed:p.y>500})
 }
 {
  const shape=[[[0,0],[5,0],[5,30],[20,30],[20,33],[0,33]]];
  const {s}=newScene([make(shape,550,550)],compact),base=s.bodies[0],m=base.art.mesh;
  B.setStatic(base,true);
  const q=A.world(base,13-m.cx,30-m.cy);
  const chip=A.create(s,'wood','rectangle',{x:q.x-12,y:q.y-41,w:24,h:12},{seed:349});
  const x=chip.position.x,tail=[],gaps=[];
  for(let i=0;i<350;i++){s.tick();if(i>=290){tail.push(chip.position.y);gaps.push(q.y-chip.bounds.max.y)}}
  rows.push({compact,name:'ledge',slip:chip.position.x-x,low:Math.min(...gaps),high:Math.max(...gaps),jitter:Math.max(...tail)-Math.min(...tail)})
 }
 {
  const data=require('./raw/poses.json').pile.slice(0,32).map((a,i)=>({...a,x:455+(i%8)*51,y:696-26*Math.floor(i/8),vx:0,vy:0,angle:0}));
  const {s}=newScene(data,compact);
  const press=A.create(s,'wood','rectangle',{x:350,y:452,w:550,h:52},{seed:349});
  const p={...press.position};s.hold(press,p,[press],0);
  let under=0,penetration=0,deep=0;
  for(let i=0;i<150;i++){
   if(i<65)s.move({x:p.x+45*Math.min(1,i/55),y:p.y+152*Math.min(1,i/55)},i*1000/60);
   if(i===65)s.release(i*1000/60);
   s.integrate();
   for(const b of s.bodies)under=Math.max(under,...b.vertices.map(q=>q.y-720));
   for(const z of s.engine.pairs.list)if(z.isActive){penetration=Math.max(penetration,z.collision.depth);if(i>130)deep=Math.max(deep,z.collision.depth)}
  }
  rows.push({name:'press',compact,n:s.bodies.length,under,penetration,deep})
 }
}
console.log(rows);fs.writeFileSync(__dirname+'/raw/contact.json',JSON.stringify(rows))
