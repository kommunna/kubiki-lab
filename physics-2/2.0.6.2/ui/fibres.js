import {grain,wave} from '../materials/timber.js';
import {BOX} from '../core/store.js';

// One immutable vector drawing per source sheet. No raster cache or
// screen resolution enters the fracture model.
const paths=new WeakMap();
function trace(p,f){
  const {along:w,across:h,c,v,knots}=f;
  const left=-w+.6,right=w-.6;
  if(left>=right)return;
  const step=Math.min(8.5,Math.max(1.7,h*.6));
  const n=Math.max(2,Math.ceil(2*w/Math.min(5,Math.max(1,h*.3))));
  for(let base=-h+step*.62;base<h-.48;base+=step){
    for(let i=0;i<=n;i++){
      const u=left+(right-left)*i/n;
      const y=Math.max(-h+.45,Math.min(h-.45,base+wave(f,u,base)));
      if(i)p.lineTo(u*c-y*v,u*v+y*c);
      else p.moveTo(u*c-y*v,u*v+y*c);
    }
  }
  for(const k of knots){
    const x=k.u*c-k.y*v,y=k.u*v+k.y*c;
    for(const scale of [1,.46]){
      const r=k.a*scale;
      p.moveTo(x+1.9*r*c,y+1.9*r*v);
      p.ellipse(x,y,1.9*r,r,f.angle,0,Math.PI*2);
    }
  }
}
export function fibres(g,s,b,i,contour,outline){
  const k=b.slot[i],f=grain(s,i),t=s.stock;
  const clip=b.shape[i]!==BOX||t.born[k]>=0||Math.abs(f.c*f.v)>1e-10||
    Math.min(f.across,f.along)<3;
  const width=Math.min(1.1,.48+.027*f.across);
  if(clip){
    g.save();
    if(contour)g.clip(contour,'evenodd');
    else{outline(g,s,b,i,b.r[i],b.halfY[i]);g.clip('evenodd')}
    // The local cut contour stays fixed. Translate only the pattern.
    g.translate(-t.x[k],-t.y[k]);
  }
  g.lineWidth=width;g.strokeStyle='#64371658';
  if(typeof Path2D==='undefined'){
    g.beginPath();trace(g,f);g.stroke();
  }else{
    let p=paths.get(f);
    if(!p){p=new Path2D();trace(p,f);paths.set(f,p)}
    g.stroke(p);
  }
  if(clip)g.restore();
}
