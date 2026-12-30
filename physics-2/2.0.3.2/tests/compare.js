import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
// Attribute real transitions to the call site. A wake of an entire
// linked group counts every affected body. No changes to the old files.
const counts=globalThis.wakes={};
registerHooks({load(url,context,next){
  const res=next(url,context);
  if(!/\/(rigid|sand)\/\w+\.js$/.test(url))return res;
  let src=String(res.source);
  if(url.endsWith('/solver.js')){
    src=src.replace('function wake(s,k){', "function wake(s,k,why='external'){")
      .replace('const i=p.row[v];v=', 'const i=p.row[v];if(b.sleep[i])globalThis.wakes[why]++;v=');
  }else if(url.endsWith('/world.js')){
    src=src.replace(/wake\(s,([az])\)/g,"wake(s,$1,'rigid')");
  }else if(url.endsWith('/granular.js')){
    src=src.replace(/wake\(s,b.slot\[i\]\)/g,"wake(s,b.slot[i],'support')")
      .replace(/wake\(s,b.slot\[(j|late.j\[k\])\]\)/g,"wake(s,b.slot[$1],'pressure')")
      .replace('if(q.sleep[i])this.awake[','if(q.sleep[i])globalThis.wakes.grain++;if(q.sleep[i])this.awake[');
  }
  return {...res,source:src};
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
function snapshot(rt,ref){
  const g=rt.store.sand,b=rt.store.rigid,q=rt.world.sand.q;
  const data=[g.x,g.y,g.vx,g.vy,q.sleep];
  if(!ref)return [...data.map((a,i)=>a.slice(0,g.size+(i===4))),b.x[0],b.y[0],b.angle[0]];
  return data.every((a,k)=>ref[k].every((v,i)=>v===a[i]))&&
    b.x[0]===ref[5]&&b.y[0]===ref[6]&&b.angle[0]===ref[7];
}
for(const v of (process.argv[2]?[process.argv[2]]:['2.0.3.1','2.0.3.2'])){
  const {Runtime}=await import('../../'+v+'/core/runtime.js');
  const {scenes}=await import('../../'+v+'/bench/scenes.js');
  const {BOX,CUBE}=await import('../../'+v+'/core/store.js');
  const ref=[];
  for(const id of (process.argv[3]?[process.argv[3]]:['mixed','sand']))for(const remote of id==='mixed'?[false]:[false,true]){
    const rt=new Runtime(),rows=[],f={};rt.load(scenes.find(a=>a.id===id),seed);
    if(remote)rt.store.add(BOX,CUBE,50,30,6);
    const b=rt.store.rigid,x=b.x[0],g=rt.store.sand;
    rt.run(0,f);
    const end=id==='mixed'?300:84,stride=id==='mixed'?36:84;
    let same=0,mode=0,dist=Infinity,firstRest=0;
    for(let t=1;t<=end;t++){
      counts.rigid=counts.support=counts.pressure=counts.external=counts.grain=0;
      rt.run(t*1000/60,f);
      assert.equal(f.steps,1);assert.equal(b.size,id==='mixed'?1000:1+Number(remote));
      const z=measure(rt.store);
      if(!firstRest&&!z.bodies&&!f.sandActive)firstRest=t;
      if(id==='sand'){
        if(!remote)ref[t]=snapshot(rt);
        else{
          if(snapshot(rt,ref[t]))same++;
          for(let k=0;k<g.size;k++)dist=Math.min(dist,g.x[k]-b.x[1]-b.r[1]-g.r[k]);
        }
        mode+=+(rt.world.sand.loaded??(rt.world.sand.bed.count>0));
      }
      rows.push({step:f.physicsMs,solve:f.solve,sand:f.sandSolve,...z,grains:f.sandActive,ccd:f.ccd,...counts,travel:b.x[0]-x});
      if(process.env.DETAIL&&id==='mixed'&&(t%12===0||counts.rigid||counts.pressure||counts.support||z.gb>.1)){
        const bottom=[];
        for(let i=0;i<50;i++)if(!b.sleep[i]&&Math.abs(b.angle[i])>.001)bottom.push([i,b.x[i],b.y[i],b.angle[i],b.vx[i]].map(v=>+v.toFixed(3)));
        console.error(t,...Object.values(rows.at(-1)).map(x=>+x.toFixed(3)),JSON.stringify(bottom.slice(0,4)));
      }
      if(t%stride===0||t===end){
        console.log(JSON.stringify({v,id,remote,t,mode,same,dist,firstRest,...summary(rows)}));
        rows.length=0;
      }
    }
    if(id==='mixed'&&v==='2.0.3.2'&&firstRest){
      // Independent geometry check for this fixture of parallel stacks.
      let min=Infinity;
      for(let i=0;i<50;i++){
        const x=b.x[i],y=b.y[i],c=Math.cos(b.angle[i]),t=Math.sin(b.angle[i]);
        let left=Infinity,right=-Infinity,total=0,mass=0;
        for(let j=i;j<b.size;j+=50){total+=b.x[j]/b.im[j];mass+=1/b.im[j]}
        for(let j=0;j<g.size;j++){
          const u=c*(g.x[j]-x)+t*(g.y[j]-y),d=c*(g.y[j]-y)-t*(g.x[j]-x);
          if(d<b.r[i]||Math.hypot(Math.max(0,Math.abs(u)-b.r[i]),d-b.r[i])>g.r[j]+.055)continue;
          const px=x+c*Math.max(-b.r[i],Math.min(u,b.r[i]))-t*b.r[i];
          left=Math.min(left,px);right=Math.max(right,px);
        }
        for(const sign of [-1,1])if(y+b.r[i]*(c+t*sign)>=600-.055){
          const px=x+b.r[i]*(sign*c-t);
          left=Math.min(left,px);right=Math.max(right,px);
        }
        min=Math.min(min,total/mass-left,right-total/mass);
      }
      console.error('Minimum base margin (px)',min);
    }
    if(remote&&v==='2.0.3.2')assert.equal(same,end);
  }
}
