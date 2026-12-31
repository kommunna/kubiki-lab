const {createCanvas}=require('@napi-rs/canvas');
global.Path2D=require('@napi-rs/canvas').Path2D;
const canvas=createCanvas(800,400);
canvas.getBoundingClientRect=()=>({width:800,height:400});
global.document={createElement:()=>createCanvas(800,400)};
global.devicePixelRatio=1;
const period=1000/60;
function next(){
  return new Promise(resolve=>setTimeout(resolve,Math.max(1,Math.ceil(period-performance.now()%period))));
}
import('./compare.js').then(async({compare,squeeze})=>{
  if(process.argv[2]==='stack'){
    for(const [id,dist] of [['stackWood',4],['stackWood',24],['stackWood',29],['stackCubes',44],['clamp',24]]){
      for(const free of [true,false])for(const old of [free,!free]){
        const a=await squeeze(old,canvas,next,dist,false,free,false,id);
        console.log(JSON.stringify(a));
        const cut=id!=='stackCubes'&&dist>4;
        if(!old&&(a.flip||a.contactLost||a.before>.5||a.deep||
           Boolean(a.firstSplit)!==cut||!cut&&a.damage>0))
          throw Error('Сжатие: потеря опоры, повреждение или потеря захвата');
      }
    }
    return;
  }
  if(process.argv[2]==='clamp'){
    const metal=process.argv[3]==='iron';
    for(const top of [false,true])for(const free of [true,false])for(const dist of [4,24,29]){
      for(const old of [true,false]){
        const a=await squeeze(old,canvas,next,dist,top,free,metal);
        console.log(JSON.stringify(a));
        if(!old&&(a.flip||a.contactLost||a.before>.5||
            (dist===4?a.damage>0||a.height!==20:metal?a.height>=20:!a.firstSplit)))
          throw Error('Нарушена передача давления');
      }
    }
    return;
  }
  console.log(JSON.stringify(await compare(process.argv[2],process.argv[3]==='old',canvas,next)));
})
