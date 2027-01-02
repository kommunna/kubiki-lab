
'use strict';
// Each rAF interval belongs to the work submitted on the PREVIOUS frame.
// The line is elapsed wall time. The stack measures main-thread work only.
// Only the open monitor owns queries. A query never spans the Worker
// await, a new rAF or a mode change. Poll from later frames only.
class GPUClock155{
 constructor(device){
  this.g=device.gl;this.queue=[];this.size=0;
  try{
   this.ext=this.g.getExtension('EXT_disjoint_timer_query_webgl2');
   if(this.ext)this.g.getParameter(this.ext.GPU_DISJOINT_EXT)
  }catch{this.ext=null}
 }
 destroy(group){
  for(const q of group.queries){this.g.deleteQuery(q);this.size--}
  group.queries.length=0
 }
 reset(){
  if(this.active){
   try{this.g.endQuery(this.ext.TIME_ELAPSED_EXT)}catch{}
   this.active=null
  }
  if(this.group)this.destroy(this.group);
  this.group=null;
  for(const group of this.queue)this.destroy(group);
  this.queue.length=0
 }
 fail(){
  this.reset();this.ext=null
 }
 poll(frame){
  if(!this.ext||!this.queue.length)return;
  const g=this.g;
  try{
   if(g.isContextLost()){this.fail();return}
   // Never request a result unless every part of that frame is ready.
   // Test the disjoint bit after availability and discard the whole
   // outstanding interval if the GPU clock changed.
   let completed=0;
   for(const group of this.queue){
    if(frame-group.row.number>60){group.invalid=true;completed++;continue}
    if(!group.queries.every(q=>g.getQueryParameter(q,g.QUERY_RESULT_AVAILABLE)))break;
    completed++
   }
   if(g.getParameter(this.ext.GPU_DISJOINT_EXT)!==false){
    for(const group of this.queue)group.row.gpuRejected=true;
    this.reset();return
   }
   while(completed--){
    const group=this.queue.shift();
    try{
     let ns=0;
     if(!group.invalid)for(const q of group.queries){
      const value=g.getQueryParameter(q,g.QUERY_RESULT);
      if(!Number.isSafeInteger(value)||value<=0){group.invalid=true;break}
      ns+=value
     }
     if(!group.invalid&&ns>0&&Number.isSafeInteger(ns))group.row.gpuMs=ns/1e6;
     else group.row.gpuRejected=true
    }finally{this.destroy(group)}
   }
  }catch{this.fail()}
 }
 start(row){
  if(!this.ext)return;
  if(this.queue.length>=12||this.size>=96){row.gpuRejected=true;return}
  this.group={row,queries:[]}
 }
 open(){
  if(!this.group||this.active)return;
  try{
   const q=this.g.createQuery();
   if(!q){this.fail();return}
   this.group.queries.push(q);this.size++;
   this.g.beginQuery(this.ext.TIME_ELAPSED_EXT,q);
   this.active=q
  }catch{this.fail()}
 }
 close(boundary=false){
  if(!this.active)return;
  // Bound diagnostic overhead on heavily fragmented scenes. Coalesce
  // later batches within the same synchronous pass, never across waits.
  if(!boundary&&this.group.queries.length>=8)return;
  try{this.g.endQuery(this.ext.TIME_ELAPSED_EXT);this.active=null}
  catch{this.fail()}
 }
 finish(ok){
  this.close(true);
  const group=this.group;this.group=null;
  if(!group)return;
  if(ok&&group.queries.length)this.queue.push(group);
  else this.destroy(group)
 }
}

