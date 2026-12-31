import {BOX,CUBE,WOOD,IRON} from '../core/store.js';
import {pile} from './load.js';

const needs=['detect','solve','input','deformation','fracture'];
export const workshop={
  id:'workshop',name:'Дерево и железо',needs,count:12,gravity:820,commands:[],
  note:'Слева древесина, справа железо. Надавите на середину балки или включите молоток и коснитесь материала.',
  build(s){
    for(const [x,material] of [[307,WOOD],[893,IRON]]){
      for(const side of [-1,1])s.add(BOX,CUBE,x+side*167,523,57,77);
      s.add(BOX,material,x,431,247,15);
      s.add(BOX,material,x-128,376,49,40);
      s.add(BOX,material,x+122,368,36,48);
      s.add(BOX,material,x+2,307,218,13);
    }
  }
};
export const iron={
  id:'iron',name:'Изгиб железа',count:5,needs,gravity:820,commands:[],
  note:'Протяните балку между опорами. Молоток оставляет локальные вмятины. После отпускания сохраняется пластический изгиб.',
  build(s){
    s.add(BOX,CUBE,310,500,130,100);s.add(BOX,CUBE,890,500,130,100);
    s.add(BOX,IRON,600,384,445,16);
    s.add(BOX,IRON,605,286,62,82);s.add(BOX,IRON,134,518,35,82);
  }
};
export function timber(count=1000,metal=false){
  const scene=pile(count);
  return {...scene,layout:undefined,id:(metal?'iron':'wood')+count,name:metal?'Железные блоки':'Деревянные блоки',needs,
    note:metal?'Блоки железа 20 × 20 px · перемешайте кучу и отпустите захват':count===300?'300 заготовок 20 × 20 px · перемешайте кучу и ударьте по щепкам соседним блоком. Лежащие щепки сохраняются.':'Плотная укладка · блоки 20 × 20 px · возможны сколы, раскол вдоль волокон и поперечный излом',
    build(s,seed){
      scene.build({rigid:s.rigid,slots:s.slots,add:(shape,m,...args)=>s.add(shape,metal?IRON:WOOD,...args)},seed);
    }};
}
export const fracture={
  id:'fracture',name:'Массовый раскол',count:200,gravity:820,needs,commands:[{action:'wave',tick:32}],
  note:'200 заготовок · общий удар на такте 33. Повторите удар кнопкой или расколите щепку молотком.',
  build(s){
    for(let i=0;i<200;i++)s.add(BOX,WOOD,68+56*(i%20),514-38*Math.floor(i/20),24,13);
  }
};

// Both versions receive the same two bodies. No preloaded damage or
// artificial force input. Tests drive the same pick/move path as the UI.
export function clampScene(top=false,metal=false){
  const mat=metal?IRON:WOOD;
  return {id:top?'clampTop':'clamp',name:top?'Сжатие · материал сверху':'Сжатие · материал снизу',
    count:2,width:1200,height:600,gravity:820,needs,commands:[],
    note:'Возьмите верхний кубик за центр и нажмите вниз. Точное повторение на 4, 24 и 29 px доступно по ссылке «Сравнение» под графиком.',
    build(s){
      s.add(BOX,top?CUBE:mat,600,590,10);
      s.add(BOX,top?mat:CUBE,600,570,10);
    }};
}

// Same row order and poses in the manual scene and both A/B runtimes.
export function stackScene(plain=false){
  return {id:plain?'stackCubes':'stackWood',
    name:plain?'Стопка · три кубика':'Стопка · дерево в середине',
    count:3,width:1200,height:600,gravity:820,needs,commands:[],
    note:'Возьмите верхний кубик за центр и ведите его к полу. Под графиком есть автоматическое сравнение с 2.0.6.3.',
    build(s){
      s.add(BOX,CUBE,600,590,10);
      s.add(BOX,plain?CUBE:WOOD,600,570,10);
      s.add(BOX,CUBE,600,550,10);
    }};
}
