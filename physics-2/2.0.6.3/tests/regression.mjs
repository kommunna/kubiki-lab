import assert from 'node:assert/strict';
import {comb,shapes} from '../bench/complex.js';
import {BOX,DISC,POLYGON,CUBE} from '../core/store.js';
const old=process.argv[2]==='old',version=old?'2.0.6.2':'2.0.6.3';
const {Runtime}=await import('../../'+version+'/core/runtime.js');
const {Surface}=await import('../../'+version+'/sand/surface.js');
const stats={n:0,negative:0,wrong:0,reset(){this.n=this.negative=this.wrong=0},
  add(i,j,x,y,u,v,gap){this.n++;if(gap<0)this.negative++;if(x>-.99999)this.wrong++}};
function pose(b,i,x,y,a=0){
  b.x[i]=b.px[i]=x;b.y[i]=b.py[i]=y;b.angle[i]=b.pa[i]=b.cached[i]=a;
  b.cos[i]=Math.cos(a);b.sin[i]=Math.sin(a);
}
function teeth(angle){
  const c=Math.cos(angle),v=Math.sin(angle),p=comb();
  for(let k=0;k<p.length;k+=2){
    const x=p[k],y=p[k+1];p[k]=x*c-y*v;p[k+1]=x*v+y*c;
  }
  const rt=new Runtime(),s=rt.store,b=s.rigid,d=rt.world.detector;
  const start=performance.now(),g=s.polygon(p),ms=performance.now()-start;
  const shape=s.shapes[g],lengths=shape.leaves.map(l=>l.part.length/2);
  for(let i=0;i<2;i++)s.add(POLYGON,CUBE,600,300,1,1,g);
  const a={version,angle,parts:lengths.length,vertices:lengths.reduce((x,y)=>x+y),max:Math.max(...lengths),
    bytes:s.geometryBytes,create:ms,half:shape.root.half,area:shape.area,results:[]};
  const tip=32+shape.cy*c-shape.cx*v;
  d.out=stats;
  for(const overlap of [.4,1.6]){
    pose(b,0,600,300+tip-overlap/2,-angle);
    pose(b,1,600,300-tip+overlap/2,Math.PI-angle);
    const times=[];
    for(let n=0;n<3;n++){
      stats.reset();d.stats={partChecks:0};
      const t=performance.now();
      d.pair(s,0,1,false);
      times.push(performance.now()-t);
    }
    a.results.push({overlap,contacts:stats.negative,checks:d.stats.partChecks,ms:times.sort((a,b)=>a-b)[1]});
  }
  console.log(JSON.stringify(a));
  return a;
}
const regular=process.argv.includes('--seam')?null:teeth(0),tilted=regular&&teeth(Math.PI/4);
if(!old&&regular){
  assert(tilted.max<=5&&tilted.vertices<=3580);
  assert(Math.abs(tilted.area-regular.area)<1e-6);
  assert(Math.abs(tilted.half-.75)<1e-8);
  for(const a of [regular,tilted])for(const q of a.results){assert.equal(q.contacts,596);assert.equal(q.checks,298)}
}
function seam(shape){
  const rt=new Runtime(),s=rt.store,b=s.rigid,f={};
  const fixture={...shapes,count:2,gravity:0,build(s){
    const g=s.polygon([-130,-95,130,-95,130,95,-130,95],[[-114,-78,114,-78,114,78,-114,78]]);
    s.add(POLYGON,CUBE,190,300,1,1,g);s.add(shape,CUBE,60.5,222,2);
  }};
  rt.load(fixture,112005);
  const surf=new Surface(),d=rt.world.detector;
  const gap=surf.distance(s,0,-129.5,-78),nx=surf.nx;
  d.out=stats;
  let misses=0,bad=0;
  for(let n=-24;n<=24;n++){
    pose(b,1,58.25,222+.25*n);
    stats.reset();d.pair(s,0,1,false);
    if(!stats.negative)misses++;
    bad+=stats.wrong;
  }
  pose(b,1,190,300);stats.reset();d.pair(s,0,1,false);
  const hole=stats.n;
  assert.equal(surf.distance(s,0,0,0),78);
  assert.equal(hole,0);
  pose(b,1,60.5,222);stats.reset();d.pair(s,0,1,false);
  const first=stats.negative;
  stats.reset();d.pair(s,1,0,false);
  assert.equal(stats.negative,first);
  rt.run(0,f);
  for(let n=1;n<=12;n++)rt.run(n*1000/60,f,n);
  const remain=132+b.x[1]-b.x[0];
  const x=b.x[1],y=b.y[1];
  rt.load(fixture,112005);
  pose(b,1,58.025,215);
  b.vy[1]=240;
  rt.run(0,f);
  for(let n=1;n<=12;n++)rt.run(n*1000/60,f,n);
  const slide=b.y[1]-215,drift=b.x[1]-58.025;
  assert(slide>7&&b.vy[1]>0);
  console.log(JSON.stringify({version,shape,first,remain,gap,nx,misses,bad,hole,x,y,slide,drift}));
  if(!old){
    assert(first>0&&Math.abs(remain)<.08&&Math.abs(y-222)<.1);
    assert(Math.abs(gap+.5)<1e-8&&nx<-.99999);
    assert.equal(bad+misses,0);
  }
}
seam(DISC);seam(BOX);
