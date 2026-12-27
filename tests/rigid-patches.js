'use strict';
// Experimental comparator. Attach only to a new test simulation.
// Merge the translation of dense, co-moving interior grains for one
// prediction. Keep the members as the outer contact samples of a patch.
// External corrections can split them immediately. The last pass always
// resolves every pair, even within the patch.
function rigidPatches(q){
 const predict=q.predict,project=q.project;
 let bins,member,patches,rows,cols,active,compact,saved;
 q.predict=function(size,full,s,dt,...args){
  predict.call(this,size,full,s,dt,...args);
  active=false;this.grouped=0;
  if(this.showPatches)this.patchPreview=null;
  if(!this.burst||size<1024||this.queueing)return;
  const {x,y,x0,y0,degree,work,locked,items,flow}=this;
  const scale=s*.30,w=Math.ceil(this.w/scale)+2,h=Math.ceil(this.h/scale)+2;
  if(!member||member.length<x.length||w!==cols||h!==rows){
   cols=w;rows=h;member=new Int32Array(x.length);
   bins=new Int32Array(w*h);patches=Array.from(bins,()=>({}));
  }
  member.fill(0,0,items.length);bins.fill(0);
  const limit=s*.006,edge=s*.25;
  for(let a=0;a<size;a++){
   const i=full?a:work[a],p=items[i],u=x0[i],v=y0[i];
   const k=1+Math.floor(u/scale)+(1+Math.floor(v/scale))*w;
   if(bins[k]<0)continue;
   if(locked[i]||degree[i]<3||p.support||p.launched||u<edge||u>this.w-edge||v<edge||v>this.h-edge||
     flow?.near[1+Math.floor(u/flow.sx)+(1+Math.floor(v/flow.sy))*flow.W]){
    bins[k]=-1;continue
   }
   const b=patches[k];
   if(!bins[k]){b.vx=p.vx;b.vy=p.vy;b.dx=b.dy=0}
   if(Math.abs(b.vx-p.vx)+Math.abs(b.vy-p.vy)>limit){bins[k]=-1;continue}
   b.dx+=p.vx;b.dy+=p.vy;member[i]=k;bins[k]++
  }
  for(let k=1;k<bins.length;k++){
   const n=bins[k],b=patches[k];
   if(n<3||n>12||Math.abs(b.dx)+Math.abs(b.dy)<n*s*.003){bins[k]=0;continue}
   this.grouped+=n;
   b.dx=dt*(b.dx/n);b.dy=dt*(b.dy/n)
  }
  if(!this.grouped)return;
  active=true;
  if(this.showPatches)this.patchPreview={bins,cols,scale};
  for(let a=0;a<size;a++){
   const i=full?a:work[a],k=member[i];
   if(!bins[k]){member[i]=0;continue}
   x[i]=x0[i]+patches[k].dx;y[i]=y0[i]+patches[k].dy
  }
 };
 q.project=function(count,gx,gy,pass){
  if(!active)return project.call(this,count,gx,gy,pass);
  const pairs=this.pairs;
  if(!pass){
   if(!saved||saved.length<count)saved=new Uint32Array(pairs.length);
   saved.set(pairs.subarray(0,count));compact=0;
   for(let z=0;z<count;z+=2){
    const i=pairs[z],j=pairs[z+1];
    if(member[i]&&member[i]===member[j])continue;
    pairs[compact++]=i;pairs[compact++]=j
   }
  }
  if(pass===3)pairs.set(saved.subarray(0,count));
  project.call(this,pass===3?count:compact,gx,gy,pass)
 }
}
if(typeof module!=='undefined')module.exports=rigidPatches;
