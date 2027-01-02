
'use strict';
const $=id=>document.getElementById(id);
const world=$('world'),ctx=world.getContext('2d');
const solids={cube:'Кубик',wood:'Дерево',ice:'Лёд',iron:'Железо',rubber:'Резина',glass:'Стекло',brick:'Кирпич',sponge:'Губка',slime:'Слизь',powder:'Порох',coal:'Уголь',sand:'Песок',acid:'Кислота',honey:'Мёд',stone:'Камень',plastic:'Пластилин',ferro:'Феррожидкость',jelly:'Желе'};
const devices={magnet:'Магнит',spring:'Пружина',bomb:'Бомба',nail:'Гвоздь',balloon:'Шарик',rope:'Верёвка',motor:'Мотор',hole:'Чёрная дыра',portal:'Портал',bubble:'Пузырь'};
const forces={fire:'Огонь',wind:'Ветер',water:'Вода',vortex:'Вихрь',attract:'Притяжение',repel:'Толчок',};
const materials={cube:'Кубик',wood:'Дерево',ice:'Лёд',bomb:'Бомба',fire:'Огонь',water:'Вода',wind:'Ветер',...solids,...devices,...forces,};
const notes={
 rope:'Проведите от одного предмета к другому. При прочности 100% верёвка не рвётся.',
 motor:'Нажмите на предмет, чтобы включить или снять мотор. Закрепите ось гвоздём.',
 bubble:'Нажмите на предмет. Пузырь поднимет его и лопнет от сильного удара.',
 portal:'Установите два портала. Предметы и частицы сохраняют скорость при переходе.',
 hole:'Закручивает предметы и частицы со всего поля. При касании постепенно поглощает материал.',
 sand:'Задайте влажность новой порции или полейте насыпь водой. Влажный песок держит форму, насыщенный сильнее продавливается. Огонь ускоряет сушку.',
 honey:'Замедляет предметы. При нагреве становится текучим.',
 acid:'Расходуется при растворении. На железо уходит быстрее, чем на дерево. Стекло не разъедает.',
 ferro:'Следует за магнитами и образует острые гребни.',stone:'Сильные удары раскалывают камень. Разбейте осколки, чтобы получить песок.',
 plastic:'Слипается при касании и сохраняет вмятины.',
 jelly:'Перетащите предмет целиком внутрь желе. Потяните за него снова, чтобы достать.',
 vortex:'Удерживайте, чтобы закрутить предметы вокруг курсора.',
 attract:'Притягивает предметы к курсору.',repel:'Расталкивает предметы вокруг курсора.',
};
const controls={
 wood:{grain:['Волокна',['auto',0,45,90,135],'auto']},
 sand:{moisture:['Влажность',[0,5,10,20,30,40,50,60,70,80,90,100],0]},
 rope:{length:['Длина',[50,75,100,125,150,200],100],tension:['Прочность',[10,25,50,75,100],75],stretch:['Растяжение',[0,10,25,50,100],25]},
 motor:{spin:['Скорость',[-6,-3,-1,1,3,6],3]},
};
const prefs={};
for(const [kind,defs] of Object.entries(controls)){
 prefs[kind]={};
 for(const [key,[,list,val]] of Object.entries(defs))prefs[kind][key]=val??list[0]
}
function labOptions(kind){
 const box=$('labOptions');box.replaceChildren();box.hidden=!controls[kind];
 for(const [key,[title,values]] of Object.entries(controls[kind]||{})){
  const label=document.createElement('label'),select=document.createElement('select');
  label.textContent=title;
  function read(b){return b.art.settings?.[key]??(key==='grain'?'auto':prefs[kind][key])}
  const current=editing.length?read(editing[0]):prefs[kind][key];
  for(const v of values){
   const el=document.createElement('option');el.value=v;
   const unit=({moisture:'%',stretch:'%',tension:'%',length:'%'})[key]||'';
   el.textContent=key==='grain'?(v==='auto'?'Авто':v+'°'):materials[v]||String(v).replace('.',',')+unit;select.append(el)
  }
  select.value=editing.every(b=>read(b)===current)?current:'';
  select.onchange=()=>{
   compute148?.invalidate();
   const v=values.find(v=>String(v)===select.value);
   if(!editing.length)prefs[kind][key]=v;
   for(const b of editing){
    if(key==='grain')Shapes.setGrain(b,v);
    else (b.art.settings??={})[key]=v;
   }
   select.blur()
  };
  select.onkeydown=e=>e.stopPropagation();
  label.append(select);box.append(label)
 }
}
const oneClick=['nail','balloon',...Lab.tools];
const brush=[...Lab.liquids,...Lab.loose,...Lab.effects];
function labPlace(k,p){
 const lab=sim.lab;
 if(Lab.liquids.includes(k)||Lab.loose.includes(k)){lab.pour(k,p.x,p.y,Lab.loose.includes(k)?15:8,prefs.sand.moisture/100);return true}
 if(Lab.effects.includes(k)){lab.cast(k,p,prefs[k]);return true}
 if(Lab.tools.includes(k)){
  const b=sim.pick(p);
  if(!b)toast('Нажмите на предмет',1200);
  else lab.attach(k,b,p,prefs[k]);
  return true
 }
 return false
}

// Each permanent unlock represents a single grant, including older saves.
// A stack of identical items occupies one slot. Its quantity is part of the clue.
const awards={
 motor:['Вечный двигатель',['magnet','spring'],'Настройте магнит на пружину и разместите оба предмета на поле.'],
 vandal:['Вандал',['brick','glass:3'],'Одним броском кирпича разбейте три стекла.'],
 fire:['Тройной огонь',['wood:3','fire'],'Подожгите три отдельных куска дерева так, чтобы они горели одновременно.'],
 houston:['Хьюстон, у нас проблема',['balloon','bomb','target'],'В верхней трети экрана взорвите бомбу на воздушном шарике так, чтобы взрыв разрушил другой предмет.'],
 space:['В космосе нет кислорода',['wood','fire'],'Установите гравитацию на ноль и подожгите дерево. Дождитесь, пока оно превратится в уголь.'],
 bonds:['Крепкие связи',['slime','any:5'],'Приклейте одновременно пять предметов к одному куску слизи.'],
 omnom:['ОМНОМНОМ',['jelly','different:3'],'Спрячьте в одном желе предметы трёх разных типов.'],
 cooling:['Остужение',['iron','fire','cool'],'Раскалите железо и остудите его водой или льдом.'],
 restless:['Неугомонный',['rubber'],'За один бросок отскочите резиной от трёх разных границ поля. Пол и потолок тоже считаются.'],
 oppenheimer:['Оппенгеймер 1',['bomb','bomb:10'],'Одной бомбой запустите цепочку, в которой взорвутся ещё десять бомб. Задайте первой короткий таймер, остальным — длинный.'],
 fifty:['Главное не потерять… Стоп, их же было 5…',['rubber:50'],'Создайте 50 резиновых предметов. Их можно добавлять постепенно, даже после очистки поля.'],
 snowman:['Слёзы снеговика',['ice','wood','fire'],'Погасите горящий участок дерева каплями, которые стекли с тающего льда.',10],
 rocket:['Космическая программа',['bomb','any'],'Взрывом бомбы подбросьте предмет от пола до потолка. Попробуйте уменьшить бомбу и подложить её под груз.',10],
 cycle:['Замкнутый круг',['sand','fire','glass'],'Расплавьте песок, дайте ему остыть и разбейте получившееся стекло.',15],
 trojan:['Троянский конь',['jelly','bomb'],'Спрячьте бомбу целиком внутри желе и дождитесь взрыва.',15],
 smith:['Кузнец своего счастья',['iron','fire','cool'],'Раскалите железо, согните горячий участок ударом и остудите металл водой или льдом.',15],
 firebreak:['Противопожарная полоса',['wood','water','fire'],'Заранее намочите середину доски. Подожгите один конец и дождитесь, пока огонь остановится у мокрой полосы.',20],
 endless:['Бесконечное падение',['portal:2','any'],'Проведите один предмет десять раз через одну пару порталов в одном направлении. Не берите его в руки.',20],
 telephone:['Испорченный телефон',['iron','fire','wood'],'Приложите к дереву конец длинной железной полосы. Нагревайте другой конец, пока дерево не загорится. Хватит длины в три кубика.',25],
 archimedes:['Архимед бы гордился',['iron','nail','any:2'],'Закрепите длинную планку одним гвоздём. Бросьте груз на одно плечо рычага, чтобы подбросить тяжёлый предмет на другом.',30],
 orbital:['На орбите',['hole','any'],'Добейтесь полного оборота свободного предмета вокруг чёрной дыры. Попробуйте бросить его по касательной.',30],
 missing:['Ошибка 404. Предмет не найден',['hole'],'Чёрная дыра поглотила последний предмет на поле.'],
 artist:['Я художник, я так вижу',[],'Вы нарисовали карандашом фигуру площадью больше половины поля.'],
 sisyphus:['Сизиф',['stone'],'Вы подняли и уронили один и тот же камень десять раз.'],
 stress:['Это точно антистресс?',['bomb:20'],'За долю секунды взорвались двадцать бомб.'],
 control:['Всё под контролем',['bomb'],'Вы поставили игру на паузу менее чем за десятую долю секунды до взрыва.'],
 hands:['Хватит меня трогать',['any'],'Вы взяли один и тот же предмет тридцать раз.'],
 deadline:['Дедлайн',['bomb'],'Бомба с максимальным таймером дождалась конца полной минуты.'],
 overload:['Мой компьютер!',[],'Вы разместили на поле 300 предметов.'],
 orderly:['Порядок',[],'На поле одновременно оказались все материалы обоих каталогов.'],
 underwater:['Ничего не произошло',['wood','water','fire'],'Вы попытались поджечь полностью погружённое в воду дерево.']
};
const volumes=[
 {name:'Открытие',tab:'award',ids:['fire','vandal','restless','snowman','cycle','cooling','fifty','oppenheimer','smith','firebreak','telephone']},
 {name:'Гравитация',tab:'secondAward',ids:['motor','bonds','omnom','trojan','rocket','houston','space','endless','archimedes','orbital']},
 {name:'Секреты',tab:'secrets',ids:['missing','artist','sisyphus','stress','control','hands','deadline','overload','orderly','underwater']}
];
let volume=0,gravityBook=false;
const spreads=[0,0,0];
const spreadSize=()=>window.innerWidth<=760?5:10;
const revealed=i=>volumes[i].ids.filter(id=>sim[awards[id].flag]);
const entries=i=>i===2?revealed(i):volumes[i].ids;
function turnPage(dir){
 const to=spreads[volume]+dir;
 if(to<0||to>=Math.ceil(entries(volume).length/spreadSize()))return;
 flipBook(dir,()=>{spreads[volume]=to;drawBook();book.scrollTop=0})
}
function openVolume(i){
 if(sandboxMode||i===1&&!gravityBook||i===2&&!revealed(2).length)return;
 volume=i;updateAward();dialog('progress');book.scrollTop=0
}
function refreshTabs(){
 volumes.forEach(({name,tab,ids},i)=>{
  const button=$(tab),n=revealed(i).length;
  button.hidden=i===1?!gravityBook:i===2&&!n;
  const title=name+' · '+n+' из '+ids.length;
  button.title=title;button.setAttribute('aria-label','Достижения · '+title);
  button.setAttribute('aria-expanded',!!book.open&&i===volume);
  BookInk.set(i,n/ids.length)
 })
}

