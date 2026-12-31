import {pile} from '../bench/load.js';
import {BOX,CUBE} from '../core/store.js';
import {Runtime} from '../core/runtime.js';
import {scenes as standard,DEFAULT_SEED} from '../bench/scenes.js';
import {Runner,PROTOCOL} from '../bench/runner.js?v=2063';
import {summarize} from '../bench/metrics.js?v=2063';
import {Preview,graph} from './preview.js';

const $=id=>document.getElementById(id);
const rt=new Runtime(), view=new Preview($('scene')),runner=new Runner(rt,view);
const params=new URLSearchParams(location.search);
const levels=Array.from(document.querySelectorAll('[data-level]'));
const trace=params.get('trace')==='1';
rt.level=trace?2:params.get('mode')==='game'?0:params.get('mode')==='dev'?2:1;

const remote=params.get('remote')==='1';
const scenes=remote?standard.map(s=>s.id==='sand'?{
  ...s,name:'Песок + дальний куб',count:s.count+1,
  note:s.note+' · отдельный куб 12 × 12 в (50, 30)',
  build(store,seed){s.build(store,seed);store.add(BOX,CUBE,50,30,6)}
}:s):standard;
const layout=$('layout');
layout.value=['offset','random'].includes(params.get('layout'))?params.get('layout'):'ideal';
function arrange(){
  for(let i=0;i<scenes.length;i++){
    const s=scenes[i];
    if(s.layout)scenes[i]=pile(s.count,layout.value);
  }
}
arrange();
const requested=params.get('scene')||params.get('run');
const customCount=Number(params.get('count'));
const initial=Number.isSafeInteger(customCount)&&customCount>0?pile(customCount,layout.value):
  scenes.find(s=>s.id===requested)||scenes.find(s=>s.id==='workshop');
const value=Number(params.get('seed')??DEFAULT_SEED);
let seed=Number.isInteger(value)&&value>=0&&value<=4294967295?value:DEFAULT_SEED;
let selected=initial, paused=false,changed=true,last=-Infinity;
const num=x=>x==null?'—':x.toLocaleString('ru-RU');
const decimal=(x,d=2)=>x==null?'—':x.toFixed(d).replace('.',',');
const ms=x=>x==null?'—':decimal(x)+' мс';
const size=x=>x==null?'—':decimal(x/1048576)+' МиБ';
const show=(id,v)=>{if($(id).textContent!==v)$(id).textContent=v};
const fields={
  p95:'p95 кадра',max:'Макс. кадр',draw:'Рисование / кадр',step:'Физика / шаг',speed:'Темп симуляции',
  active:'Активные тела',sleeping:'Спящие тела',candidates:'Пары в индексе',
  contacts:'Точки контакта',lag:'Лаг захвата',sand:'Активный песок',memory:'Буферы',damaged:'Активные повреждения',created:'Новых тел',chips:'Мелкие щепки',dust:'Рассыпались от удара',shapes:'Геометрии',growths:'Расширения за окно'
};
const timings={captureMs:'Отбор нагрузок',damageMs:'Повреждения',flexMs:'Деформация',geometryMs:'Геометрия',splitMs:'Обломки',spatial:'Индекс',neighbors:'Поиск',detect:'Обнаружение',pairMs:'В т. ч. пары',
  guardMs:'В т. ч. CCD',solve:'Решение и сон',pinchMs:'В т. ч. сжатие',grains:'Песок',partChecks:'Пары частей',saved:'Повтор контактов',woken:'Пробуждения'};
