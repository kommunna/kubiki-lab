// Cold path. Preserve the drawing rings, simplify only the collision rings.
// The first ring bounds the solid, subsequent disjoint inner rings are holes.
const F=Float64Array;
export function contains(p,x,y){
  let inside=false;
  for(let i=0,j=p.length-2;i<p.length;j=i,i+=2){
    if((p[i+1]>y)!==(p[j+1]>y)&&
       x<(p[j]-p[i])*(y-p[i+1])/(p[j+1]-p[i+1])+p[i])inside=!inside;
  }
  return inside;
}
function clean(p){
  const q=[];
  for(let i=0;i<p.length;i+=2){
    if(p[i]!==q.at(-2)||p[i+1]!==q.at(-1))q.push(p[i],p[i+1]);
  }
  if(q[0]===q.at(-2)&&q[1]===q.at(-1))q.length-=2;
  for(let i=0;q.length>=6&&i<q.length;){
    const j=(i+q.length-2)%q.length,k=(i+2)%q.length;
    const ax=q[i]-q[j],ay=q[i+1]-q[j+1],bx=q[k]-q[i],by=q[k+1]-q[i+1];
    if(Math.abs(ax*by-ay*bx)<=8*Number.EPSILON*(Math.abs(ax*by)+Math.abs(ay*bx))&&ax*bx+ay*by>=0){
      q.splice(i,2);i=Math.max(0,i-2);
    }else i+=2;
  }
  if(q.length<6)throw Error('Вырожденная граница');
  return q;
}
function convex(p){
  for(let i=0;i<p.length;i+=2){
    const j=(i+2)%p.length,k=(j+2)%p.length;
    if((p[j]-p[i])*(p[k+1]-p[j+1])<(p[j+1]-p[i+1])*(p[k]-p[j]))return false;
  }
  return true;
}
export function contours(points,holes){
  const visual=[points,...holes].map(p=>F.from(p));
  const ox=points[0],oy=points[1],rings=[];
  let sum=0,mx=0,my=0,inertia=0;
  for(const raw of visual){
    if(raw.length<6||raw.length%2||!raw.every(Number.isFinite))throw Error('Неверный контур');
    for(let i=0;i<raw.length;i+=2){raw[i]-=ox;raw[i+1]-=oy}
    const p=clean(raw);
    let area=0,x=0,y=0,m=0;
    for(let i=0;i<p.length;i+=2){
      const j=(i+2)%p.length,a=p[i],b=p[i+1],c=p[j],d=p[j+1],z=a*d-b*c;
      area+=z;x+=(a+c)*z;y+=(b+d)*z;
      m+=z*(a*a+a*c+c*c+b*b+b*d+d*d);
    }
    if(!area||rings.length&&!contains(rings[0],p[0],p[1]))throw Error('Неверная граница или отверстие');
    const sign=(rings.length?-1:1)*Math.sign(area);
    if(sign<0)for(let i=0,j=p.length-2;i<j;i+=2,j-=2){
      [p[i],p[j]]=[p[j],p[i]];[p[i+1],p[j+1]]=[p[j+1],p[i+1]];
    }
    rings.push(F.from(p));sum+=sign*area;mx+=sign*x;my+=sign*y;inertia+=sign*m;
  }
  const x=mx/(3*sum),y=my/(3*sum);
  inertia=inertia/(6*sum)-x*x-y*y;
  if(!(sum>0&&inertia>0&&Number.isFinite(inertia)))throw Error('Нулевая масса или инерция');
  for(const p of [...visual,...rings])for(let i=0;i<p.length;i+=2){p[i]-=x;p[i+1]-=y}
  return {visual,rings,points:rings[0],area:sum/2,inertia,cx:ox+x,cy:oy+y};
}
function at(e,y){
  if(y===e.y)return e.x;
  if(y===e.end)return e.right;
  return e.x+(y-e.y)*e.slope;
}
// Choose a cutting frame from the longest physical edge. Prefer the
// existing axes unless the new frame aligns more actual boundary length.
// This is a rigid coordinate change, independent of the body transform.
function sweepFrame(rings){
  let longest=0,u=1,v=0,scale=0;
  for(const p of rings)for(let i=0,j=p.length-2;i<p.length;j=i,i+=2){
    const dx=p[i]-p[j],dy=p[i+1]-p[j+1],length=dx*dx+dy*dy;
    if(length>longest){longest=length;u=dx;v=dy}
    scale=Math.max(scale,Math.abs(p[i]),Math.abs(p[i+1]));
  }
  if(!u||!v)return null;
  const inv=(u<0?-1:1)/Math.sqrt(longest),c=u*inv,s=v*inv;
  const eps=32*Number.EPSILON*scale;
  let aligned=0,original=0;
  for(const p of rings)for(let i=0,j=p.length-2;i<p.length;j=i,i+=2){
    const dx=p[i]-p[j],dy=p[i+1]-p[j+1],length=Math.hypot(dx,dy);
    if(!dx||!dy)original+=length;
    if(Math.min(Math.abs(dx*c+dy*s),Math.abs(dy*c-dx*s))<=eps)aligned+=length;
  }
  if(aligned<=original)return null;
  const flat=rings.map(p=>{
    const a=new F(p.length);
    for(let i=0;i<p.length;i+=2){
      a[i]=p[i]*c+p[i+1]*s;
      a[i+1]=p[i+1]*c-p[i]*s;
    }
    return a;
  });
  // Equal levels of a rotated face can differ by a few ulps. Use a
  // fixed representative, never transitive snapping or pixel tolerances.
  for(let axis=0;axis<2;axis++){
    const values=[];
    for(const a of flat)for(let i=axis;i<a.length;i+=2)values.push(a[i]);
    values.sort((a,b)=>a-b);
    const levels=new Map();
    let base=-Infinity;
    for(const y of values){
      if(y-base>eps)base=y;
      levels.set(y,base);
    }
    for(const a of flat)for(let i=axis;i<a.length;i+=2)a[i]=levels.get(a[i]);
  }
  for(const p of flat)for(let i=0,j=p.length-2;i<p.length;j=i,i+=2)
    if(p[i]===p[j]&&p[i+1]===p[j+1])return null;
  return {rings:flat,c,s};
}

