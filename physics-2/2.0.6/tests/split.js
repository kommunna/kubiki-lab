import {Runtime} from '../core/runtime.js';
import {timber} from '../bench/materials.js';
import {POLYGON,WOOD} from '../core/store.js';
export function totals(s){
  const b=s.rigid;
  let mass=0,x=0,y=0,energy=0;
  for(let i=0;i<b.size;i++){
    const m=1/b.im[i];
    mass+=m;x+=m*b.vx[i];y+=m*b.vy[i];
    energy+=.5*((b.vx[i]**2+b.vy[i]**2)*m+b.spin[i]**2/b.ii[i]);
  }
  return {mass,x,y,energy};
}
// The reference engine cannot split, so it receives the post-cut state
// before any daughter pair has run. The same source generates both runs.
export function split(old){
  const rt=new Runtime(),scene=timber(),f={};
  rt.level=2;rt.load(scene,112005);rt.run(0,f);
  const s=rt.store,b=s.rigid,d=rt.world.materials,original=totals(s);
  const start=performance.now();
  d.wave();
  const launch=performance.now()-start;
  rt.run(1000/60,f,1);
  const snapshot=totals(s);
  if(Math.abs(snapshot.mass-original.mass)>1e-5||b.size!==2000)throw Error('Разделение или масса');
  const splitStats={count:b.size,launch,ms:f.tickMs,geometry:f.geometryMs,events:f.damageMs,
    create:f.splitMs,bytes:rt.bytes,growths:f.growths,mass:snapshot.mass,shapes:s.shapeCount};
  if(!old)return {rt,splitStats};
  const reference={id:'debris',gravity:820,commands:[],width:scene.width,height:scene.height,
    count:b.size,build(store){
      const ids=new Map(),a=store.rigid;
      for(let i=0;i<b.size;i++){
        const key=b.geometry[i],g=s.shapes[key];
        if(key&&!ids.has(key))ids.set(key,store.polygon(g.visual[0],g.visual.slice(1)));
        store.add(b.shape[i],WOOD,b.x[i],b.y[i],b.r[i],b.halfY[i],ids.get(key));
        for(const f of ['angle','cached','cos','sin','vx','vy','spin','im','ii'])a[f][i]=b[f][i];
      }
    }};
  return {reference};
}
