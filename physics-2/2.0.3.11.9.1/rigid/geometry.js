// Compile a simple contour once, in centre-of-mass coordinates. Orthogonal
// outlines use exact slab rectangles. Other simple polygons use ear clipping.
function triangulate(p){
  const n=p.length/2,ids=Array.from({length:n},(_,i)=>i),out=[];
  const side=(a,b,c)=>(p[2*b]-p[2*a])*(p[2*c+1]-p[2*a+1])-(p[2*b+1]-p[2*a+1])*(p[2*c]-p[2*a]);
  while(ids.length>2){
    let found=false;
    for(let i=0;i<ids.length;i++){
      const a=ids[(i+ids.length-1)%ids.length],b=ids[i],c=ids[(i+1)%ids.length];
      if(side(a,b,c)<0)continue;
      if(side(a,b,c)>0){
        if(ids.some(d=>d!==a&&d!==b&&d!==c&&side(a,b,d)>=0&&side(b,c,d)>=0&&side(c,a,d)>=0))continue;
        out.push([p[2*a],p[2*a+1],p[2*b],p[2*b+1],p[2*c],p[2*c+1]]);
      }
      ids.splice(i,1);found=true;break;
    }
    if(!found)throw Error('Нужен простой контур без самопересечений');
  }
  return out;
}
function slabs(p){
  const ys=[...new Set(p.filter((_,i)=>i%2))].sort((a,b)=>a-b),parts=[];
  for(let k=1;k<ys.length;k++){
    const t=ys[k-1],d=ys[k],y=(t+d)/2,x=[];
    for(let i=0;i<p.length;i+=2){
      const j=(i+2)%p.length;
      if((p[i+1]>y)!==(p[j+1]>y))x.push(p[i]);
    }
    x.sort((a,b)=>a-b);
    for(let i=0;i<x.length;i+=2)parts.push([x[i],t,x[i+1],t,x[i+1],d,x[i],d]);
  }
  return parts;
}
function build(parts){
  let l=Infinity,t=l,h=-l,d=h;
  for(const p of parts)for(let i=0;i<p.length;i+=2){
    l=Math.min(l,p[i]);h=Math.max(h,p[i]);t=Math.min(t,p[i+1]);d=Math.max(d,p[i+1]);
  }
  const node={l,t,h,d};
  if(parts.length===1){
    const p=node.part=new Float64Array(parts[0]);
    // Minimum half-width of this convex leaf, measured on its edge
    // normals. A slender feature may be much thinner than the body.
    node.half=Infinity;
    for(let i=0;i<p.length;i+=2){
      const j=(i+2)%p.length,dx=p[j]-p[i],dy=p[j+1]-p[i+1];
      let width=0;
      for(let m=0;m<p.length;m+=2)
        width=Math.max(width,Math.abs((p[m]-p[i])*dy-(p[m+1]-p[i+1])*dx));
      if(dx||dy)node.half=Math.min(node.half,.5*width/Math.hypot(dx,dy));
    }
  }
  else{
    const axis=+(d-t>h-l),m=parts.length>>1;
    parts.sort((a,b)=>a[axis]-b[axis]);
    node.left=build(parts.slice(0,m));node.right=build(parts.slice(m));
    node.half=Math.min(node.left.half,node.right.half);
  }
  return node;
}
export function compile(points){
  let p=Float64Array.from(points),sum=0,x=0,y=0,moment=0,orth=true;
  for(let i=0;i<p.length;i+=2){
    const j=(i+2)%p.length,a=p[i],b=p[i+1],c=p[j],d=p[j+1],z=a*d-b*c;
    if(a!==c&&b!==d)orth=false;
    sum+=z;x+=(a+c)*z;y+=(b+d)*z;
    moment+=z*(a*a+a*c+c*c+b*b+b*d+d*d);
  }
  if(!Number.isFinite(sum)||sum===0)throw Error('Нулевая площадь');
  x/=3*sum;y/=3*sum;
  if(sum<0)p=Float64Array.from(Array.from({length:p.length/2},(_,i)=>[p[p.length-2*i-2],p[p.length-2*i-1]]).flat());
  for(let i=0;i<p.length;i+=2){p[i]-=x;p[i+1]-=y}
  const parts=orth?slabs(p):triangulate(p),root=build(parts);
  return {points:p,root,cx:x,cy:y,area:Math.abs(sum)/2,inertia:moment/(6*sum)-x*x-y*y,
    x:Math.max(-root.l,root.h),y:Math.max(-root.t,root.d),bytes:p.byteLength+parts.reduce((s,a)=>s+a.length*8,0)};
}
export function mass(s,i){
  const b=s.rigid,x=b.r[i],y=b.halfY[i],g=s.shapes[b.geometry[i]],disc=b.shape[i]===2;
  const area=g?g.area:disc?Math.PI*x*x:4*x*y;
  const inertia=g?g.inertia:disc?.5*x*x:(x*x+y*y)/3;
  b.im[i]=1/(area*(b.material[i]===2?.7:1));b.ii[i]=b.im[i]/inertia;
  b.radius[i]=disc?x:Math.hypot(x,y);
  b.revision[i]=++s.stamp;
}