for(const [id,[title,items,text,coins=10]] of Object.entries(awards)){
 awards[id]={title,items,text,coins,flag:id==='fire'?'won':id,key:'kubiki-lab.'+(id==='fire'?'triple-fire':id)+'.v1'}
}
const price=2,found=new Set(),book=$('progress'),offer=$('offer');
let focusHint=null,adBusy=false,adApi;
const read=k=>{try{return localStorage.getItem('kubiki-lab.'+k)}catch{return null}};
function remember(k,v){try{localStorage.setItem('kubiki-lab.'+k,String(v))}catch{}}
const ashAudio=Art.makeAshAudio(read,remember,toast);
function readHints(){
 for(const [id,a] of Object.entries(awards)){
  for(const key of [id,id+'.riddle',...a.items.map((_,j)=>id+'.'+j)])if(read('hint.'+key))found.add(key)
 }
}
const extraNames={target:'Хрупкий предмет',any:'Любой предмет',different:'Разные предметы',cool:'Вода или лёд'};
function clue(item){
 const [k,n]=item.split(':');
 return (extraNames[k]||materials[k])+(n?' × '+n:'')
}
function badgeSlot(item,button){
 const [k,n]=item.split(':');
 const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
 Art.badge(canvas,({target:'glass',any:'cube',different:'cube',cool:'water'})[k]||k);
 button.append(canvas);
 if(n){const qty=document.createElement('small');qty.textContent='×'+n;button.append(qty)}
}
function drawBook(){
 for(const id of ['leftPage','rightPage'])$(id).replaceChildren();
 const v=volumes[volume],all=entries(volume),count=spreadSize(),total=Math.ceil(all.length/count);
 const spread=spreads[volume]=Math.max(0,Math.min(spreads[volume],total-1)),start=spread*count;
 const visible=all.slice(start,start+count),left=Math.ceil(visible.length/2);
 book.dataset.volume=volume;
 $('bookTitle').textContent=v.name;
 $('score').textContent=revealed(volume).length+' / '+v.ids.length;
 $('turnBack').disabled=spread===0;$('turnNext').disabled=spread+1>=total;
 const arrows=$('turnBack').parentElement;
 if(arrows)arrows.hidden=total<=1;
 book.setAttribute('aria-description','Разворот '+(spread+1)+' из '+total);
 visible.forEach((id,i)=>{
  const a=awards[id];
  const done=sim[a.flag],full=done||found.has(id);
  const row=document.createElement('li'),slots=document.createElement('div'),label=document.createElement('button');
  row.className='entry'+(done?' complete':'');
  const no=document.createElement('span');no.textContent=String(start+i+1).padStart(2,'0');
  slots.className='squares';
  a.items.forEach((item,j)=>{
   const sq=document.createElement('button'),seen=full||found.has(id+'.'+j);
   sq.className='slot'+(seen?' known':'');
   sq.title=seen?clue(item):'Открыть предмет '+(j+1);
   sq.setAttribute('aria-label',a.title+' · '+sq.title);
   if(seen)badgeSlot(item,sq);
   const kind=item.split(':')[0];
   if(seen&&materials[kind]&&(!available(kind)||!tray.includes(kind))){
    sq.className+=' inShop';sq.title+=' · В каталог';
    sq.setAttribute('aria-label',sq.title);sq.onclick=()=>openShop(section(kind),kind)
   }else sq.onclick=()=>details(id,j);
   slots.append(sq)
  });
  label.textContent=a.title;label.className='entryName';
  label.onclick=()=>details(id,Math.max(0,a.items.findIndex((_,j)=>!found.has(id+'.'+j))));
  const stamp=document.createElement('span');stamp.className='seal';stamp.textContent='★';stamp.title='Награда — '+a.coins+' монет';
  stamp.setAttribute('aria-label',done?'Открыто':'Закрыто');
  row.append(no,slots,label,stamp);$(i<left?'leftPage':'rightPage').append(row)
 });
 $('bookCoins').textContent=funds()
}
function details(id,j){
 focusHint={id,j};
 const a=awards[id],done=sim[a.flag],full=done||found.has(id),known=full||found.has(id+'.'+j);
 $('hintTitle').textContent=a.title;
 $('hintItems').replaceChildren();
 (full?a.items:[a.items[j]]).forEach(item=>{
  const icon=document.createElement('span');icon.className='slot'+(known?' known':'');
  if(known)badgeSlot(item,icon);
  $('hintItems').append(icon)
 });
 $('hintItem').textContent=full?a.items.map(clue).join(' · '):known?clue(a.items[j]):'Предмет '+(j+1)+' из '+a.items.length;
 $('hintText').textContent=full?a.text:known?'Этот предмет уже открыт.':'Можно узнать название предмета или получить загадку о том, что с ним сделать.';
 const key=id+'.riddle',riddle=$('buyRiddle');
 riddle.hidden=full||!riddles[id]||found.has(key);riddle.disabled=funds()<riddlePrice||adBusy;
 if(!full&&found.has(key))$('hintText').textContent=riddles[id];
 const buy=$('buyHint'),watch=$('watchHint');
 buy.hidden=known;buy.disabled=funds()<price;
 buy.textContent=buy.disabled?'Не хватает монет · '+funds()+' из '+price:'Узнать предмет за '+price+' монеты';
 watch.hidden=full;watch.disabled=!adApi||adBusy;
 watch.textContent=adBusy?'Загрузка…':'▶  Узнать условие за просмотр видео';
 $('adStatus').textContent=full?(done?'Получено '+a.coins+' монет':'Полное условие открыто'):!adApi?'Видео доступно только в Яндекс Играх при наличии рекламы.':'';
 if(!offer.open)offer.showModal()
}
$('buyRiddle').onclick=()=>{
 if(!focusHint||adBusy)return;
 const {id,j}=focusHint,key=id+'.riddle';
 restoreAwards();
 if(!riddles[id]||sim[awards[id].flag]||found.has(id)||found.has(key)||funds()<riddlePrice)return;
 found.add(key);remember('hint.'+key,1);updateAward();details(id,j)
};
$('buyHint').onclick=()=>{
 if(!focusHint||adBusy)return;
 const {id,j}=focusHint,key=id+'.'+j;
 restoreAwards();
 if(sim[awards[id].flag]||found.has(id)||found.has(key)||funds()<price)return;
 found.add(key);remember('hint.'+key,1);updateAward();details(id,j)
};
$('watchHint').onclick=()=>{
 if(!adApi||adBusy||!focusHint||!offer.open)return;
 const {id,j}=focusHint;
 if(found.has(id)||sim[awards[id].flag])return;
 adBusy=true;details(id,j);
 let closed=false;
 function finish(error){
  if(closed)return;
  closed=true;adBusy=false;
  if(!offer.open)return;
  details(id,j);
  if(!found.has(id))$('adStatus').textContent=error?'Видео сейчас недоступно. Попробуйте позже.':'Просмотр не завершён. Подсказка осталась закрыта.'
 }
 try{
  adApi.showRewardedVideo({callbacks:{
   onRewarded(){if(!closed){found.add(id);remember('hint.'+id,1);drawBook()}},
   onClose:()=>finish(false),onError:()=>finish(true)
  }})?.catch?.(()=>finish(true))
 }catch{finish(true)}
};
$('backToBook').onclick=()=>{if(!adBusy)offer.close()};
offer.oncancel=e=>{if(adBusy)e.preventDefault()};
offer.onclose=()=>{focusHint=null;last=performance.now()};
async function setupVideo(){
 try{
  if(!window.YaGames&&/(^|\.)games\.s3\.yandex\.net$|(^|\.)games\.yandex\.(ru|com)$|(^|\.)yandexgames\.com$/.test(window.location?.hostname)){
   await new Promise((ok,fail)=>{
    const script=document.createElement('script');script.src='/sdk.js';script.onload=ok;script.onerror=fail;
    document.head.append(script)
   })
  }
  const sdk=window.ysdk||await window.YaGames?.init();
  if(sdk?.adv?.showRewardedVideo){
   adApi=sdk.adv;
   if(offer.open&&focusHint)details(focusHint.id,focusHint.j)
  }
 }catch{}
}
setupVideo();
let sim,tool=null,gesture=null,mouse=null,toastTimer,view,justWon=false;
function toast(message,life=2200){
 clearTimeout(toastTimer);$('hint').textContent=message;$('hint').hidden=false;
 toastTimer=setTimeout(()=>$('hint').hidden=true,life)
}
function unlock(name){
 if(sandboxMode)return;
 const reward=awards[name];
 if(!reward)return;
 try{localStorage.setItem(reward.key,'1')}catch{}
 const wasLocked=!gravityBook;
 readPurchases();
 if(name==='space')justWon=true;
 if(wasLocked&&gravityBook)justWon=true;
 updateAward();
 const prefix=volumes[2].ids.includes(name)?'Секрет! ':volumes[1].ids.includes(name)&&!gravityBook?'Гравитация · ':'';
 if(wasLocked&&gravityBook){
  toast('★ '+reward.title+'  +'+reward.coins+' мон. · «Гравитация» открыта! Ещё +'+bonus+' мон.',4800);
  return
 }
 toast('★  '+prefix+reward.title+'   +'+reward.coins+' монет',3200)
}
function restoreAwards(){
 if(sandboxMode){
  sim.space=true;readPurchases();loadTray();return
 }
 sim.materialsNeeded=()=>Object.keys(solids).filter(k=>(k!=='coal'||sim.space));
 readHints();
 sim.rubberTotal=Math.max(sim.rubberTotal,Number(read('rubberTotal'))||0);
 sim.onRubber=n=>remember('rubberTotal',n);
 for(const {flag,key} of Object.values(awards)){
  try{if(localStorage.getItem(key)==='1')sim[flag]=true}catch{}
 }
 readPurchases();loadTray();loadTask()
}
window.addEventListener('storage',event=>{
 if(event.key==='kubiki-lab.resetAt'||event.key==='kubiki-lab.sandbox'){window.location.reload();return}
 if(!event.key?.startsWith('kubiki-lab.'))return;
 restoreAwards();updateAward();justWon=true;
 if(shop.open)previewBook(catalogPage,picked);
 if(offer.open&&focusHint&&!adBusy)details(focusHint.id,focusHint.j);
});
function size(){
 const w=world.clientWidth,h=world.clientHeight,s=Math.round(Math.min(w*.051,h*.099,76));
 return [w,h,Math.max(29,s)]
}
let compute148;
function resize(){
 if(compute148?.dryFrame)compute148.dryFrame.valid=false;
 compute148?.invalidate();
 let [w,h,s]=size();dpr=Math.min(devicePixelRatio||1,2);
 world.width=Math.round(w*dpr);world.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);
 view=world.getBoundingClientRect();
 if(sim){end();camera(zoom);shelf();if(book.open){stopPageTurn();drawBook()}}else{
  sim=new Sandbox(w,h,s,unlock);sim.ashSound=ashAudio.play;
  restoreAwards();
  const cx=w*.54,cy=h-s*.5;
  // Nine pieces. The three wood faces can be reached with one brush stroke.
  const layout=[[-1.95,0,'cube',1],[-.93,0,'wood'],[.09,0,'cube',2],[1.11,0,'wood'],[2.13,0,'cube',0],
   [-.65,1.05,'glass'],[.4,1.06,'wood'],[.02,2.25,'cube',3], [2.67,1.92,'cube',2]];
  for(let [x,y,k,v] of layout)sim.add(k,cx+s*x,cy-s*y,v,y>1.8?-.21:0);
 }
 mouse=null
}
function updateAward(){
 const balance=sandboxMode?'∞':funds();
 refreshTabs();
 if(book.open)drawBook();
 $('balance').textContent=String(balance);
 $('wallet').setAttribute('aria-label','Монеты: '+balance)
}
function iconButton(label,kind){
 const b=document.createElement('button'),c=document.createElement('canvas'),s=document.createElement('span');
 c.width=c.height=128;c.setAttribute('aria-hidden','true');s.textContent=label;b.append(c,s);Art.badge(c,kind);return b
}
function dialog(id=null){
 if(id==='progress'){
  end();drawBook();book.hidden=false;if(!book.open)book.showModal()
 }else if(book.open)book.close();
 else book.hidden=true;
 if(id==='progress')refreshTabs();
 if(id)mouse=null
}
const defaultOptions={strength:50,radius:6.5,seconds:3,targets:new Set(['iron'])};
const targetKinds=['iron','bomb','spring','brick','glass','cube','wood','ice','rubber','magnet','sponge','slime','jelly','stone','plastic','powder','coal'];
let contextId='',editing=[],expanded=false;
// Preserve the bottom of the view when making room for the tool strip.
function fitStrip(){
 const oldHeight=world.height/dpr;
 const h=world.clientHeight;
 if(h===Math.round(oldHeight))return;
 world.height=Math.round(h*dpr);
 view=world.getBoundingClientRect();
 camera(zoom);
 mouse=null
}
function refreshOptions(forceUpdate=false){
 if(gesture&&!forceUpdate)return;
 const kind=tool||selection.values().next().value?.label;
 const selected=tool?[]:[...selection];
 const eligible=(!!controls[kind]||['magnet','slime'].includes(kind))&&selected.every(b=>b.label===kind);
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
 $('slimeOptions').hidden=kind!=='slime';
 labOptions(kind);
 if(controls[kind]&&kind!=='bomb'){fitStrip();return}
 if(kind==='slime'){
  const value=editing[0]?.art.strength??defaultOptions.strength;
  $('strength').value=value;
  $('strengthValue').textContent=editing.every(b=>b.art.strength===value)?value+'%':'—';
  fitStrip();return
 }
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
  if(!available(kind))continue;
  const btn=iconButton(materials[kind],kind);
  const all=sets.every(t=>t.has(kind));
  btn.setAttribute('aria-pressed',all?'true':sets.some(t=>t.has(kind))?'mixed':'false');
  btn.onclick=()=>{
   compute148?.invalidate();for(const set of sets)if(all)set.delete(kind);else set.add(kind);
   sim.checkMotor();refreshOptions(true);
  };
  $('targetList').append(btn)
 }
 fitStrip()
}
$('strength').oninput=()=>{
 compute148.invalidate();
 const strength=Number($('strength').value);
 if(editing.length)for(const b of editing)sim.configure(b,{strength});
 else defaultOptions.strength=strength;
 $('strengthValue').textContent=strength+'%'
};
$('strength').onkeydown=e=>{if(e.key!=='Escape')e.stopPropagation()};
$('radius').oninput=()=>{
 compute148.invalidate();
 const radius=Number($('radius').value);
 if(editing.length)for(const b of editing)sim.configure(b,{radius});
 else defaultOptions.radius=radius;
 $('radiusValue').textContent=String(radius).replace('.',',')
};
$('radius').onkeydown=e=>{if(e.key!=='Escape')e.stopPropagation()};
$('targetToggle').onclick=()=>{expanded=!expanded;refreshOptions(true)};
function timer(delta=0){
 compute148?.invalidate();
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
function pageSize(count){
 const w=window.innerWidth,small=w<=720,short=window.innerHeight<=540;
 const slot=small?(short?48:56):64;
 const room=shop.open?$('shelfBar').clientWidth-(small?38:48):w-(small?116:w<1160?158:260);
 return Math.max(2,Math.floor((room-8-(room-8<slot*count?64:0))/slot))
}
$('prev').onclick=()=>{page--;shelf()};
$('next').onclick=()=>{page++;shelf()};

// The cursor leaves the shelf in placement mode. A pencil stroke commits
// one body on release, so gravity cannot stretch an unfinished drawing.
let editor='pointer',ink='cube',fillShape=true;
let activeShape='ellipse';
const shapeNames={ellipse:['Шар','B','ballIcon'],ring:['Круг','O','ringIcon'],rectangle:['Прямоугольник','R','rectIcon'],line:['Линия','L','lineIcon']};
const shapeMode=k=>Object.hasOwn(shapeNames,k);
const drawing=k=>k==='pencil'||shapeMode(k);
const tools=['pencil','eraser'];
let activePointer='pointer';
const cursorTitle=$('pointer').title;
function popup(which){
 for(const name of ['pointer','shape']){
  $(name+'List').hidden=which!==name;
  $(name+'Toggle').setAttribute('aria-expanded',which===name)
 }
 $('tipOptions').hidden=!!which||editor==='bend'||editor==='pointer'
}
function toolPicker(name,main,wrapper,items,current){
 const list=$(name+'List'),toggle=$(name+'Toggle');
 function open(){popup(name);$(current()).focus()}
 function select(id){
  mode(id==='cursorMode'?'pointer':id);
  $(main).focus()
 }
 $(main).onclick=()=>select(current());
 toggle.onclick=()=>list.hidden?open():popup();
 toggle.onkeydown=e=>{
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();open()}
 };
 list.onkeydown=e=>{
  if(['ArrowDown','ArrowUp'].includes(e.key)){
   const index=items.indexOf(e.target.id);
   e.preventDefault();$(items[(index+items.length+(e.key==='ArrowDown'?1:-1))%items.length]).focus()
  }
  if(e.key==='Escape'){popup();toggle.focus()}
  if(e.key==='Tab')popup();
  e.stopPropagation()
 };
 for(const id of items)$(id).onclick=()=>select(id);
 document.addEventListener?.('pointerdown',e=>{
  if(!list.hidden&&!$(wrapper).contains(e.target))popup()
 },true)
}
toolPicker('shape','shapeTool','shapesMenu',Object.keys(shapeNames),()=>activeShape);
toolPicker('pointer','pointer','pointerMenu',['cursorMode','finger','bend','deform'],()=>activePointer==='pointer'?'cursorMode':activePointer);
function lineAt(g,p,snap){
 const a=g.points[0];
 let dx=p.x-a.x,dy=p.y-a.y,len=Math.hypot(dx,dy);
 if(len<4/zoom){dx=a.x+sim.size<sim.w?sim.size:-sim.size;dy=0}
 else if(snap){
  const angle=Math.round(Math.atan2(dy,dx)*4/Math.PI)*Math.PI/4;
  dx=len*Math.cos(angle);dy=len*Math.sin(angle)
 }
 const scale=Math.min(1,dx===0?1:((dx>0?sim.w:0)-a.x)/dx,dy===0?1:((dy>0?sim.h:0)-a.y)/dy);
 return {x:a.x+dx*scale,y:a.y+dy*scale}
}
function boxAt(g,p,shift){
 const start=g.points[0],x=bound(p.x,0,sim.w),y=bound(p.y,0,sim.h);
 const dx=x-start.x,dy=y-start.y;
 if(Math.hypot(dx,dy)<4/zoom){
  return {x:bound(start.x-sim.size/2,0,sim.w-sim.size),y:bound(start.y-sim.size/2,0,sim.h-sim.size),w:sim.size,h:sim.size}
 }
 const min=g.mode==='ring'?sim.size*.5:sim.size/6;
 let w=Math.max(min,Math.abs(dx)),h=Math.max(min,Math.abs(dy));
 if(g.mode==='rectangle'?shift:!shift)w=h=Math.min(Math.max(w,h),dx<0?start.x:sim.w-start.x,dy<0?start.y:sim.h-start.y);
 return {x:dx<0?start.x-w:start.x,y:dy<0?start.y-h:start.y,w,h}
}
function measurement(ctx,p,w,h){
 const txt=h==null?w:Math.round(w)+' × '+Math.round(h);
 ctx.save();ctx.translate(bound(p.x,53/zoom,sim.w-53/zoom),bound(p.y-27/zoom,14/zoom,sim.h-15/zoom));
 ctx.scale(1/zoom,1/zoom);ctx.fillStyle='#267bc9';ctx.beginPath();ctx.roundRect(-46,-11,92,22,7);ctx.fill();
 ctx.fillStyle='white';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='800 12px Nunito, sans-serif';ctx.fillText(txt,0,1);ctx.restore()
}
const turnPointers=new Map();
function rotationCursor(sx,sy,angle){
 const degree=Math.round((angle+Math.atan2(sy,sx)+Math.PI/2)*12/Math.PI)*15;
 if(!turnPointers.has(degree)){
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><g transform="rotate('+degree+' 16 16)" stroke-linejoin="round" stroke-linecap="round" fill="none">'+
   ['white','#322c28'].map((color,i)=>'<path d="M5 18Q16 3 27 18 M5 12V18H11 M27 12V18H21" stroke="'+color+'" stroke-width="'+(i?2:4.5)+'"/>').join('')+'</g></svg>';
  turnPointers.set(degree,'url("data:image/svg+xml,'+encodeURIComponent(svg)+'") 16 16, grab')
 }
 return turnPointers.get(degree)
}
function handleAt(p,pad=9){
 if(tool||editor!=='pointer')return;
 let nearest,outer,r=pad/zoom,reach=(pad+16)/zoom;
 for(const b of selection){
  if(!sim.bodies.includes(b))continue;
  const {x,y,w,h}=Shapes.bounds(b),q=Shapes.local(b,p),d=b.art.s/Shapes.N;
  for(const sx of [-1,1])for(const sy of [-1,1]){
   const u=(q.x*d-x-(sx>0?w:0))*sx,v=(q.y*d-y-(sy>0?h:0))*sy;
   const dist=Math.hypot(u,v);
   if(dist<=r){
    const a=Math.round((b.angle+Math.atan2(sy,sx))*4/Math.PI);
    nearest={b,sx,sy,cursor:['ew-resize','nwse-resize','ns-resize','nesw-resize'][(a%4+4)%4]};r=dist
   }else if(dist<reach&&Math.min(u,v)>=-4/zoom){
    outer={b,sx,sy,rotate:true,cursor:rotationCursor(sx,sy,b.angle)};reach=dist
   }
  }
 }
 return nearest||outer
}
function startTurn(id,p){
 const parts=[...selection].filter(b=>sim.bodies.includes(b)&&!selection.has(b.pocket?.host)).map(b=>{
  sim.unpack(b);
  return {b,pos:{...b.position},angle:b.angle,pins:sim.lab.nails(b).map(j=>({j,p:{...j.pointA}}))}
 });
 const first=parts[0],pivot={...first.pos};
 if(parts.length===1&&first.pins.length===1)Object.assign(pivot,first.pins[0].p);
 if(parts.length>1){
  for(const k of ['x','y']){
   const values=parts.flatMap(({b})=>b.vertices.map(v=>v[k]));
   pivot[k]=(Math.min(...values)+Math.max(...values))/2
  }
 }
 return {id,mode:'rotate',parts,pivot,start:p,last:p,previous:Math.atan2(p.y-pivot.y,p.x-pivot.x),total:0,degrees:0}
}
function turnSelection(g,p,snap){
 const {pivot,parts}=g,now=Math.atan2(p.y-pivot.y,p.x-pivot.x),diff=now-g.previous;
 g.total+=Math.atan2(Math.sin(diff),Math.cos(diff));g.previous=now;g.last=p;
 const step=Math.PI/12,base=parts.length===1?parts[0].angle:0;
 const a=snap?Math.round((base+g.total)/step)*step-base:g.total;
 g.degrees=Math.round((base+a)*180/Math.PI)%360;
 const co=Math.cos(a),si=Math.sin(a);
 function rotate(q){
  const u=q.x-pivot.x,v=q.y-pivot.y;
  return {x:pivot.x+co*u-si*v,y:pivot.y+si*u+co*v}
 }
 for(const {b,pos,angle,pins} of parts){
  const center=rotate(pos);
  RigidBodies.Body.setAngle(b,angle+a);RigidBodies.Body.setPosition(b,center);
  RigidBodies.Body.setVelocity(b,{x:0,y:0});RigidBodies.Body.setAngularVelocity(b,0);
  Contacts.Sleeping.set(b,false);sim.contain(b);
  for(const {j,p} of pins){
   const q=rotate(p);q.x+=b.position.x-center.x;q.y+=b.position.y-center.y;
   sim.lab.bind(j,b,q)
  }
 }
 sim.carry()
}
function drawHandles(ctx,b){
 const {x,y,w,h}=Shapes.bounds(b),u=1/zoom;
 ctx.save();ctx.translate(b.position.x,b.position.y);ctx.rotate(b.angle);
 ctx.strokeStyle='#239bfb';ctx.lineWidth=u;ctx.strokeRect(x,y,w,h);
 ctx.fillStyle='white';ctx.lineWidth=1.5*u;
 for(const left of [x,x+w])for(const top of [y,y+h]){
  ctx.beginPath();ctx.roundRect(left-4*u,top-4*u,8*u,8*u,1.3*u);ctx.fill();ctx.stroke()
 }
 ctx.restore()
}
function swing(g,p){
 const j=g.pin,now=Math.atan2(p.y-j.pointA.y,p.x-j.pointA.x);
 const da=now-g.previous;
 g.previous=now;g.spin=sim.swing(j,Math.atan2(Math.sin(da),Math.cos(da)))
}

