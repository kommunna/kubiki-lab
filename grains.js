'use strict';
// Dry grains have persistent contacts and friction, unlike the water surface.
// Positions and velocities share the sandbox coordinates and fixed tick.
(function(root){
const clamp=(v,l,h)=>Math.max(l,Math.min(v,h));
const stride=65536;
const key=(x,y,s)=>Math.floor(x/s)+stride*Math.floor(y/s);
class Grains{
 constructor(){
  this.items=[];this.first=new Int32Array(0);this.next=new Int32Array(0);
  this.bins=new Map()
 }
 clear(){this.items.length=0;this.bins.clear()}
 put(sim,kind,x,y,vx=0,vy=0){
  const r=sim.size*(kind==='ash'?.039:.053)*(.87+Math.random()*.24);
  const p={kind,r,x:clamp(x,r,sim.w-r),y:clamp(y,r,sim.h-r),vx,vy,
   shade:Math.floor(Math.random()*4),wetUntil:0,fuse:Infinity,hot:false,spent:false,houston:false,compact:false,heat:0,rest:false,support:false};
  this.items.push(p);return p
 }
 pour(sim,x,y,count=15,kind='powder'){
  const s=sim.size,cols=Math.min(5,count);
  let first;
  for(let i=0;i<count;i++){
   const u=i%cols-(cols-1)/2,v=Math.floor(i/cols)-(Math.ceil(count/cols)-1)/2;
   const p=this.put(sim,kind,x+(u+Math.random()*.18)*s*.112,
    y+(v+Math.random()*.18)*s*.112,u*s*.0012,0);
   if(!first)first=p
  }
  return first
 }
 shed(sim,b,count){
  const o=b.art,a=b.angle;
  for(let i=0;i<count;i++){
   const side=Math.random()<.5?-1:1;
   const u=side*o.width*o.s*.56,v=(Math.random()-.5)*o.s*.83;
   const x=u*Math.cos(a)-v*Math.sin(a),y=u*Math.sin(a)+v*Math.cos(a);
   this.put(sim,'ash',b.position.x+x,b.position.y+y,b.velocity.x*.6+x*.035,b.velocity.y*.6+y*.035)
  }
 }
 // Lazily bucket final positions only on ticks with local transformations
 // or ignition. The same index serves all secondary flashes of a chain.
 neighbourhood(sim){
  const step=sim.size,cols=Math.ceil(sim.w/step)+2,rows=Math.ceil(sim.h/step)+2;
  const list=this.items,first=new Int32Array(cols*rows),next=new Int32Array(list.length);
  for(let i=list.length-1;i>=0;i--){
   const p=list[i],k=Math.floor(p.x/step)+1+(Math.floor(p.y/step)+1)*cols;
   next[i]=first[k];first[k]=i+1
  }
  return (x,y,r,visit)=>{
   const left=Math.max(0,Math.floor((x-r)/step)+1),right=Math.min(cols-1,Math.floor((x+r)/step)+1);
   const top=Math.max(0,Math.floor((y-r)/step)+1),bottom=Math.min(rows-1,Math.floor((y+r)/step)+1);
   for(let j=top;j<=bottom;j++)for(let k=j*cols+left;k<=j*cols+right;k++){
    for(let i=first[k]-1;i>=0;i=next[i]-1){
     const q=list[i],dx=q.x-x,dy=q.y-y,d2=dx*dx+dy*dy;
     if(!q.spent&&d2<=r*r&&visit(q,dx,dy,d2))return
    }
   }
  }
 }
 blast(sim,x,y,reach,airborne){
  const s=sim.size;
  const ignite=(p,dx,dy,d2)=>{
   const d=Math.sqrt(d2);
   if(p.kind==='powder'&&p.wetUntil<=sim.t){
    const delay=.044+.049*d/s;
    if(p.fuse>delay){p.fuse=delay;p.houston=airborne}
   }else{
    const k=(1-d/reach)*s*.18/(d||1);
    p.vx+=dx*k;p.vy+=dy*k
   }
  };
  if(this.chain)return this.chain(x,y,reach,ignite);
  for(const p of this.items){
   const dx=p.x-x,dy=p.y-y,d2=dx*dx+dy*dy;
   if(d2<=reach*reach&&!p.spent)ignite(p,dx,dy,d2)
  }
 }
 // The viewport is finite. Each cell stores the first index of a list;
 // the rest live in reusable typed arrays rather than on the grains.
 prepare(w,h,step){
  const cols=this.cols=Math.ceil(w/step)+6,rows=this.rows=Math.ceil(h/step)+6;
  if(this.first.length<cols*rows)this.first=new Int32Array(Math.ceil(cols*rows*1.25));
  if(this.next.length<this.items.length)this.next=new Int32Array(this.items.length*2)
 }
 separate(step){
  const {first,next,cols,rows,items}=this;
  first.fill(-1,0,cols*rows);
  for(let n=0;n<items.length;n++){
   const p=items[n],id=clamp(Math.floor(p.x/step)+3,1,cols-2)+cols*clamp(Math.floor(p.y/step)+3,1,rows-2);
   for(let row=id-cols;row<=id+cols;row+=cols){
    for(let i=row-1;i<=row+1;i++){
     // Paused brush strokes may leave thousands of coincident grains.
     let budget=32;
     for(let j=first[i];j>=0&&budget-- > 0;j=next[j]){
      const q=items[j];
      const dx=q.x-p.x,dy=q.y-p.y,r=p.r+q.r;
      const d2=dx*dx+dy*dy;
      if(d2>=r*r){
       if(p.kind==='sand'&&q.kind==='sand'&&p.wetUntil>this.time&&q.wetUntil>this.time&&d2<r*r*1.35){
        const pull=(1-r/Math.sqrt(d2))*.26;
        p.vx+=dx*pull;p.vy+=dy*pull;q.vx-=dx*pull;q.vy-=dy*pull
       }
       continue
      }
      const d=Math.sqrt(d2),nx=d?dx/d:1,ny=d?dy/d:0;
      const offset=(r-d)*.48;
      p.x-=nx*offset;p.y-=ny*offset;q.x+=nx*offset;q.y+=ny*offset;
      const vx=q.vx-p.vx,vy=q.vy-p.vy;
      const normal=Math.min(0,nx*vx+ny*vy)*.52;
      const friction=(ny*vx-nx*vy)*.18;
      const ix=normal*nx+friction*ny,iy=normal*ny-friction*nx;
      p.vx+=ix;p.vy+=iy;q.vx-=ix;q.vy-=iy
     }
    }
   }
   next[n]=first[id];first[id]=n
  }
 }
 // Resolve dense piles from the supporting surface upwards. Counting sort
 // by depth lets the next grain rest on the one already resolved below it.
 // Coordinates remain continuous. Only support lookups use discrete lanes.
 pile(sim){
  const {w,h,size,engine}=sim,{x:gx,y:gy}=engine.gravity;
  const side=Math.abs(gx)>Math.abs(gy),sign=(side?gx:gy)<0?-1:1;
  const depth=side?w:h,width=side?h:w,cell=size*.098;
  const cols=Math.max(1,Math.floor(width/cell)),pitch=width/cols;
  const rows=Math.ceil(depth/(cell*.45))+2;
  if(!this.lanes||this.lanes.length<cols)this.lanes=new Int32Array(cols*2);
  if(!this.heights||this.heights.length<cols)this.heights=new Float32Array(cols*2);
  if(!this.order||this.order.length<rows)this.order=new Int32Array(rows*2);
  const {lanes,order,next,items,heights}=this;heights.fill(0,0,cols);
  lanes.fill(-1,0,cols);order.fill(-1,0,rows);
  for(let i=0;i<items.length;i++){
   const p=items[i],z=side?p.x:p.y;
   if(p.rest){
    const c=clamp(Math.floor((side?p.y:p.x)/pitch),0,cols-1);
    heights[c]=Math.max(heights[c],sign>0?depth-z:z)
   }
   const row=clamp(Math.floor((sign>0?depth-z:z)/(cell*.45)),0,rows-1);
   next[i]=order[row];order[row]=i
  }
  for(let row=0;row<rows;row++)for(let i=order[row];i>=0;i=next[i]){
   const p=items[i],r=p.r;
   let u=side?p.y:p.x,z=side?p.x:p.y,du=side?p.vy:p.vx,dz=sign*(side?p.vx:p.vy);
   z=Math.max(r,sign>0?depth-z:z);
   let col=clamp(Math.floor(u/pitch),0,cols-1);
   const below=lanes[col],q=items[below];
   const wet=p.kind==='sand'&&p.wetUntil>sim.t;
   p.rest=p.support;p.support=false;
   if(q){
    const qz=side?q.x:q.y,base=sign>0?depth-qz:qz;
    const floor=base+(r+q.r)*.94;
    if(z<floor){
     // Slide towards an open flank. Damp wet sand instead of letting it
     // roll down the sides like dry grains.
     let free=0,best=base-cell*1.05;
     if(!wet){
      const first=(i&1)?1:-1;
      for(let k=0;k<2;k++){
       const d=k?-first:first;
       if(col+d<0||col+d>=cols)continue;
       const n=items[lanes[col+d]];
       const nz=n?(side?n.x:n.y):0;
       const level=n?(sign>0?depth-nz:nz):0;
       if(level<best){best=level;free=d}
      }
     }
     if(free){
      // Slip one lane at a time, never push a whole column upwards.
      col+=free;
      u=(col+.5+(p.shade-1.5)*.064)*pitch;
      du=free*Math.min(cell*.65,(base-best)*.12);
      dz=Math.min(dz,cell*.45)
     }else{
      const pressed=floor-z;
      z=Math.min(floor,z+cell*(q.rest ? .46 : .04));
      p.rest=p.rest||q.rest;
      du*=wet ? .22 : .64;
      u+=((col+.5+(p.shade-1.5)*.064)*pitch-u)*.13;
      dz=Math.min(dz,sign*(side?q.vx:q.vy));
      if(pressed>cell*.7&&!wet){
       const left=heights[col-1]??Infinity,right=heights[col+1]??Infinity;
       const dir=left===right?((i&1)?1:-1):left<right?-1:1;
       du=dir*Math.min(cell,Math.abs(du)+cell*.42)
      }
     }
    }else if(wet&&q.kind==='sand'&&q.wetUntil>sim.t&&z-floor<cell*.28){
     dz+=(z-floor)*.22
    }
   }else if(z<=r){p.rest=true;dz=Math.min(0,dz);du*=.7}
   lanes[col]=i;
   if(sign>0)z=depth-z;
   if(side){p.x=z;p.y=u;p.vx=sign*dz;p.vy=du}
   else{p.x=u;p.y=z;p.vx=du;p.vy=sign*dz}
  }
 }
 step(sim){
  if(!this.items.length)return;
  const {size:s,w,h,bodies,water,t}=sim,g=sim.engine.gravity;
  // Bucket the heat sources, drops and obstacles once for both substeps.
  this.prepare(w,h,s*.14);
  const bins=this.bins;bins.clear();
  function index(obj,x0,y0,x1,y1){
   for(let j=Math.floor(y0/s);j<=Math.floor(y1/s);j++){
    for(let i=Math.floor(x0/s);i<=Math.floor(x1/s);i++){
     const id=i+stride*j;
     if(!bins.has(id))bins.set(id,[]);
     bins.get(id).push(obj)
    }
   }
  }
  const pad=s*.065;
  for(const b of bodies){
   if(b.isSensor)continue;
   const {min,max}=b.bounds;
   index(b,min.x-pad,min.y-pad,max.x+pad,max.y+pad)
  }
  for(const f of sim.particles)if(f.type==='flame'||f.lastHeat===t){
   const r=f.r+pad;index(f,f.x-r,f.y-r,f.x+r,f.y+r)
  }
  const magnets=bodies.filter(b=>b.art.active!==false&&b.art.targets?.has('powder'));
  const obstacles=bins.size>0,liquids=water.drops.length>0;
  for(let k=0;k<2;k++){
   for(const p of this.items){
    if(magnets.length&&p.kind==='powder')for(const m of magnets){
     const x=m.position.x-p.x,y=m.position.y-p.y,d=Math.hypot(x,y);
     if(d>s*.5&&d<s*m.art.radius){
      const pull=s*.011*(1-d/(s*m.art.radius))/d;
      p.vx+=x*pull;p.vy+=y*pull
     }
    }
    const drag=p.kind==='ash'?.974:p.kind==='snow'?.944:p.kind==='sand'&&p.wetUntil>t?.72:.995;
    p.vx=clamp(p.vx*drag+.139*g.x,-.19*s,.19*s);
    p.vy=clamp(p.vy*drag+.139*g.y,-.19*s,.19*s);
    p.x+=p.vx*.5;p.y+=p.vy*.5
   }
   this.time=t;
   if(this.items.length>=320&&(g.x||g.y))this.pile(sim);else this.separate(s*.14);
   for(const p of this.items){
    const near=obstacles&&bins.get(key(p.x,p.y,s));
    if(near)for(const obj of near){
     if(obj.art){
      const {min,max}=obj.bounds,r=p.r;
      if(p.x<min.x-r||p.x>max.x+r||p.y<min.y-r||p.y>max.y+r)continue;
      const x=p.x,y=p.y;
      if(water.collide(p,obj,p.r,sim,true)){
       if((p.x-x)*g.x+(p.y-y)*g.y<0)p.support=true;
       if(obj.label==='iron'&&obj.art.heat>.75)p.hot=true;
       if(p.kind==='snow'&&obj.speed>s*.03)p.compact=true
      }
     }else if((p.x-obj.x)**2+(p.y-obj.y)**2<(obj.r+p.r)**2)p.hot=true
    }
    if(liquids)water.nearby(p.x,p.y,p.r+s*.08,obj=>{
     const d2=(p.x-obj.x)**2+(p.y-obj.y)**2;
     if(obj.fluid==='acid'){
      if(!p.spent&&d2<(p.r+s*.08)**2){p.spent=obj.absorbed=true;return true}
     }else if(!obj.fluid&&d2<(s*.068+p.r)**2){
      if(p.kind==='ash'&&p.wetUntil<=t)obj.absorbed=true;
      p.wetUntil=t+3;p.fuse=Infinity;p.houston=false
     }
    });
    const r=p.r;
    if(p.x<r||p.x>w-r){p.x=clamp(p.x,r,w-r);p.vy*=1-Math.min(.25,Math.abs(p.vx)*1.6);p.vx=0}
    if(p.y<r||p.y>h-r){p.y=clamp(p.y,r,h-r);p.vx*=1-Math.min(.25,Math.abs(p.vy)*1.6);p.vy=0}
   }
  }
  if(water.drops.some(d=>d.absorbed))water.drops=water.drops.filter(d=>!d.absorbed);
  let spent=this.items.some(p=>p.spent);
  for(const p of this.items){
   if(p.spent)continue;
   const wet=p.wetUntil>t;
   p.heat=clamp(p.heat+(p.hot ? (wet ? .008 : .016) : wet ? -.012 : -.0035),0,1);
   p.hot=false;
   if(p.kind!=='powder')continue;
   if(p.heat>=.10&&!wet)p.fuse=Math.min(p.fuse,.115);
   if((p.fuse-=1/60)>0)continue;
   // A compact pile flashes together. Neighbouring piles ignite in sequence.
   spent=true;
   let fromBomb=false;
   this.chain??=this.neighbourhood(sim);
   this.chain(p.x,p.y,s*.74,q=>{
    if(q.kind!=='powder'||q.wetUntil>t)return;
    q.spent=true;fromBomb=fromBomb||q.houston
   });
   if(fromBomb)sim.awardHouston();
   sim.blast(p.x,p.y,true,false)
  }
  this.chain=null;
  if(spent)this.items=this.items.filter(p=>!p.spent);
 }
}
if(typeof module!=='undefined')module.exports=Grains;else root.Grains=Grains
})(globalThis);
