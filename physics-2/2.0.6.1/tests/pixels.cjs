const {createCanvas}=require('@napi-rs/canvas');
const assert=require('node:assert/strict');
let width=800;
function surface(){
  const c=createCanvas(width,width/2);
  c.getBoundingClientRect=()=>({width});
  return c;
}
global.document={createElement:surface};
global.devicePixelRatio=1;
(async()=>{
  const {Runtime}=await import('../core/runtime.js');
  const {pile}=await import('../bench/load.js');
  const {Preview}=await import('../ui/preview.js');
  const {Preview:Full}=await import('../../2.0.4/ui/preview.js');
  const rt=new Runtime(),a=new Preview(surface()),b=new Full(surface()),f={};
  rt.load(pile(1000,'offset'),112005);
  a.prepare(rt);b.prepare(rt);
  let frames=0;
  const data=v=>v.ctx.getImageData(0,0,width,width/2).data;
  for(let n=0;n<63;n++){
    if(n===21)rt.grip.pick(610,390,true);
    if(n===23)rt.grip.pick(610,390);
    if(n>23&&n<41)rt.grip.move(610+(n-23)*.7,390-(n-23)*.6);
    if(n===41){rt.grip.release();rt.store.version++}
    if(n===43)rt.grip.pick(10,10,true);
    if(n===46){width=1066;a.prepare(rt);b.prepare(rt)}
    rt.run(n*1000/60,f);
    if(n%3&&n<20||n%4===0)continue;
    a.draw(rt);b.version=null;b.draw(rt);
    const l=data(a),r=data(b);
    let mismatch=0;
    for(let i=0;i<l.length;i++)if(l[i]!==r[i])mismatch++;
    assert.equal(mismatch,0,'pixel mismatch at tick '+n);
    frames++;
  }
  const clips=a.damage.partial;
  assert(clips>0);
  console.log({frames,clips});
})();
