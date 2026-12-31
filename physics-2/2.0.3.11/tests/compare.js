import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {scenes} from '../bench/scenes.js';
const seed=112005;
function measure(b){
  let bb=0;
  for(let i=0;i<b.size;i++){
    const x=b.x[i],y=b.y[i],c=Math.cos(b.angle[i]),t=Math.sin(b.angle[i]),r=b.r[i];
    assert.ok(Number.isFinite(x+y+c+t+b.vx[i]+b.vy[i]+b.spin[i]));
    for(let j=0;j<i;j++){
      const dx=b.x[j]-x,dy=b.y[j]-y;
      if(dx*dx+dy*dy>2*(r+b.r[j])**2)continue;
      const a=Math.cos(b.angle[j]),d=Math.sin(b.angle[j]);
      const dot=Math.abs(a*c+d*t)+Math.abs(a*t-d*c);
      bb=Math.max(bb,Math.min(r+b.r[j]*dot-Math.max(Math.abs(dx*c+dy*t),Math.abs(dy*c-dx*t)),
        b.r[j]+r*dot-Math.max(Math.abs(dx*a+dy*d),Math.abs(dy*a-dx*d))));
    }
  }
  return {bb};
}
function summary(rows){
  const stats={};
  for(const key of Object.keys(rows[0])){
    const d=distribution(rows.map(r=>r[key]));
    stats[key]=[d.median,d.p95,d.mean,d.max,rows.at(-1)[key]].map(z=>+z.toFixed(5));
  }
  return stats;
}
function pressDepth(b){
  const x=b.x[299],y=b.y[299],c=Math.cos(b.angle[299]),s=Math.sin(b.angle[299]);
  let bb=0,db=0,wall=Math.max(0,30*(Math.abs(c)+Math.abs(s))-Math.min(x,y,1200-x,600-y));
  for(let i=0;i<299;i++){
    const dx=b.x[i]-x,dy=b.y[i]-y;
    const u=Math.abs(dx*c+dy*s)-30,v=Math.abs(dy*c-dx*s)-30;
    db=Math.max(db,6.5-Math.hypot(Math.max(0,u),Math.max(0,v))-Math.min(0,Math.max(u,v)));
    wall=Math.max(wall,6.5-Math.min(b.x[i],b.y[i],1200-b.x[i],600-b.y[i]));
    for(let j=0;j<i;j++){
      const d=(b.x[i]-b.x[j])**2+(b.y[i]-b.y[j])**2;
      if(d<169)bb=Math.max(bb,13-Math.sqrt(d));
    }
  }
  assert.ok(Number.isFinite(bb+db+wall));
  return {bb,db,wall};
}
// Look for passage through another body on the accepted CCD segments.
// The strict inner discs are rotation independent. Check the centre
// chord and exclude end overlaps (which are measured independently).
function audit(rt){
  const b=rt.store.rigid,world=rt.world,solve=world.solver.solve;
  const g=world.plan;
  let missed=0,cost=0;
  world.solver.solve=function(...args){
    const value=solve.apply(this,args);
    const start=performance.now();
    const pairs=rt.index.pairs,s=rt.store.slots;
    for(let n=0;n<pairs.rigidCount;n++){
      const e=pairs.rr[n],i=s.row[pairs.a[e]],j=s.row[pairs.b[e]];
      if(!g.h[i]||b.sleep[i]&&b.sleep[j])continue;
      const x=b.px[j]-b.px[i],y=b.py[j]-b.py[i],u=b.x[j]-b.x[i],v=b.y[j]-b.y[i];
      const r=Math.min(b.r[i],b.halfY[i])+Math.min(b.r[j],b.halfY[j]);
      if(x*u+y*v>=0||x*x+y*y<r*r||u*u+v*v<r*r)continue;
      if((x*v-y*u)**2<r*r*((u-x)**2+(v-y)**2))missed++;
    }
    cost+=performance.now()-start;
    return value;
  };
  return ()=>{const t={missed,cost};missed=cost=0;return t};
}

