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
 }else if(kind==='sponge'){
  rect(0,0,100,100,21,grad('#ef9943','#d97930'));
  rect(1,0,97,88,20,grad('#ffe681','#f5b444'));
  for(const [a,b,r] of [[17,21,7],[41,14,4],[67,24,10],[84,44,4],[47,41,7],[20,57,9],[64,69,6],[85,65,5],[38,72,3]]){
   circle(a,b+2,r,'#ffe79d');circle(a,b,r,'#d7893c');circle(a,b+1,r*.7,'#eaa14b')
  }
 }else if(kind==='slime'){
  rect(0,1,100,99,26,grad('#83e5bb','#2ca88c'));
  rect(2,2,94,87,24,grad('#bdf896','#50d1a2'));
  path('M7 64 Q18 75 29 62T52 64T76 63Q87 55 95 59V69Q92 91 69 91H26Q6 89 7 64Z','#34b99699');
  stroke('M14 32Q14 14 33 14',7,'#efffd9');
  circle(68,31,9,'#b3f5b6');circle(70,29,4,'#e2ffd7');circle(44,55,5,'#c7ffbf')
 }else if(kind==='wax'){
  rect(1,0,98,100,19,grad('#ffe9ca','#e29a79'));
  path('M1 22Q1 0 21 0H79Q99 0 99 22V43C87 35 92 68 78 68C66 68 75 34 61 34C48 34 59 52 43 53C30 53 40 29 26 29C15 29 21 56 1 49Z','#fff2da');
  stroke('M12 19Q17 8 33 9',5,'#fffdf7');
  stroke('M79 44V56',5,'#fffdf7');stroke('M18 82H52',4,'#ffdebe')
 }else if(kind==='powder'){
  rect(0,0,100,100,19,grad('#7a6a87','#3c354b'));
  rect(3,3,94,84,17,grad('#9886a3','#595067'));
  path('M6 74Q23 70 35 54T64 52Q84 71 94 74V81Q91 91 77 91H22Q8 91 6 74Z','#362f40');
  for(const [a,b,r] of [[23,68,6],[37,58,5],[32,78,4],[50,68,6],[60,53,4],[71,66,5],[78,80,4],[21,47,3],[56,80,3]])circle(a,b,r,'#696073');
  path('M67 8L71 21L83 25L71 29L67 41L63 29L51 25L63 21Z','#ffcf66');
  stroke('M35 21L42 31M26 32L32 35',4,'#ffab5d')
 }else if(kind==='coal'){
  rect(0,0,100,100,20,'#282634');
  path('M4 23L24 3H71L93 20L69 39L34 35L17 54Z','#575567');
  path('M34 35L69 39L78 62L55 87L23 72L17 54Z','#3c3b4e');
  path('M72 41L94 23L98 72L78 62Z','#474557');
  path('M7 29L17 54L23 73L6 78Z M26 76L57 91L81 67L91 87L74 96L22 95Z','#333140');
  stroke('M16 21L29 10H51',4,'#868398');
  stroke('M37 39L59 42',3,'#696779')
 }else if(kind==='ash'){
  path('M0 91Q12 57 20 57Q31 54 37 32Q58 -10 71 38Q75 56 83 53Q94 59 100 91Z','#898581');
  path('M3 88Q21 61 33 66T59 47Q80 49 98 88Z','#aca69c');
  for(const [a,b] of [[44,34],[26,61],[53,57],[71,64],[63,36]])circle(a,b,7,'#716c69')
 }else if(kind==='ice'){
  rect(0,0,100,100,20,grad('#a5e1ec','#85c5e1'));rect(0,0,91,90,19,grad('#a1e8ed','#95dce8'));
  stroke('M17 33L36 14',11,'#ebfbfe');stroke('M31 44L56 20',9,'#d7f7fb')
 }else if(kind==='bomb'){
  stroke('M59 37 Q63 19 76 16',5,'#352f2e');
  c.save();c.translate(57,30);c.rotate(.48);rect(-10,-8,20,13,3,'#222326');c.restore();
  circle(43,61,36.5,grad('#39383b','#1f2022'));stroke('M15 57Q17 41 31 37',6,'#49494c');
  c.save();c.translate(79,13);c.rotate(t*4+.26);path('M0 -12 L3 -4 12 -2 5 3 6 11 0 6 -7 10 -6 2 -12 -3 -4 -4 Z','#f6bf43');circle(0,0,3,'#ffec92');c.restore()
 }else if(kind==='glass'){
  rect(1,1,98,98,10,grad('#e6f9ffbb','#90cfddba'));
  c.lineWidth=4;c.strokeStyle='#7cb6c8';c.stroke();
  rect(7,7,86,86,6,'#f8feff65');
  path('M7 56L55 7H79L7 80Z M22 93L93 22V31L31 93Z','#ffffffbe');
  stroke('M12 38 V13 H38 M66 88H88V66',3,'#fff');
  stroke('M76 45V63 M67 54H85',3.3,'#70a5bb')
 }else if(kind==='brick'){
  rect(-12.5,16,125,68,9,'#a84332');
  rect(-12.5,16,125,56,9,grad('#f29364','#d35d42'));
  stroke('M-3 21H102',3,'#ffa986');
  for(const x of [13,50,87]){
   rect(x-10,30,20,29,6,'#ec9369');rect(x-10,28,20,28,6,'#9b3e31');
   rect(x-10,35,20,21,5,'#b34c37')
  }
 }else if(kind==='iron'){
  rect(0,0,100,100,18,grad('#9faabd','#54606e'));
  rect(2,1,94,91,16,grad('#d6dce5','#8793a7'));
  path('M3 53L53 2H68L3 68Z M21 91L95 17V26L30 91Z','#ffffff37');
  for(let x of [16,81])for(let y of [16,77]){
   circle(x,y+2,6,'#ffffff87');circle(x,y,6,'#6c7889')
  }
 }else if(kind==='rubber'){
  rect(0,0,100,100,24,'#7740ac');
  rect(0,0,98,92,24,grad('#c093ec','#9456cc'));
  stroke('M14 30 Q18 13 34 13',6,'#daaefa');
  stroke('M22 64 Q33 33 49 56T78 48',9,'#7138a2');
  stroke('M22 60 Q33 29 49 52T78 44',8,'#efd4ff')
 }else if(kind==='magnet'){
  c.save();c.translate(50,50);c.rotate(.48);c.translate(-50,-50);
  c.lineCap='butt';
  stroke('M18 10V54A32 32 0 0 0 50 86',26,'#d94c45');
  stroke('M50 86A32 32 0 0 0 82 54V10',26,'#506bc9');
  stroke('M18 9V27M82 9V27',26,'#cbd4da');
  stroke('M12 12V24M76 12V24',6,'#eff3f6');
  stroke('M12 31V56Q12 78 34 88 M62 91Q88 83 88 55V31',5,'#ffffff49');
  c.restore()
 }else if(kind==='spring'){
  rect(3,83,94,16,6,'#bb4437');rect(3,80,94,12,5,'#ed6a58');
  const stretch=1-Math.max(0,variant)*.32;
  c.save();c.translate(0,82*(1-stretch));c.scale(1,stretch);
  for(let y=72;y>10;y-=18){
   stroke('M23 '+y+'q30 -20 54 -4',7,'#364c9b');
   stroke('M77 '+(y-4)+'q-22 13 -54 -14',8,'#6388df')
  }
  rect(5,2,90,11,5,'#3351a1');rect(5,0,90,8,4,'#7c9bea');c.restore()
 }else if(kind==='nail'){
  c.translate(50,50);c.rotate(.72);c.translate(-50,-50);
  path('M41 12H59L58 80L50 104L42 80Z',grad('#bbc7d4','#626c7c'));
  stroke('M46 23V78',4,'#e1eaf2');
  rect(21,0,58,18,6,'#535e6c');rect(21,-4,58,16,6,grad('#d6e0e9','#8192a3'));
  stroke('M28 0H63',3,'#f5faff')
 }else if(kind==='balloon'){
  stroke('M50 72C62 83 39 88 47 99',3.3,'#8e7c6c');
  c.translate(50,37);latex(c,variant)
 }else if(kind==='water'){
  path('M50 1C40 17 12 43 12 63A38 36 0 0 0 88 63C88 43 60 17 50 1Z',grad('#7cdaf6','#368ce1'));
  stroke('M27 58 Q27 78 46 83',8,'#c7f5ff');
  circle(33,43,4,'#e1faff')
 }else if(kind==='wind'){
  stroke('M9 35H52C70 35 71 8 56 8Q46 8 45 18',9,'#61b5b3');
  stroke('M25 51H79C100 51 98 27 88 27Q81 27 80 32',9,'#3b959c');
  stroke('M8 67H57C76 67 76 91 61 91Q52 91 51 84',9,'#82c8c0')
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
 const c=canvas.getContext('2d');c.clearRect(0,0,canvas.width,canvas.height);paint(c,kind,64,64,kind==='brick'?98:112);
}
function range(c,p,r,zoom){
 c.save();c.beginPath();c.arc(p.x,p.y,r,0,Math.PI*2);
 c.fillStyle='#459af60b';c.fill();
 c.setLineDash([6/zoom,5/zoom]);c.lineWidth=1.5/zoom;c.strokeStyle='#427ec5b0';c.stroke();c.restore()
}
function fragment(c,o){
 const w=o.width*o.s,h=o.height*o.s;
 c.save();c.translate(-w/2,-h/2);c.scale(w/100,h/100);
 c.fillStyle='#9f4332';c.beginPath();c.roundRect(0,0,100,100,12);c.fill();
 c.fillStyle='#dc7350';c.beginPath();c.roundRect(0,0,100,87,12);c.fill();
 c.lineCap='round';c.lineJoin='round';
 c.strokeStyle='#ffa882';c.lineWidth=5;c.stroke(new Path2D('M11 7H88'));
 c.strokeStyle='#853827';c.lineWidth=5;
 c.stroke(new Path2D('M50 1L41 34L56 45L39 66L44 92 M54 47L72 37L78 23'));
 c.lineWidth=2;c.strokeStyle='#ffae7e';c.stroke(new Path2D('M45 37L60 45L43 67'));
 c.restore()
}
// A smooth density field with one contour per connected body of water.
// Each crossing belongs to one grid edge, shared between neighbouring cells.
let field;
function waterLayer(c,water){
 if(!water.drops.length)return;
 const step=water.spacing,cell=step/3,pad=7;
 let x0=Infinity,y0=Infinity,x1=0,y1=0;
 for(const p of water.drops){
  x0=Math.min(p.x,x0);x1=Math.max(p.x,x1);y0=Math.min(p.y,y0);y1=Math.max(p.y,y1)
 }
 x0=Math.floor(x0/cell)-pad;y0=Math.floor(y0/cell)-pad;
 const w=Math.ceil(x1/cell)-x0+pad+1,h=Math.ceil(y1/cell)-y0+pad+1,n=w*h;
 if(!field||field.v.length<n){
  const cap=Math.ceil(n*1.25);
  field={v:new Float32Array(cap),links:new Int32Array(2*cap),starts:[],cells:[]}
 }
 const {v,links,starts,cells}=field;
 const radius=5.8,inv=1/(radius*radius),level=.69;
 // Record occupied cells to avoid a full-screen pixel pass on large displays.
 for(const p of water.drops){
  const u=p.x/cell-x0,t=p.y/cell-y0;
  for(let y=Math.ceil(t-radius);y<=t+radius;y++){
   const k=1-(y-t)*(y-t)*inv;
   for(let x=Math.ceil(u-radius);x<=u+radius;x++){
    const f=k-(x-u)*(x-u)*inv;
    if(f<=0)continue;
    const i=y*w+x;
    if(!v[i])cells.push(i);
    v[i]+=f*f*f
   }
  }
 }
 const path=new Path2D();
 for(const i of cells){
  const code=(v[i]>=level?1:0)|(v[i+1]>=level?2:0)|(v[i+w+1]>=level?4:0)|(v[i+w]>=level?8:0);
  if(!code||code===15)continue;
  const top=i*2,left=top+1,right=left+2,bottom=top+2*w;
  function link(a,b){links[a]=b;starts.push(a)}
  switch(code){
   case 1:link(left,top);break;
   case 2:link(top,right);break;
   case 3:link(left,right);break;
   case 4:link(right,bottom);break;
   case 5:link(left,top);link(right,bottom);break;
   case 6:link(top,bottom);break;
   case 7:link(left,bottom);break;
   case 8:link(bottom,left);break;
   case 9:link(bottom,top);break;
   case 10:link(top,right);link(bottom,left);break;
   case 11:link(bottom,right);break;
   case 12:link(right,left);break;
   case 13:link(right,top);break;
   case 14:link(top,left);break
  }
 }
 for(const start of starts){
  if(!links[start])continue;
  let a=start;
  do{
   const i=a>>1,vertical=a&1;
   const f=(level-v[i])/(v[i+(vertical?w:1)]-v[i]);
   const x=(x0+i%w+(vertical?0:f))*cell,y=(y0+Math.floor(i/w)+(vertical?f:0))*cell;
   if(a===start)path.moveTo(x,y);else path.lineTo(x,y);
   const next=links[a];links[a]=0;a=next
  }while(a&&a!==start);
  path.closePath()
 }
 for(const i of cells)v[i]=0;
 starts.length=cells.length=0;
 c.save();
 const blue=c.createLinearGradient(0,y0*cell,0,y1);
 blue.addColorStop(0,'#83e3fbbf');blue.addColorStop(1,'#329ee7ce');
 c.fillStyle=blue;c.fill(path,'evenodd');
 c.clip(path,'evenodd');c.lineJoin='round';
 c.lineWidth=step*.48;c.strokeStyle='#c2f6ffc9';c.stroke(path);
 c.translate(0,-step*.24);c.lineWidth=step*.18;c.strokeStyle='#73d7f58a';c.stroke(path);
 c.restore()
}
function heated(c,o,t){
 const h=o.heat,s=o.s,hot=Math.max(0,(h-.44)/.56);
 const x=o.hotX||0,y=o.hotY||0;
 if(hot>0){
  const glow=c.createRadialGradient(x*s,y*s,s*.1,x*s*.52,y*s*.52,s*.91);
  glow.addColorStop(0,'rgba(255,94,14,'+hot*(.46+.04*Math.sin(t*7))+')');
  glow.addColorStop(1,'rgba(255,120,23,0)');
  c.fillStyle=glow;c.fillRect(-s*1.3,-s*1.3,s*2.6,s*2.6)
 }
 paint(c,'iron',0,0,s);
 c.save();c.scale(s/100,s/100);
 c.globalAlpha=Math.min(.98,h*2.3);
 const g=c.createRadialGradient(x*100,y*100,1,x*100,y*100,36+80*h);
 g.addColorStop(0,'rgb(255,'+Math.round(68+161*hot)+','+Math.round(32+84*hot)+')');
 g.addColorStop(.47,'rgba(246,'+Math.round(37+101*hot)+',18,.94)');
 g.addColorStop(1,'rgba(164,38,19,'+(.03+.54*h*h)+')');
 c.fillStyle=g;c.beginPath();c.roundRect(-50,-50,100,100,18);c.fill();
 c.strokeStyle='#ffed9f';c.lineWidth=2;c.globalAlpha=hot*.86;
 c.beginPath();c.roundRect(-47,-48,92,89,16);c.stroke();
 c.globalAlpha=h*.8;
 for(const x of [-34,31])for(const y of [-34,27]){
  c.beginPath();c.arc(x,y,6,0,2*Math.PI);c.fillStyle='#b43718';c.fill();
  c.beginPath();c.arc(x,y-1,4,0,2*Math.PI);c.fillStyle='#ffb443';c.fill()
 }
 c.restore()
}
function latex(c,variant){
 const [light,dark]=palette[variant];
 const g=c.createRadialGradient(-12,-19,1,1,2,43);
 g.addColorStop(0,light);g.addColorStop(.64,dark);g.addColorStop(1,dark);
 c.fillStyle=dark;c.beginPath();c.moveTo(0,32);c.lineTo(-5,42);c.quadraticCurveTo(0,44,5,42);c.closePath();c.fill();
 c.beginPath();c.moveTo(0,36);c.bezierCurveTo(-15,36,-32,14,-32,-5);
 c.bezierCurveTo(-32,-46,32,-46,32,-5);c.bezierCurveTo(32,14,15,36,0,36);
 c.fillStyle=g;c.fill();
 c.lineCap='round';c.lineWidth=5;c.strokeStyle='#ffffff96';c.beginPath();
 c.moveTo(-21,-7);c.quadraticCurveTo(-20,-19,-10,-22);c.stroke();
 c.fillStyle='#ffffff84';c.beginPath();c.arc(-4,-24,2.1,0,Math.PI*2);c.fill();
 c.lineWidth=2.3;c.strokeStyle='#66372c61';c.beginPath();c.moveTo(-3,36);c.lineTo(3,36);c.stroke()
}
function attachments(c,sim){
 for(const f of sim.balloons){
  const a=f.owner.position,b=f.orb.position,r=f.orb.circleRadius,s=sim.size;
  const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1;
  const slack=Math.max(0,1-d/(1.6*s)),bow=f.fan*slack*s*.68;
  const endX=b.x-dx/d*r*1.12,endY=b.y-dy/d*r*1.12;
  const start=Math.min(d*.62,f.owner.art.s*.37);
  const x=a.x+dx/d*start,y=a.y+dy/d*start;
  c.save();c.lineCap='round';c.strokeStyle='#695b50c4';c.lineWidth=Math.max(1.2,s*.023);
  c.beginPath();c.moveTo(x,y);c.quadraticCurveTo((x+endX)/2-dy/d*bow,(y+endY)/2+dx/d*bow,endX,endY);c.stroke();
  c.fillStyle='#4b3b32ae';c.beginPath();c.arc(x,y,.04*s,0,2*Math.PI);c.fill();c.restore()
 }
 for(const {owner,orb,color} of sim.balloons){
  const {x,y}=orb.position,r=orb.circleRadius;
  c.save();c.translate(x,y);
  c.rotate(Math.atan2(x-owner.position.x,owner.position.y-y));
  c.scale(r/34,r/34);latex(c,color);c.restore()
 }
 for(const b of sim.bodies){
  const p=b.art.pin;if(!p)continue;
  const s=b.art.s;
  c.save();c.translate(b.position.x,b.position.y);c.rotate(b.angle);
  c.translate(p.x*s,p.y*s);c.scale(s/100,s/100);
  c.beginPath();c.arc(1,2,13,0,Math.PI*2);c.fillStyle='#43372e57';c.fill();
  c.beginPath();c.arc(0,0,11,0,Math.PI*2);
  const g=c.createLinearGradient(-7,-9,6,9);g.addColorStop(0,'#fff');g.addColorStop(1,'#8794a2');
  c.fillStyle=g;c.fill();c.strokeStyle='#515965';c.lineWidth=2;c.stroke();
  c.beginPath();c.moveTo(-5,4);c.lineTo(5,-4);c.lineCap='round';c.lineWidth=3;c.stroke();c.restore()
 }
}
function material(c,b,t){
 const o=b.art,s=o.s,kind=o.kind;
 c.save();
 c.scale(o.width,o.height);
 if(kind==='slime')c.scale(1+o.squash,1-o.squash);
 paint(c,kind,0,0,s,o.color,t);
 c.scale(s/100,s/100);c.translate(-50,-50);
 function stroke(path,color,width){
  c.lineCap='round';c.lineJoin='round';c.strokeStyle=color;c.lineWidth=width;c.stroke(new Path2D(path))
 }
 if(kind==='wood'&&o.cracked){
  const split='M42 1L58 21L40 42L59 52L46 72L52 88 M46 72L26 67L17 74 M58 21L77 15';
  c.save();c.translate(2,1);stroke(split,'#ffe8a0',5);c.restore();
  stroke(split,'#854322',4.5)
 }
 if(kind==='wood'&&(o.fire||o.life<4.7)){
  c.fillStyle='rgba(55,33,26,'+(o.charring?1-o.charTime/1.6:.8*(1-o.life/4.7))+')';
  c.beginPath();c.roundRect(0,0,100,100,20);c.fill();
  if(o.charring)stroke('M18 74L39 49L54 54L77 21','#ed8e44',2)
 }
 if(kind==='coal'&&o.fire){
  stroke('M16 51L34 35L69 39L78 62L56 87 M69 39L92 21','#ce4027',6);
  stroke('M33 35L69 39L78 62L60 82','#ffbe55',2.4+Math.sin(t*7))
 }
 if(kind==='sponge'&&o.water){
  c.beginPath();c.roundRect(0,0,100,100,20);c.clip();
  const level=100-o.water/72*100;
  c.fillStyle='#299dd687';c.fillRect(0,level,100,100-level);
  c.fillStyle='#b8f1ffbd';c.fillRect(0,level,100,3)
 }
 if(kind==='wax'&&o.stage){
  c.globalAlpha=.6+o.soft*.6;c.fillStyle='#f9c48e';c.beginPath();c.roundRect(0,0,100,100,40);c.fill()
 }
 if(kind==='powder'){
  if(o.wetUntil>t){
   c.fillStyle='#66dcfc';c.fill(new Path2D('M66 10C63 20 52 25 52 35A14 14 0 0 0 80 35C80 25 70 20 66 10Z'))
  }else if(o.fuse<Infinity){
   c.fillStyle='#ff9148a8';c.beginPath();c.roundRect(0,0,100,100,18);c.fill()
  }
 }
 c.restore()
}
function draw(c,sim,preview){
 const {w,h,bodies,particles,rings,size:s}=sim;
 c.clearRect(0,0,w,h);
 for(let b of bodies){
  const {x,y}=b.position,s=b.art.s,dist=h-y-s/2;if(dist>s*2)continue;
  c.save();c.translate(x,h);c.scale(s*1.35,Math.max(4,s*.17));c.globalAlpha=.22*Math.max(.1,1-dist/(s*2));
  const g=c.createRadialGradient(0,0,0,0,0,1);g.addColorStop(0,'#614528');g.addColorStop(1,'#61452800');c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();
 }
 for(const {a,b,rest} of sim.links.values()){
  const x=b.position.x-a.position.x,y=b.position.y-a.position.y;
  const d=Math.hypot(x,y);
  c.save();c.lineCap='round';
  c.lineWidth=s*.41/(1+Math.max(0,d-rest)/s*3);c.strokeStyle='#4ac7a0';
  c.beginPath();c.moveTo(a.position.x,a.position.y);c.lineTo(b.position.x,b.position.y);c.stroke();
  c.strokeStyle='#99e7ae';c.lineWidth*=.42;c.stroke();c.restore()
 }
 for(let b of bodies){
  const {x,y}=b.position,o=b.art;
  c.save();c.translate(x,y);c.rotate(b.angle);
  if(o.kind==='ice')c.globalAlpha=1-o.heat*.14;

  if(o.kind==='bomb'){
   let d=o.s*.89;c.save();c.translate(0,0);c.scale(d/73,d/73);paint(c,'bomb',7,-11,100,0,sim.t);c.restore();
  }else if(['sponge','slime','wax','powder','coal','wood','ash'].includes(o.kind))material(c,b,sim.t);
  else if(o.kind==='iron'&&o.heat>0)heated(c,o,sim.t);
  else if(o.kind==='brick'&&o.stage)fragment(c,o);
  else if(o.kind==='brick')paint(c,o.kind,0,0,o.s);
  else if(o.kind==='spring')paint(c,o.kind,0,0,o.s,Math.max(0,(o.ready-sim.t)/.22));
  else paint(c,o.kind,0,0,o.s,o.color,sim.t);
  c.restore();
  if(o.kind==='bomb'){
   c.lineWidth=.043*s;c.lineCap='round';c.strokeStyle=o.fuse<1?'#ff7850':'#f6c559';
   c.beginPath();c.arc(x,y,s*.31,-Math.PI/2,Math.PI*(o.fuse*2/o.duration-.5));c.stroke();
   c.textAlign='center';c.textBaseline='middle';c.font='900 '+s*.33+'px Nunito, sans-serif';c.fillStyle='#fffcf3';c.fillText(Math.ceil(o.fuse),x,y+1);
  }
 }
 attachments(c,sim);
 waterLayer(c,sim.water);
 for(const r of rings){
  c.strokeStyle='rgba(255,154,38,'+(.65-r.t*1.65)+')';c.lineWidth=2+s*(.39-r.t)*.32;
  c.beginPath();c.arc(r.x,r.y,s*(.42+7*r.t),0,Math.PI*2);c.stroke()
 }
 for(let p of particles){
  const f=p.life/p.total,rad=p.r*(.28+f*.8);
  c.globalAlpha=Math.min(1,f*3)*.84;
  if(p.type==='shard'){
   c.save();c.translate(p.x,p.y);c.rotate(p.life*11+p.r);
   c.beginPath();c.moveTo(-rad,-rad);c.lineTo(rad,-rad*.4);c.lineTo(0,rad*1.6);c.closePath();
   c.fillStyle='#b9e8f4';c.fill();c.strokeStyle='#72afc4';c.lineWidth=1;c.stroke();c.restore();continue
  }
  if(p.type==='air'){
   c.save();c.translate(p.x,p.y);c.rotate(Math.atan2(p.vy,p.vx));
   c.beginPath();c.moveTo(-rad*2,0);c.quadraticCurveTo(0,rad*.28,rad,0);
   c.strokeStyle='#459caa';c.lineWidth=Math.max(1.5,s*.037);c.lineCap='round';c.stroke();c.restore();continue
  }
  c.fillStyle=p.type==='chip'?'#e1a34b':p.type==='dust'?'#c16945':p.type==='steam'?'#e1f4f9bd':p.type==='ash'?'#72544a':p.type==='spark'?'#ffae22':f>.75?'#ffcf36':f>.4?'#ff8024':'#e24631';
  c.beginPath();c.arc(p.x,p.y,rad,0,Math.PI*2);c.fill()
 }
 c.globalAlpha=1;
 if(preview){c.globalAlpha=.43;paint(c,preview.kind,preview.x,preview.y,['fire','wind','water','balloon','nail'].includes(preview.kind)?s*.57:s);c.globalAlpha=1}
}
return {badge,draw,range};
})();
