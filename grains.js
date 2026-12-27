'use strict';
// Dry grains have persistent contacts and friction, unlike the water surface.
// Positions and velocities share the sandbox coordinates and fixed tick.
(function(root){
const clamp=(v,l,h)=>Math.max(l,Math.min(v,h));
const {Body}=typeof require==='function'?require('./vendor/matter.min.js'):root.Matter;
const dampTime=120;
const softness={sand:1,powder:1.13,snow:1.32,ash:1.48};
// Relative shear resistance: loose grains flow, damp sand holds a face.
// Select a different repose threshold and sliding friction per material.
const repose={sand:.72,powder:.54,snow:1.13,ash:.75};
const grip={sand:.46,powder:.32,snow:.58,ash:.28};
const damp=(p,t)=>p.kind==='sand'&&p.wetUntil>t;
const stride=65536;
const key=(x,y,s)=>Math.floor(x/s)+stride*Math.floor(y/s);
// Sweep a grain centre through the expanded convex faces ahead of a plow.
// Do this only for displaced grains near another solid, not for the bed.
function clearance(p,dx,dy,barriers){
 let limit=1;
 for(const b of barriers){
  const {min,max}=b.bounds,r=p.r;
  if(p.x+Math.max(0,dx)<min.x-r||p.x+Math.min(0,dx)>max.x+r||
     p.y+Math.max(0,dy)<min.y-r||p.y+Math.min(0,dy)>max.y+r)continue;
  for(let i=b.parts.length>1?1:0;i<b.parts.length;i++){
   const vs=b.parts[i].vertices;
   let enter=-Infinity,exit=limit,closest=-Infinity,approach=false;
   let a=vs[vs.length-1];
   for(const v of vs){
    const nx=v.y-a.y,ny=a.x-v.x,len=Math.sqrt(nx*nx+ny*ny),d=nx*(p.x-a.x)+ny*(p.y-a.y)-r*len;
    const speed=nx*dx+ny*dy;
    if(d>closest*len){closest=d/len;approach=speed<0}
    if(speed<0)enter=Math.max(enter,-d/speed);
    else if(speed>0)exit=Math.min(exit,-d/speed);
    else if(d>=0){exit=-Infinity;break}
    if(exit<=enter)break;
    a=v
   }
   if(enter<exit&&exit>0&&(enter>=0||approach))limit=Math.max(0,enter)
  }
 }
 return limit
}
class Grains{
 constructor(){
  this.idle=false;this.items=[];this.first=new Int32Array(0);this.next=new Int32Array(0);
  this.bins=new Map();this.lastPress=new WeakMap();this.tracks=new WeakMap()
 }
 clear(){this.patch=null;this.idle=false;this.obstacles?.clear();this.calm=0;this.list=null;this.items.length=0;this.bins.clear();this.tracks=new WeakMap()}
 // A rapid stroke or an explosion can squeeze many layers into a single
 // row. Pool simultaneous hits (including powder chains) in one short-lived
 // patch. No pressure grid is updated for a resting bed or a slow scoop.
 impact(sim,x,y,rx,ry,power,blast=0){
  const s=sim.size;
  if(!this.patch?.power||this.patch.list!==this.items)
   this.patch={list:this.items,left:sim.w,top:sim.h,right:0,bottom:0,hits:[],pushed:new Set(),power:0};
  const a=this.patch;
  a.left=Math.min(a.left,x-rx);a.right=Math.max(a.right,x+rx);
  a.top=Math.min(a.top,y-ry);a.bottom=Math.max(a.bottom,y+ry);
  a.life=6;a.power=Math.max(a.power,power);
  if(blast)a.hits.push({x,y,r:Math.min(blast*.32,s*1.35)});
  this.idle=false
 }
 relieve(sim){
  const {size:s,w,h,t}=sim,a=this.patch;
  if(a.list!==this.items){this.patch=null;return}
  // Align cells with both edges of the tank. Leave a closed ghost border.
  // About three grain diameters per cell, capped for large group drags.
  const cell=Math.max(s*.3,(a.right-a.left)/64,(a.bottom-a.top)/64);
  const sx=w/Math.max(1,Math.round(w/cell)),sy=h/Math.max(1,Math.round(h/cell));
  const l=Math.max(0,Math.floor(a.left/sx)),r=Math.min(Math.round(w/sx),Math.ceil(a.right/sx));
  const u=Math.max(0,Math.floor(a.top/sy)),d=Math.min(Math.round(h/sy),Math.ceil(a.bottom/sy));
  const W=r-l+2,H=d-u+2,n=W*H;
  if(!this.field||this.field.fill.length<n){
   this.field={fill:new Float32Array(n*2),pressure:new Float32Array(n*2),rhs:new Float32Array(n*2),
    east:new Uint8Array(n*2),south:new Uint8Array(n*2),near:[]}
  }
  const {fill,pressure,rhs,east,south,near}=this.field;
  const x0=l*sx,y0=u*sy,x1=r*sx,y1=d*sy,unit=(s*.098)**2/(sx*sy);
  near.length=0;
  for(const p of this.items){
   if(p.spent||p.x<x0||p.y<y0||p.x>=x1||p.y>=y1)continue;
   near.push(p)
  }
  if(!near.length){this.patch=null;return}
  const solids=sim.bodies.filter(b=>!b.isSensor&&!b.pocket&&b.bounds.max.x>=x0&&b.bounds.min.x<=x1&&
   b.bounds.max.y>=y0&&b.bounds.min.y<=y1);
  // Close faces across thin, slanted and compound obstacles, even when
  // neither cell centre lies inside a solid.
  east.fill(0,0,n);south.fill(0,0,n);
  for(let k=W+1;k<n-W;k+=W){
   east.fill(1,k,k+W-3);
   if(k<n-2*W)south.fill(1,k,k+W-2)
  }
  const probe={x:0,y:0,r:s*.016};
  for(const body of solids){
   const {min,max}=body.bounds,one=[body];
   const i0=Math.max(1,Math.floor((min.x-x0)/sx)),i1=Math.min(W-2,Math.ceil((max.x-x0)/sx)+1);
   const j0=Math.max(1,Math.floor((min.y-y0)/sy)),j1=Math.min(H-2,Math.ceil((max.y-y0)/sy)+1);
   for(let j=j0;j<=j1;j++){
    probe.y=y0+(j-.5)*sy;
    for(let i=i0;i<=i1;i++){
     const k=j*W+i;probe.x=x0+(i-.5)*sx;
     if(east[k]&&clearance(probe,sx,0,one)<1)east[k]=0;
     if(south[k]&&clearance(probe,0,sy,one)<1)south[k]=0
    }
   }
  }
  // An extreme one-frame sweep can stack dozens of grains in a line.
  // Reuse the same solid mask and spend at most three of the six correction
  // passes now. Only the first pass may change momentum.
  for(let attempt=0;attempt<3;attempt++){
   // Loose cells absorb excess volume. Packed cells transmit it without
   // drawing grains back once the load is gone. Allow for packing noise.
   fill.fill(0,0,n);
   for(const p of near){
    const k=1+Math.floor((p.x-x0)/sx)+W*(1+Math.floor((p.y-y0)/sy));
    fill[k]+=unit*(p.kind==='ash'?.78:1)
   }
   pressure.fill(0,0,n);
   rhs.fill(0,0,n);
   for(const p of a.pushed){
    if(p.spent||p.x<x0||p.y<y0||p.x>=x1||p.y>=y1)continue;
    const k=1+Math.floor((p.x-x0)/sx)+W*(1+Math.floor((p.y-y0)/sy));
    rhs[k]+=unit
   }
   let peak=0;
   for(let k=W;k<n-W;k++){
    rhs[k]=Math.min(rhs[k],Math.max(0,fill[k]-1.14))+Math.min(-.008,fill[k]-.79);
    peak=Math.max(peak,rhs[k])
   }
   if(!a.hits.length&&!peak){this.patch=null;break}
   for(const {x,y,r} of a.hits){
    for(let j=Math.max(1,Math.floor((y-y0-r)/sy)+1);j<=Math.min(H-2,Math.ceil((y-y0+r)/sy));j++){
     for(let i=Math.max(1,Math.floor((x-x0-r)/sx)+1);i<=Math.min(W-2,Math.ceil((x-x0+r)/sx));i++){
      const dist=((x0+(i-.5)*sx-x)**2+(y0+(j-.5)*sy-y)**2)/(r*r);
      if(dist<1)rhs[j*W+i]=Math.min(4,rhs[j*W+i]+1.16*(1-dist))
     }
    }
   }
   // Projected Gauss-Seidel. Pressure is compressive only. Alternate sweep
   // direction so mirror-image impacts favour opposite escape routes.
   for(let pass=0;pass<20;pass++){
    const dir=pass%2?-1:1;
    for(let k=dir>0?W+1:n-W-2;k>W&&k<n-W-1;k+=dir){
     const L=east[k-1],R=east[k],T=south[k-W],B=south[k],count=L+R+T+B;
     if(!count)continue;
     const target=(rhs[k]+L*pressure[k-1]+R*pressure[k+1]+T*pressure[k-W]+B*pressure[k+W])/count;
     pressure[k]=Math.max(0,pressure[k]+1.58*(target-pressure[k]))
    }
   }
   // Apply the volume correction separately from the kick. Never convert
   // positional overlap into stored velocity (the rubber-band effect).
   for(const p of near){
    const x=(p.x-x0)/sx,y=(p.y-y0)/sy,i=Math.floor(x),j=Math.floor(y),k=i+1+(j+1)*W;
    const P=pressure[k],fx=x-i,fy=y-j;
    const vx=(1-fx)*east[k-1]*(pressure[k-1]-P)+fx*east[k]*(P-pressure[k+1]);
    const vy=(1-fy)*south[k-W]*(pressure[k-W]-P)+fy*south[k]*(P-pressure[k+W]);
    const m=Math.sqrt(vx*vx+vy*vy);
    if(m<.022)continue;
    const mobility=damp(p,t)?.46:1;
    const step=mobility*Math.min(.76,.64/m);
    const dx=vx*step*sx,dy=vy*step*sy;
    const safe=solids.length?clearance(p,dx,dy,solids):1;
    p.x=clamp(p.x+dx*safe,p.r,w-p.r);p.y=clamp(p.y+dy*safe,p.r,h-p.r);
    if(a.power){
     const mix=Math.min(1,m*2)*a.power*mobility;
     const speed=Math.min(.164,m*.145)*s*mobility*a.power/m;
     p.vx=p.vx*(1-mix)+vx*speed;
     p.vy=p.vy*(1-mix)+vy*speed
    }
    p.rest=false;p.slip=0;p.support=0
   }
   a.hits.length=0;a.power=0;
   if(!a.pushed.size||!--a.life){this.patch=null;break}
   if(peak<=3)break
  }
  near.length=0
 }
 // Sweep the leading faces through the whole pointer path, even if a quick
 // drag crosses the heap between two grain updates. Keep the same grains.
 plow(sim,b,dx,dy,sweepOnly=false){
  const length=Math.hypot(dx,dy),s=sim.size;
  if(!length||b.isSensor||!this.items.length)return;
  const {x:gx,y:gy}=sim.engine.gravity,g=Math.hypot(gx,gy);
  const ax=dx/length,ay=dy/length;
  const across=g&&Math.abs(ax*gy-ay*gx)>=.45*g;
  const {min,max}=b.bounds,pad=s*.06;
  const left=min.x-Math.max(0,dx)-pad,right=max.x-Math.min(0,dx)+pad;
  const top=min.y-Math.max(0,dy)-pad,base=max.y-Math.min(0,dy)+pad;
  const push=Math.min(s*.077,length*.72);
  const barriers=sim.bodies.filter(o=>o!==b&&!o.pocket&&!o.isSensor&&
   o.bounds.max.x>=left-3.3*s&&o.bounds.min.x<=right+3.3*s&&o.bounds.max.y>=top-3.3*s&&o.bounds.min.y<=base+3.3*s);
  let touched=false;
  const pushed=!sweepOnly&&length>s*.14?[]:null;
  for(const p of this.items){
   if(p.x<left||p.x>right||p.y<top||p.y>base)continue;
   // Intersect a ray parallel to the drag with each convex part.
   let reach=0;
   for(let j=b.parts.length>1?1:0;j<b.parts.length;j++){
    const vs=b.parts[j].vertices;
    let a=vs[vs.length-1],d=(a.y-p.y)*ax-(a.x-p.x)*ay,front=-Infinity;
    for(const e of vs){
     const h=(e.y-p.y)*ax-(e.x-p.x)*ay;
     if((h<0)!==(d<0)){
      const t=d/(d-h);
      front=Math.max(front,(a.x-p.x+t*(e.x-a.x))*ax+(a.y-p.y+t*(e.y-a.y))*ay)
     }
     d=h;a=e
    }
    if(front<=length+p.r)reach=Math.max(reach,front+p.r)
   }
   if(!reach)continue;
   touched=true;
   if(pushed)pushed.push(p);
   const travel=barriers.length?clearance(p,ax*reach,ay*reach,barriers):1;
   const x=p.x+ax*reach,y=p.y+ay*reach;
   // At the end of a stroke the front may meet a plate or the edge
   // of the field. Let compressed grains escape along either shoulder.
   if(travel<1||x<p.r||x>sim.w-p.r||y<p.r||y>sim.h-p.r){
    const vertical=Math.abs(ay)>Math.abs(ax),u=vertical?'x':'y',v=vertical?'y':'x';
    const width=vertical?sim.w:sim.h;
    const low=min[u]-p.r,high=max[u]+p.r;
    const dir=low>=p.r&&(high>width-p.r||p[u]-low<high-p[u])?-1:1;
    const dest=clamp(dir<0?low:high,p.r,width-p.r),offset=dest-p[u];
    const along=vertical?ay:ax;
    const escape=vertical?clearance(p,offset,0,barriers):clearance(p,0,offset,barriers);
    p[u]+=offset*escape;
    p[v]=clamp(p[v]+along*reach*travel*.66,p.r,(vertical?sim.h:sim.w)-p.r);
    p[vertical?'vx':'vy']=dir*push;
    p[vertical?'vy':'vx']=0;
    p.rest=false;p.support=0;
    continue
   }
   p.x=x;p.y=y;
   if(sweepOnly){
    // Leave room between grains swept up at different times in one drag.
    const tangent=ay*(x-b.position.x)-ax*(y-b.position.y);
    const dir=Math.sign(tangent)||((p.shade&1)?1:-1);
    const slide=dir*Math.min(reach*.36,s*.4);
    const room=clearance(p,ay*slide,-ax*slide,barriers);
    p.x=clamp(x+ay*slide*room,p.r,sim.w-p.r);p.y=clamp(y-ax*slide*room,p.r,sim.h-p.r);
    p.vx+=ay*dir*push*.45;p.vy-=ax*dir*push*.45
   }
   const kick=Math.max(0,(damp(p,sim.t)?.62:1)*push-(p.vx*ax+p.vy*ay));
   const rise=g&&across?kick*.045/g:0;
   p.vx+=ax*kick-gx*rise;p.vy+=ay*kick-gy*rise;
   if(sweepOnly)this.launch(sim,p,dx,dy);
   p.rest=false;p.support=0
  }
  if(!touched||sweepOnly)return;
  if(pushed){
   this.impact(sim,b.position.x,b.position.y,(max.x-min.x)*.5+s*3.2,(max.y-min.y)*.5+s*3.2,
    // A lateral scoop should still build a berm ahead of the blade.
    Math.min(across?.34:.88,length/(s*.55)))
   for(const p of pushed)this.patch.pushed.add(p)
  }
  if(!across)return;
  // Pass pressure along short rows ahead of the blade. Slight compression
  // lets excess sand rise into a berm instead of translating the whole bed.
  const side=Math.abs(gx)>Math.abs(gy),u=side?'y':'x',v=side?'x':'y';
  const dir=Math.sign(side?dy:dx),edge=dir>0?max[u]:min[u];
  const rows=[],pitch=s*.097;
  for(const p of this.items){
   if(p[v]<min[v]||p[v]>max[v])continue;
   const d=(p[u]-edge)*dir;
   if(d< -pitch||d>s*3)continue;
   const j=Math.floor((p[v]-min[v])/pitch);
   (rows[j]??=[]).push(p)
  }
  for(const row of rows){
   if(!row)continue;
   row.sort((a,b)=>dir*(a[u]-b[u]));
   let limit=0;
   for(const p of row){
    const d=(p[u]-edge)*dir;
    if(d>limit+pitch*1.6)break;
    let shift=clamp(limit+p.r-d,0,pitch*1.5);
    if(shift&&barriers.length)shift*=clearance(p,side?0:dir*shift,side?dir*shift:0,barriers);
    if(shift>0){
     p.rest=false;p[u]+=dir*shift;
     const rise=Math.min(shift*.03,pitch*.035);
     p[side?'vx':'vy']-=Math.sign(side?gx:gy)*rise;
     p[side?'vy':'vx']+=dir*Math.min(push*.28,shift*.23)
    }
    limit=d+shift+p.r*.74
   }
  }
 }
 put(sim,kind,x,y,vx=0,vy=0){
  const r=sim.size*(kind==='ash'?.039:.053)*(.87+Math.random()*.24);
  const p={kind,r,x:clamp(x,r,sim.w-r),y:clamp(y,r,sim.h-r),vx,vy,
   shade:Math.floor(Math.random()*4),wetUntil:0,fuse:Infinity,hot:false,spent:false,houston:false,compact:false,heat:0,rest:false,support:0,slip:0};
  this.idle=false;this.items.push(p);return p
 }
 pour(sim,x,y,count=15,kind='powder',wet=false){
  const s=sim.size,cols=Math.min(5,count);
  let first;
  for(let i=0;i<count;i++){
   const u=i%cols-(cols-1)/2,v=Math.floor(i/cols)-(Math.ceil(count/cols)-1)/2;
   const p=this.put(sim,kind,x+(u+Math.random()*.18)*s*.112,
    y+(v+Math.random()*.18)*s*.112,u*s*.0012,0);
   if(wet&&kind==='sand')p.wetUntil=sim.t+dampTime;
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
   this.put(sim,'ash',b.position.x+x,b.position.y+y,b.velocity.x*.6+x*.035,b.velocity.y*.6+y*.035).coalAsh=b.label==='coal'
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
  let hit=false;
  const ignite=(p,dx,dy,d2)=>{
   const d=Math.sqrt(d2);
   if(p.kind==='powder'&&p.wetUntil<=sim.t){
    const delay=.044+.049*d/s;
    if(p.fuse>delay){p.fuse=delay;p.houston=airborne}
   }else{
    hit=true;
    const k=(1-d/reach)*s*.18/(d||1);
    p.vx+=dx*k;p.vy+=dy*k
   }
  };
  if(this.chain)this.chain(x,y,reach,ignite);
  else for(const p of this.items){
   const dx=p.x-x,dy=p.y-y,d2=dx*dx+dy*dy;
   if(d2<=reach*reach&&!p.spent)ignite(p,dx,dy,d2)
  }
  if(hit)this.impact(sim,x,y,reach+s,reach+s,1,reach)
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
      const limit=(offset-normal)*(grip[p.kind]+grip[q.kind])*.5;
      const friction=clamp((ny*vx-nx*vy)*.5,-limit,limit);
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
   const wet=damp(p,sim.t),backed=!!p.support;
   const base=q?(sign>0?depth-(side?q.x:q.y):(side?q.x:q.y)):0;
   const floor=q?base+(r+q.r)*(p.kind==='ash'?1:.94):r;
   // Revalidate the support chain from the bottom up. Lose a support,
   // turn gravity or apply an impulse and the affected grains wake up.
   p.rest=false;
   if(q&&Math.abs(z-floor)<cell*.19&&p.kind==='sand'&&q.kind==='sand'&&(wet||q.wetUntil>sim.t)){
    p.wetUntil=Math.max(p.wetUntil,q.wetUntil-12);
    q.wetUntil=Math.max(q.wetUntil,p.wetUntil-12)
   }
   if(backed&&Math.abs(dz)<cell*.27){
    p.rest=true;du*=.55;dz=0
   }else if((!q||q.rest)&&z<=floor+cell*.04&&dz>=-cell*.05){
    // A lateral transfer is possible only if there is at least one layer
    // of free space. Resolve it once, recording the new lane immediately.
    const slope=repose[p.kind];
    let drop=0,level=floor-cell*slope;
    if(q&&(!wet||floor>depth-cell||floor-z>cell*2)&&base>cell){
     for(let k=0;k<2;k++){
      const d=(i+k)&1?1:-1;
      if(col+d<0||col+d>=cols)continue;
      const n=items[lanes[col+d]];
      const height=n?(sign>0?depth-(side?n.x:n.y):(side?n.x:n.y)):0;
      if(height>=level||height>=base+cell*.04)continue;
      const excess=floor-z;
      if(excess>cell*.94||heights[col+d]<level){level=height;drop=d}
     }
    }
    // Hysteresis prevents immediate reversals between neighbouring lanes.
    if(drop&&p.slip*drop<0)drop=0;
    p.slip=drop?drop*5:p.slip-Math.sign(p.slip);
    if(drop){
     // Cross the shared edge by a fraction of a diameter. Keep
     // lateral momentum instead of centering every grain in a slot.
     col+=drop;u=(col+.5-drop*(.24+p.shade*.025))*pitch;
     du=drop*cell*.22;dz=Math.max(dz,cell*.4)
    }else{
     const excess=floor-z;
     z=Math.min(floor,z+cell);
     const pressure=Math.max(0,dz)+Math.max(0,excess)*.25;
     const shear=wet?.91:grip[p.kind];
     du-=clamp(du,-pressure*shear,pressure*shear);
     du*=wet?.06:.63;
     if(excess>cell*.94&&(!wet||excess>cell*2)&&!this.settling){
      const left=heights[col-1]??Infinity,right=heights[col+1]??Infinity;
      du=(left===right?((i&1)?1:-1):left<right?-1:1)*cell*.5
     }
     p.rest=true;dz=0
    }
   }else if(q&&z<floor){
    const motion=sign*(side?q.vx:q.vy);
    if(dz>motion)dz=motion+(dz-motion)*.1;
    z+=Math.min(floor-z,cell*.04)
   }else if(q&&wet&&q.kind==='sand'&&q.wetUntil>sim.t&&z-floor<cell*.28){
    dz+=(z-floor)*.22
   }
   // Cross-lane position constraints. The last grain on each side
   // already has its vertical support. Project the pair apart only
   // across gravity so that a resting contact cannot pump a pile up.
   // No all-pairs pass, extra grid or per-grain neighbour allocations.
   for(let dir=-1;dir<=1;dir+=2){
    const c=col+dir;
    if(c<0||c>=cols||lanes[c]<0)continue;
    const n=items[lanes[c]],span=(r+n.r)*.94;
    const gap=z-(sign>0?depth-(side?n.x:n.y):(side?n.x:n.y));
    if(Math.abs(gap)>=span)continue;
    const nu=side?n.y:n.x,dist=dir*(nu-u);
    if(dist>=span||dist*dist+gap*gap>=span*span)continue;
    const overlap=Math.sqrt(span*span-gap*gap)-dist;
    const edge=(col+(dir>0?1:0))*pitch;
    const adjust=overlap*.34;
    u-=dir*Math.min(adjust,Math.max(0,pitch*.90-dir*(edge-u)));
    const shift=dir*Math.min(adjust,Math.max(0,pitch*.90-dir*(nu-edge)));
    if(side)n.y+=shift;else n.x+=shift;
    // Transfer closing speed but bound sliding friction by compression.
    const vn=side?n.vy:n.vx,closing=dir*(du-vn);
    if(closing>0&&!p.rest&&!n.rest){
     const push=dir*closing*.46;
     du-=push;
     if(side)n.vy+=push;else n.vx+=push;
     if(Math.abs(push)>.05*cell)n.rest=false
    }
    if(!p.rest&&!n.rest&&Math.abs(gap)<span*.65){
     const shear=(overlap+Math.max(0,closing))*(wet?.78:grip[p.kind]);
     const drag=clamp((dz-sign*(side?n.vx:n.vy))*.5,-shear,shear);
     dz-=drag;
     if(side)n.vx+=sign*drag;else n.vy+=sign*drag
    }
   }
   if(p.rest&&Math.abs(du)<cell*.05){du=dz=0}
   lanes[col]=i;
   if(sign>0)z=depth-z;
   if(side){p.x=z;p.y=u;p.vx=sign*dz;p.vy=du}
   else{p.x=u;p.y=z;p.vx=du;p.vy=sign*dz}
  }
 }
 // One local patch of ice per impact, including contacts in free fall.
 press(sim,b,p,speed){
  if(p.kind!=='snow'||speed<=sim.size*.16||sim.t-(this.lastPress.get(b)??-1)<.35)return;
  p.compact=true;this.lastPress.set(b,sim.t)
 }
 // Resolve the load before solid contacts displace the grains. Only connected
 // layers transmit pressure. A changed shelf invalidates the load path above.
 support(sim,projectContacts=false){
  const {w,h,size:s,bodies,engine}=sim,{x:gx,y:gy}=engine.gravity;
  if(!(gx||gy)||!bodies.length||this.items.length<3)return;
  const side=Math.abs(gx)>Math.abs(gy),sign=(side?gx:gy)<0?-1:1;
  const u=side?'y':'x',v=side?'x':'y',depth=side?w:h,width=side?h:w;
  const cols=Math.max(1,Math.floor(width/(s*.098))),pitch=width/cols;
  const rows=Math.ceil(depth/(pitch*.45))+2,base=sign>0?depth:0;
  if(!this.bed||this.bed.length<cols){
   this.bed=new Float32Array(cols*2);
   this.bottom=new Float32Array(cols*2);
   this.surface=new Int32Array(cols*2)
   this.contacts=new Int32Array(cols*2)
  }
  if(!this.order||this.order.length<rows)this.order=new Int32Array(rows*2);
  if(!this.foundation||this.foundation.length<this.items.length){
   this.foundation=new Int32Array(this.items.length*2);
   this.baseHeight=new Float32Array(this.items.length*2)
  }
  const {items,order,bed,bottom,surface,foundation,baseHeight,contacts}=this;
  const layers=projectContacts&&this.core?.loadLayers(this,cols,rows);
  const next=layers?layers.next:this.next;
  const start=layers?layers.start(this,cols,rows,pitch,base,sign,side):0;
  if(!start){bed.fill(0,0,cols);surface.fill(-1,0,cols)}
  order.fill(-1,start,rows);
  if(start<rows)for(let i=0;i<items.length;i++){
   let row;
   if(layers){
    row=layers.row[i];
    if(row<start||row===rows)continue
   }else{
    const p=items[i],z=base-sign*p[v];
    if(Math.abs(side?p.vx:p.vy)>pitch*.7)continue;
    row=clamp(Math.floor(z/(pitch*.45)),0,rows-1)
   }
   next[i]=order[row];order[row]=i
  }
  for(let row=start;row<rows;row++){
   if(layers&&!(row&15))layers.remember(this,cols,row);
   for(let i=order[row],after;i>=0;i=after){
    after=next[i];
    const p=items[i],c=clamp(Math.floor((side?p.y:p.x)/pitch),0,cols-1),z=base-sign*(side?p.x:p.y);
    if(z+p.r<=bed[c])continue;
    const prev=surface[c];
    let supportIndex=prev;
    if(!p.support&&z-p.r>bed[c]+pitch*.48){
     if(projectContacts){
      // A gap in one column need not break the whole load path. Transfer
      // through a lower grain in contact, using the PBD contact tolerance.
      supportIndex=-1;
      let best=0;
      for(let k=c-1;k<=c+1;k+=2){
       if(k<0||k>=cols)continue;
       const j=surface[k];
       if(j<0)continue;
       const q=items[j],dx=side?p.y-q.y:p.x-q.x,down=sign*(side?q.x-p.x:q.y-p.y),span=p.r+q.r;
       if(down>span*.15&&down>best&&dx*dx+down*down<(span+this.pitch*.038)**2){
        supportIndex=j;best=down
       }
      }
      if(supportIndex<0)continue
     }else if(!c||c===cols-1||z-p.r>Math.min(bed[c-1],bed[c+1])+pitch*.36)continue
    }
    // Inherit the actual supporting plate and layer depth, even when
    // the contact came from the side. The query chain stays in column c
    // so grains resting on the body cannot hide the layer beneath it.
    baseHeight[i]=p.support?z-p.r:supportIndex<0?0:baseHeight[supportIndex];
    foundation[i]=p.support||(supportIndex<0?0:foundation[supportIndex]);
    next[i]=p.support||prev<0||foundation[i]!==foundation[prev]?prev:next[prev];
    bed[c]=z+p.r;surface[c]=i
   }
  }
  for(const b of bodies){
   if(projectContacts&&this.sleepers.has(b))continue;
   if(b.isStatic||b.isSensor||b.pocket||sim.grab?.parts.some(p=>p.b===b)||sim.lab.nails(b).length)continue;
   const lo=Math.max(0,Math.floor(b.bounds.min[u]/pitch)),hi=Math.min(cols-1,Math.floor(b.bounds.max[u]/pitch));
   if(hi<lo)continue;
   bottom.fill(Infinity,lo,hi+1);
   // Lower silhouette of the actual rotated convex parts in gravity coordinates.
   for(let j=b.parts.length>1?1:0;j<b.parts.length;j++){
    const vs=b.parts[j].vertices;
    let a=vs[vs.length-1];
    for(const e of vs){
     const du=e[u]-a[u];
     if(du){
      const start=Math.max(lo,Math.ceil(Math.min(a[u],e[u])/pitch-.5));
      const end=Math.min(hi,Math.floor(Math.max(a[u],e[u])/pitch-.5));
      for(let c=start;c<=end;c++){
       const t=((c+.5)*pitch-a[u])/du;
       bottom[c]=Math.min(bottom[c],base-sign*(a[v]+t*(e[v]-a[v])))
      }
     }
     a=e
    }
   }
   const speed=sign*b.velocity[v],sweep=Math.max(0,speed)+pitch*3;
   let restMin=Infinity,restMax=-Infinity;
   // Keep the two slow outer contacts even across sub-grain gaps from
   // rounding the footprint to columns. Only positive overlaps exert force.
   let left=-1,right=-1;
   const across=b.position[u];
   let contactMin=Infinity,contactMax=-Infinity;
   const center=base-sign*b.position[v];
   let load=0,moment=0,height=0,anchor=-1,hits=0,peak=0,layer=0,yieldSum=0;
   for(let c=lo;c<=hi;c++){
    let i=surface[c],overlap=bed[c]-bottom[c];
    while(i>=0&&(foundation[i]===b.id+1||overlap>sweep)){
     i=next[i];
     if(i>=0)overlap=base-sign*items[i][v]+items[i].r-bottom[c]
    }
    contacts[c]=i;
    if(projectContacts&&i>=0&&overlap>=-pitch*.24&&overlap<=pitch*2){
     const p=items[i];
     if(p.vx*p.vx+p.vy*p.vy<(pitch*.11)**2){
      if(p[u]<across&&(left<0||p[u]<items[left][u]))left=i;
      if(p[u]>across&&(right<0||p[u]>items[right][u]))right=i
     }
    }
    if(i<0||overlap<=0)continue;
    const grain=items[i];
    layer+=base-sign*grain[v]+grain.r-baseHeight[i];
    yieldSum+=damp(grain,sim.t) ? .22 : softness[grain.kind]??1;
    if(projectContacts){
     if(overlap>peak)anchor=i;
     height+=overlap*(center-bottom[c]);
     const x=grain[u];
     contactMin=Math.min(contactMin,x);contactMax=Math.max(contactMax,x);
     if(grain.rest&&speed<=pitch*.6){
      restMin=Math.min(restMin,x);restMax=Math.max(restMax,x)
     }
    }
    hits++;peak=Math.max(peak,overlap);load+=overlap;moment+=overlap*((c+.5)*pitch-b.position[u])
   }
   if(!hits)continue;
   const primitive=b.art.mesh?.primitive;
   const radius=projectContacts&&(b.circleRadius||((primitive==='ellipse'||primitive==='ring')&&
    b.art.width===b.art.height?b.art.width*b.art.s*.5:0));
   const coverage=Math.min(1,hits/Math.min(4,Math.max(1,(hi-lo+1)*.4)));
   let lift=(peak*.6+.4*load/hits)*coverage;
   if(radius&&this.rimContact(sim,b,u,v,sign,pitch,lo,hi,radius,lift,anchor,left,right))continue;
   if(projectContacts&&!radius&&this.faceContact(sim,b,u,v,sign,center,pitch,lo,hi,
      lift,anchor,left,right))continue;
   if(projectContacts&&(contactMin>across||contactMax<across)&&
      this.edgeContact(sim,b,u,v,sign,center,cols,pitch,
       {load,moment,height,hits,layer,min:contactMin,max:contactMax,anchor}))continue;
   if(speed<-.1*pitch)continue;
   // Resting grains straddling the centre can share the weight directly
   // below it. For impacts or one-sided support use the pressure centroid.
   if(restMin<b.position[u]&&b.position[u]<restMax)moment=0;
   // A landing has a finite compaction budget. Estimate pressure per
   // footprint width and add impact energy, without accumulating gravity
   // as a new impact on every resting frame.
   let track=this.tracks.get(b);
   if(!track||track.face||track.floor||track.rim||track.axis!==v||track.sign!==sign||sim.t-track.time>.18||
      Math.abs(track.x-across)>s*.55||center>track.start+s*.18){
    const footprint=Math.max(pitch,b.bounds.max[u]-b.bounds.min[u]-Math.abs(b.velocity[u]));
    const pressure=b.mass/(.001*s*footprint);
    const gravity=Math.hypot(gx,gy);
    const energy=Math.max(0,speed)**2/s;
    const compliance=yieldSum/hits;
    const depth=s*(1-Math.exp(-pressure*compliance*(.092*gravity+.063*energy)));
    const start=center+lift;
    const sink=Math.min(depth,s*.68,layer/hits*Math.min(.48,.46*compliance));
    track={axis:v,sign,start,x:across,target:start-sink};
    this.tracks.set(b,track)
   }
   const seated=track.time!==undefined&&center<=track.target;
   track.time=sim.t;
   const remaining=center+lift-track.target;
   if(remaining>0){
    const travel=Math.min(remaining,pitch*.88);
    lift-=travel;
    // Eject only grains displaced by the descending face. Lower layers
    // remain load-bearing even after a heavy impact.
    if(!projectContacts)for(let c=lo;c<=hi;c++){
     const p=items[contacts[c]];
     if(!p||base-sign*p[v]-bottom[c]<lift-p.r*.35)continue;
     const dir=p[u]<across?-1:1;
     const edge=dir<0?b.bounds.min[u]:b.bounds.max[u];
     const out=edge+dir*p.r*(2+p.shade);
     if(out<p.r||out>width-p.r)continue;
     // A concave body can enclose this grain. Never jump across its rim.
     if(!sim.barriers?.list.includes(b))p[u]=out;
     p[side?'vy':'vx']=dir*Math.min(pitch,travel*.65);
     p[side?'vx':'vy']=-sign*Math.min(pitch,travel*.85);
     p.rest=false;p.support=0
    }
   }
   // Compare the load with a slab of sand one block deep. Above
   // that pressure, a newly exposed clump can stop the descent but
   // cannot lift the centre back above its previous position.
   if(projectContacts&&lift>0&&b.mass>this.bedDensity*s*(hi-lo+1)*pitch){
    const pose=this.poses.get(b);
    if(pose)lift=Math.min(lift,Math.max(0,sign*(b.position[v]-pose[v])))
   }
   const arm=(side?1:-1)*sign*moment/load;
   const impulse=Math.max(0,speed-arm*b.angularVelocity);
   const spin=arm*b.mass*b.inverseInertia;
   const stop=coverage*impulse/(1+arm*spin);
   let turn=b.angularVelocity+spin*stop;
   // Sand 2.0: once seated, a block can still rock as individual grains
   // settle. Resist slow rolling only while both sides carry the load.
   if(projectContacts&&seated&&contactMin<across&&across<contactMax){
    const radius=Math.max(across-contactMin,contactMax-across);
    const slow=pitch*.25;
    if(impulse<slow&&Math.abs(b.velocity[u])<slow&&Math.abs(b.angularVelocity)*radius<slow){
     // Bound the resisting torque by the contact span and normal impulse.
     // A change of pressure centre alone cannot start a new rotation.
     const lever=Math.max((contactMax-contactMin)*.5,Math.abs(arm));
     const limit=lever*stop*b.mass*b.inverseInertia;
     turn-=clamp(turn,-limit,limit)
    }
   }
   // A negative correction spends the impact's compaction budget. Once
   // a rigid contact has stopped descent, do not pull the load back through
   // that contact every tick. Gravity can resume the descent on support loss.
   if(projectContacts&&lift<0&&Math.abs(speed)<pitch*.04){
    track.stableSteps=0;track.balanced=false;
    continue
   }
   // Matter solves the stack before the bed. Its positional correction can
   // exceed a grain even when the final, supported height barely changes.
   const settled=projectContacts&&(seated||lift>0&&speed<pitch*.04)&&left>=0&&right>=0&&
    Math.abs(b.velocity[u])<pitch*.06&&Math.abs(speed)<pitch*.24&&
    Math.abs(b.angularVelocity)<.012&&Math.abs(center+lift-track.lastHeight)<pitch*.24;
   if(projectContacts)track.lastHeight=center+lift;
   if(settled){
    turn=0;
    track.left=left;track.right=right;
    track.stableSteps=(track.stableSteps||0)+1
   }else if(projectContacts)track.stableSteps=0;
   b.sleepCounter=0;
   Body.setPosition(b,{[u]:b.position[u],[v]:b.position[v]-sign*lift});
   Body.setVelocity(b,{[u]:settled?0:b.velocity[u]*(1-.21*coverage),[v]:settled?0:b.velocity[v]-sign*stop});
   Body.setAngularVelocity(b,clamp(turn*.75,-.16,.16));
   // Only the sand solver knows whether the grains below are still active.
   // Report a supported landing, never an impact or a one-sided contact.
   if(projectContacts)track.balanced=seated&&restMin<across&&across<restMax&&
    Math.abs(b.velocity[u])<s*.0002&&Math.abs(b.angularVelocity)<.0001&&b.speed<s*.005;
   if(impulse>pitch*.6){
    for(let c=Math.max(0,lo-1);c<=Math.min(cols-1,hi+1);c++){
     const p=items[c<lo||c>hi?surface[c]:contacts[c]];
     if(!p||Math.abs(b.position[v]-p[v])>s)continue;
     if(c>=lo&&c<=hi)this.press(sim,b,p,impulse)
     if(c>lo&&c<hi)continue;
     const kick=Math.min(pitch,impulse*.36);
     p[side?'vy':'vx']+=p[u]<b.position[u]?-kick:kick;
     p[side?'vx':'vy']-=sign*kick*.65
    }
   }
  }
 }
 // A resting block can squeeze a pile between its rounded corners and a
 // wall. Put only a fully connected bed to sleep, never airborne clusters.
 connected(sim){
  const list=this.items,{w,h,size:s,engine}=sim,{x:gx,y:gy}=engine.gravity;
  if(!gx&&!gy)return false;
  const span=s*.2,{first,next,cols,rows}=this;
  if(!this.flood||this.flood.length<list.length){
   this.flood=new Int32Array(list.length*2);this.checked=new Uint8Array(list.length*2)
  }
  const queue=this.flood,seen=this.checked;
  let length=0;
  seen.fill(0,0,list.length);first.fill(-1,0,cols*rows);
  for(let i=0;i<list.length;i++){
   const p=list[i],pad=p.r+s*.008;
   if(p.hot||p.heat||p.fuse<Infinity||p.compact||p.spent||p.vx*p.vx+p.vy*p.vy>s*s*.008)return false;
   const cell=Math.floor(p.x/span)+2+(Math.floor(p.y/span)+2)*cols;
   next[i]=first[cell];first[cell]=i;
   if(p.support||(gx<-.001&&p.x<=pad)||(gx>.001&&p.x>=w-pad)||(gy<-.001&&p.y<=pad)||(gy>.001&&p.y>=h-pad)){
    queue[length++]=i;seen[i]=1
   }
  }
  for(let j=0;j<length;j++){
   const p=list[queue[j]],cell=Math.floor(p.x/span)+2+(Math.floor(p.y/span)+2)*cols;
   for(let row=cell-cols;row<=cell+cols;row+=cols)for(let k=row-1;k<=row+1;k++){
    for(let i=first[k];i>=0;i=next[i]){
     if(seen[i])continue;
     const q=list[i],dx=q.x-p.x,dy=q.y-p.y;
     if(dx*dx+dy*dy>(1.62*(p.r+q.r))**2)continue;
     queue[length++]=i;seen[i]=1
    }
   }
  }
  if(length!==list.length)return false;
  for(const p of list){p.rest=true;p.vx=p.vy=0}
  return true
 }

 step(sim){
  if(!this.items.length)return;
  const {size:s,w,h,bodies,water,t}=sim,g=sim.engine.gravity;
  const changed=this.gx!==g.x||this.gy!==g.y||this.w!==w||this.h!==h||this.scale!==s||this.list!==this.items;
  this.gx=g.x;this.gy=g.y;this.w=w;this.h=h;this.scale=s;this.list=this.items;
  const quiet=!bodies.length&&!sim.particles.length&&!water.drops.length;
  // Any movement of a support, edit, wind impulse or material change wakes
  // the bed. Static poses use a tolerance below one screen pixel.
  let fixed=!sim.grab&&!sim.particles.length&&!water.drops.length&&!changed&&this.obstacles?.size===bodies.length&&this.count===this.items.length;
  if(fixed)for(const b of bodies){
   const prev=this.obstacles.get(b);
   if(!prev||prev.mesh!==b.art.mesh||Math.abs(b.angle-prev.a)>.001||
      Math.abs(prev.x-b.position.x)+Math.abs(prev.y-b.position.y)>.12||
      prev.w!==b.art.width||prev.h!==b.art.height||b.art.heat>.7||b.label==='hole'||b.label==='magnet'){
    fixed=false;break
   }
  }
  if(!fixed){
   this.obstacles??=new Map();this.obstacles.clear();
   for(const b of bodies)this.obstacles.set(b,{x:b.position.x,y:b.position.y,a:b.angle,w:b.art.width,h:b.art.height,mesh:b.art.mesh})
  }
  this.calm=fixed&&t<this.wakeAt?(this.calm||0)+1:0;
  // A sleeping pile still has to support a resting rigid body on each tick.
  const carry=this.idle&&fixed&&t<this.wakeAt&&bodies.length>0;
  if(carry)this.support(sim);
  if(this.idle&&fixed&&t<this.wakeAt){
   let wake=false;
   for(const p of this.items)if(p.vx||p.vy||p.hot||p.spent||p.fuse<Infinity||!p.rest){wake=true;break}
   if(!wake)return;
   this.calm=0
  }
  this.idle=false;this.revision=(this.revision||0)+1;if(changed||!quiet)this.settling=false;
  if(this.patch)this.relieve(sim);
  // Bucket heat sources, drops and obstacles once per tick.
  this.prepare(w,h,s*.14);
  if(!carry)this.support(sim);
  sim.barriers?.sweep(sim,this.items);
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
  const sweep=sim.barriers?.list.length;
  const obstacles=bins.size>0,liquids=water.drops.length>0;
  // The depth sorter can resolve a whole descending layer at once. Reserve
  // smaller steps for thin obstacles and the free-floating pair solver.
  const stacked=!!(g.x||g.y),steps=stacked&&!liquids&&!bodies.some(b=>b.art.mesh||b.speed>s*.105||b.art.height<.3||b.art.width<.3)?1:2;
  for(let k=0;k<steps;k++){
   for(const p of this.items){
    if(sweep){p.wallX=p.x;p.wallY=p.y}
    if(magnets.length&&p.kind==='powder')for(const m of magnets){
     const x=m.position.x-p.x,y=m.position.y-p.y,d=Math.hypot(x,y);
     if(d>s*.5&&d<s*m.art.radius){
      const pull=s*.011*(1-d/(s*m.art.radius))/d;
      p.vx+=x*pull;p.vy+=y*pull
     }
    }
    const drag=p.kind==='ash'?.974:p.kind==='snow'?.944:damp(p,t)?.94:.995;
    if(p.rest&&!p.support&&!changed&&!p.vx&&!p.vy&&stacked)continue;
    p.rest=false;
    const friction=steps===1?drag*drag:drag,acc=.278/steps;
    p.vx=clamp(p.vx*friction+acc*g.x,-.19*s,.19*s);
    p.vy=clamp(p.vy*friction+acc*g.y,-.19*s,.19*s);
    p.x+=p.vx/steps;p.y+=p.vy/steps
   }
   this.time=t;
   if(stacked)this.pile(sim);else this.separate(s*.14);
   for(const p of this.items){
    p.support=0;
    if(sweep)sim.barriers.clip(p,p.wallX,p.wallY,p.r);
    const near=obstacles&&bins.get(key(p.x,p.y,s));
    if(near)for(const obj of near){
     if(obj.art){
      const {min,max}=obj.bounds,r=p.r;
      if(p.x<min.x-r||p.x>max.x+r||p.y<min.y-r||p.y>max.y+r)continue;
      const x=p.x,y=p.y;
      if(water.collide(p,obj,p.r,sim,true)){
       if((p.x-x)*g.x+(p.y-y)*g.y<0){
        p.support=obj.id+1;
        if(Math.abs(p.vx)+Math.abs(p.vy)<s*.003){p.rest=true;p.vx=p.vy=0}
       }
       if(obj.label==='iron'&&obj.art.heat>.75)p.hot=true;
       if(p.kind==='snow')this.press(sim,obj,p,obj.speed)
      }
     }else if((p.x-obj.x)**2+(p.y-obj.y)**2<(obj.r+p.r)**2)p.hot=true
    }
    if(liquids)water.nearby(p.x,p.y,p.r+s*.08,obj=>{
     const d2=(p.x-obj.x)**2+(p.y-obj.y)**2;
     if(obj.fluid==='acid'){
      if(!p.spent&&d2<(p.r+s*.08)**2&&p.etchedAt!==t){
       p.dose=t-p.etchedAt<.12?p.dose+1:1;p.etchedAt=t;
       water.spend(obj,p.kind,t);
       if(p.dose>=(p.kind==='ash'?6:p.kind==='sand'?22:12)){
        p.spent=true;water.stain(sim,obj,p.kind,p.shade)
       }
       return true
      }
     }else if(!obj.fluid&&d2<(s*.068+p.r)**2){
      if(p.kind==='sand'&&p.wetUntil<=t)obj.absorbed=true;
      p.wetUntil=t+(p.kind==='sand'?dampTime:3);p.fuse=Infinity;p.houston=false
     }
    });
    const r=p.r;
    if(p.x<r||p.x>w-r){p.x=clamp(p.x,r,w-r);p.vy*=1-Math.min(.25,Math.abs(p.vx)*1.6);p.vx=0}
    if(p.y<r||p.y>h-r){p.y=clamp(p.y,r,h-r);p.vx*=1-Math.min(.25,Math.abs(p.vy)*1.6);p.vy=0}
   }
  }
  if(water.drops.some(d=>d.absorbed))water.drops=water.drops.filter(d=>!d.absorbed);
  let atRest=0,spent=false,asleep=quiet&&this.wasQuiet,until=Infinity;this.wasQuiet=quiet;
  for(const p of this.items){
   if(p.spent){spent=true;continue}
   if(p.rest&&!p.vx&&!p.vy)atRest++;
   if(!p.rest||p.vx||p.vy||p.support||p.heat||p.hot||p.fuse<Infinity||p.compact)asleep=false;
   if(p.wetUntil>t)until=Math.min(until,p.wetUntil);
   if(p.hot&&damp(p,t))p.wetUntil=Math.max(t,p.wetUntil-4);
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
  if(!spent&&bodies.length&&this.calm>=125&&this.calm%15===0&&atRest>this.items.length*.45)asleep=this.connected(sim);
  this.settling=quiet&&atRest>this.items.length*.985;this.idle=asleep&&!spent;this.wakeAt=until;this.count=this.items.length;
  if(spent){
   this.items=this.items.filter(p=>!p.spent);
   if(this.patch)this.patch.list=this.items
  }
 }
}
// The pressure pass uses the same swept grain vs. solid test.
Grains.clearance=clearance;
if(typeof module!=='undefined')module.exports=Grains;else root.Grains=Grains
})(globalThis);
