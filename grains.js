'use strict';
// Granular materials have persistent contacts and friction, unlike the water surface.
// Positions and velocities share the sandbox coordinates and fixed tick.
(function(root){
const clamp=(v,l,h)=>Math.max(l,Math.min(v,h));
const {Body}=typeof require==='function'?require('./bodies.js'):root.RigidBodies;
const softness={sand:1,powder:1.13,snow:1.32,ash:1.26};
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
  this.lastPress=new WeakMap();this.tracks=new WeakMap()
 }
 clear(){this.idle=false;this.calm=0;this.list=null;this.items.length=0;this.tracks=new WeakMap()}
 plow(sim,b,dx,dy){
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
  const scoop=across&&length<=s*.25&&!b.art.mesh&&Math.abs(b.angle)<.06&&
   Math.max(b.art.width,b.art.height)<=2.1;
  let touched=false;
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
   if(!scoop){
    // Leave room between grains swept up at different times in one drag.
    const tangent=ay*(x-b.position.x)-ax*(y-b.position.y);
    const dir=Math.sign(tangent)||((p.shade&1)?1:-1);
    const slide=dir*Math.min(reach*.36,s*.4);
    const room=clearance(p,ay*slide,-ax*slide,barriers);
    p.x=clamp(x+ay*slide*room,p.r,sim.w-p.r);p.y=clamp(y-ax*slide*room,p.r,sim.h-p.r);
    p.vx+=ay*dir*push*.45;p.vy-=ax*dir*push*.45
   }
   const kick=Math.max(0,(1-.38*(p.bond||0))*push-(p.vx*ax+p.vy*ay));
   const rise=g&&across?kick*.045/g:0;
   p.vx+=ax*kick-gx*rise;p.vy+=ay*kick-gy*rise;
   this.launch(sim,p,dx,dy);
   p.rest=false;p.support=0
  }
  if(touched&&length>s)this.longStroke=true;
  if(!touched||!scoop)return;
  // Pass pressure along short rows ahead of the blade. Slight compression
  // lets excess sand rise into a berm instead of translating the whole bed.
  const side=Math.abs(gx)>Math.abs(gy),u=side?'y':'x',v=side?'x':'y';
  const dir=Math.sign(side?dy:dx),edge=dir>0?max[u]:min[u];
  const rows=[],pitch=s*.10;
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
   let limit=pitch*.5;
   for(const p of row){
    const d=(p[u]-edge)*dir;
    if(d>limit+pitch*1.6)break;
    let shift=clamp(limit+p.r-d,0,pitch*1.5);
    if(shift&&barriers.length)shift*=clearance(p,side?0:dir*shift,side?dir*shift:0,barriers);
    if(shift>0){
     p.rest=false;p[u]+=dir*shift;
     p[side?'vy':'vx']+=dir*Math.min(push*0.85,shift*.92)
    }
    limit=d+shift+p.r
   }
  }
 }
 put(sim,kind,x,y,vx=0,vy=0){
  const r=sim.size*(kind==='ash'?.050:.053)*(.87+Math.random()*.24);
  const p={kind,r,x:clamp(x,r,sim.w-r),y:clamp(y,r,sim.h-r),vx,vy,
   shade:Math.floor(Math.random()*4),wetUntil:0,fuse:Infinity,hot:false,spent:false,houston:false,compact:false,heat:0,rest:false,support:0,slip:0};
  this.idle=false;this.items.push(p);return p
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
 prepare(w,h,step){
  const cols=this.cols=Math.ceil(w/step)+6,rows=this.rows=Math.ceil(h/step)+6;
  if(this.first.length<cols*rows)this.first=new Int32Array(Math.ceil(cols*rows*1.25));
  if(this.next.length<this.items.length)this.next=new Int32Array(this.items.length*2)
 }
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
   // If the footprint covers no occupied column, the load pass below
   // cannot find a hit. Avoid projecting every edge of a loose shard.
   if(projectContacts&&b.art.charPiece){
    let c=lo;
    while(c<=hi&&surface[c]<0)c++;
    if(c>hi)continue
   }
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
   let load=0,moment=0,height=0,anchor=-1,hits=0,peak=0,layer=0,yieldSum=0,waterLoad=0;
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
    const wet=grain.moisture||0;
    waterLoad+=overlap*wet;
    yieldSum+=wet?1-.62*grain.bond+wet*wet*.94:softness[grain.kind]??1;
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
   if(radius&&this.rimContact(sim,b,u,v,sign,pitch,lo,hi,radius,lift,anchor,left,right,waterLoad/load))continue;
   if(projectContacts&&!radius&&this.faceContact(sim,b,u,v,sign,center,pitch,lo,hi,
      lift,anchor,left,right,waterLoad/load))continue;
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


}
// The pressure pass uses the same swept grain vs. solid test.
Grains.clearance=clearance;
if(typeof module!=='undefined')module.exports=Grains;else root.Grains=Grains
})(globalThis);
