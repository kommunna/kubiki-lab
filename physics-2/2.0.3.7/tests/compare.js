import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const seed=112005;
const first=new Int32Array(243*123),next=new Int32Array(10000);
function measure(s){
  const b=s.rigid,g=s.sand;let gg=0,gb=0,bb=0,bodies=0;
  first.fill(-1);
  assert.equal(g.size,10000);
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
// Instrument both engines in memory. Do not edit the previous release.
// Re-evaluate the projected residual on ALL rows after the sweep.
let traces=[],probeTime=0;
globalThis.readPGS=function(b,c,it,change,size,done){
  const start=performance.now();
  let n=0,t=0,worst=-1,over=0;
  for(let k=0;k<c.size;k++){
    const i=c.i[k],j=c.j[k],x=c.x[k],y=c.y[k],u=(j<0?0:b.vx[j])-b.vx[i],v=(j<0?0:b.vy[j])-b.vy[i];
    const a=b.spin[i],d=j<0?0:b.spin[j];
    const vn=x*u+y*v+d*c.armB[k]-a*c.armA[k],vt=x*v-y*u+d*c.tb[k]-a*c.ta[k];
    const rn=Math.abs(Math.max(-c.n[k]/c.m[k],c.target[k]-vn)),lim=.54*c.n[k];
    const rt=Math.abs(Math.min(lim,Math.max(-lim,c.t[k]-vt*c.mt[k]))-c.t[k])/c.mt[k];
    if(Math.max(rn,rt)>Math.max(n,t))worst=k;
    n=Math.max(n,rn);t=Math.max(t,rt);if(Math.max(rn,rt)>.002)over++;
  }
  const k=worst;
  const type=k<0?'ok':c.grain[k]?'grain':c.j[k]<0?'wall':c.pair[k]?'face':'point';
  const descriptor=k<0?[]:[c.i[k],c.j[k],c.x[k],c.y[k],c.target[k],c.sep[k],c.n[k],c.t[k],c.duration[k]];
  traces.push({it,change,n,t,r:Math.max(n,t),size,over,done,type,descriptor,points:c.size});
  probeTime+=performance.now()-start;
};
// Save one actual multi-island solve per measured phase. Replay each
// component in reverse scheduling order outside the timed interval.
let replay=null,enabled=false;
globalThis.savedStart=(net,b,c,count)=>{
  if(!enabled||count<2||replay)return;
  const start=performance.now();
  let lateral=0;
  for(let i=0;i<count;i++)lateral+=net.lateral[net.order[i]];
  if(lateral){
    const copy=(src,keys)=>Object.fromEntries(keys.map(k=>[k,src[k].slice()]));
    const inputs=copy(b,['vx','vy','spin','ii','im']);
    const rows=copy(c,['i','j','x','y','n','t','target','armA','armB','ta','tb','pair','cross','det','m','mt','sep']);
    inputs.size=b.size;rows.size=c.size;
    replay={inputs,rows,count,lateral};
  }
  probeTime+=performance.now()-start;
};
globalThis.savedEnd=(net,b,c)=>{
  if(!replay||replay.result)return;
  const start=performance.now();
  replay.result=[b.vx,b.vy,b.spin,c.n,c.t].map((a,i)=>a.slice(0,i<3?b.size:c.size));
  probeTime+=performance.now()-start;
};
function verify(net){
  if(!replay)return null;
  const {inputs:b,rows:c,count,lateral,result}=replay;
  const test=new net.constructor(),f={graphTrials:0,chainSteps:0,graphBranch:0,backoffs:0};
  assert.equal(test.build(b,c),count);
  for(let i=count-1;i>=0;i--){
    const g=test.order[i],lo=test.start[g];
    test.component(b,c,f,lo,lo+test.n[g],test.lateral[g],test.fork[g],test.points[g]);
  }
  [b.vx,b.vy,b.spin,c.n,c.t].forEach((a,i)=>assert.deepEqual(a.slice(0,result[i].length),result[i]));
  replay=null;
  return {count,lateral};
}
registerHooks({load(url,ctx,next){
  const res=next(url,ctx);
  if(url.endsWith('/rigid/network.js')){
    const source=String(res.source).replace('// AUDIT_FRAME','globalThis.readPGS(b,c,passes,last,c.size,true); globalThis.savedEnd(this,b,c);')
      .replace('    f.graphGroups+=count;', '    globalThis.savedStart(this,b,c,count); f.graphGroups+=count;');
    return {...res,source};
  }
  if(!url.endsWith('/rigid/solver.js'))return res;
  const source=String(res.source).replace('      if(residual<.002)break;',`      if(pass===255||residual<.002)
        globalThis.readPGS(b,c,pass+1,residual,size,pass===255||residual<.002);
      if(residual<.002)break;`);
  return {...res,source};
}});
const {distribution}=await import("../bench/metrics.js");
const modes=process.argv.slice(2);
if(!modes.length){
  for(const mode of ['base','new'])
    process.stdout.write(execFileSync(process.execPath,[fileURLToPath(import.meta.url),mode],{encoding:'utf8'}));
}
for(const mode of modes){
  const v=mode==='base'?'2.0.3.6':'2.0.3.7';
  const {Runtime}=await import('../../'+v+'/core/runtime.js');
  const {scenes}=await import('../../'+v+'/bench/scenes.js');
  for(const id of ['mixed','drag','free','locked']){
    if(process.env.SCENE&&!process.env.SCENE.split(',').includes(id))continue;
    const balls=id==='free'||id==='locked',body=balls?299:25;
    const rt=new Runtime(),rows=[],log=[],f={};
    rt.world.softSteps=0;rt.world.solver.legacy=false;rt.world.solver.networkMode=mode==='new';
    rt.load(scenes.find(a=>a.id===(balls?'press':id)),seed);
    rt.grip.free=id!=='locked';
    const b=rt.store.rigid,inspect=audit(rt);
    rt.run(0,f);
    let origin=b.x[body],rest=0,hash=createHash('sha256');
    const end=balls?157:id==='mixed'?300:180;
    for(let t=1;t<=end;t++){
      if(id==='drag'&&t===109||balls&&t===126)origin=b.x[body];
      probeTime=0;traces=[];
      enabled=id==='drag'&&t>=109||balls&&t>=126;
      rt.run(t*1000/60,f);
      const {cost:other,missed}=inspect(),cost=other+probeTime;
      {
        const ends=traces.filter(a=>a.done);
        assert.equal(ends.length,f.pgsCalls);
        if(mode==='new')assert.ok(ends.every(a=>a.it===256||a.r<.002));
        assert.equal(ends.filter(a=>a.it===256).length,f.pgsLimit);
        assert.ok(Math.abs(Math.max(0,...ends.map(a=>a.r))-f.pgsPeak)<1e-7);
        assert.equal(ends.filter(a=>a.r>=.002).length,f.pgsUnmet);
      }
      assert.equal(f.steps,1);assert.equal(b.size,balls?300:1000);
      if(id==='drag'&&t>=109&&t<=144){
        assert.equal(rt.grip.row(),25);assert.equal(rt.grip.x,origin+4*(t-108));
      }
      if(id==='drag'&&t===145)assert.equal(rt.grip.row(),-1);
      if(!rest&&!f.active&&!f.sandActive)rest=t;
      if(balls&&t<126||id==='drag'&&t<109)continue;
      state(hash,rt);
      const z=balls?pressDepth(b):measure(rt.store);
      if(!balls){
        let wall=0;
        for(let i=0;i<b.size;i++)wall=Math.max(wall,b.r[i]*(Math.abs(Math.cos(b.angle[i]))+Math.abs(Math.sin(b.angle[i])))-Math.min(b.x[i],b.y[i],1200-b.x[i],600-b.y[i]));
        z.wall=wall;
      }
      rows.push({step:f.physicsMs-cost,solve:f.solve-cost,detect:f.detect,vel:f.velocityIterations,pos:f.positionIterations,ccd:f.ccd,...z,travel:b.x[body]-origin,
        islandPasses:f.islandPasses||0,groups:f.graphGroups||0,backoffs:f.backoffs||0,chain:f.chainSteps||0,tried:f.graphTrials||0,branch:f.graphBranch||0,shift:f.warmShift||0,active:f.active,grains:f.sandActive,missed,points:f.points});
      for(const entry of traces)log.push(entry);
      if(t===end||id==='drag'&&t===144){
        const calls=log.filter(a=>a.done),limit=calls.filter(a=>a.it===256);
        const groups={};
        for(const a of limit){
          const key=a.type+(a.n>a.t?'N':'T');groups[key]=(groups[key]||0)+1;
        }
        if(process.env.DETAIL)console.error(JSON.stringify({id,t,calls}));
        const totals={replay:verify(rt.world.solver.network),early:calls.filter(a=>a.it<256&&a.r>=.002).length,passes:calls.reduce((n,a)=>n+a.it,0),calls:calls.length,limit:limit.length,groups,missed:rows.reduce((n,r)=>n+r.missed,0),unmet:calls.filter(a=>a.r>=.002).length};
        const residual=distribution(calls.map(a=>a.r));
        console.log(JSON.stringify({v,mode,id,t,rest,totals,residual,signature:hash.digest('hex'),atTarget:balls?rows[9].travel:rows.at(-1).travel,...summary(rows)}));
        hash=createHash('sha256');rows.length=log.length=0;
      }
    }
  }
}
