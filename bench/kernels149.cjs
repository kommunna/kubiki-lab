'use strict';
// Alternate implementations on the same live geometry, outside timed ticks.
// Isolated PairStores: searches do not apply impulses or mutate any pose.
const V=require('./variant.cjs'),dense=require('./dense149.cjs');
const assert=require('node:assert/strict');
const which=process.argv[2]||'1000',fire=which==='fire';
const E=V.engine(148);
const {s,input}=fire?flame():dense(V,E);
function flame(){const s=V.setup(E),c=V.controller(s);return {s,input:i=>V.steer(s,i,c)}}
const at=Number(process.argv.find(arg=>arg.startsWith('--step='))?.split('=')[1]??(fire?1916:97));
for(let i=0;i<=at;i++){input(i);s.tick()}
const hot=process.argv.includes('--hot'),warm=hot?240:12,samples=hot?240:32;
function prototype(src,id){
 if(id==='packed')return src.replace(' return collide(p,q,det,measure(p,q,w))',` const u=Geometry.read(a,w.frame),v=Geometry.read(b,w.frame);
 const i=u.offsets[1],j=v.offsets[1];
 const depth=packedDepth(u.data,i,u.offsets[2],v.data,j,v.offsets[2],w);
 if(depth)return collide(p,q,det,depth,u.data,i,v.data,j)`);
 return src
}
const ids=['148','1','2','3','scalar','all',...(fire?['packed']:[])];
const sets=ids.map(id=>{
 const e=id==='148'?E:V.engine(149,{probe:src=>prototype(src,id).replace(/const opt149_(\d)=true;/g,(_,n)=>
  'const opt149_'+n+'='+(id==='all'||id==='packed'||id.includes(n)||id==='scalar'&&n==='3')+';')});
 if(id==='scalar')delete e.sat149;
 const engine=e.Rigid.create(),det=engine.detector;
 det.bodies=s.engine.detector.bodies.slice();
 engine.world.bodies=s.engine.world.bodies.slice();
 Object.assign(engine.gravity,s.engine.gravity);
 const seeds=new Set([s.bodies[s.bodies.length>>1]]);
 return {id,e,engine,det,seeds,search:[],islands:[]}
});
function run(d){
 const {e,engine,det,seeds}=d;
 const t=performance.now(),hits=e.Contours.search(det);
 d.search.push(performance.now()-t);
 det.pairs.update(hits,t);
 const u=performance.now();
 e.Rigid.partition(engine,seeds,null,0,0,3,1);
 d.islands.push(performance.now()-u);
 e.Rigid.finishLocal(engine)
}
for(let i=0;i<warm+samples;i++)for(const d of i%2?[...sets].reverse():sets)run(d);
const sig=d=>d.det.collisions.map(c=>[c.bodyA.id,c.bodyB.id,c.depth,c.normal.x,c.normal.y,c.supportCount,c.supports[0].index,c.supports[1]?.index]);
for(const d of sets){
 assert.deepEqual(sig(d),sig(sets[0]));
 const ms=k=>d[k].slice(warm).sort((a,b)=>a-b);
 console.log(JSON.stringify({which,at,id:d.id,hits:d.det.collisions.length,search:ms('search'),islands:ms('islands'),calls:d.det.contours.batch149?.calls||0}))
}
