import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
// Read-only instrumentation of both revisions. Only outer passes are counted.
const counter=globalThis.tracePasses={};
registerHooks({load(url,context,next){
  const result=next(url,context);
  if(!/\/(rigid\/solver|sand\/(granular|relax))\.js$/.test(url))return result;
  const src=String(result.source).replace(/for\(let pass=0;[^\n]+?pass\+\+\)\{/g,line=>{
    const key=url.endsWith('granular.js')?'pressure':url.endsWith('relax.js')?'relax':line.includes('16&&')?'velocity':'position';
    return line+'globalThis.tracePasses.'+key+'++;';
  });
  return {...result,source:src};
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
      if(dx*dx+dy*dy>8*r*r)continue;
      const a=Math.cos(b.angle[j]),d=Math.sin(b.angle[j]);
      const extent=r*(1+Math.abs(a*c+d*t)+Math.abs(a*t-d*c));
      bb=Math.max(bb,extent-Math.max(Math.abs(dx*c+dy*t),Math.abs(dy*c-dx*t),Math.abs(dx*a+dy*d),Math.abs(dy*a-dx*d)));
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
for(const v of (process.argv[2]?[process.argv[2]]:['2.0.3','2.0.3.1'])){
  const {Runtime}=await import('../../'+v+'/core/runtime.js');
  const {scenes}=await import('../../'+v+'/bench/scenes.js');
  for(const id of (process.argv[3]?[process.argv[3]]:['mixed','sand'])){
    const rt=new Runtime(),rows=[],f={};rt.load(scenes.find(a=>a.id===id),seed);
    const b=rt.store.rigid,x=b.x[0];
    rt.run(0,f);
    const stride=id==='mixed'?36:84;
    for(let t=1;t<=(id==='mixed'?144:84);t++){
      counter.pressure=counter.relax=counter.position=counter.velocity=0;
      rt.run(t*1000/60,f);
      assert.equal(f.steps,1);assert.equal(b.size,id==='mixed'?1000:1);
      if(f.positionIterations!=null){
        assert.equal(f.positionIterations,counter.position);
        assert.equal(f.velocityIterations,counter.velocity);
        assert.equal(f.grainIterations,counter.pressure);
        assert.equal(f.relaxIterations,counter.relax);
      }
      const z=measure(rt.store);
      rows.push({step:f.physicsMs,rigid:f.solve,sand:f.sandSolve,search:f.sandSearch+f.spatial+f.neighbors,
        ...counter,...z,grains:f.sandActive,ccd:f.ccd,merges:f.merges,visits:f.visits,bed:f.ccdBed||0,rows:f.positionRows||0,travel:b.x[0]-x});
      if(process.env.DETAIL&&t%6===0)console.error(t,...Object.values(rows.at(-1)).map(x=>+x.toFixed(3)),b.y[0].toFixed(2));
      if(t%stride===0)console.log(JSON.stringify({v,id,t,...summary(rows.slice(-stride))}));
    }
  }
}
