import {CUBE,SAND,WATER,OUTLINE} from '../core/store.js';

export const W=1200,H=600,DEFAULT_SEED=162001;
function generator(seed){
  let x=seed>>>0;
  return ()=>((x=(Math.imul(x,1664525)+1013904223)>>>0)/4294967296);
}
function grid(s,rand,type,count,cols,left,bottom,pitch,r,noise=0,dy=pitch){
  for(let i=0;i<count;i++){
    const x=left+(i%cols+.5)*pitch;
    const y=bottom-(Math.floor(i/cols)+.5)*dy;
    s.add(type,x+(rand()-.5)*noise,y+(rand()-.5)*noise,r);
  }
}
const solid=['spatial','detect','solve','rigid'];
const granular=[...solid,'grains'], fluid=[...solid,'liquid'];
const breakable=[...solid,'deformation','fracture'];
function scene(id,name,count,needs,note,make,commands=[]){
  return {id,name,count,needs,note,commands,build:(s,seed)=>make(s,generator(seed))};
}
export const scenes=[
  scene('fall','Падение кубов',1000,solid,'40 × 25 кубов над основанием',
    (s,r)=>grid(s,r,CUBE,1000,40,120,420,24,7,1,16)),
  scene('rest','Кубы в покое',1000,solid,'Укладка без начальной скорости. Сон ещё не проверяется',
    (s,r)=>grid(s,r,CUBE,1000,50,100,H,20,10)),
  scene('sand','Песок',10000,granular,'10 000 отдельных песчинок',
    (s,r)=>grid(s,r,SAND,10000,125,225,554,6,2.1,1.3)),
  scene('water','Вода',10000,fluid,'10 000 отдельных капель',
    (s,r)=>grid(s,r,WATER,10000,125,225,H,6,2.35,.9)),
  scene('mixed','Общая сцена',21000,[...breakable,'grains','liquid'],
    '1 000 кубов, 10 000 песчинок и 10 000 капель',
    (s,r)=>{
      grid(s,r,CUBE,1000,50,50,301,22,6,1.4,14);
      grid(s,r,SAND,10000,143,12,596,4,1.5,.75);
      grid(s,r,WATER,10000,143,616,596,4,1.64,.55);
    }),
  scene('press','Сдавливание',300,[...solid,'input'],'Куб 60 × 60 и 299 шариков 13 × 13. Пунктир показывает путь курсора',
    (s,r)=>{
      grid(s,r,CUBE,299,23,878,H,14,6.5);
      s.add(CUBE,822,570,30);
    },[{action:'hold',tick:125,body:299,x:822,y:570},
       {action:'move',tick:126,through:135,x:1170,y:570,curve:'linear'},
       {action:'release',tick:186}]),
  scene('outline','Сложный контур',1,solid,'Замкнутый гребенчатый контур с 299 выступами',
    s=>{
      const points=[60,540,60,220];
      for(let i=0;i<299;i++){
        const x=60+i*3.6;
        points.push(x,60,x+1.8,60,x+1.8,220,x+3.6,220);
      }
      points.push(60+299*3.6,540);
      s.contour=new Float64Array(points);
      s.add(OUTLINE,598.2,300,538.2);
    }),
  scene('fracture','Разрушение',200,breakable,'200 деревянных заготовок для одновременного разлома',
    (s,r)=>grid(s,r,CUBE,200,20,70,565,53,22,1),
    [{action:'load',tick:30,target:'all'}]),
  scene('burn','Горение',200,[...breakable,'thermal','grains'],'200 заготовок с общей командой поджига',
    (s,r)=>grid(s,r,CUBE,200,20,70,565,53,22,1),
    [{action:'ignite',tick:0,target:'all'}])
];

// FNV-1a is a regression fingerprint, not a proof of physical correctness.
export function fingerprint(runtime){
  const s=runtime.store, view=new DataView(new ArrayBuffer(8));
  let h=2166136261;
  function feed(x){
    view.setFloat64(0,x,true);
    for(let i=0;i<8;i++)h=Math.imul(h^view.getUint8(i),16777619);
  }
  for(const c of JSON.stringify([runtime.scene.id,runtime.seed,runtime.scene.commands]))feed(c.charCodeAt(0));
  for(let i=0;i<s.size;i++){feed(s.kind[i]);feed(s.x[i]);feed(s.y[i]);feed(s.r[i])}
  for(const x of s.contour)feed(x);
  return (h>>>0).toString(16).padStart(8,'0');
}
