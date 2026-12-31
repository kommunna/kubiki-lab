import {BOX,CUBE} from '../core/store.js';

// One world unit is one physical pixel, independently of display zoom.
// Keep ~56% area occupancy, a 2:1 viewport and one continuous pile.
export function pile(count,layout='ideal'){
  if(!Number.isSafeInteger(count)||count<1)throw RangeError('Введите целое число кубиков от 1');
  const cols=Math.min(count,Math.round(Math.sqrt(2.5*count)));
  const rows=Math.ceil(count/cols);
  const height=Math.ceil(Math.max(30*Math.sqrt(count/2.5),20*rows+5,10*cols+5));
  const width=2*height,left=(width-20*cols)/2;
  return {id:'pile'+count,name:'Кубики',layout,count,width,height,cols,rows,commands:[],
    needs:['detect','solve','input'],gravity:820,
    note:({ideal:'Ровная',offset:'Через ряд +1 px',random:'Неравномерная'})[layout]+' · '+cols+' × '+rows+' · кубики 20 × 20 px · мир '+width+' × '+height+' px',
    build(store,seed){
      let state=seed>>>0;
      const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
      store.rigid.reserve(count);
      store.slots.reserve(count+1);
      for(let i=0;i<count;i++){
        const row=Math.floor(i/cols);
        const dx=layout==='offset'?row%2:layout==='random'?random()*2-1:0;
        const dy=layout==='random'?random()*.8:0;
        store.add(BOX,CUBE,left+10+20*(i%cols)+dx,height-10-20*row-dy,10);
      }
    }};
}