const {distribution}=await import('../bench/metrics.js');
const modes=process.argv.slice(2);
if(!modes.length){
  for(const mode of ['old','game'])
    process.stdout.write(execFileSync(process.execPath,[fileURLToPath(import.meta.url),mode],{encoding:'utf8'}));
}
for(const mode of modes){
  if(!['game','old'].includes(mode))throw Error('Use game or old');
  const v=mode==='old'?'2.0.3.10':'2.0.3.11';
  const {Runtime}=await import('../../'+v+'/core/runtime.js');
  for(const name of ['dense','press','flick'])for(const free of [true,false]){
    if(process.env.SCENE&&!process.env.SCENE.split(',').includes(name))continue;
    if(process.env.GRIP&&(process.env.GRIP==='free')!==free)continue;
    const scene=scenes.find(u=>u.id===name),balls=name==='press',dense=name==='dense';
    const rt=new Runtime(),rows=[],f={},cmd=scene.commands[0],k=cmd.body;
    rt.world.solver.gameMode=true;rt.world.solver.legacy=false;
    rt.load(scene,seed);rt.grip.free=free;
    const b=rt.store.rigid,inspect=audit(rt);
    for(let t=0;t<=cmd.tick;t++){rt.run(t*1000/60,f);inspect()}
    if(dense)assert.equal(f.active,0,'Dense stack should be asleep');
    const x0=b.x[k],y0=b.y[k],n=b.size,px=b.x.slice(),py=b.y.slice();
    const length=cmd.ticks;
    for(let i=1;i<=length+(dense?30:balls?22:15);i++){
      rt.run((cmd.tick+i)*1000/60,f);
      const {cost,missed}=inspect();
      assert.equal(f.steps,1);assert.equal(n,scene.count);assert.equal(b.size,n);
      assert.equal(rt.grip.row(),name==='flick'&&i>length?-1:k);
      let crossed=0,up=0,peak=0,floor=0;
      for(let j=0;j<n;j++){
        const radius=balls&&j!==k?6.5:b.r[j]*(Math.abs(b.cos[j])+Math.abs(b.sin[j]));
        floor=Math.max(floor,b.y[j]+radius-600);
        if(j===k)continue;
        const x=px[k]-px[j],u=b.x[k]-b.x[j];
        if(x<0&&u>=0&&Math.abs(((py[k]-py[j])*u-(b.y[k]-b.y[j])*x)/(u-x))<b.r[j])crossed++;
        peak=Math.max(peak,Math.hypot(b.vx[j],b.vy[j]));
        if(dense&&b.y[j]<580-Math.floor(j/50)*20)up++;
      }
      px.set(b.x);py.set(b.y);
      const z=balls?pressDepth(b):measure(b);
      const lag=rt.grip.row()<0?0:Math.hypot(b.x[k]-rt.grip.x,b.y[k]-rt.grip.y);
      const row={step:f.tickMs-cost,physics:f.physicsMs-cost,solve:f.solve-cost,ccd:f.ccd,bodies:f.active,bb:z.bb,db:z.db||0,floor,lag,travel:b.x[k]-x0,rise:y0-b.y[k],peak,up,missed,crossed,vx:b.vx[k]};
      assert.ok(Number.isFinite(lag+row.bb+peak+row.travel+floor));
      if(process.env.TRACE)console.error(i,...['travel','rise','lag','vx','bodies','ccd','bb','peak','step','up','missed'].map(k=>+row[k].toFixed(2)));
      rows.push(row);
      if(i===length||i===length+(dense?30:balls?22:15)){
        console.log(JSON.stringify({v,name,free,phase:i===length?'move':'post',...summary(rows),pass:rows.reduce((n,r)=>n+r.crossed,0),chord:rows.reduce((n,r)=>n+r.missed,0)}));
        rows.length=0;
      }
    }
  }
}