const modes155=[
 ['hot','hot','Горячие грани','Текстура и следы нагрева древесины и угля в одной группе'],
 ['project','projectGL','Проекция волокон','Преобразование координат светящихся волокон на GPU'],
 ['solids','solids','Другие материалы','Грани камня, железа, кирпича, пластика и резины'],
 ['fx','fx','Эффекты','Частицы, искры, осколки и кольца'],
 ['shadows','shadows','Тени','Тени у пола и в местах контакта'],
 ['smoke','vapour','Дым','Накопление плотности дыма на GPU'],
 ['fields','fields','Сыпучие и кислота','Поля сыпучих материалов и окраска кислоты'],
 ['sparse','sparse','Частичные загрузки','Сравнение полей огня и загрузка изменённых участков']
];
const ms155=v=>Number.isFinite(v)?v.toFixed(2).replace('.',',')+' мс':'—';
const bytes155=n=>n<1024?n+' Б':n<1048576?(n/1024).toFixed(1).replace('.',',')+' КиБ':(n/1048576).toFixed(2).replace('.',',')+' МиБ';
function stats155(rows){
 const intervals=rows.map(p=>p.interval).sort((a,b)=>a-b),n=intervals.length;
 return {n,median:n?(intervals[(n-1)>>1]+intervals[n>>1])/2:null,
  p95:n?intervals[Math.ceil(n*.95)-1]:null,
  slow:[16.7,33.3,50].map(t=>intervals.reduce((sum,v)=>sum+(v>t),0))}
}
class GPUMonitor155{
 constructor(meter){
  this.meter=meter;this.sequence=0;this.pieces=new Set();
  this.buttons=modes155.map(([key,attr,name,hint],i)=>{
   const b=document.createElement('button');
   b.type='button';b.id='gpu-'+key;b.title=key+' · '+hint;
   const title=document.createElement('span');title.textContent=name;
   const state=document.createElement('small'),toggle=document.createElement('i');
   toggle.setAttribute('aria-hidden','true');b.append(title,state,toggle);
   b.onclick=()=>this.change(i);$('gpuModes').append(b);return b
  });
  this.cpuRows=Paint157.labels.map(([key,label])=>{
   const cell=document.createElement('span'),value=document.createElement('b');
   cell.append(label+' ',value);$('cpu157').append(cell);
   return [key,value]
  });
  this.thresholds=$('gpuSlow').querySelectorAll('b');
  $('gpuAll').onclick=()=>this.change('all');
  $('gpuDefault').onclick=()=>this.change('base');
  $('gpuReset').onclick=()=>this.meter.reset();
  $('gpuCopy').onclick=()=>this.copy()
 }
 computeChanged(d){
  this.compute=d;
  const key=[d.threaded,d.vector,d.worker,d.simd].join('/');
  if(this.computeKey!==key){this.computeKey=key;this.meter.reset()}
 }
 change(choice){
  const d=this.device;
  if(!d||d.direct)return;
  if(this.compute?.pending)this.compute.invalidate();
  for(let i=0;i<modes155.length;i++){
   const k=modes155[i][1];
   if(choice==='base')d[k]=false;
   else if(choice==='all')d[k]=this.available(modes155[i][0]);
   else if(choice===i)d[k]=!d[k]
  }
  this.meter.reset()
 }
 available(key){
  const d=this.device;
  if(!d||d.direct||d.failed||key==='shadows')return false;
  if((key==='sparse'||key==='smoke')&&d.fireFault)return false;
  return key!=='smoke'&&key!=='fields'||this.fields
 }
 states(row){
  let missing=false;
  for(let i=0;i<this.buttons.length;i++){
   const b=this.buttons[i],[key,attr,name]=modes155[i],on=!!this.device?.[attr],ok=this.available(key);
   const used=!!(row?.usedMask&(1<<i));
   const state=!ok?'na':!on?'off':used?'used':'on';
   const label=key==='shadows'?'Отключено в v158.1':!ok?(on?'Вкл · недоступно':'Недоступно'):!on?'Выкл':used?'Работает':'Вкл · ожидание';
   if(!ok&&key!=='shadows')missing=true;
   // An unsupported option requested by ?gpu=all can still be deselected.
   b.disabled=!ok&&!on;
   if(b.dataset.state!==state||b.getAttribute('aria-pressed')!==String(on)){
    b.dataset.state=state;b.setAttribute('aria-pressed',String(on));
    b.setAttribute('aria-label',name+' · '+key+' · '+label);
    b.children[1].textContent=label
   }
  }
  $('gpuAll').disabled=$('gpuDefault').disabled=!this.device||!!this.device.direct;
  const note=$('gpuNote');
  note.hidden=!missing;
  if(missing)note.textContent=this.device?.direct?'Дополнительные режимы доступны в Hybrid WebGL.':!this.device?'Для режимов GPU включите WebGL клавишей W.':
   this.device.fireFault?'Огонь перешёл на Canvas.':'Для дыма и полей нужна поддержка смешивания float.'
 }
 reset(){
  if(this.attached)this.attached.probe155=null;
  this.attached=null;this.row=null;this.pieces.clear();
  this.timer?.reset();this.timer=null;this.sequence=0;
  if(!this.meter.enabled)return;
  const d=this.device;
  this.fields=!!d&&FieldPass.supported(d);
  if(d)this.timer=new GPUClock155(d);
  for(const [,value] of this.cpuRows)value.textContent='—';
  this.states(null);
  this.summary([]);
  if($('detailValues161'))$('detailValues161').textContent='';
  for(const id of ['gpuAtlas','gpuPages','gpuBlits','gpuArea','gpuBuf','simRate','simDropped','solver160','reuse160','collision159','slices159','gpuCPU','gpuSim','gpuWait','gpuBytes','gpuPieces','gpuDraws','fpsValue','frameMs','workMs',...this.meter.outputs.map(b=>b.id)])$(id).textContent='—';
  $('gpuTime').textContent=this.timer?.ext?'Ожидание':'Таймер недоступен';
  $('gpuMessage').hidden=$('gpuClipboard').hidden=true;
  $('gpuClipboard').value='';$('gpuCopy').disabled=true;
  $('meterState').textContent='Кадр';
  $('computeWork148').textContent=$('renderWork').textContent='';
  $('fireInfo').hidden=true
 }
 begin(row,device){
  row.uploads=row.bytes=row.calls=row.pieces=row.usedMask=0;
  row.copies=row.glCopies=row.copyPixels=row.glPixels=0;
  row.atlasPages=row.atlasBytes=0;
  row.pageBinds=row.pageSwitches=row.pageBreaks=row.bufferW=row.bufferH=0;
  if(!device||device!==this.device)return;
  this.row=row;this.pieces.clear();
  this.attached=device;device.probe155=this;
  this.timer.start(row)
 }
 // These hooks run only on a monitored frame. Do not retain bodies in
 // the history. A face and a glowing overlay can belong to the same chip.
 piece(b){
  const o=b.art;
  if(o.charPiece||o.torn||o.chipAge!=null||o.fractures>0||o.stage>0||o.mesh?.carbonCut)this.pieces.add(b)
 }
 faces(q){
  for(const entry of q){
   const b=entry.body;if(!b)continue;
   this.piece(b);
   if(b.label!=='wood'&&b.label!=='coal'&&b.label!=='cube')this.row.usedMask|=4
  }
 }
 finish(row,ok){
  if(this.row!==row)return;
  const d=this.attached,stats=d.stats||{};
  row.bufferW=d.canvas.width;row.bufferH=d.canvas.height;
  d.probe155=null;this.attached=this.row=null;
  this.timer.finish(ok&&!d.failed);
  row.pieces=this.pieces.size;this.pieces.clear();
  if(stats.hot)row.usedMask|=1;
  if(stats.fx)row.usedMask|=8;
  if(stats.shadow)row.usedMask|=16;
  if(stats.smoke)row.usedMask|=32;
  if(stats.fields||stats.acid)row.usedMask|=64
 }
 summary(rows){
  const s=stats155(rows);
  $('gpuSample').textContent=s.n+' / 300';
  $('gpuMedian').textContent=ms155(s.median);
  $('gpuP95').textContent=ms155(s.p95);
  $('gpuP95Label').textContent=s.n<100?'p95 предварит.':'p95';
  $('gpuP95Label').dataset.early=String(s.n<100);
  this.thresholds.forEach((b,i)=>b.textContent=s.slow[i])
 }
 readout(row){
  const rows=this.meter.snapshot||this.meter.data;
  this.states(row);this.summary(rows);
  if(row.cpu&&$('cpuOpen157').open)
   for(const [key,value] of this.cpuRows)value.textContent=ms155(row.cpu[key]||0);
  $('gpuCopy').disabled=!rows.length;
  $('gpuSim').textContent=ms155(row.simMs);
  $('simRate').textContent=row.hz===null?'Пауза':(row.hz*100/60).toFixed(1)+'% · '+row.hz.toFixed(1)+' шаг/с';
  $('simDropped').textContent=(row.lostTotal/1000).toFixed(3)+' с';
  const solver=row.solver160;
  const panel=$('detail161');
  if(panel?.open){
   const d=row.detail161;
   $('detailValues161').textContent=[
    'Деформация '+ms155(d?.bend)+' · геометрия '+ms155(d?.mesh),
    'Разрушение '+ms155(d?.breaks)+' · поиск пар '+ms155(d?.search),
    'Пробуждения '+(d?.wakes??0)+' · обход '+ms155(d?.wake),
    'Деформаций в работе / в покое '+(d?.active??'—')+' / '+(d?.parked??'—'),
    'Спящих тел '+(d?.asleep??'—'),
    'Water 2.0 · спят '+row.sleepWater+' / '+row.drops+' · проверок '+row.waterPairs,
    'Пик ячейки '+row.peakWater+' · групп давления '+row.pressWater,
    'Кадр · '+row.regionMode+' · поверхностей '+row.redrawn+' / '+row.bodies,
    'Загрузки текстур (атлас, песок) '+(row.uploads||0)+' · локальные грани '+(row.localReasons||'—'),
    'Обновлено '+row.dirtyPixels+' пикс. · из GL '+row.glPixels+' пикс. за '+row.glCopies,
    'Без смены позы до 0,4 пикс. · '+row.tinyMoves+' · готовых текстур '+row.readyFaces,
    'Линия '+ms155(row.interval)+' − цвет '+ms155(row.work)+' = '+ms155(row.gap161),
    'Worker '+ms155(row.wait)+' · паузы '+ms155(row.yieldMs||0),
    'Между вызовами '+ms155(row.outside)+' · хвост JS '+ms155(row.tail),
    'Сдвиг метки rAF '+ms155(row.drift)+' · монитор в UI '+ms155(row.monitor),
    row.retained?'Сохранён кадр':row.staticLayer?'Повторное использование слоя':'Остаток '+ms155(row.rest161)
   ].join('\n')
  }
  $('solver160').textContent=solver?ms155(solver.ms)+' / '+solver.islands:'—';
  $('reuse160').textContent=solver?solver.repeat+' / '+solver.hits:'—';
  $('collision159').textContent=row.parts159+' / '+row.checks159;
  $('slices159').textContent=row.steps159+' / '+(row.possible159?(100*row.culled159/row.possible159).toFixed(1)+'%':'—');
  $('gpuCPU').textContent=ms155(row.draw);
  $('gpuWait').textContent=ms155(row.wait);
  $('gpuBytes').textContent=bytes155(row.bytes);
  $('gpuDraws').textContent=row.calls;
  $('gpuPages').textContent=row.pageBreaks+' / '+row.pageSwitches;
  $('gpuBlits').textContent=row.glCopies+' / '+row.copies;
  $('gpuArea').textContent=(row.copyPixels/1e6).toFixed(3)+' Мп';
  $('gpuAtlas').textContent=row.atlasPages+' / '+bytes155(row.atlasBytes);
  $('gpuBuf').textContent=row.bufferW?row.bufferW+'×'+row.bufferH:'—';
  $('gpuPieces').textContent=row.pieces;
  let gpu=row;
  if(!this.meter.snapshot&&row.gpuMs==null){
   for(let j=rows.length-2;j>=0;j--)if(rows[j].gpuMs!=null){gpu=rows[j];break}
  }
  $('gpuTime').textContent=!this.timer?.ext?'Таймер недоступен':gpu.gpuMs!=null?
   ms155(gpu.gpuMs)+' · №'+gpu.number:row.gpuRejected?'Замер отклонён':!row.calls?'Нет команд':'Ожидание';
  $('meterState').textContent=(this.meter.snapshot?'Срез ':'Кадр ')+'№'+row.number
 }
 report(){
  const rows=this.meter.snapshot||this.meter.data,s=stats155(rows);
  if(!s.n)return '';
  const avg=(key,list=rows)=>list.reduce((v,r)=>v+r[key],0)/list.length;
  const d=this.device,c=this.compute;
  const rowCount=rows.at(-1).manual;
  const hz=avg('wall')?1000*avg('ticks')/avg('wall'):0;
  const timed=rows.filter(p=>Number.isFinite(p.gpuMs));
  const worst=rows.reduce((a,b)=>a.interval>=b.interval?a:b);
  const observed=k=>worst[k]?ms155(worst[k]):'—';
  const detail=k=>rows.reduce((n,r)=>n+(r.detail161?.[k]||0),0)/s.n;
  const modes=new Map();
  for(const row of rows)modes.set(row.regionMode,(modes.get(row.regionMode)||0)+1);
  const result=[
   'Кубики v2b3.11 · Physics 2.0.8 · '+$('renderMode').textContent+' · '+(c?.label||'База'),
   'SIMD '+(c?.vector?'вкл':'выкл')+' · Worker '+(c?.threaded?'вкл':'выкл')+
    ' · '+innerWidth+'×'+innerHeight+' · DPR '+devicePixelRatio,
   'Кадры '+rows[0].number+'–'+rows[s.n-1].number+' · выборка '+s.n+' / 300',
   'Среднее '+(1000/avg('interval')).toFixed(1)+' FPS · интервал '+ms155(avg('interval')),
   'Темп '+(hz*100/60).toFixed(1)+'% · '+hz.toFixed(1)+' шаг/с · отброшено за выборку '+ms155(s.n*avg('lost')),
   'Медиана '+ms155(s.median)+' · p95 '+ms155(s.p95)+(s.n<100?' (предварительный)':''),
   'Дольше 16,7 / 33,3 / 50 мс — '+s.slow.join(' / '),
   'Столкновения за кадр · частей '+Math.round(avg('parts159'))+' · проверок '+Math.round(avg('checks159'))+
    ' · тактов и локальных проходов CCD '+avg('steps159').toFixed(2)+' · пар широкой фазы '+Math.round(avg('possible159')),
   'Решатель '+ms155(avg('solve160'))+' · тёплых контактов '+Math.round(avg('repeat160'))+
    ' · контактов из кеша '+Math.round(avg('hit160'))+' · активных тел '+avg('isles160').toFixed(1),
   'CCD '+ms155(avg('guard2'))+' · узкая фаза '+ms155(avg('narrow2'))+' · блоков игрока '+rowCount+'/300',
   'Самый длинный кадр №'+worst.number+' · '+ms155(worst.interval)+' · вне JS-кадра '+ms155(worst.outside)+' · работа '+ms155(worst.work)+' · Worker '+ms155(worst.wait),
   'Совпадения по времени (не суммировать) · Long Task '+observed('task')+' · LoAF '+observed('longFrame')+' · GC '+observed('gc')+' · прочерк при отсутствии данных',
   'Загрузок атласа и песка за кадр '+avg('uploads').toFixed(2)+' · локально '+(row.localReasons||'—'),
   'Кадров без рисования сцены '+rows.filter(r=>r.retained||r.staticLayer).length,
   'Отрисовка · '+Array.from(modes,([k,n])=>k+' '+n).join(' / '),
   'В среднем за кадр',
   'Поверхностей '+avg('redrawn').toFixed(1)+' из '+avg('bodies').toFixed(1)+' · прямой штамп '+avg('readyFaces').toFixed(1)+' · субпиксельный покой '+avg('tinyMoves').toFixed(1),
   'Изменено '+Math.round(avg('dirtyPixels'))+' пикс. · объединённый прямоугольник GL '+Math.round(avg('glBox'))+' пикс. · фактически перенесено '+Math.round(avg('glPixels'))+' пикс.',
   'Контактный теплообмен '+ms155(avg('reactions')),
   'Деформация '+ms155(detail('bend'))+' · геометрия '+ms155(detail('mesh'))+' · разрушение '+ms155(detail('breaks')),
   'Поиск пар '+ms155(detail('search'))+' · обход пробуждения '+ms155(detail('wake'))+' · пробуждений '+detail('wakes').toFixed(2),
   'Активных деформаций '+avg('flex161').toFixed(1)+' · в покое '+avg('park161').toFixed(1)+' · спящих тел '+avg('sleep161').toFixed(1),
   'Линия минус цвет '+ms155(avg('gap161'))+' · паузы '+ms155(avg('pause161'))+' · остаток без пауз и Worker '+ms155(avg('rest161')),
   'Вне кадра '+ms155(avg('outside'))+' · хвост JS '+ms155(avg('tail'))+' · сдвиг метки rAF '+ms155(avg('drift'))+' · монитор внутри UI '+ms155(avg('monitor')),
   'Физика '+ms155(avg('simMs'))+' · рисование CPU '+ms155(avg('draw'))+' · ожидание Worker '+ms155(avg('wait')),
   'WebGL на GPU — '+(!this.timer?.ext?'таймер недоступен':timed.length?
    ms155(avg('gpuMs',timed))+' по '+timed.length+' из '+s.n+' кадров':'нет достоверных замеров'),
   'Текстуры '+Math.round(avg('bytes'))+' Б · вызовы WebGL '+avg('calls').toFixed(1)+' · обломки GL '+avg('pieces').toFixed(1),
   'Атласы поверхностей · страниц '+rows.at(-1).atlasPages+' · оценка RGBA '+bytes155(rows.at(-1).atlasBytes)+' · пик '+bytes155(Math.max(...rows.map(p=>p.atlasBytes))),
   'WoodGL · смен страниц в очереди '+avg('pageBreaks').toFixed(1)+' · при привязке '+avg('pageSwitches').toFixed(1)+' · привязок страниц '+avg('pageBinds').toFixed(1),
   'WoodGL · переносов из GL '+avg('glCopies').toFixed(1)+' ('+Math.round(avg('glPixels'))+' пикс.) · всего '+avg('copies').toFixed(1)+' ('+Math.round(avg('copyPixels'))+' пикс.) · буфер в конце '+rows.at(-1).bufferW+'×'+rows.at(-1).bufferH,
   'Режимы и число кадров, в которых они сработали'
  ];
  if(rows[0].cpu){
   const mean={};
   for(const [key] of Paint157.labels)mean[key]=rows.reduce((n,r)=>n+(r.cpu[key]||0),0)/rows.length;
   result.splice(-1,0,'Рисование CPU · среднее за кадр',Paint157.text(mean))
  }
  const jobs=rows.filter(p=>p.workerMs!=null);
  if(jobs.length){
   const peak=k=>ms155(jobs.reduce((m,p)=>Math.max(m,p[k]),0));
   result.splice(-1,0,
    'Worker · применено кадров '+jobs.length+' / '+rows.length+' · среднее и максимум по заданиям',
    'Расчёт '+ms155(avg('workerMs',jobs))+' / '+peak('workerMs')+
    ' · ожидание '+ms155(avg('wait',jobs))+' / '+peak('wait')+
    ' · упаковка '+ms155(avg('pack',jobs))+' / '+peak('pack'))
  }
  modes155.forEach(([key,attr,name],i)=>{
   const n=rows.reduce((v,r)=>v+!!(r.usedMask&(1<<i)),0);
   result.push(name+' ('+key+') — '+(d?.[attr]?'вкл':'выкл')+
    (this.available(key)?'':' · недоступно')+' · '+n+'/'+s.n)
  });
  const grainRows=rows.filter(p=>p.sand);
  if(grainRows.length){
   const mean=k=>grainRows.reduce((n,r)=>n+r.sand[k],0)/grainRows.length;
   result.push('Сыпучие · среднее за кадр ('+grainRows.length+')',
    'Активны '+Math.round(avg('grouped',grainRows))+' · спят '+Math.round(mean('sleeping'))+' · пробуждения '+mean('wakes').toFixed(1),
    'Индекс и прогноз '+ms155(mean('predict'))+' · поиск '+ms155(mean('find'))+' · решение и фиксация '+ms155(mean('pairs')),
    'Relax '+ms155(mean('flow'))+' · проходы '+mean('relax').toFixed(1)+' · отрисовка '+ms155(mean('layer')),
    'Создание золы '+ms155(mean('birth'))+' · частиц '+mean('created').toFixed(2),
    sandPaths(mean('batch'),mean('sparse'),mean('gravity')),
    'Влажных связей '+Math.round(mean('bridges'))+' · в опорах '+Math.round(mean('bearings')),
    'Пар частиц '+Math.round(mean('pairCount'))+' · реакций тел '+Math.round(mean('probes'))+' · CCD '+Math.round(mean('reused')))
  }
  return result.join('\n')
 }
 async copy(){
  const value=this.report();if(!value)return;
  const epoch=this.meter.epoch,out=$('gpuMessage'),box=$('gpuClipboard');
  let done=false;
  try{await navigator.clipboard.writeText(value);done=true}catch{}
  if(epoch!==this.meter.epoch)return;
  if(!done){
   box.value=value;box.hidden=false;box.focus({preventScroll:true});box.select();
   try{done=document.execCommand('copy')}catch{}
   if(done){box.hidden=true;$('gpuCopy').focus({preventScroll:true})}
  }
  out.hidden=false;out.textContent=done?'Результат скопирован':'Автокопирование недоступно. Скопируйте выделенный текст.';
  clearTimeout(this.notice);
  if(done)this.notice=setTimeout(()=>out.hidden=true,2300)
 }
}

