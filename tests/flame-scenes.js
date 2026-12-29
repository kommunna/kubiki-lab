'use strict';
// The two views share a single physical world, including the RNG stream.
const FlameScenes=(()=>{
 const modes={
  one:['Кубик','Огонь поднимается от дерева. Дождитесь первых трещин или включите ускорение.',2120],
  pair:['Два очага','Сначала встречаются верхушки. При расхождении кубиков между ними снова виден просвет.',355],
  plank:['Доска','Поджиг в центре. Огонь расширяется по мере распространения по доске.',2050],
  spin:['Бросок','Горящий брусок получает импульс и закручивается в полёте.',288],
  gravity:['Гравитация','Через две секунды тяга повернётся вправо, затем вниз. В конце опыта наступит невесомость.',510],
  wind:['Ветер','Два встречных порыва по очереди отклоняют вершину.',310],
  water:['Вода','Капля попадает в середину доски. Огонь гаснет по мере того, как дерево намокает.',345],
  split:['Раскол','Опыт начинается за секунду до первого откола. Посмотрите на яркость вдоль нового шва.',570],
  many:['24 кубика','Один шаг физики на оба окна. Все 24 кубика подожжены одновременно.',390]
 };
 function create(engine,key,bench=false){
  engine.resetSeed?.();
  const {Sandbox,RigidBodies:{Body},Shapes}=engine;
  const many=key==='many',w=bench?1280:many?840:540,h=bench?720:many?462:297;
  const u=many?Math.floor(h/11):bench?68:key==='plank'||key==='water'?86:key==='gravity'?51:key==='spin'?62:82;
  const s=new Sandbox(w,h,u),x=w*.5,objects=[];
  function add(b,fixed){
   objects.push(b);
   if(fixed)Body.setStatic(b,true);
   s.ignite(b)
  }
  if(many){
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
  return {s,key,w,h,u,objects,Body,t:0}
 }
 function step(scene){
  const {s,key,w,h,u,objects,Body}=scene,t=scene.t++,b=objects[0];
  if(key==='pair'){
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
 return {modes,create,step}
})();
if(typeof module!=='undefined')module.exports=FlameScenes;
