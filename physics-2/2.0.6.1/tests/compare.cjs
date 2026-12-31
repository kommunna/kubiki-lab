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
import('./compare.js').then(async({compare})=>{
  console.log(JSON.stringify(await compare(process.argv[2],process.argv[3]==='old',canvas,next)));
})
