
'use strict';
const Art=(()=>{
const tune=globalThis.__K144||{},lowCost=(tune.stages??7)>=4&&!tune.no4;
let detailLoss=0;
// A sheet is immutable, including after a cut. Index the convex hull
// bounds of the Bezier control points once. A child may safely omit a
// ribbon only when its entire hull misses the clipping path.
const fibreIndex=new WeakMap(),localPaths=new WeakMap();
function localSheet(sheet,m){
 let data=fibreIndex.get(sheet);
 if(!data){
  const {xy}=sheet;
  data=sheet.source.paths.map(({start,end})=>{
   let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
   for(let j=start;j<end;j+=2){
    l=Math.min(l,xy[j]);r=Math.max(r,xy[j]);t=Math.min(t,xy[j+1]);b=Math.max(b,xy[j+1])
   }
   return {l,r,t,b}
  });
  fibreIndex.set(sheet,data)
 }
 let l=m.left,r=m.right,t=m.top,b=m.bottom;
 for(const ring of m.faces||m.loops||(m.rim?[m.rim]:[]))for(const point of ring){
  l=Math.min(l,point[0]);r=Math.max(r,point[0]);t=Math.min(t,point[1]);b=Math.max(b,point[1])
 }
 // Include AA coverage and the raised bevel. Never resample a bitmap
 // from another camera scale or transfer a parent's silhouette.
 const pad=4+sheet.source.unit*.067;
 return sheet.source.paths.filter((_,i)=>data[i].l<=r+pad&&data[i].r>=l-pad&&data[i].t<=b+pad&&data[i].b>=t-pad)
}
const palette=[['#df8281','#c45555'],['#9dcc7b','#7bb254'],['#7892e0','#506ebe'],['#f0d071','#e1b543']];
function paint(c,kind,x,y,size,variant=0,t=0){
 c.save();c.translate(x,y);c.scale(size/100,size/100);c.translate(-50,-50);
 function fill(color){c.fillStyle=color;c.fill()}
 function rect(x,y,w,h,r,color){c.beginPath();c.roundRect(x,y,w,h,r);fill(color)}
 function circle(x,y,r,color){c.beginPath();c.arc(x,y,r,0,Math.PI*2);fill(color)}
 function grad(a,b){const g=c.createLinearGradient(10,0,78,98);g.addColorStop(0,a);g.addColorStop(1,b);return g}
 function path(d,col){c.fillStyle=col;c.fill(new Path2D(d))}
 function stroke(d,w,col){c.strokeStyle=col;c.lineWidth=w;c.lineCap='round';c.stroke(new Path2D(d))}
 const drops={acid:['#ccec58','#59aa42'],honey:['#ffca52','#e38419'],ferro:['#708198','#212939']};
 if(inks[kind]||kind==='cube'||kind==='sand2'){
  tile(c,kind==='sand2'?'sand':kind,variant)
 }else if(drops[kind]){
  if(kind==='ferro')path('M6 80L9 39L25 61L29 10L45 51L63 3L69 56L92 27L94 78Q55 108 6 80',grad(...drops[kind]));
  else path('M50 2C48 16 15 43 15 63A35 35 0 0 0 85 63C85 38 59 20 50 2',grad(...drops[kind]));
  stroke('M31 58Q26 69 36 76',7,'#fff8d6a1');
  if(kind==='acid'){circle(54,58,8,'#508637');circle(66,72,5,'#508637')}
  if(kind==='honey')stroke('M29 49L71 49M24 64H76',8,'#bd6c23')
 }else if(kind==='snow'){
  const base='#a2caf0';
  for(let i=0;i<4;i++)for(let j=i;j<4;j++){
   const u=15+j*23-i*11,v=83-i*22;
   circle(u,v,14,base);circle(u-2,v-3,12,'#f7ffff');
   circle(u-4,v-6,4,'#ffffff8e')
  }
 }else if(kind==='hole'){
  // A tilted disk passes behind the dark core and returns in front.
  c.save();c.translate(50,50);c.rotate(-.34);
  const halo=c.createRadialGradient(0,0,23,0,0,50);
  halo.addColorStop(0,'#ffb685');halo.addColorStop(.38,'#fe7951bf');halo.addColorStop(1,'#ff875500');
  circle(0,0,50,halo);
  const rim=c.createLinearGradient(-24,-35,19,32);
  rim.addColorStop(0,'#ffedab');rim.addColorStop(.55,'#ff9152');rim.addColorStop(1,'#bf395d');
  const disk=c.createLinearGradient(-51,0,51,0);
  disk.addColorStop(0,'#ec5651');disk.addColorStop(.33,'#ffad42');
  disk.addColorStop(.63,'#fff6b8');disk.addColorStop(1,'#ff7239');
  const band='M-51 0C-51 -19 51 -19 51 0C46 -10 -46 -10 -51 0';
  path(band,disk);
  circle(0,0,35,rim);
  circle(0,0,31,'#362443');
  circle(0,0,28.5,'#141225');
  stroke('M-29 -11 Q-19 -37 11 -29',2.2,'#fff6c1');
  path('M-51 -1C-44 11 44 11 51 -1C51 24 -51 24 -51 -1',disk);
  stroke('M-46 2C-29 12 30 12 46 2',2.2,'#fff8c4');
  stroke('M-38 12Q-9 23 27 16',1.8,'#e66c58');
  for(let i=0;i<8;i++){
   const a=t*(1.15+.13*(i%3))+i*2.4,r=39+3*(i%3);
   c.beginPath();c.arc(0,0,r,a,a+.12+.085*(i%3));
   c.lineWidth=i%2?1.9:2.5;c.strokeStyle=i%2?'#ff9b50':'#da5a5a';c.stroke();
   circle(Math.cos(a+.44)*r,Math.sin(a+.44)*r,1.65,i%2?'#ffe89a':'#d55257')
  }
  c.restore();
 }else if(kind==='portal'||kind==='vortex'){
  const col=kind==='portal'?['#6292f1','#c384fa','#22aca4','#fb8453','#e95c86'][variant%5]:'#70c8d8';
  circle(50,50,48,col);circle(50,50,39,'#fff6');
  stroke('M16 52Q20 11 62 19C95 27 81 86 41 74C18 67 34 31 55 42Q68 48 52 58',7,'#fff');
 }else if(kind==='rope'){
  stroke('M13 20C79 -10 12 95 59 80S32 19 55 61L90 88',14,'#905938');
  stroke('M13 17C79 -13 12 92 59 77S32 16 55 58L90 85',7,'#e1ae67')
 }else if(kind==='fan'||kind==='motor'){
  rect(1,1,98,98,22,grad('#c4d2da','#8196a6'));circle(50,50,40,'#566379');
  if(kind==='fan'){
   c.save();c.translate(50,50);c.rotate(t*7);
   for(let i=0;i<4;i++){path('M0 0Q-25 -37 6 -37Q30 -35 0 0','#b8ecfc');c.rotate(Math.PI/2)}c.restore()
  }else stroke('M25 57A26 26 0 1 1 59 75L68 62M59 75L74 79',7,'#ffd164');
  circle(50,50,9,'#f8c857')
 }else if(kind==='jet'){
  path('M33 65L10 87L15 51L40 31M67 65L90 87L85 51L60 31','#cf4846');
  path('M31 71Q18 19 50 0Q82 19 69 71Z',grad('#fbfaf1','#90acc6'));
  circle(50,34,11,'#627cbb');path('M37 74L51 100L63 74','#ffb42c')
 }else if(kind==='bubble'){
  circle(50,50,48,'#a9dceea0');circle(50,50,42,'#fff9');
  stroke('M20 42Q23 19 48 17',9,'white');stroke('M56 87Q81 81 86 62',7,'#f7aaba')
 }else if(kind==='rain'){
  for(const i of [23,50,77])stroke('M'+i+' 58l-9 31',9,'#4299cd');
  for(const [u,v] of [[25,40],[50,29],[75,40]])circle(u,v,23,'#94c9df')
 }else if(kind==='attract'||kind==='repel'){
  const col=kind==='attract'?'#5981d8':'#dc6850';
  {
   circle(50,50,13,col);
   for(let i=0;i<4;i++){
    stroke(kind==='attract'?'M50 3V28L37 15M50 28L63 15':'M50 28V4L37 17M50 4L63 17',7,col);
    c.translate(50,50);c.rotate(Math.PI/2);c.translate(-50,-50)
   }
  }
 }else if(kind==='powder'){
  path('M6 80Q24 73 38 49Q48 33 60 51Q72 71 94 82Q98 90 87 91H12Q1 90 6 80',grad('#83768c','#322a3f'));
  path('M49 43Q56 68 90 83Q99 90 84 91H29Q58 84 64 79Q44 62 49 43','#22182b55');
  for(const [x,y,r] of [[27,72,3],[34,63,2],[41,56,2],[42,78,2],[17,82,1.4],[45,68,1.5],[58,74,1.7],[73,81,1.5],[24,50,3],[16,63,2.4]]){
   circle(x,y,r,y<55?'#554765':'#ddcfeb91')
  }
  path('M67 8L71 21L83 25L71 29L67 41L63 29L51 25L63 21Z','#ffcf66');
  stroke('M35 21L42 31M26 32L32 35',4,'#ffab5d')
 }else if(kind==='bomb'){
  stroke('M59 37 Q63 19 76 16',5,'#352f2e');
  c.save();c.translate(57,30);c.rotate(.48);rect(-10,-8,20,13,3,'#222326');c.restore();
  circle(43,61,36.5,grad('#39383b','#1f2022'));stroke('M15 57Q17 41 31 37',6,'#49494c');
  c.save();c.translate(79,13);c.rotate(t*4+.26);path('M0 -12 L3 -4 12 -2 5 3 6 11 0 6 -7 10 -6 2 -12 -3 -4 -4 Z','#f6bf43');circle(0,0,3,'#ffec92');c.restore()
 }else if(kind==='magnet'){
  c.save();c.beginPath();c.roundRect(0,0,100,100,20);c.clip();
  rect(0,0,100,100,0,grad('#7997e9','#374ea7'));
  rect(0,0,50,100,0,grad('#f5776b','#c13538'));
  path('M0 0H100V22Q96 10 82 10H18Q4 10 0 22Z','#ffffff33');
  path('M0 70Q2 90 18 90H82Q98 90 100 70V100H0Z','#3c234326');
  stroke('M14 30Q15 20 25 20',5,'#ffffff77');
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
  rect(0,0,100,100,20,grad(...palette[variant]));
 }
 c.restore()
}
function badge(canvas,kind){
 const c=canvas.getContext('2d');c.clearRect(0,0,canvas.width,canvas.height);
 c.save();c.scale(canvas.width/128,canvas.height/128);paint(c,kind,64,64,kind==='brick'?98:112);c.restore();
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
function surface(drops,step,detail,tint,acid,time,device){
 // The smoothing radius stays constant in world coordinates. Only the
 // sampling grid changes, not the physical particle radius or volume.
 const cell=step/detail,pad=7;
 let x0=Infinity,y0=Infinity,x1=0,y1=0;
 for(const p of drops){
  x0=Math.min(p.x,x0);x1=Math.max(p.x,x1);y0=Math.min(p.y,y0);y1=Math.max(p.y,y1)
 }
 x0=Math.floor(x0/cell)-pad;y0=Math.floor(y0/cell)-pad;
 const w=Math.ceil(x1/cell)-x0+pad+1,h=Math.ceil(y1/cell)-y0+pad+1,n=w*h;
 if(!field||field.v.length<n){
  const cap=Math.ceil(n*1.25);
  field={v:new Float32Array(cap),links:new Int32Array(2*cap),starts:[],cells:[]}
 }
 const {v,links,starts,cells}=field;
 const radius=5.8*detail/3,inv=1/(radius*radius),level=.69;
 // For a pool the kernels overlap heavily. Write straight to the density
 // field and scan contiguous rows. Sparse sprays still track touched cells.
 const dense=n<=drops.length*radius*radius*2;
 if(dense){
  for(let j=0;j<drops.length;j++){
   const p=drops[j],u=p.x/cell-x0,t=p.y/cell-y0;
   const left=Math.ceil(u-radius),right=Math.floor(u+radius);
   for(let y=Math.ceil(t-radius);y<=t+radius;y++){
    const k=1-(y-t)*(y-t)*inv,row=y*w;
    for(let x=left;x<=right;x++){
     const f=k-(x-u)*(x-u)*inv;
     if(f>0)v[row+x]+=f*f*f
    }
   }
  }
 }else{
  for(const p of drops){
   const u=p.x/cell-x0,t=p.y/cell-y0;
   for(let y=Math.ceil(t-radius);y<=t+radius;y++){
    const k=1-(y-t)*(y-t)*inv;
    for(let x=Math.ceil(u-radius);x<=u+radius;x++){
     const f=k-(x-u)*(x-u)*inv;
     if(f<=0)continue;
     const i=y*w+x;
     const previous=v[i];
     v[i]+=f*f*f;
     if(!previous&&v[i])cells.push(i)
    }
   }
  }
 }
 const path=new Path2D();
 function link(a,b){links[a]=b;starts.push(a)}
 function march(i,code){
  if(code===undefined)code=(v[i]>=level?1:0)|(v[i+1]>=level?2:0)|(v[i+w+1]>=level?4:0)|(v[i+w]>=level?8:0);
  if(code===15)return;
  const top=i*2,left=top+1,right=left+2,bottom=top+2*w;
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
 // March every boundary square exactly once, even when its top-left
 // sample has zero density. The first wet corner in reading order owns
 // the square. A missing square would leave the path open across the pool.
 if(dense){
  // The field has an empty border, so the end of one row and start
  // of the next are both dry. Reuse the two corners from the last cell.
  let left=0;
  for(let i=0;i<n-w-1;i++){
   const top=v[i+1]>=level,bottom=v[i+w+1]>=level;
   const code=left|(top?2:0)|(bottom?4:0);
   if(code!==0&&code!==15)march(i,code);
   left=(top?1:0)|(bottom?8:0)
  }
 }else for(const i of cells){
  if(v[i]<level)continue;
  march(i);
  const leftDry=v[i-1]<level,aboveDry=v[i-w]<level;
  if(leftDry)march(i-1);
  if(aboveDry&&v[i-w+1]<level)march(i-w);
  if(aboveDry&&leftDry&&v[i-w-1]<level)march(i-w-1)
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
 // The contour, fill and edge highlights use exactly the water renderer.
 // Only the translucent pigment needs a separate texture during a reaction.
 const wash=acid?.tints.size?pigment(acid,time,v,w,h,x0,y0,cell,step,device):null;
 if(dense)v.fill(0,0,n);
 else for(const i of cells)v[i]=0;
 starts.length=cells.length=0;
 return {path,top:y0*cell,bottom:y1,step,tint,wash,bubbles:acid?.bubbles}
}
function acidRings(c,bubbles,time,step){
 c.save();c.lineCap='round';
 for(const b of bubbles){
  const u=(time-b.t)/1.05;
  if(u<0||u>=1)continue;
  const drift=step*(b.contact?1.7:3.1)*u*(.5+.5*u);
  const sway=step*.24*Math.sin(u*6+b.seed*4)*u;
  const x=b.x+b.ax*drift-b.ay*sway,y=b.y+b.ay*drift+b.ax*sway;
  const r=step*(.2+.22*b.seed)*(.6+.65*u);
  c.globalAlpha=Math.min(1,u*7,(1-u)*4);
  c.lineWidth=step*.095;c.strokeStyle='#f6ffc5cd';c.fillStyle='#edffaf33';
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();c.stroke();
  c.strokeStyle='#ffffff';c.lineWidth=step*.13;
  c.beginPath();c.arc(x,y,r*.72,3.55,4.4);c.stroke()
 }
 c.restore()
}
function waterLayer(c,layer,time){
 const {path,top,bottom,step,tint}=layer;
 c.save();
 const blue=c.createLinearGradient(0,top,0,bottom);
 blue.addColorStop(0,tint?.[0]||'#83e3fbbf');blue.addColorStop(1,tint?.[1]||'#329ee7ce');
 c.fillStyle=blue;c.fill(path,'evenodd');
 c.clip(path,'evenodd');c.lineJoin='round';
 if(layer.wash){
  const {bitmap,w,h,x,y,cell}=layer.wash;
  c.imageSmoothingEnabled=true;
  {const cpu157=globalThis.paint157;cpu157?.push('copy');c.drawImage(bitmap,0,0,w,h,x,y,w*cell,h*cell);cpu157?.pop()}
 }
 // Share the acid contour clip so rings disappear at a moving boundary.
 if(layer.bubbles?.length)acidRings(c,layer.bubbles,time,step);
 c.lineWidth=step*.48;c.strokeStyle=tint?.[2]||'#c2f6ffc9';c.stroke(path);
 c.translate(0,-step*.24);c.lineWidth=step*.18;c.strokeStyle=tint?.[2]||'#73d7f58a';c.stroke(path);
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
// The badge, the stock block and its continuous outline use one set of
// markings. Each point lives in the original piece, never its moving bounds.
const inks={
 wood:['#e69a4b','#d8843f','#b6622d'],stone:['#a09fa4','#908e98','#706c7b'],
 plastic:['#ce94e2','#b77bd4','#9755ac'],rubber:['#a05bd0','#9053c4','#713497'],
 iron:['#b8c5d5','#9dabbf','#748296'],slime:['#60deb1','#36b798','#239980'],
 jelly:['#f7779d','#ee5d8a','#d64475'],coal:['#454253','#302d3e','#201e2a'],
 sand:['#f5bc68','#efad54','#d78c37'],sponge:['#ffe681','#f5b444','#db812e'],
 ice:['#b8f1f3','#86cfe5','#6aafcd'],glass:['#ebffffab','#90d8e193','#70acbcbb'],
 brick:['#f28b62','#c54f39','#a84332'],mud:['#a76d49','#6c4633','#613926'],soil:['#8e6246','#563a2d','#523424']
};
function ink(kind){return (inks[kind]||palette[0])[1]}
const stockPatterns=new Map(),movingPatterns=new WeakMap(),bodyPatterns=new WeakMap();
function pattern(k,w,h,size){
 const [sw,sh]=size||[w,h],short=Math.min(sw,sh),key=[k,w,h,sw,sh,!!size].join('/');
 if(stockPatterns.has(key))return stockPatterns.get(key);
 const points=[],layers=[];
 const long=Math.max(sw,sh)>short*2||size&&Math.max(w,h)>short*2&&['iron','glass','brick'].includes(k);
 // Coordinates in percent. Two numbers give an endpoint, four a quadratic
 // curve, three a round inclusion. Negative stroke width denotes a fill.
 // Resize moves an emblem or exposes more pores. Its control points
 // retain the original local spacing. Physical bending still moves them.
 let ox=0,oy=0;
 const pin=(x,y)=>{ox=(w-sw)*x;oy=(h-sh)*y};
 const point=(x,y)=>points.push([ox+x*sw/100,oy+y*sh/100])-1;
 function mark(color,width,...list){
  // Long diagonals and curves need intermediate anchors on bending
  // strips. Otherwise a single straight stripe cuts across the bend.
  const commands=[];
  if(long&&list.length>1&&list[0].length===2){
   const add=(x,y)=>commands.push([point(x,y),null,0]);
   let [x,y]=list[0];add(x,y);
   for(let j=1;j<list.length+(width<0?1:0);j++){
    const [a,b,u=a,v=b]=list[j%list.length],curve=list[j%list.length].length===4;
    const steps=Math.min(48,Math.ceil(Math.hypot((u-x)*sw,(v-y)*sh)/Math.max(180,short*32)));
    for(let i=1;i<=steps;i++){
     const t=i/steps,z=1-t;
     if(curve)add(z*z*x+2*z*t*a+t*t*u,z*z*y+2*z*t*b+t*t*v);
     else add(x+(u-x)*t,y+(v-y)*t)
    }
    x=u;y=v
   }
  }else for(const [x,y,a,b] of list)commands.push([point(x,y),b==null?null:point(a,b),b==null?a*short/100:0]);
  layers.push({color,width:width*short/100,commands})
 }
 const area=(color,...p)=>mark(color,-1,...p);
 const shine=()=>mark('#ffffff96',6.2,[15,29],[15,12,32,13]);
 const rows=(paint)=>{
  for(let y=0;y<h;y+=Math.max(sh,8))for(let x=0;x<w;x+=Math.max(sw,8)){
   ox=x;oy=y;paint()
  }
 };
 // Parallel reflections have fixed widths and slopes. Clip their ends
 // against the outline instead of stretching them across the entire face.
 function glints(color,start,width){
  const u=w/sw*100,v=h/sh*100;
  for(let i=start;i<u+v;i+=237){
   const x=Math.min(i,u),y=Math.min(i,v);
   area(color,[i-y,y],[x,i-x],[x+width,i-x],[i-y,y+width])
  }
 }
 if(k==='plastic'){
  pin(.07,.07);area('#f3c5ffb3',[12,33],[11,8,36,11],[21,16,12,33]);
  pin(.5,.5);area('#a660c0',[14,58],[27,58,50,37],[59,29,75,25],[57,38,47,51],[23,73,14,58]);
  area('#efb0f786',[48,77],[59,62,84,55],[69,74,48,77])
 }else if(k==='rubber'){
  pin(.07,.07);mark('#e5b4ff9c',6,[13,25],[13,11,27,12]);
  pin(.5,.5);for(const [dy,col] of [[4,'#66338e'],[0,'#f8e6ff']])
   mark(col,8,[21,56+dy],[32,19+dy,48,46+dy],[65,79+dy,78,43+dy])
 }else if(k==='iron'&&size){
  glints('#e6f4f9bd',60,20);glints('#ebfaff9c',87,6);
  for(const [y,col] of [[1.5,'#e1ebf8'],[0,'#5d6d81']]){
   const u=w/sw*100,v=h/sh*100;
   const a=Math.min(u*.26,15+Math.max(0,u-100)*.065);
   const b=Math.min(v*.26,15+Math.max(0,v-100)*.065);
   const right=u-a-1,low=v-b-8;
   if(right-a>12&&low-b>12)area(col,[a,b+y,5.4],[right,b+y,5.4],[a,low+y,5.4],[right,low+y,5.4])
  }
 }else if(k==='iron'){
  area('#e6f4f9bd',[-5,65],[67,-7],[87,-7],[-5,85]);
  area('#ebfaff9c',[-5,92],[94,-7],[100,-7],[-5,98]);
  for(const [y,col] of [[1.5,'#e1ebf8'],[0,'#5d6d81']])
   area(col,[15,15+y,5.4],[84,15+y,5.4],[15,77+y,5.4],[84,77+y,5.4])
 }else if(k==='slime'){
  pin(1,0);
  area('#28ac929c',[59,-6],[65,15,84,30],[99,48,96,98],[110,105],[110,-6]);
  pin(0,1);area('#a4ed75b5',[-5,48],[20,20,45,58],[61,75,70,100],[-5,100]);
  pin(.5,.5);area('#dbffb2da',[34,29,8],[56,47,4.8],[26,61,3.8],[65,21,3.3],[43,38,1.8]);
  pin(.07,.93);mark('#edffbc',5,[14,70],[14,79,25,79])
 }else if(k==='jelly'){
  pin(1,0);
  if(size)area('#db386b75',[69,-6],[55,13,72,37],[88,57,67,86],[83,75,107,96],[107,-5]);
  else area('#db386b75',[69,-6],[55,13,72,37],[88,57,51,96],[107,96],[107,-5]);
  pin(.07,.07);shine();pin(1,.5);mark('#ffb6cddb',6.5,[71,14],[92,34,72,57],[57,74,74,80])
 }else if(k==='coal'){
  area('#252334',[0,5],[16,46],[36,33],[66,38],[77,21],[59,-6],[110,-6],[105,21],[77,48],[34,42],[15,59]);
  pin(0,1);area('#292736',[5,85],[23,62],[52,73],[53,96],[10,96]);
  pin(0,0);mark('#211f2c',4,[44,36],[70,42],[106,15]);
  mark('#211f2c',3,[66,41],[79,64],[68,78]);
  mark('#85819388',3,[10,20],[23,12],[48,13])
 }else if(k==='sand'){
  for(let n=0;n<3;n++){
   const dots=[];
   for(let i=n;i<76;i+=3)dots.push([3+(i*37.31)%94,4+(i*i*11.87)%86,.59+i%5*.23]);
   area(['#bc752593','#ffda84','#ffe5a7a3'][n],...dots)
  }
 }else if(k==='sponge'){
  const dots=[[17,21,7],[41,14,4],[67,24,10],[84,44,4],[47,41,7],[20,57,9],[64,69,6],[85,65,5],[38,72,3]];
  const pores=[],dx=Math.max(sw,9),dy=Math.max(sh*.9,8);
  const rows=size?Math.max(1,Math.ceil((h-.1*sh)/dy)):1;
  for(let j=0;j<rows;j++)for(let i=0;i*dx<w;i++){
   for(const [x,y,d] of dots){
    const shift=(i||j)?(x*17+y*11+i*23+j*7)%11-5:0;
    pores.push([100*i*dx/sw+((i+j)%2?100-x:x)+shift,100*j*dy/sh+y-shift,d])
   }
  }
  for(let i=0;i<pores.length;i+=512){
   const group=pores.slice(i,i+512);
   area('#ffeda2',...group.map(([x,y,d])=>[x,y+2,d]));area('#d7893c',...group)
  }
 }else if(k==='ice'){
  pin(.07,.07);mark('#ebfbfe',10,[17,33],[36,14]);mark('#d7f7fb',8,[31,44],[56,20])
 }else if(k==='glass'&&size){
  glints('#ffffffad',57,22);glints('#ffffffbe',114,10);
  pin(.045,.045);mark('#fff',3.3,[12,38],[12,12],[38,12]);pin(.955,.955);
  mark('#fff',3.3,[66,83],[88,83],[88,61]);pin(1,.5);
  mark('#70a5bb',3.3,[76,42],[76,60]);mark('#70a5bb',3.3,[67,51],[85,51])
 }else if(k==='glass'){
  area('#ffffffad',[0,57],[57,0],[79,0],[0,79]);area('#ffffffbe',[21,93],[100,14],[100,24],[31,93]);
  mark('#fff',3.3,[12,38],[12,12],[38,12]);mark('#fff',3.3,[66,83],[88,83],[88,61]);
  mark('#70a5bb',3.3,[76,42],[76,60]);mark('#70a5bb',3.3,[67,51],[85,51])
 }else if(k==='brick'){
  mark('#ffa986',4,[10,8],[100*w/sw-10,8]);
  rows(()=>{
   for(const dx of [0,30,60])area('#a53f2c',[13+dx,22],[27+dx,22],[27+dx,63],[13+dx,63])
  })
 }else if(k==='soil'||k==='mud'){
  rows(()=>{
   mark('#fff2cb69',7,[14,39],[27,26,54,37],[75,46,88,36]);
   area('#65362466',[22,67,4],[40,79,4],[75,58,4],[67,74,4])
  })
 }
 const spec={points,layers};
 spec.rest=projectMarks(spec,points);
 if(stockPatterns.size>=64)stockPatterns.clear();
 stockPatterns.set(key,spec);
 return spec
}
function projectMarks(spec,points){
 return spec.layers.map(({color,width,commands})=>{
  const path=new Path2D();
  for(let i=0;i<commands.length;i++){
   const [id,end,radius]=commands[i],p=points[id];
   if(radius){path.moveTo(p[0]+radius,p[1]);path.ellipse(p[0],p[1],radius,radius,0,0,2*Math.PI)}
   else if(end!=null)path.quadraticCurveTo(...p,...points[end]);
   else if(!i)path.moveTo(...p);
   else path.lineTo(...p)
  }
  return {path,color,width}
 })
}
// Bind only the vector control points, once. Rebuild paths only when
// the continuous outline changes, never on a rigid move or camera zoom.
function movingMarks(r,frame,spec,path){
 if(!r?.cloud||!spec.points.length)return spec.rest;
 let state=movingPatterns.get(r);
 if(!state||state.spec!==spec){
  const input=spec.points.map(([x,y])=>r.vertical?[y+frame.top-r.start,x+frame.left]:[x+frame.left-r.start,y+frame.top]);
  state={spec,input,output:input.map(p=>p.slice())};
  if(!r.strip){
   state.map=Iron.weights(r.cloud,input,r.cloud.step*2.12);
   state.u=new Float64Array(input.length);state.v=new Float64Array(input.length)
  }
  movingPatterns.set(r,state)
 }
 if(state.path===path)return state.layers;
 const {input,output,map,u,v}=state;
 if(map){Iron.skin(map,r.cloud.dx,u);Iron.skin(map,r.cloud.dy,v)}
 const scale=r.scale||1;
 for(let i=0;i<input.length;i++){
  const a=input[i][0]+r.start+(map?u[i]:0),b=input[i][1]+(map?v[i]:Flex.at(r,input[i][0]));
  output[i][0]=r.base.cx+((r.vertical?b:a)-r.base.cx)*scale-frame.left;
  output[i][1]=r.base.cy+((r.vertical?a:b)-r.base.cy)*scale-frame.top
 }
 state.path=path;
 return state.layers=projectMarks(spec,output)
}
// Vector sheets stay in local material units (18 per standard block).
// The two caches are deliberately outside the serializable simulation.
const sheetPaths=new WeakMap(),surfaceLoads=new WeakMap();
let sampleWood,sampleStone,pixelScale=1;
function surfacePaths(sheet,r,outline,m){
 const local=!tune.undo1&&!r&&m?.carbonCut&&!sheet.source.stone&&sheet.source.paths.length>30;
 const key=local?m:r||sheet,cache=local?localPaths:sheetPaths;
 let saved=cache.get(key);
 if(saved&&saved.sheet===sheet&&(!r||saved.outline===outline))return saved;
 const {source,cuts}=sheet,xy=r?Fracture.Surface.project(sheet,r,Iron,Flex):sheet.xy;
 const layers=[];
 for(const {start,end,style,detail,radius} of local?localSheet(sheet,m):source.paths){
  const index=source.stone&&!radius?style+4:detail?5:style;
  const path=layers[index]??=new Path2D();
  if(source.stone){
   path.moveTo(xy[start],xy[start+1]);
   for(let i=start+2;i<end;i+=2)path.lineTo(xy[i],xy[i+1]);
   path.closePath();continue
  }
  let j=end-2;
  path.moveTo((xy[j]+xy[start])*.5,(xy[j+1]+xy[start+1])*.5);
  for(let i=start;i<end;i+=2){
   j=i+2<end?i+2:start;
   path.quadraticCurveTo(xy[i],xy[i+1],(xy[i]+xy[j])*.5,(xy[i+1]+xy[j+1])*.5)
  }
  path.closePath()
 }
 let edge,teeth;
 if(cuts.length){
  edge=new Path2D();teeth=new Path2D();
  for(const {start,end} of cuts){
   edge.moveTo(xy[start],xy[start+1]);
   for(let i=start+2;i<end;i+=2){
    const x=xy[i],y=xy[i+1],u=x-xy[i-2],v=y-xy[i-1];
    edge.lineTo(x,y);
    if(source.stone)continue;
    const n=Math.min(48,Math.ceil(Math.hypot(u,v)/.76));
    const co=Math.cos(source.angle),si=Math.sin(source.angle);
    for(let k=0;k<n;k++){
     const t=(k+.5)/n,a=x-u*t,b=y-v*t,d=.55+.47*Math.sin(i*31+k*17);
     teeth.moveTo(a-co*d,b-si*d);teeth.lineTo(a+co*d,b+si*d)
    }
   }
  }
 }
 saved={sheet,outline,layers,edge,teeth};cache.set(key,saved);return saved
}
// Stress is a reversible sheen. Only propagated fronts draw fissures.
function surfaceLoad(c,b){
 const r=b.art.flex,m=b.art.mesh;
 if(!r)return;
 let state=surfaceLoads.get(b);
 if(!state||state.r!==r||state.m!==m||state.revision!==r.revision){
  state={r,m,revision:r.revision};
  let peak=.025;
  Shapes.ironField(b,'stress',(x,y,radius,value)=>{
   if(value>peak){state.stress={x,y,radius,value};peak=value}
  });
  surfaceLoads.set(b,state)
 }
 function tint(p,col,opacity){
  if(!p)return;
  c.save();c.translate(p.x,p.y);if(b.label==='wood'){c.rotate(Shapes.grainAngle(b));c.scale(1.45,.64)}
  const reach=Math.max(1.1,p.radius*1.35);
  const g=c.createRadialGradient(0,0,0,0,0,reach);
  g.addColorStop(0,col);g.addColorStop(1,col+'00');
  c.globalAlpha*=Math.min(1,p.value)*opacity;
  c.fillStyle=g;c.fillRect(-reach,-reach,2*reach,2*reach);c.restore()
 }
 const stone=b.label==='stone';
 tint(state.stress,stone?'#fffbef':'#fff2bb',.33);
}
// Variable rectangles with 32-pixel allocation granularity. A single
// bitset row covers a 1024 px page. Pages never own bodies or materials.
const stamps=new WeakMap(),stableFrames=new WeakMap(),facePages=[];
let paintBudget=0,paintFrame=0,facePixels=0,faceQueue=null;
const cell=32,cachePixels=12*1024*1024; // Same pixel budget as the four former pools.
function allocate(page,cols,rows){
 const bands=page.bands,n=bands.length;
 if(cols>n||rows>n||cols*rows>page.free)return null;
 const bits=0xffffffff>>>(32-cols);
 for(let y=0;y<=n-rows;y++){
  let free=0xffffffff>>>(32-n);
  for(let j=y;j<y+rows&&free;j++)free&=~bands[j];
  // Retain bit x only if the whole interval [x,x+cols) is free.
  let starts=free;
  for(let j=1;j<cols&&starts;j++)starts&=free>>>j;
  if(!starts)continue;
  const x=31-Math.clz32(starts&-starts),mask=bits<<x;
  for(let j=y;j<y+rows;j++)bands[j]|=mask;
  page.free-=cols*rows;
  const rect={page,x:x*cell,y:y*cell,w:cols*cell,h:rows*cell,mask,
   used:paintFrame,version:++page.version};
  page.regions.add(rect);
  return rect
 }
 return null
}
function freeRect(rect){
 const p=rect.page;
 if(!p)return;
 for(let j=rect.y/cell;j<(rect.y+rect.h)/cell;j++)p.bands[j]&=~rect.mask;
 p.free+=rect.w*rect.h/(cell*cell);
 p.regions.delete(rect);rect.page=null
}
function trimPages(age){
 for(let i=facePages.length-1;i>=0;i--){
  const p=facePages[i];
  for(const r of p.regions)if(paintFrame-r.used>=age)freeRect(r);
  if(p.device&&(!p.regions.size||paintFrame-p.uploaded>=90))p.device.releasePage(p);
  if(p.regions.size)continue;
  facePixels-=p.canvas.width*p.canvas.height;
  p.canvas.width=p.canvas.height=1;
  facePages.splice(i,1)
 }
}
function reserveFace(w,h){
 const nx=Math.ceil(w/cell),ny=Math.ceil(h/cell);
 for(const p of facePages){
  const r=allocate(p,nx,ny);if(r)return r
 }
 // Start small. Grow the number of pages, never resize an occupied texture.
 const side=!facePages.length&&Math.max(nx,ny)<=16?512:1024;
 if(facePixels+side*side>cachePixels){
  if(lastTrim!==paintFrame){
   lastTrim=paintFrame;trimPages(2);
   return reserveFace(w,h)
  }
  return null // uncached faces always have a full-detail vector fallback
 }
 const canvas=new OffscreenCanvas(side,side),g=canvas.getContext('2d');
 if(!g)return null;
 const p={canvas,g,version:0,bands:new Uint32Array(side/cell),regions:new Set(),
  free:(side/cell)**2,device:null,uploaded:0,used:paintFrame};
 facePages.push(p);facePixels+=side*side;
 return allocate(p,nx,ny)
}
let lastTrim=-1;
function stamped(c,b,m,path,detail,w,h,cx,cy,bake=false){
 if(!b||typeof OffscreenCanvas==='undefined')return false;
 const o=b.art,r=o.flex,scale=o.s/18,span=Math.max(w,h);
 const density=scale*pixelScale,pixels=span*density;
 // Keep the old 124/252 texel long axes and transparent gutters. A
 // narrow splinter only reserves its true short dimension. For larger
 // zoom levels round up, never stretch a lower-resolution stamp.
 const side=pixels<=122&&w<4.2*h?128:pixels<=250?256:Math.ceil((pixels+6)/64)*64;
 if(!(span>0&&side<=1024))return false;
 // Animated or zooming faces must not churn the atlas. Wait for three
 // matching draws before promoting a deformed face or a fractional LOD.
 // Fragment LOD is local to the immutable cut, independent of rotation.
 // Bake on the first frame to avoid forced per-piece GL readbacks.
 if(!faceQueue?.direct&&(r||!o.torn&&detail>0&&detail<1)){
  let last=stableFrames.get(b);
  if(!last){last={};stableFrames.set(b,last)}
  if(last.path!==path||last.detail!==detail||last.revision!==r?.revision){
   last.path=path;last.detail=detail;last.revision=r?.revision;last.count=0;return false
  }
  if(++last.count<2)return false
 }
 // Composite a dry scorch into the existing bounded face atlas. Wet
 // or relit faces immediately go back to the live overlay. Revision and
 // water stamp also cover changes to a reused map between two renders.
 const stain=o.quenched?.size&&!o.charred?.size&&!r&&!o.fire&&!o.heat&&!o.focus&&
  !o.damp?.size&&!o.temper?o.quenched:null;
 let item=stamps.get(b);
 if(!item||!item.rect.page||item.side!==side||item.path!==path||item.sheet!==o.sheet||
    item.width!==w||item.height!==h||item.cx!==cx||item.cy!==cy||
    item.stain!==stain||stain&&(item.scorchRevision!==o.burnRevision||item.wetFrame!==o.wetFrame)||
    item.detail!==detail||item.r!==r||item.revision!==r?.revision||item.bake!==bake||
    bake&&(item.f<scale*pixelScale||item.skin!==o.skin||item.kind!==b.label||item.color!==o.color||item.size!==o.patternSize||
           item.lines!==m?.lines||item.count!==m?.lines?.length)){
  if(paintBudget<=0&&!faceQueue?.direct)return false;
  let left=(m?m.left:0)-cx,top=(m?m.top:0)-cy,sw=w,sh=h;
  if(bake&&m){
   // A bent rim can extend beyond the material grid. Bound all of its
   // Bezier controls, including disconnected loops and hole boundaries.
   let right=left+w,bottom=top+h;
   const loops=m.faces||m.loops||(m.rim?[m.rim]:[]);
   for(const loop of loops)for(const p of loop){
    const u=p[0]-cx,v=p[1]-cy;
    left=Math.min(left,u);right=Math.max(right,u);top=Math.min(top,v);bottom=Math.max(bottom,v)
   }
   sw=right-left;sh=bottom-top
  }
  // A bevel or a deformed Bezier control can exceed the nominal box.
  const extent=Math.max(sw,sh);
  const target=extent*density>side-4?Math.ceil((extent*density+6)/64)*64:side;
  if(target>1024)return false;
  const f=(target-4)/extent;
  // No eviction of a region queued for a later flush in this frame.
  if(item&&item.rect.used!==paintFrame)freeRect(item.rect);
  const dw=4+sw*f,dh=4+sh*f;
  const rect=reserveFace(Math.min(target,dw),Math.min(target,dh));
  if(!rect)return false;
  const {x,y,page}=rect,{g,canvas}=page;
  paintBudget--;
  g.setTransform(1,0,0,1,0,0);g.clearRect(x,y,rect.w,rect.h);
  g.save();g.beginPath();g.rect(x,y,rect.w,rect.h);g.clip();
  g.setTransform(f,0,0,f,x+2-f*left,y+2-f*top);
  if(bake&&b.label!=='wood'&&b.label!=='stone'){
   if(!m){g.save();g.scale(.18,.18);g.translate(-50,-50)}
   tile(g,b.label,o.color,b,m);
   if(!m)g.restore()
  }
  else surfaceFace(g,b,m,path,detail,w,h,cx,cy,o.sheet);
  const cracks=r?.lines||m?.lines;
  if(bake&&cracks?.length)crackLayer(g,b,m,path,cracks);
  if(stain)Shapes.scorch(g,b,0,true);
  g.restore();
  const uv=1024/canvas.width;
  item={rect,side,tx:x*uv,ty:y*uv,tw:dw*uv,th:dh*uv,path,sheet:o.sheet,width:w,height:h,cx,cy,detail,r,revision:r?.revision,canvas,x,y,bake,f,
   stain,scorchRevision:o.burnRevision,wetFrame:o.wetFrame,
   skin:o.skin,kind:b.label,color:o.color,size:o.patternSize,lines:m?.lines,count:m?.lines?.length,
   sw:dw,sh:dh,u:left-2/f,v:top-2/f,dw:sw+4/f,dh:sh+4/f};
  stamps.set(b,item)
 }
 if(stain)item.dryPaint=paintFrame;
 const page=item.rect.page;
 item.view=pixelScale;item.units=o.s;item.mesh=m;
 item.rect.used=page.used=paintFrame;
 if(faceQueue){
  faceQueue.enqueue(c,item,page,b)
 }else {const cpu157=globalThis.paint157;cpu157?.push('copy');c.drawImage(item.canvas,item.x,item.y,item.sw,item.sh,item.u,item.v,item.dw,item.dh);cpu157?.pop()};
 return true
}
// Exact same stamp as shaped/surfaceTile. No canvas stack and no
// getTransform per rigid sprite. The slow path owns all rasterisation.
function readyWood(c,b,x,y,angle,v){
 const o=b.art,m=o.mesh,p=stamps.get(b);
 if(!p||!p.rect.page||p.view!==v.a||p.units!==o.s||p.sheet!==o.sheet||
    p.mesh!==(m||null)||p.r||p.stain||p.path!==(m?m.path:null)||
    p.lines!==m?.lines||p.count!==m?.lines?.length||p.skin!==o.skin||
    p.size!==o.patternSize||p.color!==o.color||p.bake!==!!m?.lines?.length||
    p.width!==(m?m.right-m.left:18*o.width)||p.height!==(m?m.bottom-m.top:18*o.height)||
    m&&(p.cx!==m.cx||p.cy!==m.cy))return false;
 const page=p.rect.page,scale=v.a*o.s/18;
 p.rect.used=page.used=paintFrame;
 const a=scale*Math.cos(angle),d=scale*Math.sin(angle),u=v.a*x+v.e,t=v.a*y+v.f;
 if(faceQueue){
  const tr=p.matrix??={};
  tr.a=tr.d=a;tr.b=d;tr.c=-d;tr.e=u;tr.f=t;
  faceQueue.enqueue(c,p,page,b,tr)
 }else{
  const cpu=globalThis.paint157;cpu?.push('copy');
  c.setTransform(a,d,-d,a,u,t);
  c.drawImage(p.canvas,p.x,p.y,p.sw,p.sh,p.u,p.v,p.dw,p.dh);
  c.setTransform(v);cpu?.pop()
 }
 return true
}
function surfaceTile(c,k,b,m,local=false){
 const o=b?.art,path=m&&Shapes.outline(m);
 const width=m?m.right-m.left:18*(o?.width||1),height=m?m.bottom-m.top:18*(o?.height||1);
 const cx=m?m.cx:width/2,cy=m?m.cy:height/2;
 const pixels=b?pixelScale*o.s/18*Math.min(width,height):100;
 const detail=Math.min(1,Math.max(0,k==='stone'?(pixels-19)/16:(pixels-15)/17));
 // Mesh and body-local calls already supply sheet coordinates. Only
 // the catalog and generic tile path start in the 100-unit icon space.
 const icon=!m&&!local;
 if(icon){c.save();c.translate(50,50);c.scale(100/18,100/18)}
 if(!stamped(c,b,m,path,detail,width,height,cx,cy)){
  faceQueue?.flush(c);
  const sheet=o?.sheet||(k==='stone'?
   sampleStone??=Fracture.Surface.stone(12,{left:0,top:0,right:18,bottom:18}):
   sampleWood??=Fracture.Surface.wood(12,{left:0,top:0,right:18,bottom:18},0));
  surfaceFace(c,b,m,path,detail,width,height,cx,cy,sheet)
 }
 if(icon)c.restore()
}
function surfaceFace(c,b,m,path,detail,width,height,cx,cy,sheet){
 const o=b?.art,r=m&&o.flex;
 const {source}=sheet,{tones,unit}=source;
 const size=Math.min(width,height),lift=Math.min(unit*.067,size*.095);
 const {layers,edge,teeth}=surfacePaths(sheet,r,path,m);
 c.save();
 function face(){
  if(path){c.fill(path,'evenodd');c.clip(path,'evenodd')}
  else{c.beginPath();c.roundRect(-cx,-cy,width,height,size*.196);c.fill();c.clip()}
 }
 c.fillStyle=tones[2];face();
 c.save();
 const top=(m?m.top:0)-cy;
 const g=c.createLinearGradient(0,top+lift,0,top+height);
 g.addColorStop(0,tones[3]);g.addColorStop(.05,tones[0]);g.addColorStop(.95,tones[1]);g.addColorStop(1,tones[2]);
 c.translate(0,-lift);c.fillStyle=g;face();c.translate(-cx,lift-cy);
 if(source.stone){
  const alpha=c.globalAlpha;
  c.globalAlpha=alpha*.57;c.fillStyle=tones[3];c.fill(layers[7]);
  c.globalAlpha=alpha*.52;c.fillStyle=tones[2];c.fill(layers[6]);
  // The minerals always remain visible. Only their tiny bevel fades
  // with distance. Each fill follows exactly the edges used by rim().
  if(detail){
   const depth=Math.min(unit*.014,.46);
   c.translate(0,depth);c.globalAlpha=alpha*.68*detail;
   c.fillStyle=tones[3];
   if(layers[4])c.fill(layers[4]);
   if(layers[2])c.fill(layers[2]);
   c.translate(0,-depth)
  }
  c.globalAlpha=alpha*.85;
  for(let i=2;i<=4;i++)if(layers[i]){c.fillStyle=tones[i];c.fill(layers[i])}
  c.globalAlpha=alpha
 }else{
  c.fillStyle=tones[2];c.fill(layers[2]);
  if(detail&&layers[5]){
   const alpha=c.globalAlpha;c.globalAlpha=alpha*detail;c.fill(layers[5]);c.globalAlpha=alpha
  }
  if(layers[4]){c.fillStyle=tones[4];c.fill(layers[4])}
  c.fillStyle=tones[3];c.fill(layers[3]);
 }
 if(b)surfaceLoad(c,b);
 c.restore();
 if(edge){
  // The cut, including slits opening into a hole, is drawn through
  // the bevel. The current fragment clips away the opposite side.
  c.translate(-cx,-cy);c.lineJoin='round';
  c.strokeStyle=tones[4];c.lineWidth=1.48;c.stroke(edge);
  c.strokeStyle=source.stone?'#dedce1':'#ffda91';c.lineWidth=source.stone?.87:1.07;c.stroke(edge);
  if(!source.stone&&detail){c.globalAlpha*=detail*.78;c.lineWidth=.21;c.stroke(teeth)}
 }
 c.restore()
}
const shadow157=new WeakMap(),radius157=new WeakMap();
function shadowInk157(c,contact){
 let pair=shadow157.get(c);
 if(!pair){pair=[];shadow157.set(c,pair)}
 const id=contact?1:0;
 if(!pair[id]){
  const g=c.createRadialGradient(0,0,0,0,0,1);
  g.addColorStop(0,contact?'#65341942':'#614528');g.addColorStop(1,contact?'#65341900':'#61452800');
  pair[id]=g
 }
 return pair[id]
}
// Cull only rigid, clipped faces. Fire, shadows, attachments and plumes
// are independent passes. Never infer their visibility from a collider.
function hiddenFace157(b,v,w,h){
 const o=b.art,m=o.mesh;
 if(!m||o.flex||o.relax?.elastic||o.jet||o.motor||o.bubble||o.carbon?.progress||
    !(b.label==='wood'||b.label==='coal'||b.label==='stone'))return false;
 const x=v.a*b.position.x+v.e,y=v.a*b.position.y+v.f;
 if(x>=0&&x<w&&y>=0&&y<h)return false;
 let entry=radius157.get(m);
 if(!entry||entry.path!==m.path||entry.cx!==m.cx||entry.cy!==m.cy){
  let r=Math.hypot(Math.max(m.cx-m.left,m.right-m.cx),Math.max(m.cy-m.top,m.bottom-m.cy));
  for(const loop of m.faces||m.loops||(m.rim?[m.rim]:[]))
   for(const p of loop)r=Math.max(r,Math.hypot(p[0]-m.cx,p[1]-m.cy));
  radius157.set(m,entry={r,path:m.path,cx:m.cx,cy:m.cy})
 }
 const margin=(entry.r+6)*o.s/Shapes.N*v.a+8;
 return x+margin<0||y+margin<0||x-margin>w||y-margin>h
}
function contactShade(c,sim,pass){
 const pairs=sim.engine?.pairs?.list;
 if(!pairs?.length)return;
 let lastA,lastB;
 const view=!pass&&c.getTransform(),alpha=c.globalAlpha;
 if(!pass){c.save();c.fillStyle=shadowInk157(c,true)}
 for(const pair of pairs){
  if(!pair.isActive||pair.isSensor)continue;
  const {parentA:a,parentB:b,normal,supports,supportCount}=pair.collision;
  if((a.label!=='wood'&&b.label!=='wood'&&a.label!=='stone'&&b.label!=='stone')||!a.art||!b.art||!supportCount||a===lastA&&b===lastB)continue;
  lastA=a;lastB=b;
  const p=supports[0],q=supports[supportCount-1],s=Math.min(a.art.s,b.art.s);
  if(pass){
   pass.add(1,(p.x+q.x)/2,(p.y+q.y)/2,Math.max(.16*s,.64*Math.hypot(q.x-p.x,q.y-p.y)),s*.073,
    Math.atan2(normal.x,-normal.y),0x653419,66/255*Math.min(a.art.fade??1,b.art.fade??1)*(1-.68*detailLoss));continue
  }
  c.setTransform(view);c.globalAlpha=alpha*Math.min(a.art.fade??1,b.art.fade??1)*(1-.68*detailLoss);c.translate((p.x+q.x)/2,(p.y+q.y)/2);
  c.rotate(Math.atan2(normal.x,-normal.y));
  c.scale(Math.max(.16*s,.64*Math.hypot(q.x-p.x,q.y-p.y)),s*.073);
  c.fillRect(-1,-1,2,2)
 }
 if(!pass)c.restore()
}
// Shared, resolution-matched faces for the four standard block colours. Keep
// strokes, edits, translucent hosts and larger zoom levels on the vector path.
const blockFaces=new Map();
function cachedBlock(c,o,wobble){
 const side=o.s,colour=o.color,px=side*pixelScale;
 if(o.width!==1||o.height!==1||wobble||c.globalAlpha!==1||!c.imageSmoothingEnabled||
    !(px>0&&px<=512)||!palette[colour]||!Number.isInteger(colour))return false;
 // Reuse a nearby raster size rather than minifying a huge image with
 // a bilinear sampler. Transparent gutters keep rotated edges antialiased.
 const size=px<=16?16:px<=24?24:px<=32?32:px<=48?48:px<=64?64:px<=96?96:px<=128?128:px<=192?192:Math.ceil(px/64)*64;
 const key=size*palette.length+colour;
 let entry=blockFaces.get(key);
 if(!entry){
  let image;
  if(typeof OffscreenCanvas==='function')image=new OffscreenCanvas(size+4,size+4);
  else if(typeof document!=='undefined'){
   image=document.createElement('canvas');image.width=image.height=size+4
  }else return false;
  const g=image.getContext('2d');
  if(!g)return false;
  g.setTransform(size/100,0,0,size/100,2,2);
  tile(g,'cube',colour);
  entry={image,used:paintFrame,page:null};blockFaces.set(key,entry)
 }
 entry.used=paintFrame;return entry
}
function blockFace(c,o,wobble,b){
 const entry=cachedBlock(c,o,wobble);
 if(!entry)return false;
 const {image}=entry;
 const half=o.s*(.5+2/(image.width-4));
 if(faceQueue){
  faceQueue.block(c,entry,b,half);
  return true
 }
 const cpu=globalThis.paint157;
 cpu?.push('copy');c.drawImage(image,-half,-half,2*half,2*half);cpu?.pop();
 return true
}
function tile(c,k,variant,b,m){
 if(k==='stone'||k==='wood')return surfaceTile(c,k,b,m);
 const o=b?.art,r=o?.flex,frame=m&&(o?.skin||r?.base||m);
 const w=frame?frame.right-frame.left:100*(k==='brick'?1.25:o?.width||1);
 const h=frame?frame.bottom-frame.top:100*(k==='brick'?.68:o?.height||1);
 const x=m?frame.left-m.cx:50-w/2,y=m?frame.top-m.cy:50-h/2;
 const size=m&&o.patternSize;
 const colors=inks[k]||palette[variant]||palette[0],edge=colors[2]||['#a34343','#5b9541','#3d5ba0','#be8f2d'][variant]||'#a34343';
 const short=Math.min(w,h),lift=(size?Math.min(short,...size):short)*(k==='brick'?.16:.073);
 const path=m?Shapes.outline(m):null;
 c.save();
 function contour(){
  if(!path){c.beginPath();c.roundRect(x,y,w,h,short*(k==='glass'?.1:k==='brick'?.14:.196))}
  if(path){c.fill(path,'evenodd');c.clip(path,'evenodd')}else{c.fill();c.clip()}
 }
 c.fillStyle=edge;contour();
 const g=c.createLinearGradient(x,y,x+w*.4,y+h);
 g.addColorStop(0,colors[0]);g.addColorStop(1,colors[1]);
 c.fillStyle=g;c.translate(0,-lift);contour();c.translate(x,y+lift);
 let base=b&&bodyPatterns.get(b);
 if(!base||base.k!==k||base.w!==w||base.h!==h||base.size!==size){
  base={k,w,h,size,spec:pattern(k,w,h,size)};
  if(b)bodyPatterns.set(b,base)
 }
 const spec=base.spec;
 c.lineJoin=c.lineCap='round';
 for(const item of movingMarks(path?r:null,frame,spec,path)){
  if(item.width>0){c.strokeStyle=item.color;c.lineWidth=item.width;c.stroke(item.path)}
  else{c.fillStyle=item.color;c.fill(item.path)}
 }
 if(k==='sponge'&&o?.water){
  const depth=h*o.water/o.capacity;
  c.fillStyle='#299dd687';c.fillRect(0,h-depth,w,depth);
  c.fillStyle='#b8f1ffbd';c.fillRect(0,h-depth,w,h*.03)
 }
 c.restore()
}
const ashColors=['#776e6a','#948a82','#aba399','#bfb8ae'];
const powderColors=['#352e43','#50455d','#655a73','#453d56'];
const sandColors=['#efb360','#f5b968','#e6a957','#fbc371'];
function grainColor(p,t){
 if(p.heat>.12)return ['#dc914b','#f08132','#ff6b25','#ff9632','#ffbc42','#ffdc78'][Math.min(5,Math.floor(p.heat*6))];
 if(p.kind==='sand2'||p.kind==='sand')return p.moisture?'#926039':sandColors[p.shade];
 if(p.kind==='snow')return p.shade===1?'#b5dbef':'#ffffff';
 if(p.kind==='ash')return ashColors[p.shade];
 return p.wetUntil>t?'#477996':p.fuse<Infinity?'#ff8b38':powderColors[p.shade]
}
// For large clouds, stamp small shaded disks into one transparent layer.
// Cache coverage by half-pixel radius, not by particle. No Canvas path
// allocation or draw call is needed for an individual grain.
const grainLayers=new WeakMap();
function stamp(layer,r,color,glint){
 const key=r*4+(glint?1:0);
 let bucket=layer.cache.get(color);
 if(!bucket){bucket=[];layer.cache.set(color,bucket)}
 let disk=bucket[key];
 if(disk)return disk;
 const span=Math.ceil(r+.5),n=parseInt(color.slice(1),16);
 const red=n>>16,green=n>>8&255,blue=n&255;
 const values=[],offsets=[];
 for(let y=-span;y<=span;y++)for(let x=-span;x<=span;x++){
  const alpha=Math.min(1,r+.5-Math.hypot(x,y));
  if(alpha<=0)continue;
  const light=glint?Math.max(0,Math.min(1,r*.22+.5-Math.hypot(x+r*.24,y+r*.32)))*.36:0;
  const a=Math.round(255*alpha),b=Math.round(blue+(255-blue)*light),
   g=Math.round(green+(251-green)*light),c=Math.round(red+(255-red)*light);
  offsets.push(y*layer.w+x);
  values.push((a<<24)|(b<<16)|(g<<8)|c)
 }
 disk={values:Uint32Array.from(values),offsets:Int32Array.from(offsets),span};
 bucket[key]=disk;return disk
}
// A sand sample contributes coverage and a small signed pigment offset.
// Neighbouring footprints add, so the interior has no outlines or highlights
// around individual solver particles. The integer stamps travel with the sand.
function sandStamp(layer,r,variant,damp){
 const key=damp*4096+r*64+variant;
 const hit=layer.cache.get(key);
 if(hit)return hit;
 const reach=1.65*r+.45,span=Math.ceil(reach),offsets=[],values=[];
 let seed=variant+171;
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 for(let y=-span;y<=span;y++)for(let x=-span;x<=span;x++){
  const falloff=1-(x*x+y*y)/(reach*reach);
  if(falloff<=0)continue;
  const weight=Math.round(107*falloff*falloff+42*falloff);
  if(!weight)continue;
  // Bake flecks once. No game random numbers or time-dependent texture.
  const a=random(),noise=(random()+random()-1)*24+(a<.06?-34:a>.94?47:0);
  const tone=Math.round((noise*layer.noise+((variant&3)-1.5)*5-y/r*5-damp*layer.darken)*weight/148);
  offsets.push(y*layer.w+x);
  values.push((tone<<16)+weight)
 }
 const disk={span,offsets:Int32Array.from(offsets),values:Int32Array.from(values)};
 if(layer.kernel)packStamp(layer,disk);
 layer.cache.set(key,disk);return disk
}
// One coarse density sample per two grain diameters. Weights vary smoothly
// under translation. A compact sheet in free fall keeps its solid interior.
function densityDelta(grid,x,y,sign){
 const {cells,cols}=grid,c=x|0,d=y|0,k=c+d*cols;
 const u=x-c,v=y-d;
 cells[k]+=sign*(1-u)*(1-v);cells[k+1]+=sign*u*(1-v);
 cells[k+cols]+=sign*(1-u)*v;cells[k+cols+1]+=sign*u*v
}
function flightGrid(layer,items,sim,patch){
 const pitch=1/(sim.size*.224);
 const cols=Math.ceil(sim.w*pitch)+2,rows=Math.ceil(sim.h*pitch)+2;
 let grid=layer.flight;
 if(!grid||grid.cols!==cols||grid.rows!==rows)
  layer.flight=grid={cells:new Float64Array(cols*rows),cols,rows};
 else if(!patch)grid.cells.fill(0);
 grid.pitch=pitch;grid.speed2=(60/sim.size)**2;
 for(let i=0;i<items.length;i++){
  const p=items[i],x=p.x*pitch,y=p.y*pitch;
  if(patch){
   const old=layer.grains[p.physical.visual];
   if(old){
    if(old.fx===x&&old.fy===y)continue;
    densityDelta(grid,old.fx,old.fy,-1)
   }
  }
  densityDelta(grid,x,y,1)
 }
 return grid
}
function flightLevel(grid,p){
 const v2=(p.vx*p.vx+p.vy*p.vy)*grid.speed2;
 if(!(v2>.16))return 0;
 const {pitch,cells:a,cols:w}=grid;
 const x=p.x*pitch,y=p.y*pitch,c=x|0,d=y|0,u=x-c,v=y-d,k=c+d*w;
 const density=(a[k]*(1-u)+a[k+1]*u)*(1-v)+(a[k+w]*(1-u)+a[k+w+1]*u)*v;
 // About four samples per cell in a filled bed. Start closing the gaps
 // before contact, including when a stream lands on sleeping sand.
 if(density>=3.55)return 0;
 // An exposed edge only loosens slightly. In open space let the grains
 // separate, with a few finer flecks along the axis of fast travel.
 const speed=v2<.95?1:v2<2.9?2:v2<6.25?3:v2<16?4:v2<44?5:6;
 const level=Math.min(speed,Math.ceil((3.55-density)*2.65));
 if(p.support)return Math.min(level,2);
 if(level<5)return level;
 const ax=Math.abs(p.vx),ay=Math.abs(p.vy);
 const axis=ay>2.414*ax?0:ax>2.414*ay?1:p.vx*p.vy>0?2:3;
 return level+(axis<<3)
}
// Each moving sample carries its own repeatable pattern. The texture
// is baked once for a given radius, pattern and spread. No physics particles,
// per-frame random state or separate draw calls for the individual flecks.
function flightStamp(layer,r,variant,spread,damp){
 const level=spread&7,axis=spread>>3;
 // Keep 16 stable patterns per size and spread, including all four tints.
 variant&=15;
 const key=spread*65536+damp*4096+r*64+variant,hit=layer.cache.get(key);
 if(hit)return hit;
 let seed=Math.imul(variant+9,0x45d9f3b);
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const f=level/6,angle=rand()*6.28318530718;
 const span=Math.ceil(r*(level>=5?5.7:3.3)+1),w=2*span+1;
 if(!(layer.scratch?.length>=w*w))layer.scratch=new Int32Array(w*w);
 const field=layer.scratch;
 field.fill(0,0,w*w);
 function spot(cx,cy,reach,pigment,strength){
  const inv=1/(reach*reach);
  for(let y=Math.ceil(cy-reach);y<=cy+reach;y++){
   for(let x=Math.ceil(cx-reach);x<=cx+reach;x++){
    const t=1-((x-cx)*(x-cx)+(y-cy)*(y-cy))*inv;
    if(t<=0)continue;
    const weight=Math.round((107*t*t+42*t)*strength);
    const tone=Math.round((pigment-(y-cy)/reach*19)*weight/148);
    field[(span+y)*w+span+x]+=(tone<<16)+weight
   }
  }
 }
 // As the group spreads, shrink its centre and expose seven smaller grains.
 const tint=((variant&3)-1.5)*6-damp*layer.darken;
 spot(0,0,r*(1.65-1.12*f)+.45,tint,1);
 for(let i=0;i<7;i++){
  const theta=angle+i*2.39996+(rand()-.5)*.64;
  const distance=r*(.72+f*(.43+i*.174+rand()*.38));
  const reach=r*(.31+rand()*.30)+.41;
  const color=tint+(rand()-.5)*64*layer.noise;
  spot(Math.cos(theta)*distance,Math.sin(theta)*distance,reach,color,Math.min(1,f*2.1))
 }
 if(level>=5){
  const u=axis===0?0:axis===1?1:.7071,v=axis===0?1:axis===1?0:axis===2?.7071:-.7071;
  for(let i=0;i<5;i++){
   const a=(i%2?-1:1)*r*(.94+.55*i+rand()*1.04)*(level===5?.63:1);
   const b=r*(rand()-.5)*3.1;
   spot(a*u-b*v,a*v+b*u,r*(.19+rand()*.17)+.46,tint+rand()*45-16,level===5?.8:1)
  }
 }
 const offsets=[],values=[];
 let edge=0;
 for(let k=0;k<w*w;k++){
  if(!field[k])continue;
  const x=k%w-span,y=(k/w|0)-span;
  edge=Math.max(edge,Math.abs(x),Math.abs(y));
  offsets.push(y*layer.w+x);values.push(field[k])
 }
 const disk={span:edge+1,offsets:Int32Array.from(offsets),values:Int32Array.from(values)};
 // Wide, sparse groups are cheaper as offsets than as padded SIMD rows.
 if(layer.kernel&&level<5)packStamp(layer,disk);
 layer.cache.set(key,disk);return disk
}
function addSand(pixels,w,x,y,{span,offsets,values}){
 const pos=x+y*w;
 if(x>=span&&x+span<w&&y>=span&&(y+span)*w<pixels.length){
  // A spray can have an even number of non-zero samples.
  const last=values.length-1;
  for(let i=0;i<last;i+=2){
   pixels[pos+offsets[i]]+=values[i];
   pixels[pos+offsets[i+1]]+=values[i+1]
  }
  if(!(last&1))pixels[pos+offsets[last]]+=values[last]
 }else for(let i=0;i<values.length;i++){
  const j=pos+offsets[i];
  if(j>=0&&j<pixels.length&&Math.abs(j%w-x)<=span)pixels[j]+=values[i]
 }
}
// A narrow golden midrange for the dry bed, deeper ochre when wet.
const sandStops=[
 [70,38,19],[109,65,28],[199,138,63],[229,167,84],[240,180,97],
 [249,188,107],[255,203,121],[255,223,160],[255,240,201]
];
const makeRamp=stops=>Int32Array.from({length:256},(_,i)=>{
 const n=i*(stops.length-1)/256,k=Math.floor(n),f=n-k;
 const channel=j=>Math.round(stops[k][j]*(1-f)+stops[k+1][j]*f);
 return -16777216|channel(0)|channel(1)<<8|channel(2)<<16
});
const sandRamp=makeRamp(sandStops);
// One material profile drives both the scalar and SIMD surface. Shared
// footprints are deterministic, including in paused scenes and after undo.
const finishes={
 powder:{ramp:makeRamp([[18,16,30],[43,37,57],[72,63,87],[123,110,141],[215,203,220]]),noise:1.55},
 ash:{ramp:makeRamp([[53,48,54],[105,96,98],[153,144,139],[192,185,173],[240,232,213]]),noise:1.24},
 snow:{ramp:makeRamp([[112,157,191],[165,201,226],[211,232,246],[242,249,255],[255,255,255]]),noise:.84}
};
const mineral={ramp:makeRamp([[50,42,38],[94,75,60],[154,127,99],[204,181,146],[248,229,199]]),noise:1};
// A short history of the cover above each pixel gives exposed sand more
// light. Small pores only remove a bit of shade instead of casting streaks.
const sandLight=new Uint8Array(1<<16);
sandLight[0]=48;
for(let bits=1;bits<sandLight.length;bits++)sandLight[bits]=sandLight[bits&(bits-1)]-3;
function shadeSand(layer,regions){
 const {w,pixels,depth,seal}=layer;
 const near=(1<<seal)-1,look=seal*w,last=pixels.length-look;
 for(const {l,t,r,d} of regions){
  for(let y=t;y<d;y++){
   for(let i=y*w+l,end=y*w+r;i<end;i++){
    const packed=pixels[i],coverage=packed&65535,above=depth[i];
    if(!(packed|above)){depth[i+w]=0;continue}
    const light=sandLight[above],tone=173+(packed>>16);
    const col=layer.ramp[Math.max(0,Math.min(255,tone))];
    if(coverage>=68){
     depth[i+w]=(above<<1)|1;
     pixels[i]=col
    }else{
     depth[i+w]=above<<1|(coverage>=42);
     // Fill pinholes only in covered areas with sand just below.
     // Use raw coverage for depth so patches cannot grow recursively.
     if((above&near)&&light<=24&&(i<last?(pixels[i+look]&65535)>=54:coverage>0))pixels[i]=col;
     else if(coverage<=36)pixels[i]=0;
     else pixels[i]=(col&0xffffff)|((coverage-36)<<27)
    }
   }
  }
 }
}
// Source: tools/sand.wat. Inline the 510-byte SIMD module for offline use.
// The scalar implementation above is also the fallback for older browsers
// and sites where the content security policy disallows WebAssembly.
let sandModule;
function acceleratedSurface(w,h,ramp){
 if(sandModule===null)return null;
 try{
  if(!sandModule){
   const code='AGFzbQEAAAABEwJgBX9/f39/AGAHf39/f39/fwACEAEEc2FuZAZtZW1vcnkCAAEDAwIAAQcRAgVzdGFtcAAABXNoYWRlAAEKtAMCSgEBfwNAIAIgBGohBQNAIAAgAP0AAgAgAv0AAgD9rgH9CwIAIABBEGohACACQRBqIgIgBUkNAAsgACABaiAEayEAIAIgA0kNAAsL5gIBBX8DQAJAIABBEGogAU8NACACKQEAQn9SDQAgAP0AAgBB//8D/RH9TkHDAP0R/Tz9owFFDQAgAiADakJ/NwEAIAAgAC4BAkECdEGAgAxqKAIANgIAIAAgAC4BBkECdEGAgAxqKAIANgIEIAAgAC4BCkECdEGAgAxqKAIANgIIIAAgAC4BDkECdEGAgAxqKAIANgIMIAJBCGohAiAAQRBqIQAMAQsgACgCACIHQf//A3EhCCACIANqIAIvAQAiCUEBdCAIQSpPcjsBAAJAIAcgCXJFDQAgCS0AACIKIAdBEHVqQQJ0QYCADGooAgAhCwJAIAhBxABPDQAgCSAEcQRAIApBGE0EQCAAIAZJBEAgACAFaigCAEH//wNxQTZPDQMFIAgNAwsLCyAIQSRNBEBBACELBSALQf///wdxIAhBJGtBG3RyIQsLCyAAIAs2AgALIAJBAmohAiAAQQRqIgAgAUkNAAsL';
   sandModule=new WebAssembly.Module(Uint8Array.from(atob(code),c=>c.charCodeAt(0)))
  }
  // Reserve one footprint page initially. Only the stamp builder can
  // grow this memory, before the raster pass takes any views.
  const start=65536+4*(65536+48),history=start+w*h*4;
  const table=(history+w*(h+1)*2+3)&~3;
  const pages=Math.ceil(table/65536);
  const memory=new WebAssembly.Memory({initial:pages+1,maximum:pages+8});
  const kernel=new WebAssembly.Instance(sandModule,{sand:{memory}}).exports;
  const buf=memory.buffer;
  // Pre-clamp the ramp for every signed 16-bit pigment plus 0..48 light.
  const lut=new Int32Array(buf,65536,65536+48);
  lut.fill(ramp[0],0,32768-125);
  lut.fill(ramp[255],32768+131);
  lut.set(ramp,32768-125);
  new Uint8Array(buf,0,sandLight.length).set(sandLight);
  const pixels=new Int32Array(buf,start,w*h);
  const depth=new Uint16Array(buf,history,w*(h+1));
  let image;
  if(typeof ImageData!=='undefined'){
   try{
    image=new ImageData(new Uint8ClampedArray(buf,start,w*h*4),w,h)
   }catch{/* This canvas needs its own ImageData buffer. */}
  }
  return {pixels,depth,kernel,table,image,memory,pages}
 }catch{
  sandModule=null;
  return null
 }
}
function packStamp(layer,disk){
 const {w}=layer,{span,offsets,values}=disk;
 let pixels=layer.pixels;
 const r=span-1,cols=(2*r+4)&~3,rows=2*r+1;
 const start=layer.table,end=start+rows*cols*4;
 if(cols>w)return;
 if(end>pixels.buffer.byteLength){
  const pages=layer.pages,used=pixels.buffer.byteLength/65536-pages;
  // Same packed stamp budget and exact scalar fallback as v152.
  if(end>(pages+8)*65536)return;
  const pixelStart=pixels.byteOffset,depthStart=layer.depth.byteOffset,h=layer.h;
  try{layer.memory.grow(Math.max(Math.min(8,used*2),Math.ceil(end/65536)-pages)-used)}
  catch{return}
  const buf=layer.memory.buffer;
  pixels=layer.pixels=new Int32Array(buf,pixelStart,w*h);
  layer.depth=new Uint16Array(buf,depthStart,w*(h+1));
  if(!layer.output){
   try{layer.image=new ImageData(new Uint8ClampedArray(buf,pixelStart,w*h*4),w,h)}
   catch{
    layer.image=layer.ctx.createImageData(w,h);
    layer.output=new Int32Array(layer.image.data.buffer)
   }
  }
 }
 const data=new Int32Array(pixels.buffer,start,cols*rows);
 for(let i=0;i<offsets.length;i++){
  const y=Math.round(offsets[i]/w),x=offsets[i]-y*w;
  data[(y+r)*cols+x+r]=values[i]
 }
 layer.table=end;
 disk.packed={r,cols,start,end}
}
function shadePacked(layer,regions){
 const {pixels,depth,kernel,seal,w}=layer;
 const near=(1<<seal)-1,look=seal*w*4,last=pixels.byteOffset+pixels.byteLength-look;
 for(const {l,t,r,d} of regions){
  for(let y=t;y<d;y++){
   const first=y*w+l,begin=pixels.byteOffset+first*4;
   kernel.shade(begin,begin+(r-l)*4,depth.byteOffset+first*2,w*2,near,look,last)
  }
 }
}
function uploadRegion(layer,x,y,w,h){
 // Most browsers draw directly from linear memory. If the canvas copied
 // the data on creation, sync only the rectangle it will read.
 if(layer.output)for(let row=y;row<y+h;row++){
  const start=row*layer.w+x;
  layer.output.set(layer.pixels.subarray(start,start+w),start)
 }
 {const cpu157=globalThis.paint157;cpu157?.push('copy');layer.ctx.putImageData(layer.image,0,0,x,y,w,h);cpu157?.pop()}
}
// Keep the last *drawn* state. There may be several physics steps between
// frames, and editing a paused scene may remove grains without a step.
// The layer is at most 1600 px wide, so one 32-bit mask covers a tile row.
const use151_5=true;
const tileShift=6,tileSize=1<<tileShift;
function sandMask(x,r){
 return (2<<((x+r)>>tileShift))-(1<<Math.max(0,(x-r)>>tileShift))
}
// Shade reads up to 16 rows above and checks a few rows below for pores.
// Invalidate that entire influence on both sides of each changed footprint.
function markSand(rows,x,y,r,shadow,seal){
 const mask=sandMask(x,r);
 for(let row=Math.max(0,(y-r-seal)>>rows.shiftY);row<=((y+r+shadow)>>rows.shiftY)&&row<rows.length;row++)rows[row]|=mask
}
// Average heat over neighbours of the same material on a small grid.
// Quadratic weights avoid jumps when a grain crosses a cell boundary.
// Only surface colour changes. The alpha mask and simulation stay intact.
const glowRamp=makeRamp([[165,49,22],[224,67,18],[255,114,25],[255,172,46],[255,239,150]]);
function heatField(layer,items,sim,scale,rows){
 const {w,h,grains}=layer;
 let field=layer.heat;
 if(field?.active){
  // Clear the previous glow even when the last ember moved or went out.
  for(let i=0;i<rows.length;i++)rows[i]|=field.dirty[i];
  field.active=false
 }
 if(!layer.depth||!(layer.heated??sim.pbd.cooling))return;
 const step=Math.max(2,sim.size*scale*.113),cols=Math.ceil(w/step)+5,n=cols*(Math.ceil(h/step)+5);
 if(!field||field.sum.length<n)layer.heat=field={
  sum:new Float32Array(n),weight:new Float32Array(n),dirty:new Uint32Array(rows.length)
 };
 const {sum,weight,dirty}=field;dirty.shiftY=rows.shiftY;
 sum.fill(0,0,n);weight.fill(0,0,n);dirty.fill(0);
 let l=w,r=0,t=h,d=0;
 const pad=Math.ceil(step*2.5)+1;
 for(let i=0;i<items.length;i++){
  const p=items[i],{x,y}=grains[i];
  const burning=p.kind==='powder'&&p.fuse<Infinity&&p.wetUntil<=sim.t;
  const heat=burning?Math.max(p.heat||0,.26,.94-5*p.fuse):p.heat||0;
  if(heat>0){
   markSand(dirty,x,y,pad,0,0);
   l=Math.min(l,x-pad);t=Math.min(t,y-pad);r=Math.max(r,x+pad);d=Math.max(d,y+pad)
  }
  const u=x/step+2,v=y/step+2,c=Math.round(u),b=Math.round(v);
  const a=u-c,f=v-b,k=c+b*cols;
  const left=.5*(.5-a)**2,mid=.75-a*a,right=.5*(.5+a)**2;
  for(let j=-1;j<=1;j++){
   const m=k+j*cols,wy=j===0?.75-f*f:.5*(.5+j*f)**2;
   weight[m-1]+=wy*left;weight[m]+=wy*mid;weight[m+1]+=wy*right;
   if(heat>0){sum[m-1]+=wy*left*heat;sum[m]+=wy*mid*heat;sum[m+1]+=wy*right*heat}
  }
 }
 if(l>=r)return;
 for(let i=0;i<dirty.length;i++)rows[i]|=dirty[i];
 for(let i=0;i<n;i++)if(sum[i])sum[i]/=Math.max(.15,weight[i]);
 Object.assign(field,{active:true,l,r,t,d,step,cols})
}
function tintHeat(layer,regions){
 const {w,pixels,heat:{sum,cols,step,l,t,r,d}}=layer;
 for(const rect of regions){
  const first=Math.max(l,rect.l),end=Math.min(r,rect.r);
  for(let y=Math.max(t,rect.t);y<Math.min(d,rect.d);y++){
   const v=y/step,b=v|0,f=v-b,row=(b+2)*cols+2;
   for(let x=first,i=y*w+x;x<end;x++,i++){
    const pixel=pixels[i];
    if(!pixel)continue;
    const u=x/step,c=u|0,a=u-c,k=row+c;
    const temp=(sum[k]*(1-a)+sum[k+1]*a)*(1-f)+(sum[k+cols]*(1-a)+sum[k+cols+1]*a)*f;
    if(!(temp>.012))continue;
    const mix=Math.min(.91,(temp-.012)*2.1);
    // Keep fine variations in brightness even inside a white-hot patch.
    const color=glowRamp[Math.min(255,Math.round(temp*255))];
    const red=pixel&255,green=(pixel>>8)&255,blue=(pixel>>16)&255;
    const fleck=(green-142)*.24;
    const cr=Math.min(255,red+mix*((color&255)-red+fleck));
    const cg=Math.min(255,green+mix*(((color>>8)&255)-green+fleck));
    const cb=Math.max(0,blue+mix*(((color>>16)&255)-blue+fleck));
    pixels[i]=(pixel&0xff000000)|(cr|0)|(cg<<8)|(cb<<16)
   }
  }
 }
}
// The solver publishes its final, padded grid. Reuse it for tile halos,
// including sleeping neighbours; no need for a second JS spatial hash.
function localStamps(layer,regions,grains){
 const port=layer.local,e=port.world.sand,q=e.q;
 const scratch=layer.tileQuery??={epoch:0,out:[],test(_,i){
  const a=this.list[i-1]?.physical,record=a&&this.rows[a.visual];
  if(!record||record.p!==this.list[i-1]||record.paint===this.epoch)return;
  record.paint=this.epoch;this.out.push(record)
 }};
 scratch.out.length=0;scratch.rows=grains;scratch.list=port.grains.objects;scratch.epoch++;
 const z=port.scale/layer.scale,r=layer.halo+layer.seal+2;
 for(const rect of regions){
  q.l[0]=(rect.l+layer.ox-r)*z;q.h[0]=(rect.r+layer.ox+r)*z;
  q.t[0]=(rect.t+layer.oy-r)*z;q.d[0]=(rect.d+layer.oy+r)*z;
  e.grid.query(0,q,scratch)
 }
 return scratch.out
}
function sandRegions(layer,items,sim,scale,device){
 const {w,h}=layer;
 const rows=layer.rows??=new Uint32Array(Math.ceil(h/(1<<layer.shiftY)));
 rows.shiftY=layer.shiftY;
 const grains=layer.grains??=[];
 const count=grains.length,shadow=layer.depth?16:0;
 const system=sim.pbd,last=layer.last,delta=layer.delta||system.changes;
 let patch=layer.depth&&!system.plainSurface&&!system.fullPaint&&last&&last.items===items&&
  count<=items.length&&delta.length&&delta.length<items.length/3&&layer.flight&&
  layer.flight.pitch===1/(sim.size*.224)&&!layer.heated&&!layer.heat?.active&&!system.cooling&&
  !device?.fields&&sim.p2?.world.sand&&sim.p2.grains.objects.length===system.items.length;
 if(patch){
  let added=0;
  for(const p of delta){
   if(!p.physical){patch=false;break}
   const i=items===system.items?p.physical.order:p.physical.visual;
   if(items[i]!==p||i<count&&grains[i].p!==p){patch=false;break}
   if(i>=count)added++;
   p.physical.visual=i
  }
  if(added!==items.length-count)patch=false
 }
 const list=patch?delta:items;
 layer.local=patch?sim.p2:null;
 if(!patch)layer.halo=0;
 const flight=layer.depth&&!system.plainSurface&&flightGrid(layer,list,sim,patch);
 rows.fill(0);
 let left=w,right=0,top=h,bottom=0,read=0;
 if(patch){
  const box=last.region;
  left=box[0];top=box[1];right=left+box[2];bottom=top+box[3]-shadow;read=count
 }
 // Edits compact the array without changing the order of survivors.
 // On replacement or reordering, invalidate the unmatched suffix.
 function removed(){
  const old=grains[read++];
  markSand(rows,old.x,old.y,old.disk.span,shadow,layer.seal)
 }
 for(let j=0;j<list.length;j++){
  const p=list[j],i=patch?p.physical.visual:j,px=p.x,py=p.y;
  const x=Math.floor(px*scale)-layer.ox,y=Math.floor(py*scale)-layer.oy;
  if(!patch&&p.physical)p.physical.visual=i;
  while(read<count&&grains[read].p!==p)removed();
  const damp=p.moisture?Math.min(12,1+Math.floor(p.moisture*12)):
   p.kind==='ash'&&p.coalAsh?6:p.kind==='powder'&&p.wetUntil>sim.t?10:0;
  const old=patch?grains[i]:read<count?grains[read++]:null,color=layer.depth?p.shade+4*damp:grainColor(p,sim.t);
  const spread=flight&&p.rest!==true?flightLevel(flight,p):0;
  let disk;
  if(old&&old.r===p.r&&old.color===color&&old.spread===spread&&layer.last.scale===scale)disk=old.disk;
  else{
   const r=Math.max(1,Math.round(p.r*scale*2)*.5);
   // Derive the pattern from stable particle attributes, not its list index.
   if(layer.depth){
    const variant=p.shade+(Math.floor(p.r*123)%8)*4;
    disk=spread?flightStamp(layer,r,variant,spread,damp):sandStamp(layer,r,variant,damp)
   }else disk=stamp(layer,r,color,p.r>2.2)
  }
  const span=disk.span;
  layer.halo=Math.max(layer.halo,span);
  const fx=flight?px*flight.pitch:0,fy=flight?py*flight.pitch:0;
  left=Math.min(left,x-span);right=Math.max(right,x+span+1);
  top=Math.min(top,y-span);bottom=Math.max(bottom,y+span+1);
  if(old){
   grains[i]=old;
   old.r=p.r;old.color=color;old.spread=spread;old.fx=fx;old.fy=fy;
   if(old.x===x&&old.y===y&&old.disk===disk)continue;
   markSand(rows,old.x,old.y,old.disk.span,shadow,layer.seal);
   old.x=x;old.y=y;old.disk=disk
  }else grains[i]={p,x,y,disk,r:p.r,color,spread,fx,fy,paint:0};
  markSand(rows,x,y,span,shadow,layer.seal)
 }
 while(read<count)removed();
 grains.length=items.length;
 left=Math.max(left,0);right=Math.min(right,w);top=Math.max(top,0);bottom=Math.min(bottom+shadow,h);
 if(layer.heat?.active||sim.pbd.cooling||layer.heated)heatField(layer,items,sim,scale,rows);
 repaintSand(layer,rows,grains,left,top,right,bottom,device);
 const width=right-left,height=bottom-top;
 const region=layer.last?.region||[];
 region[0]=left;region[1]=top;region[2]=width;region[3]=height;
 region[4]=(left+layer.ox)/scale;region[5]=(top+layer.oy)/scale;
 region[6]=width/scale;region[7]=height/scale;
 return region
}
function repaintSand(layer,rows,grains,left,top,right,bottom,device){
 const {w}=layer,prev=layer.last?.region;
 const x0=prev?Math.min(left,prev[0]):left,y0=prev?Math.min(top,prev[1]):top;
 const x1=prev?Math.max(right,prev[0]+prev[2]):right,y1=prev?Math.max(bottom,prev[1]+prev[3]):bottom;
 const regions=layer.regions??=[],pool=layer.rectangles??=[];
 regions.length=0;
 // Join matching horizontal runs into rectangles. Clip edge tiles to the
 // union of old and new bounds, including any pixels that must disappear.
 let area=0;
 for(let j=0;j<rows.length;j++){
  let bits=rows[j]&((1<<Math.ceil(w/tileSize))-1);
  while(bits){
   const a=31-Math.clz32(bits&-bits);
   let b=a+1;
   while(bits&(1<<b))b++;
   bits&=~((1<<b)-(1<<a));
   const l=Math.max(a*tileSize,x0),t=Math.max(j<<rows.shiftY,y0);
   const r=Math.min(b*tileSize,x1),d=Math.min((j+1)<<rows.shiftY,y1);
   if(l>=r||t>=d)continue;
   area+=(r-l)*(d-t);
   let last;
   for(const q of regions)if(q.l===l&&q.r===r&&q.d===t){last=q;break}
   if(last)last.d=d;
   else{
    const rect=pool[regions.length]??={};
    rect.l=l;rect.t=t;rect.r=r;rect.d=d;regions.push(rect)
   }
  }
 }
 if(area){
  layer.revision2=(layer.revision2||0)+1;
  if(device?.fields&&layer.depth&&right>left&&bottom>top&&FieldPass.run(device,right-left,bottom-top,pass=>{
   const gpu=pass.grain??=new GrainPass(pass);
   return gpu.render(layer,grains,left,top,right,bottom,glowRamp)
  })){layer.gpuPixels=true;return}
  if(layer.gpuPixels){
   // A GPU layer has no valid CPU row history. Rebuild once on handoff.
   layer.depth.fill(0);layer.pixels.fill(0);
   area=(x1-x0)*(y1-y0);layer.gpuPixels=false
  }
  // When the whole heap moves, a single upload is cheaper than many strips.
  const full=area>=(x1-x0)*(y1-y0)*.62;
  if(full){
   regions.length=1;
   const box=regions[0];box.l=x0;box.t=y0;box.r=x1;box.d=y1
  }
  // Rebuild the coverage below each patch too, for the pore check.
  // Patches are shaded top to bottom so the lookahead sees unshaded data.
  for(const {l,t,r,d} of regions){
   const end=Math.min(layer.h,d+layer.seal);
   for(let y=t;y<end;y++)layer.pixels.fill(0,y*w+l,y*w+r)
  }
  // Draw stationary neighbours too. Only the dirty rectangles are uploaded.
  if(!full&&layer.local)grains=localStamps(layer,regions,grains);
  const {pixels,kernel}=layer,origin=pixels.byteOffset;
  for(let i=0;i<grains.length;i++){
   const {x,y,disk}=grains[i],s=disk.span;
   if(!full){
    const mask=sandMask(x,s);
    // Zoomed sprays can span more than two tile rows.
    const top=(y-s-layer.seal)>>rows.shiftY,bottom=(y+s)>>rows.shiftY;
    let bits=rows[top]|rows[bottom];
    for(let row=top+1;row<bottom;row++)bits|=rows[row];
    if(!(bits&mask))continue
   }
   // Never let a padded strip wrap around the edge of the canvas.
   const a=disk.packed;
   if(a&&x>=a.r&&x-a.r+a.cols<=w&&y>=a.r&&y+a.r<layer.h){
    const dst=origin+((y-a.r)*w+x-a.r)*4;
    kernel.stamp(dst,w*4,a.start,a.end,a.cols*4)
   }else if(layer.depth)addSand(pixels,w,x,y,disk);
   else drawDisk(pixels,w,x,y,disk)
  }
  // The packed colour pass bakes in directional shadows. Keep SIMD
  // stamping, and resolve colour separately from the pore mask.
  if(layer.depth)shadeSand(layer,regions);
  if(layer.heat?.active)tintHeat(layer,regions);
  if(full)uploadRegion(layer,x0,y0,x1-x0,y1-y0);
  else for(const {l,t,r,d} of regions)uploadSand(layer,l,t,r-l,d-t)
 }
}
// Some Canvas implementations convert the entire source ImageData even for
// a small dirty rect. Reuse compact buffers, bounded to half a layer in total.
function uploadSand(layer,x,y,w,h){
 const patches=layer.patches??=new Map(),key=w*2048+h;
 let patch=patches.get(key);
 if(!patch){
  const budget=layer.w*layer.h/2;
  if(w*h>budget)return uploadRegion(layer,x,y,w,h);
  if(!layer.used||layer.used+w*h>budget||patches.size>=32){
   patches.clear();layer.used=0
  }
  const image=layer.ctx.createImageData(w,h);
  patch={image,pixels:new Uint32Array(image.data.buffer)};
  patches.set(key,patch);layer.used+=w*h
 }
 let src=y*layer.w+x;
 for(let row=0;row<h;row++,src+=layer.w){
  patch.pixels.set(layer.pixels.subarray(src,src+w),row*w)
 }
 {const cpu157=globalThis.paint157;cpu157?.push('copy');layer.ctx.putImageData(patch.image,x,y);cpu157?.pop()}
}
function drawDisk(pixels,w,x,y,{span,offsets,values}){
 const pos=x+y*w;
 if(x>=span&&x+span<w&&y>=span&&(y+span)*w<pixels.length){
  for(let i=0;i<values.length;i++){
   const j=pos+offsets[i],value=values[i];
   if(value>=0xff000000||(value>>>24)>=(pixels[j]>>>24))pixels[j]=value
  }
  return
 }
 for(let i=0;i<values.length;i++){
  const j=pos+offsets[i],value=values[i];
  if(j<0||j>=pixels.length||Math.abs(j%w-x)>span)continue;
  if((value>>>24)>=(pixels[j]>>>24))pixels[j]=value
 }
}
function grainCloud(c,sim,items,system,device){
 let grainLayer=grainLayers.get(system);
 const detail=Math.abs(c.getTransform()?.a);
 const scale=(system===sim.pbd||system.finish)&&sim.pbd.coarse
  ?Math.min(detail,960/sim.w,640/sim.h,42/sim.size)
  :Math.min(detail,1600/sim.w,1100/sim.h,175/sim.size);
 let w=Math.ceil(sim.w*scale),h=Math.ceil(sim.h*scale),ox=0,oy=0;
 // Auxiliary materials often occupy a tiny patch. Retain the current
 // window while the entire plume fits, with room for shadows and scatter.
 if(system.finish){
  const pad=Math.ceil(sim.size*scale*.41)+20;
  const left=Math.max(0,Math.floor(system.l*scale)-pad),top=Math.max(0,Math.floor(system.t*scale)-pad);
  const right=Math.min(w,Math.ceil(system.r*scale)+pad),bottom=Math.min(h,Math.ceil(system.b*scale)+pad);
  if(grainLayer&&grainLayer.ox<=left&&grainLayer.oy<=top&&grainLayer.ox+grainLayer.w>=right&&
     grainLayer.oy+grainLayer.h>=bottom&&grainLayer.w<=w&&grainLayer.h<=h){
   ({w,h,ox,oy}=grainLayer)
  }else{
   ox=Math.max(0,Math.floor(left/128)*128-128);oy=Math.max(0,Math.floor(top/128)*128-128);
   w=Math.min(w,Math.ceil(right/128)*128+128)-ox;
   h=Math.min(h,Math.ceil(bottom/128)*128+128)-oy
  }
 }
 if(!w||!h||typeof OffscreenCanvas==='undefined'&&typeof document==='undefined')return false;
 // The comparison scene can request the original particle view.
 const surface=!!system.finish||system===sim.pbd&&!system.showParticles;
 const seal=surface?Math.min(8,Math.max(2,Math.round(sim.size*scale*.075))):0;
 // Only change dirty rows, never the texture resolution or sampling.
 // Keep dense material on square tiles. GPU fields draw the whole crop.
 const fields=!!device?.fields;
 const thin=use151_5&&!fields&&system.finish&&items[0]?.kind==='ash'&&
  items.length*(sim.size*scale*.1)**2<w*h*(grainLayer?.shiftY===4?.42:.32);
 const shiftY=thin?4:tileShift;
 if(!grainLayer||grainLayer.shiftY!==shiftY||grainLayer.fields!==fields||
    grainLayer.scale!==scale||grainLayer.w!==w||grainLayer.h!==h||grainLayer.seal!==seal||grainLayer.ox!==ox||grainLayer.oy!==oy){
  const canvas=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(w,h):document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d');
  if(!ctx?.createImageData)return false;
  const ramp=system.finish?.ramp||sandRamp,noise=system.finish?.noise??.93;
  const darken=system.finish?4.5:6.25;
  const fast=surface&&!system.referenceSurface&&acceleratedSurface(w,h,ramp);
  const image=fast?.image||ctx.createImageData(w,h);
  const pixels=fast?.pixels||(surface?new Int32Array(image.data.buffer):new Uint32Array(image.data.buffer));
  const depth=fast?.depth||(surface?new Uint16Array(w*(h+1)):null);
  const output=fast&&pixels.buffer!==image.data.buffer?new Int32Array(image.data.buffer):null;
  grainLayer={canvas,w,h,ox,oy,scale,fields,shiftY,ramp,noise,darken,ctx,image,pixels,cache:new Map(),depth,seal,kernel:fast?.kernel,table:fast?.table,memory:fast?.memory,pages:fast?.pages,output};
  grainLayers.set(system,grainLayer)
 }
 const layer=grainLayer,{pixels}=layer;
 // Reuse the last composited image for a sleeping bed and repeated
 // refreshes of the same simulation tick. The drawn region is cropped.
 const last=layer.last,local=system===sim.pbd||!!system.finish;
 if(last&&last.items===items&&last.count===items.length&&(last.revision===system.revision||system===sim.pbd&&system.delta?.length===0&&!sim.pbd.fullPaint&&!sim.pbd.cooling&&!layer.heat?.active)&&
   last.scale===scale&&(!local||last.tail===items[items.length-1])){
  if(device?.direct){device.sand(layer,last.region);return true}
  {const cpu157=globalThis.paint157;cpu157?.push('copy');c.drawImage(layer.canvas,...last.region);cpu157?.pop()};return true
 }
 if(local){
  layer.delta=system.delta;
  layer.heated=system.finish?!!system.heated:undefined;
  const region=sandRegions(layer,items,sim,scale,device);
  const entry=layer.last??={};
  entry.items=items;entry.count=items.length;entry.tail=items[items.length-1];
  entry.scale=scale;entry.revision=system.revision;entry.region=region;
  if(device?.direct){device.sand(layer,region);return true}
  {const cpu157=globalThis.paint157;cpu157?.push('copy');c.drawImage(layer.canvas,...region);cpu157?.pop()};return true
 }
 layer.last=null;
 let left=w,right=0,top=h,bottom=0;
 for(const p of items){
  const x=Math.floor(p.x*scale),y=Math.floor(p.y*scale);
  const r=Math.max(1,Math.round(p.r*scale*2)*.5);
  const {span,offsets,values}=stamp(layer,r,grainColor(p,sim.t),p.kind!=='ash'&&p.r>2.2);
  const pos=x+y*w,edge=x<span||x+span>=w;
  left=Math.min(left,x-span);right=Math.max(right,x+span+1);
  top=Math.min(top,y-span);bottom=Math.max(bottom,y+span+1);
  for(let i=0;i<values.length;i++){
   const j=pos+offsets[i],value=values[i];
   if(edge&&Math.abs(j%w-x)>span)continue;
   if((value>>>24)>=(pixels[j]>>>24))pixels[j]=value
  }
 }
 left=Math.max(left,0);right=Math.min(right,w);top=Math.max(top,0);bottom=Math.min(bottom,h);
 const width=right-left,height=bottom-top;
 if(width>0&&height>0){
  {const cpu157=globalThis.paint157;cpu157?.push('copy');layer.ctx.putImageData(layer.image,0,0,left,top,width,height);cpu157?.pop()};
  const region=[left,top,width,height,(left+layer.ox)/scale,(top+layer.oy)/scale,width/scale,height/scale];
  layer.last={items,count:items.length,scale,revision:system.revision,region};
  {const cpu157=globalThis.paint157;cpu157?.push('copy');c.drawImage(layer.canvas,...region);cpu157?.pop()};
  for(let y=top;y<bottom;y++)pixels.fill(0,y*w+left,y*w+right)
 }
 return true
}
const mixedLayers=new WeakMap();
function drawMixture(c,sim,q,device){
 let group=mixedLayers.get(q);
 if(!group){
  group={sand:[],layers:new Map()};
  mixedLayers.set(q,group)
 }
 const local=group.source===q.items&&group.count===q.items.length&&!q.fullPaint&&
  !q.cooling&&sim.t<group.expiry&&group.expiry===Infinity&&q.changes.length&&q.changes.length<q.items.length/3;
 if(local){
  const sand=group.delta??=[];sand.length=0;
  for(const layer of group.layers.values())(layer.delta??=[]).length=0;
  for(const p of q.changes){
   const layer=group.layers.get(p.kind);
   if(!layer){sand.push(p);continue}
   layer.delta.push(p);
   layer.l=Math.min(layer.l,p.x);layer.r=Math.max(layer.r,p.x);
   layer.t=Math.min(layer.t,p.y);layer.b=Math.max(layer.b,p.y);
   if(p.wetUntil>sim.t)group.expiry=Math.min(group.expiry,p.wetUntil)
  }
  for(const layer of group.layers.values())if(layer.delta.length)layer.revision++;
  q.delta=sand;group.revision=q.revision
 }else if(group.source!==q.items||group.count!==q.items.length||group.revision!==q.revision||sim.t>=group.expiry){
  q.fullPaint=true;
  group.source=q.items;group.count=q.items.length;group.revision=q.revision;
  group.sand.length=0;group.expiry=Infinity;
  for(const layer of group.layers.values()){
   layer.heated=false;layer.items.length=0;layer.l=layer.t=Infinity;layer.r=layer.b=-Infinity
  }
  for(const p of q.items){
   if(p.kind==='sand'||p.kind==='sand2'){group.sand.push(p);continue}
   let layer=group.layers.get(p.kind);
   if(!layer){
    layer={finish:finishes[p.kind]||mineral,items:[],revision:0,l:Infinity,t:Infinity,r:-Infinity,b:-Infinity};
    group.layers.set(p.kind,layer)
   }
   layer.items.push(p);
   layer.l=Math.min(layer.l,p.x);layer.r=Math.max(layer.r,p.x);
   layer.t=Math.min(layer.t,p.y);layer.b=Math.max(layer.b,p.y);
   if(p.wetUntil>sim.t)group.expiry=Math.min(group.expiry,p.wetUntil);
   if(p.heat>0)layer.heated=true;
   if(p.fuse<Infinity&&p.wetUntil<=sim.t){
    layer.heated=true;
    group.expiry=Math.min(group.expiry,sim.t+1/120)
   }
  }
  for(const [kind,layer] of group.layers){
   if(!layer.items.length){releaseGrains(layer);group.layers.delete(kind)}
   else layer.revision++
  }
 }
 grains(c,sim,q,group.sand,device);q.delta=null;
 for(const layer of group.layers.values())grains(c,sim,layer,layer.items,device);
}
function grains(c,sim,system,list=system.items,device){
 if(!list.length){releaseGrains(system);return}
 const surface=!!system.finish||system===sim.pbd&&!system.showParticles;
 if(list.length>(surface?0:420)&&c.getTransform&&grainCloud(c,sim,list,system,device))return;
 if(system===sim.pbd)grainLayers.delete(system);
 for(const p of list){
  c.fillStyle=grainColor(p,sim.t);
  c.beginPath();c.arc(p.x,p.y,p.r,0,2*Math.PI);c.fill();
  if(p.kind!=='ash'&&p.r>2.2){
   c.fillStyle='#fffbff58';c.beginPath();c.arc(p.x-p.r*.24,p.y-p.r*.32,p.r*.22,0,2*Math.PI);c.fill()
  }
 }
}
function detail(c,b,sim){
 const o=b.art,k=b.label,s=o.s,t=sim.t;
 c.save();c.scale(s/100,s/100);c.lineCap='round';
 function dot(x,y,r,col){c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()}
 function stroke(d,w,col){c.lineWidth=w;c.strokeStyle=col;c.stroke(new Path2D(d))}
 if(k==='mud'){
  if(o.water)stroke('M-25 -9Q-14 -14 5 -10',5,'#b4e1f4');
 }
 if(k==='soil'){
  const f=o.bloom;
  c.rotate(-b.angle);c.translate(0,-o.height*43);
  c.scale(f,f);c.rotate(Math.sin(t*2)*.075);
  stroke('M0 0Q-10 -42 4 -78',6,'#629441');
  for(const sign of [-1,1]){
   c.save();c.scale(sign,1);c.translate(0,sign*10);
   c.fillStyle='#87b948';c.fill(new Path2D('M-2 -23Q3 -52 30 -47Q27 -25 -2 -23'));c.restore()
  }
  c.translate(4,-81);c.scale(Math.max(.01,2*f-1),Math.max(.01,2*f-1));
  for(let i=0;i<8;i++){dot(0,-15,10,i%2?'#ff8e88':'#e86764');c.rotate(Math.PI/4)}
  dot(0,0,12,'#ffc549');dot(-3,-4,4,'#ffe792')
 }
 if(o.jet?.fuel>0){
  c.save();c.rotate(o.jet.angle*Math.PI/180+Math.PI/2);paint(c,'jet',0,40,52);c.restore()
 }
 if(o.motor)paint(c,'motor',0,0,44);
 c.rotate(-b.angle);

 if(o.bubble){c.lineWidth=5;c.strokeStyle='#7ed6ed';c.beginPath();c.arc(0,0,74,0,Math.PI*2);c.stroke();stroke('M-58 -22Q-42 -53 -21 -56',8,'white')}
 if(k==='fan'){c.rotate((o.settings?.angle||0)*Math.PI/180+b.angle);stroke('M35 0H63L52 -10M63 0L52 10',6,'#e56b4a')}
 c.restore()
}
function joints(c,sim){
 c.save();c.lineCap='round';
 for(const j of sim.lab.joints){
  const a=j.bodyA?.position||j.pointA,b=j.bodyB.position;
  if(j.fibre){
   const p=j.pointA,q=j.pointB;
   const x=a.x+p.x,y=a.y+p.y;
   c.beginPath();c.moveTo(x,y);c.lineTo(b.x+q.x,b.y+q.y);
   c.lineWidth=Math.max(2,j.fibre.width*sim.size/Shapes.N);c.strokeStyle=j.bodyA.art.sheet.source.tones[1];c.stroke();
   continue
  }
  if(!j.bodyA){
   const r=sim.size*.11;
   c.save();c.translate(a.x,a.y);
   c.beginPath();c.arc(0,0,r,0,Math.PI*2);
   const face=c.createLinearGradient(-r,-r,r,r);face.addColorStop(0,'#fff');face.addColorStop(1,'#8190a4');
   c.fillStyle=face;c.fill();c.strokeStyle='#4b5360';c.lineWidth=r*.19;c.stroke();
   c.beginPath();c.moveTo(-r*.45,r*.4);c.lineTo(r*.45,-r*.4);c.lineWidth=r*.26;c.stroke();c.restore();continue
  }
  c.beginPath();c.moveTo(a.x,a.y);c.quadraticCurveTo((a.x+b.x)/2,(a.y+b.y)/2+Math.min(sim.size,Math.max(0,j.length-Math.hypot(a.x-b.x,a.y-b.y))*.65),b.x,b.y);
  c.lineWidth=sim.size*.092;c.strokeStyle='#895537';c.stroke();c.lineWidth*=.54;c.strokeStyle='#eab66e';c.stroke()
 }
 for(const p of sim.lab.queue)paint(c,p.kind,p.x,p.y,sim.size*.34);
 c.restore()
}
const colors={melt:['#ffda65fa','#ee5226ff','#fff3ad'],honey:['#ffb023ee','#c87919ee','#ffe487'],acid:['#cde65ac9','#80bd31df','#efffa6'],ferro:['#657385','#232739','#8f9daa']};
// Pause, editing gestures and high refresh displays can show a simulation
// step repeatedly. Keep its contours, including separate liquid colours.
const contours=new WeakMap();
// World-space contact colours are soft. Keep this small overlay independent
// of the full-resolution outline, and skip it entirely for unreacted acid.
const acidBuffers=new WeakMap();
const grainInks={sand:sandColors,ash:ashColors,powder:powderColors};
function pigment(water,time,density,cols,rows,originX,originY,grid,step,device){
 // Cover only the overlap of the contact patches and the pool.
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 for(const p of water.tints.values()){
  minX=Math.min(minX,p.x);maxX=Math.max(maxX,p.x);
  minY=Math.min(minY,p.y);maxY=Math.max(maxY,p.y)
 }
 const cell=step;
 const x0=Math.floor(Math.max(minX-9*step,originX*grid)/cell);
 const y0=Math.floor(Math.max(minY-9*step,originY*grid)/cell);
 const w=Math.ceil(Math.min(maxX+9*step,(originX+cols)*grid)/cell)-x0+1;
 const h=Math.ceil(Math.min(maxY+9*step,(originY+rows)*grid)/cell)-y0+1;
 if(w<=0||h<=0)return;
 let buffer=acidBuffers.get(water);
 if(!buffer||buffer.width<w||buffer.height<h){
  if(typeof OffscreenCanvas==='undefined'&&typeof document==='undefined')return;
  const width=Math.ceil(w/64)*64,height=Math.ceil(h/64)*64;
  const bitmap=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(width,height):document.createElement('canvas');
  bitmap.width=width;bitmap.height=height;
  const ctx=bitmap.getContext('2d',{willReadFrequently:true});
  if(!ctx)return;
  buffer={width,height,bitmap,ctx,image:ctx.createImageData(width,height),mix:new Float32Array(4*width*height)};
  acidBuffers.set(water,buffer)
 }
 const {bitmap,ctx,width,image,mix}=buffer,rgba=image.data;
 const gpu=device?.fields&&Math.max(cols,rows,w,h)<=device.max&&FieldPass.supported(device);
 if(gpu){
  const data=device.reserve(water.tints.size);
  let count=0;
  for(const m of water.tints.values()){
   const p=colorPatch(m);if(!p)continue;
   const {x,y,r,strength,rgb}=p;
   let i=count++*12;
   data[i++]=x+.5;data[i++]=y+.5;data[i++]=r;data[i++]=r;
   data[i++]=(rgb>>16)*strength;data[i++]=(rgb>>8&255)*strength;data[i++]=(rgb&255)*strength;
   data[i++]=strength;data[i]=1
  }
  if(count&&FieldPass.run(device,w,h,pass=>{
   pass.start(w,h);device.submit(count);
   const g=device.gl,prog=pass.wash??=device.program(FieldPass.screen,FieldPass.wash);
   pass.texture('density',1,cols,rows,g.R32F);
   g.texSubImage2D(g.TEXTURE_2D,0,0,0,cols,rows,g.RED,g.FLOAT,density);
   if(device.probe155)device.probe155.row.bytes+=cols*rows*4;
   g.useProgram(prog.p);
   if(!prog.transform){
    prog.transform=g.getUniformLocation(prog.p,'transform');
    prog.dim=g.getUniformLocation(prog.p,'dim');
    g.uniform1i(g.getUniformLocation(prog.p,'density'),1)
   }
   g.uniform4f(prog.transform,x0,y0,originX,originY);
   g.uniform3f(prog.dim,cols,rows,cell/grid);
   pass.display(prog,w,h);
   ctx.save();ctx.globalCompositeOperation='copy';
   {const cpu157=globalThis.paint157;cpu157?.push('copy');ctx.drawImage(device.canvas,0,0,w,h,0,0,w,h);cpu157?.pop();device.copied(w,h)};ctx.restore();
   device.stats.acid=count;return true
  }))return {bitmap,w,h,x:(x0-.5)*cell,y:(y0-.5)*cell,cell}
 }
 mix.fill(0,0,w*h*4);
 // Smoothly accumulate nearby contact colours. Their combined strength
 // saturates, leaving the liquid visible even between several objects.
 function colorPatch(m){
  const age=Math.max(0,(time-m.t)/1.8);
  const strength=Math.min(1,(time-m.start)*6)*(1-age)**2;
  if(age>=1||strength<=0)return;
  const {k,color}=m;
  const paint=k==='cube'?palette[color]||palette[0]:inks[k]||colors[k];
  const rgb=parseInt((paint?.[1]||grainInks[k]?.[color]||'#e3d8b3').slice(1,7),16);
  const x=m.x/cell-x0,y=m.y/cell-y0,r=step*(6+age*1.6)/cell;
  return {x,y,r,strength,rgb}
 }
 for(const m of water.tints.values()){
  const patch=colorPatch(m);if(!patch)continue;
  const {x,y,r,strength,rgb}=patch;
  const endX=Math.min(w-1,x+r),endY=Math.min(h-1,y+r),inv=1/(r*r);
  for(let j=Math.max(0,Math.ceil(y-r));j<=endY;j++){
   const k=1-(y-j)**2*inv;
   for(let i=Math.max(0,Math.ceil(x-r));i<=endX;i++){
    const f=k-(x-i)**2*inv;
    if(f<=0)continue;
    const a=f*f*f*strength,at=(j*w+i)*4;
    mix[at]+=a*(rgb>>16);mix[at+1]+=a*((rgb>>8)&255);mix[at+2]+=a*(rgb&255);mix[at+3]+=a
   }
  }
 }
 rgba.fill(0,0,width*h*4);
 for(let j=0;j<h;j++){
  const row=Math.round((j+y0)*cell/grid-originY);
  if(row<0||row>=rows)continue;
  for(let i=0;i<w;i++){
   const offset=(j*w+i)*4,weight=mix[offset+3];
   if(!weight)continue;
   const col=Math.round((i+x0)*cell/grid-originX);
   if(col<0||col>=cols)continue;
   // A single flying drop cannot pick up the colour of the contact.
   const d=density[row*cols+col];
   if(d<=1)continue;
   const a=(j*width+i)*4;
   rgba[a]=mix[offset]/weight;rgba[a+1]=mix[offset+1]/weight;rgba[a+2]=mix[offset+2]/weight;
   rgba[a+3]=102*Math.min(1,d-1)*weight/(1.45+weight)
  }
 }
 {const cpu157=globalThis.paint157;cpu157?.push('copy');ctx.putImageData(image,0,0,0,0,w,h);cpu157?.pop()};
 return {bitmap,w,h,x:(x0-.5)*cell,y:(y0-.5)*cell,cell}
}
function fumes(c,water,time){
 if(!water.fumes?.length||time<water.reactingUntil)return;
 const r=water.spacing;
 c.save();c.lineCap='round';c.lineWidth=r*.32;c.strokeStyle='#a5c750';
 for(const f of water.fumes){
  const u=(time-f.t)/1.12,rise=r*(.25+u*2.2);
  if(f.hot&&u<.36){
   // A small dome swells on the free surface, then pops in place.
   const a=Math.atan2(f.ay,f.ax);
   c.globalAlpha=Math.min(1,u*15,(.36-u)*10);
   c.lineWidth=r*.12;c.strokeStyle='#92be49';c.beginPath();
   c.arc(f.x,f.y,r*(.42+u*1.65),a-1.6,a+1.6);c.stroke();
   c.strokeStyle='#a5c750';c.lineWidth=r*.32
  }
  const sway=Math.sin(f.seed*6.28+u*4)*r*.44;
  const x=f.x+rise*f.ax,y=f.y+rise*f.ay;
  c.globalAlpha=Math.max(0,Math.sin(Math.PI*u))*.16;
  c.beginPath();c.moveTo(x,y);
  c.quadraticCurveTo(x+r*.6*f.ax+sway*f.ay,y+r*.6*f.ay-sway*f.ax,x+r*1.3*f.ax,y+r*1.3*f.ay);
  c.stroke()
 }
 c.restore()
}

function fluids(c,water,time=0,device){
 const n=water.drops.length;
 if(!n){contours.delete(water);return}
 let cache=contours.get(water);
 if(!cache||cache.revision!==water.revision||cache.count!==n){
  const layers=[],detail=n<2000?3:n<8000?2:1.65;
  cache={revision:water.revision,count:n,layers,ferro:[]};
  // A single liquid already has its own contiguous list.
  const only=water.drops[0].fluid;
  const uniform=water.drops.every(p=>p.fluid===only);
  if(uniform&&!only){
   layers.push(surface(water.drops,water.spacing,detail))
  }else{
   const groups=new Map();
   if(uniform)groups.set(only,water.drops);
   else for(const d of water.drops){
    const k=d.fluid||'water';
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(d)
   }
   for(const [k,drops] of groups){
    let tint=colors[k];
    if(tint){
     const heat=drops.reduce((sum,p)=>sum+Math.max(0,(p.warm||0)-time),0)/drops.length;
     const melt=k==='melt',mix=melt?Math.max(0,1-heat/2.6):Math.min(.5,heat*.25);
     if(mix>0)tint=tint.map((color,i)=>{
      const target=melt?['#c4f6ffba','#81c9e6d0','#f4faff'][i]:'#ff8a2c';
      const channel=(hex,j)=>j>=hex.length?255:parseInt(hex.slice(j,j+2),16);
      return '#'+[1,3,5,7].map(j=>Math.round(channel(color,j)*(1-mix)+channel(target,j)*mix).toString(16).padStart(2,'0')).join('')
     })
    }
    const resolution=drops.length<256?3:detail;
    const layer=surface(drops,water.spacing,resolution,tint,k==='acid'?water:null,time,device);
    layers.push(layer)
   }
   cache.ferro=groups.get('ferro')||[]
  }
  contours.set(water,cache)
 }
 for(const layer of cache.layers)waterLayer(c,layer,time);
 fumes(c,water,time);
 for(const d of cache.ferro)if(d.spike){
  c.save();c.translate(d.x,d.y);c.rotate(d.dir);c.scale(water.spacing,water.spacing);
  c.fillStyle='#38394c';c.beginPath();c.moveTo(0,-.52);c.lineTo(d.spike*(1.3+Math.sin(d.x)*.5),0);c.lineTo(0,.52);c.fill();c.restore()
 }
}

function shaped(c,b,t){
 const o=b.art,k=b.label,m=o.mesh,d=o.s/Shapes.N;
 const path=Shapes.outline(m);
 c.save();c.scale(d,d);
 // Only completed, opaque faces are baked. Live cracks, stress, elastic
 // distortion, translucency and heat keep their original drawing order.
 if(!o.flex&&c.globalAlpha===1&&!o.relax?.elastic&&
    (k==='iron'||k==='coal'||k==='brick'||k==='plastic'||k==='rubber'||
     (k==='wood'||k==='stone')&&o.sheet&&m.lines?.length)){
  const w=m.right-m.left,h=m.bottom-m.top,px=pixelScale*d*Math.min(w,h);
  const detail=k==='stone'?Math.min(1,Math.max(0,(px-19)/16)):
   k==='wood'?Math.min(1,Math.max(0,(px-15)/17)):1;
  if(stamped(c,b,m,path,detail,w,h,m.cx,m.cy,true)){c.restore();return}
  // A second (unbaked) stamp in tile() must precede the live crack.
  faceQueue?.flush(c);faceQueue=null
 }
 if(lowCost&&(k==='wood'||k==='coal')&&!o.flex&&o.charPiece&&
    b.area<o.s*o.s*.14&&detailLoss>0){
  // Let the coarse colour replace only the very finest fibres gradually.
  c.save();c.fillStyle=o.sheet?.source.tones[1]||'#48434b';c.fill(path,'evenodd');
  c.globalAlpha*=1-detailLoss;if(detailLoss<1)tile(c,k,o.color,b,m);c.restore()
 }else if(inks[k]||k==='cube')tile(c,k,o.color,b,m);
 else{
  c.clip(path,'evenodd');
  c.scale(1/d,1/d);paint(c,k,0,0,o.s,k==='spring'?0:o.color,t);c.restore();return
 }
 const cracks=o.flex?.lines||m.lines;
 if(cracks?.length)crackLayer(c,b,m,path,cracks);
 c.restore()
}
function crackLayer(c,b,m,path,cracks){
 const o=b.art,k=b.label;
 c.lineCap=c.lineJoin='round';
 function line(col,width,points){
  c.strokeStyle=col;c.lineWidth=width;c.beginPath();c.moveTo(...points[0]);for(const p of points.slice(1))c.lineTo(...p);c.stroke()
 }
 {
  c.clip(path,'evenodd');
  for(let i=0;i<cracks.length;i++){
   const trail=cracks[i];
   if(trail.length<2)continue;
   c.save();c.translate(-m.cx,-m.cy);
   if(k==='wood'||k==='stone'){
    const stone=k==='stone',f=o.flex?.fronts?.[i];
    const advance=Math.min(1,f?.advance??.43),width=.14+.46*advance+Math.min(.45,(f?.opening||0)*.36);
    c.globalAlpha*=.55+.45*advance;
    c.translate(.08,.11);line(stone?'#eeeaf1':'#ffe0a2',width+.24,trail);c.translate(-.08,-.11);
    line(stone?'#3a394a':'#793617',width,trail);
    if(advance>.44&&trail.length>2){
     const n=Math.ceil(trail.length*.45);
     c.strokeStyle=stone?'#2a2838':'#552611';c.lineWidth=width*1.42;c.beginPath();c.moveTo(...trail[0]);
     for(let j=1;j<n;j++)c.lineTo(...trail[j]);c.stroke()
    }
    c.restore();continue
   }
   c.translate(.16,.18);line('#fff8e4de',.88,trail);
   c.translate(-.16,-.18);line('#374056',.6,trail);
   // The open mouth is wider than the advancing tip.
   if(trail.length>2)line('#26334a',.91,trail.slice(0,Math.ceil(trail.length*.42)));
   c.restore()
  }
 }
}

// A small, body-local raster keeps the diagnostic overlay independent of
// zoom. Reuse it across rigid motion and when the simulation is paused.
const metalLayers=new WeakMap();
const metalColors=[[26,76,153],[31,182,181],[242,223,86],[251,131,52],[195,34,72]];
function metalMap(ctx,b,view){
 const m=b.art.mesh,r=b.art.flex;
 if(!m&&!r){
  const w=b.art.s*b.art.width,h=b.art.s*b.art.height;
  ctx.save();ctx.fillStyle='#1a4c999b';ctx.beginPath();
  ctx.roundRect(-w/2,-h/2,w,h,Math.min(w,h)*.196);ctx.fill();ctx.restore();return
 }
 const box=m||r.base;
 const x=box.left-3,y=box.top-3,w=box.right-x+3,h=box.bottom-y+3;
 const scale=Math.min(2,192/Math.max(w,h)),cols=Math.ceil(w*scale),rows=Math.ceil(h*scale);
 let layer=metalLayers.get(b);
 const kind=view.mode;
 if(!layer||layer.cols!==cols||layer.rows!==rows){
  const canvas=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(cols,rows):document.createElement('canvas');
  canvas.width=cols;canvas.height=rows;
  const g=canvas.getContext('2d');
  layer={canvas,g,cols,rows,values:new Float32Array(cols*rows),image:g.createImageData(cols,rows)};
  metalLayers.set(b,layer)
 }
 if(layer.kind!==kind||layer.mesh!==box||layer.r!==r||layer.step!==r?.cloud?.changed||layer.revision!==r?.revision){
  const {values,image,g}=layer;
  values.fill(0);
  layer.peak=Shapes.ironField(b,kind,(u,v,radius,value)=>{
   const a=(u-x)*scale,d=(v-y)*scale,reach=Math.max(1.5,radius*scale);
   const inv=1/(reach*reach);
   const left=Math.max(0,Math.floor(a-reach)),right=Math.min(cols,Math.ceil(a+reach));
   const top=Math.max(0,Math.floor(d-reach)),bottom=Math.min(rows,Math.ceil(d+reach));
   for(let j=top;j<bottom;j++){
    const dy=(j+.5-d)**2;
    for(let i=left,k=j*cols+left;i<right;i++,k++){
     const d=((i+.5-a)**2+dy)*inv;
     const amount=value*(1-d*d);
     if(amount>values[k])values[k]=amount
    }
   }
  });
  const pixels=image.data;
  if(pixels){
   for(let j=0,k=0;j<values.length;j++,k+=4){
    const t=Math.min(4,4*values[j]),index=Math.min(3,t|0),f=t-index;
    const a=metalColors[index],d=metalColors[index+1];
    for(let i=0;i<3;i++)pixels[k+i]=a[i]+f*(d[i]-a[i]);
    pixels[k+3]=155+t*19
   }
   {const cpu157=globalThis.paint157;cpu157?.push('copy');g.putImageData(image,0,0);cpu157?.pop()}
  }
  layer.kind=kind;layer.mesh=box;layer.r=r;layer.step=r?.cloud?.changed;layer.revision=r?.revision
 }
 view.peak=Math.max(view.peak,layer.peak);
 ctx.save();
 const unit=b.art.s/Shapes.N;
 ctx.scale(unit,unit);
 ctx.clip(Shapes.outline(box),'evenodd');
 {const cpu157=globalThis.paint157;cpu157?.push('copy');ctx.drawImage(layer.canvas,x-box.cx,y-box.cy,w,h);cpu157?.pop()};
 ctx.restore()
}
const carbonInks=['#282630','#39353e','#494652','#24232a'],flakeInks=['#87818a','#c3bdba','#706b77','#a6a2a4'];
// A warm dot plus its halo in one blit. Reuse the two tiny source
// images for every spark, including many simultaneous combustion fronts.
const sparkStamps=[];
function sparkStamp(i){
 if(sparkStamps[i])return sparkStamps[i];
 const a=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(32,32):document.createElement('canvas');
 a.width=a.height=32;
 const c=a.getContext('2d'),g=c.createRadialGradient(16,16,0,16,16,16);
 g.addColorStop(0,i?'#fff5b6':'#ff9640');g.addColorStop(.21,i?'#ffc457':'#e35529');
 g.addColorStop(.29,'#ff762e68');g.addColorStop(1,'#ff6a1e00');
 c.fillStyle=g;c.fillRect(0,0,32,32);sparkStamps[i]=a;return a
}
// Analytic flecks, evaluated only on the last second of free chips.
// No particles, RNG, new colliders or changes to the ash grain budget.
function evaporate(c,b,sim,pass){
 const {progress:t,seed}=b.art.carbon,g=sim.engine.gravity;
 const len=Math.hypot(g.x,g.y),gx=len?g.x/len:0,gy=len?g.y/len:0;
 const r=Math.sqrt(b.area),s=sim.size;
 if(!pass){c.save();c.translate(b.position.x,b.position.y)}
 for(let i=0;i<11;i++){
  const q=(t-i*.049)*2;
  if(q<=0||q>=1)continue;
  const phase=(seed&255)*.14+i*2.4,a=Math.cos(phase),v=Math.sin(phase);
  const x=a*r*(.31+.35*q)-gx*q*s*.43+Math.sin(phase+q*7)*q*s*.085;
  const y=v*r*(.26+.32*q)-gy*q*s*.43;
  const size=(.014+.007*a)*s*(1.3-.8*q);
  if(pass){
   pass.add(0,b.position.x+x,b.position.y+y,size,size*.59,phase+q*4,flakes[i&3],.84*Math.sin(q*Math.PI));continue
  }
  c.fillStyle=flakeInks[i&3];c.globalAlpha=.84*Math.sin(q*Math.PI);
  c.beginPath();c.ellipse(x,y,size,size*.59,phase+q*4,0,6.29);c.fill()
 }
 if(!pass)c.restore()
}
const carbon=carbonInks.map(c=>parseInt(c.slice(1),16)),flakes=flakeInks.map(c=>parseInt(c.slice(1),16));
const fleckPaths157=[];
function fleck157(shade){
 if(fleckPaths157[shade])return fleckPaths157[shade];
 const p=new Path2D();p.moveTo(-1,-.38);p.lineTo(-.12,-1);
 if(shade<0){p.lineTo(.73,-.52);p.lineTo(-.12,-.49)}
 else{p.lineTo(1,-.42);p.lineTo(.79,.46);p.lineTo(shade*.21-.56,1);p.lineTo(-.94,.28)}
 return fleckPaths157[shade]=p
}
function drawCinders(c,sim,pass){
 const view=!pass&&c.getTransform();
 const crop=view&&view.a>0&&!view.b&&!view.c&&view.a===view.d;
 const right=crop?(c.canvas.width-view.e)/view.a:Infinity,bottom=crop?(c.canvas.height-view.f)/view.d:Infinity;
 let transformed=false;
 if(!pass)c.save();
 for(const p of sim.ashFx){
  const life=p.life/p.total,k=p.k,r=p.r;
  if(k===4||r*pixelScale<.39&&k!==3)continue;
  if(crop){
   const pad=r*4+2/view.a;
   if(p.x+pad<-view.e/view.a||p.y+pad<-view.f/view.d||p.x-pad>right||p.y-pad>bottom)continue
  }
  if(transformed){c.setTransform(view);transformed=false}
  if(k<2){
   if(pass){
    pass.add(k?3:2,p.x,p.y,r,r*(k?.29+.37*Math.abs(Math.sin(p.phase+p.life*8)):.8),
     p.angle,(k?flakes:carbon)[p.shade],Math.min(1,life*4)*(k?.84:.99),p.shade);continue
   }
   c.globalAlpha=Math.min(1,life*4)*(k?.84:.99);
   c.translate(p.x,p.y);c.rotate(p.angle);
   c.scale(r,r*(k?.29+.37*Math.abs(Math.sin(p.phase+p.life*8)):.8));
   transformed=true;
   c.fillStyle=(k?flakeInks:carbonInks)[p.shade];c.fill(fleck157(p.shade));
   if(!k){c.fillStyle='#ffffff2e';c.fill(fleck157(-1))}
  }else if(k===2){
   if(pass){pass.add(0,p.x,p.y,r*(1.9-life),r*(1.9-life),0,flakes[p.shade],.31*life);continue}
   c.globalAlpha=.31*life;c.fillStyle=flakeInks[p.shade];
   c.beginPath();c.arc(p.x,p.y,r*(1.9-life),0,6.29);c.fill()
  }else{
   if(k===4)continue; // diffuse smoke is included in the flame pass
   if(life<.08)continue;
   const size=r*(2.5+1.25*life);
   if(pass){pass.add(7,p.x,p.y,size,size,0,0,life*life,life>.6?1:0);continue}
   c.globalAlpha=life*life;
   {const cpu157=globalThis.paint157;cpu157?.push('copy');c.drawImage(sparkStamp(life>.6?1:0),p.x-size,p.y-size,2*size,2*size);cpu157?.pop()}
  }
 }
 if(!pass){c.restore();c.globalAlpha=1}
}
function effects(pass,c,sim){
 globalThis.paint157?.push('ash');
 for(const b of sim.bodies)if(b.art.carbon?.progress)evaporate(c,b,sim,pass);
 if(sim.ashFx?.length)drawCinders(c,sim,pass);
 globalThis.paint157?.pop();
 for(const p of sim.particles){
  if(p.type==='flame')continue;
  const f=p.life/p.total,r=p.r*(.28+f*.8),alpha=Math.min(1,f*3)*.84;
  if(p.type==='air')return false; // keep the entire ordered run together
  if(p.type==='sawdust'){
   pass.add(0,p.x,p.y,r*1.32,r*.76,p.angle,p.spin<0?0xb96c2d:p.r<sim.size*.026?0xe49542:0xf6bd6d,alpha)
  }else if(p.type==='splinter'){
   pass.add(4,p.x,p.y,p.r*(p.stretch||1)*(1.55+.33*Math.sin(p.spin)),p.r*.45,p.angle,
    p.spin<0?0xab5422:0xcf7726,alpha,p.spin)
  }else if(p.type==='shard'){
   pass.add(5,p.x,p.y,r,r*1.6,p.life*11+p.r,0xb9e8f4,alpha,1)
  }else{
   const col=p.type==='dust'?0xc16945:p.type==='steam'?0xb3d9e7:p.type==='ash'?0x72544a:p.type==='spark'?0xffae22:f>.75?0xffcf36:f>.4?0xff8024:0xe24631;
   pass.add(0,p.x,p.y,r,r,0,col,alpha*(p.type==='steam'?174/255:1))
  }
 }
}
// Display-only plume. Field positions are measured in texels, flow in
// standard blocks/second. No simulation writes, wall clock or gameplay RNG.
const flames=new WeakMap();
const plume={pixels:163840,mobile:94000,wide:33400,detail:38,grid:.43,lift:3.85,pull:3.15,cooling:1.55,
 point:.36,wind:1.22,rise:.65,fade:.355,softSides:true};

const fireLUT=(()=>{
 const c=new Uint8ClampedArray(1024);
 const stops=[[0,244,62,20,0],[.033,244,64,5,0],[.1,251,79,6,70],
 [.16,241,72,5,96],[.23,247,88,3,135],[.30,255,116,4,174],
 [.39,255,144,9,201],[.55,255,186,24,228],[.69,255,219,64,244],
 [.835,255,239,121,250],[.94,255,250,178,252],[1,255,255,232,253]];
 let k=1;
 for(let i=0;i<256;i++){
  const t=i/255;while(stops[k][0]<t)k++;
  const a=stops[k-1],b=stops[k],z=(t-a[0])/(b[0]-a[0]);
  for(let j=0;j<4;j++)c[4*i+j]=a[1+j]+z*(b[1+j]-a[1+j])
 }
 return new Uint32Array(c.buffer)
})();
const fireSine=Float32Array.from({length:1024},(_,i)=>Math.sin(i*2*Math.PI/1024));
function makePlume(sim,W,H,step,s,time){
 const canvas=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(1,1):document.createElement('canvas');
 const ctx=canvas.getContext('2d');
 const unit=s/step,grid=Math.max(3,unit*plume.grid);
 const nx=Math.ceil(W/grid)+3,ny=Math.ceil(H/grid)+3,n=nx*ny;
 const tw=Math.ceil(W/4),th=Math.ceil(H/4);
 return {W,H,step,unit,grid,nx,ny,tw,th,bodies:sim.bodies,canvas,ctx,pitch:0,rows:0,
  light:new Float32Array(W*H),skin:new Float32Array(W*H),
  prev:new Float32Array(W*H),next:new Float32Array(W*H),mask:new Uint8Array(W*H),
  live:new Uint8Array(tw*th),work:new Uint8Array(tw*th),fed:new Uint8Array(tw*th),
  fx:new Float32Array(n),fy:new Float32Array(n),weight:new Float32Array(n),area:new Float32Array(n),
  zones:new Int32Array(n),queue:new Int32Array(n),cores:[],stamps:new WeakMap(),epoch:0,roots:new Float32Array(512),t:time-1/60,on:false}
}
// Scan the existing convex pieces once. Never test a particle or trace
// a ray against the physics engine. Concave outlines retain their holes.
function shield(f,body){
 const {step,W,H,mask}=f;
 const parts=body.parts;
 for(let a=parts.length>1?1:0;a<parts.length;a++){
  const p=parts[a],vs=p.vertices;
  const top=Math.max(1,Math.ceil(p.bounds.min.y/step+.5));
  const bottom=Math.min(H-2,Math.floor(p.bounds.max.y/step+.5));
  for(let j=top;j<=bottom;j++){
   let l=Infinity,r=-Infinity,v=vs[vs.length-1];
   const y=(j-.5)*step;
   for(let i=0;i<vs.length;i++){
    const u=vs[i];
    if((v.y<=y)!==(u.y<=y)){
     const x=v.x+(u.x-v.x)*(y-v.y)/(u.y-v.y);
     if(l>x)l=x;if(r<x)r=x
    }
    v=u
   }
   if(l<r)mask.fill(1,j*W+Math.max(1,Math.ceil(l/step+.5)),j*W+Math.min(W-1,Math.ceil(r/step+.5)))
  }
 }
}
// Between ignition and taper the fuel multiplier is identically one.
// Reuse only the coverage and exposed points, never a rendered frame.
// Check exact pose, cell membership and the next possible age boundary.
function steady(f,sim,gx,gy){
 if(!(sim.t<f.until&&f.gx===gx&&f.gy===gy))return false;
 let n=0;
 for(const b of sim.bodies){
  const o=b.art;
  if(!o.fire||b.pocket)continue;
  const a=f.stamps.get(b);
  if(!a||a.epoch!==f.epoch||a.embers!==o.embers||a.geometry!==o.geometry||a.size!==o.embers?.size||a.mesh!==o.mesh||
     a.charred!==(o.charred?.size||0)||o.damp?.size||a.x!==b.position.x||a.y!==b.position.y||
     (f.ageSensitive&&a.rev!==o.burnRevision)||a.angle!==b.angle||a.s!==o.s||b.velocity.x||b.velocity.y||b.angularVelocity)return false;
  n++
 }
 return n===f.sources
}
// Fixed, smooth noise in world space. Keep the simulation RNG untouched.
// Each row has an independent phase, including the rows sampled over time.
const eddies=makeEddies148();
function makeEddies148(){return Float32Array.from({length:16384},(_,i)=>{
 let v=Math.imul(i+349,0x9e3779b1);v=Math.imul(v^(v>>>16),0x7feb352d);
 return (v^(v>>>15))/2147483648
})}
function swirl(u,v){
 const x=Math.floor(u),y=Math.floor(v),a=u-x,b=v-y;
 const s=a*a*(3-2*a),t=b*b*(3-2*b),k=(y&127)<<7,j=(k+128)&16383;
 const l=x&127,r=(x+1)&127;
 return (eddies[k+l]*(1-s)+eddies[k+r]*s)*(1-t)+(eddies[j+l]*(1-s)+eddies[j+r]*s)*t
}
// A shared updraft per connected patch of heat, irrespective of how
// many colliders it spans. Only traverse the coarse airflow lattice.
// Weighted moments keep a thin board distinct from a deep block.
function gather(f,ax,ay){
 const {area,nx,grid,unit,zones,queue,cores}=f,scale=grid/unit;
 zones.fill(0);
 let count=0;
 for(let k=0;k<area.length;k++){
  if(area[k]<.004||zones[k])continue;
  const id=++count;
  let m=0,x=0,y=0,xx=0,yy=0,n=1;
  queue[0]=k;zones[k]=id;
  for(let i=0;i<n;i++){
   const j=queue[i],a=area[j],u=(j%nx)*scale,v=(j/nx|0)*scale;
   const d=ax*v-ay*u,h=ax*u+ay*v;
   x+=a*d;y+=a*h;xx+=a*d*d;yy+=a*h*h;m+=a;
   if(j>=nx)visit(j-nx);
   if(j+nx<area.length)visit(j+nx);
   if(j%nx)visit(j-1);
   if(j%nx<nx-1)visit(j+1)
  }
  function visit(j){
   if(!zones[j]&&area[j]>=.004){zones[j]=id;queue[n++]=j}
  }
  const p=cores[id]??={};
  p.x=x/m;p.y=y/m;
  p.w=Math.sqrt(Math.max(.12,3*(xx/m-p.x*p.x)-.5*scale*scale));
  p.h=Math.sqrt(Math.max(.043,3*(yy/m-p.y*p.y)-.5*scale*scale));
  p.fuel=Math.min(1,Math.sqrt(m)*scale*1.35)
 }
 f.groups=count
}
// This is an emission stencil, in coordinates relative to the hot patch.
// A few strokes, each with a different foot, lifetime and joining height.
// It never stores light or advects anything. Only the common air field does.
// Splat only the narrow part of each stroke, once per coarse height sample.
function burners(p,time,seed){
 const sx=Math.min(8,52/p.w),sy=Math.min(8,40/p.h);
 const cx=Math.ceil(p.w*sx)+3,cy=Math.ceil(p.h*sy)+3,nx=2*cx+2,ny=2*cy+2;
 if(!p.jet||p.jet.length<nx*ny)p.jet=new Float32Array((nx*ny+511)&~511);
 const jet=p.jet;jet.fill(0,0,nx*ny);
 p.cols=nx;p.cx=cx;p.cy=cy;p.sx=sx;p.sy=sy;
 const scale=Math.min(1,p.w*.79),phase=seed*.71,focus=p.focus-p.x;
 const count=Math.max(3,Math.min(11,Math.floor(1.7*p.w+1.4)));
 for(let k=0;k<count;k++){
  const id=phase+23.47*k,base=(k+.5)*2/count-1;
  const drift=swirl(id+8,time*.84);
  const x=p.w*(base+1.32*drift/count);
  const strength=.48+.51*swirl(id+17,time*1.72)+.24*Math.sin(id*2.7+time*(3.52+.19*k));
  const meet=.6+.34*swirl(id+52,time*1.01)+.17*Math.sin(id+time*1.34);
  const start=.13+.33*swirl(id+61,time*.9),rise=1/Math.max(.25,meet-start);
  const width=(.216+.176*Math.min(1,p.w*.45)+.11*drift)*scale;
  const lean=swirl(id+70,time*1.85);
  for(let j=0;j<ny;j++){
   const h=(j-cy)/sy,v=.5+.5*h/p.h;
   const q=Math.min(1,Math.max(0,(v-start)*rise));
   if(q===1)break;
   const bend=swirl(id+h*1.24,time*1.74-h*.77);
   const roll=swirl(id+6.32+h*1.93,time*2.43-h*1.22);
   const amp=(strength+.36*bend+.17*roll)*Math.min(1,(1-q)*3.3)*Math.min(1,(v-start+.25)*5);
   if(amp<.018)continue;
   const to=q*q*(2-q);
   const center=x+(focus-x)*to+scale*(.51*bend+.19*roll+1.15*lean*q*(1-q));
   const r=(width*(1.05+.24*roll+.29*q)+.07)*sx;
   const u=cx+center*sx,lo=Math.max(0,Math.ceil(u-r)),hi=Math.min(nx-1,u+r);
   const inv=1/(r*r);
   for(let i=lo;i<=hi;i++){
    const a=1-(i-u)*(i-u)*inv,index=j*nx+i;
    jet[index]=Math.max(jet[index],amp*a*a)
   }
  }
 }
}
// A stationary source is independent of its moving neighbours. Charge
// the optional cache in bytes, never by limiting emitters or fragments.
// If a projection does not fit, rasterise it directly at the same detail.
function sourcesWorthCaching(f,sim){
 if(tune.undo4)return sim.burning>1&&f.W*f.H<=48000;
 return sim.burning>1
}
// One transient projection shared by all sources. Persist just the touched
// rectangles of the two grids, never an image of the world per fragment.
function scratch156(f,kernel){
 const a=f.scratch156??={area:new Float32Array(f.area.length),mask:new Uint8Array(f.mask.length)};
 const s=kernel?.tile;
 if(s&&a.skin!==s){a.skin=s;s.fill(0)}
 if(!s&&(!a.skin||!a.skin.length))a.skin=new Float32Array(f.skin.length);
 return a
}
function save156(f,tile,roots,start,count){
 const a=f.scratch156,w=Math.max(0,tile.r-tile.l+1),h=Math.max(0,tile.b-tile.t+1);
 const gw=Math.max(0,tile.ar-tile.al+1),gh=Math.max(0,tile.ab-tile.at+1);
 const size=w*h,gsize=gw*gh,jets=count-start;
 function capacity(n){return Math.ceil(n*1.125/16)*16}
 if(!tile.skin||tile.skin.length<size||tile.skin.length>4*Math.max(size,64)){
  tile.skin=new Float32Array(capacity(size));tile.mask=new Uint8Array(tile.skin.length)
 }
 if(!tile.area||tile.area.length<gsize||tile.area.length>4*Math.max(gsize,32))
  tile.area=new Float32Array(capacity(gsize));
 if(!tile.jets||tile.jets.length<jets||tile.jets.length>4*Math.max(jets,32))
  tile.jets=new Float32Array(capacity(jets));
 for(let j=0;j<jets;j++)tile.jets[j]=roots[start+j];
 tile.used=jets;
 for(let j=0,n=0;j<gh;j++){
  const k=(j+tile.at)*f.nx+tile.al;
  for(let i=k;i<k+gw;i++){tile.area[n++]=a.area[i];a.area[i]=0}
 }
 for(let j=0,n=0;j<h;j++){
  const k=(j+tile.t)*f.W+tile.l;
  for(let i=k;i<k+w;i++){
   tile.mask[n]=a.mask[i];tile.skin[n++]=a.skin[i];a.mask[i]=a.skin[i]=0
  }
 }
}
function addProjection(f,a){
 const {area,mask,skin,W,nx}=f;
 let n=0;
 for(let j=a.at;j<=a.ab;j++){
  const last=j*nx+a.ar;
  for(let k=j*nx+a.al;k<=last;k++)area[k]+=a.area[n++]
 }
 f.sl=Math.min(f.sl,a.l);f.sr=Math.max(f.sr,a.r);f.st=Math.min(f.st,a.t);f.sb=Math.max(f.sb,a.b);
 n=0;
 for(let j=a.t;j<=a.b;j++){
  const last=j*W+a.r;
  for(let k=j*W+a.l;k<=last;k++){
   skin[k]+=a.skin[n];if(!mask[k])mask[k]=a.mask[n];n++
  }
 }
}
// Rotating the body changes the local up direction only at an octant
// boundary. Translation alone never changes exposed-neighbour membership.
function rim156(o,up){
 if(o.direction===up)return;
 const ids=o.order148,e=o.embers,rim=o.rim;
 for(let j=0;j<e.size;j++){
  const id=ids[j];
  rim[j]=up?!e.has(id+up):!(e.has(id-1)&&e.has(id+1)&&e.has(id-65536)&&e.has(id+65536))
 }
 o.direction=up
}
function fireSources(f,sim,particles,gx,gy,time,kernel=null,phase=0){
 const {W,H,grid,nx,ny,unit,step,weight,fx,fy,next:out,fed,tw}=f;
 let {area,mask,skin}=f;
 const s=sim.size,tab=fireSine;
 let primary=false;
 function flow(x,y,vx,vy,power,wind=false){
  const px=x/grid,py=y/grid,r=wind?2.3:4;
  const x0=Math.max(0,Math.ceil(px-r)),x1=Math.min(nx-1,Math.floor(px+r));
  const y0=Math.max(0,Math.ceil(py-r)),y1=Math.min(ny-1,Math.floor(py+r));
  for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++){
   const k=j*nx+i,dx=px-i,dy=py-j;
   if(wind){
    const t=1-(dx*dx+dy*dy)/5;
    if(t>0){const w=power*t*t;fx[k]+=vx*w;fy[k]+=vy*w;weight[k]+=w}
    continue
   }
   const side=(-gy*dx+gx*dy)*grid/unit,h=-(gx*dx+gy*dy)*grid/unit;
   const w=gx||gy?1-side*side*.45-(h-.59)*(h-.59)*1.04:1-(dx*dx+dy*dy)/5;
   if(w<=0)continue;
   const z=w*power,drag=Math.max(.035,plume.point-h*.31);
   const pull=side*Math.min(plume.pull,Math.max(.15,.83+2.6*h));
   fx[k]+=(vx*drag-gy*pull)*z;fy[k]+=(vy*drag+gx*pull)*z;weight[k]+=z
  }
 }
 function feed(x,y,r,power){
  if(power<.033)return;
  const x0=Math.max(1,Math.ceil(x-r)),x1=Math.min(W-2,Math.floor(x+r));
  const y0=Math.max(1,Math.ceil(y-r)),y1=Math.min(H-2,Math.floor(y+r)),inv=1/(r*r);
  for(let j=y0;j<=y1;j++){
   const h=1-(y-j)*(y-j)*inv;
   for(let i=x0;i<=x1;i++){
    const v=power*(h-(x-i)*(x-i)*inv),k=j*W+i;
    if(v>out[k]){if(primary&&mask[k]===1)mask[k]=3;out[k]=v;fed[(j>>2)*tw+(i>>2)]=1}
   }
  }
 }
 // Phase 0 executes the whole source pass locally. Phase 1 produces
 // the lattice in the worker. Phase 2 completes the same lattice in place.
 if(phase!==2){
 const reuse=steady(f,sim,gx,gy);
 let roots=f.roots,count=0;
 fed.fill(0);
 if(reuse){
  count=f.count;mask.set(f.warm);
  fx.set(f.sx);fy.set(f.sy);weight.set(f.sw)
 }else{
  fx.fill(0);fy.fill(0);weight.fill(0);
  f.cacheBytes=0;f.epoch++;f.gx=gx;f.gy=gy;f.sources=0;f.until=time+.4;f.ageSensitive=false;
  area.fill(0);mask.fill(0);skin.fill(0);
  f.sl=W;f.sr=0;f.st=H;f.sb=0;
  // Sum physical cell areas across *all* burning pieces before selecting
  // exposed emitters. A cut does not create a new source of energy.
  for(const b of sim.bodies){
   const o=b.art,embers=o.embers;
   if(!o.fire||b.pocket)continue;
   f.sources++;
   if(!embers?.size||o.charring||o.damp?.size||
      b.velocity.x||b.velocity.y||b.angularVelocity)f.until=0;
   if(f.until){
    let a=f.stamps.get(b);if(!a)f.stamps.set(b,a={});
    a.epoch=f.epoch;a.geometry=o.geometry;a.rev=o.burnRevision;a.embers=embers;a.size=embers.size;a.mesh=o.mesh;a.charred=o.charred?.size||0;
    a.x=b.position.x;a.y=b.position.y;a.angle=b.angle;a.s=o.s
   }
   // The zero-gravity recipe has a timer instead of an ember map.
   if(o.charring){
    const heat=Math.min(1,(1.64-o.charTime)*3,o.charTime*2.7);
    const v=b.vertices;
    for(let j=0;j<v.length;j++){
     const a=v[j],z=v[(j+1)%v.length],n=Math.ceil(Math.hypot(z.x-a.x,z.y-a.y)/(.115*s));
     for(let i=0;i<n;i++){
      const x=a.x+(z.x-a.x)*i/n,y=a.y+(z.y-a.y)*i/n;
      feed(x/step+.5,y/step+.5,unit*.15,heat*(.52+.22*tab[(time*1210+x*8+y*12)&1023]))
     }
    }
    continue
   }
   if(!embers?.size)continue;
   const ca=Math.cos(b.angle),sa=Math.sin(b.angle),sc=o.s/Shapes.N/step;
   const cx=o.mesh?.cx??Math.round(o.width*Shapes.N)/2,cy=o.mesh?.cy??Math.round(o.height*Shapes.N)/2;
   const dx=b.position.x/step+.5,dy=b.position.y/step+.5;
   const up=Math.round(gx*ca+gy*sa)+65536*Math.round(gy*ca-gx*sa);
   const life=Shapes.Ash.lifetime(o),end=Shapes.Ash.config.brittleAt;
   const interval=o.kind==='coal'?Shapes.Ash.config.coalInterval:Shapes.Ash.config.woodInterval;
   // Small detached chips can age several fuel units per tick. The
   // cached projection must expire before any one enters its taper.
   const advance=f.until||lowCost?(1+.4/interval)*Shapes.Ash.fuelStep(sim,b)/life:0;
   // Body velocities are normalised to a 60 Hz tick. Backtracing below
   // uses elapsed simulation seconds, regardless of the display rate.
   const rate=60*(b.timeScale??1)*(sim.engine.timing.timeScale??1);
   const vx=b.velocity.x*rate/s,vy=b.velocity.y*rate/s,omega=b.angularVelocity*rate/unit;
   const mass=sc*sc/(grid*grid);
   // Preserve the v155 grouping decision even though retained tiles
   // are now compact. Regrouping changes the order of Float32 additions.
   const still=lowCost&&embers.size>=270&&!vx&&!vy&&!omega&&!o.damp?.size&&sourcesWorthCaching(f,sim)&&
    (tune.undo4||(f.cacheBytes+=mask.length*5+area.byteLength+embers.size*24)<=12*1024*1024);
   let tile,offset=count,changed=false;
   if(still){
    kernel?.flush(skin,W);
    const map=f.staticSources??=new WeakMap();
    tile=map.get(b);
    if(tile&&tile.geometry===o.geometry&&tile.embers===embers&&tile.mesh===o.mesh&&tile.count===embers.size&&tile.x===dx&&tile.y===dy&&
       tile.sc===sc&&tile.angle===b.angle&&tile.up===up&&tile.until>time&&tile.wet===o.wetFrame&&tile.spent===(o.charred?.size||0)&&
       (!tile.dynamic||tile.revision===o.burnRevision)){
     if(tile.dynamic)f.ageSensitive=true;
     if(count+tile.used>roots.length){
      const more=new Float32Array(2*(count+tile.used));more.set(roots);f.roots=roots=more
     }
     for(let q=0;q<tile.used;q++)roots[count++]=tile.jets[q];
     addProjection(f,tile);continue
    }
    if(!tile){tile={};map.set(b,tile)}
    tile.x=dx;tile.y=dy;tile.mesh=o.mesh;tile.sc=sc;tile.angle=b.angle;tile.up=up;
    tile.count=embers.size;tile.embers=embers;tile.until=time+.4;tile.geometry=o.geometry;
    tile.wet=o.wetFrame;tile.spent=o.charred?.size||0;tile.revision=o.burnRevision;
    tile.l=W;tile.r=0;tile.t=H;tile.b=0;tile.al=nx;tile.ar=0;tile.at=ny;tile.ab=0;
    const tmp=scratch156(f,kernel);
    area=tmp.area;mask=tmp.mask;skin=tmp.skin
   }
   // Project the entire active area onto the face. The squared kernel is
   // area-normalised so overlapping grains and new seams do not add fuel.
   const spread=Math.max(1.45,sc*2.1),inv=1/(spread*spread),density=3*sc*sc*inv/Math.PI;
   if(o.damp?.size)for(const id of o.damp.keys()){
    const row=Math.round(id/65536),x=id-65536*row+.5-cx,y=row+.5-cy;
    const px=dx+sc*(ca*x-sa*y),py=dy+sc*(sa*x+ca*y);
    for(let j=Math.max(1,Math.ceil(py-.7*sc));j<=Math.min(H-2,py+.7*sc);j++)
     for(let i=Math.max(1,Math.ceil(px-.7*sc));i<=Math.min(W-2,px+.7*sc);i++)mask[j*W+i]=1
   }
   const order=o.order148,size=embers.size,wet=!!o.damp?.size;
   if(order)rim156(o,up);
   const vec=order&&kernel&&size>=8?kernel.block:null;
   const moving=vx||vy||omega;
   let memo;
   if(vec){
    const p=kernel.params;
    p[0]=dx;p[1]=dy;p[2]=sc;p[3]=ca;p[4]=sa;p[5]=life;p[6]=end;
    p[7]=plume.fade;p[8]=interval;p[9]=plume.rise;p[10]=mass;
    p[11]=vx;p[12]=vy;p[13]=omega;p[14]=grid;
    // Small stationary pieces retain their exact per-cell contributions,
    // not a pre-summed tile. This preserves float rounding on overlaps.
    if(!moving&&!tile&&size<=256){
     memo=o.memo;
     const hit=memo&&memo.x===dx&&memo.y===dy&&memo.angle===b.angle&&memo.sc===sc&&
      memo.end===end&&memo.life===life&&memo.interval===interval&&memo.grid===grid&&memo.changed===o.changed;
     if(!hit){
      kernel.transform(o,0,size);
      if(!memo||memo.stride<size)memo=o.memo={stride:size,values:new Float64Array(12*size)};
      const stride=memo.stride;
      for(let c=0;c<12;c++)for(let j=0;j<size;j++)memo.values[c*stride+j]=vec[(3+c)*256+j];
      memo.x=dx;memo.y=dy;memo.angle=b.angle;memo.sc=sc;memo.life=life;
      memo.end=end;memo.interval=interval;memo.grid=grid;memo.changed=o.changed
     }
    }
   }
   const iterator=order?null:embers.entries(),v=memo?memo.values:vec,stride=memo?memo.stride:256;
   for(let index=0;index<size;index++){
    let id,age;
    if(order){id=order[index];age=o.ages[index]}
    else{const cell=iterator.next().value;id=cell[0];age=cell[1]}
    if(vec&&!memo&&!(index&255))kernel.transform(o,index,Math.min(256,size-index));
    const at=memo?index:(index&255)+768;
    const t=v?v[at+2*stride]:age/life;
    if((tile&&!changed||f.until&&!f.ageSensitive)&&(.37+age*interval/plume.rise<1||t+advance>=end-plume.fade)){
     changed=true;f.ageSensitive=true
    }
    if(t>=end||wet&&o.damp.has(id))continue;
    let px,py;
    if(v){px=v[at];py=v[at+stride]}
    else{
     const row=order?0:Math.round(id/65536);
     const x=order?o.localX[index]:id-65536*row+.5-cx,y=order?o.localY[index]:row+.5-cy;
     px=dx+sc*(ca*x-sa*y);py=dy+sc*(sa*x+ca*y)
    }
    if(px<.5||px>=W-1||py<.5||py>=H-1)continue;
    const u=v?v[at+6*stride]:px/grid,z=v?v[at+7*stride]:py/grid;
    const ix=u|0,iy=z|0,k=ix+iy*nx,m=k+nx;
    let aa,ab,ba,bb,strength;
    if(v){
     aa=v[at+8*stride];ab=v[at+9*stride];ba=v[at+10*stride];bb=v[at+11*stride];
     strength=v[at+3*stride]
    }else{
     const ax=u-ix,ay=z-iy,fuel=Math.min(1,(end-t)/plume.fade),vol=mass*fuel;
     const a=vol*(1-ax),b=vol*ax;
     aa=a*(1-ay);ab=b*(1-ay);ba=a*ay;bb=b*ay;
     strength=Math.min(1,.37+age*interval/plume.rise)*fuel
    }
    area[k]+=aa;area[k+1]+=ab;area[m]+=ba;area[m+1]+=bb;
    if(tile){
     if(ix<tile.al)tile.al=ix;if(ix+1>tile.ar)tile.ar=ix+1;
     if(iy<tile.at)tile.at=iy;if(iy+1>tile.ab)tile.ab=iy+1
    }
    const velX=v?v[at+4*stride]:vx-omega*(py-dy),velY=v?v[at+5*stride]:vy+omega*(px-dx);
    if(moving){
     fx[k]+=aa*velX;fx[k+1]+=ab*velX;fx[m]+=ba*velX;fx[m+1]+=bb*velX;
     fy[k]+=aa*velY;fy[k+1]+=ab*velY;fy[m]+=ba*velY;fy[m+1]+=bb*velY
    }
    const xi=Math.max(1,Math.ceil(px-spread)),xe=Math.min(W-2,Math.floor(px+spread));
    const yi=Math.max(1,Math.ceil(py-spread)),ye=Math.min(H-2,Math.floor(py+spread));
    if(xi<f.sl)f.sl=xi;if(xe>f.sr)f.sr=xe;if(yi<f.st)f.st=yi;if(ye>f.sb)f.sb=ye;
    if(tile){tile.l=Math.min(tile.l,xi);tile.r=Math.max(tile.r,xe);tile.t=Math.min(tile.t,yi);tile.b=Math.max(tile.b,ye)}
    const gain=density*strength;
    if(kernel){
     const data=kernel.data;let n=kernel.used;
     data[n++]=px;data[n++]=py;data[n++]=inv;data[n++]=gain;
     data[n++]=xi;data[n++]=xe;data[n++]=yi;data[n++]=ye;
     kernel.used=n
    }else for(let j=yi;j<=ye;j++){
     const a=1-(py-j)*(py-j)*inv;
     for(let q=xi;q<=xe;q++){
      const v=a-(px-q)*(px-q)*inv;
      if(v>0)skin[j*W+q]+=gain*v*v
     }
    }
    // Only the exposed rim adds a jet to the surrounding air.
    const mx=Math.round(px),my=Math.round(py);
    if(!mask[my*W+mx])mask[my*W+mx]=2;
    if(o.charPiece&&sc>1.3){
     const l=Math.max(1,Math.ceil(px-.55*sc)),r=Math.min(W-2,Math.floor(px+.55*sc));
     for(let j=Math.max(1,Math.ceil(py-.55*sc));j<=Math.min(H-2,py+.55*sc);j++)
      for(let i=l;i<=r;i++)if(!mask[j*W+i])mask[j*W+i]=2
    }
    if(order?!o.rim[index]:up?embers.has(id+up):embers.has(id-1)&&embers.has(id+1)&&embers.has(id-65536)&&embers.has(id+65536))continue;
    if(count+6>roots.length){
     const more=new Float32Array(roots.length*2);more.set(roots);f.roots=roots=more
    }
    roots[count++]=px;roots[count++]=py;roots[count++]=sc;
    roots[count++]=strength;
    roots[count++]=velX;roots[count++]=velY
   }
   if(tile){
    kernel?.flush(skin,W);
    save156(f,tile,roots,offset,count);tile.dynamic=changed;
    area=f.area;mask=f.mask;skin=f.skin;addProjection(f,tile)
   }
  }
  kernel?.flush(skin,W);
  if(f.sources&&f.until){
   f.count=count;(f.warm??=new Uint8Array(mask.length)).set(mask)
  }else f.until=0
 }
 // The front-facing fuel is an emitter in the air just in front of the
 // visible solid. There is only one transported quantity, even at the rim.
 const ax=gx||gy?gx:0,ay=gx||gy?gy:-1,{zones,cores}=f;
 if(!reuse)gather(f,ax,ay);
 const invU=1/unit,direction=Math.min(1,Math.hypot(f.bx,f.by)*2);
 for(let i=1;i<=f.groups;i++){
  const p=cores[i],seed=p.x*.49+p.y*.23;
  p.broad=p.w>1.06&&p.h>.38&&direction>0;
  p.focus=p.x+Math.min(.83,p.w*.31)*swirl(seed,time*1.14);
  if(p.broad)burners(p,time,seed);
  p.tip=p.focus+Math.min(.22,p.w*.16)*swirl(seed+43,time*2.7);
  p.pulse=swirl(seed+79,time*3.4)
 }
 if(!reuse){
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
   const k=j*nx+i,p=cores[zones[k]];
   if(!p){fx[k]=fy[k]=0;continue}
   const across=(ax*j-ay*i)*grid*invU-p.x,level=((ax*i+ay*j)*grid*invU-p.y)/p.h;
   const m=area[k],w=Math.min(1,m*3.2);
   const ratio=Math.min(1,p.h*2.15/p.w);
   const gatherRate=p.broad?3.22+1.19*level:4.05+1.24*level;
   const pull=Math.min(4.75,Math.max(-4.75,-across*gatherRate))*(.36+.64*ratio);
   const drag=Math.max(.31,Math.min(.8,.57-.23*level));
   fx[k]=w*(drag*fx[k]/m-gy*pull*direction);
   fy[k]=w*(drag*fy[k]/m+gx*pull*direction);
   weight[k]=w
  }
 }
 for(let j=f.st;j<=f.sb;j++){
  const y=j*W,iy=Math.round(j/grid)*nx;
  for(let i=f.sl;i<=f.sr;i++){
   const k=y+i;
   if(skin[k]<.025)continue;
   const p=cores[zones[iy+Math.round(i/grid)]];
   const fuel=Math.min(1,skin[k]);
   let source=.13;
   if(p){
    const d=(ax*j-ay*i)*invU-p.focus,h=(ax*i+ay*j)*invU-p.y;
    const u=d/(.16+p.w),v=h/(.06+p.h);
    const wave=swirl(d*1.49+p.x,h*1.62-time*2.9);
    let jets;
    if(p.broad){
     const x=(d+p.focus-p.x)*p.sx+p.cx,y=h*p.sy+p.cy;
     let stream=0;
     if(x>=0&&x<p.cols-1&&y>=0&&y<2*p.cy+1){
      const m=x|0,n=y|0,a=x-m,b=y-n,k=n*p.cols+m,l=k+p.cols,J=p.jet;
      stream=(J[k]+a*(J[k+1]-J[k]))*(1-b)+(J[l]+a*(J[l+1]-J[l]))*b
     }
     const reach=Math.min(1,Math.max(0,.49+.93*v+.42*wave+.28*p.pulse));
     const z=(d-.46*wave)/(.22+.113*p.w);
     jets=.96*stream+(.61+.28*wave+.11*p.pulse)*reach/(1+z*z)+.045
    }else{
     const z=(u-.18*wave)*2.77;
     jets=(.71+.28*wave+.12*p.pulse)/(1+z*z)+.055
    }
    // Without buoyancy, pulsate in place. Do not send waves up the screen.
    const calm=direction<1?.22+.36*swirl(i*invU*1.6+time*.51,j*invU*1.6)+
     .16*swirl(j*invU*2.7,i*invU*2.7-time*.68):0;
    source+=p.fuel*(direction*(.028+.047*wave+jets)+(1-direction)*calm)
   }
   out[k]=Math.max(out[k],Math.min(1.13,source)*fuel);
   fed[(j>>2)*tw+(i>>2)]=1
  }
 }
 // The solver has already consumed gusts. Sample the moving air locally.
 for(let a=0;a<count;a+=6){
  const x=roots[a],y=roots[a+1],sc=roots[a+2],reach=Math.max(1.2,sc*1.12);
  if(gx||gy){
   const i=Math.round(x+reach*gx),j=Math.round(y+reach*gy);
   if(i>0&&i<W-1&&j>0&&j<H-1&&mask[j*W+i]===2)continue
  }
  const u=x/grid,v=y/grid,ix=u|0,iy=v|0,k=ix+iy*nx,rx=u-ix,ry=v-iy;
  const fill=(area[k]*(1-rx)+area[k+1]*rx)*(1-ry)+(area[k+nx]*(1-rx)+area[k+nx+1]*rx)*ry;
  const burn=roots[a+3],volume=Math.min(1.06,Math.sqrt(fill*2.35));
  const power=(.26+.74*volume)*burn;
  const along=(ax*y-ay*x)/unit;
  const p=cores[zones[Math.round(v)*nx+Math.round(u)]];
  const d=p?along-p.tip:0,width=p?.w||.42;
  const near=1/(1+d*d/((.25+.29*width)**2));
  const wave=swirl(along*1.57,time*2.7),burst=swirl(along*3.71+wave*.8,time*4.85);
  const pulse=p?.pulse||0;
  const side=Math.max(0,wave*.36+burst*.24+.05);
  // The lip provides a small pilot for thin shapes, never a second crown.
  const strength=power*(.034+.126*side+near*(.21+.075*pulse+.095*burst));
  feed(x,y,Math.max(1.34,.86*sc,unit*(.064+.096*power)),strength);
  if(!reuse){
   const pull=p?Math.max(-2.9,Math.min(2.9,(p.x-along)*1.78)):0;
   flow(x,y,roots[a+4]-gy*pull,roots[a+5]+gx*pull,.26*power)
  }
 }
 // Reuse the static pull before adding this frame's breeze.
 if(!reuse&&f.until){
  (f.sx??=new Float32Array(fx.length)).set(fx);
  (f.sy??=new Float32Array(fy.length)).set(fy);
  (f.sw??=new Float32Array(weight.length)).set(weight)
 }
 }
 if(phase===1)return;
 // Rasterise cold obstacles before adding independent sparks. A torch
 // touching a cold plate is visible on the plate but cannot flow through it.
 for(const body of sim.bodies){
  if(!body.pocket&&!body.isSensor&&!body.art.fire)shield(f,body)
 }
 for(const p of particles){
  if(p.type==='air'){
   flow(p.x/step+.5,p.y/step+.5,p.vx/s,p.vy/s,plume.wind*p.life/p.total,true);continue
  }
  // Body emissions have weakAt above their birth lifetime. Physical
  // particles still transfer heat, but would double-light their own cells.
  if(p.type!=='flame'||p.weakAt>p.total)continue;
  primary=true;
  const k=p.life/p.total;
  if(k>.62)feed(p.x/step+.5,p.y/step+.5,Math.max(1.6,p.r*.98/step),.83*k*k*k)
 }
 for(let i=0;i<weight.length;i++)if(weight[i]){
  const q=1/Math.max(.32+weight[i],Math.sqrt(fx[i]*fx[i]+fy[i]*fy[i])/5);
  fx[i]*=q;fy[i]*=q
 }
}
// A cool wisp follows the same air field as the flame, without feeding
// energy back into the thermal solver. The pool stores world coordinates.
function vapour(f,sim,time,dt,device){
 f.cloudGPU=null;
 const {step,unit,grid,W,H,nx,fx,fy,bx,by,fed,tw}=f;
 let pool=f.puffs,n=f.puffCount||0;
 const t=Math.floor(time*24+.0001);
 if(t!==f.smokeTime){
  f.smokeTime=t;
  for(const b of sim.bodies){
   const o=b.art;
   if(!smoking(o)||b.pocket||n>=96*7)continue;
   if(!pool)pool=f.puffs=new Float32Array(96*7);
   const p=o.focus,cs=Math.cos(b.angle),sn=Math.sin(b.angle),d=o.s/Shapes.N;
   const x=(p.x*cs-p.y*sn)*d,y=(p.x*sn+p.y*cs)*d;
   const a=fireSine[(t*57+b.id*251)&1023];
   pool[n++]=b.position.x+x;pool[n++]=b.position.y+y;
   pool[n++]=18*(b.velocity.x-b.angularVelocity*y);
   pool[n++]=18*(b.velocity.y+b.angularVelocity*x);
   pool[n++]=0;pool[n++]=Math.min(1,(o.heat-.055)*2.65)*(.8+.2*a);
   pool[n++]=a
  }
 }
 if(!n&&!sim.ashFx?.some(p=>p.k===4))return false;
 let cloud,queue,used=0;
 if(device?.vapour&&FieldPass.supported(device)){
  const capacity=4*(n/7+(sim.ashFx?.length||0));
  if(!(f.queueGPU?.length>=capacity))f.queueGPU=new Float64Array(Math.max(256,capacity*2));
  queue=f.queueGPU
 }else{cloud=f.cloud??=new Float32Array(W*H);cloud.fill(0)}
 function puff(x,y,r,z){
  if(queue){
   queue[used++]=x;queue[used++]=y;queue[used++]=r;queue[used++]=z;
   // Exactly the tiles with at least one interior sample, so the wake
   // cannot grow into tiles the original rasterizer would have skipped.
   const inv=1/(r*r);
   for(let j=Math.max(0,Math.ceil(y-r)>>2);j<=Math.min(H-2,y+r)>>2;j++){
    const v=Math.max(1,j*4,Math.min(H-2,j*4+3,Math.round(y)));
    const h=1-(y-v)*(y-v)*inv;
    for(let i=Math.max(0,Math.ceil(x-r)>>2);i<=Math.min(W-2,x+r)>>2;i++){
     const u=Math.max(1,i*4,Math.min(W-2,i*4+3,Math.round(x)));
     if(h-(x-u)*(x-u)*inv>0)fed[j*tw+i]=1
    }
   }
   return
  }
  const inv=1/(r*r),x0=Math.max(1,Math.ceil(x-r)),x1=Math.min(W-2,Math.floor(x+r));
  for(let j=Math.max(1,Math.ceil(y-r));j<=Math.min(H-2,y+r);j++){
   const h=1-(y-j)*(y-j)*inv;
   for(let i=x0;i<=x1;i++){
    const v=h-(x-i)*(x-i)*inv;
    if(v>0){cloud[j*W+i]+=z*v*v;fed[(j>>2)*tw+(i>>2)]=1}
   }
  }
 }
 let count=0;
 for(let i=0;i<n;i+=7){
  let x=pool[i],y=pool[i+1];
  const age=pool[i+4]+dt,a=pool[i+6];
  if(age>1.17||x<0||x>sim.w||y<0||y>sim.h)continue;
  const u=(x/step+.5)/grid,v=(y/step+.5)/grid,j=Math.round(v)*nx+Math.round(u);
  const twist=fireSine[(time*103+x*2.7+y*2.4+a*92)&1023]*.36+.25*a;
  const s=sim.size,k=1-Math.exp(-dt*6.8),lift=.94+.2*a;
  const vx=pool[i+2]*(1-k)+s*k*(bx*lift-by*twist+fx[j]);
  const vy=pool[i+3]*(1-k)+s*k*(by*lift+bx*twist+fy[j]);
  x+=dt*vx;y+=dt*vy;
  const strength=pool[i+5];
  pool[count++]=x;pool[count++]=y;pool[count++]=vx;pool[count++]=vy;
  pool[count++]=age;pool[count++]=strength;pool[count++]=a;
  puff(x/step+.5,y/step+.5,Math.max(1.45,unit*(.067+.213*age)),strength*.091*(1-age*.77))
 }
 f.puffCount=count;
 if(sim.ashFx)for(const p of sim.ashFx)if(p.k===4){
  const age=1-p.life/p.total;
  puff(p.x/step+.5,p.y/step+.5,Math.max(1.6,p.r/step*(2.2+age*2.4)),.076*(1-age))
 }
 if(queue){
  if(!used)return false;
  f.cloudGPU=FieldPass.cloud(device,f,queue,used/4);
  f.restoreCloud=()=>{
   queue=null;cloud=f.cloud??=new Float32Array(W*H);cloud.fill(0);
   for(let i=0;i<used;i+=4)puff(f.queueGPU[i],f.queueGPU[i+1],f.queueGPU[i+2],f.queueGPU[i+3]);
   f.cloudGPU=f.restoreCloud=null
  };
  if(!f.cloudGPU)f.restoreCloud()
 }
 return true
}
function smoking(o){
 return !o.fire&&o.focus&&o.heat>.068&&!o.brittle&&(o.kind==='wood'||o.kind==='coal')
}
// Reconstruct half-steps in density before applying the steep colour
// ramp. The highlight is then evaluated at four samples per flow cell.
const smokeLUT=Uint32Array.from({length:128},(_,i)=>(i<<24)|0x56545a);
function present(f,l,t,r,b){
 // Upload only the visible plume rectangle. Retain the high-water
 // size in 64-pixel blocks so a flickering tip cannot resize each frame.
 const w=2*(r-l)+2,h=2*(b-t)+2;
 if(w>f.pitch||h>f.rows){
  f.pitch=Math.max(f.pitch,Math.ceil(w/64)*64);
  f.rows=Math.max(f.rows,Math.ceil(h/64)*64);
  f.canvas.width=f.pitch;f.canvas.height=f.rows;
  f.img=f.ctx.createImageData(f.pitch,f.rows);
  f.rgba=new Uint32Array(f.img.data.buffer)
 }
 const {W,light,rgba,pitch}=f;
 function ink(v){return v<0?smokeLUT[Math.min(112,-v*216)|0]:fireLUT[Math.min(255,v*240)|0]}
 for(let j=t;j<b;j++){
  let k=j*W+l,p=(j-t)*2*pitch;
  for(let i=l;i<r;i++,k++,p+=2){
   const a=light[k],c=light[k+1],d=light[k+W],e=light[k+W+1];
   if(!(a||c||d||e)){
    rgba[p]=rgba[p+1]=rgba[p+pitch]=rgba[p+pitch+1]=0;continue
   }
   rgba[p]=ink(a);rgba[p+1]=ink(.5*(a+c));
   rgba[p+pitch]=ink(.5*(a+d));rgba[p+pitch+1]=ink(.25*(a+c+d+e))
  }
  // Bilinear sampling can read past a shrinking crop. Erase the guard
  // pixels so a bright edge from the preceding frame never leaks in.
  rgba[p]=rgba[p+1]=rgba[p+pitch]=rgba[p+pitch+1]=0
 }
 rgba.fill(0,(h-2)*pitch,h*pitch)
}
function carryPlume(f,old){
 const {W,H,step}=f,scale=step/old.step;
 for(let j=1;j<H-1;j++){
  const y=(j-.5)*scale+.5,yy=y|0,v=y-yy;
  for(let i=1;i<W-1;i++){
   const x=(i-.5)*scale+.5,xx=x|0,u=x-xx,k=yy*old.W+xx,z=old.prev;
   if(xx+1>=old.W||yy+1>=old.H)continue;
   const e=(z[k]*(1-u)+z[k+1]*u)*(1-v)+(z[k+old.W]*(1-u)+z[k+old.W+1]*u)*v;
   if(e>.001){f.prev[j*W+i]=e;f.live[(j>>2)*f.tw+(i>>2)]=1}
  }
 }
 f.on=old.on;f.bx=old.bx;f.by=old.by;f.puffs=old.puffs;f.puffCount=old.puffCount;f.smokeTime=old.smokeTime
}
// Compress the shoulders only at the colour pass. Neither temperature
// nor the velocity field depends on the selected highlight treatment.
function fireTone(f,i,j,k,value){
 if(!plume.softSides||value<=.65||f.skin[k]<=.025||!(f.gx||f.gy))return value;
 const p=f.cores[f.zones[Math.round(j/f.grid)*f.nx+Math.round(i/f.grid)]];
 if(!p)return value;
 const d=((f.gx*j-f.gy*i)/f.unit-p.focus)/(.12+.18*p.w);
 const side=Math.min(1,d*d)*Math.min(1,f.skin[k]*1.4);
 const excess=value-.65;
 return value-side*excess*(1-1/(1+3.1*excess))
}
// Only the visual field crosses the renderer boundary. Both modes
// consume the same CPU source projection, blockers and water stencil.
const fireTables={fireLUT,smokeLUT,fireSine,eddies};
function presentCPU(f,l,t,r,b){
 present(f,l,t,r,b);
 f.l=2*l;f.u=2*t;f.w=2*(r-l);f.h=2*(b-t);
 {const cpu157=globalThis.paint157;cpu157?.push('copy');f.ctx.putImageData(f.img,0,0,0,0,f.w+2,f.h+2);cpu157?.pop()}
}
function detachFire(f,keep){
 if(!f.gpu)return;
 const gl=f.gpu;f.gpu=null;
 try{
  if(keep){
   if(gl.restore(f)){
    if(f.on)presentCPU(f,0,0,f.W-1,f.H-1)
   }else{f.prev.fill(0);f.live.fill(0);f.light.fill(0);f.on=false}
  }
 }catch(e){
  f.prev.fill(0);f.live.fill(0);f.light.fill(0);f.on=false;
  console.warn('Огонь · восстановление Canvas',e)
 }finally{gl.dispose()}
}
function fireFallback(f,device,e){
 detachFire(f,true);
 device.fireFault=e.message||String(e);
 console.warn('Огонь · Canvas',e);
 device.onFireFallback?.(device.fireFault)
}
function transportCPU(f,time,dt,smoke,gm,bx,by){
  const {W,H,unit,slab,mask,tw,th,work,live,fed,light,grid,nx,fx,fy,prev:old,next:out}=f;
  // Grow only occupied tiles by the maximum back-trace distance.
  // Empty space between two fires never runs the transport kernel.
  const vel=unit*dt,pad=Math.ceil(vel*15/4),heatGain=1-Math.exp(-dt*(slab?8.2:21));
  work.fill(0);
  // Dilation of the live set by the full transport radius. Every
  // merged run has exactly the same union as the individual rectangles.
  if(!tune.undo4){
   if(f.on)for(let y=0;y<th;y++){
    const row=y*tw;
    for(let x=0;x<tw;x++){
     if(!live[row+x])continue;
     const a=Math.max(0,x-pad);
     while(x+1<tw&&live[row+x+1])x++;
     const b=Math.min(tw,x+pad+1);
     for(let j=Math.max(0,y-pad);j<=Math.min(th-1,y+pad);j++)work.fill(1,j*tw+a,j*tw+b)
    }
   }
  }else if(f.on)for(let y=0;y<th;y++)for(let x=0;x<tw;x++)if(live[y*tw+x]){
   const a=Math.max(0,x-pad),b=Math.min(tw,x+pad+1);
   for(let j=Math.max(0,y-pad);j<=Math.min(th-1,y+pad);j++)work.fill(1,j*tw+a,j*tw+b)
  }
  const tab=fireSine,T=time*1024,a=1024/unit;
  if(!f.frac){
   f.frac=new Float64Array(Math.max(W,H));f.cell=new Int32Array(f.frac.length);
   for(let i=0;i<f.frac.length;i++){f.cell[i]=i/grid|0;f.frac[i]=i/grid-f.cell[i]}
  }
  const {frac,cell}=f;
  // Sample eddies in world space so turning gravity cannot spin the
  // texture around the screen origin. At rest use unbiased local drift.
  const drift=Math.max(0,1-gm*2);
  let l=W,r=0,top=H,bottom=0;
  live.fill(0);light.fill(0);
  for(let ty=0;ty<th;ty++)for(let tx=0;tx<tw;tx++){
   const tile=ty*tw+tx;
   if(!work[tile]&&!fed[tile])continue;
   const x0=Math.max(1,4*tx),x1=Math.min(W-1,4*tx+4);
   const y0=Math.max(1,4*ty),y1=Math.min(H-1,4*ty+4);
   for(let j=y0;j<y1;j++){
    const ay=frac[j],row=cell[j]*nx;
    const h=-j*a;let d=x0*a;
    for(let i=x0,k=j*W+i;i<x1;i++,k++,d+=a){
     if(mask[k]&1){
      if(mask[k]===3){light[k]=out[k];live[tile]=1}
      else if(smoke&&f.cloud[k]>.005){light[k]=-f.cloud[k];live[tile]=1}
      out[k]=0;continue
     }
     if(work[tile]){
      const contact=Math.min(1,f.skin[k]);
      const roll=swirl(d*.00113+T*.00034,h*.00112-T*.00245);
      const wave=swirl(d*.00207+.82*roll,h*.00193-T*.00415);
      const small=tab[(d*2.35+h*1.74-T*4.85+wave*190)&1023];
      const fast=tab[(d*3.16-h*.64+T*1.33+roll*204)&1023];
      const speed=plume.lift+1.04*roll+.59*fast+.46*small+1.59*old[k]-(slab?.55:1.23)*contact;
      const bend=(1.28+.58*contact)*wave+1.31*roll+.25*small;
      const ax=frac[i],r0=row+cell[i],r1=r0+nx;
      const p=(1-ax)*(1-ay),q=ax*(1-ay),z=(1-ax)*ay,w=ax*ay;
      const dx=vel*(bx*speed+(-by*bend+drift*fast)+p*fx[r0]+q*fx[r0+1]+z*fx[r1]+w*fx[r1+1]);
      const dy=vel*(by*speed+(bx*bend+drift*small)+p*fy[r0]+q*fy[r0+1]+z*fy[r1]+w*fy[r1+1]);
      const x=i-dx,y=j-dy;
      if(x>0&&x<W-1&&y>0&&y<H-1){
       const xx=x|0,yy=y|0,n=yy*W+xx,m=x-xx,t=y-yy;
       const energy=(old[n]*(1-m)+old[n+1]*m)*(1-t)+(old[n+W]*(1-m)+old[n+W+1]*m)*t;
       if(energy>.03){
        // The rising parcel keeps receiving heat in front of active fuel.
        // On leaving the emitter, it immediately begins to cool in open air.
        const cool=plume.cooling+.49*wave+.46*fast+.24*roll+.44*energy;
        const burn=out[k];
        const support=Math.min(1,contact*1.18)*(1-.32*drift);
        const value=Math.min(1.23,energy+dt*(support*(cool+1.64*(.28-energy)+2.21*burn+.5*roll+.38*wave)-cool));
        if(value>burn||contact>.025){
         // Intermediate samples catch a thin shield during a fast sweep.
         let blocked=false;
         for(let e=Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))),v=1;v<e;v++)
          if(mask[Math.round(j-dy*v/e)*W+Math.round(i-dx*v/e)]&1){blocked=true;break}
         // Warm a passing cooler parcel over time instead of clipping
         // its shape to the instantaneous emitter at every step.
         if(!blocked)out[k]=value>=burn?value:value+(burn-value)*heatGain
        }
       }else if(contact>.025)out[k]*=Math.max(.26,heatGain)
      }
     }else if(f.skin[k]>.025){
      // A cold tile must warm up just like an empty cell in a live tile.
      // Otherwise the last embers can flash as tiles leave the work list.
      out[k]*=Math.max(.26,heatGain)
     }
     if(out[k]<.031){
      out[k]=0;
      if(smoke&&f.cloud[k]>.005){light[k]=-f.cloud[k];live[tile]=1}
      continue
     }
     live[tile]=1;
     light[k]=fireTone(f,i,j,k,out[k])
    }
   }
   if(live[tile]){
    if(l>x0)l=x0;if(r<x1)r=x1;if(top>y0)top=y0;if(bottom<y1)bottom=y1
   }
  }
  f.prev=out;f.next=old;f.on=l<r;
  if(f.on)presentCPU(f,l-1,top-1,r,bottom)
}
function fieldSize148(sim,s){
 const budget=plume.pixels;
 const step=Math.max(s/plume.detail,Math.sqrt(sim.w*sim.h/budget),1);
 const W=Math.ceil(sim.w/step)+2,H=Math.ceil(sim.h/step)+2,unit=s/step;
 return {step,W,H,unit}
}
function wind148(f,sim,dt){
  // Let the emitter, convergence, colour and air rotate together. Keep
  // the old wake in world coordinates, even as the driving force fades.
  const g=sim.engine.gravity,force=Math.hypot(g.x,g.y);
  const gain=force?Math.min(1.25,1/force):0,keep=f.on?Math.exp(-dt*8):0;
  let bx=(f.bx||0)*keep-g.x*gain*(1-keep),by=(f.by||0)*keep-g.y*gain*(1-keep);
  if(Math.abs(bx+g.x*gain)+Math.abs(by+g.y*gain)<.001){bx=-g.x*gain;by=-g.y*gain}

  const gm=Math.hypot(bx,by),gx=gm?bx/gm:0,gy=gm?by/gm:0;
  return {bx,by,gx,gy,gm}
}
function firePlan148(sim,emitters){
 if(emitters)emitters.length=0;
 const time=sim.t,s=sim.size,old=flames.get(sim);
 if(!(s>0&&sim.w>0&&sim.h>0)||old&&time>=old.t&&time-old.t<1/60-1e-6)return;
 let cells=0;
 for(const b of sim.bodies){
  if(!b.art.fire||b.pocket)continue;
  if(b.art.charring||!b.art.embers?.size)return;
  cells+=b.art.embers.size;
  if(emitters)emitters.push(b)
 }
 if(!cells)return;
 const {W,H,step,unit}=fieldSize148(sim,s);
 const reset=!old||time<old.t||time-old.t>.2||old.bodies!==sim.bodies;
 // A resize may require reading the old field once. Keep the existing
 // handoff in firelight, then resume parallel work on the next step.
 if(!reset&&(old.W!==W||old.H!==H||step!==old.step||unit!==old.unit))return;
 const f=reset?{on:false,t:time-1/60}:old;
 const grid=Math.max(3,unit*plume.grid);
 const {woodInterval,coalInterval,brittleAt}=Shapes.Ash.config;
 return {W,H,step,unit,grid,nx:Math.ceil(W/grid)+3,ny:Math.ceil(H/grid)+3,
  tw:Math.ceil(W/4),th:Math.ceil(H/4),reset,cells,config:{woodInterval,coalInterval,brittleAt},
  ...wind148(f,sim,Math.min(.05,time-f.t))}
}
function workerSource148(){
 return [steady,swirl,makeEddies148,gather,burners,sourcesWorthCaching,scratch156,save156,addProjection,rim156,fireSources]
  .map(fn=>fn.toString()).join('\n')+
  '\nconst plume='+JSON.stringify(plume)+',eddies=makeEddies148(),fireSine=new Float32Array(1024);'
}
function firelight(c,particles,s,time,sim,renderer,work){
 if(renderer)renderer.fireDrawn=false;
 const gpu=renderer&&!renderer.failed&&!renderer.fireFault&&typeof FireGL!=='undefined'?renderer:null;
 let f=flames.get(sim);
 let cells=0,sources=0,active=false;
 for(const b of sim.bodies){
  const o=b.art;
  if(o.fire){cells+=o.embers?.size||1;sources++;active=true}
  else if(smoking(o))active=true
 }
 active=active||particles.some(p=>p.type==='flame')||sim.ashFx?.some(p=>p.k===4);
 if(f?.gpu&&f.gpu.device!==gpu)detachFire(f,true);
 if(f?.gpu&&f.gpu.expired()){
  detachFire(f,false);f.on=false;f.live.fill(0);f.prev.fill(0);f.light.fill(0)
 }
 if(!active&&!f?.on)return;
 if(!active&&!sim.bodies.length&&!particles.length){detachFire(f,false);flames.delete(sim);return}
 if(!(s>0&&sim.w>0&&sim.h>0&&Number.isFinite(s+sim.w+sim.h+time)))return;
 // World coordinates keep the texture stable under camera zoom.
 const busy=cells>(f?.busy?1250:2200)||!!(f?.busy&&!active);
 // Many simultaneous emitters cover more tiles than a single slab.
 // Retain slab heat dynamics at a fixed spatial resolution.
 const crowded=busy&&(sources>=(f?.crowded?8:14)||!!(f?.crowded&&!active));

 const slab=busy&&!crowded&&(cells>(f?.slab?3450:4850)||!!(f?.slab&&!active));
 const {step,W,H,unit}=fieldSize148(sim,s);
 const reset=!f||time<f.t||time-f.t>.2||f.bodies!==sim.bodies;
 if(reset||f.W!==W||f.H!==H||f.step!==step||f.unit!==unit){
  const old=f;
  f=makePlume(sim,W,H,step,s,time);flames.set(sim,f);
  const carry=!reset&&(old.busy!==busy||old.crowded!==crowded||old.slab!==slab);
  if(old)detachFire(old,carry);
  if(carry)carryPlume(f,old)
 }
 f.busy=busy;f.crowded=crowded;f.slab=slab;
 if(time-f.t>1/60-1e-6){
  const dt=Math.min(.05,time-f.t);f.t=time;
  const {bx,by,gx,gy,gm}=wind148(f,sim,dt);
  f.bx=bx;f.by=by;
  if(!work?.sources(f,sim,particles,gx,gy,time,fireSources)){
   f.next.fill(0);
   fireSources(f,sim,particles,gx,gy,time)
  }
  const {mask}=f;
  // Cool the field locally, including the wake left by doused wood.
  for(const p of sim.water.drops)if(!p.fluid){
   const x=p.x/step+.5,y=p.y/step+.5,r=Math.max(1,unit*.076);
   for(let j=Math.max(1,Math.ceil(y-r));j<=Math.min(H-2,y+r);j++){
    const dx=Math.sqrt(Math.max(0,r*r-(j-y)*(j-y)));
    mask.fill(1,j*W+Math.max(1,Math.ceil(x-dx)),j*W+Math.min(W-1,Math.floor(x+dx)+1))
   }
  }
  globalThis.paint157?.push('smoke');
  const smoke=vapour(f,sim,time,dt,gpu);
  globalThis.paint157?.pop();
  if(gpu&&!gpu.failed){
   globalThis.paint157?.push('gl');
   try{
    f.gpu??=new FireGL(gpu,f,fireTables);
    const pad=Math.ceil(unit*dt*15/4),heatGain=1-Math.exp(-dt*(slab?8.2:21));
    f.gpu.step(f,dt,smoke,pad,heatGain,Math.max(0,1-gm*2),plume)
   }catch(e){fireFallback(f,gpu,e)}finally{globalThis.paint157?.pop()}
  }
  if(!f.gpu){
   if(f.cloudGPU)f.restoreCloud();
   transportCPU(f,time,dt,smoke,gm,bx,by)
  }
  f.cloudGPU=f.restoreCloud=null
 }
 if(f.on&&gpu&&!gpu.fireFault){
  globalThis.paint157?.push('gl');
  try{
   // Switching to WebGL while paused imports the existing CPU field
   // directly. Do not advance it, respawn particles or consume a tick.
   f.gpu??=new FireGL(gpu,f,fireTables);
   f.gpu.paint(c,f);return
  }catch(e){fireFallback(f,gpu,e)}finally{globalThis.paint157?.pop()}
 }
 if(!f.on)return;
 c.save();c.imageSmoothingEnabled=true;c.globalAlpha=1;
 {const cpu157=globalThis.paint157;cpu157?.push('copy');c.drawImage(f.canvas,0,0,f.w,f.h,(f.l-1.5)*step*.5,(f.u-1.5)*step*.5,f.w*step*.5,f.h*step*.5);cpu157?.pop()};c.restore()
}
function drawHeat(c,b,time,renderer){
 const o=b.art;
 if(o.charred?.size||o.temper||o.fire||o.focus||o.damp?.size||
    o.quenched?.size&&stamps.get(b)?.dryPaint!==paintFrame)Shapes.scorch(c,b,time,false,false,
      b.label==='wood'||b.label==='coal'?renderer:null);
 if(o.heat>.02&&!o.focus&&o.kind!=='iron'&&o.kind!=='ice'&&!o.fire){
  c.save();c.globalAlpha=.52*o.heat*(o.fade??1);c.fillStyle='#ff5a17';
  if(o.mesh){
   c.scale(o.s/Shapes.N,o.s/Shapes.N);c.fill(Shapes.outline(o.mesh),'evenodd')
  }else{
   const w=o.width*o.s,h=o.height*o.s;
   c.beginPath();c.roundRect(-w/2,-h/2,w,h,Math.min(w,h)*.18);c.fill()
  }
  c.restore()
 }
}
const moulded=new Set(['iron','brick','plastic','rubber','coal']);
function batchable(b,o,filled,metal,renderer,live){
 if(o.flex||o.relax?.elastic||filled.has(b)||metal||o.fade!=null||o.active===false||o.jet||o.bubble||o.motor)return false;
 if(b.label==='wood'&&o.sheet||b.label==='coal'&&o.mesh)return !live||o.mesh&&(renderer.hot||
   renderer.multi&&b.label==='wood'&&o.damp?.size&&!o.fire&&!o.temper&&!o.charred?.size);
 // An opaque, stable surface can continue an existing group even
 // when the user has not enabled GPU rendering of all other solids.
 if(live||!renderer.solids&&!(renderer.multi&&renderer.faces.length))return false;
 if(b.label==='stone')return !!o.sheet;
 if(!moulded.has(b.label)||!o.mesh&&(o.stage||o.wobble))return false;
 return true
}
// Damage is measured in backing-store pixels. Each pass owns its marks,
// not an RGBA framebuffer. Replay the intersecting layers in painter order.
const TILE=32;
class Damage {
 constructor(){this.cells=new Uint8Array(0)}
 reset(cols,rows){
  this.cols=cols;this.bands=rows;
  if(this.cells.length<cols*rows)this.cells=new Uint8Array(cols*rows);
  else this.cells.fill(0,0,cols*rows)
 }
 mark(a){
  if(a.l>=a.r)return;
  for(let i=a.t;i<a.d;i++)this.cells.fill(1,i*this.cols+a.l,i*this.cols+a.r)
 }
 dot(x,y,pad){
  const n=this.cols,l=Math.max(0,Math.floor((x-pad)/TILE)),r=Math.min(n,Math.ceil((x+pad)/TILE));
  if(l>=r)return;
  const d=Math.min(this.bands,Math.ceil((y+pad)/TILE));
  for(let i=Math.max(0,Math.floor((y-pad)/TILE));i<d;i++)this.cells.fill(1,i*n+l,i*n+r)
 }
}
class Layer {
 constructor(){this.old=new Damage();this.next=new Damage()}
 update(dst,cols,rows,changed){
  this.changed=changed;
  if(changed)this.next.reset(cols,rows);
  return this.next
 }
 merge(dst){
  if(!this.changed)return;
  const a=this.next.cells,b=this.old.cells;
  for(let i=0;i<dst.cols*dst.bands;i++)dst.cells[i]|=a[i]|b[i];
  const tmp=this.old;this.old=this.next;this.next=tmp
 }
 intersects(dst){
  if(this.changed)return true;
  const a=this.old.cells;
  for(let i=0;i<dst.cols*dst.bands;i++)if(a[i]&&dst.cells[i])return true;
  return false
 }
}
class DryFrame extends Damage {
 constructor(){
  super();this.rows=new WeakMap();this.previous=[];this.current=[];
  this.grains=new Layer();this.fluid=new Layer();this.fx=new Layer();
  this.serial=0;this.valid=false;this.pixels=0;this.reason='старт'
 }
 layers(sim,all){
  const z=this.scale,n=this.cols,h=this.bands,q=sim.pbd,w=sim.water;
  const sand=q.items,aux=sim.grains!==q?sim.grains?.items:null;
  const count=sand.length+(aux?.length||0);
  // Respect the granular renderer's delta contract. A resting bed can
  // be uncovered by a moving body without rescanning its particles.
  const changed=all||count!==this.grainCount||count>0&&
   (aux?.length||q.mixed||q.cooling||q.fullPaint||q.revision!==this.grainRev||q.changes.length||q.showParticles!==this.points);
  const a=this.grains.update(this,n,h,!!changed);
  if(changed){
   const pad=sim.size*z*.75+24;
   for(const p of sand)a.dot(p.x*z,p.y*z,pad);
   if(aux)for(const p of aux)a.dot(p.x*z,p.y*z,pad);
   this.grainRev=q.revision;this.grainCount=count;this.points=q.showParticles
  }
  this.grains.merge(this);
  // Liquid silhouettes, dust and particles can animate in place.
  const flow=w.drops.length||w.fumes?.length;
  const water=this.fluid.update(this,n,h,!!(all||flow||this.flow));
  this.flow=flow;
  if(flow){
   const pad=w.spacing*z*6+12;
   for(const p of w.drops)water.dot(p.x*z,p.y*z,pad+Math.abs(p.spike||0)*w.spacing*z*2);
   if(w.fumes)for(const p of w.fumes)water.dot(p.x*z,p.y*z,pad)
  }
  this.fluid.merge(this);
  const dust=sim.p2.world.materials.dust;
  const effects=dust.count||sim.particles.length||sim.rings.length||sim.ashFx?.length;
  const fx=this.fx.update(this,n,h,!!(all||effects||this.effects));
  this.effects=effects;
  if(effects){
   const k=z/sim.p2.scale;
   for(let i=0;i<dust.count;i++)fx.dot(dust.x[i]*k,dust.y[i]*k,k*dust.r[i]+3);
   for(const p of sim.particles)fx.dot(p.x*z,p.y*z,(4*p.r*Math.max(1,p.stretch||1)+sim.size*.1)*z+8);
   for(const r of sim.rings)fx.dot(r.x*z,r.y*z,sim.size*(1+7*r.t)*z+6);
   if(sim.ashFx)for(const p of sim.ashFx)fx.dot(p.x*z,p.y*z,5*p.r*z+8)
  }
  this.fx.merge(this)
 }
 full(reason){this.reason=reason;this.pixels=this.width*this.height;return true}
 fallback(reason){this.previous.length=this.current.length=0;this.full(reason);return undefined}
 window(c,sim,renderer,work,preview,metal){
  const valid=this.valid,tr=c.getTransform(),z=tr.a,W=c.canvas.width,H=c.canvas.height;
  const all=!valid||this.epoch!==work.viewEpoch||this.width!==W||this.height!==H||
   this.scale!==z||this.mode!==!!renderer||sim!==this.owner;
  this.valid=false;this.width=W;this.height=H;this.scale=z;this.mode=!!renderer;
  this.epoch=work.viewEpoch;this.owner=sim;this.suppressed=0;this.changed=0;
  if(!work.dry||preview||metal)return this.fallback('наложение диагностики');
  if(sim.links.size||sim.balloons.length||sim.lab.joints.size||sim.lab.joints.length||
     sim.lab.queue.length)return this.fallback('связи');
  if(!(z>0)||tr.b||tr.c||tr.e||tr.f||tr.d!==z)return this.fallback('камера');
  if(flames.get(sim)?.on||sim.particles.some(p=>p.type==='flame')||sim.ashFx?.some(p=>p.k===4))
   return this.fallback('свет огня');
  const cols=Math.ceil(W/TILE),rows=Math.ceil(H/TILE);
  this.reset(cols,rows);
  this.current.length=0;this.serial++;
  let index=0,previous=-1,reorder=false;
  for(const b of sim.bodies){
   const o=b.art,m=o.mesh;
   if((b.label!=='wood'&&b.label!=='cube')||o.flex||o.jet||o.pin||o.bubble||o.motor||
      o.fade!=null||o.relax?.elastic||o.active===false||b.pocket||
      o.carbon||o.temper||o.fire||o.focus||smoking(o))return this.fallback('иной материал или эффект');
   let a=this.rows.get(b);
   if(!a){a={};this.rows.set(b,a)}
   const known=!all&&a.serial===this.serial-1;
   if(known){
    if(a.index<previous)reorder=true;
    previous=a.index
   }
   a.index=index++;a.serial=this.serial;this.current.push(a);
   const geometry=!known||a.mesh!==m||a.path!==m?.path||a.sheet!==o.sheet||
    a.lines!==m?.lines||a.n!==m?.lines?.length||a.color!==o.color||
    a.kind!==b.label||a.skin!==o.skin||a.size!==o.s||a.w!==o.width||a.h!==o.height;
   if(geometry){
    a.kind=b.label;a.mesh=m;a.path=m?.path;a.sheet=o.sheet;a.color=o.color;
    a.lines=m?.lines;a.n=m?.lines?.length;a.skin=o.skin;a.size=o.s;a.w=o.width;a.h=o.height;
    let rx=m?Math.max(m.cx-m.left,m.right-m.cx)/18:(o.width||1)/2;
    let ry=m?Math.max(m.cy-m.top,m.bottom-m.cy)/18:(o.height||1)/2;
    if(m)for(const loop of m.faces||m.loops||(m.rim?[m.rim]:[]))for(const point of loop){
     rx=Math.max(rx,Math.abs(point[0]-m.cx)/18);
     ry=Math.max(ry,Math.abs(point[1]-m.cy)/18)
    }
    a.rx=rx*o.s;a.ry=ry*o.s;a.radius=Math.hypot(a.rx,a.ry)
   }
   const x=b.position.x*z,y=b.position.y*z;
   const animated=!!(o.wobble||o.spring2||o.heat||o.damp?.size||o.quenched?.size||o.charred?.size);
   const dynamic=animated||a.animated;
   a.animated=animated;
   if(!geometry&&!dynamic){
    if(a.x===x&&a.y===y&&a.angle===b.angle)continue;
    // The reference is the last rendered pose, never last tick. No
    // tolerance on final sleep, select, grip, fresh cuts or free flight.
    if(o.torn&&!b.isSleeping&&!work.selected?.has(b)&&b.speed*z<.45&&
       Math.abs(b.angularVelocity)*a.radius*z<.45){
     const i=sim.p2.row(b),mover=sim.p2.world.matter;
     if(i>=0&&mover.settled[i]>=6&&mover.support[i]&&!mover.control[i]&&
        Math.hypot(x-a.x,y-a.y)+Math.abs(b.angle-a.angle)*a.radius*z<=.4){
      this.suppressed++;continue
     }
    }
   }
   if(known)this.mark(a);
   const co=Math.abs(Math.cos(b.angle)),sn=Math.abs(Math.sin(b.angle));
   const extra=(animated?.34:.07)*o.s*z+5;
   const dx=(co*a.rx+sn*a.ry)*z+extra,dy=(sn*a.rx+co*a.ry)*z+extra;
   a.x=x;a.y=y;a.angle=b.angle;
   a.l=Math.max(0,Math.floor((x-dx)/TILE));a.r=Math.min(cols,Math.ceil((x+dx)/TILE));
   a.t=Math.max(0,Math.floor((y-dy)/TILE));a.d=Math.min(rows,Math.ceil((y+dy)/TILE));
   this.changed++;this.mark(a)
  }
  for(const a of this.previous)if(a.serial!==this.serial)this.mark(a);
  const tmp=this.previous;this.previous=this.current;this.current=tmp;tmp.length=0;
  this.layers(sim,all);
  if(all||reorder)return this.full(all?'начало или смена вида':'порядок тел');
  if(index&&this.changed>.78*index)return this.full('массовое движение');
  this.l=W;this.t=H;this.r=this.d=this.pixels=0;
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
   if(!this.cells[y*cols+x])continue;
   this.pixels+=Math.min(W-x*TILE,TILE)*Math.min(H-y*TILE,TILE);
   this.l=Math.min(this.l,x*TILE);this.t=Math.min(this.t,y*TILE);
   this.r=Math.max(this.r,(x+1)*TILE);this.d=Math.max(this.d,(y+1)*TILE)
  }
  if(!this.pixels){this.reason='повтор';return false}
  if(this.pixels>.66*W*H)return this.full('большая площадь');
  this.reason='локально';
  return this
 }
 // Evaluate a single split on either axis. Prefix/suffix envelopes let
 // scattered tiles share a blit without a drawImage per tile. The fixed
 // cost of another texture handoff must be paid for by a large empty gap.
 split(x,y,w,h){
  const area=w*h;
  if(area<300000||this.pixels>.62*area)return null;
  const n=Math.max(this.cols,this.bands);
  if(!this.strips||this.strips.length<6*n)this.strips=new Int32Array(6*n);
  const a=this.strips,out=this.boxes??=new Float64Array(8);
  let best=area-Math.max(220000,area*.38),found=false;
  for(let turn=0;turn<2;turn++){
   const l=turn?y:x,t=turn?x:y,r=l+(turn?h:w),d=t+(turn?w:h);
   const from=Math.floor(l/TILE),to=Math.ceil(r/TILE);
   const top=Math.floor(t/TILE),bottom=Math.ceil(d/TILE);
   let lo=d,hi=t,start=r,end=l;
   for(let i=to-1;i>=from;i--){
    let mn=d,mx=t;
    for(let j=top;j<bottom;j++){
     if(!this.cells[turn?i*this.cols+j:j*this.cols+i])continue;
     mn=Math.min(mn,j*TILE);mx=(j+1)*TILE
    }
    const k=6*i;
    a[k]=Math.max(t,mn);a[k+1]=Math.min(d,mx);
    if(mn<mx){
     lo=Math.min(lo,a[k]);hi=Math.max(hi,a[k+1]);
     start=Math.max(l,i*TILE);end=Math.max(end,Math.min(r,(i+1)*TILE))
    }
    a[k+2]=start;a[k+3]=lo;a[k+4]=end;a[k+5]=hi
   }
   lo=d;hi=t;start=r;
   for(let i=from;i<to-1;i++){
    const k=6*i;
    if(a[k]>=a[k+1])continue;
    start=Math.min(start,Math.max(l,i*TILE));end=(i+1)*TILE;
    lo=Math.min(lo,a[k]);hi=Math.max(hi,a[k+1]);
    const u=a[k+8],v=a[k+9],p=a[k+10],q=a[k+11];
    if(p<=u)break;
    const cost=(end-start)*(hi-lo)+(p-u)*(q-v);
    if(cost>=best)continue;
    best=cost;found=true;
    out[turn]=start;out[1-turn]=lo;out[2+turn]=end-start;out[3-turn]=hi-lo;
    out[4+turn]=u;out[5-turn]=v;out[6+turn]=p-u;out[7-turn]=q-v
   }
  }
  return found?out:null
 }
 clip(c){
  const n=this.cols;
  for(let y=0;y<this.bands;y++){
   for(let x=0;x<n;){
    if(!this.cells[y*n+x]){x++;continue}
    const start=x;
    while(x<n&&this.cells[y*n+x])x++;
    c.rect(start*TILE,y*TILE,(x-start)*TILE,TILE)
   }
  }
  c.clip()
 }
 outside(b){
  const a=this.rows.get(b);
  for(let y=a.t;y<a.d;y++)for(let x=a.l;x<a.r;x++)if(this.cells[y*this.cols+x])return false;
  return true
 }
}
function draw(c,sim,preview,metal,renderer=null,work=null){
 const cache=work&&(work.dryFrame??=new DryFrame());
 const view=cache?.window(c,sim,renderer,work,preview,metal);
 if(sim.profile&&cache){
  sim.profile.regionMode=cache.reason;sim.profile.dirtyPixels=cache.pixels;
  sim.profile.tinyMoves=cache.suppressed
 }
 if(view===false){
  cache.valid=true;
  if(sim.profile)sim.profile.staticLayer=true;
  return
 }
 const clip=view===cache&&!!cache;
 if(clip){
  if(renderer)renderer.damage=view;
  c.save();const tr=c.getTransform();c.resetTransform();c.beginPath();
  view.clip(c);c.setTransform(tr);
 }
 try{
  drawBase(c,sim,metal,renderer,work,clip?view:null,view===true?cache:null);
  drawFire(c,sim,preview,renderer,work);
  if(cache)cache.valid=view!==undefined
 }finally{
  if(clip){c.restore();if(renderer)renderer.damage=null}
 }
}
// Both paths execute the same two passes. Only the fire pass consumes
// worker output. Everything below it can already be rasterized 1:1.
function drawBase(c,sim,metal,renderer,work,clip=null,held=null){
 if(work?.dryFrame)work.dryFrame.valid=false;
 if(sim.profile&&!sim.profile.regionMode){
  sim.profile.regionMode='поле огня';sim.profile.dirtyPixels=c.canvas.width*c.canvas.height
 }
 const {w,h,bodies,particles,rings,size:s}=sim;
 pixelScale=Math.abs(c.getTransform?.()?.a)||1;frameResources();
 if(c!==work?.stage)c.clearRect(0,0,w,h);
 if(renderer){
  const stats=renderer.stats??={};
  stats.bytes=stats.hot=stats.fx=stats.shadow=stats.smoke=stats.fields=stats.acid=0
 }
 const cpu=globalThis.paint157;
 const view157=c.getTransform();
 // The smoothed surface can extend slightly past the collision boundary.
 // Opaque solids cover it, including rotated and partially erased shapes.
 if(!clip||clip.fluid.intersects(clip))fluids(c,sim.water,sim.t,renderer);
 rearLinks(c,sim);
 // Render jelly as a translucent skin above its contents.
 const filled=work?(work.hosts??=new Set()):new Set();
 filled.clear();
 for(const b of bodies)if(b.pocket)filled.add(b.pocket.host);
 let ordered=bodies;
 if(filled.size){
  ordered=work?(work.layerOrder??=[]):[];
  ordered.length=0;
  for(const b of bodies)if(!filled.has(b))ordered.push(b);
  for(const host of filled)ordered.push(host)
 }
 const skip=work?(work.skip157??=new Set()):new Set();
 skip.clear();
 if(!metal&&view157.a>0&&view157.d===view157.a&&!view157.b&&!view157.c)
  for(const b of ordered)if(clip?.outside(b)||!filled.has(b)&&hiddenFace157(b,view157,c.canvas.width,c.canvas.height))skip.add(b);
 cpu?.push('gl');
 renderer?.prepare(c,ordered,filled,Shapes,false,skip);
 cpu?.pop();
 for(let b of ordered){
  if(b.label==='hole'||skip.has(b))continue;
  if(sim.profile)sim.profile.redrawn=(sim.profile.redrawn||0)+1;
  paintBody(c,b,sim,metal,renderer,filled,(clip||held)?.rows.get(b),view157)
 }
 faceQueue=null;renderer?.flush(c);renderer?.end();
 if(sim.profile){
  // RGBA8 allocation estimate, excluding driver copies and presentation.
  let texels=facePixels;
  for(const p of facePages)if(p.device)texels+=p.canvas.width*p.canvas.height;
  sim.profile.atlasPages=facePages.length;
  sim.profile.atlasBytes=texels*4
 }
 if(ordered!==bodies)ordered.length=0;
 filled.clear();skip.clear();
 cpu?.push('grains');
 // The solver still sees one bed. A new material needs only a finish.
 const q=sim.pbd,sandStats=sim.profile?.sand;
 const sandStart=sandStats&&performance.now();
 if(!clip||clip.grains.intersects(clip)){
 if(q?.mixed&&!q.showParticles)drawMixture(c,sim,q,renderer);
 else if(q){
  mixedLayers.delete(q);
  grains(c,sim,q,q.items,renderer)
 }
 if(sim.grains&&sim.grains!==q)grains(c,sim,sim.grains,sim.grains.items,renderer);
 q?.painted?.();
 }
 if(sandStats)sandStats.layer+=performance.now()-sandStart;
 cpu?.pop();frontDetails(c,sim,renderer)
}
function rearLinks(c,sim){
 const s=sim.size;
 for(const {a,b,rest} of sim.links.values()){
  const x=b.position.x-a.position.x,y=b.position.y-a.position.y;
  const d=Math.hypot(x,y);
  c.save();c.lineCap='round';
  c.lineWidth=Math.max(s*.04,s*(.25+.32*sim.strength(a,b))/(1+Math.max(0,d-rest)/s*3));c.strokeStyle='#4ac7a0';
  c.beginPath();c.moveTo(a.position.x,a.position.y);c.lineTo(b.position.x,b.position.y);c.stroke();
  c.strokeStyle='#99e7ae';c.lineWidth*=.42;c.stroke();c.restore()
 }
}
function paintBody(c,b,sim,metal,renderer,filled,pose,view157){
 const cpu=globalThis.paint157;
  const o=b.art;
  const x=pose?pose.x/view157.a:b.position.x,y=pose?pose.y/view157.a:b.position.y;
  const bodyAngle=pose?pose.angle:b.angle;
  cpu?.push(o.charPiece||o.torn||o.chipAge!=null||o.fractures>0||o.stage>0||o.mesh?.carbonCut?'debris':'faces');
  const live=o.charred?.size||o.temper||o.fire||o.focus||o.damp?.size||o.quenched?.size||o.heat>.02;
  if(renderer){
   // A plain block between shards must remain in z-order. The block
   // already has a ready, padded CPU sprite. Only join an open batch.
   const join=renderer.multi&&renderer.faces.length&&o.kind==='cube'&&!o.mesh&&
    !live&&!metal&&!o.flex&&!o.relax?.elastic&&!filled.has(b)&&o.active!==false&&
    o.fade==null&&!o.jet&&!o.motor&&!o.bubble&&cachedBlock(c,o,o.wobble);
   faceQueue=!renderer.failed&&(join||batchable(b,o,filled,metal,renderer,live))?renderer:null;
   if(!faceQueue&&renderer.faces.length)renderer.flush(c)
  }
  if(o.kind==='wood'&&o.sheet&&!live&&!metal&&!o.spring2&&!o.wobble&&!o.flex&&
     o.fade==null&&!o.relax?.elastic&&!filled.has(b)&&!o.jet&&!o.bubble&&!o.motor&&
     o.active!==false&&view157.a===view157.d&&!view157.b&&!view157.c&&
     readyWood(c,b,x,y,bodyAngle,view157)){
   if(sim.profile)sim.profile.readyFaces=(sim.profile.readyFaces||0)+1;
   cpu?.pop();return
  }
  c.save();c.translate(x,y);c.rotate(bodyAngle);
  if(b.art.spring2){
   const u=b.art.springAngle-b.angle,k=1-Math.min(.08,Math.abs(b.art.spring2)*.02);
   c.rotate(u);c.scale(k,1/k);c.rotate(-u)
  }
  if(filled.has(b))c.globalAlpha=.44;
  if(o.kind==='ice')c.globalAlpha=1-o.heat*.14;

  if(o.fade!=null){
   c.globalAlpha*=o.fade;
   if(o.carbon?.progress){const k=1-.27*o.carbon.progress;c.scale(k,k)}
  }
  if(o.relax?.elastic){
   const f=o.relax,t=Math.max(0,1-(f.at-sim.t)/f.duration);
   const strain=f.amount*(1-t)**2*Math.cos(t*6.6);
   const a=Math.atan2(f.y,f.x);
   const radius=.5*o.s*(Math.abs(f.x)*o.width+Math.abs(f.y)*o.height);
   c.rotate(a);c.translate(-radius*Math.max(0,strain),0);
   c.scale(1-strain,1+strain*f.spread);c.rotate(-a)
  }
  if(o.mesh)shaped(c,b,sim.t);
  else if(o.kind==='bomb'){
   c.scale(o.width,o.height);let d=o.s*.89;c.save();c.translate(0,0);c.scale(d/73,d/73);paint(c,'bomb',7,-11,100,0,sim.t);c.restore();
  }else if(o.kind==='brick'&&o.stage)fragment(c,o);
  else if(inks[o.kind]||o.kind==='cube'){
   const wobble=o.kind==='slime'?o.squash:(o.wobble||0)*Math.cos(sim.t*25);
   if(o.active===false)c.globalAlpha=.5;
   if((o.kind==='wood'||o.kind==='stone')&&!wobble){
    c.save();c.scale(o.s/18,o.s/18);surfaceTile(c,o.kind,b,null,true);c.restore()
   }else if(faceQueue&&moulded.has(b.label)){
    const w=18*(o.kind==='brick'?1.25:o.width||1),h=18*(o.kind==='brick'?.68:o.height||1);
    c.save();c.scale(o.s/18,o.s/18);
    if(!stamped(c,b,null,null,1,w,h,w/2,h/2,true)){
     faceQueue.flush(c);c.scale(.18,.18);c.translate(-50,-50);tile(c,o.kind,o.color,b)
    }
    c.restore()
   }else if(o.kind!=='cube'||!blockFace(c,o,wobble,b)){
    c.save();c.scale(o.s*(1+wobble)/100,o.s*(1-wobble)/100);c.translate(-50,-50);
    tile(c,o.kind,o.color,b);c.restore()
   }
  }
  else if(o.kind==='spring'){c.scale(o.width,o.height);paint(c,o.kind,0,0,o.s,Math.max(0,(o.ready-sim.t)/.22))}
  else{
   const wobble=(o.wobble||0)*Math.cos(sim.t*25);
   if(o.active===false)c.globalAlpha=.5;
   c.save();c.scale(o.width*(1+wobble),o.height*(1-wobble));
   paint(c,o.kind,0,0,o.s,o.pair??o.color,sim.t);c.restore()
  }
  if(live){
   cpu?.push('heat');
   if(!renderer?.finishFace(c,b,sim.t,drawHeat)){
    if(faceQueue)renderer.flush(c);
    drawHeat(c,b,sim.t,renderer)
   }
   cpu?.pop();
  }
  if(metal&&Shapes.deformable(b))metalMap(c,b,metal);
  if(o.jet||o.bubble||o.motor||b.label==='soil'||!o.mesh&&(b.label==='fan'||b.label==='mud'))detail(c,b,sim);
  if(filled.has(b)){
   c.globalAlpha=1;c.lineWidth=2;c.strokeStyle='#c8306cab';
   if(o.mesh){
    const d=o.s/Shapes.N;c.scale(d,d);c.lineWidth=2/d;c.stroke(Shapes.outline(o.mesh))
   }else{
    c.beginPath();c.roundRect(-o.s*.5,-o.s*.5,o.s,o.s,o.s*.25);c.stroke()
   }
  }
  c.restore();
  if(o.kind==='bomb'){
   const s=o.s*Math.min(o.width,o.height);
   c.lineWidth=.043*s;c.lineCap='round';c.strokeStyle=o.fuse<1?'#ff7850':'#f6c559';
   c.beginPath();c.arc(x,y,s*.31,-Math.PI/2,Math.PI*(o.fuse*2/o.duration-.5));c.stroke();
   c.textAlign='center';c.textBaseline='middle';c.font='900 '+s*.33+'px Nunito, sans-serif';c.fillStyle='#fffcf3';c.fillText(Math.ceil(o.fuse),x,y+1);
  }
  cpu?.pop()
}
function frontDetails(c,sim,renderer){
 const {bodies,rings,size:s}=sim,cpu=globalThis.paint157;
 attachments(c,sim);
 for(const b of bodies)if(b.label==='hole'){
  c.save();c.translate(b.position.x,b.position.y);c.rotate(b.angle);
  c.scale(b.art.width,b.art.height);paint(c,'hole',0,0,b.art.s,0,sim.t);c.restore()
 }
 joints(c,sim);
 cpu?.push('effects');
 const gpuRings=renderer?.fx&&EffectBatch.run(renderer,c,rings.length,'fx',sparkStamp,pass=>{
  for(const r of rings){
   const radius=s*(.42+7*r.t);
   pass.add(6,r.x,r.y,radius,radius,0,0xff9a26,.65-r.t*1.65,1+s*(.39-r.t)*.16)
  }
 });
 if(!gpuRings)for(const r of rings){
  c.strokeStyle='rgba(255,154,38,'+(.65-r.t*1.65)+')';c.lineWidth=2+s*(.39-r.t)*.32;
  c.beginPath();c.arc(r.x,r.y,s*(.42+7*r.t),0,Math.PI*2);c.stroke()
 }
 cpu?.pop()
}
function drawFire(c,sim,preview,renderer,work){
 renderer?.probe155?.timer.close(true);
 const {particles,bodies,size:s}=sim;
 const cpu=globalThis.paint157;
 cpu?.push('fire');firelight(c,particles,s,sim.t,sim,renderer,work);cpu?.pop();
 cpu?.push('effects');
 drawDust(c,sim);
 if(!renderer?.fx||!EffectBatch.run(renderer,c,particles.length+(sim.ashFx?.length||0)+11*bodies.length,
    'fx',sparkStamp,pass=>effects(pass,c,sim)))drawParticles(c,sim);
 cpu?.pop();c.globalAlpha=1;
 if(preview)previewTool(c,sim,preview)
}
function previewTool(c,sim,preview){
 const s=sim.size;
 c.globalAlpha=.43;paint(c,preview.kind,preview.x,preview.y,['fire','wind','water','balloon','nail','powder'].includes(preview.kind)?s*.57:s);c.globalAlpha=1
}
function drawDust(c,sim){
 const dust=sim.p2.world.materials.dust;
 if(dust.count){
  const z=1/sim.p2.scale;
  c.save();c.fillStyle='#be8753';
  for(let n=0;n<dust.count;n++){
   c.globalAlpha=1-dust.age[n]/.45;
   c.fillRect(dust.x[n]*z,dust.y[n]*z,dust.r[n]*z,dust.r[n]*z)
  }
  c.restore()
 }
}
function drawParticles(c,sim){
 const {particles,bodies,size:s}=sim;
 globalThis.paint157?.push('ash');
 for(const b of bodies)if(b.art.carbon?.progress)evaporate(c,b,sim);
 if(sim.ashFx?.length)drawCinders(c,sim);
 globalThis.paint157?.pop();
 const screen=c.getTransform(),clip=screen.a>0&&!screen.b&&!screen.c&&screen.a===screen.d;
 const right=c.canvas.width,bottom=c.canvas.height;
 let lastAlpha=-1,ink;
 for(const p of particles){
  if(p.type==='flame')continue;
  if(clip){
   const pad=(4*p.r*Math.max(1,p.stretch||1)+s*.1)*screen.a+8;
   const x=p.x*screen.a+screen.e,y=p.y*screen.a+screen.f;
   if(x+pad<0||x-pad>right||y+pad<0||y-pad>bottom)continue
  }
  const f=p.life/p.total,rad=p.r*(.28+f*.8);
  const alpha=Math.min(1,f*3)*.84;
  if(alpha!==lastAlpha)c.globalAlpha=lastAlpha=alpha;
  if(p.type==='sawdust'){
   c.fillStyle=ink=p.spin<0?'#b96c2d':p.r<s*.026?'#e49542':'#f6bd6d';
   c.beginPath();c.ellipse(p.x,p.y,rad*1.32,rad*.76,p.angle,0,Math.PI*2);c.fill();continue
  }
  if(p.type==='splinter'){
   c.save();c.translate(p.x,p.y);c.rotate(p.angle);
   const length=p.r*(p.stretch||1)*(1.55+.33*Math.sin(p.spin)),edge=p.r*.45;
   c.beginPath();c.moveTo(-length,edge*.7);c.lineTo(-length*.69,-edge);
   c.lineTo(length*.5,-edge*.74);c.lineTo(length,0);c.lineTo(-length*.24,edge);
   c.fillStyle=p.spin<0?'#ab5422':'#cf7726';c.fill();
   c.beginPath();c.moveTo(-length,edge*.7);c.lineTo(-length*.69,-edge);c.lineTo(length,0);
   c.fillStyle=p.spin<0?'#ffbf57':'#ffdd8a';c.fill();c.restore();continue
  }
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
  const color=p.type==='dust'?'#c16945':p.type==='steam'?'#b3d9e7ae':p.type==='ash'?'#72544a':p.type==='spark'?'#ffae22':f>.75?'#ffcf36':f>.4?'#ff8024':'#e24631';
  if(color!==ink)c.fillStyle=ink=color;
  c.beginPath();c.arc(p.x,p.y,rad,0,Math.PI*2);c.fill()
 }
}
// Report which renderer the comparison page actually exercised.
function sandAccelerated(system){return !!grainLayers.get(system)?.kernel}
// A short, band-limited noise bed with a handful of dry crackles. The
// audio context is created only on a user gesture and shared across waves.
function makeAshAudio(read,remember,toast){
 let context,buffer,next=0,volume=0,muted=read('ashMuted')==='1';
 function unlock(){
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(muted||!Audio)return;
  try{
   if(!context){
    context=new Audio();
    buffer=context.createBuffer(1,Math.floor(context.sampleRate*.19),context.sampleRate);
    const data=buffer.getChannelData(0);
    let dark=0,light=0,snap=0,seed=59;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    for(let i=0;i<data.length;i++){
     const noise=random()*2-1,t=i/context.sampleRate;
     dark+=.07*(noise-dark);light+=.52*(noise-light);
     snap=random()<.00094?.72:snap*.973;
     data[i]=(light-dark)*(.25+snap)*Math.exp(-14*t)*Math.min(1,t*650)
    }
   }
   if(context.state==='suspended')context.resume().catch(()=>{})
  }catch{muted=true}
 }
 function play(amount){
  if(muted||context?.state!=='running'||!buffer)return;
  volume=Math.min(300,volume+amount);
  if(context.currentTime<next)return;
  try{
   const source=context.createBufferSource(),gain=context.createGain();
   source.buffer=buffer;source.playbackRate.value=.78+Math.random()*.4;
   gain.gain.value=.032+Math.sqrt(volume/300)*.21;
   source.connect(gain);gain.connect(context.destination);
   source.start();volume=0;next=context.currentTime+.046
  }catch{muted=true}
 }
 function toggle(){
  muted=!muted;remember('ashMuted',muted?'1':'0');
  if(!muted)unlock();
  toast(muted?'Шорох пепла выключен':'Шорох пепла включён',1100)
 }
 return {unlock,play,toggle,get muted(){return muted}}
}
// Only the affected face needs Canvas shading. Its tile occupies exactly
// the same slot in the painter order as a regular instanced sprite.
const directKinds=new Set(['wood','cube','iron','stone','glass','ice','plastic','rubber','coal','brick']);
const stockFaces=new Map();
function localReason(b,o,host){
 if(host)return 'оболочка';
 if(o.fire||o.temper||o.charred?.size||o.quenched?.size||o.focus||o.heat>.02)return 'нагрев';
 if(o.damp?.size)return 'влага';
 if(o.jet||o.motor||o.bubble||o.active===false||o.fade!=null||o.carbon)return 'эффект';
 if(o.relax?.elastic||o.flex?.fronts?.length)return 'деформация';
 if(!directKinds.has(b.label)||b.label!==o.kind||
    (b.label==='wood'||b.label==='stone')&&!o.sheet||b.label==='brick'&&o.stage)return b.label;
 return ''
}
function queueLocal(d,b,sim,reason){
 const o=b.art,z=d.z,m=o.mesh,s=o.s,box=Shapes.bounds(b);
 let rx=Math.max(-box.x,box.x+box.w),ry=Math.max(-box.y,box.y+box.h);
 if(m){
  for(const loop of m.faces||m.loops||(m.rim?[m.rim]:[]))for(const p of loop){
   rx=Math.max(rx,Math.abs(p[0]-m.cx)*s/Shapes.N);
   ry=Math.max(ry,Math.abs(p[1]-m.cy)*s/Shapes.N)
  }
 }
 if(!directKinds.has(b.label)||o.jet||o.motor||o.bubble||o.wobble){
  rx=Math.max(rx,s,1.35*rx);ry=Math.max(ry,s,1.35*ry)
 }
 const co=Math.abs(Math.cos(b.angle)),sn=Math.abs(Math.sin(b.angle));
 const extra=5+z*(.09*s+(o.spring2 ? .12 : 0)*Math.hypot(rx,ry));
 let dx=(co*rx+sn*ry)*z+extra,dy=(sn*rx+co*ry)*z+extra;
 if(o.relax?.elastic)dx=dy=2*(dx+dy);
 if(b.label==='soil')dx=dy=Math.max(dx,dy)+2.5*s*z;
 const x=b.position.x*z,y=b.position.y*z;
 const l=Math.max(0,Math.floor(x-dx)),t=Math.max(0,Math.floor(y-dy));
 const r=Math.min(d.W,Math.ceil(x+dx)),bot=Math.min(d.H,Math.ceil(y+dy));
 d.local(b,reason,l,t,r-l,bot-t,paintBody,sim,d.hosts)
}
function rear(d,sim){
 const water=sim.water,z=d.z;
 const liquid=water.drops.length>0,links=sim.links.size>0;
 if(!liquid&&!links){
  contours.delete(water);d.background(0,0,0,0);return
 }
 let l=d.W,t=d.H,r=0,b=0;
 if(links){l=t=0;r=d.W;b=d.H}
 else{
  // Keep the original world coordinates of gradients and contours.
  for(const p of water.drops){
   const pad=(4+2*Math.abs(p.spike||0))*water.spacing*z+4;
   l=Math.min(l,p.x*z-pad);r=Math.max(r,p.x*z+pad);
   t=Math.min(t,p.y*z-pad);b=Math.max(b,p.y*z+pad)
  }
  for(const p of water.fumes){
   const pad=6*water.spacing*z+4;
   l=Math.min(l,p.x*z-pad);r=Math.max(r,p.x*z+pad);
   t=Math.min(t,p.y*z-pad);b=Math.max(b,p.y*z+pad)
  }
 }
 const c=d.background(l,t,r,b);
 if(!c)return;
 if(liquid){fluids(c,water,sim.t);d.passes+='вода · '}
 if(links){rearLinks(c,sim);d.passes+='связи · '}
}
function directFace(d,b){
 const o=b.art,k=b.label,m=o.mesh||null,path=m&&Shapes.outline(m);
 const sheet=k==='wood'||k==='stone';
 const w=m?m.right-m.left:18*o.width,h=m?m.bottom-m.top:18*o.height;
 const cx=m?m.cx:w/2,cy=m?m.cy:h/2;
 // Stock panes have identical patterns. Never share cuts, fibres or
 // individual mesh skins, even on bodies with equal bounding boxes.
 const stock=!m&&!sheet&&!o.flex&&!o.skin&&!o.patternSize;
 let key;
 if(stock){
  key=k+'/'+o.color+'/'+w+'/'+h+'/'+pixelScale*o.s;
  const item=stockFaces.get(key),page=item?.rect.page;
  if(page){
   page.used=item.rect.used=paintFrame;
   d.enqueue(null,item,page,b);return true
  }
 }
 const px=pixelScale*o.s/18*Math.min(w,h);
 const detail=sheet?Math.min(1,Math.max(0,k==='stone'?(px-19)/16:(px-15)/17)):1;
 const ok=stamped(null,b,m,path,detail,w,h,cx,cy,!sheet||!!m?.lines?.length);
 if(ok&&stock)stockFaces.set(key,stamps.get(b));
 return ok
}
function frameResources(){
 detailLoss=0;paintBudget=24;paintFrame++;
 if(paintFrame%15===0){
  trimPages(60);
  for(const [key,item] of stockFaces)if(!item.rect.page)stockFaces.delete(key);
  for(const [key,entry] of blockFaces){
   const page=entry.page,expired=paintFrame-entry.used>=60;
   if(page?.device&&(expired||paintFrame-page.uploaded>=90))page.device.releasePage(page);
   if(expired){entry.image.width=entry.image.height=1;blockFaces.delete(key)}
  }
 }
}
// Collection is safe during the worker request. It touches only reusable
// buffers and private tiles. Commit visible layers together after validation.
function collectWorld(c,sim,d,work){
 const view=c.getTransform(),z=view.a,canvas=c.canvas;
 if(!(z>0)||view.d!==z||view.e||view.f||view.b||view.c)throw Error('камера');
 const cpu=globalThis.paint157;
 pixelScale=z;frameResources();
 d.start(canvas.width,canvas.height,z,sim.bodies.length+1);d.time=sim.t;
 d.selected=work?.selected;d.sim=sim;d.front=false;d.flame=false;
 const hosts=d.hosts,order=d.order;
 for(const b of sim.bodies)if(b.pocket)hosts.add(b.pocket.host);
 let bodies=sim.bodies;
 if(hosts.size){
  for(const b of bodies)if(!hosts.has(b))order.push(b);
  for(const b of hosts)order.push(b);
  bodies=order
 }
 cpu?.push('faces');
 try{
  for(const b of bodies){
   const o=b.art;
   if(b.label==='hole'){d.front=true;continue}
   if(o.fire||smoking(o))d.flame=true;
   if(o.carbon?.progress)d.front=true;
   if(!hosts.has(b)&&hiddenFace157(b,view,canvas.width,canvas.height))continue;
   let reason=localReason(b,o,hosts.has(b));
   if(!reason){
    faceQueue=d;
    if(directFace(d,b))continue;
    reason='размер или заполнение атласа'
   }
   faceQueue=null;
   queueLocal(d,b,sim,reason)
  }
 }finally{
  faceQueue=null;cpu?.pop();hosts.clear();order.length=0;d.sim=d.selected=null
 }
}
function commitWorld(c,sim,d,work){
 const cpu=globalThis.paint157;
 const q=sim.pbd;
 let hasBed=q.items.length&&!q.mixed&&!q.showParticles;
 if(hasBed){
  cpu?.push('grains');
  try{
   mixedLayers.delete(q);
   hasBed=grainCloud(c,sim,q.items,q,d)
  }finally{cpu?.pop()}
 }
 cpu?.push('gl');
 try{d.draw()}finally{cpu?.pop()}
 rear(d,sim);
 d.passes+=d.updated?'мир':'повтор';
 if(hasBed)d.passes+=' · песок';
 if(d.localCount)d.passes+=' · локально '+d.localCount;
 const extra=sim.grains!==q&&sim.grains?.items.length;
 const fire=d.flame||flames.get(sim)?.on||sim.particles.some(p=>p.type==='flame')||sim.ashFx?.some(p=>p.k===4);
 const overlay=!!(extra||!hasBed&&q.items.length||sim.rings.length||d.front||fire||
  sim.p2.world.materials.dust.count||sim.particles.length||sim.ashFx?.length||
  sim.balloons.length||sim.lab.joints.length||sim.lab.queue.length);
 // Opacity zero keeps the input element hit-testable and allows the
 // compositor to omit its transparent backing when no effects are live.
 if(d.overlay!==overlay||d.rebuild||d.canvas.hidden)c.canvas.style.opacity=overlay?'':'0';
 d.overlay=overlay;
 if(overlay){
  c.save();
  try{
   c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,d.W,d.H);
   c.setTransform(d.z,0,0,d.z,0,0);
   if(!hasBed&&q.items.length){
    if(q.mixed&&!q.showParticles)drawMixture(c,sim,q);
    else{mixedLayers.delete(q);grains(c,sim,q,q.items)}
    d.passes+=' · смесь'
   }
   if(extra)grains(c,sim,sim.grains,sim.grains.items);
   frontDetails(c,sim,null);
   drawFire(c,sim,null,null,work);
   d.passes+=fire?' · огонь и эффекты':' · эффекты'
  }finally{c.restore()}
 }
 if(!q.items.length){releaseGrains(q);mixedLayers.delete(q)}
 if(!extra&&sim.grains!==q)releaseGrains(sim.grains);
 q.painted?.();
 if(sim.profile){
  const p=sim.profile;
  p.regionMode='R2 · '+d.passes;p.redrawn=d.updated?d.surfaceCount:0;p.readyFaces=d.hits;
  p.tinyMoves=d.skipped;p.dirtyPixels=d.updated?d.canvas.width*d.canvas.height:0;
  p.atlasPages=facePages.length+d.localSheets.pages.length;p.atlasBytes=facePixels*4;
  for(const a of facePages)if(a.device)p.atlasBytes+=a.canvas.width*a.canvas.height*4;
  for(const a of d.localSheets.pages)p.atlasBytes+=a.side*a.side*(a.device?8:4);
  p.localReasons=Array.from(d.reasons,([reason,n])=>reason+' ×'+n).join(', ');
  p.uploads=d.uploads
 }
}

function releaseGrains(system){
 const layer=grainLayers.get(system);
 if(!layer)return;
 grainLayers.delete(system);
 layer.canvas.width=layer.canvas.height=1
}
function releaseScene(sim,device){
 const f=flames.get(sim);
 if(f){detachFire(f,false);flames.delete(sim)}
 const q=sim.pbd,group=mixedLayers.get(q);
 if(group)for(const layer of group.layers.values())releaseGrains(layer);
 mixedLayers.delete(q);releaseGrains(q);
 if(sim.grains!==q)releaseGrains(sim.grains);
 contours.delete(sim.water);acidBuffers.delete(sim.water);
 stockFaces.clear();trimPages(0);
 for(const entry of blockFaces.values()){
  entry.page?.device?.releasePage(entry.page);
  entry.image.width=entry.image.height=1
 }
 blockFaces.clear();
 device?.releaseScene()
}
return {collectWorld,commitWorld,badge,draw,previewTool,range,releaseScene,drawBase,drawFire,ink,sandAccelerated,makeAshAudio,firePlan148,workerSource148};
})();

