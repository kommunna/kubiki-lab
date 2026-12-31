import assert from 'node:assert/strict';
import {Runtime as Reference} from '../../2.0.6.2/core/runtime.js';
import {Runtime} from '../core/runtime.js';
import {BOX,CUBE,WOOD,IRON} from '../core/store.js';
import {grain,sample} from '../materials/timber.js';

function setup(Engine,build,count=1){
  const rt=new Engine(),s=rt.store,b=s.rigid,d=rt.world.materials,f={};
  rt.load({count,gravity:0,commands:[],build},112005);
  rt.run(0,f);
  const step=(n=1)=>{
    while(n--){
      const next=rt.clock.tick+1;
      rt.run(next*1000/60,f,next);
    }
  };
  return {rt,s,b,d,step};
}
// Replay two calibrated opposed reactions at the input of the material
// law. The value is independent of changes in the solver's contact count.
function load(Engine,power,opposed){
  const {s,b,d,step}=setup(Engine,s=>s.add(BOX,WOOD,300,200,10));
  const live=d.finish.bind(d);
  d.finish=rt=>{
    if(b.size===1){
      d.loads.offer(0,-10,0,1,0,power,opposed?2:1);
      if(opposed)d.loads.offer(0,10,0,-1,0,power,2);
    }
    live(rt);
  };
  step(1);
  function damage(){
    const f=d.states[b.slot[0]]?.front;
    return b.size>1?1:f?1-f.remaining/f.strength:0;
  }
  const first=damage();
  step(opposed?59:6);
  const last=damage();
  if(Engine===Runtime){
    if(power<1000)assert.equal(last,first);
    else assert.equal(b.size,2);
  }
  return [first,last];
}
function grainCut(Engine){
  const {s,b,d,step}=setup(Engine,s=>s.add(BOX,WOOD,300,240,40,9));
  const root=Engine===Runtime?grain(s,0):null;
  d.strike(0,-40,0,670,1,0);step();
  if(Engine===Runtime)assert.equal(b.size,1);
  // A genuinely new, strong blow must not be lost inside the guard.
  d.strike(0,-40,0,2250,1,0);step();
  assert.equal(b.size,2);
  assert(b.r[1]>2*b.halfY[1]);
  if(root){
    for(let i=0;i<2;i++){
      const k=b.slot[i];
      assert.equal(grain(s,i),root);
      assert(Math.abs((b.x[i]-s.stock.x[k])-(b.x[0]-s.stock.x[b.slot[0]]))<1e-8);
      assert(Math.abs((b.y[i]-s.stock.y[k])-(b.y[0]-s.stock.y[b.slot[0]]))<1e-8);
      const n=root.knots[0],h={x:n.u-s.stock.x[k],y:n.y-s.stock.y[k],nx:1,ny:0};
      sample(s,i,h);
      assert(h.knot>.999);
    }
  }
  return [b.r[1]*2,b.halfY[1]*2];
}
function metal(Engine){
  const {s,b,d,step}=setup(Engine,s=>{
    s.add(BOX,IRON,240,120,54,4);
    s.add(BOX,IRON,850,120,54,22);
  },2);
  const out=[];
  for(const power of [340,880,2400]){
    const before=[b.halfY[0],b.halfY[1]];
    d.strike(0,0,-b.halfY[0],power);d.strike(1,0,-b.halfY[1],power);
    step(30);
    out.push(before.map((h,i)=>+(b.halfY[i]-h).toFixed(3)));
    b.vx.fill(0);b.vy.fill(0);b.spin.fill(0);
    assert.equal(d.moving.size,0);
  }
  if(Engine===Runtime){
    assert(out[0].every(v=>v===0));
    assert(Math.abs(out[1][0])>Math.abs(out[1][1])&&out[1][1]===0);
    assert(out[2][1]!==0);
  }
  return out;
}
// Separate real CCD impacts on a chip from fresh timber, a held chip,
// a newly born chip and a manually placed blank of comparable size.
function collision(Engine,mode){
  const manual=mode==='manual';
  const {rt,s,b,d,step}=setup(Engine,s=>s.add(BOX,WOOD,300,120,3.5,manual?.65:1.2));
  if(!manual){
    d.strike(0,0,0,2200,1,0);step();
    assert.equal(b.size,2);
  }
  const k=b.slot[0],id=s.slots.id[k];
  if(Engine===Runtime&&!manual)assert.equal(s.stock.chip[k],1);
  // Keep the second fragment alive, outside the impact zone.
  if(!manual){b.x[1]=720;b.y[1]=470;s.touch(b.slot[1])}
  b.vx.fill(0);b.vy.fill(0);b.spin.fill(0);
  if(mode!=='newborn')step(20);
  if(mode==='held')rt.grip.hold(0,b.x[0],b.y[0]);
  const hitter=s.add(BOX,CUBE,b.x[0]-21,b.y[0],6);
  b.vx[b.size-1]=1480;
  step();
  const gone=!s.handles.has(id);
  if(Engine===Runtime){
    assert.equal(gone,mode==='impact');
    if(gone){
      assert(d.dust.count>0&&d.dusted===1);
      assert.equal(rt.index.sweep.first[k],0);
      assert(!s.planks[k]&&!d.states[k]&&!b.poses[k]);
      assert(s.handles.has(hitter));
      step(30);assert.equal(d.dust.count,0);
    }
  }
  return gone;
}
function rest(){
  const {rt,s,b,d,step}=setup(Runtime,s=>s.add(BOX,WOOD,300,120,3.5,1.2));
  d.strike(0,0,0,2200,1,0);step();
  for(let i=0;i<2;i++){
    b.x[i]=300+i*100;b.y[i]=600-b.halfY[i];b.vx[i]=b.vy[i]=b.spin[i]=0;s.touch(b.slot[i]);
  }
  rt.world.gravity=820;step(100);
  assert.equal(b.size,2);assert.equal(d.dusted,0);assert.equal(b.active,0);
}
for(const Engine of [Reference,Runtime]){
  console.log(Engine===Runtime?'2.0.6.3':'2.0.6.2');
  console.log('opposed 350 / 820 / 1800',...[350,820,1800].map(p=>load(Engine,p,true)));
  console.log('one 680 pulse held for seven ticks',load(Engine,680,false));
  console.log('along grain',grainCut(Engine));
  console.log('metal, change of half-height',metal(Engine));
  for(const mode of ['impact','held','newborn','manual'])console.log(mode,'dust',collision(Engine,mode));
}
rest();console.log('resting chips asleep');
