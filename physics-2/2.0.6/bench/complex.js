import {BOX,DISC,POLYGON,CUBE,WOOD} from '../core/store.js';

export function comb(){
  // One spine and 298 teeth. The ends are inset by half a pitch.
  const p=[-447,15,-447,0];
  for(let n=0;n<298;n++){
    const x=-446.25+n*3;
    p.push(x,0,x,-32,x+1.5,-32,x+1.5,0);
  }
  p.push(447,0,447,15);
  return p;
}
export function fragments(s,random){
  for(let i=0;i<600;i++){
    const sides=5+(i%4),r=8+random()*3,u=7+random()*4,a=random()*Math.PI,p=[];
    for(let n=0;n<sides;n++){
      const angle=2*Math.PI*(n+.42*random())/sides;
      const x=r*Math.cos(angle),y=u*Math.sin(angle);
      p.push(x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a));
    }
    const g=s.polygon(p);
    s.add(POLYGON,WOOD,54+28*(i%40),586-28*Math.floor(i/40),1,1,g);
  }
}
const needs=['detect','solve','input'];
function placeCombs(s,angle){
  const p=comb(),c=Math.cos(angle),v=Math.sin(angle);
  if(angle)for(let k=0;k<p.length;k+=2){
    const x=p[k],y=p[k+1];
    p[k]=c*x-v*y;p[k+1]=v*x+c*y;
  }
  const g=s.polygon(p);
  s.add(POLYGON,WOOD,600,343,1,1,g);
  s.add(POLYGON,WOOD,600,257,1,1,g);
  s.rigid.angle[0]=-angle;s.rigid.angle[1]=Math.PI-angle;
  s.rigid.vy[0]=-38;s.rigid.vy[1]=38;
}
export const combs={
  id:'combs',name:'Две гребёнки',count:2,gravity:0,needs,commands:[],
  note:'По 299 соединённых элементов · ширина зубца 1,5 px · без гравитации',
  build(s){placeCombs(s,0)}
};
export const tilted={
  ...combs,id:'tilted',name:'Наклонные гребёнки',
  note:'Вершины повёрнуты на 0,001 рад до разбиения. Угол тела компенсирует поворот.',
  build(s){placeCombs(s,.001)}
};
export const diagonal={
  ...combs,id:'diagonal',name:'Гребёнки 45°',
  note:'Исходные контуры повёрнуты на 45°. Положение в мире совпадает с обычными гребёнками.',
  build(s){placeCombs(s,Math.PI/4)}
};
export const shapes={
  id:'shapes',name:'Рамки и арки',count:12,gravity:820,needs,commands:[],
  note:'Сквозные отверстия, тонкие стенки, П- и Г-образные опоры · захват за материал',
  build(s){
    const frame=s.polygon([-130,-95,130,-95,130,95,-130,95],
      [[-114,-78,114,-78,114,78,-114,78]]);
    const arch=s.polygon([0,0,260,0,260,210,239,210,239,20,21,20,21,210,0,210]);
    const elbow=s.polygon([0,0,24,0,24,160,197,160,197,180,0,180]);
    s.add(POLYGON,WOOD,190,503,1,1,frame);
    s.add(POLYGON,WOOD,585,387+s.shapes[arch].cy,1,1,arch);
    s.add(POLYGON,WOOD,880+s.shapes[elbow].cx,416+s.shapes[elbow].cy,1,1,elbow);
    for(let i=0;i<3;i++){
      s.add(DISC,CUBE,128+61*i,470,21);
      s.add(BOX,CUBE,523+62*i,480,22);
      s.add(DISC,CUBE,943+49*i,315,20);
    }
  }
};
