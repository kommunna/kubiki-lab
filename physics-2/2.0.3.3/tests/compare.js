import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
// Count eligible requests in the unmodified baseline without wrapping the hot function.
registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url.endsWith('/2.0.3.2/rigid/world.js')){
    return {...r,source:String(r.source).replace('this.cache.reserve(p.high+1);','this.cache.reserve(p.high+1);const stamp=rt.time();')
      .replace('for(let i=0;i<b.size;i++)if(plan.left[i]&&!b.sleep[i])d.walls','f.pairMs+=rt.time()-stamp;for(let i=0;i<b.size;i++)if(plan.left[i]&&!b.sleep[i])d.walls')};
  }
  if(!url.endsWith('/2.0.3.2/rigid/manifold.js'))return r;
  return {...r,source:String(r.source).replace('const b=s.rigid;','f.requests++;const b=s.rigid;')};
}});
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
const versions=process.argv.slice(2);
if(!versions.length){
  // Separate V8 processes prevent cross-version deoptimizations.
  const baseline=[];
  for(const v of ['2.0.3.2','2.0.3.3']){
    const lines=execFileSync(process.execPath,[fileURLToPath(import.meta.url),v],{encoding:'utf8'}).trim().split('\n');
    for(const line of lines){
      console.log(line);
      const {id,t,signature}=JSON.parse(line);
      if(v==='2.0.3.2')baseline.push([id,t,signature]);
      else assert.deepEqual([id,t,signature],baseline.shift());
    }
  }
  assert.equal(baseline.length,0);
}
async function checkReshape(rt){
  // After measurement use an actual adjacent pair from the settled scene.
  const {Detector}=await import('../rigid/collision.js');
  const {ManifoldCache}=await import('../rigid/manifold.js');
  const b=rt.store.rigid,cache=new ManifoldCache(),i=25,j=75;
  function collect(){
    const d=new Detector();
    d.passive=0;
    d.out={size:0,x:[],y:[],ax:[],ay:[],sep:[],add(i,j,u,v,x,y,g){
      const k=this.size++;this.x[k]=u;this.y[k]=v;this.ax[k]=x-b.x[i];this.ay[k]=y-b.y[i];this.sep[k]=g;
    }};
    return d;
  }
  const f={full:0,shapePair:0},s=rt.store;
  cache.detect(collect(),s,i,j,1,f);
  assert.ok(cache.count[1]>0);
  s.reshape(s.slots.id[b.slot[j]],b.shape[j],b.r[j]+.1);
  const a=collect(),ref=collect();
  cache.detect(a,s,i,j,1,f);ref.pair(s,i,j,false);
  assert.equal(f.shapePair,1);assert.equal(f.full,2);
  for(const key of ['size','x','y','ax','ay','sep'])assert.deepEqual(a.out[key],ref.out[key]);
  console.error('Reshape: fresh manifold verified');
}
const checks=new Map();
for(const v of versions){
  const {Runtime}=await import('../../'+v+'/core/runtime.js');
  const {scenes}=await import('../../'+v+'/bench/scenes.js');
  for(const id of ['mixed','drag','free','locked']){
    const balls=id==='free'||id==='locked',body=balls?299:25;
    const rt=new Runtime(),rows=[],f={requests:0};
    const automatic=v==='2.0.3.3'&&id==='drag';
    rt.load(scenes.find(a=>a.id===(balls?'press':automatic?'drag':'mixed')),seed);
    rt.grip.free=id!=='locked';
    const b=rt.store.rigid;
    rt.run(0,f);
    let origin=b.x[body],rest=0,hash=createHash('sha256');
    const end=balls?157:id==='mixed'?300:180;
    for(let t=1;t<=end;t++){
      if(id==='drag'){
        if(t===109){origin=b.x[25];if(!automatic)rt.grip.hold(25,origin,b.y[25])}
        if(!automatic&&t>=109&&t<=144)rt.grip.x=origin+4*(t-108);
        if(!automatic&&t===145)rt.grip.release();
      }
      if(balls&&t===126)origin=b.x[body];
      f.pairMs=f.requests=0;
      rt.run(t*1000/60,f);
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
      rows.push({step:f.physicsMs,pairs:f.pairMs,detect:f.detect,solve:f.solve,sand:f.grains,ccd:f.ccd,...z,travel:b.x[body]-origin,
        active:f.active,grains:f.sandActive,warm:f.warm,requests:f.requests,saved:f.saved,full:f.full??(f.requests-f.saved),
        refresh:f.refresh??0,rotated:f.rotated??0,cacheMs:f.cacheMs??0,cold:f.coldPair??0,motion:f.movedPair??0,
        shape:f.shapePair??0,mode:f.modePair??0,feature:f.featurePair??0,bypass:f.bypass??0});
      if(t===end||id==='drag'&&t===144){
        const key=id+t,signature=hash.digest('hex'),total=k=>rows.reduce((n,r)=>n+r[k],0);
        const requests=total('requests'),saved=total('saved');
        assert.equal(requests,saved+total('full'));
        if(v==='2.0.3.3'){
          assert.equal(total('full'),total('cold')+total('shape')+total('mode')+total('motion')+total('feature')+total('bypass'));
          if(!balls)assert.ok(total('rotated')>0);
        }
        console.log(JSON.stringify({v,id,t,rest,signature,requestsTotal:requests,hits:saved,dynamic:total("refresh"),spinHits:total("rotated"),
          hitPct:+(100*saved/requests).toFixed(3),atTarget:balls?rows[9].travel:rows.at(-1).travel,...summary(rows)}));
        if(checks.has(key))assert.equal(signature,checks.get(key),key);
        checks.set(key,signature);hash=createHash('sha256');rows.length=0;
      }
    }
    if(id==='mixed'&&v==='2.0.3.3')await checkReshape(rt);
  }
}