for(const [list,dict] of [['values',fields],['times',timings]]){
  for(const [key,name] of Object.entries(dict)){
    const dt=document.createElement('dt'),dd=document.createElement('dd');
    dt.textContent=name;dd.id='m-'+key;dd.textContent='—';
    $(list).append(dt,dd);
  }
}
$('sceneCount').textContent=scenes.length;
$('custom').onsubmit=e=>{
  e.preventDefault();
  try{preview(pile(Number($('quantity').value),layout.value))}
  catch(error){show('status',error.message)}
};
function mode(level){
  rt.level=level;
  runner.history.reset();runner.pending=null;
  document.body.classList.toggle('game',!level);
  for(const el of levels)el.setAttribute('aria-pressed',String(+el.dataset.level===level));
  $('detail').hidden=level!==2;
  $('levelHint').textContent=[
    'Только игра. Для показателей включите монитор.',
    'Показатели последних 180 кадров. Лаг измеряется до точки захвата.',
    'Дополнительные таймеры и счётчики. Подробная запись шагов доступна по ссылке внизу.'
  ][level];
}
for(const el of levels)el.onclick=()=>{
  const level=+el.dataset.level;
  const url=new URL(location.href);
  url.searchParams.set('mode',['game','monitor','dev'][level]);
  url.searchParams.delete('trace');
  if(trace){location.assign(url);return}
  history.replaceState(null,'',url);
  mode(level);view.prepare(rt);view.draw(rt);redraw();
};
$('seed').value=seed;
for(const s of scenes){
  const button=document.createElement('button'),count=document.createElement('small');
  button.textContent=s.name;count.textContent=num(s.count);button.append(count);
  const index=scenes.indexOf(s);
  button.onclick=()=>preview(scenes[index]);
  $('scenes').append(button);
}
layout.onchange=()=>{
  const idx=scenes.indexOf(selected);
  arrange();
  preview(!selected.layout?scenes.find(s=>s.id==='pile1000'):
    idx<0?pile(selected.count,layout.value):scenes[idx]);
};
function preview(s){
  pointer=null;
  selected=s;paused=false;tool(false);
  runner.preview(s,seed);
  redraw();
  const url=new URL(location.href);
  url.searchParams.set('layout',layout.value);
  if(!scenes.includes(s)){
    url.searchParams.set('count',s.count);$('quantity').value=s.count;
  }else url.searchParams.delete('count');
  url.searchParams.delete('run');url.searchParams.set('scene',s.id);url.searchParams.set('seed',seed);
  history.replaceState(null,'',url);
}
function start(list){
  pointer=null;tool(false);
  mode(2);paused=false;runner.start(list,seed);
  $('rows').replaceChildren();$('results').hidden=true;
  redraw();
}
function refresh(){
  const s=rt.scene,run=runner.running,done=runner.phase==='done';
  if(done)selected=s;
  const recent=rt.level?runner.history.values():[];
  const data=done?runner.results.at(-1).summary:summarize(recent);
  show('name',s.name);show('note',s.note);
  show('hash',num(rt.store.size)+' объектов'+(runner.hash?' · '+runner.hash:''));
  show('tick','Такт '+num(rt.clock.tick));
  show('pause',paused?'Продолжить':'Пауза');
  show('run',run?'Остановить':'Запустить серию');
  const label=runner.phase==='warmup'?'Прогрев':'Замер';
  show('status',run?label+' · '+(runner.results.length+1)+' / '+runner.total:
    done?'Завершено':paused?'Пауза':'Просмотр');
  $('progress').hidden=!run;
  if(run)$('progress').value=(runner.results.length+
    (runner.phase==='warmup'?0:Math.min(1,rt.clock.tick/runner.ticks)))/runner.total;
  for(const [i,b] of Array.from($('scenes').children).entries()){
    b.disabled=run;
    const active=scenes[i]===s;
    if(active&&b.getAttribute('aria-pressed')!=='true'&&$('scenes').scrollWidth>$('scenes').clientWidth){
      $('scenes').scrollLeft=b.offsetLeft-$('scenes').firstChild.offsetLeft;
    }
    b.setAttribute('aria-pressed',String(active));
  }
  for(const id of ['again','tiles','single','apply','seed','layout'])$(id).disabled=run;
  for(const el of levels)el.disabled=run;
  for(const el of $('custom').elements)el.disabled=run;

  $('select').disabled=$('grip').disabled=run||s.indexOnly||done;
  $('pause').disabled=run||done;
  $('save').disabled=run||!runner.results.length;
  $('tools').hidden=!rt.store.reactive;
  $('wave').disabled=run||done||paused||s.id.startsWith('iron');
  $('hammer').disabled=run||done||paused;
  if(!rt.level)return;
  show('fps',decimal(data?.fps,1));
  show('sample','FPS · кадров '+(data?.frames??0));
  for(const key of ['p95','max'])show('m-'+key,ms(data?.interval[key]));
  show('m-draw',ms(data?.drawMs.mean));
  show('m-step',ms(data?.physicsStepMs));
  show('m-speed',data?.speed!=null?decimal(data.speed*100,1)+' %':'—');
  const b=rt.store.rigid,i=hand.row();
  let lag=null;
  if(i>=0){
    const c=b.cos[i],v=b.sin[i];
    lag=Math.hypot(hand.x-b.x[i]-hand.u*c+hand.v*v,hand.y-b.y[i]-hand.u*v-hand.v*c);
  }
  show('m-lag',lag==null?'—':decimal(lag,1)+' px');
  show('m-active',num(s.indexOnly?rt.active:b.active));
  show('m-sleeping',num(s.indexOnly?null:b.size-b.active));
  show('m-candidates',num(rt.index.pairs.size));
  show('m-contacts',num(rt.contacts));
  show('m-sand',num(rt.store.sand.size?rt.world.sand?.active:null));
  show('m-memory',size(rt.bytes));
  show('m-damaged',num(rt.world.materials.moving.size));
  show('m-created',num(rt.world.materials.total));
  show('m-chips',num(rt.world.materials.chips));
  show('m-dust',num(rt.world.materials.dusted));
  show('m-shapes',num(rt.store.shapeCount));
  show('m-growths',rt.level===2?num(recent.reduce((n,f)=>n+f.growths,0)):'—');
  if(rt.level===2)for(const key of Object.keys(timings)){
    const val=data?.perStep[key];
    show('m-'+key,key==='saved'||key==='partChecks'||key==='woken'?decimal(val,1):ms(val));
  }
  graph($('chart'),recent);
  while($('rows').children.length<runner.results.length){
    const r=runner.results[$('rows').children.length],row=$('rows').insertRow(),m=r.summary;
    for(const v of [r.name,num(r.count),decimal(m.fps,1),...['median','p95','p99','max'].map(k=>decimal(m.interval[k])),decimal(m.perStep.spatial+m.perStep.sandIndex),decimal(m.perStep.neighbors+m.perStep.sandSearch-m.perStep.sandIndex),num(Math.round(m.perStep.checks)),num(Math.round(m.perStep.candidates)),m.steps,r.hash])
      row.insertCell().textContent=v;
    $('results').hidden=false;
  }
}
const canvas=$('scene'),hand=rt.grip;
let pointer=null,select=false,hammer=false;
function tool(on){
  hammer=on;$('hammer').setAttribute('aria-pressed',String(on));
  canvas.style.cursor=on?'crosshair':'grab';
}
$('hammer').onclick=()=>tool(!hammer);
$('wave').onclick=()=>rt.world.materials.wave();
hand.free=params.get('grip')!=='fixed';
function labelGrip(){
  $('grip').setAttribute('aria-pressed',String(hand.free));
  show('grip',hand.free?'Захват · свободный':'Захват · жёсткий');
}
labelGrip();
$('again').onclick=()=>preview(selected);
$('grip').onclick=()=>{
  hand.free=!hand.free;
  const i=hand.row();if(i>=0)hand.angle=rt.store.rigid.angle[i];
  labelGrip();
  const url=new URL(location.href);url.searchParams.set('grip',hand.free?'free':'fixed');history.replaceState(null,'',url);
};
$('select').onclick=()=>{
  select=!select;$('select').setAttribute('aria-pressed',String(select));
};
// One layout read per burst. Grip.move reduces the delivered samples into
// one latest target. Throw velocity comes from the integrated body.
let rect=null,lastX,lastY;
function invalidateRect(){rect=null}
window.addEventListener('scroll',invalidateRect,true);
window.addEventListener('resize',invalidateRect);
function move(e,begin){
  if(begin){
    if(pointer!==null||paused||rt.scene.indexOnly||runner.phase!=='live')return;
    rect=null;
  }else if(pointer!==e.pointerId||rect&&lastX===e.clientX&&lastY===e.clientY)return;
  lastX=e.clientX;lastY=e.clientY;
  const r=rect??=canvas.getBoundingClientRect();
  const x=(e.clientX-r.left)*rt.indexWidth/r.width,y=(e.clientY-r.top)*rt.indexHeight/r.height;
  if(begin){
    if(hammer&&rt.store.reactive){
      if(hand.pick(x,y)){
        const i=hand.row(),a=rt.store.rigid.angle[i];
        const dy=Math.sin(a)*hand.u+Math.cos(a)*hand.v;
        rt.world.materials.strike(i,hand.u,hand.v,1620,0,dy>0?-1:1);
        hand.clear();
      }
      return;
    }
    if(!hand.pick(x,y,e.shiftKey||select))return;
    pointer=e.pointerId;canvas.setPointerCapture(pointer);
  }else hand.move(x,y);
}
canvas.onpointerdown=e=>move(e,true);
canvas.onpointermove=e=>move(e,false);
function release(e){
  if(e.pointerId===pointer){
    if(e.type==='pointerup'&&!paused){move(e,false);hand.release(e.timeStamp)}
    else hand.clear();
    pointer=null;rt.store.version++;
  }
}
canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=release;
$('settings').onsubmit=e=>{e.preventDefault();seed=Number($('seed').value);preview(selected)};
$('single').onclick=()=>start([selected]);
$('run').onclick=()=>runner.running?preview(selected):start(scenes);
$('tiles').onclick=()=>{
  view.tiles=!view.tiles;
  $('tiles').setAttribute('aria-pressed',String(view.tiles));
  view.version=null;view.draw(rt);
};
$('pause').onclick=()=>{paused=!paused;runner.suspend();redraw()};
function interrupt(){
  if(!paused&&runner.phase!=='done')runner.suspend();
  redraw();
}
document.addEventListener('visibilitychange',interrupt);
window.addEventListener('resize',()=>{interrupt();view.prepare(rt);view.draw(rt)});
function report(){
  return {version:'2.0.6.3',layout:layout.value,mode:'matter',remote,targetVerified:false,
    protocol:PROTOCOL,userAgent:navigator.userAgent,devicePixelRatio,
    results:runner.results};
}
$('save').onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify(report())],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;
  link.download='kubiki-2.0.6.3-'+runner.results[0].seed+'.json';
  link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
};
// A single animation callback owns both integration and presentation.
let scheduled=false;
function schedule(){if(!scheduled){scheduled=true;requestAnimationFrame(frame)}}
function redraw(){changed=true;schedule()}
function frame(){
  scheduled=false;rect=null;
  try{
    if(!paused&&!document.hidden)runner.update();
    const now=performance.now();
    if(changed||rt.level&&now-last>=220&&!paused&&runner.phase!=='done'||runner.results.length>$('rows').children.length){
      refresh();last=now;changed=false;
    }
    if(!paused&&!document.hidden&&runner.phase!=='done')schedule();
  }catch(error){show('status','Ошибка запуска');show('note',error.message);console.error(error)}
}
function boot(mount){
  mode(rt.level);
  if(params.get('run')==='all')start(scenes);
  else if(scenes.some(s=>s.id===params.get('run')))start([initial]);
  else preview(initial);
  mount?.(rt);
  window.physicsBench={get phase(){return runner.phase},report};
  schedule();
}
if(params.get('trace')==='1'){
  import('../bench/step-trace.js').then(({mount})=>boot(mount))
    .catch(e=>{show('status','Ошибка диагностики');show('note',e.message);console.error(e)});
}else boot();