// Exclusive main-thread slices. Suspension for the Worker is a gap,
// not work. The before/after totals are a different view of these slices.
class Paint157{
 constructor(){
  this.stack=[];this.key='base';this.before=this.after=0;
  this.start=this.at=performance.now()
 }
 enter(key,now){
  if(this.key)this[this.key]=(this[this.key]||0)+now-this.at;
  this.at=now;this.key=key
 }
 push(key){this.stack.push(this.key);this.enter(key,performance.now())}
 pop(){this.enter(this.stack.pop(),performance.now())}
 pause(){
  const now=performance.now();this.before=now-this.start;this.enter(null,now)
 }
 resume(){
  this.replied=true;this.start=performance.now();this.enter('base',this.start)
 }
 finish(){
  const now=performance.now();this.enter(null,now);
  if(this.replied)this.after=now-this.start;else this.before=now-this.start;
  this.stack=null
 }
 static text(p){
  return Paint157.labels.map(([key,label])=>label+' '+ms155(p[key]||0)).join(' · ')
 }
}
Paint157.labels=[
 ['before','До ответа'],['after','После ответа'],['faces','Поверхности'],['debris','Обломки'],
 ['heat','Нагрев'],['char','Обугливание'],['gl','WebGL на CPU'],['copy','Копирование'],
 ['reply','Результат Worker'],['fire','Огонь'],['smoke','Дым'],['ash','Пепел'],
 ['effects','Частицы'],['shadows','Тени'],['grains','Сыпучие'],['ui','Интерфейс'],['base','Прочее']
];
globalThis.paint157=null;

