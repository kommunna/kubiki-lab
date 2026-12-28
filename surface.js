'use strict';
// Material-space vector sheets. Only numeric data belongs to the undo graph.
// A split shares the source and the last committed placement. Rendering and
// later edits never write into a sibling's sheet.
(function(root){
const {sin,cos,min,max,abs,exp,PI}=Math;
const clamp=(x,a,b)=>min(b,max(a,x));
let serial=0;
function mix(n){
 n=Math.imul(n^(n>>>16),0x7feb352d);n=Math.imul(n^(n>>>15),0x846ca68b);
 return (n^(n>>>16))>>>0
}
function nextSeed(){return mix(++serial)}
function random(seed){
 return ()=>mix(seed=(seed+0x9e3779b9)>>>0)/4294967296
}
// Smooth value noise. Much longer correlation along the grain than across it.
function noise(seed,u,v){
 const i=Math.floor(u),j=Math.floor(v),x=u-i,y=v-j;
 const t=x*x*(3-2*x),s=y*y*(3-2*y),k=seed+Math.imul(i,619)+Math.imul(j,1031);
 const a=mix(k),b=mix(k+1031);
 return (a+(mix(k+619)-a)*t)*(1-s)/2147483648+(b+(mix(k+1650)-b)*t)*s/2147483648-1
}
function wood(seed,box,angle){
 const rng=random(seed),co=cos(angle),si=sin(angle);
 const w=box.right-box.left,h=box.bottom-box.top;
 const x=box.left+w*.5,y=box.top+h*.5;
 const length=w*abs(co)+h*abs(si),span=w*abs(si)+h*abs(co);
 const unit=min(34,min(w,h)),contrast=.87+rng()*.26,tint=rng()*13-6;
 const tone=(r,g,b,d)=>'#'+[r+tint+d,g+tint*1.35+d,b+tint*.8+d*.72]
  .map(z=>clamp(Math.round(z),0,255).toString(16).padStart(2,'0')).join('');
 const tones=[tone(235,162,85,0),tone(218,134,61,0),tone(173,88,37,35*(1-contrast)),
  tone(255,200,119,35*(contrast-1)),tone(146,71,31,45*(1-contrast))];
 const points=[],paths=[],knots=[];
 const start=()=>points.length;
 function end(i,style,detail=false){paths.push({start:i,end:points.length,style,detail})}
 function put(u,v){points.push(x+co*u-si*v,y+si*u+co*v)}
 // Knot centres are chosen inside the actual material where possible.
 // Reject a hole or nearby edge without scanning the full mask.
 const occupied=(a,b)=>!box.cells||box.cells.has(Math.floor(x+co*a-si*b)+65536*Math.floor(y+si*a+co*b));
 const thin=unit<8;
 const count=min(thin?2:4,1+Math.floor(length/(unit*3.1))+(rng()<.28?1:0));
 for(let k=0;k<count;k++){
  const radius=min(span*.12,unit*(.056+rng()*.03)),wide=min(length*.18,radius*(1.72+rng()*.55));
  for(let trial=0;trial<32;trial++){
   const u=length*(rng()-.5)*(trial<5?.64:.93),v=span*(rng()-.5)*(trial<5?.49:.9);
   if(!occupied(u,v)||!occupied(u,v+radius)||!occupied(u,v-radius)||
      !occupied(u-wide*.74,v)||!occupied(u+wide*.74,v))continue;
   if(knots.some(p=>((p.u-u)/(p.w+wide))**2+((p.v-v)/(p.h+radius))**2<1.6))continue;
   knots.push({u,v,w:wide,h:radius,skew:rng()*.36-.18});break
  }
 }
 const wave=.025+rng()*.018,pitch=unit*(.152+rng()*.043);
 const drift=(rng()-.6)*.11;
 function field(u,v){
  const a=u/unit,b=v/unit;
  const warp=.26*noise(seed+7,a*1.8,b*2.4);
  return unit*(wave*noise(seed,a*2.7+warp,b*1.65)+.016*sin(5.7*a+1.6*b+seed%53)+.008*noise(seed+1,a*6,b*3.1)+drift*clamp(a,-1,1))
 }
 // A monotone displacement on either side of each eye. Streamlines bend
 // around it without ever switching sides or crossing through the centre.
 function bend(u,v){
  let y=v+field(u,v);
  for(const k of knots){
   const t=(u-k.u)/k.w;
   if(abs(t)>3)continue;
   const d=v-k.v,sign=d<0?-1:1;
   const centre=k.v+k.skew*(u-k.u);
   const bypass=1.43*k.h*exp(-.82*t*t);
   const f=exp(-.5*t*t-.5*(d/(2.4*k.h))**2);
   y+=(centre-k.v-field(u,v))*f+sign*bypass*exp(-abs(d)/(2.55*k.h))
  }
  return y
 }
 const n=clamp(Math.round(span/max(pitch,1.9)),thin?3:4,24);
 const samples=thin?clamp(Math.ceil(length/5),12,38):clamp(Math.ceil(length/3),18,56);
 // Don't miss a narrow knot between two samples on a very long board.
 const extra=[];
 for(const k of knots)if(length/samples>k.w){
  extra.push(k.u-k.w,k.u,k.u+k.w)
 }
 for(let i=0;i<n;i++){
  const v=((i+.5+(rng()-.5)*.39)/n-.5)*span;
  const t=unit*(.012+rng()*.013)*(.86+.14*contrast);
  const a=-length*(.55-rng()*.18),b=length*(.55-rng()*.17);
  const first=start(),phase=rng()*PI*2;
  const stations=[];
  for(let j=0;j<=samples;j++)stations.push(j/samples);
  if(extra.length){
   for(const u of extra)if(a<u&&u<b)stations.push((u-a)/(b-a));
   stations.sort((x,y)=>x-y)
  }
  for(const f of stations){
   const u=a+(b-a)*f;
   const d=t*(.8+.21*sin(phase+f*7))*Math.pow(sin(PI*f),.62);
   const z=bend(u,v);
   put(u,z-d);put(u,z+d)
  }
  // Arrange the two sides into a closed ribbon, retaining the centre
  // samples for tangent lookup by the crack solver.
  const strip=points.splice(first);
  for(let j=0;j<stations.length;j++)points.push(strip[4*j],strip[4*j+1]);
  for(let j=stations.length-1;j>=0;j--)points.push(strip[4*j+2],strip[4*j+3]);
  end(first,i%3===1?3:2,i%3===2)
 }
 for(const k of knots){
  const tilt=k.skew;
  for(const scale of [1,.49]){
   const first=start();
   for(let j=0;j<16;j++){
    const a=PI*j/8,u=k.w*cos(a)*scale;
    const v=k.h*sin(a)*scale*(1-.43*cos(a)**2+.24*cos(a));
    put(k.u+u+(scale<1?.095*k.w:0),k.v+v+tilt*u-.13*k.h*cos(a*2))
   }
   end(first,scale===1?4:3)
  }
 }
 const source={seed,angle,tones,paths,knots,bands:n,unit,box:{left:box.left,top:box.top,right:box.right,bottom:box.bottom}};
 return {source,xy:Float32Array.from(points),cuts:[]}
}
// Recover the nearest fibre tangent directly from the deformed ribbons.
// This runs only when a physical crack extends, never per pixel.
function tangent(sheet,x,y,co,si){
 const {source,xy}=sheet;
 let best=Infinity,slope=0;
 for(let i=0;i<source.bands;i++){
  const {start,end}=source.paths[i],last=(start+end)/2;
  let px,py;
  for(let j=start;j<last;j+=2){
   const z=end-2-(j-start),a=(xy[j]+xy[z])*.5,b=(xy[j+1]+xy[z+1])*.5;
   if(j>start){
    const u=a-px,v=b-py,den=u*u+v*v;
    const f=clamp(((x-px)*u+(y-py)*v)/(den||1),0,1);
    const d=(px+f*u-x)**2+(py+f*v-y)**2;
    if(d<best&&den>1e-8){
     best=d;slope=clamp((v*co-u*si)/(u*co+v*si||1e-6),-.4,.4)
    }
   }
   px=a;py=b
  }
 }
 return slope
}
const bindings=new WeakMap();
// Use exactly the strip displacement and the compact kernel of the physical
// skin. A binding belongs to one rest shape. No grid or renderer is involved.
function project(sheet,r,Iron,Flex){
 if(!r?.cloud)return sheet.xy;
 let state=bindings.get(r);
 const {xy}=sheet,c=r.cloud,n=xy.length/2;
 if(state?.sheet!==sheet){
  state={sheet,out:new Float32Array(xy.length)};
  if(!r.strip){
   const points=[];
   for(let i=0;i<xy.length;i+=2)points.push(r.vertical?[xy[i+1]-r.start,xy[i]]:[xy[i]-r.start,xy[i+1]]);
   const cells=r.base.cells;
   function visible(x,y,u,v){
    const steps=Math.ceil(Math.hypot(u-x,v-y)/1.3);
    for(let i=1;i<steps;i++){
     const a=Math.floor(x+(u-x)*i/steps+r.start),b=Math.floor(y+(v-y)*i/steps);
     if(!cells.has(r.vertical?b+65536*a:a+65536*b))return false
    }
    return true
   }
   state.map=Iron.weights(c,points,c.step*2.12,r.single?null:visible);
   state.u=new Float64Array(n);state.v=new Float64Array(n)
  }
  bindings.set(r,state)
 }
 const {map,u,v,out}=state;
 if(map){Iron.skin(map,c.dx,u);Iron.skin(map,c.dy,v)}
 const scale=r.scale||1,{cx,cy}=r.base;
 for(let i=0,k=0;i<xy.length;i+=2,k++){
  const a=map?u[k]:0,b=map?v[k]:Flex.at(r,xy[i+(r.vertical?1:0)]-r.start);
  out[i]=cx+(xy[i]+(r.vertical?b:a)-cx)*scale;
  out[i+1]=cy+(xy[i+1]+(r.vertical?a:b)-cy)*scale
 }
 return out
}
function transform(sheet,fn){
 const xy=sheet.xy.slice();
 for(let i=0;i<xy.length;i+=2)fn(xy,i);
 return {...sheet,xy}
}
// Freeze the final warped control points before the moving solver is
// dropped. Only genuine cut boundaries are appended to the surface.
function commit(sheet,r,Iron,Flex,lips=[]){
 if(!r&&!lips.length)return sheet;
 const points=project(sheet,r,Iron,Flex);
 let size=points.length;
 for(const edge of lips)size+=2*edge.length;
 const xy=new Float32Array(size),cuts=sheet.cuts.slice();
 xy.set(points);let offset=points.length;
 for(const edge of lips){
  const start=offset;
  for(const [x,y] of edge){xy[offset++]=x;xy[offset++]=y}
  cuts.push({start,end:offset})
 }
 return {source:sheet.source,xy,cuts}
}
const Surface={wood,nextSeed,project,commit,transform,tangent};
if(typeof module!=='undefined')module.exports=Surface;else root.Surface=Surface
})(globalThis);
