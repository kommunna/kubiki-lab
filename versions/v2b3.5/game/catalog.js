
'use strict';
// A single price list drives the shop, the shelf and the wallet.
// A purchase is a permanent right to place a type, never a charge per object.
const prices=[
 {cube:0,wood:0,rubber:0,glass:0,fire:0,water:0,
  ice:5,brick:5,stone:5,powder:5,sponge:5,honey:5,plastic:5,
  iron:10,sand:0,acid:10,bomb:10},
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
const parcels=new Map(),opening=new Map(),deliveryDelay=1000;
let sandboxMode=false,tray=[],clockId;
function ownedItem(k){
 if(sandboxMode)return k==='gravity'||Object.hasOwn(materials,k);
 if(k==='coal')return !!sim.space;
 const i=section(k);
 return (!i||gravityBook)&&(prices[i][k]===0||paid.has(k))
}
function available(k){return ownedItem(k)&&!parcels.has(k)}
function readPurchases(){
 for(const table of prices)for(const k of Object.keys(table)){
  if(!table[k]||sandboxMode)continue;
  const stamp=Number(read('owned.'+k));
  if(stamp>0)paid.add(k);
  if(stamp>1)parcels.set(k,stamp);
 }
 gravityBook=sandboxMode||revealed(0).length>=gate;
 syncGravityAccess()
}
function syncGravityAccess(){
 $('gravity').hidden=!available('gravity');
 $('force').disabled=$('dial').disabled=$('gravity').hidden
}
function trayKey(){return sandboxMode?'freeShelf':'shelf'}
// A return delivery belongs to a shelf, never to the ownership ledger.
// Plain strings remain compatible with shelves saved before deliveries.
function saveTray(){
 remember(trayKey(),JSON.stringify(tray.map(k=>parcels.has(k)?{k,at:parcels.get(k)}:k)))
}
function loadTray(){
 let list;
 try{list=JSON.parse(read(trayKey()))}catch{}
 const pending=new Map();
 tray=[];
 if(Array.isArray(list))for(const entry of list){
  const id=typeof entry==='string'?entry:entry?.k,k=id==='sand2'?'sand':id;
  if(!ownedItem(k)||tray.includes(k))continue;
  if(Number.isFinite(entry?.at)&&entry.at>1)pending.set(k,entry.at);
  if(k!=='gravity'||pending.has(k))tray.push(k)
 }
 // Recover a paid delivery even if the tab closed before the shelf was written.
 if(!sandboxMode)for(const k of paid){
  const stamp=Number(read('owned.'+k));
  if(stamp>1){pending.set(k,stamp);if(!tray.includes(k))tray.push(k)}
 }
 parcels.clear();for(const [k,stamp] of pending)parcels.set(k,stamp);
 syncGravityAccess();
 if(tool&&(!tray.includes(tool)||parcels.has(tool))){editor='pointer';choose(null)}
}
function showItems(k){
 page=Math.floor(Math.max(0,tray.indexOf(k))/pageSize(tray.length));shelf();syncTools()
}
function adjustTray(k,at=tray.length){
 if(!available(k)||k==='gravity')return;
 if(tray.includes(k)){
  tray=tray.filter(x=>x!==k);if(tool===k){editor='pointer';choose(null)}
 }else{
  tray.splice(at,0,k);parcels.set(k,Date.now()+deliveryDelay)
 }
 saveTray();showItems(k);previewBook(catalogPage,k)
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
 ['draw','Нарисуйте шар, круг и линию',3,2],
 ['ceiling','Подбросьте предмет до потолка',1,2],
 ['ice','Растопите пять кусочков льда',5,3],
 ['sponge','Полностью пропитайте губку водой',1,5]
];
let labTask={index:0,active:false,n:0,seen:[],income:0};
function loadTask(){
 try{
  const v=JSON.parse(read('experiment'));
  if(v&&experiments[v.index]&&Number.isSafeInteger(v.income)&&v.income>=labTask.income&&Array.isArray(v.seen)){
   if(experiments[v.index][0]==='draw'){
    v.seen=v.seen.filter(k=>['ellipse','ring','line'].includes(k));v.n=v.seen.length
   }
   labTask=v
  }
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
  if(!['ellipse','ring','line'].includes(toolName)||t.seen.includes(toolName))return;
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
function productIcon(k,size=128){
 if(k==='gravity'){
  const arrow=document.createElement('span');arrow.className='orbitIcon';arrow.textContent='↓';return arrow
 }
 const c=document.createElement('canvas');c.width=c.height=size;
 c.setAttribute('aria-hidden','true');Art.badge(c,k);return c
}
const profiles={
 cube:'Простой цветной блок. Подбросьте его или нарисуйте из него фигуру и проверьте, как она падает.',
 wood:'Плавает на воде. Сухая древесина загорается от пламени или раскалённого железа. Мокрой нужно время, чтобы высохнуть.',
 rubber:'Хорошо отскакивает от пола и стен. Бросьте по диагонали и попробуйте поймать на обратном пути.',
 glass:'Не боится кислоты, но рассыпается от удара. Получается из расплавленного песка.',
 fire:'Удерживайте пламя в одной точке. Оно постепенно прогреет материал, растопит лёд или подожжёт дерево.',
 water:'Лейте струёй или по капле. Вода охлаждает железо, гасит огонь и помогает песку держать форму.',
 ice:'Плавает и тает от тепла. Капли с тающего края могут погасить огонь прямо под ним.',
 brick:'Разбивает стекло. При сильных ударах раскалывается на части, а мелкие осколки рассыпаются в пыль.',
 stone:'Тяжёлый камень тонет в воде. Несколько сильных ударов превратят его в горстку песка.',
 powder:'Насыпьте дорожку и поднесите огонь к одному краю. Если намочить порох, он не вспыхнет.',
 sponge:'Впитывает воду, набухает и тяжелеет. От сильного удара отдаёт воду, от огня высыхает.',
 iron:'Проведите огнём по одному краю. Тепло распространится по металлу, а горячий участок станет легче согнуть.',
 bomb:'Поставьте таймер перед запуском. Взрыв разбрасывает соседние предметы и может запустить цепную реакцию.',
 nail:'Один гвоздь даёт предмету вращаться вокруг точки крепления. Второй удержит его неподвижно.',
 balloon:'Привяжите к предмету, чтобы поднять его против силы тяжести. Для тяжёлого груза понадобится несколько шариков.',
 spring:'Подбрасывает всё, что на неё падает. Поменяйте угол, чтобы отправить предмет в сторону.',
 magnet:'Выберите материалы, которые он будет притягивать, и настройте радиус действия.',
 slime:'Прилипает к соседним предметам. Отрегулируйте прочность связи, чтобы собрать цепь.',
 wind:'Проведите по полю в нужном направлении. Удерживайте кнопку, чтобы ветер продолжал дуть.',
 coal:'Получается из дерева, если поджечь его в невесомости. Долго тлеет и рассыпается в золу.',
 gravity:'Поверните стрелку, чтобы задать направление притяжения. Нажмите на число и введите ноль для невесомости.'
};
// Keep the rendered portrait on its outgoing sheet. New turns start
// underneath earlier ones, so quick selections need not snap the top page shut.
const turningLeaves=new Set();
function stopLeaf(){
 for(const leaf of turningLeaves)leaf.remove();
 turningLeaves.clear()
}
function turnLeaf(){
 const face=$('coverArt');
 if(!shop.open||!face.cloneNode||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
 const leaf=face.cloneNode(true);
 leaf.removeAttribute('id');
 for(const el of leaf.querySelectorAll('[id]'))el.removeAttribute('id');
 leaf.inert=true;leaf.setAttribute('aria-hidden','true');
 const pic=face.querySelector('canvas');
 if(pic)leaf.querySelector('canvas').replaceWith(pic);
 leaf.classList.add('turningLeaf');
 const finish=e=>{
  if(e.target!==leaf||e.animationName!=='turnLeaf')return;
  turningLeaves.delete(leaf);leaf.remove()
 };
 leaf.onanimationend=leaf.onanimationcancel=finish;
 // Bound the layer count even for repeated keyboard activation.
 if(turningLeaves.size>=4){
  const first=turningLeaves.values().next().value;
  first.remove();turningLeaves.delete(first)
 }
 turningLeaves.add(leaf);
 face.after(leaf);
 leaf.scrollTop=face.scrollTop
}
function portrait(k){
 const visible=!!k;
 $('coverArt').dataset.view=visible?'item':'cover';
 $('coverArt').scrollTop=0;
 $('portrait').hidden=$('profile').hidden=!visible;
 if(!k)return;
 $('portrait').replaceChildren(productIcon(k,512));
 $('productTitle').textContent=productName(k);
 $('description').textContent=profiles[k]||notes[k]
}
let catalogPage=0,picked=null,lastCardTap=null;
function selectProduct(k,scroll=false){
 if(picked!==k)turnLeaf();
 picked=k;portrait(k);
 const locked=catalogPage===1&&!gravityBook,own=available(k);
 const cost=prices[catalogPage][k],missing=cost-funds();
 for(const el of $('samples').children){
  el.setAttribute('aria-pressed',el.dataset.kind===k);
  if(scroll&&el.dataset.kind===k)el.scrollIntoView?.({block:'nearest'})
 }
 const b=$('buyProduct'),price=$('priceTag');
 const pending=parcels.has(k),gift=k==='coal'&&!ownedItem(k);
 const sale=!locked&&!gift&&!own&&!pending;
 const action=locked?'Закрыто':gift?'За достижение':pending?'Показать коробку':sale?'Купить':
   k==='gravity'?'К регулятору':tray.includes(k)?'Убрать с полки':'На полку';
 b.hidden=false;b.disabled=locked||gift||(sale&&missing>0);
 $('actionText').textContent=action;
 price.hidden=!sale;price.textContent=sale?cost:'';
 b.setAttribute('aria-label',productName(k)+' · '+action+(sale?' за '+cost+' монет':''));
 b.title=locked?'Откройте второй каталог':gift?'Награда за «В космосе нет кислорода»':
  sale&&missing>0?'Не хватает '+missing+' мон.':pending?'Коробка уже на полке':'';
 if(b.title)b.setAttribute('aria-label',productName(k)+' · '+action+' · '+b.title);
}
function previewBook(index,focus){
 if(catalogPage!==index||!focus)stopLeaf();
 lastCardTap=null;
 catalogPage=index;shop.dataset.page=index;
 const samples=$('samples'),locked=index===1&&!gravityBook,previous=focus?samples.scrollTop:0;
 samples.replaceChildren();
 $('funds').textContent=sandboxMode?'∞':funds();
 for(let i=0;i<2;i++)$('book'+i).setAttribute('aria-expanded',i===index);
 const n=revealed(0).length;
 $('serial').textContent='КАТАЛОГ  /  0'+(index+1);
 $('catalogName').textContent=volumes[index].name;
 $('shelfHelp').textContent='Перетащите карточку или нажмите на неё дважды';
 $('shopNote').textContent=sandboxMode?'Все предметы открыты. Соберите свою полку.':gravityBook?
  'Перетаскивайте карточки на полку внизу.':'«Гравитация» и +20 мон. за достижения «Открытия» · '+n+'/6';
 $('readVolume').hidden=sandboxMode;
 $('readVolume').textContent=locked?'К первой книге':'Достижения';
 $('readVolume').onclick=()=>{shop.close();openVolume(locked?0:index)};
 $('experimentsMenu').hidden=sandboxMode;
 const list=index===1?[...collections[1],'coal']:collections[0];
 for(const k of list){
  const item=document.createElement('button'),name=document.createElement('strong');
  const owned=ownedItem(k),cost=prices[index][k];
  const state=owned?parcels.has(k)?'parcel':tray.includes(k)?'shelf':'owned':
   locked||!cost?'locked':'sale';
  item.dataset.kind=k;item.dataset.state=state;
  item.onpointerdown=e=>startShelfDrag(e,k,item,true);
  item.title=locked?'Каталог закрыт':state==='locked'?'За достижение':state==='parcel'?'В коробке':
   state==='sale'?'Двойной клик — купить за '+cost+' монет и добавить на полку':
   state==='shelf'?'На полке':k==='gravity'?'Доступно':'Перетащите на полку или нажмите дважды';
  name.textContent=productName(k);
  item.setAttribute('aria-label',name.textContent+' · '+item.title);
  item.append(productIcon(k),name);
  if(state==='sale'||state==='parcel'){
   const tag=document.createElement('small');
   tag.textContent=state==='sale'?cost:'Коробка';
   tag.setAttribute('aria-hidden','true');
   item.append(tag)
  }
  item.onclick=e=>{if(!e?.detail)selectProduct(k)};
  item.ondblclick=e=>{
   if(e.button===0&&lastCardTap?.source===item&&!lastCardTap.touch)addFromCard(k)
  };
  samples.append(item)
 }
 showTask();
 if(list.includes(focus))selectProduct(focus);
 else{
  picked=null;portrait(null);$('buyProduct').hidden=true;
 }
 samples.scrollTop=previous
}
function openShop(index=catalogPage,focus){
 clearMenu(false);
 end();dialog();mouse=null;
 const first=tray[page*perPage];
 previewBook(index,focus);
 moveDock('shelfBar');
 if(!shop.open)shop.showModal();
 showItems(focus&&tray.includes(focus)?focus:first);
 if(focus)selectProduct(focus,true)
}
function goToShelf(k){
 shop.close();showItems(k||parcels.keys().next().value);
 if(k==='gravity'){
  $('dial').focus();toast('Поверните стрелку или нажмите на число для изменения гравитации.',3200)
 }
}
// A card shortcut only adds. The explicit product button may also remove or open.
function addFromCard(k,at=tray.length){
 if(!shop.open||picked!==k||$('buyProduct').disabled||k==='gravity'&&available(k))return;
 if(tray.includes(k)||parcels.has(k)){showItems(k);return}
 buyProduct(at)
}
function buyProduct(at=tray.length){
 if(!shop.open||!picked)return;
 const k=picked,cost=prices[catalogPage][k];
 if(parcels.has(k)){showItems(k);unpack([k]);return}
 if(k==='gravity'&&available(k)){goToShelf(k);return}
 if(available(k)){adjustTray(k,at);return}
 restoreAwards();
 if(!cost||paid.has(k)||catalogPage===1&&!gravityBook||funds()<cost){
  previewBook(catalogPage,k);return
 }
 const deadline=Date.now()+deliveryDelay;
 paid.add(k);parcels.set(k,deadline);remember('owned.'+k,deadline);
 tray.splice(at,0,k);saveTray();updateAward();showItems(k);previewBook(catalogPage,k)
}
// The dock moves between the game and the catalog. If reparenting or
// paging restarts a CSS animation, resume it at the actual delivery age.
function parcelMotion(b,k){
 const now=Date.now(),arrival=parcels.get(k)-deliveryDelay;
 const age=Math.max(0,now-arrival);
 b.dataset.arriving=age<460;
 b.style.setProperty('--arrival-offset',-age+'ms');
 b.style.setProperty('--delivery-duration',deliveryDelay+'ms');
 const start=opening.get(k)?.start;
 b.style.setProperty('--unpack-offset',start==null?'0ms':Math.min(0,start-now)+'ms')
}
function moveDock(id){
 const holder=$(id),dock=$('dock');
 if(dock.parentNode===holder)return;
 holder.append(dock);
 for(const b of $('shelf').children)if(b.dataset.parcel)parcelMotion(b,b.dataset.parcel)
}
// All deliveries share the cube. The red stamp identifies the contents once ready.
const parcelMarks={
 cube:'M12 2 21 7 21 17 12 22 3 17 3 7Z M3 7 12 12 21 7 M12 12V22',
 wood:'M2 7Q8 8 12 5T22 4 M2 14C8 14 9 5 17 12 10 18 10 12 22 11 M2 20Q11 20 15 17T22 17',
 rubber:'M2 14Q7 0 12 12T22 10',glass:'M3 3H21V21H3Z M4 15 15 4 M11 20 20 11',
 fire:'M12 2Q14 5 13 10L18 7C26 23 3 27 4 14L8 9 9 12Z',
 water:'M12 2C10 6 4 11 4 15A8 7 0 0 0 20 15C20 11 15 6 12 2Z M8 14Q8 18 12 18',
 ice:'M12 2V22 M3 7 21 17 M3 17 21 7 M9 3 12 6 15 3 M9 21 12 18 15 21',
 brick:'M2 5H22V19H2Z M2 12H22 M12 5V12 M7 12V19 M17 12V19',
 stone:'M2 14 6 6 14 3 21 9 22 17 16 21 5 20Z M6 6 12 11 21 9 M12 11 9 20',
 powder:'M2 20 10 9 14 14 17 13 22 20Z M18 2V8 M15 5H21',
 sponge:'M3 7Q3 3 7 3H17Q21 3 21 7V17Q21 21 17 21H7Q3 21 3 17Z M8 8H9 M14 15H16 M8 16V17 M16 8V9',
 honey:'M2 12 7 4 17 4 22 12 17 20 7 20Z M7 12H17 M10 8H14',
 plastic:'M3 16Q5 6 13 5 21 5 21 14 19 21 8 20 2 20 3 16Z M8 14 15 10',
 iron:'M3 3H21V21H3Z M7 7H7.2 M17 17H17.2 M4 16 16 4 M10 20 20 10',
 sand:'M2 20Q7 18 12 9 17 18 22 20Z M7 8H7.1 M14 3H14.1 M18 9H18.1',
 acid:'M8 3H16 M10 4V10L3 20H21L14 10V4 M8 14H16',
 bomb:'M18 14A8 8 0 1 1 2 14 8 8 0 1 1 18 14 M12 6Q13 1 17 4 M20 2V6 M18 4H22',
 nail:'M3 21 13 7 17 11Z M11 3 21 13',wind:'M2 8H14C21 8 18 0 14 4 M2 12H19Q23 11 21 8 M2 16H13Q19 17 15 21',
 balloon:'M19 9A7 8 0 1 1 5 9 7 8 0 1 1 19 9 M12 17Q9 20 13 22',
 rope:'M4 20 16 8C22 0 8 0 8 8Q8 14 20 20 M3 14 8 19',
 bubble:'M22 12A10 10 0 1 1 2 12 10 10 0 1 1 22 12 M6 11Q7 6 12 6',
 spring:'M3 3H21L4 9H20L4 15H20L3 21H21',
 magnet:'M3 4H9V14A3 3 0 0 0 15 14V4H21V14A9 8 0 0 1 3 14Z M3 9H9 M15 9H21',
 motor:'M3 6H18V18H3Z M18 12H22 M7 14V10L10 13 13 10V14',
 slime:'M2 18Q6 16 6 10C7 1 17 2 18 11Q19 16 22 18Q12 23 2 18Z M10 10 11 9',
 jelly:'M4 18 6 8Q6 4 12 4T18 8L20 18Q12 23 4 18Z M10 9 9 14',
 ferro:'M2 19V8L7 13 10 3 13 12 18 5 18 14 22 10V19Z',
 attract:'M2 12H9L5 8 M9 12 5 16 M22 12H15L19 8 M15 12 19 16',
 repel:'M9 12H2L6 8 M2 12 6 16 M15 12H22L18 8 M22 12 18 16',
 vortex:'M13 12Q11 9 9 12C8 18 19 18 19 10C19 1 2 2 3 13Q4 22 16 21',
 gravity:'M12 2V17 M6 11 12 17 18 11 M3 21H21',
 portal:'M19 12A7 10 0 1 1 5 12 7 10 0 1 1 19 12 M2 12H14L10 8 M14 12 10 16',
 hole:'M22 12A10 8 0 1 1 2 12 10 8 0 1 1 22 12 M17 12A5 4 0 1 1 7 12 5 4 0 1 1 17 12',
 coal:'M2 15 5 5 15 2 22 10 18 21 6 21Z M4 12 10 9 14 14 11 20 M14 14 21 10'
};
const parcelIcon=path=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round"><path d="'+path+'"/></svg>';
const deliveryCube=parcelIcon(parcelMarks.cube);
function parcelBody(k='cube'){
 const box=document.createElement('i');box.className='box';
 box.setAttribute('aria-hidden','true');
 for(const part of ['lid','stamp','parcelTimer']){
  const face=document.createElement('i');face.className=part;
  if(part==='stamp')face.innerHTML=parcelIcon(parcelMarks[k]||parcelMarks.cube);
  if(part==='parcelTimer')face.innerHTML=deliveryCube+'<svg class="dial" viewBox="0 0 100 100" fill="none" stroke-width="7"><circle cx="50" cy="50" r="41"/><circle class="progress" cx="50" cy="50" r="41" pathLength="100" stroke-linecap="round"/></svg>';
  box.append(face)
 }
 const wrap=document.createElement('i');wrap.className='parcelBody';wrap.append(box);
 wrap.onanimationend=e=>{
  if(e.animationName==='readyBox'&&wrap.parentNode)delete wrap.parentNode.dataset.delivered;
  if(e.animationName==='nudgeBox'&&wrap.parentNode)delete wrap.parentNode.dataset.nudge
 };
 return wrap
}
// A single wake-up for the visible shelf. Recheck age, visibility and
// interaction at playback, since the dock can move or change pages.
let nudgeClock,nudgeDue=0,lastNudge;
function scheduleNudge(){
 clearTimeout(nudgeClock);
 const now=Date.now();
 let first=Infinity;
 for(const b of $('shelf').children)if(b.dataset.state==='ready')
  first=Math.min(first,parcels.get(b.dataset.parcel)+10000);
 if(first===Infinity){nudgeDue=0;return}
 if(!nudgeDue)nudgeDue=Math.max(now,first)+Math.random()*3500;
 nudgeClock=setTimeout(nudgeShelf,Math.max(first,nudgeDue)-now)
}
function nudgeShelf(){
 const now=Date.now(),slots=[...$('shelf').children];
 if(!document.hidden&&!gesture&&!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches&&
    !slots.some(b=>b.dataset.nudge||b.dataset.state==='opening')){
  let ready=slots.filter(b=>b.dataset.state==='ready'&&parcels.get(b.dataset.parcel)<=now-10000&&!b.matches?.(':hover,:focus-visible'));
  if(ready.length>1)ready=ready.filter(b=>b.dataset.parcel!==lastNudge);
  if(ready.length){
   const b=ready[Math.floor(Math.random()*ready.length)];
   b.dataset.nudge='true';lastNudge=b.dataset.parcel;
   setTimeout(()=>delete b.dataset.nudge,650)
  }
 }
 nudgeDue=now+12000+Math.random()*11000;
 scheduleNudge()
}
function parcelSlot(k){
 const b=document.createElement('button');b.dataset.parcel=k;b.className='parcelSlot';
 const prize=productIcon(k);prize.className=k==='gravity'?'orbitIcon prize':'prize';
 const text=document.createElement('span');
 b.append(parcelBody(k),prize,text);
 prize.onanimationend=e=>{
  if(e.animationName==='revealItem'&&b.dataset.state==='opening'&&b.isConnected)opening.get(k)?.finish()
 };
 parcelMotion(b,k);
 b.onpointerdown=e=>startShelfDrag(e,k,b,false);
 b.onclick=e=>{if(!e?.detail)unpack([k])};b.title=productName(k);
 return b
}
function tickDeliveries(){
 clearTimeout(clockId);
 const now=Date.now();
 for(const b of $('shelf').children){
  const k=b.dataset.parcel;if(!k)continue;
  const waiting=parcels.get(k)>now,started=opening.has(k);
  b.disabled=started;b.setAttribute('aria-disabled',waiting||started);
  if(b.dataset.state==='waiting'&&!waiting&&!started)b.dataset.delivered='true';
  if(started){delete b.dataset.delivered;delete b.dataset.nudge}
  b.dataset.state=started?'opening':waiting?'waiting':'ready';
  const label=started?productName(k):waiting?'':'Открыть';
  b.children[2].textContent=label;
  b.setAttribute('aria-label',productName(k)+' · '+(waiting?'Доставка':started?'Открывается':label))
 }
 scheduleNudge();
 // The ring fills in CSS. Wake only at the next actual deadline,
 // including for boxes off the current shelf page.
 let ready=0,next=Infinity;
 for(const [k,at] of parcels){
  if(at>now)next=Math.min(next,at);
  else if(!opening.has(k))ready++
 }
 $('openAll').hidden=ready<2;$('openAll').textContent='Открыть все · '+ready;
 if(next<Infinity)clockId=setTimeout(tickDeliveries,next-now)
}
function unpack(kinds){
 const batch=kinds.filter(k=>parcels.has(k)&&!opening.has(k)&&parcels.get(k)<=Date.now());
 if(!batch.length)return;
 const start=Date.now();
 const finish=()=>finishUnpacking(batch.filter(k=>opening.get(k)?.batch===batch));
 for(const k of batch)opening.set(k,{batch,start,finish});
 tickDeliveries();
 // Prefer the actual final frame. A hidden or paged-out shelf can miss it.
 setTimeout(finish,window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?0:950)
}
function finishUnpacking(batch){
 if(!batch.length)return;
 for(const k of batch){
  opening.delete(k);parcels.delete(k);
  if(!sandboxMode&&paid.has(k))remember('owned.'+k,1);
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
 const menu=$('experimentsMenu');
 shop.addEventListener('pointerdown',e=>{if(menu.open&&!menu.contains(e.target))menu.open=false});
 shop.addEventListener('cancel',e=>{if(menu.open){e.preventDefault();menu.open=false}});
 shop.addEventListener('close',()=>{menu.open=false;stopLeaf()});
 $('openAll').onclick=()=>unpack([...parcels.keys()]);
 $('catalogs').onclick=()=>openShop();
 for(const i of [0,1])$('book'+i).onclick=()=>previewBook(i);
 $('buyProduct').onclick=()=>buyProduct();
 $('skipTask').onclick=()=>{nextTask();showTask()};
 $('startTask').onclick=()=>{
  labTask.active=true;saveTask();shop.close();toast(experiments[labTask.index][1],3200)
 }
}

// The same dock moves into the modal so parcel timers, order and focus
// continue to refer to one shelf. Pointer capture also works on touch devices.
function focusSlot(k){
 if(parcels.has(k)){unpack([k]);return}
 if(shop.open){previewBook(k==='coal'?1:section(k),k);selectProduct(k,true)}
 else choose(k===tool&&!drawing(editor)?null:k)
}
function clearTray(){
 // Removing a paid parcel cancels the box, never the purchase. Clearing
 // opening invalidates old callbacks even if the same item is reordered.
 if(!sandboxMode)for(const k of parcels.keys())if(paid.has(k))remember('owned.'+k,1);
 opening.clear();parcels.clear();tray=[];page=0;saveTray();
 if(tool||drawing(editor))choose(null);
 syncGravityAccess();shelf();syncTools();refreshOptions(true);
 if(shop.open)previewBook(catalogPage,picked)
}
function removeSlot(k){
 if(!tray.includes(k)||opening.has(k)||k==='gravity')return;
 if(parcels.delete(k)&&!sandboxMode&&paid.has(k))remember('owned.'+k,1);
 tray.splice(tray.indexOf(k),1);
 if(tool===k||drawing(editor)&&ink===k){editor='pointer';choose(null)}
 saveTray();shelf();syncTools();
 if(shop.open)previewBook(catalogPage,picked)
}
function startShelfDrag(e,kind,source,card){
 if(e.button!==0||gesture||opening.has(kind))return;
 (card?source:$('dock')).setPointerCapture(e.pointerId);
 gesture={id:e.pointerId,mode:'shelf',kind,source,card,x:e.clientX,y:e.clientY,
  scroll:$('samples').scrollTop,at:e.timeStamp,over:false}
}
function shelfDrop(e){
 const over=document.elementFromPoint?.(e.clientX,e.clientY);
 if(over?.id==='openAll')return null;
 return over?.closest('#clear,#shelf button,#shelf,#shelfBar,#next,#prev')
}
function moveShelfDrag(g,e,p){
 const dx=e.clientX-g.x,dy=e.clientY-g.y,k=g.kind;
 if(!g.ghost&&!g.scrolling&&Math.abs(dx)+Math.abs(dy)<6)return;
 const samples=$('samples');
 // A quick vertical swipe scrolls a tall catalogue. Hold or drag sideways to lift.
 if(g.card&&!g.ghost&&e.pointerType==='touch'&&samples.scrollHeight>samples.clientHeight+1&&
    (g.scrolling||e.timeStamp-g.at<165&&Math.abs(dy)>Math.abs(dx)*1.5)){
  g.scrolling=true;samples.scrollTop=g.scroll-dy;return
 }
 const cost=prices[section(k)][k];
 if(!g.ghost){
  const ghost=g.ghost=document.createElement('div');
  ghost.className='dragIcon';ghost.setAttribute('aria-hidden','true');
  const label=document.createElement('span');
  ghost.append(productIcon(k),label);g.label=label;
  (shop.open?shop:$('stage')).append(ghost);
  g.source.classList.add('lifting');
  $('dock').classList.add('carrying');
  if(g.card)selectProduct(k)
 }
 const dst=shelfDrop(e);
 g.over=!shop.open&&inField(p)&&!dst&&!parcels.has(k);
 g.ghost.hidden=g.over;
 g.ghost.style.left=e.clientX+'px';g.ghost.style.top=e.clientY+'px';
 const locked=!ownedItem(k)&&(!cost||section(k)&&!gravityBook);
 g.label.textContent=dst===$('clear')?(g.card||k==='gravity'?'Отмена':'Убрать с полки'):
  locked?'Закрыто':!ownedItem(k)?(funds()>=cost?'Купить · '+cost+' мон.':'Не хватает '+(cost-funds())+' мон.'):
  k==='gravity'&&!parcels.has(k)?'Открыто':tray.includes(k)?'Переставить':'На полку';
 if(dst!==g.target){
  clearTimeout(g.turn);
  g.target?.classList.remove('slotOver');g.target=dst;
  if(!locked&&!(g.card&&dst===$('clear')))dst?.classList.add('slotOver');
  if((dst===$('prev')||dst===$('next'))&&!dst.disabled){
   const turn=()=>{
    if(gesture!==g||g.target!==dst||dst.disabled||dst.hidden)return;
    page+=dst===$('next')?1:-1;shelf();g.turn=setTimeout(turn,620)
   };
   g.turn=setTimeout(turn,430)
  }
 }
}
function finishShelfDrag(g,e){
 const k=g.kind,previous=lastCardTap;
 lastCardTap=null;
 clearTimeout(g.turn);
 if(g.ghost){
  g.ghost.remove();g.source.classList.remove('lifting');
  g.target?.classList.remove('slotOver');$('dock').classList.remove('carrying')
 }
 if(e?.type!=='pointerup'||g.scrolling||opening.has(k))return;
 if(!g.ghost){
  if(!g.card){focusSlot(k);return}
  selectProduct(k);
  // Mouse double-clicks follow the system setting. Touch can omit dblclick.
  if(e.pointerType==='touch'&&previous?.touch&&previous.source===g.source&&
     e.timeStamp-previous.at<=350&&Math.hypot(g.x-previous.x,g.y-previous.y)<=16){
   addFromCard(k)
  }else lastCardTap={source:g.source,touch:e.pointerType==='touch',at:e.timeStamp,x:g.x,y:g.y};
  return
 }
 const dst=shelfDrop(e);
 if(dst===$('clear')){if(!g.card)removeSlot(k);return}
 const target=dst?.dataset.kind||dst?.dataset.parcel;
 if(dst&&dst!==$('prev')&&dst!==$('next')){
  if(tray.includes(k)){
   if(target)moveItem(k,target);
   else if(tray.length)moveItem(k,tray[Math.min((page+1)*perPage,tray.length)-1]);
  }else if(g.card){
   addFromCard(k,target?tray.indexOf(target):Math.min((page+1)*perPage,tray.length))
  }
 }else if(!shop.open&&inField(point(e))&&!parcels.has(k)){
  if(k==='rope')choose('rope');else{compute148.invalidate();place(k,point(e));choose(null)}
 }
}

