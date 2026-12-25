'use strict';
// A single price list drives the shop, the shelf and the wallet.
// A purchase is a permanent right to place a type, never a charge per object.
const prices=[
 {cube:0,wood:0,rubber:0,glass:0,fire:0,water:0,
  ice:5,brick:5,stone:5,powder:5,sponge:5,honey:5,plastic:5,
  iron:10,sand:10,acid:10,bomb:10},
 {nail:0,wind:0,balloon:5,rope:5,bubble:5,spring:10,magnet:10,motor:10,
  slime:10,jelly:10,ferro:10,attract:10,repel:10,vortex:10,gravity:15,portal:20,hole:25}
];
const collections=prices.map(p=>Object.keys(p)),paid=new Set();
const starter=20,gate=6,bonus=20,riddlePrice=5;
const section=k=>Object.hasOwn(prices[1],k)?1:0;
const productName=k=>k==='gravity'?'Гравитация':materials[k];
const riddles={
 fire:'Один костёр легко потушить. А если зажечь сразу три?',
 vandal:'Кирпичу нужна прямая дорожка из хрупких мишеней.',
 restless:'Пол и потолок тоже считаются стенами. Бросьте по диагонали.',
 snowman:'Пусть над костром повиснет что-то, что боится тепла.',
 cycle:'Раскалите россыпь, дождитесь остывания и проверьте результат на прочность.',
 cooling:'Сначала доведите металл до красного свечения. Потом резко смените температуру.',
 fifty:'Пять — это только начало. Попробуйте добавить к числу ноль.',
 oppenheimer:'Дайте одной бомбе фору. Остальные десять дождутся её сигнала.',
 smith:'Куйте, пока горячо. Закалка завершит работу.',
 firebreak:'Нарисуйте на доске полосу, которую огонь не сможет пройти.',
 telephone:'У пламени и дерева могут быть разные концы одного проводника тепла.',
 motor:'Загляните в список целей магнита. Что умеет отталкивать обратно?',
 bonds:'Одному липкому центру хватит пяти соседей.',
 omnom:'Три блюда в одном прозрачном животе. Меню должно быть разнообразным.',
 trojan:'Внутри угощения что-то тикает.',
 rocket:'Расстояние от пола до потолка можно преодолеть на энергии взрыва.',
 houston:'Поднимите заряд поближе к потолку. Рядом должна оказаться хрупкая цель.',
 space:'Уберите вес у полена и посмотрите, что останется от костра.',
 endless:'Совместите выход и вход по вертикали. Дайте предмету пройти круг десять раз.',
 archimedes:'Нужны точка опоры, длинное плечо и груз, который ударит по другому концу.',
 orbital:'Цельтесь мимо центра притяжения. Одного полного витка достаточно.'
};
// Old saves use "1" for ownership. A delivery timestamp in the same slot
// commits the charge and the parcel together. Opening converts it to "1".
const parcels=new Map(),opening=new Set(),deliveryDelay=3000;
let sandboxMode=false,tray=[],clockId;
function available(k){
 if(sandboxMode)return k==='gravity'||Object.hasOwn(materials,k);
 if(k==='coal')return !!sim.space;
 const i=section(k);
 return (!i||gravityBook)&&(prices[i][k]===0||paid.has(k)&&!parcels.has(k))
}
function readPurchases(){
 for(const table of prices)for(const k of Object.keys(table)){
  if(!table[k]||sandboxMode)continue;
  const stamp=Number(read('owned.'+k));
  if(stamp>0)paid.add(k);
  if(stamp>1)parcels.set(k,stamp);
  else if(stamp===1)parcels.delete(k)
 }
 gravityBook=sandboxMode||revealed(0).length>=gate;
 $('gravity').hidden=!available('gravity');
 $('force').disabled=$('dial').disabled=$('gravity').hidden
}
function trayKey(){return sandboxMode?'freeShelf':'shelf'}
function saveTray(){remember(trayKey(),JSON.stringify(tray))}
function loadTray(){
 let list;
 try{list=JSON.parse(read(trayKey()))}catch{}
 if(!Array.isArray(list))list=Object.keys(materials).filter(available);
 tray=[...new Set(list.filter(k=>Object.hasOwn(materials,k)&&available(k)||parcels.has(k)))];
 for(const k of parcels.keys())if(!tray.includes(k))tray.push(k)
}
function shelfItems(i){
 return tray.filter(k=>i===-1||groups[i][2].includes(k))
}
function showItems(k){
 category=-1;
 page=Math.floor(Math.max(0,tray.indexOf(k))/pageSize(tray.length));shelf();syncTools()
}
function adjustTray(k){
 if(!available(k)||k==='gravity')return;
 if(tray.includes(k)){
  tray=tray.filter(x=>x!==k);if(tool===k){editor='pointer';choose(null)}
 }else tray.push(k);
 saveTray();showItems(k);previewBook(catalogPage,k)
}
function giftItems(kinds){
 for(const k of kinds)if(!tray.includes(k))tray.push(k);
 saveTray()
}
function settings(){
 $('modeText').textContent=sandboxMode?
 'Сейчас открыты все предметы. Вернитесь в основную игру, чтобы продолжить с сохранённым балансом и покупками. При переходе поле очистится.':
 'В песочнице сразу доступны все предметы и гравитация. У неё своя полка. Монеты и достижения основной игры не изменятся. При переходе поле очистится.';
 $('switchMode').textContent=sandboxMode?'Вернуться в основную игру':'Включить песочницу';
 $('resetPanel').hidden=true;$('askReset').hidden=false;
 $('options').showModal()
}
function resetProgress(){
 if(!$('options').open||$('resetPanel').hidden)return;
 try{
  // Restrict resetting to this game's own keys, including legacy hints.
  const keys=['rubberTotal','experiment','shelf','freeShelf','gravityBook','sandbox'];
  for(const k of collections.flat())keys.push('owned.'+k);
  for(const [id,a] of Object.entries(awards)){
   localStorage.removeItem(a.key);
   keys.push('hint.'+id,'hint.'+id+'.riddle',...a.items.map((_,j)=>'hint.'+id+'.'+j))
  }
  for(const key of keys)localStorage.removeItem('kubiki-lab.'+key);
  remember('resetAt',Date.now());window.location.reload()
 }catch{$('modeText').textContent='Браузер не разрешил сбросить сохранение.'}
}
function switchMode(){
 const v=sandboxMode?'0':'1';remember('sandbox',v);
 if(read('sandbox')===v)window.location.reload();
 else $('modeText').textContent='Разрешите сохранение данных в браузере для смены режима.'
}
function funds(){
 if(sandboxMode)return 0;
 let sum=starter+(gravityBook?bonus:0)+labTask.income;
 for(const k of paid)sum-=prices[section(k)][k];
 for(const [id,a] of Object.entries(awards)){
  if(sim[a.flag])sum+=a.coins;
  if(found.has(id+'.riddle'))sum-=riddlePrice;
  a.items.forEach((_,j)=>{if(found.has(id+'.'+j))sum-=price})
 }
 return Math.max(sum,0)
}

