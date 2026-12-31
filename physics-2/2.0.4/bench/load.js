import {BOX,CUBE} from '../core/store.js';

// One world unit is one physical pixel, independently of display zoom.
// Keep ~56% area occupancy, a 2:1 viewport and one continuous pile.
export function pile(count){
  if(!Number.isSafeInteger(count)||count<1)throw RangeError('Введите целое число кубиков от 1');
  const cols=Math.min(count,Math.round(Math.sqrt(2.5*count)));
  const rows=Math.ceil(count/cols);
  const height=Math.ceil(Math.max(30*Math.sqrt(count/2.5),20*rows+5,10*cols+5));
  const width=2*height,left=(width-20*cols)/2;
  return {id:'pile'+count,name:'Кубики',count,width,height,cols,rows,commands:[],
    needs:['detect','solve','input'],gravity:820,
    note:cols+' × '+rows+' · кубики 20 × 20 px · мир '+width+' × '+height+' px',
    build(store){
      store.rigid.reserve(count);
      store.slots.reserve(count+1);
      for(let i=0;i<count;i++){
        store.add(BOX,CUBE,left+10+20*(i%cols),height-10-20*Math.floor(i/cols),10);
      }
    }};
}