const widths={pencil:44,eraser:52,line:22,finger:76,deform:110};
function penWidth(){return Math.max(2.6*sim.size/Shapes.N,sim.size*widths[editor]/100)}
function syncTools(){
 for(const k of tools)$(k).setAttribute('aria-pressed',editor===k);
 const deform=activePointer==='deform',finger=activePointer==='finger',bend=activePointer==='bend';
 $('pointerGlyph').setAttribute('href',deform?'#deformIcon':bend?'#bendIcon':finger?'#fingerIcon':'#cursorIcon');
 $('pointer').title=deform?'Деформация (D) · Сдвигать материал под кистью':bend?'Сгиб (G) · Потяните за край детали или поперёк планки':finger?'Палец (F) · Проведите по предметам, жидкости или песку':cursorTitle;
 $('pointer').setAttribute('aria-label',deform?'Деформация':bend?'Сгиб':finger?'Палец':'Курсор');
 $('pointer').setAttribute('aria-pressed',editor===activePointer&&!tool);
 $('cursorMode').setAttribute('aria-checked',!finger&&!bend&&!deform);
 $('deform').setAttribute('aria-checked',deform);
 $('bend').setAttribute('aria-checked',bend);
 $('finger').setAttribute('aria-checked',finger);
 const [label,key,symbol]=shapeNames[activeShape];
 $('shapeGlyph').setAttribute('href','#'+symbol);
 $('shapeTool').title=label+' ('+key+')';$('shapeTool').setAttribute('aria-label',label);
 $('shapeTool').setAttribute('aria-pressed',shapeMode(editor));
 for(const k of Object.keys(shapeNames))$(k).setAttribute('aria-checked',activeShape===k);
 $('tipOptions').hidden=editor==='bend'||editor==='pointer'||!$('shapeList').hidden||!$('pointerList').hidden;
 $('ink').hidden=!drawing(editor);
 $('fillShape').hidden=editor!=='pencil';
 $('diameter').hidden=shapeMode(editor)&&editor!=='line';
 $('ink').textContent=materials[ink];
 $('diameter').value=widths[editor]||44;
 $('diameter').title=editor==='deform'?'Диаметр кисти деформации':editor==='finger'?'Диаметр пальца':'Толщина инструмента';
 $('diameter').setAttribute('aria-label',$('diameter').title);
 $('sample').style.setProperty('--swatch',editor==='deform'?'#187884':editor==='finger'?'#c4473e':editor==='eraser'?'#928579':Art.ink(ink));
 $('sample').style.setProperty('--dot',Math.max(4,(widths[editor]||44)/6)+'px');
 for(const b of $('shelf').children)b.setAttribute('aria-pressed',drawing(editor)?b.dataset.kind===ink:b.dataset.kind===tool);
 world.style.cursor=editor==='eraser'||editor==='deform'||editor==='finger'?'none':tool?'crosshair':'default'
}
function mode(k){
 if(gesture)return;
 popup();
 if(k==='pointer'||k==='finger'||k==='bend'||k==='deform')activePointer=k;
 if(shapeMode(k))activeShape=k;
 const chosen=selection.values().next().value?.label;
 if(drawing(k)&&Shapes.pens.has(chosen)&&available(chosen))ink=chosen;
 editor=k;
 if(drawing(k)){
  if(!available(ink)||!tray.includes(ink))ink=tray.find(k=>Shapes.pens.has(k)&&available(k));
  if(!ink){
   ink='cube';editor='pointer';choose(null);
   const waiting=tray.find(k=>Shapes.pens.has(k)&&parcels.has(k));
   if(waiting){showItems(waiting);toast('Сначала откройте коробку с материалом.');return}
   openShop(0,'cube');$('shopNote').textContent='Для рисования добавьте на полку материал и откройте коробку.';return
  }
  showItems(ink);
  choose(ink,true)
 }else choose(null,true);
 selection.clear();refreshOptions(true);syncTools()
}
for(const k of tools)$(k).onclick=()=>mode(k);
$('diameter').oninput=()=>{widths[editor]=Number($('diameter').value);syncTools()};
$('diameter').onkeydown=e=>e.stopPropagation();
$('fillShape').onclick=()=>{fillShape=!fillShape;$('fillShape').setAttribute('aria-pressed',fillShape)};
function mark(g,p){
 p={x:bound(p.x,0,sim.w),y:bound(p.y,0,sim.h)};
 if(g.mode==='pencil'){
  if(Math.hypot(p.x-g.last.x,p.y-g.last.y)<.8/zoom)return;
  g.points.push(p)
 }else if(Shapes.erase(sim,g.last,p,g.width/2))toast('Для разделения нужно свободное место на поле');
 g.last=p
}
function drawTip(ctx){
 if(editor==='pointer')return;
 const g=gesture;
 ctx.save();
 if(editor==='bend'){
  if(mouse){
   const ratio=g?.mode==='bend'?Math.min(1,g.grip.r.peak):0;
   ctx.lineWidth=2/zoom;ctx.strokeStyle=ratio>.7?'#bf3529':'#23777d';
   ctx.beginPath();ctx.arc(mouse.x,mouse.y,7/zoom,0,Math.PI*2);ctx.stroke();
   if(g?.mode==='bend'){
    ctx.beginPath();ctx.arc(mouse.x,mouse.y,11/zoom,-Math.PI/2,ratio*2*Math.PI-Math.PI/2);ctx.stroke();
    measurement(ctx,mouse,Math.round(ratio*100)+'%')
   }
  }
  ctx.restore();return
 }
 if(editor==='finger'||editor==='deform'){
  if(mouse){
   const {x,y}=mouse,pressed=g?.mode===editor;
   const shift=editor==='deform';
   ctx.beginPath();ctx.arc(x,y,penWidth()/2,0,Math.PI*2);
   ctx.fillStyle=shift?(pressed?'#00919040':'#0091901a'):pressed?'#e352342e':'#ffce821f';ctx.fill();
   ctx.lineWidth=3.5/zoom;ctx.strokeStyle='#fffef0de';ctx.stroke();
   ctx.lineWidth=1.6/zoom;ctx.strokeStyle=shift?'#126671':pressed?'#ba312f':'#a25640';ctx.stroke();
   ctx.beginPath();ctx.arc(x,y,(pressed?3:2)/zoom,0,Math.PI*2);ctx.fillStyle=ctx.strokeStyle;ctx.fill()
  }
  ctx.restore();return
 }
 if(shapeMode(editor)){
  if(shapeMode(g?.mode)){
   if(g.mode==='line'){
    const a=g.points[0],z=g.box;
    ctx.strokeStyle=Art.ink(g.kind);ctx.globalAlpha=.78;ctx.lineWidth=g.width;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(z.x,z.y);ctx.stroke();ctx.globalAlpha=1;
    measurement(ctx,g.last,Math.round(Math.hypot(z.x-a.x,z.y-a.y))+' px');ctx.restore();return
   }
   const {x,y,w,h}=g.box;
   ctx.fillStyle=Art.ink(g.kind);ctx.globalAlpha=.78;ctx.beginPath();
   if(g.mode==='rectangle')ctx.rect(x,y,w,h);
   else ctx.ellipse(x+w/2,y+h/2,w/2,h/2,0,0,Math.PI*2);
   if(g.mode==='ring'){
    const ratio=Math.min(.7,1-4*sim.size/(Shapes.N*Math.min(w,h)));
    if(ratio>0){ctx.moveTo(x+w/2*(1+ratio),y+h/2);ctx.ellipse(x+w/2,y+h/2,w/2*ratio,h/2*ratio,0,0,Math.PI*2)}
   }
   ctx.fill('evenodd');ctx.globalAlpha=1;
   ctx.strokeStyle='#239bfb';ctx.lineWidth=1/zoom;ctx.strokeRect(x,y,w,h);
   measurement(ctx,g.last,w,h)
  }
  ctx.restore();return
 }
 if(g?.mode==='pencil'){
  const points=g.points,a=points[0],last=points.at(-1);
  ctx.strokeStyle=ctx.fillStyle=Art.ink(g.kind);
  ctx.lineWidth=g.width;ctx.lineJoin=ctx.lineCap='round';
  ctx.beginPath();ctx.moveTo(a.x,a.y);
  for(const p of points)ctx.lineTo(p.x,p.y);
  if(fillShape&&points.length>2&&Math.hypot(a.x-last.x,a.y-last.y)<g.width*1.175)ctx.fill('evenodd');
  ctx.stroke();ctx.beginPath();ctx.arc(a.x,a.y,g.width*.5,0,Math.PI*2);ctx.fill()
 }
 if(mouse){
  ctx.beginPath();ctx.arc(mouse.x,mouse.y,penWidth()/2,0,Math.PI*2);
  ctx.fillStyle=editor==='eraser'?'#fff9':Art.ink(ink);ctx.globalAlpha=.5;ctx.fill();ctx.globalAlpha=1;
  ctx.lineWidth=3/zoom;ctx.strokeStyle='#fff9';ctx.stroke();ctx.lineWidth=1.2/zoom;
  ctx.strokeStyle=editor==='eraser'?'#65564b':'#604934';ctx.stroke()
 }
 ctx.restore()
}

