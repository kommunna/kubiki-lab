'use strict';
// Share a single physical world for visual studies. Only breakup replays both engines.
const FlameScenes=(()=>{
 const modes={
  large:['Большой брусок','Проследите за светлой полосой от нижнего угла через верхнюю кромку. Брусок можно потянуть в любом окне.',420],
  wide:['Широкая плита','У каждого языка своя точка старта, изгиб и высота слияния. Попробуйте скорость ×0,5.',400],
  fall:['Падение крошки','Две крошки из одного прогоревшего кубика падают на пол. Сравните момент первого удара и остатки золы.',136],
  fade:['Без удара','Та же крошка в невесомости. Следите за последней секундой перед осыпанием справа.',335],
  drag:['Рывок и остановка','Брусок дважды тянут за середину и резко останавливают. Следите за изгибом у основания.',258],
  corner:['Поворот за угол','Левый угол закреплён. Дальний край проходит длинную дугу и движется быстрее ближнего.',285],
  turn:['Поворот тяги','Брусок закреплён. Гравитация повернётся влево, затем вверх, затем исчезнет.',407],
  one:['Кубик','Огонь поднимается от дерева. Дождитесь первых трещин или включите ускорение.',2120],
  pair:['Два очага','Сначала встречаются верхушки. При расхождении кубиков между ними снова виден просвет.',355],
  plank:['Доска','Поджиг в центре. Огонь расширяется по мере распространения по доске.',2050],
  spin:['Бросок','Горящий брусок получает импульс и закручивается в полёте.',288],
  gravity:['Гравитация','Через две секунды тяга повернётся вправо, затем вниз. В конце опыта наступит невесомость.',510],
  wind:['Ветер','Два встречных порыва по очереди отклоняют вершину.',310],
  water:['Вода','Капля попадает в середину доски. Огонь гаснет по мере того, как дерево намокает.',345],
  split:['Раскол','Опыт начинается за секунду до первого откола. Посмотрите на яркость вдоль нового шва.',570],
  smoke:['Дым','Короткий контакт с огнём. Древесина нагревается ниже порога воспламенения, затем остывает.',225],
  hit:['Опилки','Двенадцать ударов железом поперёк волокон. Выберите долю видимых опилок или запустите замер ниже.',104],
  breakup:['Обломки','Оба бруска горят примерно 30 секунд игрового времени. Ускорьте опыт, чтобы увидеть оставшиеся куски угля.',2650],
  many:['24 кубика','Один шаг физики на оба окна. Все 24 кубика подожжены одновременно.',390]
 };
 function create(engine,key,bench=false){
  engine.resetSeed?.();
  const {Sandbox,RigidBodies:{Body},Shapes}=engine;
  const many=key==='many',big=bench||key==='hit',breakup=key==='breakup';
  const w=breakup?960:big?1280:many?840:540,h=breakup?600:big?720:many?462:297;
  const chips=key==='fall'||key==='fade';
  const u=chips?148:key==='wide'?(bench?80:47):key==='turn'?41:key==='drag'||key==='corner'?54:key==='large'?48:breakup||key==='hit'?60:many?Math.floor(h/11):bench?68:key==='smoke'?100:key==='plank'||key==='water'?86:key==='gravity'?51:key==='spin'?62:82;
  const s=new Sandbox(w,h,u),x=w*.5,objects=[];
  function add(b,fixed){
   objects.push(b);
   if(fixed)Body.setStatic(b,true);
   s.ignite(b)
  }
  if(chips){
   // Cut a real spent stock cube first. Isolate two loose chips of
   // identical size and shape in both engines, without editing their clocks.
   s.gravity(0,0);
   s.burnout(s.add('wood',270,142,0,0,{seed:349}));
   for(let i=0;i<33;i++)s.tick();
   for(const p of [...s.bodies]){
    if(!p.art.brittle||p.art.carbon?.node||p.area>.105*u*u||objects.length===2){s.remove(p,true);continue}
    Body.setPosition(p,{x:211+objects.length*118,y:key==='fall'?236:169});
    Body.setVelocity(p,{x:0,y:0});Body.setAngularVelocity(p,0);objects.push(p)
   }
   if(key==='fall')s.gravity(9.81,0)
  }else if(key==='wide'){
   const width=bench?780:456,height=bench?301:174;
   add(Shapes.create(s,'wood','rectangle',{x:x-width/2,y:h-height,w:width,h:height},{seed:93}))
  }else if(breakup){
   for(const x of [40,520])add(Shapes.create(s,'wood','rectangle',{x,y:359,w:360,h:240},{seed:349}))
  }else if(key==='large'){
   add(Shapes.create(s,'wood','rectangle',{x:x-150,y:h-146,w:300,h:146},{seed:349}))
  }else if(key==='drag'){
   add(Shapes.create(s,'wood','rectangle',{x:46,y:h-86,w:178,h:86},{seed:349}))
  }else if(key==='corner'){
   add(Shapes.create(s,'wood','rectangle',{x:163,y:149,w:167,h:74},{seed:349}),true)
  }else if(key==='turn'){
   add(Shapes.create(s,'wood','rectangle',{x:x-80,y:h/2-36,w:160,h:72},{seed:349}),true)
  }else if(key==='hit'){
   s.gravity(0,0);
   for(let j=0;j<3;j++)for(let i=0;i<4;i++){
    const x=160+320*i,y=130+240*j;
    const board=Shapes.create(s,'wood','rectangle',{x:x-120,y:y-77.5,w:240,h:155},{seed:12,settings:{grain:0}});
    objects.push(board);
    Body.setVelocity(s.add('iron',x,y-109.5),{x:0,y:30})
   }
  }else if(key==='smoke'){
   objects.push(s.add('wood',x,h-.5*u,0,0,{seed:349}))
  }else if(many){
   for(let j=0;j<3;j++)for(let i=0;i<8;i++){
    const b=s.add('wood',(i+.5)*w/8,(j+1)*h/3-u*.53,0,0,{seed:231+j*8+i});
    add(b,true)
   }
  }else if(key==='pair'){
   for(const side of [-1,1])add(s.add('wood',x+side*u*1.48,h-u*.5,0,0,{seed:349+side}),true)
  }else if(key==='plank'||key==='water'){
   add(Shapes.create(s,'wood','rectangle',{x:58,y:h-48,w:w-116,h:48},{seed:349}))
  }else if(key==='spin'){
   add(Shapes.create(s,'wood','rectangle',{x:55,y:h-45,w:117,h:45},{seed:349}))
  }else{
   const fixed=key==='gravity'||key==='wind';
   add(s.add('wood',x,key==='gravity'?h*.5:h-u*.5,0,0,{seed:349}),fixed)
  }
  if(key==='split')for(let t=0;t<620;t++)s.tick();
  return {s,key,w,h,u,objects,Body,t:0,independent:chips||breakup}
 }
 function step(scene){
  const {s,key,w,h,u,objects,Body}=scene,t=scene.t++,b=objects[0];
  if(key==='smoke'&&t===7)s.flame(w*.5,h-.88*u,3,.14);
  if(key==='drag'){
   const ms=t*1000/60;
   if(t===48)s.hold(b,{...b.position},[b],ms);
   if(t>=48&&t<=210){
    const ramp=(start,n)=>Math.max(0,Math.min(1,(t-start)/n));
    s.move({x:135+267*ramp(64,27)-241*ramp(142,25),y:h-43-64*ramp(48,16)},ms)
   }
   if(t===211)s.release(ms)
  }else if(key==='corner'){
   // Prescribed rotation around the upper left corner. Record the
   // centre's motion as well as omega, in the engine's tick units.
   const a=t<55?0:-.16+.16*Math.cos((t-55)*.060)+.41*Math.sin((t-55)*.069);
   Body.setAngle(b,a,true);
   Body.setPosition(b,{x:163+83.5*Math.cos(a)-37*Math.sin(a),y:149+83.5*Math.sin(a)+37*Math.cos(a)},true)
  }else if(key==='turn'){
   if(t===85)s.gravity(9.81,90);
   if(t===177)s.gravity(9.81,180);
   if(t===269)s.gravity(0,0)
  }else if(key==='pair'){
   const k=Math.max(0,Math.min(1,(t-42)/93,(303-t)/97));
   const span=u*(1.48-.936*(.5-.5*Math.cos(k*Math.PI)));
   for(let i=0;i<2;i++)Body.setPosition(objects[i],{x:w*.5+(i?span:-span),y:h-u*.5},true)
  }else if(key==='spin'&&t===76){
   s.gravity(4,0);Body.setVelocity(b,{x:6.25,y:-5.75});Body.setAngularVelocity(b,.115)
  }else if(key==='gravity'){
   if(t===120)s.gravity(9.81,90);
   if(t===232)s.gravity(9.81,180);
   if(t===355)s.gravity(0,0)
  }else if(key==='wind'){
   if(t>=75&&t<=141)s.wind(w*.5-1.6*u,h-u*1.74,1,0,1.08);
   if(t>=202&&t<=264)s.wind(w*.5+1.6*u,h-u*1.74,-1,0,1.08)
  }else if(key==='water'&&t===130)s.water.pour(w*.5,112,u,1);
  s.tick()
 }
 // Only the drawing sees the filtered list. No tick, particle lifetime
 // or collision may depend on the displayed proportion.
 function dustView(s,percent,paint){
  const original=s.particles;
  let amount=0;
  if(percent!==100)s.particles=original.filter(p=>p.type!=='sawdust'||percent===50&&amount++%2===0);
  try{return paint()}finally{s.particles=original}
 }
 return {modes,create,step,dustView}
})();
if(typeof module!=='undefined')module.exports=FlameScenes;