export function decompose(rings,across=0){
  if(rings.length===1&&convex(rings[0]))return {parts:[rings[0].slice()],rings,c:1,s:0};
  // Bent beams have paired stations. Cut across the long axis so
  // a shallow dent cannot produce a fan of near-zero thickness slivers.
  let frame;
  if(across===1){
    const rotated=rings.map(p=>{
      const a=new F(p.length);
      for(let j=0;j<p.length;j+=2){a[j]=p[j+1];a[j+1]=-p[j]}
      return a;
    });
    frame={rings:rotated,c:0,s:1};
  }else frame=across===2?{rings,c:1,s:0}:sweepFrame(rings)||{rings,c:1,s:0};
  return {...frame,parts:partition(frame.rings)};
}
// Intersect odd/even spans between consecutive vertex heights. Every
// artificial edge is horizontal. Merge through entire shared portals
// only when both outside chains keep turning outwards.
export function partition(rings){
  if(rings.length===1&&convex(rings[0]))return [rings[0].slice()];
  const levels=new Set(),edges=[],parts=[];
  for(const p of rings)for(let i=0;i<p.length;i+=2){
    const j=(i+2)%p.length;
    levels.add(p[i+1]);
    if(p[i+1]===p[j+1])continue;
    const l=p[i+1]<p[j+1]?i:j,r=l===i?j:i;
    edges.push({x:p[l],y:p[l+1],right:p[r],end:p[r+1],slope:(p[r]-p[l])/(p[r+1]-p[l+1])});
  }
  const ys=[...levels].sort((a,b)=>a-b);
  edges.sort((a,b)=>a.y-b.y);
  let live=[],previous=new Map(),cursor=0;
  for(let k=1;k<ys.length;k++){
    const t=ys[k-1],d=ys[k],mid=(t+d)/2,next=new Map();
    live=live.filter(e=>e.end>t);
    while(cursor<edges.length&&edges[cursor].y<=t)live.push(edges[cursor++]);
    live.sort((a,b)=>at(a,mid)-at(b,mid));
    if(live.length%2)throw Error('Незамкнутая граница');
    for(let n=0;n<live.length;n+=2){
      const a=live[n],b=live[n+1],x=at(a,t),y=at(b,t),u=at(a,d),v=at(b,d);
      if(x>y||u>v)throw Error('Пересечение границ');
      let chunk=x<y?previous.get(x):null;
      if(!chunk||chunk.end!==y||a.slope<chunk.lo||b.slope>chunk.hi){
        chunk={left:[x,t],right:[y,t]};parts.push(chunk);
      }
      // A sweep level introduced by another tooth is not a vertex.
      // Compare source identities before interpolation noise reaches clean().
      if(chunk.a===a)chunk.left.length-=2;
      if(chunk.b===b)chunk.right.length-=2;
      chunk.a=a;chunk.b=b;
      chunk.lo=a.slope;chunk.hi=b.slope;chunk.end=v;
      chunk.left.push(u,d);chunk.right.push(v,d);
      if(u<v)next.set(u,chunk);
    }
    previous=next;
  }
  return parts.map(({left,right})=>{
    for(let i=left.length-2;i>=0;i-=2)right.push(left[i],left[i+1]);
    const p=clean(right);
    // Right chain runs from top to bottom. Start on its upper tip.
    return F.from(p);
  });
}