const shown=new Set();
function choose(next,keep=false){
 if(next&&(!available(next)||!tray.includes(next)))return;
 if(next&&Shapes.pens.has(next))ink=next;
 else if(!keep)editor='pointer';
 if(next&&(editor==='bend'||editor==='deform'||editor==='finger'||drawing(editor)&&!Shapes.pens.has(next)))editor='pointer';
 if(!next&&editor==='pointer')activePointer='pointer';
 tool=next;mouse=null;dialog();if(tool)selection.clear();
 const action=notes[tool]?tool:['powder','slime','nail','balloon','wind','bomb','magnet','fire','brick','water'].includes(tool)?tool:'place';
 if(editor==='bend'&&!shown.has('bend')){
  shown.add('bend');toast('Потяните за край детали или поперёк планки. Дерево треснет, резина распрямится, а пластилин сохранит изгиб.',4300)
 }else if(editor==='deform'&&!shown.has('deform')){
  shown.add('deform');toast('Ведите кисть внутри детали. Диаметр меняется ползунком. В графике доступна карта напряжения.',4700)
 }else if(editor==='finger'&&!shown.has('finger')){
  shown.add('finger');toast('Проведите по полю, чтобы толкнуть предметы, воду или песок. Ползунок меняет диаметр пальца.',3400)
 }else if(shapeMode(editor)&&!shown.has('shapes')){
  shown.add('shapes');toast('Потяните по полю. Shift задаёт квадрат, овал или фиксирует угол линии.',3200)
 }else if(editor==='pencil'&&!shown.has('pencil')){
  shown.add('pencil');toast('Рисуйте на поле. Начните на фигуре из того же материала, чтобы продолжить её.',3300)
 }else if(!drawing(editor)&&tool&&!shown.has(action)){
  shown.add(action);
  toast(notes[action]||(action==='slime'?'Настройте силу связи над полкой. При 100% связь не рвётся.':
    action==='powder'?'Нажмите для порции или удерживайте, чтобы сыпать порох.':
    action==='nail'?'Один гвоздь даёт вращение, два фиксируют. Чтобы вынуть гвоздь, нажмите на шляпку.':
    action==='balloon'?'Нажмите на предмет, чтобы привязать шарик. Нажмите на шарик, чтобы лопнуть его.':
    action==='water'?'Удерживайте, чтобы лить воду. Направьте струю на горящий участок.':action==='fire'?'Удерживайте пламя в одной точке. Дерево загорится быстрее угля.':
    action==='bomb'?'Настройте таймер на полке. Пауза остановит отсчёт.':
    action==='magnet'?'Выберите цели магнита в меню «Притягивать».':
    action==='wind'?'Взмахните по полю. Удерживайте, чтобы ветер дул дальше.':
    action==='brick'?'Кирпич раскалывается от сильных ударов.':
    'Нажмите или проведите по полю. Чтобы двигать кубики, нажмите на инструмент ещё раз.'),2800)
 }
 syncTools()
}
function shelfTarget(e,source){
 const el=document.elementFromPoint?.(e.clientX,e.clientY)?.closest('#shelf button');
 const kind=el?.dataset.kind||el?.dataset.parcel;
 return kind&&kind!==source?el:null
}
function moveItem(source,target){
 const from=tray.indexOf(source),to=tray.indexOf(target);
 if(from<0||to<0||from===to)return;
 [tray[from],tray[to]]=[tray[to],tray[from]];
 saveTray();shelf()
}
function shelf(){
 let items=tray;
 perPage=pageSize(items.length);
 const pages=Math.max(1,Math.ceil(items.length/perPage));
 page=Math.max(0,Math.min(pages-1,page));
 $('prev').hidden=$('next').hidden=pages===1;
 $('prev').disabled=page===0;$('next').disabled=page===pages-1;
 items=items.slice(page*perPage,(page+1)*perPage);
 const row=$('shelf'),slots=new Map();
 row.style.setProperty('--count',items.length);
 const bin=$('clear');
 bin.title=(shop.open?'Очистить полку':'Что очистить?')+' · Перетащите сюда предмет, чтобы убрать с полки';
 bin.setAttribute('aria-label',shop.open?'Очистить полку':'Что очистить?');
 // Keep matching nodes attached. Rebuilding the row would restart every
 // parcel's landing, lid and reveal animations when just one slot changes.
 for(const b of [...row.children]){
  const k=b.dataset.kind||b.dataset.parcel;
  if(items.includes(k)&&b.dataset.state==='opening'&&!parcels.has(k)){
   // The prize is already the shelf icon. Leave its canvas and its hover
   // transform in place when the animation finishes.
   b.removeChild(b.children[0]);b.children[0].className='';b.children[0].onanimationend=null;
   b.className='';b.disabled=false;b.setAttribute('aria-disabled','false');
   for(const name of ['parcel','state','arriving'])delete b.dataset[name];
   setupShelfIcon(b,k)
  }
  if(!items.includes(k)||parcels.has(k)!==!!b.dataset.parcel)row.removeChild(b);
  else slots.set(k,b)
 }
 if(!items.length){
  const link=document.createElement('button');link.textContent=shop.open?(window.matchMedia?.('(pointer:coarse)').matches?'Удерживайте и тяните сюда':'＋ Перетащите предмет сюда'):'＋ Собрать полку';link.className='emptyShelf';
  link.onclick=()=>shop.open?$('samples').children[0]?.focus():openShop(0,'cube');$('shelf').append(link)
 }
 for(const [i,kind] of items.entries()){
  const current=row.children[i]||null,old=slots.get(kind);
  if(old){
   if(old!==current){
    row.insertBefore(old,current);
    if(old.dataset.parcel)parcelMotion(old,kind)
   }
   continue
  }
  if(parcels.has(kind)){row.insertBefore(parcelSlot(kind),current);continue}
  const b=iconButton(materials[kind],kind);setupShelfIcon(b,kind);
  row.insertBefore(b,current)
 }
 tickDeliveries()
}
function setupShelfIcon(b,kind){
  b.dataset.kind=kind;
  const splitNames={ferro:'Ферро­жидкость',attract:'Притя­жение',plastic:'Пласти­лин',};
  if(splitNames[kind])b.children[1].textContent=splitNames[kind];
  b.setAttribute('aria-label',materials[kind]);b.setAttribute('aria-pressed',kind===tool);
  b.title=notes[kind]||({sponge:'Впитывает воду, сохнет от огня и отжимается при сильном ударе',slime:'Склеивает предметы при касании',powder:'Вспыхивает от огня, боится воды',wood:'Сырая древесина сначала сохнет. Угольные осколки можно переносить, бросать и давить. M — звук пепла.',coal:'Долго тлеет. Прогоревшие кусочки превращаются в пепел от удара или сдавливания.',nail:'Закрепить или освободить предмет',balloon:'Привязать шарик к предмету',water:'Лейте воду, чтобы потушить огонь',fire:'Удерживайте и ведите по полю',wind:'Ведите по полю в направлении ветра',bomb:'Бомба с таймером',magnet:'Магнит с выбором целей',spring:'Подбрасывает предметы',glass:'Разбивается от удара',brick:'Кирпич'})[kind]||materials[kind];
  b.onpointerdown=e=>startShelfDrag(e,kind,b,false);
  b.onclick=e=>{if(!e.detail)focusSlot(kind)};
}
const shop=$('shop');
connectShop();
$('closeShop').onclick=()=>shop.close();
shop.onclick=e=>{
 if(e.target!==shop)return;
 const r=shop.getBoundingClientRect();
 if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)shop.close()
};
shop.onclose=()=>{if(!shop.open){end();const first=tray[page*perPage];moveDock('dockHome');showItems(first)}last=performance.now();if(!book.open&&document.activeElement===document.body)$('catalogs').focus()};
function toggle(){
 gripInput.flush();
 compute148?.invalidate();
 const now=performance.now();
 timing.suspend();
 last=now;clockRevision++;
 sim.paused=!sim.paused;if(sim.paused)sim.onPause();dialog();
 $('pause').setAttribute('aria-pressed',sim.paused);
 $('pause').querySelector('use').setAttribute('href',sim.paused?'#run':'#stop');
 $('pause').title=sim.paused?'Продолжить (пробел)':'Пауза (пробел)';
 $('pause').setAttribute('aria-label',sim.paused?'Продолжить':'Пауза');
 $('paused').hidden=!sim.paused;
}
$('pause').onclick=$('paused').onclick=toggle;
book.onclose=()=>{
 stopPageTurn();book.hidden=true;refreshTabs();
 last=performance.now();$(volumes[volume].tab).focus()
};
book.onclick=e=>{
 if(e.target!==book)return;
 const r=book.getBoundingClientRect();
 if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)book.close()
};
volumes.forEach(({tab},i)=>{
 $(tab).onclick=()=>openVolume(i);
 $(tab).onpointerenter=()=>BookInk.nudge(i)
});
$('turnBack').onclick=()=>turnPage(-1);
$('turnNext').onclick=()=>turnPage(1);
let swipe;
book.onpointerdown=e=>{swipe=e.pointerType==='touch'?{x:e.clientX,y:e.clientY}:null};
book.onpointerup=e=>{
 if(!swipe)return;
 const dx=e.clientX-swipe.x,dy=e.clientY-swipe.y;swipe=null;
 if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.5)turnPage(dx<0?1:-1)
};
$('close').onclick=()=>dialog();
function clearMenu(show){
 $('clearMenu').hidden=!show;
 $('clear').setAttribute('aria-expanded',show);
 if(show)$('emptyTray').focus()
}
$('clear').onclick=()=>{
 if(shop.open){clearTray();return}
 clearMenu($('clearMenu').hidden)
};
document.addEventListener?.('pointerdown',e=>{
 if(!$('clearMenu').hidden&&!$('clearMenu').contains(e.target)&&!$('clear').contains(e.target))clearMenu(false)
});
$('clearMenu').onkeydown=e=>{
 e.stopPropagation();
 if(e.key==='Escape'){clearMenu(false);$('clear').focus()}
};
$('clearMenu').onfocusout=e=>{
 if(e.relatedTarget&&!$('clearMenu').contains(e.relatedTarget)&&!$('clear').contains(e.relatedTarget))clearMenu(false)
};
$('emptyTray').onclick=()=>{
 clearMenu(false);clearTray();$('clear').focus()
};
$('emptyField').onclick=()=>{
 clearMenu(false);$('clear').focus();
 if(!sim.bodies.length&&!sim.pbd.items.length&&!sim.water.drops.length&&!sim.particles.length&&!sim.rings.length&&!sim.gusts.length)return;
 end();selection.clear();compute148.clearScene(sim,woodDevice);directDevice?.releaseScene();clockRevision++;sim.clear();dialog();choose(null);refreshOptions(true)
};

