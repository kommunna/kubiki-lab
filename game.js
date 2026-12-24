'use strict';
const $=id=>document.getElementById(id);
const world=$('world'),ctx=world.getContext('2d');
const materials={cube:'Кубик',wood:'Дерево',ice:'Лёд',iron:'Железо',rubber:'Резина',glass:'Стекло',brick:'Кирпич',magnet:'Магнит',spring:'Пружина',bomb:'Бомба',fire:'Огонь',wind:'Ветер',water:'Вода',gold:'Золотой'};
const groups=[['Материалы','wood',['cube','wood','ice','iron','rubber','glass','brick']],['Эффекты','fire',['fire','wind','water']],['Объекты','magnet',['magnet','spring','bomb']]];
const motorKey='kubiki-lab.motor.v1';
const vandalKey='kubiki-lab.vandal.v1';
const key='kubiki-lab.triple-fire.v1';
let sim,tool=null,category=-1,gesture=null,mouse=null,toastTimer,view,justWon=false;
function toast(message,life=2200){
 clearTimeout(toastTimer);$('hint').textContent=message;$('hint').hidden=false;
 toastTimer=setTimeout(()=>$('hint').hidden=true,life)
}
function unlock(name){
 try{localStorage.setItem(name==='motor'?motorKey:name==='vandal'?vandalKey:key,'1')}catch{}
 if(name==='motor'){updateAward();toast('★  Вечный двигатель! Магнит и пружина',3800);return}
 if(name==='vandal'){updateAward();toast('★  Вандал! Три стекла одним броском',3800);return}
 justWon=true;updateAward();toast('Тройной огонь! Открыт золотой кубик',3800)
}
function size(){
 const w=world.clientWidth,h=world.clientHeight,s=Math.round(Math.min(w*.051,h*.099,76));
 return [w,h,Math.max(29,s)]
}
function resize(){
 let [w,h,s]=size();dpr=Math.min(devicePixelRatio||1,2);
 world.width=Math.round(w*dpr);world.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);
 view=world.getBoundingClientRect();
 if(sim){end();camera(zoom);shelf()}else{
  sim=new Sandbox(w,h,s,unlock);
  try{sim.won=localStorage.getItem(key)==='1';sim.vandal=localStorage.getItem(vandalKey)==='1';sim.motor=localStorage.getItem(motorKey)==='1'}catch{}
  const cx=w*.54,cy=h-s*.5;
  // Nine pieces. The three wood faces can be reached with one brush stroke.
  const layout=[[-1.95,0,'cube',1],[-.93,0,'wood'],[.09,0,'cube',2],[1.11,0,'wood'],[2.13,0,'cube',0],
   [-.65,1.05,'ice'],[.4,1.06,'wood'],[.02,2.25,'cube',3], [2.67,1.92,'ice']];
  for(let [x,y,k,v] of layout)sim.add(k,cx+s*x,cy-s*y,v,y>1.8?-.21:0);
 }
 mouse=null
}
function updateAward(){
 $('award').classList.toggle('unlocked',sim.won||sim.vandal||sim.motor);
 $('score').textContent=(Number(sim.won)+Number(sim.vandal)+Number(sim.motor))+' / 3';
 const hasSpring=sim.bodies.some(b=>b.label==='spring');
 const hasMagnet=sim.bodies.some(b=>b.label==='magnet'&&b.art.targets.has('spring'));
 $('motorCount').textContent=sim.motor?'Получено':hasMagnet?'Осталось добавить пружину':hasSpring?'Нужен магнит с целью «Пружина»':'Пока не открыто';
 let hits=sim.vandal?3:0;
 for(const b of sim.bodies)hits=Math.max(hits,b.art.flight?.hits||0);
 $('vandalCount').textContent=sim.vandal?'Получено':'Одним броском — '+hits+' из 3';
 Array.from($('shards').children).forEach((el,i)=>el.classList.toggle('lit',i<hits));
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
const defaultOptions={radius:6.5,seconds:3,targets:new Set(['iron'])};
const targetKinds=['iron','bomb','spring','brick','glass','cube','wood','ice','rubber','magnet','gold'];
let contextId='',editing=[],expanded=false;
// Preserve the bottom of the view when making room for the tool strip.
function fitStrip(){
 const oldHeight=world.height/dpr;
 const h=world.clientHeight;
 if(h===Math.round(oldHeight))return;
 world.height=Math.round(h*dpr);
 view=world.getBoundingClientRect();
 camY=bound(camY+(oldHeight-h)/zoom,0,Math.max(0,sim.h-h/zoom));
 if(h/zoom>sim.h)camera(zoom);
 mouse=null
}
function refreshOptions(forceUpdate=false){
 if(gesture&&!forceUpdate)return;
 const kind=tool||selection.values().next().value?.label;
 const selected=tool?[]:[...selection];
 const eligible=(kind==='bomb'||kind==='magnet')&&selected.every(b=>b.label===kind);
 const id=eligible?kind+':'+selected.map(b=>b.id).join(','):'';
 if(id===contextId&&!forceUpdate)return;
 if(id!==contextId)expanded=false;
 contextId=id;editing=eligible?selected:[];
 $('properties').hidden=!eligible;
 if(kind!=='magnet')$('properties').classList.toggle('choosing',false);
 if(!eligible){fitStrip();return}
 $('scope').textContent=selected.length>1?'× '+selected.length:'';
 $('bombOptions').hidden=kind!=='bomb';
 $('magnetOptions').hidden=kind!=='magnet';
 if(kind==='bomb'){
  const secs=editing[0]?.art.duration??defaultOptions.seconds;
  $('seconds').value=editing.every(b=>b.art.duration===secs)?secs:'';
  fitStrip();return
 }
 const sets=editing.length?editing.map(b=>b.art.targets):[defaultOptions.targets];
 const same=sets.every(t=>t.size===sets[0].size&&[...t].every(k=>sets[0].has(k)));
 const count=sets[0].size;
 const radius=editing[0]?.art.radius??defaultOptions.radius;
 $('radius').value=radius;
 $('radiusValue').textContent=editing.every(b=>b.art.radius===radius)?String(radius).replace('.',','):'—';
 $('targetToggle').textContent=!same?'Разные':count===0?'Ничего':count===1?materials[[...sets[0]][0]]:'Выбрано · '+count;
 if(expanded)$('targetToggle').textContent='Готово';
 $('targetToggle').setAttribute('aria-expanded',expanded);
 $('properties').classList.toggle('choosing',expanded);
 $('targetList').hidden=!expanded;
 $('targetList').replaceChildren();
 for(const kind of targetKinds){
  if(kind==='gold'&&!sim.won)continue;
  const btn=iconButton(materials[kind],kind);
  const all=sets.every(t=>t.has(kind));
  btn.setAttribute('aria-pressed',all?'true':sets.some(t=>t.has(kind))?'mixed':'false');
  btn.onclick=()=>{
   for(const set of sets)if(all)set.delete(kind);else set.add(kind);
   sim.checkMotor();refreshOptions(true);
  };
  $('targetList').append(btn)
 }
 fitStrip()
}
$('radius').oninput=()=>{
 const radius=Number($('radius').value);
 if(editing.length)for(const b of editing)sim.configure(b,{radius});
 else defaultOptions.radius=radius;
 $('radiusValue').textContent=String(radius).replace('.',',')
};
$('radius').onkeydown=e=>{if(e.key!=='Escape')e.stopPropagation()};
$('targetToggle').onclick=()=>{expanded=!expanded;refreshOptions(true)};
function timer(delta=0){
 const field=$('seconds');
 const n=Number(field.value||editing[0]?.art.duration||defaultOptions.seconds);
 const seconds=Math.max(1,Math.min(60,Math.round(n+delta)));
 if(editing.length)for(const b of editing)sim.configure(b,{seconds});
 else defaultOptions.seconds=seconds;
 field.value=seconds
}
$('shorter').onclick=()=>timer(-1);
$('longer').onclick=()=>timer(1);
$('seconds').onchange=()=>timer();
$('seconds').onfocus=()=>$('seconds').select();
$('seconds').onkeydown=e=>{
 e.stopPropagation();
 if(e.key==='Enter')$('seconds').blur();
 if(e.key==='Escape'){refreshOptions(true);$('seconds').blur()}
};
$('leave').onclick=()=>{selection.clear();choose(null);refreshOptions()};
let page=0,perPage=12;
function pageSize(){
 const w=window.innerWidth,small=w<=720,short=window.innerHeight<=540;
 const slot=small?(short?48:56):64;
 const room=w-(small?(short?102:10):w<1160?134:350);
 return Math.max(2,Math.floor((room-(room<slot*14?64:0))/slot))
}
$('prev').onclick=()=>{page--;shelf()};
$('next').onclick=()=>{page++;shelf()};

const shown=new Set();
function choose(next){
 tool=next;mouse=null;dialog();if(tool)selection.clear();
 const action=['wind','bomb','magnet','fire','brick','water'].includes(tool)?tool:'place';
 if(tool&&!shown.has(action)){
  shown.add(action);
  toast(action==='water'?'Удерживайте, чтобы лить воду. Вода тушит дерево.':action==='fire'?'Зажмите кнопку мыши или ведите пальцем, чтобы рисовать огнём':
    action==='bomb'?'Настройте таймер на полке. Пауза остановит отсчёт.':
    action==='magnet'?'Выберите цели магнита в меню «Притягивать».':
    action==='wind'?'Взмахните по полю. Удерживайте, чтобы ветер дул дальше.':
    action==='brick'?'Бросьте кирпич в три стекла, чтобы получить «Вандала».':
    'Нажмите или проведите по полю. Чтобы двигать кубики, нажмите на инструмент ещё раз.',2800)
 }
 for(let b of $('shelf').children)b.setAttribute('aria-pressed',b.dataset.kind===tool);
 world.style.cursor=tool?'crosshair':'default'
}
function shelf(){
 let all=Object.keys(materials).filter(k=>k!=='gold'||sim.won);
 let items=category===-1?all:[...groups[category][2]];
 if(category===0&&sim.won)items.push('gold');
 perPage=pageSize();
 const pages=Math.ceil(items.length/perPage);
 page=Math.max(0,Math.min(pages-1,page));
 $('prev').hidden=$('next').hidden=pages===1;
 $('prev').disabled=page===0;$('next').disabled=page===pages-1;
 items=items.slice(page*perPage,(page+1)*perPage);
 $('shelf').replaceChildren();$('shelf').style.setProperty('--count',items.length);
 [...$('groups').children].forEach((el,i)=>el.setAttribute('aria-pressed',i===category));
 $('showAll').textContent=category===-1?'Каталог':'Все';
 for(let kind of items){
  let b=iconButton(materials[kind],kind);b.dataset.kind=kind;b.setAttribute('aria-pressed',kind===tool);
  b.title=({water:'Лейте воду, чтобы потушить огонь',fire:'Удерживайте и ведите по полю',wind:'Ведите по полю в направлении ветра',bomb:'Бомба с таймером',magnet:'Магнит с выбором целей',spring:'Подбрасывает предметы',glass:'Разбивается от удара',brick:'Разбейте три стекла одним броском'})[kind]||materials[kind];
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
 page=0;category=category===i?-1:i;choose(null);shelf()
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
  else ctx.roundRect(-s*b.art.width/2,-s*b.art.height/2,s*b.art.width,s*b.art.height,s*(b.label==='brick'||b.label==='glass'?.1:.2));
  ctx.stroke();ctx.restore()
 }
 if(gesture?.mode==='select'){
  const {start,to}=gesture;
  ctx.lineWidth=1/zoom;ctx.fillStyle='#199bff1a';
  ctx.beginPath();ctx.rect(start.x,start.y,to.x-start.x,to.y-start.y);ctx.fill();ctx.stroke()
 }
 ctx.restore()
}
let breeze={x:1,y:0,power:1};
function puff(p){sim.wind(p.x,p.y,breeze.x,breeze.y,breeze.power)}
function place(kind,p){
 if(kind==='water'){sim.water.pour(p.x,p.y,sim.size,8);return}
 if(kind==='wind'){puff(p);return}
 if(kind==='fire'){sim.flame(p.x,p.y,12,.24);return}
 if(!sim.add(kind,p.x,p.y,0,0,defaultOptions))toast('На поле уже 300 предметов')
}
function stroke(g,p,time){
 if(g.kind==='wind'){
  const dx=p.x-g.last.x,dy=p.y-g.last.y,d=Math.hypot(dx,dy);
  if(d<1/zoom)return;
  const speed=d/Math.max(4,time-g.time);
  const accel=Math.max(0,speed-(g.speed||0));
  breeze={x:dx/d,y:dy/d,power:Math.min(2.6,.72+(speed+accel*.4)*35/sim.size)};
  if(sim.paused||d>sim.size*.3){
   const count=Math.ceil(d/(sim.size*.38));
   for(let i=1;i<=count;i++)puff({x:g.last.x+dx*i/count,y:g.last.y+dy*i/count})
  }
  g.last=p;g.speed=speed;g.time=time;return
 }
 const dx=p.x-g.last.x,dy=p.y-g.last.y,dist=Math.hypot(dx,dy),step=sim.size*(g.kind==='water'?.33:g.kind==='fire'?.16:g.kind==='brick'?1.29:1.04);
 for(let d=step;d<=dist;d+=step){
  g.last={x:g.last.x+step*dx/dist,y:g.last.y+step*dy/dist};
  if(inField(g.last))place(g.kind,g.last)
 }
}
world.addEventListener('pointerdown',e=>{
 if(expanded){expanded=false;refreshOptions(true)}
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
  gesture={id,mode:'paint',last:p,kind:tool,time:e.timeStamp};if(tool!=='wind')place(tool,p);return
 }
 if(e.shiftKey&&tool)choose(null);
 if(b){
  if(e.shiftKey){
   if(selection.has(b))selection.delete(b);else selection.add(b);return
  }
  if(!selection.has(b)){selection.clear();selection.add(b)}
  gesture={id,mode:'grab'};sim.hold(b,p,selection,e.timeStamp);world.style.cursor='grabbing'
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
  case 'paint':stroke(gesture,p,e.timeStamp);break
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
  }else if(g.mode==='paint'){stroke(g,p,e.timeStamp);if(g.kind==='wind'&&inField(p))puff(p)}
  else if(g.mode==='select')marquee(g,p);
  else if(g.mode==='grab')sim.move(p,e.timeStamp)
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
  if(gesture?.mode==='paint'&&gesture.kind==='water'&&mouse&&!sim.paused)sim.water.pour(mouse.x,mouse.y,sim.size,3);
  if(gesture?.mode==='paint'&&gesture.kind==='fire'&&mouse&&!sim.paused)sim.flame(mouse.x,mouse.y,3,.18);
  if(gesture?.mode==='paint'&&gesture.kind==='wind'&&mouse&&!sim.paused)puff(mouse);
  sim.tick();acc-=1/60
 }
 if(justWon&&!gesture){shelf();justWon=false}
 if(!$('progress').hidden)updateAward();
 refreshOptions();
 let hover=gesture?.mode==='shelf'?gesture.kind:gesture?null:tool;
 ctx.setTransform(dpr*zoom,0,0,dpr*zoom,-camX*dpr*zoom,-camY*dpr*zoom);
 Art.draw(ctx,sim,hover&&mouse?{...mouse,kind:hover}:null);
 if(tool==='magnet'&&mouse&&(!gesture||gesture.mode==='shelf'))Art.range(ctx,mouse,sim.size*defaultOptions.radius,zoom);
 for(const b of selection)if(b.label==='magnet')Art.range(ctx,b.position,sim.size*b.art.radius,zoom);
 drawSelection();
 requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
