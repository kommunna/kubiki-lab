import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const {distribution}=await import("../bench/metrics.js");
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
// Observers for the previous release, in memory only. Attribute time
// to fully discarded solver batches, not to mixed accepted batches.
registerHooks({load(url,ctx,next){
  const res=next(url,ctx);
  if(!url.endsWith('/2.0.3.4/rigid/soft.js'))return res;
  const source=String(res.source)
    .replace('trial(b,c,f,count,gravity,solver){',`trial(b,c,f,count,gravity,solver){
      const start=performance.now(),before=f.softFallback;
      const used=this.runTrial(b,c,f,count,gravity,solver);
      if(!used&&f.softFallback>before)f.lostMs+=performance.now()-start;
      return used;
    }
    runTrial(b,c,f,count,gravity,solver){`)
    .replace('this.bad[g]=1;continue;', 'f.rejectShape++;this.bad[g]=1;continue;')
    .replace('slide+spin>.06){this.bad[g]', 'slide+spin>.06){f.rejectSand++;this.bad[g]');
  return {...res,source};
}});
const modes=process.argv.slice(2);
if(!modes.length){
  for(const mode of ['base','old','hybrid'])
    process.stdout.write(execFileSync(process.execPath,[fileURLToPath(import.meta.url),mode],{encoding:'utf8'}));
}
for(const mode of modes){
  const v=mode==='base'?'2.0.3.3':mode==='old'?'2.0.3.4':'2.0.3.5';
  const {Runtime}=await import('../../'+v+'/core/runtime.js');
  const {scenes}=await import('../../'+v+'/bench/scenes.js');
  for(const id of ['mixed','drag','free','locked']){
    const balls=id==='free'||id==='locked',body=balls?299:25;
    const rt=new Runtime(),rows=[],f={};
    rt.world.softSteps=mode==='base'?0:2;
    rt.load(scenes.find(a=>a.id===(balls?'press':id)),seed);
    rt.grip.free=id!=='locked';
    const b=rt.store.rigid,inspect=audit(rt);
    rt.run(0,f);
    let origin=b.x[body],rest=0,hash=createHash('sha256');
    const end=balls?157:id==='mixed'?300:180;
    for(let t=1;t<=end;t++){
      if(id==='drag'&&t===109||balls&&t===126)origin=b.x[body];
      f.lostMs=f.rejectSand=f.rejectShape=0;
      rt.run(t*1000/60,f);
      const {cost,missed}=inspect();
      assert.equal(f.steps,1);assert.equal(b.size,balls?300:1000);
      if(id==='drag'&&t>=109&&t<=144){
        assert.equal(rt.grip.row(),25);assert.equal(rt.grip.x,origin+4*(t-108));
      }
      if(id==='drag'&&t===145)assert.equal(rt.grip.row(),-1);
      if(!rest&&!f.active&&!f.sandActive)rest=t;
      if(balls&&t<126||id==='drag'&&t<109)continue;
      state(hash,rt);
      if(mode==='hybrid'){
        assert.equal(f.groups,f.skipGroups+f.tried);
        assert.ok(f.softRows>=f.cleanRows&&f.softRows+f.localRows<=f.triedRows);
        assert.ok(f.lostMs>=0&&f.trialMs>=f.lostMs);
      }
      const z=balls?pressDepth(b):measure(rt.store);
      if(!balls){
        let wall=0;
        for(let i=0;i<b.size;i++)wall=Math.max(wall,b.r[i]*(Math.abs(Math.cos(b.angle[i]))+Math.abs(Math.sin(b.angle[i])))-Math.min(b.x[i],b.y[i],1200-b.x[i],600-b.y[i]));
        z.wall=wall;
      }
      rows.push({step:f.physicsMs-cost,solve:f.solve-cost,detect:f.detect,vel:f.velocityIterations,pos:f.positionIterations,ccd:f.ccd,...z,travel:b.x[body]-origin,
        trial:f.trialMs||0,balance:f.balanceRows||0,lost:f.lostMs,shape:f.rejectShape,sandReject:f.rejectSand,groups:f.groups||0,tried:f.tried||0,
        local:f.localRows||0,sandRefresh:f.sandRefresh||0,acceptedClean:f.cleanRows||0,rows:f.rowTotal||0,
        triedRows:f.triedRows||0,skips:f.skipGroups||0,pressure:f.pressureRows||0,path:f.pathRows||0,
        active:f.active,grains:f.sandActive,warm:f.warm,missed,rebuilt:f.softRebuild||0,accepted:f.softRows||0,soft:f.softCount||0,fallback:f.softFallback||0,anchors:f.anchors||0,relax:f.relaxPass||0});
      if(t===end||id==='drag'&&t===144){
        const sum=key=>rows.reduce((n,r)=>n+r[key],0);
        const totals=Object.fromEntries(['balance','fallback','accepted','groups','tried','local','sandRefresh','acceptedClean','rows','triedRows','shape','sandReject','missed','pressure','path','skips'].map(k=>[k,sum(k)]));
        console.log(JSON.stringify({v,mode,id,t,rest,totals,signature:hash.digest('hex'),atTarget:balls?rows[9].travel:rows.at(-1).travel,...summary(rows)}));
        hash=createHash('sha256');rows.length=0;
      }
    }
  }
}