class FrameMeter{
 constructor(){
  this.enabled=false;
  this.panel=$('performancePanel');this.canvas=$('frameGraph');
  this.data=[];this.limit=300;this.epoch=0;this.keys=['grains','pbd','water','physics','draw','ui'];
  this.outputs=['msGrains','msPBD','msWater','msPhysics','msDraw','msUI'].map($);
  this.gpu=new GPUMonitor155(this);
  $('debugTool').onclick=()=>this.toggle(!this.enabled);
  $('meterClose').onclick=()=>this.toggle(false);
  this.sandDetail=$('sandDetail');
  this.sandDetail.ontoggle=()=>{
   const box=this.panel.getBoundingClientRect();
   if(box.bottom>innerHeight)this.move(box.left,box.top);
   if(this.snapshot)$('sandNumbers').textContent='Выберите кадр с детализацией'
  };
  this.map=false;
  $('packingMap').onclick=()=>{
   this.map=!this.map;
   $('packingMap').setAttribute('aria-pressed',String(this.map));
   $('mapKey').hidden=!this.map;
   const box=this.panel.getBoundingClientRect();
   if(box.bottom>window.innerHeight)this.move(box.left,box.top)
  };
  this.metal=null;
  $('stressMap').onclick=()=>{
   this.metal=this.metal?null:{mode:'stress',peak:0};
   $('stressMap').setAttribute('aria-pressed',String(!!this.metal));
   $('metalKey').hidden=!this.metal;
   const box=this.panel.getBoundingClientRect();
   if(box.bottom>window.innerHeight)this.move(box.left,box.top)
  };
  const grip=$('meterGrip');
  let drag=null;
  grip.onpointerdown=e=>{
   if(e.target.closest?.('button'))return;
   const box=this.panel.getBoundingClientRect();
   drag={x:e.clientX-box.left,y:e.clientY-box.top};grip.setPointerCapture(e.pointerId)
  };
  grip.onpointermove=e=>{if(drag)this.move(e.clientX-drag.x,e.clientY-drag.y)};
  grip.onlostpointercapture=()=>{drag=null};
  window.addEventListener('resize',()=>{
   if(!this.enabled||!this.panel.style.left)return;
   const box=this.panel.getBoundingClientRect();this.move(box.left,box.top)
  });
  this.canvas.onpointerdown=e=>{
   if(this.snapshot){
    this.snapshot=null;this.lastPlot=this.lastText=-Infinity;
    this.panel.dataset.frozen='false';return
   }
   if(!this.data.length)return;
   this.snapshot=this.data.slice();
   this.panel.dataset.frozen='true';this.canvas.setPointerCapture(e.pointerId);
   this.inspect(e)
  };
  this.canvas.onpointermove=e=>{if(this.snapshot)this.inspect(e)}
 }
 move(x,y){
  const box=this.panel.getBoundingClientRect();
  this.panel.style.left=Math.max(4,Math.min(x,window.innerWidth-box.width-4))+'px';
  this.panel.style.top=Math.max(4,Math.min(y,window.innerHeight-box.height-4))+'px'
 }
 // Correlation only. These observations can overlap each other and JS.
 // Never add them to the stack or infer driver time from a missing entry.
 observe(enabled){
  this.observer?.disconnect();this.observer=null;
  if(!enabled||typeof PerformanceObserver==='undefined')return;
  const types=['longtask','long-animation-frame','gc'].filter(t=>
   PerformanceObserver.supportedEntryTypes?.includes(t));
  if(!types.length)return;
  try{
   this.observer=new PerformanceObserver(list=>{
    for(const entry of list.getEntries()){
     const from=entry.startTime,to=from+entry.duration;
     const key=entry.entryType==='longtask'?'task':entry.entryType==='gc'?'gc':'longFrame';
     const mark=row=>{
      const start=row.enter??row.begin,end=row.next??performance.now();
      const overlap=Math.min(to,end)-Math.max(from,start);
      if(overlap>0)row[key]=Math.max(row[key]||0,overlap);
      return start<from
     };
     if(this.pending&&mark(this.pending))continue;
     for(let i=this.data.length-1;i>=0;i--)if(mark(this.data[i]))break
    }
   });
   this.observer.observe({entryTypes:types})
  }catch{this.observer?.disconnect();this.observer=null}
 }
 toggle(enabled){
  this.observe(enabled);
  if(!enabled)globalThis.paint157=null;
  this.enabled=enabled;this.panel.hidden=!enabled;
  $('debugTool').setAttribute('aria-pressed',String(enabled));
  this.reset();
  if(!enabled)return;
  const styles=getComputedStyle(this.panel);
  this.colors=['sand','pbd','water','physics','draw','ui'].map(k=>styles.getPropertyValue('--'+k).trim());
  const box=this.panel.getBoundingClientRect();
  if(this.panel.style.left||box.bottom>window.innerHeight)this.move(box.left,box.top);
  this.plot([],null)
 }
 suspend(){this.pending=null}
 reset(){
  this.epoch++;
  this.gpu.reset();
  this.pending=this.snapshot=null;this.data.length=0;this.lastPlot=this.lastText=-Infinity;
  this.panel.dataset.frozen='false';
  if(this.enabled&&this.colors)this.plot([],null)
 }
 start(now,sim){
  const begin=performance.now(),p=this.pending;
  this.pending=null;
  this.gpu.timer?.poll(this.gpu.sequence+1);
  if(this.metal)this.metal.peak=0;
  if(p&&now>p.time){
   const diag=p.collision;
   p.parts159=diag?.parts??(p.retained?this.data.at(-1)?.parts159:null)??sim.bodies.reduce((n,b)=>n+Math.max(1,b.parts.length-1),0);
   p.checks159=diag?.checks||0;p.steps159=diag?.steps||0;
   p.possible159=diag?.possible||0;p.culled159=diag?.culled||0;
   const stat=p.solver160;
   p.reactions??=0;p.guard2=p.port?.ccd||0;p.narrow2=p.port?.detect||0;
   p.solve160=stat?.ms||0;p.repeat160=stat?.repeat||0;p.hit160=stat?.hits||0;p.isles160=stat?.islands??p.activeNow;
   p.interval=now-p.time;
   p.gap161=p.interval-p.work;p.pause161=p.yieldMs||0;
   p.rest161=p.gap161-p.wait-p.pause161;
   // RAF timestamps refer to presentation, not necessarily JS entry.
   // Signed drift closes the accounting identity even for late callbacks.
   const entry=p.enter??p.begin,exit=p.exit??entry+p.work+p.wait+p.pause161;
   p.next=begin;p.outside=begin-exit;
   p.tail=exit-entry-p.work-p.wait-p.pause161;
   p.drift=p.interval-(begin-entry);
   const d=p.detail161??={bend:0,mesh:0,breaks:0,search:0,wake:0,wakes:0};
   if(p.retained&&this.data.length){
    const prev=this.data.at(-1);
    d.active=prev.flex161;d.parked=prev.park161;d.asleep=prev.sleep161
   }
   if(d.active==null){
    d.active=d.parked=d.asleep=0;
    for(const b of sim.bodies){
     if(b.isSleeping&&!b.isStatic)d.asleep++;
     if(b.art.flex){if(b.art.flex.resting161)d.parked++;else d.active++}
    }
   }
   p.flex161=d.active;p.park161=d.parked;p.sleep161=d.asleep;
   if(this.data.length===this.limit)this.data.shift();
   this.data.push(p);
   let total=0,n=0;
   for(let i=this.data.length-1;i>=0&&total<500;i--){total+=this.data[i].interval;n++}
   p.fps=Math.round(1000*n/total);
   // Unlike FPS, this window follows Clock admission, not presentation.
   let ticks=0,wall=0;
   for(let i=this.data.length-1;i>=0&&wall<1000;i--){
    const r=this.data[i];if(!r.wall)break;
    ticks+=r.ticks;wall+=r.wall
   }
   p.hz=wall?1000*ticks/wall:null;
   if(!this.snapshot){
    if(now-this.lastPlot>=32){this.plot(this.data,null);this.lastPlot=now}
    if(now-this.lastText>=150){this.readout(p);this.lastText=now}
   }
  }
  const sand=this.sandDetail.open?{
   batch:0,gravity:0,sparse:0,bridges:0,bearings:0,wakes:0,relax:0,steps:0,cycles:0,passes:0,work:0,hand:0,solve:0,flow:0,field:0,
   bodies:0,pairs:0,wake:0,layer:0,probes:0,candidates:0,reused:0,sleepChecks:0,
   moving:0,support:0,sleeping:0,wall:0,find:0,birth:0,created:0,pairCount:0,skip:0,predict:0,commit:0,supportMs:0
  }:null;
  return sim.profile={time:now,begin,water:0,grains:0,pbd:0,physics:0,sand,
   epoch:this.epoch,number:++this.gpu.sequence,wait:0}
 }
 // The overlay uses the same packing values as the graph. Arrows are
 // net transfers between sites on the last tick, not particle velocity.
 drawMap(c,sim,zoom,p){
  const grid=p.field,flow=sim.pbd.flow;
  const {dx,dy,cols,rows,cells}=grid;
  c.save();
  const palette=['#08759566','#e59500a8','#bd104dca'];
  const paint=g=>{
   for(let j=0,k=0;j<g.rows;j++)for(let i=0;i<g.cols;i++,k++){
    const v=g.cells[k];
    if(v<.025)continue;
    c.fillStyle=palette[v>1?2:v>=.85?1:0];
    c.fillRect(g.left+i*g.dx,g.top+j*g.dy,g.dx,g.dy)
   }
  };
  paint(grid);
  if(p.face)paint(p.face);
  if(flow?.time===sim.t&&flow.count&&flow.items===sim.pbd.items){
   if(this.fx?.length!==cells.length){
    this.fx=new Float32Array(cells.length);this.fy=new Float32Array(cells.length)
   }
   const {fx,fy}=this;
   fx.fill(0);fy.fill(0);
   for(let j=1;j<flow.H-1;j++){
    const row=Math.floor((j-.5)*flow.sy/dy)*cols;
    for(let i=1,k=j*flow.W+1;i<flow.W-1;i++,k++){
     if(!flow.dx[k]&&!flow.dy[k])continue;
     const t=row+Math.floor((i-.5)*flow.sx/dx);
     fx[t]+=flow.dx[k];fy[t]+=flow.dy[k]
    }
   }
   c.lineJoin=c.lineCap='round';
   c.beginPath();
   for(let j=0,k=0;j<rows;j++)for(let i=0;i<cols;i++,k++){
    const d=Math.hypot(fx[k],fy[k]);
    if(!d)continue;
    const r=Math.min(dx,dy)*(.18+.15*Math.min(1,d/20));
    const u=r*fx[k]/d,v=r*fy[k]/d,x=(i+.5)*dx,y=(j+.5)*dy;
    c.moveTo(x-u,y-v);c.lineTo(x+u,y+v);
    c.moveTo(x+.34*u-.55*v,y+.34*v+.55*u);c.lineTo(x+u,y+v);c.lineTo(x+.34*u+.55*v,y+.34*v-.55*u)
   }
   c.lineWidth=3.4/zoom;c.strokeStyle='#392821aa';c.stroke();
   c.lineWidth=1.65/zoom;c.strokeStyle='#fffef5';c.stroke()
  }
  c.restore()
 }
 end(sim,paintStart,c,zoom){
  const p=sim.profile;sim.profile=null;
  if(!this.enabled||!p||p.epoch!==this.epoch)return;
  p.simMs=p.physics;
  p.draw=Math.max(0,performance.now()-paintStart-p.wait-(p.infoMs||0));
  if(this.metal){
   const value=Math.round(this.metal.peak*100)+'%';
   if($('metalPeak').textContent!==value)$('metalPeak').textContent=value
  }
  if((p.retained||p.staticLayer)&&this.data.length){
   const prev=this.data.at(-1);
   p.atlasPages=prev.atlasPages;p.atlasBytes=prev.atlasBytes;
   p.bufferW=prev.bufferW;p.bufferH=prev.bufferH
  }
  p.regionMode??=p.retained?'пауза':'полный кадр';
  p.tinyMoves??=0;p.readyFaces??=0;p.redrawn??=0;p.dirtyPixels??=0;p.glBox??=0;
  p.sleepWater=sim.water.sleeping;p.peakWater=sim.water.peak;p.waterPairs=sim.water.checks;p.pressWater=sim.water.crowded;
  p.activeNow=sim.p2.s.rigid.active;p.manual=sim.manualCount;p.bodies=sim.bodies.length;p.drops=sim.water.drops.length;p.countPBD=sim.pbd.items.length;
  // Store numbers, not the live grids, for scrubbing the graph. Sampling
  // is charged to the monitor (UI), outside the simulation and draw timers.
  p.grouped=0;
  if(p.countPBD){
   p.groups=sim.p2.world.sand?.dense?sim.p2.world.sand.driver.count:sim.p2.world.sand?.old.size||0;p.grouped=sim.p2.world.sand?.active||0;
   if(this.map||!this.pack||this.pack.source!==sim.pbd||!p.retained&&p.time-this.pack.time>=150){
    const sample=sim.pbd.measureDensity(sim);
    this.pack={source:sim.pbd,time:p.time,peak:sample.peak,face:sample.face};
   }
   const density=this.map?sim.pbd.density:this.pack;
   if(this.map)this.drawMap(c,sim,zoom,density);
   p.packing=density.peak;p.facePacking=density.face?.mean
  }
  p.countSand=sim.pbd.moist.size;
  if(p.sand){
   const q=sim.pbd,d=p.sand;
   d.sim=p.physics;
   d.sleeping=Math.max(0,p.countPBD-p.grouped);d.support=d.sleeping;
   d.flight=d.flowing=d.compressed=0;
   const index=sim.p2.world.sand;
   d.kernel=!index?.active?'покой':index.driver===index.field?'Sand 3.0.1 · '+index.driver.kernel.status:index.dense?index.batch.kernel.status:'JS · разреженный';
   for(let i=0;index&&p.grouped&&i<index.awakeCount;i++){
    const a=sim.p2.grains.objects[index.awake[i]-1];
    if(!a||a.rest)continue;
    const mode=index.q.mode[index.awake[i]];
    if(mode===3)d.compressed++;else if(mode===2)d.flowing++;else d.flight++;
    if(a.vx*a.vx+a.vy*a.vy>1e-6)d.moving++;
    if(a.support||(q.seat?.[i]&4))d.support++;

   }
  }
  p.work=Math.max(0,performance.now()-p.begin-(p.yieldMs||0)-p.wait);
  p.ui=Math.max(0,p.work-p.draw-p.physics);
  if(p.cpu)p.cpu.ui+=p.ui;
  p.physics=Math.max(0,p.physics-p.water-p.grains-p.pbd);
  this.pending=p
 }
 inspect(e){
  const box=this.canvas.getBoundingClientRect(),data=this.snapshot;
  const i=Math.round((e.clientX-box.left)/box.width*(this.limit-1))-(this.limit-data.length);
  const cursor=Math.max(0,Math.min(data.length-1,i));
  this.plot(data,cursor);this.readout(data[cursor])
 }
 sandReadout(p){
  const d=p.sand,out=$('sandNumbers');
  if(!d){out.textContent='Выберите кадр с детализацией';return}
  const percent=n=>n?(100*p.pbd/n).toFixed(1)+'%':'—';
  const ms=v=>v.toFixed(2).replace('.',',');
  const line=(k,v)=>k.padEnd(16)+(d.steps?ms(v/d.steps):'—').padStart(6)+ms(v).padStart(8);
  const rest=Math.max(0,d.solve-d.flow-d.bodies-d.pairs-d.wake-d.find-d.wall-d.predict-d.commit-d.supportMs);
  out.textContent=[
   'Шаги '+d.steps+' · подшаги '+d.cycles+' · проходы '+d.passes,
   'Активны '+p.grouped+' · сон '+d.sleeping+' · пробуждения '+d.wakes,
   'Полёт '+d.flight+' · осыпание '+d.flowing+' · под нагрузкой '+d.compressed,
   'Проходы Relax '+d.relax,
   'Песок · '+d.kernel,
   'мс                 шаг    кадр',
   line('Индекс, прогноз',d.predict),line('Поиск соседей',d.find),
   line('Решение и итог',d.pairs),line('Коррекция Relax',d.flow),
   line('Прочее',rest),
   line('Всего сыпучие',p.pbd),
   'Доля симуляции '+percent(d.sim)+' · кадра '+percent(p.interval),
   'Отрисовка слоя  '+ms(d.layer)+' мс/кадр',
   'Всего '+p.countPBD+' · движутся '+d.moving,
   'С опорой '+d.support+' · спят '+d.sleeping,
   'В работе за кадр '+d.work,
   line('Зола вне PBD',d.birth),
   'Создано частиц золы '+d.created,
   sandPaths(d.batch,d.sparse,d.gravity),
   'Связи влаги '+d.bridges+' · опоры '+d.bearings,
   'Пар частиц '+d.pairCount,

   'Реакции тел '+d.probes,
   'CCD частиц '+d.reused
  ].join('\n')
 }
 readout(p){
  if(this.sandDetail.open)this.sandReadout(p);
  const ms=v=>v.toFixed(1).replace('.',',');
  $('fpsValue').textContent=p.fps;$('frameMs').textContent=ms(p.interval);
  this.gpu.readout(p);
  $('workMs').textContent=ms(p.work);
  $('countBodies').textContent=p.bodies;$('countDrops').textContent=p.drops;
  $('countSand').textContent=p.countSand;$('countPBD').textContent=p.countPBD;
  $('meterPacking').hidden=$('meterCore').hidden=!p.countPBD;
  if(p.countPBD){
   const percent=v=>v==null?'—':Math.round(100*v)+'%';
   $('groupedGrains').textContent=p.grouped;
   $('sandGroups').textContent=p.groups;
   $('peakPacking').textContent=percent(p.packing);
   $('facePacking').textContent=percent(p.facePacking);
   $('peakPacking').classList.toggle('over',Math.round(100*p.packing)>100)
  }
  this.keys.forEach((k,i)=>this.outputs[i].textContent=ms(p[k]))
 }
 plot(data,cursor){
  const c=this.canvas.getContext('2d'),n=data.length;
  const w=this.canvas.width/2,h=this.canvas.height/2;
  c.setTransform(2,0,0,2,0,0);c.clearRect(0,0,w,h);
  const budget=1000/60;
  let top=budget*1.45;
  for(const p of data)top=Math.max(top,p.work*1.08,p.interval*1.08);
  const x=i=>w*(i+this.limit-n)/(this.limit-1),y=ms=>h-(h-4)*ms/top;
  // Paint accumulated height back to front so every band is the
  // exclusive cost of one category, including multiple ticks per frame.
  const sums=new Float64Array(n);
  for(let i=0;i<n;i++)sums[i]=data[i].work;
  for(let j=this.keys.length-1;j>=0;j--){
   c.beginPath();c.moveTo(x(0),h);
   for(let i=0;i<n;i++){
    c.lineTo(x(i),y(sums[i]));sums[i]-=data[i][this.keys[j]]
   }
   c.lineTo(w,h);c.fillStyle=this.colors[j];c.fill()
  }
  c.beginPath();c.moveTo(0,y(budget));c.lineTo(w,y(budget));
  c.strokeStyle='#8c756a99';c.lineWidth=1;c.setLineDash([3,3]);c.stroke();c.setLineDash([]);
  c.beginPath();
  for(let i=0;i<n;i++)c.lineTo(x(i),y(data[i].interval));
  c.lineWidth=1.5;c.lineJoin='round';c.strokeStyle='#453a35';c.stroke();
  c.font='800 10px Nunito, sans-serif';c.fillStyle='#fffdf9eb';c.fillRect(0,y(budget)-12,45,13);
  c.fillStyle='#786357';c.fillText('16,7 мс',5,y(budget)-2);
  if(cursor!==null){
   const u=x(cursor);
   c.beginPath();c.moveTo(u,0);c.lineTo(u,h);c.strokeStyle='#b23132';c.stroke();
   c.beginPath();c.arc(u,y(data[cursor].interval),3,0,2*Math.PI);c.fillStyle='#b23132';c.fill()
  }
 }
}


// Shares are weighted by particles visited over all admitted physical ticks.
function sandPaths(batch,sparse,gravity){
 const total=batch+sparse+gravity;
 if(!total)return 'Batch · нет активных расчётов';
 const pct=n=>(100*n/total).toFixed(1)+'%';
 return 'Batch '+pct(batch)+' · резерв '+pct(sparse+gravity)+
  (sparse?' · малая активность '+pct(sparse):'')+
  (gravity?' · гравитация '+pct(gravity):'')
}