const selection=new Set(),touches=new Map();
// The internal clipboard survives clearing the field.
let clipboard=null;
function copySelected(){
 const data=sim.copySelection(selection);
 if(!data){toast('Выделите предмет для копирования',1100);return}
 clipboard=data;toast('Скопировано',800)
}
function canPaste(data){
 if(!data)return false;
 if(sim.manualCount+data.bodies.length>300){toast('В игре может быть до 300 созданных блоков');return false}
 const {left,top,right,bottom}=data.box;
 if(right-left>sim.w+.01||bottom-top>sim.h+.01){toast('Отдалите поле, чтобы вставить всю группу');return false}
 return true
}
function selectCopy(batch){
 selection.clear();
 for(const b of batch.bodies)selection.add(b);
 refreshOptions(true)
}
function pastePoint(data){
 const {left,top,right,bottom}=data.box;
 const dx=right-left+8/zoom,dy=bottom-top+8/zoom;
 const base=mouse?sim.copyOffset(data,mouse.x-(left+right)/2,mouse.y-(top+bottom)/2):{x:0,y:0};
 // Repeated pastes should stay visible without stacking on the original.
 const offsets=[[0,0],[1,0],[-1,0],[0,-1],[0,1],[1,-1],[-1,-1],[1,1],[-1,1]];
 for(let n=1;n<=5;n++)for(const [i,j] of offsets){
  const pos=sim.copyOffset(data,base.x+i*dx*n,base.y+j*dy*n);
  if(!sim.bodies.some(b=>b.bounds.min.x<right+pos.x&&b.bounds.max.x>left+pos.x&&
   b.bounds.min.y<bottom+pos.y&&b.bounds.max.y>top+pos.y))return pos
 }
 return sim.copyOffset(data,base.x+18/zoom,base.y+18/zoom)
}
function pasteSelected(){
 if(!clipboard){toast('Сначала скопируйте выделенные предметы',1100);return}
 if(!canPaste(clipboard))return;
 const {x,y}=pastePoint(clipboard);
 compute148?.invalidate();choose(null);
 const batch=sim.pasteSelection(clipboard,x,y);
 selectCopy(batch);sim.pack();sim.checkMotor()
}
function dragCopy(g,p){
 const dx=p.x-g.start.x,dy=p.y-g.start.y;
 if(!g.batch){
  if(g.blocked||Math.hypot(dx,dy)<2/zoom)return;
  const data=sim.copySelection(selection);
  if(!canPaste(data)){g.blocked=true;return}
  compute148.invalidate();
  g.batch=sim.pasteSelection(data,dx,dy);
  selectCopy(g.batch)
 }else sim.moveCopy(g.batch,sim.copyOffset(g.batch,dx,dy))
}
function changeToCopy(g,p){
 gripInput.flush();
 if(!sim.origin150){
  if(!g.blocked)toast('Не удалось создать копию');
  g.blocked=true;return
 }
 compute148.invalidate(true);
 const originals=sim.rewind150();
 selection.clear();
 for(const b of originals)if(sim.hasBody(b))selection.add(b);
 g.mode='duplicate';world.style.cursor='copy';
 dragCopy(g,p)
}
function trackDrag(g,p){
 if(!g.moved&&Math.hypot(p.x-g.start.x,p.y-g.start.y)>.5/zoom){
  g.moved=true;
  compute148.invalidate()
 }
}
// Position samples retain their delivery order and original event times.
// The grab object is also the ownership token across fracture and selection
// changes. Never replay a sample into another hold.
class GripInput {
 constructor(){this.samples=[];this.point={x:0,y:0};this.revision=0}
 push(p,time){
  if(!sim.grab)return;
  if(this.owner!==sim.grab){this.samples.length=0;this.owner=sim.grab}
  this.samples.push(p.x,p.y,time);this.revision++;
  if(sim.paused)this.flush()
 }
 flush(){
  const data=this.samples;
  if(!data.length)return;
  const target=this.owner,p=this.point;
  for(let i=0;i<data.length&&sim.grab===target;i+=3){
   p.x=data[i];p.y=data[i+1];sim.move(p,data[i+2])
  }
  data.length=0;this.owner=null
 }
}
const gripInput=new GripInput();
function beginGrab(id,b,p,time){
 gripInput.flush();gripInput.revision++;
 gesture={id,mode:'grab',start:p};
 sim.hold(b,p,selection,time,true);
 sim.remember150(selection)
}
function dragSelection(g,p,time){
 trackDrag(g,p);
 if(g.moved)gripInput.push(p,time)
}
let zoom=1,dpr=1,pinch=null,angle=0,force=9.81;
const bound=(v,a,b)=>Math.max(a,Math.min(v,b));
let lastCrop=-Infinity;
function camera(z,focus,screen){
 gripInput.flush();
 compute148?.invalidate();
 const w=world.clientWidth,h=world.clientHeight;
 const prev=zoom;
 zoom=bound(Math.round(z*100)/100,.5,2);
 const width=w/zoom,height=h/zoom;
 // Keep the floor in view, and zoom horizontally around the pointer.
 const dx=focus?screen.x/zoom-focus.x:(width-sim.w)/2;
 const dy=height-sim.h;
 const now=performance.now();
 if(zoom<prev||now-lastCrop>450)sim.crop=new WeakMap();
 lastCrop=now;
 sim.expand(width,height,dx,dy,zoom>prev);
 for(const b of selection)if(!sim.bodies.includes(b))selection.delete(b);
 $('ratio').textContent=Math.round(zoom*100)+'%';
 $('in').disabled=zoom>=2;$('out').disabled=zoom<=.5;
 mouse=null;
}
function setZoom(z){if(!gesture)camera(z)}
$('in').onclick=()=>setZoom(zoom+.1);
$('out').onclick=()=>setZoom(zoom-.1);
$('ratio').onclick=()=>setZoom(1);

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
 if(!available('gravity')){force=9.81;angle=0}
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
 compute148?.invalidate();$('dial').setPointerCapture(e.pointerId);turn(e)
};
$('dial').onpointermove=e=>{if($('dial').hasPointerCapture(e.pointerId))turn(e)};
$('dial').ondblclick=()=>{compute148?.invalidate();angle=0;gravity()};
$('dial').onkeydown=e=>{
 if(['ArrowLeft','ArrowRight','Home'].includes(e.key)){
  e.preventDefault();compute148?.invalidate();angle=e.key==='Home'?0:angle+(e.key==='ArrowRight'?-5:5);gravity()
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
  const next=bound(Math.round(Number(raw)*100)/100,0,1000);
  if(next!==force){compute148?.invalidate();force=next;gravity()}
 }
 formatForce()
};
input.onkeydown=e=>{
 e.stopPropagation();
 if(e.key==='Escape')formatForce();
 if(e.key==='Enter'||e.key==='Escape')input.blur()
};
function local(e){return {x:(e.clientX-view.left)*world.clientWidth/view.width,y:(e.clientY-view.top)*world.clientHeight/view.height}}
function toWorld(p){return {x:p.x/zoom,y:p.y/zoom}}
function point(e){return toWorld(local(e))}
function inField(p){return p.x>=0&&p.x<=sim.w&&p.y>=0&&p.y<sim.h}
function marquee(g,p){
 g.to=p;
 const left=Math.min(g.start.x,p.x),top=Math.min(g.start.y,p.y);
 const right=Math.max(g.start.x,p.x),bottom=Math.max(g.start.y,p.y);
 selection.clear();
 for(const b of g.base)if(sim.bodies.includes(b))selection.add(b);
 if(right-left+bottom-top<3/zoom)return;
 for(const b of sim.bodies){
  if(b.art.mesh){
   if(b.parts.slice(1).some(part=>{
    if(part.bounds.max.x<left||part.bounds.min.x>right||part.bounds.max.y<top||part.bounds.min.y>bottom)return false;
    return !part.axes.some(({x,y})=>{
     const v=part.vertices.map(p=>p.x*x+p.y*y),mid=x*(left+right)/2+y*(top+bottom)/2;
     const r=(Math.abs(x)*(right-left)+Math.abs(y)*(bottom-top))/2;
     return mid+r<Math.min(...v)||mid-r>Math.max(...v)
    })
   }))selection.add(b);
   continue
  }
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
function drawSelection(ctx){
 ctx.save();ctx.strokeStyle='#239bfb';ctx.lineWidth=2/zoom;
 for(const b of selection){
  if(!sim.bodies.includes(b)){selection.delete(b);continue}
  ctx.save();ctx.translate(b.position.x,b.position.y);ctx.rotate(b.angle);
  if(b.art.mesh){
   const d=b.art.s/Shapes.N;ctx.scale(d,d);ctx.lineWidth=2/zoom/d;
   ctx.stroke(Shapes.outline(b.art.mesh));ctx.restore();continue
  }
  const s=b.art.s+5/zoom;ctx.beginPath();
  if(b.label==='bomb')ctx.ellipse(0,0,s*.45*b.art.width,s*.45*b.art.height,0,0,Math.PI*2);
  else ctx.roundRect(-s*b.art.width/2,-s*b.art.height/2,s*b.art.width,s*b.art.height,s*(b.label==='brick'||b.label==='glass'?.1:.2));
  ctx.stroke();ctx.restore()
 }
 if(!tool&&editor==='pointer')for(const b of selection)drawHandles(ctx,b);
 if(gesture?.mode==='rotate')measurement(ctx,gesture.last,gesture.degrees+'°');
 if(gesture?.mode==='resize'){
  const box=Shapes.bounds(gesture.session.b);
  measurement(ctx,gesture.last,box.w,box.h)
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
 if(!available(kind)||labPlace(kind,p))return;
 if(kind==='nail'||kind==='balloon'){
  if(kind==='nail'){
   const old=sim.lab.joints.find(j=>!j.bodyA&&Math.hypot(p.x-j.pointA.x,p.y-j.pointA.y)<sim.size*.145);
   if(old){sim.lab.unhook(old);return}
  }
  const b=sim.pick(p);
  if(kind==='balloon'){
   const f=sim.balloonAt(p);
   if(f){sim.pop(f);return}
  }
  if(!b){toast('Выберите предмет на поле',1300);return}
  if(kind==='nail')sim.nail(b,p);else sim.balloon(b);
  return
 }
 if(kind==='wind'){puff(p);return}
 if(kind==='fire'){sim.flame(p.x,p.y,12,.24);return}
 if(sim.manualCount>=300&&!Lab.loose.includes(kind)&&!Lab.liquids.includes(kind)){toast('Уже создано 300 блоков');return}
 const placed=sim.add(kind,p.x,p.y,0,0,{...defaultOptions,settings:prefs[kind]});
 if(!placed)toast('Не удалось добавить предмет');
 else sim.pack()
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
 const dx=p.x-g.last.x,dy=p.y-g.last.y,dist=Math.hypot(dx,dy),step=sim.size*(Lab.liquids.includes(g.kind)?.33:brush.includes(g.kind)?.38:g.kind==='fire'?.16:g.kind==='brick'?1.29:1.04);
 for(let d=step;d<=dist;d+=step){
  g.last={x:g.last.x+step*dx/dist,y:g.last.y+step*dy/dist};
  if(inField(g.last))place(g.kind,g.last)
 }
}
function bendStroke(g,p,finish=false){
 const h=g.grip;
 if(g.done||!Shapes.pullHandle(sim,h,p))return;
 const dist=h.target-h.origin;
 if(!g.moved&&Math.abs(dist)<(h.r.cloud?.035:.25))return;
 if(!g.moved){compute148.invalidate();g.moved=true}
 // Resample a fast flick so pointer event frequency does not decide the break.
 if(h.r.cloud){
  // Move to the actual cursor coordinate, including fractions of a cell.
  // Limit travel within the solver; only the last pose needs a new hull.
  const x=h.target*h.ux,y=h.target*h.uy,ax=g.u||0,ay=g.v||0;
  const length=Math.hypot(x-ax,y-ay);
  if(length<.0001)return;
  const steps=Math.min(48,Math.ceil(length));
  for(let i=1;i<=steps;i++){
   const u=ax+(x-ax)*i/steps,v=ay+(y-ay)*i/steps;
   h.target=Math.hypot(u,v);h.ux=h.target?u/h.target:0;h.uy=h.target?v/h.target:1;
   const count=sim.bodies.length;
   if(Shapes.stepBeam(sim,h.b,h.r,h,i<steps)){
    g.done=true;toast(sim.bodies.length===count?'Стенка разорвана. Можно продолжить сгиб.':'Частей после разрыва — '+(1+sim.bodies.length-count),1500);break
   }
   if(h.r.blocked){toast('Для разрыва освободите место на поле',1700);break}
  }
  g.u=x;g.v=y;return
 }
 const goal=h.target;
 let y=g.applied??h.origin;
 for(let i=0;i<32&&(Math.abs(goal-y)>=1||finish&&Math.abs(goal-y)>.01);i++){
  y+=Math.max(-1,Math.min(1,goal-y));h.target=y;
  const count=sim.bodies.length;
  const more=i<31&&(Math.abs(goal-y)>=1||finish&&Math.abs(goal-y)>.01);
  if(Shapes.stepBeam(sim,h.b,h.r,h,more)){
   g.done=true;toast('Частей после разрыва — '+(1+sim.bodies.length-count),1500);break
  }
  if(h.r.blocked){toast('Для разрыва освободите место на поле',1700);break}
 }
 g.applied=y
}
function deformStroke(g,p,final=false){
 if(g.done||!final&&Math.hypot(p.x-g.last.x,p.y-g.last.y)<1/zoom)return;
 const result=Shapes.displace(sim,g.b,g.last,p,g.width/2);
 g.last=p;
 if(!result)return;
 compute148.invalidate()
 if(result!=='moved'){
  g.done=true;toast(result==='blocked'?'Для разрыва освободите место на поле':'Материал разорван',1600)
 }
}
function fingerStroke(g,p,time,final=false){
 // Treat tiny mouse events as one stroke. A flick between two frames
 // still reaches the solver even when the pointer has already lifted.
 if(!final&&Math.hypot(p.x-g.last.x,p.y-g.last.y)<1/zoom)return;
 if(sim.pushFinger(g.last,p,g.width/2,time-g.time))compute148.invalidate()
 g.last=p;g.time=time
}
world.addEventListener('pointerdown',e=>{
 ashAudio.unlock();
 if(expanded){expanded=false;refreshOptions(true)}
 if(!$('progress').hidden){dialog();return}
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
 if(e.button===0&&e.altKey&&b&&!tool&&editor==='pointer'){
  if(!selection.has(b)){selection.clear();selection.add(b)}
  gesture={id,mode:'duplicate',start:p};world.style.cursor='copy';return
 }
 if(e.button===1||e.altKey){
  gesture={id,mode:'pan',focus:p};world.style.cursor='grabbing';return
 }
 if(editor==='deform'){
  if(!Shapes.deformable(b)||b.isStatic||b.pocket){toast('Начните движение внутри твёрдой детали.',1800);return}
  gesture={id,mode:'deform',b,last:p,width:penWidth()};return
 }
 if(editor==='bend'){
  const grip=b&&Shapes.bendHandle(sim,b,p);
  if(!grip){toast('Выберите деталь покрупнее. Устройства и частицы не сгибаются.',1800);return}
  gesture={id,mode:'bend',grip};return
 }
 if(editor==='finger'){
  if(sim.paused){toast('Снимите паузу, чтобы толкать материалы',1600);return}
  gesture={id,mode:'finger',width:penWidth(),last:p,time:e.timeStamp};
  return
 }
 const corner=handleAt(p,e.pointerType==='touch'?15:9);
 if(corner){
  compute148.invalidate();
  if(corner.rotate){
   gesture=startTurn(id,p);world.style.cursor=corner.cursor;return
  }
  sim.unpack(corner.b);
  gesture={id,mode:'resize',session:Shapes.startResize(sim,corner.b,corner.sx,corner.sy),last:p,start:p};
  world.style.cursor=corner.cursor;return
 }
 if(shapeMode(editor)){
  compute148?.invalidate();gesture={id,mode:editor,kind:ink,width:editor==='line'?penWidth():0,points:[p],last:p};
  gesture.box=editor==='line'?lineAt(gesture,p,e.shiftKey):boxAt(gesture,p,e.shiftKey);return
 }
 if(editor!=='pointer'&&!e.shiftKey){
  compute148?.invalidate();gesture={id,mode:editor,kind:ink,width:penWidth(),points:[p],last:p};
  if(editor==='eraser')mark(gesture,p);
  return
 }
 if(e.shiftKey&&editor==='eraser')choose(null);
 if(!tool&&!e.shiftKey){
  const f=sim.balloonAt(p);
  if(f){compute148?.invalidate();sim.pop(f);return}
 }
 if(tool&&!e.shiftKey){
  if(tool==='rope'){
   if(b){compute148?.invalidate();gesture={id,mode:'rope',from:b,to:p}}else toast('Начните на первом предмете',1200);
   return
  }
  compute148?.invalidate();
  if(oneClick.includes(tool)){place(tool,p);return}
  gesture={id,mode:'paint',last:p,kind:tool,time:e.timeStamp};if(tool!=='wind')place(tool,p);return
 }
 if(e.shiftKey&&tool)choose(null);
 if(b){
  if(e.shiftKey){
   if(selection.has(b))selection.delete(b);else selection.add(b);return
  }
  if(!selection.has(b)){selection.clear();selection.add(b)}
  const nails=sim.lab.nails(b);
  if(nails.length){
   if(nails.length===1){
    const pin=nails[0];
    gesture={id,mode:'swing',pin,start:p,previous:Math.atan2(p.y-pin.pointA.y,p.x-pin.pointA.x),spin:0}
   }
   return
  }
  if(b.isStatic&&!b.isSensor){toast('Чтобы освободить предмет, нажмите на него инструментом «Гвоздь»');return}
  beginGrab(id,b,p,e.timeStamp);world.style.cursor='grabbing'
 }else{
  if(!e.shiftKey)selection.clear();
  gesture={id,mode:'select',base:[...selection],start:p,to:p,last:p,time:e.timeStamp}
 }
});
window.addEventListener('pointermove',e=>{
 if(touches.has(e.pointerId))touches.set(e.pointerId,local(e));
 if(pinch){
  if(touches.size===2){let m=pinchMetrics();camera(pinch.z*m.d/pinch.d,pinch.focus,m);pinch.focus=toWorld(m)}
  return
 }
 if(gesture&&e.pointerId!==gesture.id)return;
 const p=point(e);mouse=inField(p)&&(gesture||e.target===world)?p:null;
 if(!gesture){if(mouse&&!tool&&editor==='pointer')world.style.cursor=e.altKey&&sim.pick(p)?'copy':handleAt(p)?.cursor||(sim.balloonAt(p)?'pointer':sim.pick(p)?'grab':'default');return}
 switch(gesture.mode){
  case 'deform':deformStroke(gesture,p);break;
  case 'bend':bendStroke(gesture,p);break;
  case 'finger':fingerStroke(gesture,p,e.timeStamp);break;
  case 'line':gesture.box=lineAt(gesture,p,e.shiftKey);gesture.last=p;break;
  case 'rectangle':case 'ring':case 'ellipse':gesture.box=boxAt(gesture,p,e.shiftKey);gesture.last=p;break;
  case 'rotate':trackDrag(gesture,p);turnSelection(gesture,p,e.shiftKey);break;
  case 'resize':trackDrag(gesture,p);gesture.last=p;Shapes.resize(sim,gesture.session,p,e.shiftKey);sim.carry();break;
  case 'swing':trackDrag(gesture,p);swing(gesture,p);sim.carry();break;
  case 'pencil':case 'eraser':mark(gesture,p);break;
  case 'rope':gesture.to=p;break;
  case 'shelf':moveShelfDrag(gesture,e,p);break;
  case 'pan':sim.expand(sim.w,sim.h,p.x-gesture.focus.x,p.y-gesture.focus.y);gesture.focus=p;break;
  case 'select':
   if(gesture.mode==='select')marquee(gesture,p);
   break;
  case 'duplicate':dragCopy(gesture,p);break;
  case 'grab':if(e.altKey)changeToCopy(gesture,p);else dragSelection(gesture,p,e.timeStamp);break;
  case 'paint':stroke(gesture,p,e.timeStamp);break
 }
});
function end(e){
 sim.dirtyField=true;
 if(e&&touches.delete(e.pointerId)&&!touches.size)pinch=null;
 if(!gesture||e&&e.pointerId!==gesture.id)return;
 const g=gesture;gesture=null;
 if(g.mode==='bend'&&!g.grip.existed&&!g.moved&&(!e||e.type!=='pointerup'))delete g.grip.b.art.flex;
 if(g.mode==='shelf'){finishShelfDrag(g,e);mouse=null;return}
 if(e?.type==='pointerup'){
  const p=point(e);
  if(g.mode==='bend'){
   bendStroke(g,p,true);
   if(!g.moved&&!g.grip.existed)delete g.grip.b.art.flex
  }
  if(g.mode==='deform')deformStroke(g,p,true);
  if(g.mode==='finger')fingerStroke(g,p,e.timeStamp,true);
  if(g.mode==='rotate'||g.mode==='resize')trackDrag(g,p);
  if(shapeMode(g.mode)){
   const opts={...defaultOptions,settings:prefs[g.kind]};
   const placed=g.mode==='line'?Shapes.draw(sim,g.kind,[g.points[0],lineAt(g,p,e.shiftKey)],g.width,false,opts)
     :Shapes.create(sim,g.kind,g.mode,boxAt(g,p,e.shiftKey),opts);
   if(!placed)toast('Не удалось добавить предмет');
   else sim.experiment?.('draw',g.mode)
  }else if(g.mode==='rotate'){
   turnSelection(g,p,e.shiftKey)
  }else if(g.mode==='resize'){
   if(Math.hypot(p.x-g.start.x,p.y-g.start.y)>.5/zoom)Shapes.resize(sim,g.session,p,e.shiftKey)
  }else if(g.mode==='swing'){
   if(!sim.paused)RigidBodies.Body.setAngularVelocity(g.pin.bodyB,g.spin)
  }else if(g.mode==='pencil'||g.mode==='eraser'){
   mark(g,p);
   if(g.mode==='pencil'&&!Shapes.draw(sim,g.kind,g.points,g.width,fillShape,{...defaultOptions,settings:prefs[g.kind]}))toast('Не удалось добавить предмет');
   else if(g.mode==='pencil')sim.experiment?.('draw',g.mode)
  }else if(g.mode==='rope'){
   if(!sim.lab.connect(g.from,sim.pick(p),prefs.rope))toast('Потяните к другому предмету',1300)
  }else if(g.mode==='paint'){stroke(g,p,e.timeStamp);if(g.kind==='wind'&&inField(p))puff(p)}
  else if(g.mode==='select')marquee(g,p);
  else if(g.mode==='duplicate')dragCopy(g,p);
  else if(g.mode==='grab'){
   if(e.altKey)changeToCopy(g,p);else dragSelection(g,p,e.timeStamp)
  }
 }
 if(g.mode==='grab'){gripInput.flush();gripInput.revision++}
 if(g.mode==='grab'&&sim.grab?.waiting){
  sim.release();mouse=null;syncTools();return
 }
 if(g.batch)sim.checkMotor();
 sim.release(e?.type==='pointerup'?e.timeStamp:Infinity);sim.carry();sim.pack();mouse=null;
 syncTools()
}
window.addEventListener('pointerup',end);
window.addEventListener('pointercancel',end);
window.addEventListener('blur',()=>{end();sim.finalSweep=null;mouse=null;touches.clear();pinch=null});
window.addEventListener('keydown',e=>{
 if(e.target?.isContentEditable||['INPUT','TEXTAREA','SELECT'].includes(e.target?.tagName))return;
 if(book.open&&!offer.open&&['ArrowLeft','ArrowRight'].includes(e.key)){
  e.preventDefault();turnPage(e.key==='ArrowRight'?1:-1);return
 }
 if(shop.open||book.open||offer.open||adBusy)return;
 if(e.code==='Space'&&e.target?.tagName==='BUTTON'&&e.target.matches(':focus-visible'))return;
 if((e.ctrlKey||e.metaKey)&&!e.altKey){
  if(e.target?.isContentEditable||['INPUT','TEXTAREA','SELECT'].includes(e.target?.tagName))return;
  const code=e.code||'Key'+e.key?.toUpperCase();
  if(!e.shiftKey&&['KeyC','KeyV'].includes(code)){
   if(gesture||pinch||!$('progress').hidden)return;
   e.preventDefault();
   if(e.repeat)return;
   if(code==='KeyC')copySelected();
   else pasteSelected()
  }
  return
 }
 if(e.repeat||e.altKey||e.ctrlKey||e.metaKey)return;
 if(e.code==='KeyH'){e.preventDefault();toggleGrip();return}
 if(e.code==='KeyI'||e.code==='KeyT'){
  e.preventDefault();flipCompute148(e.code==='KeyI');return
 }
 if(e.code==='KeyB')mode('ellipse');
 if(e.code==='KeyO')mode('ring');
 if(e.code==='KeyR')mode('rectangle');
 if(e.code==='KeyL')mode('line');
 if(e.code==='KeyP')mode('pencil');
 if(e.code==='KeyV')mode('pointer');
 if(e.code==='KeyF')mode('finger');
 if(e.code==='KeyM')ashAudio.toggle();
 if(e.code==='KeyW'&&!e.target?.isContentEditable&&!['INPUT','TEXTAREA','SELECT'].includes(e.target?.tagName))nextRenderer();
 if(e.code==='KeyD')mode('deform');
 if(e.code==='KeyG')mode('bend');
 if(e.code==='KeyE')mode('eraser');
 if(e.code==='Space'){e.preventDefault();toggle()}
 if(e.code==='Escape'){end();selection.clear();choose(null)}
 if(e.code==='Delete'||e.code==='Backspace'){
  e.preventDefault();end();if(selection.size)compute148?.invalidate();for(const b of selection)sim.remove(b);selection.clear()
 }
 if(e.key==='+'||e.key==='=')setZoom(zoom+.1);
 if(e.key==='-')setZoom(zoom-.1);
 if(e.key==='0')setZoom(1)
});
world.oncontextmenu=e=>{e.preventDefault();if(tool||editor!=='pointer'){end();choose(null)}else{let b=sim.pick(point(e));if(b){compute148?.invalidate();if(selection.has(b)){for(const a of selection)sim.remove(a);selection.clear()}else sim.remove(b)}}};
world.onpointerleave=()=>{if(!gesture)mouse=null};
window.addEventListener('resize',resize);
const reducedMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)');
resize();shelf();syncTools();updateAward();gravity();formatForce();
BookInk.step(0,sim.engine.gravity,true);
const meter=new FrameMeter();
let woodRenderer=null,woodDevice=null,lastRenderInfo=-Infinity,renderReason='';
let directDevice=null,requested='webgl2',presented='',directFault='',hybridFault='';
function rendererLabel(){
 const mode=presented||(requested==='r2'?'r2':woodRenderer?'webgl2':'canvas');
 return mode==='r2'?'Renderer 2.0':mode==='webgl2'?'Hybrid WebGL':'Canvas 2D'
}
function route(mode,reason=''){
 if(presented===mode&&renderReason===reason)return;
 presented=mode;renderReason=reason;
 const active=mode!=='canvas',btn=$('renderer'),name=rendererLabel();
 btn.textContent=mode==='r2'?'R 2.0':mode==='webgl2'?'Hybrid':'Canvas';
 btn.title=name+(reason?' · '+reason:'')+' · Сменить режим (W)';
 btn.setAttribute('aria-label',btn.title);btn.setAttribute('aria-pressed',String(active));
 btn.dataset.requested=requested;btn.dataset.actual=mode;
 $('renderInfo').dataset.gl=String(active);
 $('renderMode').textContent=name+(reason?' · '+reason:'');
 $('renderWork').textContent='';$('fireInfo').hidden=true;
 lastRenderInfo=-Infinity;
 if(directDevice){
  directDevice.canvas.hidden=mode!=='r2';
  if(mode!=='r2'){
   directDevice.dropBack();directDevice.force=true;world.style.opacity=''
  }
 }
 const device=mode==='r2'?directDevice:woodRenderer;
 if(meter.gpu.device!==device){
  meter.gpu.device=device;meter.gpu.reset()
 }
}
function rendererError(reason,device){
 if(device&&woodDevice!==device)return;
 hybridFault=String(reason).slice(0,100);
 woodRenderer=woodDevice=null;
 route('canvas',hybridFault);
 console.warn('WebGL 2',reason);
 toast('WebGL 2 недоступен. Включён Canvas 2D',3400)
}
function hybrid(){
 if(hybridFault||requested==='canvas')return;
 try{
  if(!woodDevice){
   const d=woodDevice=new WoodGL(rendererError);
   d.onFireFallback=()=>toast('Огонь отрисовывается через Canvas',3200);
   d.canvas.addEventListener('webglcontextrestored',()=>{
    if(!woodDevice){hybridFault='';invalidateScreen()}
   })
  }
  woodRenderer=woodDevice
 }catch(e){rendererError(e.message)}
}
function switchRenderer(mode,initial=false){
 compute148?.invalidate();
 if(compute148?.dryFrame)compute148.dryFrame.valid=false;
 if(!initial)invalidateScreen();
 requested=mode;woodRenderer=null;hybridFault='';directFault='';
 if(mode==='r2'){
  try{
   directDevice??=new Renderer2(world,reason=>{
    directFault=reason;invalidateScreen();meter.reset()
   });
   directDevice.force=true;
   if(directDevice.failed)directFault='Контекст недоступен'
  }catch(e){directFault=e.message}
 }else if(directDevice){
  directDevice.releaseScene()
 }
 if(mode==='webgl2'||directFault)hybrid();
 presented='';
 route(mode==='r2'&&!directFault?'r2':woodRenderer?'webgl2':'canvas',directFault||hybridFault);
 meter.reset();
 if(!initial)remember('woodRenderer147',mode)
}
function nextRenderer(){switchRenderer(requested==='canvas'?'webgl2':requested==='webgl2'?'r2':'canvas')}
$('renderer').onclick=nextRenderer;
const renderChoice=new URLSearchParams(location.search).get('renderer')||read('woodRenderer147');
switchRenderer(renderChoice==='canvas'?'canvas':renderChoice==='r2'?'r2':'webgl2',true);
const params148=new URLSearchParams(location.search);
const gripButton=$('gripMode');
function showGrip(){
 const free=sim.freeGrip;
 gripButton.setAttribute('aria-pressed',String(free));
 gripButton.title=(free?'Свободный захват · вернуть жёсткий':'Жёсткий захват · разрешить вращение')+' (H)';
 gripButton.querySelector('span').textContent=free?'Свободный':'Жёсткий'
}
function toggleGrip(){
 sim.setFreeGrip(!sim.freeGrip);
 remember('grip1581',sim.freeGrip?'free':'fixed');
 showGrip();
 toast(sim.freeGrip?'Свободный захват · предмет вращается вокруг точки захвата':'Жёсткий захват · угол зафиксирован',1800)
}
const gripChoice=params148.get('grip');
sim.setFreeGrip((['free','fixed'].includes(gripChoice)?gripChoice:read('grip1581'))!=='fixed');
gripButton.onclick=toggleGrip;showGrip();
function option148(k){
 const value=params148.get(k);
 // Preserve explicit choices, including the saved off state.
 return value==='1'||value!=='0'&&read(k+'148')!=='0'
}
const simdButton148=$('simd148'),threadButton148=$('worker148');
const hints148=[simdButton148.title,threadButton148.title];
function showCompute148(d){
 meter.gpu.computeChanged(d);
 simdButton148.setAttribute('aria-pressed',String(d.vector));
 threadButton148.setAttribute('aria-pressed',String(d.threaded));
 threadButton148.textContent=d.worker&&!d.running&&!d.hidden?'Запуск…':'Worker';
 const msg=d.status;
 $('computeMode148').textContent=d.label+(msg?' · '+msg:'');
 for(const [i,btn] of [simdButton148,threadButton148].entries()){
  btn.title=hints148[i]+' · '+d.label+(msg?' · '+msg:'');
  btn.dataset.error=String(i?!!d.reason:d.simd&&!d.vector&&!d.hidden)
 }
 if(msg&&!d.hidden&&(d.reason||d.simd&&!d.vector&&(!d.worker||d.running)))toast(d.label+' · '+msg,3200)
}
function flipCompute148(vector){
 const d=compute148;
 d.set(vector?!d.simd:d.simd,vector?d.worker:!d.worker);
 remember(vector?'simd148':'worker148',(vector?d.simd:d.worker)?'1':'0')
}
compute148=new Compute148(showCompute148);
simdButton148.onclick=()=>flipCompute148(true);
threadButton148.onclick=()=>flipCompute148(false);
compute148.set(option148('simd'),option148('worker'));
let lastComputeInfo148=-Infinity;
function updateCompute148(){
 const d=compute148,{calls,sent,done,applied,dropped,fallback}=d.stats,m=d.sample;
 $('computeWork148').textContent=' · SIMD '+calls+' · Worker '+applied+'/'+done+'/'+sent+
  ' (применено/готово/отправлено) · Отброшено '+dropped+' · Резерв '+fallback+
  (m.used?' · Расчёт '+m.workerMs.toFixed(1)+' мс · Упаковка '+m.pack.toFixed(1)+' мс · Ожидание '+m.wait.toFixed(1)+' мс · '+Math.round(m.bytes/1024)+' КиБ':
   d.threaded?' · Нет задания':'')
}
// Moving a grip only updates its next target. Edits can change geometry
// immediately, so no replies computed before such an event may be used.
window.addEventListener('pointermove',()=>{
 if(compute148.pending&&gesture&&gesture.mode!=='grab')compute148.invalidate()
},true);
for(const type of ['pointerdown','pointerup','pointercancel','contextmenu','input','change','keydown','wheel']){
 document.addEventListener(type,()=>{
  gripInput.flush();
  if(compute148.pending)compute148.invalidate()
 },true)
}
const timing=new Kubiki2.Clock();
const frameBudget=1000/60;
// Slow decay of recent peaks protects presentation immediately after
// a costly split or worker reply. A pause invalidates the prediction.
let recentStep=frameBudget,recentPaint=frameBudget;

globalThis.KubikiBeta={get sim(){return sim},timing,version:'v2b2.1'};
let last=performance.now(),clockRevision=0;
const editModes=new Set(['duplicate','resize','rotate','eraser','swing','bend','deform']);
function holdsClock152(){return drawing(gesture?.mode)||editModes.has(gesture?.mode)}
function suspended(){return document.hidden||shop.open||book.open||offer.open||adBusy}
document.addEventListener('visibilitychange',()=>{
 gripInput.flush();
 const now=performance.now();
 if(document.hidden&&!sim.paused&&!holdsClock152()&&!shop.open&&!book.open&&!offer.open&&!adBusy)
  timing.suspend();
 last=now;clockRevision++;
 compute148.visibility(document.hidden);meter.reset()
});
function receiveCommands(){
 gripInput.flush();
 if(gesture?.mode==='paint'&&brush.includes(gesture.kind)&&mouse&&!sim.paused&&sim.t>=(gesture.flowAt||0)){
  const k=gesture.kind;
  if(Lab.liquids.includes(k))sim.water.stream(mouse.x,mouse.y,sim.size,sim.engine.gravity,k);
  else if(Lab.loose.includes(k)){sim.lab.pour(k,mouse.x,mouse.y,3,prefs.sand.moisture/100);gesture.flowAt=sim.t+.05}
  else if(!oneClick.includes(k))sim.lab.cast(k,mouse,prefs[k])
 }
 if(gesture?.mode==='paint'&&gesture.kind==='fire'&&mouse&&!sim.paused)sim.flame(mouse.x,mouse.y,3,.18);
 if(gesture?.mode==='paint'&&gesture.kind==='wind'&&mouse&&!sim.paused)puff(mouse);
}
// Keep controls out of the scene framebuffer. A single selection uses
// a small crop which moves with the object. No backing store when idle.
let controlsCanvas=null;
const selectedFrame={};
function paintTools(hover){
 const preview=hover&&mouse;
 if(!selection.size&&!preview&&editor==='pointer'&&!['rope','select','rotate','resize'].includes(gesture?.mode)){
  if(controlsCanvas){
   controlsCanvas.remove();controlsCanvas.width=controlsCanvas.height=1;
   controlsCanvas=null;selectedFrame.b=selectedFrame.path=null
  }
  return
 }
 const layer=controlsCanvas??=document.createElement('canvas');
 if(!layer.parentNode){
  layer.setAttribute('aria-hidden','true');
  layer.style.cssText='position:absolute;pointer-events:none';
  world.after(layer)
 }
 let x=0,y=0,w=world.width,h=world.height,focus;
 const z=dpr*zoom;
 if(selection.size===1&&!preview&&editor==='pointer'&&(!gesture||gesture.mode==='grab')){
  const b=selection.values().next().value;
  if(b.label!=='magnet'){
   if(!tool&&sim.bodies.includes(b)&&!b.art.flex)focus=b;
   const box=Shapes.bounds(b);
   const radius=Math.hypot(Math.max(-box.x,box.x+box.w),Math.max(-box.y,box.y+box.h));
   const span=Math.ceil((radius*z+16*dpr)/64)*128;
   if(Number.isFinite(span)&&span>0){
    w=Math.min(w,span);h=Math.min(h,span);
    x=bound(Math.round(b.position.x*z-w/2),0,world.width-w);
    y=bound(Math.round(b.position.y*z-h/2),0,world.height-h)
   }
  }
 }
 // Cache selection artwork independently from its screen position.
 const f=selectedFrame;
 if(focus){
  const o=focus.art,px=focus.position.x*z-x,py=focus.position.y*z-y;
  const path=o.mesh?Shapes.outline(o.mesh):null;
  const reuse=f.b===focus&&f.path===path&&f.x===px&&f.y===py&&f.a===focus.angle&&f.z===z&&
   f.w===w&&f.h===h&&f.s===o.s&&f.width===o.width&&f.height===o.height&&
   f.dpr===dpr&&f.vw===view.width&&f.vh===view.height;
  f.b=focus;f.path=path;f.x=px;f.y=py;f.a=focus.angle;f.z=z;f.w=w;f.h=h;
  f.s=o.s;f.width=o.width;f.height=o.height;f.dpr=dpr;f.vw=view.width;f.vh=view.height;
  if(reuse){
   if(f.left!==x)layer.style.left=x*view.width/world.width+'px';
   if(f.top!==y)layer.style.top=y*view.height/world.height+'px';
   f.left=x;f.top=y;return
  }
  f.left=x;f.top=y
 }else f.b=f.path=null;
 if(layer.width!==w)layer.width=w;
 if(layer.height!==h)layer.height=h;
 const sx=view.width/world.width,sy=view.height/world.height;
 layer.style.left=x*sx+'px';layer.style.top=y*sy+'px';
 layer.style.width=w*sx+'px';layer.style.height=h*sy+'px';
 const ctx=layer.getContext('2d');
 ctx.resetTransform();ctx.clearRect(0,0,w,h);ctx.setTransform(z,0,0,z,-x,-y);
 if(preview)Art.previewTool(ctx,sim,{...mouse,kind:hover});
 if(tool==='magnet'&&mouse&&(!gesture||gesture.mode==='shelf'))Art.range(ctx,mouse,sim.size*defaultOptions.radius,zoom);
 for(const b of selection)if(b.label==='magnet')Art.range(ctx,b.position,sim.size*b.art.radius,zoom);
 if(gesture?.mode==='rope'){
  ctx.beginPath();ctx.moveTo(gesture.from.position.x,gesture.from.position.y);ctx.lineTo(gesture.to.x,gesture.to.y);
  ctx.strokeStyle='#ad7742';ctx.lineWidth=4/zoom;ctx.stroke()
 }
 drawSelection(ctx);drawTip(ctx);
 }
function activeRenderer(){
 return requested==='r2'&&!directFault&&!meter.map&&!meter.metal?directDevice:woodRenderer
}
// Retain the completed framebuffer, never a worker's uncommitted stage.
// Input may edit a paused world without advancing simulation time.
let screenEpoch=0,paintedEpoch=-1,lastScene=null,lastCount=-1,lastRevision=-1;
let lastWidth,lastHeight,lastScale,lastMode,lastTime,lastWater,lastBed;
function invalidateScreen(){screenEpoch++}
for(const type of ['pointerdown','pointerup','pointercancel','pointerleave','click','input','change',
 'keydown','keyup','wheel','resize','visibilitychange','pageshow','contextrestored','fullscreenchange'])
 window.addEventListener(type,invalidateScreen,{capture:true,passive:true});
window.addEventListener('pointermove',()=>{
 if(gesture||tool||editor!=='pointer'||selection.size)invalidateScreen()
},{capture:true,passive:true});
document.fonts?.addEventListener?.('loadingdone',invalidateScreen);
async function frame(now){
 const entry=performance.now();
 try{await renderFrame152(now)}
 catch(error){
  invalidateScreen();compute148.invalidate(true);meter.suspend();
  console.error('Ошибка игрового кадра',error)
 }finally{
  const row=meter.pending;
  if(row?.time===now){row.enter=entry;row.exit=performance.now()}
  sim.profile=null;requestAnimationFrame(frame)
 }
}
async function renderFrame152(now){
 const start=performance.now(),elapsed=Math.max(0,start-last);last=start;
 if(suspended()){timing.suspend();meter.suspend();return}
 const clock=meter.enabled?meter.start(now,sim):null;
 if(clock)clock.monitor=performance.now()-clock.begin;
 if(!sandboxMode&&!sim.paused)BookInk.step(elapsed/1000,sim.engine.gravity,reducedMotion?.matches);
 const begin=performance.now();
 const playing=!sim.paused&&!holdsClock152();
 let steps=0;
 if(!playing)timing.suspend();
 else{
  if(timing.last===null)recentStep=recentPaint=frameBudget;
  steps=timing.advance(start,()=>{
   receiveCommands();
   const t=clock&&performance.now();
   sim.tick();
   if(clock)clock.physics+=performance.now()-t
  },Infinity,()=>performance.now()-begin>=frameBudget,()=>{
   const used=performance.now()-start;
   return used+Math.max(recentStep,used/2)+recentPaint+2<frameBudget
  })
 }
 const paint=performance.now();
 if(steps)recentStep=Math.max((paint-begin)/steps,recentStep*.9);
 if(clock){
  clock.ticks=steps;clock.wall=playing?timing.elapsedMs:0;
  clock.lost=playing?timing.droppedMs:0;clock.lostTotal=timing.droppedTotalMs
 }
 const retain=sim.paused&&!gesture&&!justWon&&!meter.map&&!meter.metal;
 if(retain&&paintedEpoch===screenEpoch&&lastScene===sim&&lastCount===sim.bodies.length&&lastRevision===clockRevision&&
    lastWidth===world.width&&lastHeight===world.height&&lastScale===zoom&&lastTime===sim.t&&
    lastWater===sim.water.revision&&lastBed===sim.pbd.revision&&lastMode===presented){
  if(clock){
   clock.retained=true;clock.cpu=new Paint157();clock.cpu.finish();
   meter.gpu.begin(clock,null);
   meter.end(sim,performance.now(),ctx,zoom)
  }
  return
 }
 const epoch=screenEpoch;
 paintedEpoch=-1;
 compute148.dry=!meter.map&&!meter.metal;
 compute148.selected=selection;
 compute148.viewEpoch=clockRevision;
 if(await presentFrame(now,clock)&&retain){
  paintedEpoch=epoch;lastScene=sim;lastCount=sim.bodies.length;lastRevision=clockRevision;
  lastWidth=world.width;lastHeight=world.height;lastScale=zoom;lastTime=sim.t;
  lastWater=sim.water.revision;lastBed=sim.pbd.revision;lastMode=presented
 }
 const end=performance.now();
 recentPaint=Math.max(end-paint,recentPaint*.9);
 if(playing&&end-start<frameBudget)sim.p2.world.materials.spare(sim.p2.rt)
}
// The current world is borrowed until this presentation completes.
// No second rAF or fixed step may run while the worker owns a fire plan.
async function presentFrame(now,clock){
 if(sim.paused&&!sim.orderly&&sim.bodies.length>=12&&sim.dirtyField){sim.dirtyField=false;sim.checkField()}
 if(justWon&&!gesture){shelf();refreshOptions(true);justWon=false}

 refreshOptions();
 if(clock?.epoch!==meter.epoch||!meter.enabled)clock=null;
 const paintStart=clock&&performance.now();
 let hover=gesture?.mode==='shelf'?(gesture.over&&!parcels.has(gesture.kind)?gesture.kind:null):gesture||editor!=='pointer'?null:tool;
 ctx.setTransform(dpr*zoom,0,0,dpr*zoom,0,0);
 let work,completed=false;
 const desired=requested==='r2'&&!directFault&&!meter.map&&!meter.metal;
 let reason=desired?'':directFault||'режим диагностики';
 const direct=desired;
 if(clock){
  meter.gpu.begin(clock,direct?directDevice:woodRenderer);
  globalThis.paint157=clock.cpu=new Paint157()
 }
 try{
  if(direct){
   try{
    if(compute148.dryFrame)compute148.dryFrame.valid=false;
    work=compute148.draw(ctx,sim,null,null,directDevice,activeRenderer);
    if(work)await work;
    if(!compute148.sample.cancelled&&activeRenderer()===directDevice){
     route('r2');
     // Keep transient diagnostic switches cheap. Drop old staging
     // storage only after a sustained return to direct presentation.
     if(++directDevice.consecutive===45){
      if(compute148.stage){
       compute148.stage.canvas.width=compute148.stage.canvas.height=1;
       compute148.stage=null
      }
      woodDevice?.releaseScene()
     }
    }
   }catch(e){
    reason=directFault=e.message||'Ошибка WebGL';console.warn('Renderer 2.0',e);
    work=null
   }
  }
  if(!direct||reason){
   if(directDevice)directDevice.consecutive=0;
   if(requested!=='canvas'&&!woodRenderer)hybrid();
   const mode=woodRenderer?'webgl2':'canvas';
   if(mode!==presented){
    if(compute148.dryFrame)compute148.dryFrame.valid=false;
    if(directDevice){directDevice.force=true;directDevice.dropSand()}
   }
   route(mode,hybridFault||(requested==='r2'?reason:''));
   work=compute148.draw(ctx,sim,null,clock&&meter.metal,woodRenderer,activeRenderer)
  }
  if(work&&(!direct||reason)){
   // The next commands can arrive in a different task. Do not include
   // the wait in the GL timer or in CPU drawing time.
   if(clock)meter.gpu.timer?.close(true);
   await work
  }
  completed=!suspended()&&!(work&&compute148.sample.cancelled)
 }finally{
  if(clock){
   clock.cpu.finish();globalThis.paint157=null;
   meter.gpu.finish(clock,completed)
  }
 }
 if(!completed){meter.suspend();return}

 if(clock?.epoch!==meter.epoch||!meter.enabled)clock=null;
 const infoStart=clock&&performance.now();
 if(clock){
  const job=compute148.sample;
  clock.wait=job.wait||0;
  if(job.used){clock.workerMs=job.workerMs;clock.pack=job.pack}
 }
 if(clock&&!meter.snapshot&&now-lastComputeInfo148>=200){lastComputeInfo148=now;updateCompute148()}
 if(clock&&presented==='r2'&&!meter.snapshot&&now-lastRenderInfo>=200){
  lastRenderInfo=now;
  const d=directDevice;
  $('renderWork').textContent=d.passes+' · GL '+d.calls+' · загрузок '+d.uploads+
   ' · вершины '+d.streamBytes+' Б'+(clock.localReasons?' · '+clock.localReasons:'')
 }else if(clock&&presented!=='r2'&&woodRenderer&&!meter.snapshot&&now-lastRenderInfo>=200){
  lastRenderInfo=now;
  const status=woodRenderer.fireFault?'Canvas · '+woodRenderer.fireFault:woodRenderer.fireDrawn?'GPU':'—';
  $('fireInfo').hidden=false;
  $('fireInfo').textContent='Огонь · '+status+'　 Ячеек из кеша · '+woodRenderer.materialHits;
  const d=woodRenderer.stats;
  $('renderWork').textContent=['Грани '+woodRenderer.batched,'Волокна '+woodRenderer.marks,
   d.hot&&'Жар '+d.hot,d.shadow&&'Тени '+d.shadow,d.fx&&'Эффекты '+d.fx,
   d.smoke&&'Дым '+d.smoke,d.acid&&'Кислота '+d.acid,d.fields&&'Песок '+d.fields].filter(Boolean).join(' · ')
 }
 if(clock)clock.infoMs=performance.now()-infoStart;
 paintTools(hover);
 if(clock){
  clock.cpu.ui=performance.now()-infoStart-clock.infoMs;
  meter.end(sim,paintStart,ctx,zoom)
 }
 return true
}
requestAnimationFrame(frame)


// Opt-in, independent of the persistent game settings. The solver reads
// this choice at the next fixed step, including after a level restart.
{
  const args=new URLSearchParams(location.search);
  const modes={auto:'Hybrid v2b3.13',bulk:'Hybrid 2.0 · v2b3.10',hybrid:'Hybrid 1.0',batch:'Batch'};
  const requested=args.get('sand');
  globalThis.sandStrategy=Object.prototype.hasOwnProperty.call(modes,requested)?requested:'auto';
  if(args.get('bench')==='1'){
    const panel=document.createElement('div'),select=document.createElement('select');
    const stats=document.createElement('output');
    panel.style.cssText='position:fixed;left:50%;transform:translateX(-50%);bottom:calc(54px + env(safe-area-inset-bottom));z-index:500;max-width:96vw;padding:5px 9px;border-radius:9px;background:#172439eb;color:white;font:12px system-ui;pointer-events:none';
    select.style.cssText='pointer-events:auto;font:inherit;color:inherit;background:#253c57;border:1px solid #7497ab;border-radius:6px;padding:4px;margin-right:6px';
    select.setAttribute('aria-label','Решатель песка');
    for(const [key,name] of Object.entries(modes))select.add(new Option(name,key));
    select.value=globalThis.sandStrategy;
    select.onchange=()=>{globalThis.sandStrategy=select.value};
    for(const event of ['pointerdown','touchstart','keydown'])select.addEventListener(event,e=>e.stopPropagation());
    panel.append(select,stats);
    document.body.append(panel);
    setInterval(()=>{
      const e=sim?.p2?.world.sand,h=e?.batch.hybrid;
      if(!e?.size){stats.value='Добавьте песок';return}
      if(!e.active){stats.value='Покой · '+e.size;return}
      const b=e.batch.bulk;
      if(e.dense&&b.used){
        stats.value='Слой '+b.rest+' · поток '+b.carried+' · отдельно '+(e.size-b.rest-b.carried)+
          ' · ячеек '+b.moving+' · обменов '+b.links+
          (b===e.batch.packets?' · отсечено до поиска '+b.excluded:' · внутренних пар '+b.internal)+
          ' · проверок решателя '+e.batch.tests+' · '+e.batch.kernel.status;
        return;
      }
      if(!e.dense||!h.used){
        stats.value=(e.dense?'Batch':'Разреженный')+' · активно '+e.active+' / '+e.size;
        return;
      }
      stats.value=(h.local?'Verlet':'Сетка')+' · слой '+h.stable+' · поток '+h.coherent+
        ' · актив '+(e.size-h.stable-h.coherent)+' · '+h.ms.toFixed(2)+' мс · повтор '+h.reused+' · снято '+h.saved;
    },300);
  }
}
