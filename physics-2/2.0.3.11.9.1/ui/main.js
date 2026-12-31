import {BOX,CUBE} from '../core/store.js';
import {Runtime,stages} from '../core/runtime.js';
import {scenes as standard,DEFAULT_SEED} from '../bench/scenes.js';
import {Runner,PROTOCOL} from '../bench/runner.js';
import {summarize} from '../bench/metrics.js';
import {Preview,graph} from './preview.js';

const $=id=>document.getElementById(id);
const rt=new Runtime(), view=new Preview($('scene')),runner=new Runner(rt,view);
const params=new URLSearchParams(location.search);
const modes=Array.from(document.querySelectorAll('[data-solver]'));
function setMode(mode){
  const w=rt.world,r=w.solver;
  if(!!r.matterMode!==(mode==='matter')){
    r.previous.size=r.current.size=0;
    w.matter.reset();w.cache.a.fill(0);w.cache.faces.a.fill(0);
    w.idleVersion=-1;
  }
  r.matterMode=mode==='matter';
  r.gameMode=mode==='game'||r.matterMode;
  rt.world.solver.networkMode=mode==='network';
  rt.world.solver.legacy=mode!=='pgs'&&mode!=='network'&&!r.gameMode;
  rt.world.softSteps=mode==='soft2'?2:mode==='soft4'?4:0;
  for(const el of modes)el.setAttribute('aria-pressed',String(el.dataset.solver===(rt.world.softSteps||!rt.world.solver.legacy?mode:'classic')));
}
setMode(params.get('solver')||'matter');
const remote=params.get('remote')==='1';
const scenes=remote?standard.map(s=>s.id==='sand'?{
  ...s,name:'Песок + дальний куб',count:s.count+1,
  note:s.note+' · отдельный куб 12 × 12 в (50, 30)',
  build(store,seed){s.build(store,seed);store.add(BOX,CUBE,50,30,6)}
}:s):standard;
const requested=params.get('scene')||params.get('run');
const initial=scenes.find(s=>s.id===requested)||scenes.find(s=>s.id==='sand');
const value=Number(params.get('seed')??DEFAULT_SEED);
let seed=Number.isInteger(value)&&value>=0&&value<=4294967295?value:DEFAULT_SEED;
let selected=initial, paused=false,changed=true,last=-Infinity;
const num=x=>x==null?'—':x.toLocaleString('ru-RU');
const decimal=(x,d=2)=>x==null?'—':x.toFixed(d).replace('.',',');
const ms=x=>x==null?'—':decimal(x)+' мс';
const size=x=>x==null?'—':decimal(x/1048576)+' МиБ';
const show=(id,v)=>{if($(id).textContent!==v)$(id).textContent=v};
const fields={median:'Медиана',p95:'p95',p99:'p99',max:'Максимум',over:'Сверх бюджета',
  speed:'Скорость симуляции',steps:'Шагов / кадр · ср. и пик',pending:'До шага, пик',carry:'Остаток',drop:'Отброшено за окно',dropTotal:'Отброшено с начала',
  sandMs:'Песок / шаг',sandSearch:'Сетка и пары песка',sandSolve:'Решение и перенос',sandBody:'Контакты с телами',sandActive:'Активных песчинок',sandCCD:'Отсечения песка',
  localCCD:'Локальные раунды CCD / шаг',ccdBodies:'Тел на подшагах CCD',speculative:'Подтверждённые прогнозы',guardMs:'Защита CCD, мс / шаг',
  casts:'Пары с CCD / шаг',fastSkip:'Пары без CCD / шаг',retired:'Пары вне активных островов',pressurePairs:'Поправки давления / шаг',
  bearingHits:'Повторно использовано опор / шаг',idleSteps:'Доля шагов в полном покое',woken:'Пробуждения тел / шаг',
  gameCalls:'Game Physics / шаг',localPass:'Локальные коррекции / шаг',supportExtra:'Доп. проходы по опорам / шаг',
  pgsCalls:'Вызовы PGS / шаг',passesPerCall:'Проходы / вызов',limitRate:'Достигли 256',unmetRate:'Ошибка ≥ 0,002',pgsPeak:'Пик ошибки, px/с',chainSteps:'Принято поправок / шаг',
  graphGroups:'Группы контактов / шаг',islandPasses:'Проходы по компонентам',graphTrials:'Пробы коррекции / шаг',graphBranch:'Принято на развилках',warmShift:'Повороты импульса',backoffs:'Сбросы релаксации',
  groups:'Группы / шаг',tried:'Пробные группы',skipGroups:'Сразу в классику',unsupported:'Сложные или спящие',singleGroups:'Одиночные',supportGroups:'Опоры и покой',
  bridges:'Межгрупповые связи',rowTotal:'Строк всего',triedRows:'Строк в пробах',softRows:'Прогнозы для старта',cleanRows:'Без значимой правки',
  rate:'Принято от проб',cleanRate:'Без правки от проб',softFallback:'Возвраты групп',localRows:'Локально в классику',
  trialMs:'Пробы / шаг',lostMs:'Полные отказы / шаг',rejectShape:'Смена геометрии',rejectSand:'Потеря опоры песка',pathRows:'Уход с траектории',pressureRows:'Ошибка давления',balanceRows:'Баланс опор',
  sandRefresh:'Пересчёты песка',softCount:'Подшаги групп / шаг',anchors:'Обновления точек',
  softRebuild:'Пересчёты геометрии',relaxPass:'Релаксация / шаг',
  velocityIterations:'Проходы скорости / шаг',positionIterations:'Коррекции тел / шаг',positionRows:'Строки коррекции / шаг',
  grainIterations:'Давление / шаг',relaxIterations:'Коррекции песка / шаг',ccdBed:'Деления CCD на песке / шаг',
  contactMs:'Контакты тел / шаг',solveMs:'Решатель тел / шаг',stepsCCD:'Деления CCD островов / шаг',
  splits:'Деления островов',visits:'Обработано тел / шаг',merges:'Пересчёты групп',saved:'Из кеша / шаг',
  pairMs:'Пары тел / шаг',cacheMs:'Кеш, оценка / шаг',hitRate:'Доля повторов',
  full:'Полный расчёт / шаг',refresh:'Обновление граней / шаг',rotated:'Из них с поворотом',
  coldPair:'Нет записи',shapePair:'Другая пара или форма',modePair:'Смена активности',
  movedPair:'Смена позы',featurePair:'Смена грани или зазора',bypass:'Составные без кеша',
  depth:'До коррекции, пик',islands:'Острова, пик',warm:'Повторы / шаг',
  update:'Индекс / шаг',search:'Поиск / шаг',checks:'Проверки / шаг',nodes:'Узлы BVH / шаг',candidates:'Пары / шаг',chunks:'Участки / шаг',
  tickMs:'Цикл',drawMs:'Canvas',otherMs:'Остальное время',physicsStepMs:'Шаг стенда',
  lagMs:'Отставание, пик',workerWaitMs:'Ожидание Worker',peakContacts:'Точки, пик',
  active:'Активные сейчас',solverBytes:'Решатель и связи',storage:'Данные сцены',index:'Индексы и пары',total:'Всего в буферах',heap:'JS-куча, оценка'};
