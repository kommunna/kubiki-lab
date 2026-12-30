import assert from 'node:assert/strict';
import {distribution} from '../bench/metrics.js';
const seed=112005;
const versions=process.argv.slice(2);
if(!versions.length)versions.push('2.0.2','2.0.2.1');
for(const v of versions){
  const {Runtime}=await import('../../'+v+'/core/runtime.js');
  const {scenes}=await import('../../'+v+'/bench/scenes.js');
  for(const [id,free] of [['press',true],['press',false],['fall',true]]){
    const base=scenes.find(s=>s.id===id),rt=new Runtime(),rows=[],f={};
    const scene=id==='fall'&&v==='2.0.2'?{...base,build(s,seed){
      base.build(s,seed);
      let z=seed;
      for(let i=0;i<1000;i++){
        z=(Math.imul(1664525,z)+1013904223)>>>0;
        s.rigid.x[i]=s.rigid.px[i]=132+i%40*24+z/4294967296-.5;
      }
    }}:base;
    rt.grip.free=free;rt.load(scene,seed);
    const b=rt.store.rigid,oldX=b.x[299],start=id==='press'?125:0,end=id==='press'?157:100;
    rt.run(0,f);
    let slept=0,overlap=0,push=0,swaps=0,lag=0,impactX=0;
    for(let t=0;t<end;t++){
      rt.run((t+1)*1000/60,f);assert.equal(f.steps,1);
      if(t<start)continue;
      rows.push({...f});
      if(!slept&&!f.active)slept=t+1;
      for(let i=0;i<b.size;i++)assert.ok(Number.isFinite(b.x[i]+b.y[i]+b.angle[i]+b.spin[i]+b.vx[i]+b.vy[i]));
      if(id==='press'){
        const x=b.x[299],y=b.y[299],c=Math.cos(b.angle[299]),s=Math.sin(b.angle[299]);
        lag=Math.max(lag,Math.hypot(rt.grip.x-x,rt.grip.y-y));
        if(t===134)impactX=x-oldX;
        if(!free)assert.equal(b.angle[299],0);
        const extent=30*(Math.abs(c)+Math.abs(s));
        overlap=Math.max(overlap,extent-Math.min(x,y,1200-x,600-y));
        for(let i=0;i<299;i++){
          const dx=b.x[i]-x,dy=b.y[i]-y;
          const a=Math.abs(dx*c+dy*s)-30,d=Math.abs(dy*c-dx*s)-30;
          const depth=6.5-Math.hypot(Math.max(0,a),Math.max(0,d))-Math.min(0,Math.max(a,d));
          push=Math.max(push,depth);
          overlap=Math.max(overlap,depth,6.5-Math.min(b.x[i],b.y[i],1200-b.x[i],600-b.y[i]));
          for(let j=0;j<i;j++){
            const l=b.x[i]-b.x[j],h=b.y[i]-b.y[j],r=l*l+h*h;
            if(r<169)overlap=Math.max(overlap,13-Math.sqrt(r));
          }
        }
      }else{
        // Independent box SAT, broad rejection by circumscribed radius.
        for(let i=0;i<b.size;i++){
          const x=b.x[i],y=b.y[i],a=b.angle[i],c=Math.cos(a),s=Math.sin(a);
          overlap=Math.max(overlap,7*(Math.abs(c)+Math.abs(s))-Math.min(x,y,1200-x,600-y));
          if(i>=40&&y>=b.y[i-40])swaps++;
          for(let j=0;j<i;j++){
            const dx=b.x[j]-x,dy=b.y[j]-y;
            if(dx*dx+dy*dy>392)continue;
            const u=Math.cos(b.angle[j]),w=Math.sin(b.angle[j]);
            const radius=7*(1+Math.abs(c*u+s*w)+Math.abs(c*w-s*u));
            overlap=Math.max(overlap,radius-Math.max(Math.abs(c*dx+s*dy),Math.abs(c*dy-s*dx),Math.abs(u*dx+w*dy),Math.abs(u*dy-w*dx)));
          }
        }
      }
    }
    const stats={};
    for(const k of ['tickMs','solve','detect','spatial','neighbors','ccd','depth','active','checks','visits','merges','reused','splits','ccdWall','ccdDisc','ccdBox','saved']){
      const d=distribution(rows.map(r=>r[k]).filter(Number.isFinite));
      if(d)stats[k]=[d.mean,d.median,d.p95,d.max].map(z=>+z.toFixed(5));
    }
    console.log(JSON.stringify({v,id,free,slept,swaps,overlap,push,impactX,lag,travel:id==='press'?b.x[299]-oldX:null,stats}));
    if(id==='press')assert.ok(push<6.5&&b.x[299]>1000);
    if(v==='2.0.2.1'){
      assert.ok(rt.world.plan.left.subarray(0,b.size).every(x=>x===0));
      if(id==='fall'){assert.equal(swaps,0);assert.ok(slept&&overlap<.05)}
      else assert.ok(overlap<1&&b.x[299]-oldX>325);
    }
  }
}
