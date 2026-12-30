import {Runtime,stages} from '../core/runtime.js';
import {scenes,DEFAULT_SEED} from '../bench/scenes.js';
import {Runner,PROTOCOL} from '../bench/runner.js';
import {summarize} from '../bench/metrics.js';
import {Preview,graph} from './preview.js';

const $=id=>document.getElementById(id);
const rt=new Runtime(), view=new Preview($('scene')),runner=new Runner(rt,view);
const params=new URLSearchParams(location.search);
const requested=params.get('scene')||params.get('run');
const initial=scenes.find(s=>s.id===requested)||scenes.find(s=>s.id==='mixed');
const value=Number(params.get('seed')??DEFAULT_SEED);
let seed=Number.isInteger(value)&&value>=0&&value<=4294967295?value:DEFAULT_SEED;
let selected=initial, paused=false,changed=true,last=-Infinity;
const num=x=>x==null?'—':x.toLocaleString('ru-RU');
const decimal=(x,d=2)=>x==null?'—':x.toFixed(d).replace('.',',');
const ms=x=>x==null?'—':decimal(x)+' мс';
const size=x=>x==null?'—':decimal(x/1048576)+' МиБ';
const show=(id,v)=>{if($(id).textContent!==v)$(id).textContent=v};
const fields={median:'Медиана',p95:'p95',p99:'p99',max:'Максимум',over:'Сверх бюджета',
  update:'Индекс / шаг',search:'Поиск / шаг',checks:'Проверки / шаг',nodes:'Узлы BVH / шаг',candidates:'Пары / шаг',chunks:'Участки / шаг',
  tickMs:'Цикл',drawMs:'Canvas',otherMs:'Остальное время',physicsStepMs:'Шаг без решателя',
  lagMs:'Отставание, пик',workerWaitMs:'Ожидание Worker',contacts:'Контакты',
  active:'В движении, пик',storage:'Данные сцены',index:'Индексы и пары',total:'Всего в буферах',heap:'JS-куча, оценка'};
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
  selected=s;paused=false;
  runner.preview(s,seed);
  redraw();
  const url=new URL(location.href);
  url.searchParams.delete('run');url.searchParams.set('scene',s.id);url.searchParams.set('seed',seed);
  history.replaceState(null,'',url);
}
function start(list){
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
    done?'Завершено':paused?'Пауза':'Свободный ход');
  $('progress').hidden=!run;
  if(run)$('progress').value=(runner.results.length+
    (runner.phase==='warmup'?0:Math.min(1,rt.clock.tick/PROTOCOL.ticks)))/runner.total;
  for(const [i,b] of Array.from($('scenes').children).entries()){
    b.disabled=run;
    const active=scenes[i]===s;
    if(active&&b.getAttribute('aria-pressed')!=='true'&&$('scenes').scrollWidth>$('scenes').clientWidth){
      $('scenes').scrollLeft=b.offsetLeft-$('scenes').firstChild.offsetLeft;
    }
    b.setAttribute('aria-pressed',String(active));
  }
  for(const id of ['tiles','single','apply','seed'])$(id).disabled=run;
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
  show('m-update',ms(p?.spatial));show('m-search',ms(p?.neighbors));
  for(const key of ['checks','nodes','chunks','candidates'])
    show('m-'+key,p?.[key]==null?'—':num(Math.round(p[key])));
  show('m-index',size(rt.index.bytes));show('m-total',size(rt.index.bytes+rt.store.allocated));
  show('m-storage',size(rt.store.allocated));show('m-heap',size(data?.heap?.max));
  for(const key of ['contacts','active'])show('m-'+key,num(data?.[key]?.max));
  graph($('chart'),recent);
  while($('rows').children.length<runner.results.length){
    const r=runner.results[$('rows').children.length],row=$('rows').insertRow(),m=r.summary;
    for(const v of [r.name,num(r.count),decimal(m.fps,1),...['median','p95','p99','max'].map(k=>decimal(m.interval[k])),decimal(m.perStep.spatial),decimal(m.perStep.neighbors),num(Math.round(m.perStep.checks)),num(Math.round(m.perStep.candidates)),m.steps,r.hash])
      row.insertCell().textContent=v;
    $('results').hidden=false;
  }
}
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
  return {version:'2.0.1',mode:'broadphase',targetVerified:false,
    protocol:PROTOCOL,userAgent:navigator.userAgent,devicePixelRatio,
    results:runner.results};
}
$('save').onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify(report())],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;
  link.download='kubiki-2.0.1-'+runner.results[0].seed+'.json';
  link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
};
// Yield to browser input during long backlogs without dropping simulation ticks.
const channel=new MessageChannel();
channel.port1.onmessage=frame;
let scheduled=false;
function schedule(){if(!scheduled){scheduled=true;requestAnimationFrame(frame)}}
function redraw(){changed=true;schedule()}
function frame(){
  scheduled=false;
  try{
    if(!paused&&!document.hidden)runner.update();
    if(runner.resume){scheduled=true;channel.port2.postMessage(0);return}
    const now=performance.now();
    if(changed||now-last>=220&&!paused&&runner.phase!=='done'||runner.results.length>$('rows').children.length){
      refresh();last=now;changed=false;
    }
    if(!paused&&!document.hidden&&runner.phase!=='done')schedule();
  }catch(error){show('status','Ошибка запуска');show('note',error.message);console.error(error)}
}
if(params.get('run')==='all')start(scenes);
else if(scenes.some(s=>s.id===params.get('run')))start([initial]);
else preview(initial);
window.physicsBench={get phase(){return runner.phase},report};
schedule();