for(const [list,dict] of [['values',fields],['times',{commandsMs:'Команды',...stages}]]){
  for(const [key,name] of Object.entries(dict)){
    const dt=document.createElement('dt'),dd=document.createElement('dd');
    dt.textContent=name;dd.id='m-'+key;dd.textContent='—';
    if(['update','tickMs','physicsStepMs','contacts','storage'].includes(key))dt.className='group';
    $(list).append(dt,dd);
  }
}
$('seed').value=seed;
for(const s of scenes){
  const button=document.createElement('button'),count=document.createElement('small');
  button.textContent=s.name;count.textContent=num(s.count);button.append(count);
  button.onclick=()=>preview(s);
  $('scenes').append(button);
}
function preview(s){
  pointer=null;
  selected=s;paused=false;
  runner.preview(s,seed);
  redraw();
  const url=new URL(location.href);
  url.searchParams.delete('run');url.searchParams.set('scene',s.id);url.searchParams.set('seed',seed);
  history.replaceState(null,'',url);
}
function start(list){
  pointer=null;
  paused=false;runner.start(list,seed);
  $('rows').replaceChildren();$('results').hidden=true;
  redraw();
}
function refresh(){
  const s=rt.scene,run=runner.running,done=runner.phase==='done';
  if(done)selected=s;
  const recent=runner.history.values();
  const data=done?runner.results.at(-1).summary:summarize(recent);
  show('name',s.name);show('note',s.note);
  show('hash',num(s.count)+' записей · '+runner.hash);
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
  for(const id of ['again','tiles','single','apply','seed'])$(id).disabled=run;
  for(const el of modes)el.disabled=run||s.indexOnly;
  $('select').disabled=$('grip').disabled=run||s.indexOnly||done;
  $('pause').disabled=run||done;
  $('save').disabled=run||!runner.results.length;
  show('fps',decimal(data?.fps,1));
  show('sample','FPS · стенд · кадров '+(data?.frames??0));
  for(const key of ['median','p95','p99','max'])show('m-'+key,ms(data?.interval[key]));
  for(const key of ['tickMs','drawMs','otherMs','workerWaitMs','commandsMs',...Object.keys(stages)])
    show('m-'+key,ms(data?.[key]?.mean));
  show('m-physicsStepMs',ms(data?.physicsStepMs));show('m-lagMs',ms(data?.lagMs?.max));
  const p=data?.perStep;
  show('m-over',num(data?.overBudget));
  show('m-speed',data?.speed==null?'—':decimal(data.speed*100,1)+' %');
  show('m-steps',data?decimal(data.stepsPerFrame.mean)+' / '+data.stepsPerFrame.max:'—');
  show('m-pending',ms(data?.pendingMs.max));
  show('m-carry',ms(rt.clock.remainderMs));
  show('m-drop',ms(data?.droppedMsTotal));
  show('m-dropTotal',ms(rt.clock.droppedTotalMs));
  const grains=rt.store.sand.size&&!s.indexOnly;
  show('m-sandMs',ms(grains?p?.grains:null));
  for(const key of ['sandSearch','sandSolve'])show('m-'+key,ms(grains?p?.[key]:null));
  for(const key of ['sandBody','sandCCD'])show('m-'+key,decimal(grains?p?.[key]:null,1));
  show('m-sandActive',num(grains?rt.world.sand.active:null));
  show('m-update',ms(p?.spatial==null?null:p.spatial+p.sandIndex));
  show('m-search',ms(p?.neighbors==null?null:p.neighbors+p.sandSearch-p.sandIndex));
  for(const key of ['checks','nodes','chunks','candidates'])
    show('m-'+key,p?.[key]==null?'—':num(Math.round(p[key])));
  show('m-contactMs',ms(s.indexOnly?null:p?.detect));show('m-solveMs',ms(s.indexOnly?null:p?.solve));
  const pgs=!s.indexOnly&&!rt.world.softSteps&&p?.pgsCalls;
  const game=!s.indexOnly&&rt.world.solver.gameMode;
  for(const key of ['localCCD','ccdBodies','speculative','guardMs','casts','fastSkip','retired','pressurePairs','bearingHits','idleSteps','woken','gameCalls','localPass','supportExtra'])
    show('m-'+key,decimal(game?p?.[key]:null,1));
  for(const key of ['graphGroups','islandPasses'])
    show('m-'+key,decimal(game||pgs&&rt.world.solver.networkMode?p?.[key]:null,1));
  for(const key of ['graphTrials','graphBranch','warmShift','backoffs'])
    show('m-'+key,decimal(pgs&&rt.world.solver.networkMode?p[key]:null,1));
  for(const key of ['pgsCalls','passesPerCall','chainSteps'])
    show('m-'+key,decimal(pgs?p[key]:null,1));
  for(const key of ['limitRate','unmetRate'])
    show('m-'+key,pgs?decimal(p[key],1)+' %':'—');
  show('m-pgsPeak',decimal(pgs?data?.pgsPeak?.max:null,5));
  for(const key of ['rate','cleanRate'])
    show('m-'+key,s.indexOnly||p?.[key]==null?'—':decimal(p[key],1)+' %');
  for(const key of ['trialMs','lostMs'])
    show('m-'+key,s.indexOnly||p?.[key]==null?'—':decimal(p[key],4)+' мс');
  for(const key of ['balanceRows','singleGroups','groups','tried','triedRows','rowTotal','skipGroups','unsupported','supportGroups','bridges','rejectShape','rejectSand','pathRows','pressureRows','sandRefresh','localRows','cleanRows','softCount','softRows','softFallback','anchors','softRebuild','relaxPass','velocityIterations','positionIterations','positionRows','grainIterations','relaxIterations','ccdBed'])
    show('m-'+key,decimal(s.indexOnly?null:p?.[key],1));
  show('m-stepsCCD',decimal(s.indexOnly?null:p?.ccd));
  for(const key of ['splits','visits','merges','saved'])
    show('m-'+key,decimal(s.indexOnly?null:p?.[key],key==='merges'?2:1));
  show('m-pairMs',ms(s.indexOnly?null:p?.pairMs));
  show('m-cacheMs',ms(p?.cacheSamples?p.cacheMs:null));
  show('m-hitRate',p?.requests?decimal(100*p.saved/p.requests,2)+' %':'—');
  for(const key of ['full','refresh','rotated','coldPair','shapePair','modePair','movedPair','featurePair','bypass'])
    show('m-'+key,decimal(s.indexOnly?null:p?.[key],1));
  show('m-depth',s.indexOnly||!data?'—':decimal(data.depth.max)+' px');
  show('m-islands',num(s.indexOnly?null:data?.islands?.max));
  show('m-warm',decimal(s.indexOnly?null:p?.warm,1));show('m-solverBytes',size(rt.world.bytes));
  show('m-index' ,size(rt.index.bytes));show('m-total',size(rt.index.bytes+rt.store.allocated+rt.world.bytes));
  show('m-storage',size(rt.store.allocated));show('m-heap',size(data?.heap?.max));
  show('m-active',num(rt.active));show('m-peakContacts',num(s.indexOnly?null:data?.peakContacts?.max));
  graph($('chart'),recent);
  while($('rows').children.length<runner.results.length){
    const r=runner.results[$('rows').children.length],row=$('rows').insertRow(),m=r.summary;
    for(const v of [r.name,num(r.count),decimal(m.fps,1),...['median','p95','p99','max'].map(k=>decimal(m.interval[k])),decimal(m.perStep.spatial+m.perStep.sandIndex),decimal(m.perStep.neighbors+m.perStep.sandSearch-m.perStep.sandIndex),num(Math.round(m.perStep.checks)),num(Math.round(m.perStep.candidates)),m.steps,r.hash])
      row.insertCell().textContent=v;
    $('results').hidden=false;
  }
}
for(const el of modes)el.onclick=()=>{
  if(runner.running)return;
  const mode=el.dataset.solver;
  setMode(mode);
  const url=new URL(location.href);url.searchParams.set('solver',mode);
  history.replaceState(null,'',url);
  if(runner.phase==='done')preview(selected);
  else{runner.history.reset();runner.pending=null;redraw()}
};
const canvas=$('scene'),hand=rt.grip;
let pointer=null,select=false;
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
// one latest target plus the velocity history needed for reversal and throws.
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
  const x=(e.clientX-r.left)*1200/r.width,y=(e.clientY-r.top)*600/r.height;
  if(begin){
    if(!hand.pick(x,y,e.shiftKey||select))return;
    hand.lastTime=e.timeStamp;pointer=e.pointerId;canvas.setPointerCapture(pointer);
  }else hand.move(x,y,e.timeStamp);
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
  return {version:'2.0.3.11.9.1',mode:'granular-bench',remote,targetVerified:false,
    protocol:PROTOCOL,userAgent:navigator.userAgent,devicePixelRatio,
    results:runner.results};
}
$('save').onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify(report())],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;
  link.download='kubiki-2.0.3.11.9.1-'+runner.results[0].seed+'.json';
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
    if(changed||now-last>=220&&!paused&&runner.phase!=='done'||runner.results.length>$('rows').children.length){
      refresh();last=now;changed=false;
    }
    if(!paused&&!document.hidden&&runner.phase!=='done')schedule();
  }catch(error){show('status','Ошибка запуска');show('note',error.message);console.error(error)}
}
function boot(){
  if(params.get('run')==='all')start(scenes);
  else if(scenes.some(s=>s.id===params.get('run')))start([initial]);
  else preview(initial);
  window.physicsBench={get phase(){return runner.phase},report};
  schedule();
}
if(params.get('trace')==='1'){
  import('../bench/step-trace.js').then(({mount})=>{mount(rt);boot()})
    .catch(e=>{show('status','Ошибка диагностики');show('note',e.message);console.error(e)});
}else boot();