// Repeatable experiments always have a route using only the free shelf.
// Only one task is active. Its progress and payout are persisted together.
const experiments=[
 ['glass','Разбейте три стекла',3,3],
 ['wood','Подожгите пять деревяшек',5,3],
 ['draw','Используйте карандаш, прямоугольник и овал',3,2],
 ['ceiling','Подбросьте предмет до потолка',1,2],
 ['ice','Растопите пять кусочков льда',5,3],
 ['sponge','Полностью пропитайте губку водой',1,5]
];
let labTask={index:0,active:false,n:0,seen:[],income:0};
function loadTask(){
 try{
  const v=JSON.parse(read('experiment'));
  if(v&&experiments[v.index]&&Number.isSafeInteger(v.income)&&v.income>=labTask.income&&Array.isArray(v.seen))labTask=v
 }catch{}
 sim.experiment=labTask.active?experiment:null
}
function saveTask(){
 remember('experiment',JSON.stringify(labTask));
 sim.experiment=labTask.active?experiment:null
}
function nextTask(){
 do{labTask.index=(labTask.index+1)%experiments.length}
 while(['ice','sponge'].includes(experiments[labTask.index][0])&&!available(experiments[labTask.index][0]));
 labTask.n=0;labTask.seen=[];labTask.active=false;saveTask()
}
function experiment(event,toolName){
 const t=labTask,[key,name,goal,coins]=experiments[t.index];
 if(!t.active||event!==key)return;
 if(key==='draw'){
  if(t.seen.includes(toolName))return;
  t.seen.push(toolName)
 }
 if(++t.n<goal){saveTask();toast(name+' · '+t.n+'/'+goal,1200);return}
 t.income+=coins;nextTask();updateAward();
 toast('Опыт завершён!  +'+coins+' мон.',2200)
}
function showTask(){
 const [,name,goal,coins]=experiments[labTask.index];
 $('taskName').textContent=name+'  ·  '+labTask.n+'/'+goal;
 $('taskReward').textContent='Опыт  +'+coins+' мон.';
 $('startTask').textContent=labTask.active?'Продолжить':'Начать';
 $('skipTask').title=labTask.active?'Сменить опыт и сбросить его прогресс':'Другой опыт'
}
function productIcon(k){
 if(k==='gravity'){
  const arrow=document.createElement('span');arrow.className='orbitIcon';arrow.textContent='↓';return arrow
 }
 const c=document.createElement('canvas');c.width=c.height=128;
 c.setAttribute('aria-hidden','true');Art.badge(c,k);return c
}
let catalogPage=0,picked=null;
function selectProduct(k,scroll=false){
 picked=k;
 const locked=catalogPage===1&&!gravityBook,own=available(k);
 const cost=prices[catalogPage][k],missing=cost-funds();
 for(const el of $('samples').children){
  el.setAttribute('aria-pressed',el.dataset.kind===k);
  if(scroll&&el.dataset.kind===k)el.scrollIntoView?.({block:'nearest'})
 }
 $('chosenName').textContent=productName(k);
 $('chosenNote').textContent=locked?'В каталоге «Гравитация»':k==='gravity'?'Сила и направление в левом верхнем углу.':
   notes[k]||({ice:'Тает от тепла и превращается в воду.',brick:'Разбивает стекло и раскалывается от сильных ударов.',
   sponge:'Впитывает воду. Сдавите ударом или высушите огнём.',powder:'Вспыхивает от искры, боится воды.',iron:'Гнётся при нагреве и передаёт тепло.',
   bomb:'Взрывается по таймеру или от соседнего взрыва.',spring:'Подбрасывает предметы при ударе.',magnet:'Притягивает выбранные материалы.',
   balloon:'Привяжите к предмету, чтобы поднять его в воздух.',nail:'Закрепляет предмет в точке удара.',slime:'Склеивает предметы при касании.',
   wind:'Ведите по полю, чтобы задать направление.',glass:'Рассыпается от сильного удара.'})[k]||'Можно использовать без ограничений.';
 const b=$('buyProduct');
 const pending=parcels.has(k),gift=k==='coal'&&!own;
 b.disabled=locked||gift||(!own&&!pending&&missing>0);
 if(gift)$('chosenNote').textContent='Награда за «В космосе нет кислорода».';
 if(pending)$('chosenNote').textContent='Коробка ждёт на полке. Можно заказать ещё предметы.';
 b.textContent=locked?'Закрыто':gift?'За достижение':pending?'К посылке':own?
   k==='gravity'?'К регулятору':tray.includes(k)?'Убрать с полки':'+ На полку':
   missing>0?'Не хватает '+missing+' мон.':'Купить за '+cost+' мон.';
 b.setAttribute('aria-label',productName(k)+' · '+b.textContent)
}
function previewBook(index,focus){
 catalogPage=index;shop.dataset.page=index;
 const samples=$('samples'),locked=index===1&&!gravityBook,previous=focus?samples.scrollTop:0;
 samples.replaceChildren();
 $('funds').textContent=sandboxMode?'∞':funds();
 for(let i=0;i<2;i++)$('book'+i).setAttribute('aria-expanded',i===index);
 const n=revealed(0).length;
 $('serial').textContent='КАТАЛОГ  /  0'+(index+1);
 $('catalogName').textContent=volumes[index].name;
 $('shopNote').textContent=sandboxMode?'Все предметы открыты. Соберите свою полку.':gravityBook?
  'Добавляйте предметы на полку в нужном порядке.':'«Гравитация» и +20 мон. за достижения «Открытия» · '+n+'/6';
 $('readVolume').hidden=sandboxMode;
 $('readVolume').textContent=locked?'К первой книге':'Достижения';
 $('readVolume').onclick=()=>{shop.close();openVolume(locked?0:index)};
 $('task').hidden=sandboxMode;
 $('toShelf').textContent=parcels.size?'К посылкам · '+parcels.size:'К полке';
 const list=index===1?[...collections[1],'coal']:collections[0];
 for(const k of list){
  const item=document.createElement('button'),name=document.createElement('strong'),tag=document.createElement('small');
  const owned=available(k),cost=prices[index][k];
  item.dataset.kind=k;item.dataset.owned=owned;
  name.textContent=productName(k);
  tag.textContent=parcels.has(k)?'В коробке':owned?(k==='gravity'?'✓ Доступно':tray.includes(k)?'✓ На полке':'+ На полку'):
   k==='coal'?'★ Награда':cost?cost+' мон.':'Бесплатно';
  item.append(productIcon(k),name,tag);
  item.onclick=()=>selectProduct(k);
  samples.append(item)
 }
 const k=list.includes(focus)?focus:list.find(x=>!available(x)&&!paid.has(x)&&prices[index][x]<=funds())||list[0];
 showTask();selectProduct(k);samples.scrollTop=previous
}
function openShop(index=catalogPage,focus){
 end();dialog();mouse=null;
 for(const [i,kind] of ['wood','hole'].entries())Art.badge($('cover'+i),kind);
 previewBook(index,focus);shop.showModal();
 if(focus)selectProduct(focus,true)
}
function goToShelf(k){
 shop.close();showItems(k||parcels.keys().next().value);
 if(k==='gravity'){
  $('dial').focus();toast('Поверните стрелку или нажмите на число для изменения гравитации.',3200)
 }
}
function buyProduct(){
 if(!shop.open||!picked)return;
 const k=picked,cost=prices[catalogPage][k];
 if(parcels.has(k)||k==='gravity'&&available(k)){goToShelf(k);return}
 if(available(k)){adjustTray(k);return}
 restoreAwards();
 if(!cost||paid.has(k)||catalogPage===1&&!gravityBook||funds()<cost){
  previewBook(catalogPage,k);return
 }
 const deadline=Date.now()+deliveryDelay;
 paid.add(k);parcels.set(k,deadline);remember('owned.'+k,deadline);
 giftItems([k]);updateAward();showItems(k);previewBook(catalogPage,k)
}
function parcelSlot(k){
 const b=document.createElement('button');b.dataset.parcel=k;b.className='parcelSlot';
 const box=document.createElement('i');box.className='box';
 for(const part of ['lidL','lidR','stamp']){
  const face=document.createElement('i');face.className=part;box.append(face)
 }
 const prize=productIcon(k);prize.className=k==='gravity'?'orbitIcon prize':'prize';
 const text=document.createElement('span');text.className='countdown';
 b.append(box,prize,text);
 b.onclick=()=>unpack([k]);b.title=productName(k);
 return b
}
function tickDeliveries(){
 clearTimeout(clockId);
 const now=Date.now();
 for(const b of $('shelf').children){
  const k=b.dataset.parcel;if(!k)continue;
  const seconds=Math.max(0,Math.ceil((parcels.get(k)-now)/1000));
  b.disabled=seconds>0||opening.has(k);
  b.dataset.state=opening.has(k)?'opening':seconds?'waiting':'ready';
  const label=opening.has(k)?productName(k):seconds?seconds+' с':'Открыть';
  b.children[2].textContent=label;b.setAttribute('aria-label',productName(k)+' · '+label)
 }
 const ready=[...parcels].filter(([k,at])=>at<=now&&!opening.has(k)).length;
 $('openAll').hidden=ready<2;$('openAll').textContent='Открыть все · '+ready;
 if([...parcels.values()].some(t=>t>now))clockId=setTimeout(tickDeliveries,180)
}
function unpack(kinds){
 const batch=kinds.filter(k=>parcels.has(k)&&!opening.has(k)&&parcels.get(k)<=Date.now());
 if(!batch.length)return;
 for(const k of batch)opening.add(k);
 tickDeliveries();
 setTimeout(()=>finishUnpacking(batch),window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?0:720)
}
function finishUnpacking(batch){
 for(const k of batch){
  opening.delete(k);parcels.delete(k);remember('owned.'+k,1);
  if(k==='gravity')tray=tray.filter(x=>x!==k)
 }
 saveTray();readPurchases();shelf();syncTools();
 if(shop.open)previewBook(catalogPage,picked);
 if(batch.includes('gravity'))toast('Гравитация открыта. Управление в левом верхнем углу.',3400);
 else if(batch.length>1)toast('Распаковано предметов · '+batch.length,1700)
}
function connectShop(){
 sandboxMode=read('sandbox')==='1';
 $('wallet').title=sandboxMode?'Песочница':'Монеты';
 $('ribbons').hidden=sandboxMode;
 $('settings').textContent=sandboxMode?'Песочница · Режимы':'Режим игры';
 $('settings').onclick=settings;
 $('cancelOptions').onclick=()=>$('options').close();
 $('switchMode').onclick=switchMode;
 $('askReset').onclick=()=>{$('resetPanel').hidden=false;$('askReset').hidden=true;$('keepSave').focus()};
 $('keepSave').onclick=()=>{$('resetPanel').hidden=true;$('askReset').hidden=false};
 $('resetSave').onclick=resetProgress;
 $('toShelf').onclick=()=>goToShelf();
 $('openAll').onclick=()=>unpack([...parcels.keys()]);
 $('catalogs').onclick=()=>openShop();
 for(const i of [0,1])$('book'+i).onclick=()=>previewBook(i);
 $('buyProduct').onclick=buyProduct;
 $('skipTask').onclick=()=>{nextTask();showTask()};
 $('startTask').onclick=()=>{
  labTask.active=true;saveTask();shop.close();toast(experiments[labTask.index][1],3200)
 }
}
