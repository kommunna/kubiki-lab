import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const seed=112005;
const first=new Int32Array(243*123),next=new Int32Array(10000);
function measure(s){
  const b=s.rigid,g=s.sand;let gg=0,gb=0,bb=0,bodies=0;
  first.fill(-1);
  if(g.size)assert.equal(g.size,10000);
  for(let i=0;i<g.size;i++){
    const x=g.x[i],y=g.y[i];assert.ok(Number.isFinite(x+y+g.vx[i]+g.vy[i]));
    assert.ok(x>=g.r[i]&&x<=1200-g.r[i]&&y>=g.r[i]&&y<=600-g.r[i]);
    const cell=244+Math.floor(x/5)+243*Math.floor(y/5);
    for(let a=cell-243;a<=cell+243;a+=243)for(let k=a-1;k<=a+1;k++)for(let j=first[k];j>=0;j=next[j]){
      const d=(x-g.x[j])**2+(y-g.y[j])**2;
      if(d<4.2**2)gg=Math.max(gg,4.2-Math.sqrt(d));
    }
    next[i]=first[cell];first[cell]=i;
  }
  for(let i=0;i<b.size;i++){
    const x=b.x[i],y=b.y[i],c=Math.cos(b.angle[i]),t=Math.sin(b.angle[i]),r=b.r[i];
    assert.ok(Number.isFinite(x+y+c+t+b.vx[i]+b.vy[i]+b.spin[i]));
    bodies+=1-b.sleep[i];
    const rad=Math.SQRT2*r+2.1;
    const min=Math.max(0,Math.floor((x-rad)/5)),max=Math.min(239,Math.floor((x+rad)/5));
    for(let k=Math.max(0,Math.floor((y-rad)/5));k<=Math.min(119,Math.floor((y+rad)/5));k++)
      for(let m=min;m<=max;m++)for(let j=first[244+243*k+m];j>=0;j=next[j]){
        const dx=g.x[j]-x,dy=g.y[j]-y;
        const u=Math.abs(dx*c+dy*t)-r,v=Math.abs(dy*c-dx*t)-r;
        gb=Math.max(gb,2.1-Math.sqrt(Math.max(0,u)**2+Math.max(0,v)**2)-Math.min(0,Math.max(u,v)));
      }
    for(let j=0;j<i;j++){
      const dx=b.x[j]-x,dy=b.y[j]-y;
      if(dx*dx+dy*dy>2*(r+b.r[j])**2)continue;
      const a=Math.cos(b.angle[j]),d=Math.sin(b.angle[j]);
      const dot=Math.abs(a*c+d*t)+Math.abs(a*t-d*c);
      bb=Math.max(bb,Math.min(r+b.r[j]*dot-Math.max(Math.abs(dx*c+dy*t),Math.abs(dy*c-dx*t)),
        b.r[j]+r*dot-Math.max(Math.abs(dx*a+dy*d),Math.abs(dy*a-dx*d))));
    }
  }
  return {gg,gb,bb,bodies};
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
function state(hash,rt){
  for(const bank of [rt.store.rigid,rt.store.sand]){
    for(const key of ['x','y','vx','vy','angle','spin','sleep']){
      if(bank[key])hash.update(bank[key].subarray(0,bank.size));
    }
  }
  if(rt.store.sand.size)hash.update(rt.world.sand.q.sleep.subarray(0,rt.store.sand.size+1));
}
// Look for passage through another body on the accepted CCD segments.
// The strict inner discs are rotation independent. Check the centre
// chord and exclude end overlaps (which are measured independently).
function audit(rt){
  const b=rt.store.rigid,world=rt.world,solve=world.solver.solve;
  const g=world.plan;
  let missed=0,cost=0,calls=0;
  world.solver.solve=function(...args){
    if(this.current.size)calls++;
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
  return ()=>{const t={missed,cost,calls};calls=missed=cost=0;return t};
}

const {distribution}=await import('../bench/metrics.js');
const {BOX,CUBE}=await import('../core/store.js');
// Two independent stacks. Delete a supporting cube, keep measuring by
// stable handle even when the dense bank moves its last row.
function removal(Runtime,v){
  const rt=new Runtime(),f={},ids=[];
  rt.world.solver.legacy=false;rt.world.solver.gameMode=true;
  rt.load({id:'removal',count:16,needs:['detect','solve'],commands:[],
    build(s){for(let x of [300,740])for(let i=0;i<8;i++)ids.push(s.add(BOX,CUBE,x,590-20*i,10))}},seed);
  const s=rt.store,b=s.rigid,idx=id=>s.slots.row[s.handles.get(id)];
  let rest=0;
  for(let t=0;t<=60;t++){rt.run(t*1000/60,f);if(t&&!f.active&&!rest)rest=t}
  assert.ok(rest);
  const start=b.y[idx(ids[1])];
  s.remove(ids[0]);
  const awake=()=>ids.slice(1).filter(id=>!b.sleep[idx(id)]).length;
  const immediate=awake(),rows=[];
  for(let t=61;t<=84;t++){
    rt.run(t*1000/60,f);
    assert.ok(ids.slice(8).every(id=>b.sleep[idx(id)]));
    const fall=b.y[idx(ids[1])]-start;
    if(t===61)assert.ok(b.vy[idx(ids[1])]>0);
    rows.push({step:f.physicsMs,solve:f.solve,sand:f.grains,extra:f.supportExtra,
      bodies:awake(),woken:t===61?immediate:0,fall,bb:measure(s).bb});
  }
  assert.ok(rows.at(-1).fall>19&&rows.at(-1).fall<20.5);
  console.log(JSON.stringify({v,id:'removal',t:84,rest,immediate,totals:{extra:rows.reduce((n,r)=>n+r.extra,0),woken:immediate},...summary(rows)}));
}
const modes=process.argv.slice(2);
if(!modes.length){
  for(const mode of ['old','game'])
    process.stdout.write(execFileSync(process.execPath,[fileURLToPath(import.meta.url),mode],{encoding:'utf8'}));
}
for(const mode of modes){
  if(!['game','old'].includes(mode))throw Error('Use game or old');
  const v=mode==='old'?'2.0.3.9':'2.0.3.10';
  const {Runtime}=await import('../../'+v+'/core/runtime.js');
  const previous=(await import('../../'+v+'/bench/scenes.js')).scenes;
  for(const id of ['mixed','drag','free','locked','throw']){
    if(process.env.SCENE&&!process.env.SCENE.split(',').includes(id))continue;
    const balls=id==='free'||id==='locked',toss=id==='throw',drag=id==='drag',body=balls?299:toss?120:25;
    const rt=new Runtime(),rows=[],f={};
    rt.world.softSteps=0;rt.world.solver.legacy=false;
    rt.world.solver.networkMode=false;rt.world.solver.gameMode=true;
    const scene=previous.find(a=>a.id===(balls?'press':id));
    rt.load(scene,seed);rt.grip.free=id!=='locked';
    const b=rt.store.rigid,inspect=audit(rt);
    rt.run(0,f);
    const last=new Uint8Array(b.size);
    let origin=0,rest=0,hash=createHash('sha256'),firstHit=0;
    const begin=balls?126:drag?109:toss?81:1;
    const end=balls?157:toss?128:drag?180:120;
    for(let t=1;t<=end;t++){
      if(toss&&t===begin)assert.equal(f.active,0);
      if(t===begin)origin=b.x[body];
      rt.run(t*1000/60,f);
      const {cost,missed,calls}=inspect();
      assert.equal(f.steps,1);assert.equal(b.size,balls?300:toss?121:1000);
      assert.equal(rt.store.sand.size,balls||toss?0:10000);
      if(drag&&t>=109&&t<=144){
        assert.equal(rt.grip.row(),25);assert.equal(rt.grip.x,origin+4*(t-108));
      }
      if(drag&&t===145)assert.equal(rt.grip.row(),-1);
      if(!rest&&!f.active&&!f.sandActive)rest=t;
      let woken=0,asleep=0;
      for(let i=0;i<b.size;i++){
        if(last[i]&&!b.sleep[i])woken++;
        if(!last[i]&&b.sleep[i])asleep++;
        last[i]=b.sleep[i];
      }
      if(id==='mixed'&&t>=100)assert.equal(f.active,0,'unexpected wake after settling');
      if(t<begin)continue;
      if(toss&&t===begin)assert.ok(rest&&rest<begin,'pile still awake at launch');
      state(hash,rt);
      const z=balls?pressDepth(b):measure(rt.store);
      let dispersed=0,peak=0,floor=0;
      for(let i=0;i<b.size;i++){
        const radius=balls&&i<299?6.5:b.r[i]*(Math.abs(Math.cos(b.angle[i]))+Math.abs(Math.sin(b.angle[i])));
        floor=Math.max(floor,b.y[i]+radius-600);
        const speed=Math.hypot(b.vx[i],b.vy[i]);
        assert.ok(Number.isFinite(speed+b.spin[i]));
        if(i!==body){peak=Math.max(peak,speed);if(speed>120)dispersed++}
        if(!balls)z.wall=Math.max(z.wall||0,radius-Math.min(b.x[i],b.y[i],1200-b.x[i],600-b.y[i]));
      }
      if(toss&&dispersed&&!firstHit)firstHit=t;
      const lag=rt.grip.row()<0?0:Math.hypot(b.x[body]-rt.grip.x,b.y[body]-rt.grip.y);
      rows.push({woken,asleep,bodies:b.size-b.sleep.subarray(0,b.size).reduce((a,b)=>a+b,0),cache:f.bearingHits||0,sand:f.grains,step:f.physicsMs-cost,solve:f.solve-cost,detect:f.detect,calls,vel:f.velocityIterations,pos:f.positionIterations,local:f.localPass||0,extra:f.supportExtra||0,island:f.islandPasses,ccd:f.ccd,dc:f.ccdDisc,bc:f.ccdBox,wc:f.ccdWall,sc:f.ccdBed,vis:f.visits,merges:f.merges,retired:f.retired||0,pressure:f.pressurePairs||0,casts:f.casts||0,skip:f.fastSkip||0,...z,travel:b.x[body]-origin,
        peak,dispersed,floor,lag,active:f.active,grains:f.sandActive,missed,points:f.points});
      if(toss&&t===end)assert.ok(firstHit&&rows.some(r=>r.woken>=1));
      if(t===end||drag&&t===144||id==='mixed'&&t===90){
        const totals=Object.fromEntries(['woken','asleep','cache','vel','pos','calls','missed','local','extra','island','ccd','dc','bc','wc','sc','vis','merges','casts','skip','retired','pressure'].map(k=>[k,rows.reduce((n,r)=>n+r[k],0)]));
        console.log(JSON.stringify({v,mode,id,t,rest,firstHit,totals,signature:hash.copy().digest('hex'),start:rows[0].travel,atTarget:balls?rows[9].travel:rows.at(-1).travel,...summary(rows)}));

        hash=createHash('sha256');rows.length=0;
      }
    }
  }
  if(!process.env.SCENE||process.env.SCENE.split(',').includes('removal'))removal(Runtime,v);
}
