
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
function wood(seed,box,angle,scale){
 const rng=random(seed),co=cos(angle),si=sin(angle);
 const w=box.right-box.left,h=box.bottom-box.top;
 const x=box.left+w*.5,y=box.top+h*.5;
 const length=w*abs(co)+h*abs(si),span=w*abs(si)+h*abs(co);
 const unit=scale??min(34,min(w,h)),contrast=.87+rng()*.26,tint=rng()*13-6;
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
  if(scale&&rng()<.35)continue;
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
 const samples=scale?clamp(Math.ceil(length/scale*6),8,22):thin?clamp(Math.ceil(length/5),12,38):clamp(Math.ceil(length/3),18,56);
 // Don't miss a narrow knot between two samples on a very long board.
 const extra=[];
 for(const k of knots)if(length/samples>k.w){
  extra.push(k.u-k.w,k.u,k.u+k.w)
 }
 for(let i=0;i<n;i++){
  const v=((i+.5+(rng()-.5)*.39)/n-.5)*span;
  const t=unit*(.012+rng()*.013)*(.86+.14*contrast);
  const a=-length*(scale?.62-rng()*.23:.55-rng()*.18);
  const b=length*(scale?.62-rng()*.23:.55-rng()*.17);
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
// Pick a single ribbon at the contact once. Read its paired edges in
// material coordinates, including placement inherited from earlier cuts.
// Extend faded tips parallel to the grain. Never jump between ribbons.
function fibre(sheet,x,y,co,si){
 const {source,xy}=sheet;
 let best=Infinity,band;
 for(let i=0;i<source.bands;i++){
  const path=source.paths[i],{start,end}=path;
  for(let j=start;j<(start+end)/2;j+=2){
   const z=end-2-(j-start),a=(xy[j]+xy[z])*.5-x,b=(xy[j+1]+xy[z+1])*.5-y;
   const d=(a*si-b*co)**2+.08*(a*co+b*si)**2;
   if(d<best){best=d;band=path}
  }
 }
 const {start,end}=band,points=[];
 for(let j=start;j<(start+end)/2;j+=2){
  const z=end-2-(j-start),a=(xy[j]+xy[z])*.5-x,b=(xy[j+1]+xy[z+1])*.5-y;
  points.push([a*co+b*si,b*co-a*si])
 }
 if(points[0][0]>points.at(-1)[0])points.reverse();
 return u=>{
  for(let j=1;j<points.length;j++){
   const [a,b]=points[j-1],[c,d]=points[j];
   if(u<=c)return b+(d-b)*clamp((u-a)/max(.001,c-a),0,1)
  }
  return points.at(-1)[1]
 }
}
// A wood sheet can contain hundreds of ribbon vertices. Bind them in
// place from the packed material coordinates. The support, visibility
// test and accumulation order are identical to Iron.weights.
function woodMap(r,xy,visible){
 const c=r.cloud,n=xy.length/2,radius=c.step*2.12,scale=1/(radius*radius);
 const to=new Uint32Array(n+1);
 let id=new Uint16Array(n*16),w=new Float64Array(id.length),count=0;
 for(let j=0;j<n;j++){
  const x=xy[j*2+(r.vertical?1:0)]-r.start,y=xy[j*2+(r.vertical?0:1)];
  if(count+c.n+1>id.length){
   const next=max(id.length*2,count+c.n+1),ii=new Uint16Array(next),ww=new Float64Array(next);
   ii.set(id);ww.set(w);id=ii;w=ww
  }
  let sum=0,best=Infinity,nearest=0;
  for(let i=0;i<c.n;i++){
   const a=x-c.x[i],b=y-c.y[i],d=a*a+b*b;
   if(d<best){best=d;nearest=i}
   const q=d*scale;
   if(q>=1||visible&&!visible(x,y,c.x[i],c.y[i]))continue;
   const t=1-q;
   id[count]=i;w[count]=t*t*t;sum+=w[count++]
  }
  if(sum<1e-8){id[count]=nearest;w[count++]=1;sum++}
  for(let k=to[j];k<count;k++)w[k]/=sum;
  to[j+1]=count
 }
 return {id,w,to}
}
const bindings=new WeakMap();
// Use exactly the strip displacement and the compact kernel of the physical
// skin. A binding belongs to one rest shape. No grid or renderer is involved.
function project(sheet,r,Iron,Flex,owner=r){
 if(!r?.cloud)return sheet.xy;
 let state=bindings.get(owner);
 const {xy}=sheet,c=r.cloud,n=xy.length/2;
 if(state?.sheet!==sheet){
  state={sheet,out:new Float32Array(xy.length)};
  if(!r.strip){
   const cells=r.base.cells;
   function visible(x,y,u,v){
    const steps=Math.ceil(Math.hypot(u-x,v-y)/1.3);
    for(let i=1;i<steps;i++){
     const a=Math.floor(x+(u-x)*i/steps+r.start),b=Math.floor(y+(v-y)*i/steps);
     if(!cells.has(r.vertical?b+65536*a:a+65536*b))return false
    }
    return true
   }
   if(r.kind==='wood')state.map=woodMap(r,xy,r.single?null:visible);
   else{
    const points=[];
    for(let i=0;i<xy.length;i+=2)points.push(r.vertical?[xy[i+1]-r.start,xy[i]]:[xy[i]-r.start,xy[i+1]]);
    state.map=Iron.weights(c,points,c.step*2.12,r.single?null:visible)
   }
   state.u=new Float64Array(n);state.v=new Float64Array(n)
  }
  bindings.set(owner,state)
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
// Stone has its own sequence. Adding a stone cannot change the next board.
let stoneSerial=0;
function nextStoneSeed(){return mix(++stoneSerial^0x51e9b38d)}
function stone(seed,box,scale){
 const rng=random(seed),{left,top,right,bottom,cells}=box;
 const w=right-left,h=bottom-top,unit=scale??min(38,w,h),long=max(w,h);
 const light=rng()*12-6,warm=rng()*9-4;
 const tone=(r,g,b)=>'#'+[r+light+warm,g+light,b+light-warm].map(x=>Math.round(x).toString(16).padStart(2,'0')).join('');
 const tones=[tone(166,164,170),tone(144,142,154),tone(107,105,120),tone(202,199,196),tone(94,91,108)];
 const points=[],paths=[],sites=[];
 // The two broad planes are shading only. The solver reads just the
 // closed mineral polygons, including the small bevels at their corners.
 function add(poly,style,radius=0){
  const start=points.length;
  for(const [x,y] of poly)points.push(x,y);
  paths.push({start,end:points.length,style,radius})
 }
 for(const flip of [false,true]){
  const extent=.38+.25*rng(),height=.24+.28*rng(),poly=[];
  const point=(u,v)=>poly.push([flip?right-w*u:left+w*u,flip?bottom-h*v:top+h*v]);
  point(-.04,-.04);point(extent,-.04);
  const steps=clamp(Math.ceil(long/6),4,36);
  for(let i=1;i<=steps;i++){
   const f=i/steps;
   point(extent*(1-f),height*(f+.22*sin(f*PI)+(rng()-.5)*.24))
  }
  point(-.04,height*.96);add(poly,flip?2:3)
 }
 // Stratified blue-noise-like spacing with a guard band around each stone.
 // Reject sites in a hole and use more attempts on sparse silhouettes.
 const area=cells?cells.size:w*h;
 const count=clamp(Math.round(area/(unit*unit)*(6+rng()*2)),3,unit<8?9:32);
 const occupied=(x,y)=>!cells||cells.has(Math.floor(x)+65536*Math.floor(y));
 for(let k=0;k<count;k++){
  const radius=unit*(k<Math.ceil(count*.38)?.069+rng()*.045:.023+rng()*.033);
  for(let attempt=0;attempt<36;attempt++){
   const x=left+w*(.09+.82*rng()),y=top+h*(.09+.82*rng());
   if(!occupied(x,y)||!occupied(x-radius,y)||!occupied(x+radius,y)||
      !occupied(x,y-radius)||!occupied(x,y+radius))continue;
   if(sites.some(p=>(x-p.x)**2+(y-p.y)**2<(radius+p.radius+unit*.064)**2))continue;
   sites.push({x,y,radius});break
  }
 }
 for(let k=0;k<sites.length;k++){
  const {x,y,radius}=sites[k],n=5+Math.floor(3*rng()),phase=rng()*PI;
  const squash=.72+.3*rng(),poly=[],corners=[];
  for(let i=0;i<n;i++){
   const a=phase+(i+.36*rng())*PI*2/n,d=radius*(.79+.3*rng());
   corners.push([x+d*cos(a),y+d*sin(a)*squash])
  }
  for(let i=0;i<n;i++){
   const [u,v]=corners[i];
   if(radius<.7){poly.push([u,v]);continue}
   for(const j of [i+n-1,i+1]){
    const [a,b]=corners[j%n];
    poly.push([u+(a-u)*.17,v+(b-v)*.17])
   }
  }
  add(poly,k%3===1?3:k%4===0?4:2,radius)
 }
 const source={seed,tones,unit,paths,stone:true,box:{left,top,right,bottom}};
 return {source,xy:Float32Array.from(points),cuts:[]}
}
// The resize handles reveal material past the original sheet. Its original
// rectangle remains the origin of a deterministic field, even on a shard.
// Lay out additional patches in grain space so their ribbons, knots and
// crack tangents all have the same direction. Cache only for this gesture.
function resize(sheet,frame,w,h,sx,sy,cache){
 const s=sheet.source,{box,seed,unit}=s;
 const dx=sx<0?w-frame.right:-frame.left,dy=sy<0?h-frame.bottom:-frame.top;
 const left=box.left+dx,top=box.top+dy,right=box.right+dx,bottom=box.bottom+dy;
 const cx=(left+right)/2,cy=(top+bottom)/2;
 const co=cos(s.angle||0),si=sin(s.angle||0),a=abs(co),b=abs(si);
 const length=(right-left)*a+(bottom-top)*b,span=(right-left)*b+(bottom-top)*a;
 const u=(w/2-cx)*co+(h/2-cy)*si,v=(h/2-cy)*co-(w/2-cx)*si;
 const spacing=max(unit,11),du=spacing*(s.stone?1.55:2.4),dv=spacing*(s.stone?1.55:1);
 // Split unusually long sides. The index of a patch depends only on
 // the original blank, never on the pointer position or camera scale.
 function axis(size,step,centre,reach,shift=0){
  const n=size?Math.max(1,Math.round(size/step)):0,out=[];
  centre-=shift;
  const low=centre-reach+size/2,high=centre+reach+size/2;
  for(let i=min(0,Math.floor(low/step));i<n+max(0,Math.ceil((high-size)/step));i++){
   const base=i<0?i*step:i>=n?size+(i-n)*step:i*size/n;
   const d=i<0||i>=n?step:size/n;
   if(base<high-1e-6&&base+d>low+1e-6)out.push({i,mid:base+d/2-size/2+shift,d,inside:i>=0&&i<n})
  }
  return out
 }
 const pad=s.stone?0:du*.2,ys=axis(span,dv,v,(w*b+h*a)/2+unit*.12);
 const visible=new Map();
 for(const y of ys){
  // Offset neighbouring courses so the tapered ends do not line up.
  const shift=s.stone||y.inside?0:du*noise(seed+31,0,y.i);
  const xs=axis(y.inside||s.stone?length:0,du,u,(w*a+h*b)/2+pad,shift);
  for(const x of xs){
   if(x.inside&&y.inside)continue;
   const px=cx+co*x.mid-si*y.mid,py=cy+si*x.mid+co*y.mid;
   if(abs(px-w/2)>=(w+a*x.d+b*y.d)/2+pad||abs(py-h/2)>=(h+a*y.d+b*x.d)/2+pad)continue;
   const id=x.i+','+y.i;
   visible.set(id,{x,y,px,py})
  }
 }
 // Many pointer events only move the clip edge. Reuse an entire
 // packed sheet (and its cached Path2D) until another patch is needed.
 const last=cache.get(null);
 if(last&&last.visible.size===visible.size){
  let same=true;
  for(const id of visible.keys())if(!last.visible.has(id)){same=false;break}
  if(same){
   if(!s.stone&&last.dx===dx&&last.dy===dy)return last.sheet;
   // Translate from the original placement, never from the previous
   // preview. Repeated back-and-forth motion cannot accumulate drift.
   const {source,xy:ref}=last.sheet,xy=new Float32Array(ref.length);
   for(let j=0;j<ref.length;j+=2){
    xy[j]=ref[j]+(dx-last.dx);xy[j+1]=ref[j+1]+(dy-last.dy)
   }
   if(s.stone)for(const path of s.paths){
    if(path.radius)break;
    const x=path.style===3?-frame.left:w-frame.right,y=path.style===3?-frame.top:h-frame.bottom;
    for(let i=path.start;i<path.end;i+=2){xy[i]=sheet.xy[i]+x;xy[i+1]=sheet.xy[i+1]+y}
   }
   return {source:{...source,box:{left,top,right,bottom}},xy,cuts:[]}
  }
 }
 // Keep warped points from existing patches. Drop hidden extensions so
 // repeated changes of direction cannot accumulate an unbounded sheet.
 const bands=[],marks=[],points=[],knots=[],cuts=[];
 function copy(src,tx,ty,c,d,id){
  for(let j=0;j<src.source.paths.length;j++){
   const path=src.source.paths[j];
   if(id&&s.stone&&!path.radius)continue;
   if(path.tile){
    if(!visible.has(path.tile))continue;
    visible.set(path.tile,null)
   }
   // The stone's two corner highlights follow their respective edges.
   const corner=s.stone&&!path.radius;
   const ox=corner?(path.style===3?-frame.left:w-frame.right):tx;
   const oy=corner?(path.style===3?-frame.top:h-frame.bottom):ty;
   const start=points.length;
   for(let i=path.start;i<path.end;i+=2){
    const x=src.xy[i],y=src.xy[i+1];
    points.push(ox+c*x-d*y,oy+d*x+c*y)
   }
   const group=j<src.source.bands?bands:marks;
   group.push({...path,start,end:points.length,tile:id||path.tile})
  }
 }
 copy(sheet,dx,dy,1,0);
 if(!s.stone)for(const k of s.knots)if(!k.tile||visible.has(k.tile))knots.push(k);
 for(const [id,t] of visible){
  if(!t)continue;
  const {x,y,px,py}=t;
  let tile=cache.get(id);
  if(!tile){
   const code=mix(seed^Math.imul(x.i,73856093)^Math.imul(y.i,19349663));
   const rect={left:-x.d/2,right:x.d/2,top:-y.d/2,bottom:y.d/2};
   tile=s.stone?stone(code,rect,unit):wood(code,rect,0,unit);
   cache.set(id,tile)
  }
  copy(tile,px,py,co,si,id);
  if(!s.stone)for(const k of tile.source.knots)knots.push({...k,u:k.u+x.mid,v:k.v+y.mid,tile:id})
 }
 // Fracture lips belong to the contour, not to the underlying pattern.
 const ax=w/(frame.right-frame.left),ay=h/(frame.bottom-frame.top);
 for(const edge of sheet.cuts){
  const start=points.length;
  for(let i=edge.start;i<edge.end;i+=2)
   points.push((sheet.xy[i]-frame.left)*ax,(sheet.xy[i+1]-frame.top)*ay);
  cuts.push({start,end:points.length})
 }
 const source={...s,box:{left,top,right,bottom},paths:bands.concat(marks),resized:true};
 if(!s.stone)Object.assign(source,{bands:bands.length,knots});
 const result={source,xy:Float32Array.from(points),cuts};
 if(!cuts.length)cache.set(null,{dx,dy,visible,sheet:result});
 return result
}
// A compact list of bounding boxes and edges for the same polygons the
// painter fills. Shared by fragments, rebuilt lazily on a new placement.
// Keep caches outside snapshots and outside the shared solver templates.
const mineralIndex=new WeakMap();
function indexStone(sheet){
 const bounds=[],edges=[],{xy,source}=sheet;
 for(const {start,end,radius} of source.paths){
  if(!radius)continue;
  const from=edges.length;
  let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;
  for(let i=start,j=end-2;i<end;j=i,i+=2){
   const x=xy[j],y=xy[j+1],u=xy[i]-x,v=xy[i+1]-y,d=u*u+v*v;
   l=min(l,x);r=max(r,x);t=min(t,y);b=max(b,y);
   if(d>1e-10)edges.push(x,y,u,v,1/d)
  }
  bounds.push(l,t,r,b,from,edges.length)
 }
 const index={boxes:Float64Array.from(bounds),lines:Float64Array.from(edges)};
 mineralIndex.set(sheet,index);return index
}
// Sample in material coordinates. With no heading, return proximity for
// the strength field. With a heading, bias the tip along the closest edge
// and very slightly towards it. Never attract a tip over a slit or hole.
function rim(sheet,x,y,reach,dx=0,dy=0,cells){
 const {boxes,lines}=mineralIndex.get(sheet)||indexStone(sheet);
 let best=reach*reach,at=-1,offset=0;
 for(let j=0;j<boxes.length;j+=6){
  if(x+reach<boxes[j]||x-reach>boxes[j+2]||y+reach<boxes[j+1]||y-reach>boxes[j+3])continue;
  for(let i=boxes[j+4];i<boxes[j+5];i+=5){
   const a=lines[i]-x,b=lines[i+1]-y,u=lines[i+2],v=lines[i+3];
   const t=clamp(-(a*u+b*v)*lines[i+4],0,1),p=a+t*u,q=b+t*v,d=p*p+q*q;
   if(d>=best)continue;
   if(cells&&!cells.has(Math.floor(x+p)+65536*Math.floor(y+q)))continue;
   best=d;at=i;offset=dx*q-dy*p
  }
 }
 if(at<0)return 0;
 const weight=1-Math.sqrt(best)/reach;
 if(!dx&&!dy)return weight;
 const u=lines[at+2],v=lines[at+3];
 const tangent=(dx*u+dy*v)*(dx*v-dy*u)*lines[at+4];
 return weight*(1.28*tangent+1.35*offset/reach)
}
const Surface={resize,fibre,stone,nextStoneSeed,rim,wood,nextSeed,project,commit,transform,tangent};
if(typeof module!=='undefined')module.exports=Surface;else root.Surface=Surface
})(globalThis);

