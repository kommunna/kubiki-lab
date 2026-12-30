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
  if(id==='rest'||id==='press'||id==='outline')return;
  for(let j=1;j<=3;j++){
    const b=s.layers[j];
    for(let i=0;i<b.size;i++){
      const x=b.x[i],y=b.y[i];
      if(j===1){
        b.vx[i]=(600-x)*.12+(rand()-.5)*20;
        b.vy[i]=id==='fall'?40+rand()*12:id==='mixed'?65+rand()*20:(300-y)*.17;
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
  return {id,name,count,needs,note,commands,reverseEvery:190,build(s,seed){
    const rand=generator(seed);make(s,rand);velocities(s,id,rand);
  }};
}
export const scenes=[
  scene('fall','Падение кубов',1000,solid,'40 × 25 кубов с начальной скоростью вниз',
    (s,r)=>grid(s,r,CUBE,1000,40,120,420,24,7,1,16)),
  scene('rest','Кубы в покое',1000,solid,'Проверка повторного использования индекса и пар',
    (s,r)=>grid(s,r,CUBE,1000,50,100,H,20,10)),
  scene('sand','Песок',10000,[...solid,'grains'],'10 000 движущихся песчинок',
    (s,r)=>grid(s,r,SAND,10000,125,225,554,6,2.1,1.3)),
  scene('water','Вода',10000,[...solid,'liquid'],'10 000 движущихся капель',
    (s,r)=>grid(s,r,WATER,10000,125,225,554,6,2.35,.9)),
  scene('mixed','Общая сцена',21000,[...breakable,'grains','liquid'],
    '1 000 кубов, 10 000 песчинок и 10 000 капель',
    (s,r)=>{
      grid(s,r,CUBE,1000,50,50,301,22,6,1.4,14);
      grid(s,r,SAND,10000,143,12,596,4,1.5,.75);
      grid(s,r,WATER,10000,143,616,596,4,1.64,.55);
    }),
  scene('press','Сдавливание',300,[...solid,'input'],'Куб 60 × 60 проходит через плотную группу из 299 шариков 13 × 13',
    (s,r)=>{
      grid(s,r,CUBE,299,23,878,H,14,6.5,0,14,DISC);
      s.add(BOX,CUBE,822,570,30);
      for(let i=0;i<299;i++){
        s.rigid.vx[i]=(1039-s.rigid.x[i])*.21;
        s.rigid.vy[i]=(509-s.rigid.y[i])*.21;
      }
    },[{action:'sweep',tick:125,body:299,vx:2088},{action:'sweep',tick:135,body:299,vx:0}]),
  scene('outline','Сложный контур',302,solid,'299 выступов, вращение, 300 шариков и быстрый пролёт куба',
    (s,r)=>{
      const points=[-448.5,22,-448.5,0];
      for(let i=0;i<299;i++){
        const x=-448.5+i*3;
        points.push(x,-22,x+1.5,-22,x+1.5,0,x+3,0);
      }
      points.push(448.5,22);
      s.add(POLYGON,WOOD,570,300,1,1,s.polygon(points));
      s.rigid.spin[0]=.31;s.rigid.angle[0]=-.49;s.rigid.vx[0]=20;
      grid(s,r,CUBE,300,30,60,465,36,7,2,34,DISC);
      s.add(BOX,CUBE,30,298,8);
    },[{action:'sweep',tick:40,body:301,vx:68400},{action:'sweep',tick:41,body:301,vx:0}]),
  scene('fracture','Разрушение',200,breakable,'200 заготовок в движении. Разломы ещё не подключены',
    (s,r)=>grid(s,r,WOOD,200,20,70,565,53,22,1),[{action:'load',tick:30,target:'all'}]),
  scene('burn','Горение',200,[...breakable,'thermal','grains'],'200 заготовок в движении. Горение ещё не подключено',
    (s,r)=>grid(s,r,WOOD,200,20,70,565,53,22,1),[{action:'ignite',tick:0,target:'all'}])
];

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
    for(let i=0;i<b.size;i++)for(const key of b.keys)if(key!=='slot')feed(b[key][i]);
  }
  for(let i=1;i<s.shapes.length;i++)for(const x of s.shapes[i].points)feed(x);
  return (h>>>0).toString(16).padStart(8,'0');
}
