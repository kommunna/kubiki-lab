import {workshop,iron,timber,fracture,clampScene,stackScene} from './materials.js';
import {combs,tilted,diagonal,shapes,fragments} from './complex.js';
import {pile} from './load.js';
import {BOX,DISC,POLYGON,CUBE,WOOD,SAND,WATER} from '../core/store.js';
export const W=1200,H=600,DEFAULT_SEED=162001;
function generator(seed){
  let x=seed>>>0;
  return ()=>((x=(Math.imul(x,1664525)+1013904223)>>>0)/4294967296);
}
function grid(s,rand,type,count,cols,left,bottom,pitch,r,noise=0,dy=pitch,shape=type===SAND||type===WATER?DISC:BOX){
  for(let i=0;i<count;i++){
    const x=left+(i%cols+.5)*pitch;
    const y=bottom-(Math.floor(i/cols)+.5)*dy;
    s.add(shape,type,x+(rand()-.5)*noise,y+(rand()-.5)*noise,r);
  }
}
function velocities(s,id,rand){
  if(id==='local'){s.rigid.vx[1000]=110;s.rigid.spin[1000]=1;return}
  if(id==='shards'||id==='dense'||id==='flick'||id==='throw'||id==='sand'||id==='fall'||id==='rest'||id==='press'||id==='outline'||id==='mixed')return;
  for(let j=1;j<=3;j++){
    const b=s.layers[j];
    for(let i=0;i<b.size;i++){
      const x=b.x[i],y=b.y[i];
      if(j===1){
        b.vx[i]=(600-x)*.12+(rand()-.5)*20;
        b.vy[i]=(300-y)*.17;
        b.spin[i]=(rand()-.5)*3;
      }else{
        b.vx[i]=(600-x)*.26+(rand()-.5)*38;
        b.vy[i]=(280-y)*.27+(rand()-.5)*36;
      }
    }
  }
}
const solid=['detect','solve'],breakable=[...solid,'deformation','fracture'];
function scene(id,name,count,needs,note,make,commands=[]){
  const indexOnly=['local','water'].includes(id);
  return {id,name,count,needs,note,commands,indexOnly,gravity:id==='outline'?0:820,reverseEvery:indexOnly?190:0,build(s,seed){
    const rand=generator(seed);make(s,rand);velocities(s,id,rand);
  }};
}
export const scenes=[
  workshop,stackScene(),stackScene(true),clampScene(),clampScene(true),iron,fracture,timber(300),timber(),timber(1000,true),
  ...[500,1000,2000,5000].map(n=>pile(n)),
  shapes,combs,tilted,diagonal,
  scene('shards','600 осколков',600,[...solid,'input'],
    '600 независимых выпуклых тел · от 5 до 8 граней · перемещайте и сдавливайте осколки',fragments),
  scene('fall','Падение кубов',1000,solid,'40 × 25 кубов · случайное смещение по горизонтали ±0,5 px',
    (s,r)=>{
      for(let i=0;i<1000;i++)s.add(BOX,CUBE,132+i%40*24+r()-.5,412-Math.floor(i/40)*16,7);
    }),
  scene('rest','Кубы в покое',1000,solid,'Проверка повторного использования индекса и пар',
    (s,r)=>grid(s,r,CUBE,1000,50,100,H,20,10)),
  scene('sand','Песок',10001,[...solid,'grains','input'],'10 000 песчинок · с такта 42 куб сдвигает насыпь вправо',
    (s,r)=>{
      s.add(BOX,CUBE,470,542,38);
      grid(s,r,SAND,10000,125,595,524,4.8,2.1,.5);
    },[{action:'press',tick:42,body:0,x:835,y:562,ticks:26}]),
  scene('water','Вода',10000,[...solid,'liquid'],'Только индекс · 10 000 движущихся капель',
    (s,r)=>grid(s,r,WATER,10000,125,225,554,6,2.35,.9)),
  scene('mixed','Общая сцена',11000,[...solid,'grains'],'1 000 кубов со смещением ±0,5 px и 10 000 песчинок',
    (s,r)=>{
      for(let i=0;i<1000;i++)s.add(BOX,CUBE,61+i%50*22+r()-.5,284-Math.floor(i/50)*14,6);
      grid(s,r,SAND,10000,200,80,594,5.2,2.1,.6);
    }),
  scene('local','Локальный поиск',21001,[],
    'Только индекс · один движущийся куб и 21 000 неподвижных объектов',
    (s,r)=>{
      grid(s,r,CUBE,1000,50,50,301,22,6,1.4,14);
      grid(s,r,SAND,10000,143,12,596,4,1.5,.75);
      grid(s,r,WATER,10000,143,616,596,4,1.64,.55);
      s.add(BOX,CUBE,44,311,10);
    }),
  scene('dense','Плотная укладка',1000,[...solid,'input'],'50 × 20 кубиков · центр на 240 px вправо за 60 шагов, затем удержание',
    (s,r)=>grid(s,r,CUBE,1000,50,100,H,20,10),
    [{action:'press',tick:60,body:525,offsetX:240,ticks:60}]),
  scene('flick','Рывок и бросок',50,[...solid,'input'],'Нижний куб · на 450 px вправо и 5 px вверх за 9 шагов, затем бросок',
    s=>{for(let i=0;i<50;i++)s.add(BOX,CUBE,645+i%10*40,420+Math.floor(i/10)*40,20)},
    [{action:'press',tick:185,body:40,x:1095,y:575,ticks:9},{action:'release',tick:194}]),
  scene('press','Сдавливание',300,[...solid,'input'],'Куб 60 × 60 вдавливает в угол 299 шариков 13 × 13',
    (s,r)=>{
      grid(s,r,CUBE,299,23,878,H,14,6.5,0,14,DISC);
      s.add(BOX,CUBE,822,570,30);
    },[{action:'press',tick:125,body:299,x:1170,y:570,ticks:10}]),
  scene('throw','Бросок',121,[...solid,'input'],'Куб 60 × 60 летит со скоростью 3 600 px/с по горизонтали в пирамиду из 120 кубиков',
    (s,r)=>{
      for(let y=0;y<15;y++)for(let x=0;x<15-y;x++)
        s.add(BOX,CUBE,780+(x-(14-y)*.5)*18.08+(r()-.5)*.035,591-18*y,9);
      s.add(BOX,CUBE,100,570,30);
    },[{action:'launch',tick:80,body:120,vx:3600,vy:-480}]),
  scene('outline','Сложный контур',302,solid,'299 выступов, вращение, 300 шариков и быстрый пролёт куба',
    (s,r)=>{
      const points=[-448.5,22,-448.5,0];
      for(let i=0;i<299;i++){
        const x=-448.5+i*3;
        points.push(x,-22,x+1.5,-22,x+1.5,0,x+3,0);
      }
      points.push(448.5,22);
      s.add(POLYGON,WOOD,570,300,1,1,s.polygon(points));
      s.rigid.spin[0]=.31;s.rigid.angle[0]=-.52;s.rigid.vx[0]=20;
      grid(s,r,CUBE,150,15,12,172,18,7,1,16,DISC);
      grid(s,r,CUBE,150,15,918,592,18,7,1,16,DISC);
      s.add(BOX,CUBE,30,298,8);
    },[{action:'launch',tick:40,body:301,vx:68400,vy:0}]),
  scene('burn','Горение',200,[...breakable,'thermal','grains'],'200 заготовок в движении. Горение ещё не подключено',
    (s,r)=>grid(s,r,WOOD,200,20,70,565,53,22,1),[{action:'ignite',tick:0,target:'all'}])
];

