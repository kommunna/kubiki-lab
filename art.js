'use strict';
const Art=(()=>{
const palette=[['#df8281','#c45555'],['#9dcc7b','#7bb254'],['#7892e0','#506ebe'],['#f0d071','#e1b543']];
function paint(c,kind,x,y,size,variant=0,t=0){
 c.save();c.translate(x,y);c.scale(size/100,size/100);c.translate(-50,-50);
 function fill(color){c.fillStyle=color;c.fill()}
 function rect(x,y,w,h,r,color){c.beginPath();c.roundRect(x,y,w,h,r);fill(color)}
 function circle(x,y,r,color){c.beginPath();c.arc(x,y,r,0,Math.PI*2);fill(color)}
 function grad(a,b){const g=c.createLinearGradient(10,0,78,98);g.addColorStop(0,a);g.addColorStop(1,b);return g}
 function path(d,col){c.fillStyle=col;c.fill(new Path2D(d))}
 function stroke(d,w,col){c.strokeStyle=col;c.lineWidth=w;c.lineCap='round';c.stroke(new Path2D(d))}
 if(kind==='wood'){
  rect(0,0,100,100,20,'#f7ce69');rect(0,10,100,90,20,grad('#f3b637','#efbd3e'));
  stroke('M19 34 C34 34 52 16 79 42',3.3,'#e79339');
  c.beginPath();c.ellipse(53,53,16,16.7,-.46,0,Math.PI*2);c.strokeStyle='#e69339';c.lineWidth=4;c.stroke();
  circle(53,53,6.6,'#e89338')
 }else if(kind==='ice'){
  rect(0,0,100,100,20,grad('#a5e1ec','#85c5e1'));rect(0,0,91,90,19,grad('#a1e8ed','#95dce8'));
  stroke('M17 33L36 14',11,'#ebfbfe');stroke('M31 44L56 20',9,'#d7f7fb')
 }else if(kind==='bomb'){
  stroke('M59 37 Q63 19 76 16',5,'#352f2e');
  c.save();c.translate(57,30);c.rotate(.48);rect(-10,-8,20,13,3,'#222326');c.restore();
  circle(43,61,36.5,grad('#39383b','#1f2022'));stroke('M15 57Q17 41 31 37',6,'#49494c');
  c.save();c.translate(79,13);c.rotate(t*4+.26);path('M0 -12 L3 -4 12 -2 5 3 6 11 0 6 -7 10 -6 2 -12 -3 -4 -4 Z','#f6bf43');circle(0,0,3,'#ffec92');c.restore()
 }else if(kind==='fire'){
  path('M53 1 C68 10 71 29 69 44 Q78 39 80 27 C106 61 91 98 51 99 C13 100 -9 63 28 25 Q28 42 37 47 C32 28 50 12 53 1Z','#d65049');
  path('M56 33 Q57 49 67 62 C82 87 55 103 36 90 Q19 77 35 55 L43 66 Q43 47 56 33Z','#f4bd3b')
 }else{
  rect(0,0,100,100,20,kind==='gold'?grad('#ffe986','#dd8c12'):grad(...palette[variant]));
  if(kind==='gold'){
   path('M54 10 Q51 42 15 50 Q50 55 54 89 Q60 53 89 50 Q58 43 54 10','#fff4ba')
  }
 }
 c.restore()
}
function badge(canvas,kind){
 const c=canvas.getContext('2d');c.clearRect(0,0,canvas.width,canvas.height);paint(c,kind,64,64,112);
}
function draw(c,sim,preview){
 const {w,h,bodies,particles,rings,size:s}=sim;
 c.clearRect(0,0,w,h);
 for(let b of bodies){
  const {x,y}=b.position,dist=h-y-s/2;if(dist>s*2)continue;
  c.save();c.translate(x,h);c.scale(s*1.35,Math.max(4,s*.17));c.globalAlpha=.22*Math.max(.1,1-dist/(s*2));
  const g=c.createRadialGradient(0,0,0,0,0,1);g.addColorStop(0,'#614528');g.addColorStop(1,'#61452800');c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();
 }
 for(let b of bodies){
  const {x,y}=b.position,o=b.art;
  c.save();c.translate(x,y);c.rotate(b.angle);
  if(o.kind==='ice')c.globalAlpha=1-o.heat*.6;
  if(o.fire)c.globalAlpha=Math.min(1,o.life*2);
  if(o.kind==='bomb'){
   let d=o.s*.89;c.save();c.translate(0,0);c.scale(d/73,d/73);paint(c,'bomb',7,-11,100,0,sim.t);c.restore();
  }else paint(c,o.kind,0,0,o.s,o.color,sim.t);
  if(o.fire){
   c.fillStyle='rgba(102,42,11,'+(.68-o.life*.115)+')';c.beginPath();c.roundRect(-s/2,-s/2,s,s,.2*s);c.fill();
  }
  c.restore();
  if(o.kind==='bomb'){
   c.lineWidth=.043*s;c.lineCap='round';c.strokeStyle=o.fuse<1?'#ff7850':'#f6c559';
   c.beginPath();c.arc(x,y,s*.31,-Math.PI/2,Math.PI*(o.fuse*2/3-.5));c.stroke();
   c.textAlign='center';c.textBaseline='middle';c.font='900 '+s*.33+'px Nunito, sans-serif';c.fillStyle='#fffcf3';c.fillText(Math.ceil(o.fuse),x,y+1);
  }
 }
 for(const r of rings){
  c.strokeStyle='rgba(255,154,38,'+(.65-r.t*1.65)+')';c.lineWidth=2+s*(.39-r.t)*.32;
  c.beginPath();c.arc(r.x,r.y,s*(.42+7*r.t),0,Math.PI*2);c.stroke()
 }
 for(let p of particles){
  const f=p.life/p.total,rad=p.r*(.28+f*.8);
  c.globalAlpha=Math.min(1,f*3)*.84;
  c.fillStyle=p.type==='steam'?'#9adbe9':p.type==='ash'?'#72544a':p.type==='spark'?'#ffae22':f>.75?'#ffcf36':f>.4?'#ff8024':'#e24631';
  c.beginPath();c.arc(p.x,p.y,rad,0,Math.PI*2);c.fill()
 }
 c.globalAlpha=1;
 if(preview){c.globalAlpha=.43;paint(c,preview.kind,preview.x,preview.y,preview.kind==='fire'?s*.57:s);c.globalAlpha=1}
}
return {badge,draw};
})();
