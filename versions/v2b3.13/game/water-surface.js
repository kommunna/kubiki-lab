'use strict';
// World-aligned scalar field. A dirty tile owns marching squares by their
// upper-left sample. The extra row/column covers all four affected corners.
class WaterSurface{
 constructor(){this.w=this.h=this.count=this.length=0;this.age=0}
 layout(cell,left,top,right,bottom){
  if(this.cell===cell&&left>=this.x&&top>=this.y&&right<this.x+this.w&&bottom<this.y+this.h&&
    this.w*this.h<6*(right-left+32)*(bottom-top+32))return false;
  this.cell=cell;this.x=Math.floor(left/32)*32-32;this.y=Math.floor(top/32)*32-32;
  this.w=Math.ceil((right-this.x+33)/32)*32;
  this.h=Math.ceil((bottom-this.y+33)/32)*32;
  const n=this.w*this.h;
  this.v=new Float32Array(n);this.links=new Int32Array(n*2);
  this.slot=new Int32Array(n);this.edge=new Int32Array(n);
  this.dirty=new Uint8Array(n/256);this.tiles=new Int32Array(n/256);
  this.count=this.length=0;
  return true
 }
 kernel(u,v,sign,mark){
  const r=this.radius,inv=1/(r*r),w=this.w,a=this.v;
  const l=Math.ceil(u-r),h=Math.floor(u+r),t=Math.ceil(v-r),b=Math.floor(v+r);
  if(mark){
   const stride=w>>4;
   for(let j=(t-1)>>4;j<=b>>4;j++)for(let i=(l-1)>>4;i<=h>>4;i++){
    const q=j*stride+i;
    if(!this.dirty[q]){this.dirty[q]=1;this.tiles[this.used++]=q}
   }
  }
  for(let y=t;y<=b;y++){
   const k=1-(y-v)*(y-v)*inv,row=y*w;
   for(let x=l;x<=h;x++){
    const f=k-(x-u)*(x-u)*inv;
    if(f>0)a[row+x]+=sign*f*f*f
   }
  }
 }
 scan(l,t,r,b){
  const {w,v,edge,slot}=this;
  for(let y=t;y<b;y++)for(let i=y*w+l;i<y*w+r;i++){
   const a=v[i]>=.69;
   if(a!==(v[i+1]>=.69)||a!==(v[i+w]>=.69)||a!==(v[i+w+1]>=.69)){
    if(!slot[i]){
     edge[this.length]=i;slot[i]=++this.length
    }
    this.changed=true
   }else if(slot[i]){
    const j=slot[i]-1,last=edge[--this.length];
    edge[j]=last;slot[last]=j+1;slot[i]=0;this.changed=true
   }
  }
 }
 update(drops,step,detail){
  const cell=step/detail,n=drops.length;
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity,changes=0;
  for(let i=0;i<n;i++){
   const p=drops[i],x=p.x,y=p.y;
   left=Math.min(x,left);right=Math.max(x,right);top=Math.min(top,y);bottom=Math.max(bottom,y);
   if(i>=this.count||x!==this.px[i]||y!==this.py[i])changes++
  }
  this.top=Math.floor(top/cell)-7;this.bottom=bottom;
  if(!changes&&n===this.count&&cell===this.cell)return;
  const reset=this.layout(cell,Math.floor(left/cell)-7,this.top,Math.ceil(right/cell)+7,Math.ceil(bottom/cell)+7);
  this.radius=5.8*detail/3;
  const full=reset||changes+Math.max(0,this.count-n)>.32*n||++this.age>=240;
  if(!this.px||this.px.length<n){
   const x=new Float64Array(2*n),y=new Float64Array(2*n);
   if(!full){x.set(this.px);y.set(this.py)}
   this.px=x;this.py=y
  }
  this.used=0;this.changed=full;
  if(full){
   this.age=0;this.v.fill(0);this.slot.fill(0);this.length=0
  }
  for(let i=0;i<Math.max(n,this.count);i++){
   const p=drops[i];
   if(!full&&i<this.count){
    if(i<n&&this.px[i]===p.x&&this.py[i]===p.y)continue;
    this.kernel(this.px[i]/cell-this.x,this.py[i]/cell-this.y,-1,true)
   }
   if(i<n){
    this.px[i]=p.x;this.py[i]=p.y;
    this.kernel(p.x/cell-this.x,p.y/cell-this.y,1,!full)
   }
  }
  this.count=n;
  if(full)this.scan(0,0,this.w-1,this.h-1);
  else for(let j=0;j<this.used;j++){
   const k=this.tiles[j],x=k%(this.w>>4)*16,y=Math.floor(k/(this.w>>4))*16;
   this.dirty[k]=0;
   this.scan(x,y,Math.min(x+16,this.w-1),Math.min(y+16,this.h-1))
  }
  if(this.changed)this.trace()
 }
 trace(){
  const {v,w,links,edge,length,cell,x:x0,y:y0}=this,level=.69;
  const path=this.path=new Path2D(),starts=this.starts??=[];
  starts.length=0;
 function link(a,b){links[a]=b;starts.push(a)}
 function march(i,code){
  if(code===undefined)code=(v[i]>=level?1:0)|(v[i+1]>=level?2:0)|(v[i+w+1]>=level?4:0)|(v[i+w]>=level?8:0);
  if(code===15)return;
  const top=i*2,left=top+1,right=left+2,bottom=top+2*w;
  switch(code){
   case 1:link(left,top);break;
   case 2:link(top,right);break;
   case 3:link(left,right);break;
   case 4:link(right,bottom);break;
   case 5:link(left,top);link(right,bottom);break;
   case 6:link(top,bottom);break;
   case 7:link(left,bottom);break;
   case 8:link(bottom,left);break;
   case 9:link(bottom,top);break;
   case 10:link(top,right);link(bottom,left);break;
   case 11:link(bottom,right);break;
   case 12:link(right,left);break;
   case 13:link(right,top);break;
   case 14:link(top,left);break
  }
 }
  for(let i=0;i<length;i++)march(edge[i]);
 for(const start of starts){
  if(!links[start])continue;
  let a=start;
  do{
   const i=a>>1,vertical=a&1;
   const f=(level-v[i])/(v[i+(vertical?w:1)]-v[i]);
   const x=(x0+i%w+(vertical?0:f))*cell,y=(y0+Math.floor(i/w)+(vertical?f:0))*cell;
   if(a===start)path.moveTo(x,y);else path.lineTo(x,y);
   const next=links[a];links[a]=0;a=next
  }while(a&&a!==start);
  path.closePath()
 }
 }
}