const mixed=scenes.find(s=>s.id==='mixed');
scenes.splice(scenes.indexOf(mixed)+1,0,{
  ...mixed,id:'drag',name:'Куб на песке',needs:[...mixed.needs,'input'],
  note:'Куб № 25 · шаги 109–144 вправо на 144 px · отпускание на шаге 145',
  commands:[{action:'press',tick:108,body:25,offsetX:144,ticks:36},{action:'release',tick:144}]
});

export function fingerprint(runtime){
  const s=runtime.store,view=new DataView(new ArrayBuffer(8));
  let h=2166136261;
  function feed(x){
    view.setFloat64(0,x,true);
    for(let i=0;i<8;i++)h=Math.imul(h^view.getUint8(i),16777619);
  }
  for(const c of JSON.stringify([runtime.scene.id,runtime.seed,runtime.scene.commands]))feed(c.charCodeAt(0));
  for(let j=1;j<=3;j++){
    const b=s.layers[j];
    for(let i=0;i<b.size;i++)for(const key of b.keys)if(key!=='slot'&&key!=='revision')feed(b[key][i]);
  }
  for(let i=1;i<s.shapes.length;i++)if(s.shapes[i])for(const p of s.shapes[i].rings){feed(p.length);for(const x of p)feed(x)}
  return (h>>>0).toString(16).padStart(8,'0');
}
