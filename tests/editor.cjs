// Smoke test for the browser gesture handlers, with a minimal canvas stand-in.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8');
const ctx=new Proxy({}, {get:(o,k)=>k.startsWith('create')?()=>({addColorStop(){}}):()=>{}});
function create(){return {clientWidth:1365,clientHeight:805,style:{setProperty(){}},firstElementChild:{style:{}},classList:{toggle(){},add(){},remove(){}},remove(){},dataset:{},children:[],setPointerCapture() {},getContext(){return ctx},append(...nodes){this.children.push(...nodes)},focus(){},removeChild(b){this.children.splice(this.children.indexOf(b),1)},
insertBefore(b,ref){if(this.children.includes(b))this.removeChild(b);this.children.splice(ref?this.children.indexOf(ref):this.children.length,0,b)},
replaceChildren(...nodes){this.children=nodes},addEventListener(k,f){this[k]=f},querySelector(){return create()},setAttribute(k,v){this[k]=v},getBoundingClientRect(){return {left:0,top:0,width:1365,height:805}}}}
const els=Object.fromEntries([...html.matchAll(/ id="(.*?)"/g)].map(g=>[g[1],create()]));
const store=new Map();
const env={getComputedStyle:()=>({getPropertyValue:()=>"#fff"}),structuredClone,localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},assert,console,atob,Path2D:class{rect(){}ellipse(){}quadraticCurveTo(){}moveTo(){}lineTo(){}closePath(){}},performance,devicePixelRatio:1,requestAnimationFrame(){},clearTimeout(){},setTimeout(){},window:{location:{reload(){this.calls=(this.calls||0)+1}},innerWidth:1365,innerHeight:900,addEventListener(k,f){this[k]=f}},document:{createElement:create,getElementById:id=>els[id]}};
env.window=Object.assign(env,env.window);
const scripts=Array.from(html.matchAll(/<script defer src="([^"?]+)/g),m=>fs.readFileSync(m[1],'utf8'));
vm.runInNewContext(scripts.join('\n;\n')+`
frame(last+20);
assert.ok(!available("brick")&&materials.brick);
assert.equal(Object.keys(materials).filter(available).length,7);
assert.equal(funds(),20);
assert.equal(labTask.income,0);
assert.ok(!gravityBook);
remember('gravityBook',1);remember('motor.v1',1);restoreAwards();updateAward();
assert.equal(funds(),30); // starter + an achievement from an older save
assert.ok(sim.bodies.every(b=>available(b.label)));
assert.ok($('gravity').hidden);
assert.equal(force,9.81);
assert.equal(prices.map(p=>Object.values(p).reduce((a,b)=>a+b)).join(','),'65,165');
assert.equal(new Set(collections.flat()).size,Object.keys(materials).length);
assert(Object.keys(materials).every(k=>collections.flat().includes(k)||k==='coal'));
assert(volumes.slice(0,2).every(v=>v.ids.every(id=>riddles[id])));
choose('hole');assert.equal(tool,null);
for(const k of ["fan","jet","rain","snow","clay"])assert(!(k in materials));
for(const k of ["rubber","sponge"])assert(!(k in controls));
for(const modal of [book,offer,$('options')]){
 modal.showModal=()=>modal.open=true;
 modal.close=()=>{modal.open=false;modal.onclose?.()}
}
book.hidden=true;$('award').focus=()=>{};
$('award').onclick();assert.ok(book.open);
const clock=sim.t;frame(last+200);assert.equal(sim.t,clock);
const rows=()=>$('leftPage').children.length+$('rightPage').children.length;
assert.equal(rows(),10);assert.equal($('rightPage').children.length,5);
turnPage(1);assert.equal(rows(),1);turnPage(-1);
window.innerWidth=390;drawBook();assert.equal(rows(),5);
window.innerWidth=1365;drawBook();
BookInk.set(0,.5);BookInk.step(0,{x:0,y:1},true);
assert($('liquid0').d.includes('V24'));
for(let i=0;i<120;i++)BookInk.step(1/60,{x:-1,y:0},false);
assert($('waterline0').transform.includes('rotate(90.00)'));
BookInk.step(1/60,{x:0,y:0},false);assert($('liquid0').d.includes('a'));
assert.ok($('secondAward').hidden&&$('secrets').hidden);
assert.equal(Object.keys(awards).length,31);
assert.equal(new Set(volumes.flatMap(v=>v.ids)).size,31);
details('vandal',1);$('buyHint').onclick();assert.equal(funds(),28);
$('buyHint').onclick();assert.equal(funds(),28);
assert.ok(found.has('vandal.1'));assert.ok(!found.has('vandal'));
let response;
adApi={showRewardedVideo({callbacks}){response=callbacks}};
$('watchHint').onclick();response.onClose();assert.ok(!found.has('vandal'));
$('watchHint').onclick();response.onRewarded();response.onClose();
assert.ok(found.has('vandal'));assert.equal(funds(),28);
found.clear();readHints();assert.ok(found.has('vandal')&&found.has('vandal.1'));
$('backToBook').onclick();$('close').onclick();
assert.ok(!book.open&&!offer.open);
const storePreview=$('shop'),wallet=$('balance').textContent;
storePreview.showModal=()=>storePreview.open=true;
storePreview.close=()=>storePreview.open=false;
$('catalogs').onclick();
assert.equal($('coverArt').dataset.view,'cover');
selectProduct('cube');
assert.equal($('coverArt').dataset.view,'item');
assert.equal($('actionText').textContent,'На полку');
$('book1').onclick();
assert.equal($('coverArt').dataset.view,'cover');
$('book0').onclick();
assert.equal($('coverArt').dataset.view,'cover');
assert.equal(tray.length,0);
for(let index=0;index<=1;index++){
 previewBook(index);
 for(const i of $('samples').children){
  assert.ok(!i.children.some(tag=>tag.textContent==='✓'));
  i.onclick();
  if(!index){
   const sale=prices[0][i.dataset.kind]>0;
   assert.equal(i.dataset.state,sale?'sale':'owned');
   assert.equal($('priceTag').hidden,!sale);
   if(sale)assert.equal($('priceTag').textContent,prices[0][i.dataset.kind])
  }else assert.equal(i.dataset.state,'locked');
  assert($('description').textContent?.length>10,i.dataset.kind);
  assert.equal($('productTitle').textContent,productName(i.dataset.kind))
 }
}
function pressCard(k,at,type='mouse',detail=1){
 const card=[...$('samples').children].find(s=>s.dataset.kind===k);
 const e={button:0,pointerId:17,pointerType:type,clientX:64,clientY:86,timeStamp:at};
 card.onpointerdown(e);
 window.pointerup({...e,type:'pointerup',timeStamp:at+22});
 card.onclick({...e,detail});
 if(detail===2)card.ondblclick(e)
}
function doubleClickCard(k){
 pressCard(k,100);pressCard(k,220,'mouse',2)
}
doubleClickCard('hole');assert(!tray.length&&!parcels.size&&$('buyProduct').disabled);
previewBook(0);
pressCard('cube',10);assert.equal(picked,'cube');assert(!tray.length);
pressCard('wood',200,'touch');pressCard('cube',310,'touch');assert(!tray.length);
pressCard('cube',1000,'touch');assert(!tray.length);
pressCard('cube',1150,'touch');assert.equal(tray.join(),'cube');assert(parcels.has('cube'));
removeSlot('cube');
const realNow=Date.now;
let parcelClock=realNow();
Date.now=()=>parcelClock;
openShop(0,'cube');buyProduct();
assert(!available('cube')&&parcels.has('cube'));assert.equal(funds(),28);
const firstBox=$('shelf').children[0];
assert.equal(parcels.get('cube'),parcelClock+1000);
assert.equal(firstBox.dataset.state,'waiting');
const face=firstBox.children[0].children[0];
assert.equal(face.className,'box');
assert.equal(face.children.map(e=>e.className).join(','),'lid,stamp,parcelTimer');
const dialOnBox=face.children[2],firstPrize=firstBox.children[1];
for(const k of [...collections.flat(),'coal']){
 const [,stamp,timer]=parcelBody(k).children[0].children;
 assert(parcelMarks[k]&&stamp.innerHTML.includes(parcelMarks[k]),k+' stamp');
 assert.equal(timer.innerHTML,dialOnBox.innerHTML,k+' delivery cube')
}
assert(face.children[1].innerHTML.includes(parcelMarks.cube));
assert(dialOnBox.innerHTML.includes(parcelMarks.cube)&&dialOnBox.innerHTML.includes('progress'));
assert.equal(firstBox.children[2].textContent,'');
assert.equal(firstBox['aria-label'],'Кубик · Доставка');
parcelClock+=400;
doubleClickCard('cube');
assert.equal(tray.join(),'cube');assert.equal(parcels.get('cube'),parcelClock+600);
parcels.clear();restoreAwards();assert(parcels.has('cube'));
previewBook(0,'wood');buyProduct();assert(parcels.has('wood'));
assert.equal($('shelf').children[0],firstBox);
const secondBox=$('shelf').children[1];
parcelClock+=599;tickDeliveries();unpack(['cube']);
assert.equal(firstBox.dataset.state,'waiting');assert(!opening.has('cube'));
parcelClock++;tickDeliveries();
assert.equal(firstBox.dataset.state,'ready');
assert.equal(firstBox.children[0].children[0].children[2],dialOnBox);
assert.equal(firstBox.children[2].textContent,'Открыть');
assert.equal(secondBox.dataset.state,'waiting');
assert.equal(firstBox.dataset.delivered,'true');
assert(secondBox.children[0].children[0].children[1].innerHTML.includes(parcelMarks.wood));
assert(nudgeDue>=parcelClock+10000&&nudgeDue<=parcelClock+13500);
doubleClickCard('cube');assert(!opening.has('cube'));assert.equal(tray.join(),'cube,wood');
unpack(['cube']);
assert.equal(firstBox.dataset.state,'opening');assert.equal(secondBox.dataset.state,'waiting');
firstBox.isConnected=true;firstPrize.onanimationend({animationName:'revealItem'});
assert.equal($('shelf').children[1],secondBox);
assert.equal($('shelf').children[0],firstBox);
assert.equal(firstBox.children[0],firstPrize);
assert.equal(firstBox.dataset.kind,'cube');assert(!firstBox.dataset.parcel&&!firstBox.disabled);
doubleClickCard('cube');assert.equal(tray.join(),'cube,wood');assert(available('cube'));
assert.equal(secondBox.dataset.state,'waiting');
parcelClock+=400;tickDeliveries();
previewBook(0,'water');buyProduct();
const thirdBox=$('shelf').children[2];
parcelClock+=9999;tickDeliveries();nudgeShelf();
assert(!secondBox.dataset.nudge&&!thirdBox.dataset.nudge);
parcelClock++;nudgeShelf();assert(secondBox.dataset.nudge&&!thirdBox.dataset.nudge);
assert(nudgeDue>=parcelClock+12000&&nudgeDue<=parcelClock+23000);
parcelClock=nudgeDue;nudgeShelf();
assert(secondBox.dataset.nudge&&!thirdBox.dataset.nudge);
delete secondBox.dataset.nudge;nudgeShelf();
assert(!secondBox.dataset.nudge&&thirdBox.dataset.nudge);
delete thirdBox.dataset.nudge;document.hidden=true;nudgeShelf();document.hidden=false;
assert(!secondBox.dataset.nudge&&!thirdBox.dataset.nudge);
window.matchMedia=()=>({matches:true});nudgeShelf();delete window.matchMedia;
assert(!secondBox.dataset.nudge&&!thirdBox.dataset.nudge);
removeSlot('water');deliverReady();assert(available('cube')&&available('wood'));
assert.equal(nudgeDue,0);
Date.now=realNow;
console.log('OK: hinged lid, timer on box, ready at 1000 ms, separate clocks and restore');
openShop(0);
const shownAt=sim.t;
frame(last+100);assert.equal(sim.t,shownAt);
for(let i=0;i<2;i++){previewBook(i);assert.equal($('samples').children.length,collections[i].length+i)}
assert.ok($('secondAward').hidden&&!gravityBook);
selectProduct('hole');buyProduct();assert.ok(!available('hole')&&!parcels.size);
$('secondAward').focus=$('secrets').focus=()=>{};
$('closeShop').onclick();assert.equal($('balance').textContent,wallet);
assert.ok(!storePreview.open&&!sim.paused);
function purchase(k){
 if(!shop.open)openShop(section(k),k);else previewBook(section(k),k);
 const before=funds();
 $('buyProduct').onclick();assert.ok(shop.open&&parcels.has(k)&&!available(k));
 assert.equal(funds(),before-prices[section(k)][k]);
 const time=sim.t;frame(last+200);assert.equal(sim.t,time);
 unpack([k]);assert(!opening.has(k))
}
function deliverReady(){
 const batch=[...parcels.keys()];
 for(const k of batch)parcels.set(k,Date.now()-1);
 $('closeShop').onclick();tickDeliveries();
 if(batch.length>1){assert(!$('openAll').hidden);$('openAll').onclick()}
 else unpack(batch);
 assert.equal(opening.size,batch.length);
 finishUnpacking(batch);
 for(const k of batch)assert(available(k));
 assert(!parcels.size&&!opening.size)
}
openShop(0);
pressCard('brick',100);assert.equal(funds(),28);assert(!parcels.has('brick'));
pressCard('brick',210,'mouse',2);assert.equal(funds(),23);assert(parcels.has('brick'));
doubleClickCard('brick');assert.equal(funds(),23);assert.equal(tray.filter(k=>k==='brick').length,1);
purchase('acid');purchase('iron');deliverReady();
assert.equal(funds(),3);
openShop(0);doubleClickCard('ice');assert.equal(funds(),3);assert(!tray.includes('ice'));
console.log('OK: double click and touch, free and paid, locked, unaffordable and already on shelf');
openShop(0,'ice');buyProduct();assert(!available('ice')&&shop.open);
$('startTask').onclick();
for(let i=0;i<3;i++)sim.shatter(sim.add('glass',400,200));
assert.equal(funds(),6);
purchase('ice');deliverReady();assert.equal(funds(),1);
paid.clear();labTask.income=0;restoreAwards();
assert(available('ice')&&available('brick'));assert.equal(funds(),1);
openShop(0,'ice');buyProduct();assert.equal(funds(),1);assert(!tray.includes('ice'));buyProduct();assert(parcels.has('ice')&&!available('ice'));
paid.clear();parcels.clear();restoreAwards();assert(parcels.has('ice')&&paid.has('ice'));
deliverReady();assert(tray.includes('ice'));assert.equal(funds(),1);
sim.earn('hands');assert.ok(!$('secrets').hidden);$('secrets').onclick();assert.equal(rows(),1);
assert.equal(funds(),11);book.close();
openVolume(0);details('fire',0);$('buyRiddle').onclick();$('buyRiddle').onclick();
assert.equal(funds(),6);assert.equal($('hintText').textContent,riddles.fire);offer.close();book.close();
for(const id of ['vandal','restless','snowman','cycle','cooling'])sim.earn(id);
assert.ok(!gravityBook&&$('secondAward').hidden);assert.equal(funds(),61);
sim.earn('fifty');assert.ok(gravityBook&&!$('secondAward').hidden);
assert(available('wind')&&available('nail')&&!available('gravity'));assert.equal(funds(),91);
restoreAwards();assert.equal(funds(),91);
$('secondAward').onclick();assert.equal(volume,1);turnPage(1);assert.equal(rows(),10);book.close();
purchase('gravity');deliverReady();assert(!$('gravity').hidden);
purchase('jelly');purchase('spring');deliverReady();assert.equal(funds(),56);
assert(!available('coal'));sim.earn('space');assert(available('coal'));
const balanceBefore=funds();
purchase('hole');
paid.clear();parcels.clear();restoreAwards();
assert(!available('hole')&&parcels.has('hole')&&tray.includes('hole'));
assert.equal(funds(),balanceBefore-25);
deliverReady();openShop(1,'hole');buyProduct();shop.close();
assert.equal(funds(),balanceBefore-25);assert(!tray.includes('hole'));
console.log('OK: prices, gates, repeatable experiment, purchase, parcel, hints and old saves');
sim.paused=true;
const pointer=(x,y)=>({clientX:x,clientY:y,pointerId:1,button:0,type:'pointerup',target:world});
sim.clear();sim.paused=true;mode('ellipse');choose('iron');
function dragTest(x,y,u,v){
 world.pointerdown(pointer(x,y));window.pointermove(pointer(u,v));frame(last+20);window.pointerup(pointer(u,v));frame(last+20);
}
dragTest(200,150,380,330);
let disc=sim.pick({x:300,y:250});
assert(disc&&disc.label==='iron'&&disc.art.mesh.primitive==='ellipse');
mode('pointer');dragTest(300,250,300,250);assert(selection.has(disc));
dragTest(380,330,500,350);assert(Shapes.bounds(disc).w>280);
sim.clear();$('shapeToggle').onclick();$('ring').onclick();choose('wood');
dragTest(100,100,300,300);assert(sim.pick({x:115,y:200}));
assert(!sim.pick({x:200,y:200}));assert.equal(sim.bodies[0].art.mesh.primitive,'ring');
let focusedShape;
for(const k of Object.keys(shapeNames))$(k).focus=()=>{focusedShape=k};
for(const [id,key,expected] of [['ellipse','ArrowUp','line'],['rectangle','ArrowDown','line'],['line','ArrowDown','ellipse']]){
 $('shapeList').onkeydown({target:{id},key,preventDefault(){},stopPropagation(){}});
 assert.equal(focusedShape,expected)
}
sim.clear();$('rectangle').onclick();choose('wood');
function fibres(value){
 const el=$('labOptions').children[0].children[0];
 assert.deepEqual(el.children.map(c=>c.textContent).join('/'),'Авто/0°/45°/90°/135°');
 el.blur=()=>{};el.value=String(value);el.onchange()
}
fibres(90);dragTest(120,130,360,210);
assert.equal(Shapes.grainAngle(sim.bodies[0]),Math.PI/2);
assert.equal(sim.bodies[0].art.mesh.primitive,'rectangle');
assert(sim.pick({x:125,y:135})&&!sim.pick({x:200,y:230}));
mode('pointer');dragTest(210,160,210,160);
assert(selection.has(sim.bodies[0]));refreshOptions(true);fibres(45);
assert.equal(Shapes.grainAngle(sim.bodies[0]),Math.PI/4);
assert.equal(prefs.wood.grain,90);
mode('rectangle');choose('wood');refreshOptions(true);fibres('auto');
const square=boxAt({points:[{x:120,y:130}],mode:'rectangle'},{x:360,y:210},true);
assert.equal(square.w,square.h);
sim.clear();$('line').onclick();choose('wood');dragTest(100,100,400,400);
assert(sim.pick({x:250,y:250}));assert(!sim.pick({x:250,y:290}));
assert.equal(sim.bodies.length,1);assert.equal(activeShape,'line');
console.log('OK: solid disc, resizing, hollow ring, straight line, gravity ink and portrait descriptions');
sim.clear();undoStack.length=0;mode('pointer');choose('cube');
dragTest(250,300,250,300);dragTest(270,300,270,300);
assert.equal(sim.bodies.length,2);
function undoKey(){window.keydown({ctrlKey:true,code:'KeyZ',preventDefault(){}});frame(last+20)}
undoKey();assert.equal(sim.bodies.length,1);mode('pointer');
dragTest(250,300,250,300);
const corner=250+sim.size/2,outer=corner+12;
assert(!handleAt({x:corner,y:corner+50}).rotate);
assert(handleAt({x:outer,y:outer+50}).rotate);
dragTest(outer,outer+50,500-outer,outer+50);
assert(Math.abs(sim.bodies[0].angle-Math.PI/2)<.01);
undoKey();assert(Math.abs(sim.bodies[0].angle)<.01);
dragTest(250,300,460,440);
assert(sim.pick({x:460,y:440}));undoKey();assert(sim.pick({x:250,y:300}));
const shelfBeforeClear=tray.slice();
$('clear').onclick();assert(!$('clearMenu').hidden&&sim.bodies.length);
$('emptyField').onclick();assert.deepEqual(tray,shelfBeforeClear);assert(!sim.bodies.length);undoKey();assert(sim.pick({x:250,y:300}));
sim.clear();Shapes.create(sim,'jelly','rectangle',{x:170,y:170,w:530,h:290});
mode('pointer');sim.omnom=false;
for(const [i,t] of ['wood','iron','spring'].entries()){choose(t);dragTest(250+i*125,320,250+i*125,320)}
assert(sim.omnom&&sim.bodies.filter(b=>b.pocket).length===3);
undoKey();assert(sim.omnom&&sim.bodies.filter(b=>b.pocket).length===2);
mode('pointer');dragTest(250,320,100,170);
assert(!sim.pick({x:100,y:170}).pocket);
console.log('OK: rotation, placement, undo of drag, rotation, clear and occupied jelly');
function shortcut(code,shiftKey=false){
 window.keydown({ctrlKey:true,code,shiftKey,preventDefault(){}});frame(last+20)
}
sim.clear();mode('pointer');undoStack.length=redoStack.length=0;
const beam=Shapes.create(sim,'wood','rectangle',{x:120,y:200,w:160,h:40});
const magnet=sim.add('magnet',340,220);
sim.nail(beam,{x:135,y:220});
sim.lab.connect(beam,magnet,{tension:100});
sim.balloon(magnet);selection.add(beam);selection.add(magnet);
frame(last+20);
assert.ok(available("brick")&&materials.brick);
for(const k of ["fan","jet","rain","snow","clay"])assert(!(k in materials));
for(const k of ["rubber","sponge"])assert(!(k in controls));
shortcut('KeyC');
window.pointermove(pointer(850,400));shortcut('KeyV');
assert.equal(sim.bodies.length,4);assert.equal(selection.size,2);
const [newBeam,newMagnet]=[...selection];
assert.equal(sim.lab.nails(newBeam).length,1);
assert.ok(sim.lab.joints.some(j=>j.bodyA===newBeam&&j.bodyB===newMagnet));
assert.ok(sim.balloons[1].owner===newMagnet);
assert.ok(newBeam.art.mesh!==beam.art.mesh);
assert.ok(Math.abs((newMagnet.position.x-newBeam.position.x)-140)<.1);
newMagnet.art.targets.add('glass');assert(!magnet.art.targets.has('glass'));
const ids=sim.bodies.flatMap(b=>b.parts.map(p=>p.id));
assert.equal(new Set(ids).size,ids.length);
undoKey();assert.equal(sim.bodies.length,2);
shortcut('KeyZ',true);assert.equal(sim.bodies.length,4);
assert.ok([...selection][1].art.targets.has('glass'));
const alt=(x,y)=>({...pointer(x,y),altKey:true});
world.pointerdown(alt(200,220));window.pointerup(alt(200,220));assert.equal(sim.bodies.length,4);
world.pointerdown(alt(200,220));window.pointermove(alt(500,490));frame(last+20);
window.pointerup(alt(530,530));frame(last+20);
assert.equal(sim.bodies.length,5);
const pinned=sim.pick({x:530,y:530});
assert.ok(selection.has(pinned)&&sim.lab.nails(pinned).length===1);
assert.ok(Math.abs(sim.lab.nails(pinned)[0].pointA.x-465)<.1);
assert.equal(sim.lab.joints.filter(j=>j.bodyA).length,2);
undoKey();assert.equal(sim.bodies.length,4);
shortcut('KeyV');assert.equal(sim.bodies.length,6);
assert.equal(redoStack.length,0);
assert(!sim.bodies.at(-1).art.targets.has('glass'));
undoKey();undoKey();assert.equal(sim.bodies.length,2);
shortcut('KeyZ',true);shortcut('KeyZ',true);assert.equal(sim.bodies.length,6);
sim.clear();mode('pointer');
sim.add('cube',200,200);sim.add('glass',310,200);
for(const b of sim.bodies)selection.add(b);
world.pointerdown(alt(200,200));window.pointermove(alt(325,445));window.pointerup(alt(400,510));
assert.equal(sim.bodies.length,4);assert.ok(sim.pick({x:510,y:510}));
assert.ok(sim.pick({x:200,y:200}));
undoKey();assert.equal(sim.bodies.length,2);
world.pointerdown(pointer(200,200));window.pointermove(pointer(320,400));window.pointermove(alt(420,420));window.pointerup(alt(420,420));
assert.equal(sim.bodies.length,4);assert.ok(sim.pick({x:420,y:420})&&sim.pick({x:200,y:200}));
undoKey();assert.equal(sim.bodies.length,2);
world.pointerdown(alt(400,700));assert.equal(gesture.mode,'pan');window.pointerup(alt(400,700));
window.keydown({ctrlKey:true,code:'KeyV',target:{tagName:'INPUT'},preventDefault(){throw Error('intercepted text')}});
sim.clear();sim.paused=false;mode('pointer');undoStack.length=redoStack.length=0;
sim.gravity(0,0);
{
 const blocks=[220,400,580].map(x=>sim.add('wood',x,290));
 for(const b of blocks)sim.burnout(b);
 const event=(x,t,kind='mouse')=>({...pointer(x,290),timeStamp:t,pointerType:kind});
 window.pointermove(event(220,0));assert(!blocks[0].art.ashWave);
 world.pointerdown(event(220,10));
 assert(gesture.mode==='crumble'&&blocks[0].art.ashWave&&!sim.grab);
 window.pointermove(event(425,60));
 assert(blocks[1].art.ashWave&&!blocks[2].art.ashWave);
 window.pointerup(event(550,85));assert(blocks[2].art.ashWave);
 for(let i=0;i<60;i++)sim.tick();
 assert.equal(sim.bodies.length,0);
 undoKey();assert.equal(sim.bodies.length,3);assert(!sim.bodies[0].art.ashWave);
 const tap=(x,id)=>({...event(x,95,'touch'),pointerId:id});
 world.pointerdown(tap(204,11));world.pointerdown(tap(235,12));
 assert(gesture.second&&!pinch);
 assert.equal([...sim.bodies[0].art.ashWave.values()].filter(t=>t<=sim.t).length,2);
 window.pointerup(tap(204,11));window.pointermove(tap(400,12));window.pointerup(tap(400,12));
 assert(!gesture&&!touches.size&&sim.bodies[1].art.ashWave);
 undoKey();assert(!sim.bodies[0].art.ashWave&&!sim.bodies[1].art.ashWave);
 world.pointerdown(tap(204,13));world.pointerdown(tap(310,14));
 assert(pinch&&!gesture);window.pointerup(tap(310,14));window.pointerup(tap(204,13));undoKey();
 assert(!pinch&&!sim.bodies[0].art.ashWave);
 world.pointerdown(event(220,110,'touch'));window.pointerup(event(220,111,'touch'));
 assert(sim.bodies[0].art.ashWave&&!sim.bodies[1].art.ashWave);
 mode('finger');world.pointerdown(event(400,130));window.pointerup(event(400,131));
 assert(sim.bodies[1].art.ashWave&&!sim.bodies[2].art.ashWave);
 mode('pointer');world.pointerdown(event(480,150));window.pointerup(event(660,155));
 assert(sim.bodies[2].art.ashWave);
 sim.clear();selection.clear();undoStack.length=redoStack.length=0;
 console.log('OK: ash hover, press, swipe, touch, finger, undo and crossing from outside')
}
sim.add('cube',200,300);
for(const cancel of ['pointercancel','blur','undo']){
 const a=sim.bodies[0],x=a.position.x,y=a.position.y;
 world.pointerdown({...pointer(x,y),timeStamp:20});
 window.pointermove({...pointer(x+72,y),timeStamp:36});
 assert(sim.grab);
 if(cancel==='undo'){undoKey();assert.equal(sim.bodies[0].position.x,x)}
 else if(cancel==='blur')window.blur();
 else window.pointercancel({...pointer(x+72,y),type:'pointercancel',timeStamp:37});
 assert(!gesture&&!sim.grab&&!sim.finalSweep);
 assert.equal(sim.engine.world.constraints.length,0)
}
console.log('OK: pointercancel, window blur and undo during drag');
console.log('OK: independent clipboard, group offsets, attachments, Alt drag, undo/redo and branching');


sim.clear();mode('pointer');sim.paused=true;undoStack.length=redoStack.length=0;
sim.water.pour(540,370,sim.size,2300);
sim.lab.pour('ferro',970,180,4);frame(last+20);
const wet=sim.water.snapshot();
$('clear').onclick();$('emptyField').onclick();frame(last+20);assert.equal(sim.water.drops.length,0);
undoKey();assert.equal(sim.water.drops.length,wet.length);
assert.equal(sim.water.drops.at(-1).fluid,'ferro');
assert.equal(sim.water.drops[3].x,wet.xyv[12]);
shortcut('KeyZ',true);assert.equal(sim.water.drops.length,0);
undoKey();sim.paused=false;
// Isolate normal low-cost catch-up from host speed. FrameBudget's
// heavy-step path is exercised separately, even in a two-body scene.
const hostClock=performance;performance={now:()=>0};
const t0=sim.t;
assert.ok(sim.water.drops.length>=1500);
frame(last+100);
assert.ok(Math.abs(sim.t-t0-.1)<1e-6);
frame(last+250);
assert.ok(sim.t-t0<=.2+.00001);
frame(last+16);frame(last+18);
assert.ok(Math.abs(sim.t-t0-23/60)<1e-6,'carry all elapsed time over to the next frames');
performance=hostClock;
console.log('OK: paused mixed liquids, undo/redo and bounded catch-up');
moveItem('cube','wood');const order=tray.slice();loadTray();
assert.equal(tray.join(),order.join());assert(tray.indexOf('cube')>tray.indexOf('wood'));
// Moving an unopened parcel, swapping and trashing a slot never clear the scene.
openShop(0,'water');
function dragOnShelf(src,k,card,dst){
 const event={pointerId:15,button:0,clientX:58,clientY:100,timeStamp:5};
 document.elementFromPoint=()=>({closest:()=>dst});
 startShelfDrag(event,k,src,card);
 const up={...event,clientX:600,clientY:850,type:'pointerup',timeStamp:250};
 moveShelfDrag(gesture,up,point(up));end(up)
}
const source=[...$('samples').children].find(s=>s.dataset.kind==='water');
const beforeCart=funds(),sceneCount=sim.water.drops.length;
dragOnShelf(source,'water',true,$('shelf'));
assert.ok(parcels.has('water'));assert.equal(funds(),beforeCart);
const slot=k=>[...$('shelf').children].find(s=>s.dataset.kind===k||s.dataset.parcel===k);
const other=tray[page*perPage];
if(other!=='water'){
 const to=tray.indexOf(other),from=tray.indexOf('water');
 dragOnShelf(slot('water'),'water',false,slot(other));
 assert.equal(tray[to],'water');assert.equal(tray[from],other)
}
dragOnShelf(slot('water'),'water',false,$('clear'));
assert(!tray.includes('water')&&!parcels.has('water'));
assert.equal(sim.water.drops.length,sceneCount);assert.ok(available('water'));
assert.ok(shop.open);
previewBook(0,'water');buyProduct();
assert(parcels.has('water'));$('clear').onclick();
assert(shop.open&&$('clearMenu').hidden&&!tray.length&&!parcels.size);
assert.equal(sim.water.drops.length,sceneCount);assert.equal(funds(),beforeCart);
assert(available('ice')&&available('water'));
loadTray();assert(!tray.length);
previewBook(0,'ice');buyProduct();shop.close();
assert(parcels.has('ice'));parcels.set('ice',Date.now()-1);unpack(['ice']);
$('clear').onclick();assert(!$('clearMenu').hidden&&tray.length);
$('emptyTray').onclick();assert(!tray.length&&!opening.size&&!parcels.size);
loadTray();assert(!tray.length&&available('ice'));assert.equal(sim.water.drops.length,sceneCount);
const realTray=read('shelf');
switchMode();assert.equal(read('sandbox'),'1');
sandboxMode=true;sim=new Sandbox(1200,600,60,unlock);paid.clear();restoreAwards();
assert(Object.keys(materials).every(available)&&available('gravity')&&sim.add('coal',130,250));
assert.equal(tray.length,0);
sim.earn('orbital');assert(!read('orbital.v1'));
// A completed flick between frames is a single undoable impulse.
sim.clear();sim.paused=false;undoStack.length=redoStack.length=0;
$('pointerToggle').onclick();assert(!$('pointerList').hidden&&$('shapeList').hidden);
$('finger').onclick();assert.equal(editor,'finger');assert.equal(tool,null);
assert($('pointerList').hidden&&!$('tipOptions').hidden&&$('ink').hidden);
$('diameter').value='84';$('diameter').oninput();assert.equal(widths.finger,84);
sim.add('cube',300,210);
world.pointerdown(pointer(120,210));window.pointerup(pointer(550,210));
assert.equal(undoStack.length,1);assert(sim.bodies[0].velocity.x>0&&!sim.grab);
world.pointerdown(pointer(120,90));window.pointerup(pointer(550,90));
assert.equal(undoStack.length,1);
window.keydown({code:'KeyV'});assert.equal(editor,'pointer');
window.keydown({code:'KeyF'});assert.equal(editor,'finger');
$('shapeToggle').onclick();assert($('pointerList').hidden&&$('tipOptions').hidden);
$('pointerToggle').onclick();assert($('shapeList').hidden);
$('cursorMode').onclick();assert.equal(editor,'pointer');assert($('pointerList').hidden);
mode('finger');tray.push('cube');choose('cube');assert.equal(editor,'pointer');tray.pop();
mode('finger');undoKey();assert.equal(sim.bodies[0].velocity.x,0);
console.log('OK: finger picker, diameter, flick, shortcuts, shelf selection and undo');
sim.clear();undoStack.length=redoStack.length=0;
$('pointerToggle').onclick();$('bend').onclick();assert.equal(editor,'bend');assert($('tipOptions').hidden);
const steel=Shapes.create(sim,'iron','rectangle',{x:150,y:270,w:400,h:20});
world.pointerdown(pointer(350,280));window.pointerup(pointer(350,280));
assert(!steel.art.flex);assert.equal(undoStack.length,0);
world.pointerdown(pointer(350,280));window.pointermove(pointer(350,301));frame(last+20);
window.pointerup(pointer(350,490));assert.ok(sim.bodies.length>=2);
assert(sim.bodies.every(b=>b.art.torn));assert.equal(undoStack.length,1);
undoKey();assert.equal(sim.bodies.length,1);assert(!sim.bodies[0].art.flex);
window.keydown({code:'KeyV'});window.keydown({code:'KeyG'});assert.equal(editor,'bend');
console.log('OK: bend tool, metal separation, shortcut and single-gesture undo');
sim.clear();undoStack.length=redoStack.length=0;
const hollow=Shapes.create(sim,'iron','ring',{x:250,y:180,w:200,h:200});
dragTest(350,188,350,295);
assert(hollow.art.torn&&hollow.art.mesh.loops.length===1);
assert.equal(sim.bodies.length,1);assert.equal(undoStack.length,1);
dragTest(350,370,350,249);
assert.equal(sim.bodies.length,2);assert.equal(undoStack.length,2);
undoKey();assert.equal(sim.bodies.length,1);assert.equal(sim.bodies[0].art.mesh.loops.length,1);
undoKey();assert.equal(sim.bodies[0].art.mesh.primitive,'ring');
console.log('OK: two fast gestures open a ring and separate the arcs, undo each cut');
// A partial tear must survive an undo/redo cycle with its mutable
// material records still connected to the active tip.
sim.clear();undoStack.length=redoStack.length=0;
const notched=Shapes.create(sim,'iron','ring',{x:250,y:180,w:200,h:200});
dragTest(350,187,350,240);
const partial=notched.art.flex.front.advance;
assert(partial>0&&partial<1&&!notched.art.torn);
undoKey();assert(!sim.bodies[0].art.flex);
window.keydown({ctrlKey:true,shiftKey:true,code:'KeyZ',preventDefault(){}});frame(last+20);
const restored=sim.bodies[0].art.flex;
assert.equal(restored.front.advance,partial);
assert(restored.fronts.includes(restored.front));
console.log('OK: partial iron crack, undo and redo');
sim.clear();undoStack.length=redoStack.length=0;
$('pointerToggle').onclick();$('deform').onclick();assert.equal(editor,'deform');
assert(!$('tipOptions').hidden&&$('deform')['aria-checked']);
$('diameter').value=108;$('diameter').oninput();
const blank=Shapes.create(sim,'iron','rectangle',{x:350,y:220,w:200,h:160});
dragTest(450,300,480,300);
assert(blank.art.flex.cloud.px.some(x=>x>0));
assert.equal(undoStack.length,1);
$('debugTool').onclick();$('stressMap').onclick();frame(last+20);
assert.equal(meter.metal.mode,'stress');assert(meter.metal.peak>0&&!$('metalKey').hidden);
assert(!$('fatigueMap'));
$('stressMap').onclick();assert(!meter.metal&&$('metalKey').hidden&&!meter.map);
$('debugTool').onclick();undoKey();assert(!sim.bodies[0].art.flex);
window.keydown({code:'KeyV'});window.keydown({code:'KeyD'});assert.equal(editor,'deform');
console.log('OK: deformation brush, diameter, D, undo, stress layer');
sim.clear();undoStack.length=redoStack.length=0;
const putty=Shapes.create(sim,'plastic','rectangle',{x:350,y:220,w:200,h:160});
dragTest(450,300,480,300);
assert(putty.art.flex.cloud.permanent);assert.equal(undoStack.length,1);
undoKey();assert(!sim.bodies[0].art.flex);
sim.clear();undoStack.length=redoStack.length=0;
window.keydown({code:'KeyG'});
const elasticBar=Shapes.create(sim,'rubber','rectangle',{x:150,y:270,w:400,h:20});
dragTest(350,280,350,330);
assert(elasticBar.art.flex.cloud.dy.some(y=>y>0));assert.equal(undoStack.length,1);
undoKey();assert(!sim.bodies[0].art.flex);
console.log('OK: D on putty, G on rubber, single-gesture undo');
// A second independent brush and a frame-by-frame breakdown.
sim.clear();tray.push('sand');mode('pointer');choose('sand');prefs.sand.moisture=60;sim.paused=false;
world.pointerdown(pointer(400,200));frame(last+100);window.pointerup(pointer(400,200));
assert(sim.pbd.items.length>15);assert.equal(sim.grains,sim.pbd);const wetCount=sim.pbd.items.length;assert(sim.pbd.items.every(p=>p.moisture>.5));
sim.add('sand',650,100);sim.add('powder',860,120);sim.add('wood',240,110);sim.lab.pour('water',730,130,7);
assert(!meter.enabled);$('debugTool').onclick();assert(meter.enabled&&!meter.panel.hidden);
frame(last+20);frame(last+20);
assert.equal($('countSand').textContent,wetCount);assert.equal($('countPBD').textContent,sim.pbd.items.length);
assert.equal($('countBodies').textContent,1);assert.equal($('countDrops').textContent,7);
assert.equal($('fpsValue').textContent,50);
$('packingMap').onclick();assert(meter.map&&!$('mapKey').hidden);
const beforeMap=structuredClone(sim.pbd.items);
meter.drawMap($('world').getContext('2d'),sim,1,sim.pbd.measureDensity(sim));
// Clone both values into the same realm as the Node assertion.
assert.deepEqual(structuredClone(sim.pbd.items),beforeMap);
$('packingMap').onclick();assert(!meter.map&&$('mapKey').hidden);
const sample=meter.data[0];
assert(sample.packing>0&&!$('meterPacking').hidden);
assert.equal(sample.grouped,0);assert.equal(sample.groups,0);assert(!$('meterCore').hidden);
assert.equal($('peakPacking').textContent,Math.round(100*sample.packing)+'%');
assert.equal($('facePacking').textContent,'—');
assert(Math.abs(sample.work-meter.keys.reduce((n,k)=>n+sample[k],0))<.001);
$('frameGraph').onpointerdown(pointer(300,100));assert(meter.snapshot);
const frozenPeak=$('peakPacking').textContent;
const held=meter.snapshot.length;frame(last+40);assert.equal(meter.snapshot.length,held);assert(meter.data.length>held);
assert.equal($('peakPacking').textContent,frozenPeak);
$('frameGraph').onpointerdown(pointer(300,100));assert(!meter.snapshot);
$('meterClose').onclick();frame(last+20);assert(!meter.enabled&&meter.panel.hidden&&!sim.profile&&!meter.data.length);
tray.pop();choose(null);
console.log('OK: sand brush, profiling with counters, freeze and disable');
// A stationary hold adds three parcels per physics step for every liquid.
for(const kind of Lab.liquids){
 sim.clear();tray.push(kind);mode('pointer');choose(kind);sim.paused=false;
 const click=pointer(410,260);
 world.pointerdown(click);
 assert.equal(sim.water.drops.length,8);
 frame(last+100);window.pointerup(click);
 assert.equal(sim.water.drops.length,26,kind);
 assert.ok(sim.water.drops.every(p=>(p.fluid||'water')===kind));
 tray.pop()
}
mode('pointer');sim.clear();
openShop(0,'cube');buyProduct();assert(parcels.has('cube'));deliverReady();
assert.deepEqual([...tray],['cube']);assert.equal(read('shelf'),realTray);
assert(!read('owned.cube'));openShop(0);
settings();resetProgress();assert.equal(read('sandbox'),'1');
$('askReset').onclick();$('keepSave').onclick();resetProgress();assert(read('owned.iron'));
remember('other',1);$('askReset').onclick();resetProgress();
assert.equal(window.location.calls,2);
assert(!read('owned.iron')&&!read('shelf')&&!read('sandbox')&&!read('hint.vandal.1')&&!read('experiment')&&!read('motor.v1'));
assert.equal(read('other'),'1');
console.log('OK: sandbox, independent shelves, bulk deliveries and guarded progress reset');
`,env);
