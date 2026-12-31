import {WOOD,BOX,DISC,POLYGON} from '../core/store.js';
const paths=new WeakMap();
const timber=['#b97439','#ce8b49','#c77c3f','#da9553'];
const steel=['#607587','#778b9c','#657d8d','#8295a1'];
function path(g,s,b,i,w,h){
  g.beginPath?.();
  if(b.shape[i]===BOX)g.rect(-w,-h,2*w,2*h);
  else if(b.shape[i]===DISC)g.arc(0,0,w,0,Math.PI*2);
  else for(const p of s.shapes[b.geometry[i]].visual){
    g.moveTo(p[0],p[1]);
    for(let j=2;j<p.length;j+=2)g.lineTo(p[j],p[j+1]);
    g.closePath();
  }
}
// Weak keys follow the lifetime of a geometry or active crack. Keep
// vector paths in local coordinates so scaling and rotation stay exact.
const traces=new WeakMap();
const timberLines={shapes:new WeakMap()},steelLines={shapes:new WeakMap()};
function fibres(g,r,wood){
  for(let k=-Math.floor(r/9);k<=r/9;k++){
    const y=k*9;
    g.moveTo(-r,y);
    if(wood)g.bezierCurveTo(-.3*r,y+3,.3*r,y-2,r,y+(k%3));
    else g.lineTo(r,y-2);
  }
}
function crack(g,f){
  const t=1-f.remaining/f.strength;
  for(const line of f.plan.edges){
    const backwards=Math.hypot(line[0]-f.x,line[1]-f.y)>Math.hypot(line.at(-2)-f.x,line.at(-1)-f.y);
    const dir=backwards?-2:2;
    let pos=backwards?line.length-2:0;
    g.moveTo(line[pos],line[pos+1]);
    for(let left=(line.length/2-1)*t;left>0&&pos+dir>=0&&pos+dir<line.length;left--){
      const q=Math.min(left,1);
      g.lineTo(line[pos]+q*(line[pos+dir]-line[pos]),line[pos+1]+q*(line[pos+dir+1]-line[pos+1]));
      pos+=dir;
    }
  }
}
export function paint(g,s,b,i,state,shade,pen){
  let contour=null;
  const w=b.r[i],h=b.halfY[i],wood=b.material[i]===WOOD;
  if(state?.q&&!state.beam){
    const strain=Math.min(.09,.8/Math.max(w,h))*state.q;
    const x=state.dx,y=state.dy;
    g.transform(1-strain*x*x,-strain*x*y,-strain*x*y,1-strain*y*y,0,0);
  }
  const tone=(wood?timber:steel)[shade],edge=wood?'#854c25':'#384e63';
  if(b.shape[i]===BOX&&w>.8&&h>1){
    g.fillStyle=edge;g.fillRect(-w,-h,2*w,2*h);
    g.fillStyle=tone;g.fillRect(-w+.6,-h+.5,2*w-1.6,2*h-2);
    g.fillStyle='#ffffff63';g.fillRect(-w+.6,-h+.5,2*w-1.6,1.3);
    if(wood){
      g.fillStyle='#75380e55';
      if(Math.abs(b.grain[i])<.7854)g.fillRect(-w*.8,h*.28,1.5*w,.8);
      else g.fillRect(w*.28,-h*.8,.8,1.5*h);
    }
  }else{
    g.fillStyle=tone;
    if(pen.edge!==edge){pen.edge=edge;g.lineWidth=.85;g.strokeStyle=edge}
    if(b.shape[i]===POLYGON&&typeof Path2D!=='undefined'){
      const shape=s.shapes[b.geometry[i]];
      let p=paths.get(shape);
      if(!p){p=new Path2D();path(p,s,b,i,w,h);paths.set(shape,p)}
      contour=p;g.fill(p,'evenodd');g.stroke(p);
    }else{
      path(g,s,b,i,w,h);g.fill('evenodd');g.stroke();
    }
  }
  const detailed=Math.max(w,h)>24;
  if(detailed){
    g.save();
    if(contour)g.clip(contour,'evenodd');
    else{path(g,s,b,i,w,h);g.clip('evenodd')}
    g.save();g.rotate(b.grain[i]);
    const r=b.radius[i];
    g.lineWidth=wood?1.1:.7;g.strokeStyle=wood?'#64371650':'#ffffff53';
    if(typeof Path2D==='undefined'){
      g.beginPath();fibres(g,r,wood);g.stroke();
    }else{
      const shape=s.shapes[b.geometry[i]];
      const cache=wood?timberLines:steelLines;
      let p=shape?cache.shapes.get(shape):cache.radius===r?cache.last:null;
      if(!p){
        p=new Path2D();fibres(p,r,wood);
        if(shape)cache.shapes.set(shape,p);
        else{cache.radius=r;cache.last=p}
      }
      g.stroke(p);
    }
    g.restore();
  }
  const f=state?.front;
  if(f){
    g.strokeStyle='#5e301c';g.lineWidth=1.55;
    if(!detailed)pen.edge=null;
    if(typeof Path2D==='undefined'){
      g.beginPath();crack(g,f);g.stroke();
    }else{
      let cached=traces.get(f);
      if(!cached||cached.remaining!==f.remaining){
        const p=new Path2D();crack(p,f);
        cached={remaining:f.remaining,p};traces.set(f,cached);
      }
      g.stroke(cached.p);
    }
  }
  if(detailed)g.restore();
}
