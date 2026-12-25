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
function available(k){
 if(k==='coal')return !!sim.space;
 const i=section(k);
 return (!i||gravityBook)&&(prices[i][k]===0||paid.has(k))
}
function readPurchases(){
 for(const table of prices)for(const k of Object.keys(table))
  if(table[k]&&read('owned.'+k)==='1')paid.add(k);
 gravityBook=revealed(0).length>=gate;
 $('gravity').hidden=!available('gravity');
 $('force').disabled=$('dial').disabled=$('gravity').hidden
}
function funds(){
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
 b.disabled=locked||(!own&&missing>0);
 b.textContent=locked?'Закрыто':own?'Выбрать':missing>0?'Не хватает '+missing+' мон.':'Купить за '+cost+' мон.';
 b.setAttribute('aria-label',productName(k)+' · '+b.textContent)
}
function previewBook(index,focus){
 catalogPage=index;
 const samples=$('samples'),locked=index===1&&!gravityBook;
 samples.replaceChildren();
 $('funds').textContent=funds();
 for(let i=0;i<2;i++)$('book'+i).setAttribute('aria-expanded',i===index);
 const n=revealed(0).length;
 $('gateLabel').textContent=gravityBook?'Открыто':'★ '+n+' / '+gate;
 $('shopNote').textContent=gravityBook?'Покупка навсегда. Размещайте сколько угодно.':
  'Гравитация и +20 мон. за 6 достижений «Открытия» · '+n+'/6';
 $('readVolume').textContent=locked?'К первой книге':'Достижения';
 $('readVolume').onclick=()=>{shop.close();openVolume(locked?0:index)};
 const list=collections[index];
 for(const k of list){
  const item=document.createElement('button'),name=document.createElement('strong'),tag=document.createElement('small');
  const owned=available(k),cost=prices[index][k];
  item.dataset.kind=k;item.dataset.owned=owned;
  name.textContent=productName(k);tag.textContent=owned?(k==='gravity'?'✓ Доступно':'✓ На полке'):cost?cost+' мон.':'Бесплатно';
  item.append(productIcon(k),name,tag);
  item.onclick=()=>selectProduct(k);
  samples.append(item)
 }
 const k=list.includes(focus)?focus:list.find(x=>!available(x)&&prices[index][x]<=funds())||list.find(x=>!available(x))||list[0];
 showTask();selectProduct(k);
 samples.scrollTop=0
}
function openShop(index=catalogPage,focus){
 end();dialog();mouse=null;
 for(const [i,kind] of ['wood','hole','cube'].entries())Art.badge($('cover'+i),kind);
 previewBook(index,focus);shop.showModal();
 if(focus)selectProduct(focus,true)
}
function equip(k){
 editor='pointer';category=-1;
 if(k==='gravity'){
  choose(null);shelf();$('dial').focus();
  toast('Поверните стрелку или нажмите на число для изменения гравитации.',3600);return
 }
 const list=Object.keys(materials).filter(available);
 page=Math.floor(list.indexOf(k)/pageSize(list.length));
 choose(k);shelf();syncTools()
}
function buyProduct(){
 if(!shop.open||!picked||parcel.open)return;
 const k=picked,cost=prices[catalogPage][k];
 if(available(k)){shop.close();equip(k);return}
 restoreAwards();
 if(!cost||available(k)||catalogPage===1&&!gravityBook||funds()<cost){
  previewBook(catalogPage,k);return
 }
 paid.add(k);remember('owned.'+k,1);readPurchases();
 updateAward();shop.close();deliver(k)
}
let delivery=null,parcelTimer;
function deliver(k){
 delivery=k;choose(null);category=-1;page=0;shelf();
 $('prize').replaceChildren(productIcon(k));
 $('parcelText').textContent='Нажмите на коробку';
 $('unbox').setAttribute('aria-label','Распаковать · '+productName(k));
 parcel.dataset.opened='false';
 parcel.showModal();alignParcel()
}
function alignParcel(){
 const r=$('shelf').getBoundingClientRect();
 parcel.style.setProperty('--seat',Math.max(0,window.innerHeight-r.top-r.height*.55)+'px');
 parcel.style.setProperty('--center',r.left+r.width/2+'px')
}
function unpack(){
 if(!delivery)return;
 if(parcel.dataset.opened==='true'){parcel.close();return}
 parcel.dataset.opened='true';
 $('parcelText').textContent=productName(delivery);
 $('unbox').setAttribute('aria-label','Продолжить');
 parcelTimer=setTimeout(()=>parcel.close(),window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?500:1450)
}
function connectShop(){
 $('catalogs').onclick=()=>openShop();
 for(const i of [0,1])$('book'+i).onclick=()=>previewBook(i);
 $('buyProduct').onclick=buyProduct;
 $('skipTask').onclick=()=>{nextTask();showTask()};
 $('startTask').onclick=()=>{
  labTask.active=true;saveTask();shop.close();toast(experiments[labTask.index][1],3200)
 };
 $('unbox').onclick=unpack;
 window.addEventListener('resize',()=>{if(parcel.open)alignParcel()});
 parcel.onclose=()=>{
  clearTimeout(parcelTimer);last=performance.now();acc=0;
  const k=delivery;delivery=null;if(k)equip(k)
 }
}
