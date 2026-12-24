'use strict';
const $=id=>document.getElementById(id);
const world=$('world'),ctx=world.getContext('2d');
const materials={cube:'Кубик',wood:'Дерево',ice:'Лёд',bomb:'Бомба',fire:'Огонь',gold:'Золотой'};
const groups=[['Материалы','wood',['cube','wood','ice']],['Эффекты','fire',['fire']],['Объекты','bomb',['bomb']]];
const key='kubiki-lab.triple-fire.v1';
let sim,tool=null,category=-1,gesture=null,mouse=null,toastTimer,view,justWon=false;
function toast(message,life=2200){
 clearTimeout(toastTimer);$('hint').textContent=message;$('hint').hidden=false;
 toastTimer=setTimeout(()=>$('hint').hidden=true,life)
}
function unlock(){
 try{localStorage.setItem(key,'1')}catch{}
 justWon=true;updateAward();toast('Тройной огонь! Открыт золотой кубик',3800)
}
function size(){
 const w=world.clientWidth,h=world.clientHeight,s=Math.round(Math.min(w*.067,h*.126,113));
 return [w,h,Math.max(29,s)]
}
function resize(){
 let [w,h,s]=size();dpr=Math.min(devicePixelRatio||1,2);
 world.width=Math.round(w*dpr);world.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);
 view=world.getBoundingClientRect();
 if(sim){end();camera(zoom)}else{
  sim=new Sandbox(w,h,s,unlock);
  try{sim.won=localStorage.getItem(key)==='1'}catch{}
  const cx=w*.54,cy=h-s*.5;
  // Nine pieces. The three wood faces can be reached with one brush stroke.
  const layout=[[-1.95,0,'cube',1],[-.93,0,'wood'],[.09,0,'cube',2],[1.11,0,'wood'],[2.13,0,'cube',0],
   [-.65,1.05,'ice'],[.4,1.06,'wood'],[.02,2.25,'cube',3], [2.67,1.92,'ice']];
  for(let [x,y,k,v] of layout)sim.add(k,cx+s*x,cy-s*y,v,y>1.8?-.21:0);
 }
 mouse=null
}
function updateAward(){
 $('award').classList.toggle('unlocked',sim.won);
 $('score').textContent=sim.won?'1 / 1':'0 / 1';
 $('prizeText').textContent=sim.won?'В каталоге':'Награда';
 $('counter').textContent=sim.won?'Получено':'Горит сейчас — '+sim.count+' из 3';
 Array.from($('meters').children).forEach((el,i)=>el.classList.toggle('lit',sim.won||i<sim.count))
}
function iconButton(label,kind){
 const b=document.createElement('button'),c=document.createElement('canvas'),s=document.createElement('span');
 c.width=c.height=128;c.setAttribute('aria-hidden','true');s.textContent=label;b.append(c,s);Art.badge(c,kind);return b
}
function dialog(id=null){
 for(let name of ['progress','confirm'])$(name).hidden=name!==id;
 $('award').setAttribute('aria-expanded',id==='progress');
 if(id)mouse=null
}
const shown=new Set();
function choose(next){
 tool=next;mouse=null;dialog();if(tool)selection.clear();
 const action=tool==='fire'?'fire':tool==='bomb'?'bomb':'place';
 if(tool&&!shown.has(action)){
  shown.add(action);
  toast(action==='fire'?'Зажмите кнопку мыши или ведите пальцем, чтобы рисовать огнём':
    action==='bomb'?'До взрыва 3 секунды. На паузе таймер остановится.':
    'Нажмите или проведите по полю. Чтобы двигать кубики, нажмите на инструмент ещё раз.',2800)
 }
 for(let b of $('shelf').children)b.setAttribute('aria-pressed',b.dataset.kind===tool);
 world.style.cursor=tool?'crosshair':'default'
}
function shelf(){
 let all=Object.keys(materials).filter(k=>k!=='gold'||sim.won);
 let items=category===-1?all:[...groups[category][2]];
 if(category===0&&sim.won)items.push('gold');
 $('shelf').replaceChildren();$('shelf').style.setProperty('--count',items.length);
 [...$('groups').children].forEach((el,i)=>el.setAttribute('aria-pressed',i===category));
 $('showAll').textContent=category===-1?'Каталог':'Все';
 for(let kind of items){
  let b=iconButton(materials[kind],kind);b.dataset.kind=kind;b.setAttribute('aria-pressed',kind===tool);
  b.title=kind==='fire'?'Удерживайте и ведите по полю':kind==='bomb'?'Взрыв через 3 секунды':materials[kind];
  b.addEventListener('pointerdown',e=>{
   if(e.button!==0||gesture)return;
   dialog();b.setPointerCapture(e.pointerId);
   gesture={id:e.pointerId,mode:'shelf',kind,over:false}
  });
  b.addEventListener('click',e=>{if(e.detail===0)choose(kind===tool?null:kind)});
  $('shelf').append(b)
 }
}
function filter(i){
 category=category===i?-1:i;choose(null);shelf()
}
groups.forEach(([label,kind],i)=>{
 const b=iconButton(label,kind);b.onclick=()=>filter(i);$('groups').append(b)
});
$('showAll').onclick=()=>filter(-1);
function toggle(){
 sim.paused=!sim.paused;dialog();
 $('pause').setAttribute('aria-pressed',sim.paused);
 $('pause').querySelector('use').setAttribute('href',sim.paused?'#run':'#stop');
 $('pause').title=sim.paused?'Продолжить (пробел)':'Пауза (пробел)';
 $('pause').setAttribute('aria-label',sim.paused?'Продолжить':'Пауза');
 $('paused').hidden=!sim.paused;
}
$('pause').onclick=$('paused').onclick=toggle;
$('award').onclick=()=>{updateAward();dialog($('progress').hidden?'progress':null)};
$('close').onclick=$('cancel').onclick=()=>dialog();
$('clear').onclick=()=>dialog($('confirm').hidden?'confirm':null);
$('yes').onclick=()=>{end();selection.clear();sim.clear();dialog();choose(null)};
Art.badge($('progress').querySelector('canvas'),'gold');
const selection=new Set(),touches=new Map();
let zoom=1,camX=0,camY=0,dpr=1,pinch=null,angle=0,force=9;
const bound=(v,a,b)=>Math.max(a,Math.min(v,b));
function camera(z,focus,screen){
 const w=world.clientWidth,h=world.clientHeight;
 const oldW=sim.w,oldH=sim.h;
 zoom=bound(Math.round(z*100)/100,.5,2);
 sim.expand(Math.max(oldW,w/zoom),Math.max(oldH,h/zoom));
 const anchor=focus||{x:oldW/2,y:oldH};
 const pivot=screen||{x:w/2,y:h};
 camX=bound(anchor.x+(sim.w-oldW)/2-pivot.x/zoom,0,sim.w-w/zoom);
 camY=bound(anchor.y+(sim.h-oldH)-pivot.y/zoom,0,sim.h-h/zoom);
 $('ratio').textContent=Math.round(zoom*100)+'%';
 $('in').disabled=zoom>=2;$('out').disabled=zoom<=.5;
 mouse=null;
}
function setZoom(z){if(!gesture)camera(z)}
$('in').onclick=()=>setZoom(zoom+.1);
$('out').onclick=()=>setZoom(zoom-.1);
$('ratio').onclick=()=>setZoom(1);
$('ratio').ondblclick=()=>setZoom(Math.min(world.clientWidth/sim.w,world.clientHeight/sim.h));
world.addEventListener('wheel',e=>{
 e.preventDefault();if(gesture)return;
 const focus=point(e),screen=local(e);
 const next=bound(zoom*Math.exp(-.0016*e.deltaY*(e.deltaMode===1?16:1)),.5,2);
 camera(next,focus,screen)
},{passive:false});
function pinchMetrics(){
 const [a,b]=[...touches.values()];
 return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}
}
function gravity(){
 sim.gravity(force,angle);
 $('dial').firstElementChild.style.transform='rotate('+angle+'deg)';
 $('dial').title='Наклон '+angle+'°. Двойной щелчок — вниз';
 $('dial').setAttribute('aria-label','Направление гравитации '+angle+'°')
}
function turn(e){
 let r=$('dial').getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2;
 if(Math.hypot(x,y)<4)return;
 angle=Math.round(Math.atan2(-x,y)*180/Math.PI);gravity()
}
$('dial').onpointerdown=e=>{
 if(e.button!==0)return;
 $('dial').setPointerCapture(e.pointerId);turn(e)
};
$('dial').onpointermove=e=>{if($('dial').hasPointerCapture(e.pointerId))turn(e)};
$('dial').ondblclick=()=>{angle=0;gravity()};
$('dial').onkeydown=e=>{
 if(['ArrowLeft','ArrowRight','Home'].includes(e.key)){
  e.preventDefault();angle=e.key==='Home'?0:angle+(e.key==='ArrowRight'?-5:5);gravity()
 }
};
const input=$('force');
function formatForce(){
 input.value=String(force).replace('.',',');input.style.width=(input.value.length+1.1)+'ch'
}
input.onfocus=()=>input.select();
input.oninput=()=>input.style.width=(input.value.length+1.1)+'ch';
input.onblur=()=>{
 const raw=input.value.trim().replace(',','.');
 if(raw&&Number.isFinite(Number(raw))){
  force=bound(Math.round(Number(raw)*100)/100,0,1000);gravity()
 }
 formatForce()
};
input.onkeydown=e=>{
 e.stopPropagation();
 if(e.key==='Escape')formatForce();
 if(e.key==='Enter'||e.key==='Escape')input.blur()
};
function local(e){return {x:(e.clientX-view.left)*world.clientWidth/view.width,y:(e.clientY-view.top)*world.clientHeight/view.height}}
function toWorld(p){return {x:camX+p.x/zoom,y:camY+p.y/zoom}}
function point(e){return toWorld(local(e))}
function inField(p){return p.x>=camX&&p.x<=camX+world.clientWidth/zoom&&p.y>=camY&&p.y<camY+world.clientHeight/zoom}
function marquee(g,p){
 g.to=p;
 const left=Math.min(g.start.x,p.x),top=Math.min(g.start.y,p.y);
 const right=Math.max(g.start.x,p.x),bottom=Math.max(g.start.y,p.y);
 selection.clear();
 for(const b of g.base)if(sim.bodies.includes(b))selection.add(b);
 if(right-left+bottom-top<3/zoom)return;
 for(const b of sim.bodies){
  const vs=b.vertices;
  // Separating axes of the marquee and the rotated body.
  if(b.bounds.min.x>right||b.bounds.max.x<left||b.bounds.min.y>bottom||b.bounds.max.y<top)continue;
  if(!b.axes.some(({x,y})=>{
   const projections=vs.map(v=>v.x*x+v.y*y);
   const cx=x*(left+right)/2+y*(top+bottom)/2;
   const r=(Math.abs(x)*(right-left)+Math.abs(y)*(bottom-top))/2;
   return cx+r<Math.min(...projections)||cx-r>Math.max(...projections)
  }))selection.add(b);
 }
}
function drawSelection(){
 ctx.save();ctx.strokeStyle='#239bfb';ctx.lineWidth=2/zoom;
 for(const b of selection){
  if(!sim.bodies.includes(b)){selection.delete(b);continue}
  ctx.save();ctx.translate(b.position.x,b.position.y);ctx.rotate(b.angle);
  const s=b.art.s+5/zoom;ctx.beginPath();
  if(b.label==='bomb')ctx.arc(0,0,s*.45,0,Math.PI*2);
  else ctx.roundRect(-s/2,-s/2,s,s,s*.2);
  ctx.stroke();ctx.restore()
 }
 if(gesture?.mode==='select'){
  const {start,to}=gesture;
  ctx.lineWidth=1/zoom;ctx.fillStyle='#199bff1a';
  ctx.beginPath();ctx.rect(start.x,start.y,to.x-start.x,to.y-start.y);ctx.fill();ctx.stroke()
 }
 ctx.restore()
}
function place(kind,p){
 if(kind==='fire'){sim.flame(p.x,p.y,12,.24);return}
 if(!sim.add(kind,p.x,p.y))toast('На поле уже 300 предметов')
}
function stroke(g,p){
 const dx=p.x-g.last.x,dy=p.y-g.last.y,dist=Math.hypot(dx,dy),step=sim.size*(g.kind==='fire'?.16:1.04);
 for(let d=step;d<=dist;d+=step){
  g.last={x:g.last.x+step*dx/dist,y:g.last.y+step*dy/dist};
  if(inField(g.last))place(g.kind,g.last)
 }
}
world.addEventListener('pointerdown',e=>{
 if(!$('progress').hidden||!$('confirm').hidden){dialog();return}
 if(e.pointerType==='touch'){
  touches.set(e.pointerId,local(e));world.setPointerCapture(e.pointerId);
  if(touches.size===2){
   end();let m=pinchMetrics();pinch={d:m.d,z:zoom,focus:toWorld(m)};return
  }
  if(pinch)return
 }
 if(gesture||e.button>1)return;
 world.setPointerCapture(e.pointerId);
 const p=point(e),id=e.pointerId,b=sim.pick(p);mouse=p;
 if(e.button===1||e.altKey){
  gesture={id,mode:'pan',focus:p};world.style.cursor='grabbing';return
 }
 if(tool&&!e.shiftKey){
  gesture={id,mode:'paint',last:p,kind:tool};place(tool,p);return
 }
 if(e.shiftKey&&tool)choose(null);
 if(b){
  if(e.shiftKey){
   if(selection.has(b))selection.delete(b);else selection.add(b);return
  }
  if(!selection.has(b)){selection.clear();selection.add(b)}
  gesture={id,mode:'grab'};sim.hold(b,p,selection);world.style.cursor='grabbing'
 }else{
  if(!e.shiftKey)selection.clear();
  gesture={id,mode:'select',base:[...selection],start:p,to:p}
 }
});
window.addEventListener('pointermove',e=>{
 if(touches.has(e.pointerId))touches.set(e.pointerId,local(e));
 if(pinch){
  if(touches.size===2){let m=pinchMetrics();camera(pinch.z*m.d/pinch.d,pinch.focus,m)}
  return
 }
 if(gesture&&e.pointerId!==gesture.id)return;
 const p=point(e);mouse=inField(p)&&(gesture||e.target===world)?p:null;
 if(!gesture){if(mouse&&!tool)world.style.cursor=sim.pick(p)?'grab':'default';return}
 switch(gesture.mode){
  case 'shelf':gesture.over=inField(p);break;
  case 'pan':camera(zoom,gesture.focus,local(e));break;
  case 'select':marquee(gesture,p);break;
  case 'grab':sim.move(p,e.timeStamp);break;
  case 'paint':stroke(gesture,p);break
 }
});
function end(e){
 if(e&&touches.delete(e.pointerId)&&!touches.size)pinch=null;
 if(!gesture||e&&e.pointerId!==gesture.id)return;
 const g=gesture;gesture=null;
 if(e?.type==='pointerup'){
  const p=point(e);
  if(g.mode==='shelf'){
   if(inField(p)){place(g.kind,p);choose(null)}
   else if(!g.over)choose(tool===g.kind?null:g.kind)
  }else if(g.mode==='paint')stroke(g,p);
  else if(g.mode==='select')marquee(g,p);
  else if(g.mode==='grab'&&sim.paused)sim.move(p,e.timeStamp)
 }
 sim.release(e?.timeStamp);mouse=null;
 world.style.cursor=tool?'crosshair':'default'
}
window.addEventListener('pointerup',end);
window.addEventListener('pointercancel',end);
window.addEventListener('blur',()=>{end();mouse=null;touches.clear();pinch=null});
window.addEventListener('keydown',e=>{
 if(e.repeat||e.altKey||e.ctrlKey||e.metaKey)return;
 if(e.code==='Space'){e.preventDefault();toggle()}
 if(e.code==='Escape'){end();selection.clear();choose(null)}
 if(e.code==='Delete'||e.code==='Backspace'){
  e.preventDefault();end();for(const b of selection)sim.remove(b);selection.clear()
 }
 if(e.key==='+'||e.key==='=')setZoom(zoom+.1);
 if(e.key==='-')setZoom(zoom-.1);
 if(e.key==='0')setZoom(1)
});
world.oncontextmenu=e=>{e.preventDefault();if(tool){end();choose(null)}else{let b=sim.pick(point(e));if(b){if(selection.has(b)){for(const a of selection)sim.remove(a);selection.clear()}else sim.remove(b)}}};
world.onpointerleave=()=>{if(!gesture)mouse=null};
window.addEventListener('resize',resize);
resize();shelf();updateAward();gravity();formatForce();
let last=performance.now(),acc=0;
function frame(now){
 acc+=Math.min(.075,(now-last)/1000);last=now;
 while(acc>=1/60){
  if(gesture?.mode==='paint'&&gesture.kind==='fire'&&mouse&&!sim.paused)sim.flame(mouse.x,mouse.y,3,.18);
  sim.tick();acc-=1/60
 }
 if(justWon&&!gesture){shelf();justWon=false}
 if(!$('progress').hidden)updateAward();
 let hover=gesture?.mode==='shelf'?gesture.kind:gesture?null:tool;
 ctx.setTransform(dpr*zoom,0,0,dpr*zoom,-camX*dpr*zoom,-camY*dpr*zoom);
 Art.draw(ctx,sim,hover&&mouse?{...mouse,kind:hover}:null);
 drawSelection();
 requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
