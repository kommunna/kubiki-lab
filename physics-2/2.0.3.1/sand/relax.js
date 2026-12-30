import {Columns} from '../core/store.js';
const U=Uint32Array,F=Float64Array;

// Secondary, local position solve. A single contact can redirect a grain
// past its predicted neighbours. Re-bin only corrected endpoints and
// propagate to the next ring until the residual lies within the skin.
export class Relax extends Columns {
  constructor(){super({bins:U,roof:F,room:F,load:F,up:U,link:U,order:U,next:U,prev:U,cell:U,seen:U,list:U,out:U,x:F,y:F});this.first=new U(0)}
  move(i,x,y){
    this.x[i]=x;this.y[i]=y;
    const c=(1+Math.floor(x/this.side))+(1+Math.floor(y/this.side))*this.stride;
    const p=this.cell[i];if(c===p)return;
    const u=this.prev[i],v=this.next[i];
    if(p){
      if(u)this.next[u]=v;else this.first[p]=v;
      if(v)this.prev[v]=u;
    }
    const a=this.first[c];
    if(a)this.prev[a]=i;
    this.cell[i]=c;this.next[i]=a;this.first[c]=i;this.prev[i]=0;
  }
  // Wave from a moving face. A displacement can span several diameters.
  // Transfer the residual across a row in one sweep before local relaxation.
  lateral(engine,sign){
    const c=engine.p,z=engine.state,q=engine.q,g=engine.s.sand;
    const w=Math.ceil(engine.w);
    this.reserve(Math.max(c.size+1,g.size+1,w+1));
    const head=this.up,next=this.link,order=this.order,rows=this.bins;
    rows.fill(0,0,w+1);head.fill(0,0,g.size+1);
    for(let k=1;k<=c.size;k++){
      if(Math.abs(c.x[k])<.7)continue;
      const i=c.x[k]*sign>0?c.j[k]:c.i[k];
      next[k]=head[i];head[i]=k;
    }
    for(let i=1;i<=g.size;i++){
      const x=Math.floor(g.x[i-1]);
      order[i]=rows[x];rows[x]=i;
      this.room[i]=(sign>0?engine.w-g.x[i-1]:g.x[i-1])-g.r[i-1];
      this.load[i]=1;
    }
    // A wall reacts through the connected chain. Distribute unresolved
    // compression along the load path instead of clamping a whole row
    // onto the final grain. No velocity or cursor constraint is applied.
    const room=this.room,load=this.load;
    for(let x=sign>0?w:0;x>=0&&x<=w;x-=sign)for(let i=rows[x];i;i=order[i]){
      for(let k=head[i];k;k=next[k]){
        const j=c.i[k]===i?c.j[k]:c.i[k];
        const clearance=room[j]+Math.max(0,c.gap[k]/Math.abs(c.x[k]));
        if(clearance<room[i]){
          room[i]=clearance;load[i]=load[j]+1;
        }
      }
    }
    for(let x=sign>0?0:w;x>=0&&x<=w;x+=sign)for(let i=rows[x];i;i=order[i]){
      const dx=q.u[i]+z.cx[i];
      if(dx*sign<.03)continue;
      for(let k=head[i];k;k=next[k]){
        const j=c.i[k]===i?c.j[k]:c.i[k],dy=q.v[i]+z.cy[i]-q.v[j]-z.cy[j];
        const diff=sign*(dx-q.u[j]-z.cx[j]);
        const d=diff+sign*dy*c.y[k]/c.x[k]-c.gap[k]/Math.abs(c.x[k]);
        if(d>0&&diff>0){
          if(q.sleep[j])engine.awaken(j);
          const travel=sign*(q.u[j]+z.cx[j]);
          const wanted=travel+Math.min(d,diff);
          const reaction=Math.max(0,wanted-room[j])/load[j];
          z.cx[j]+=sign*Math.max(0,wanted-travel-reaction);
        }
      }
    }
  }
  split(engine,rt){
    const c=engine.p,z=engine.state,q=engine.q,g=engine.s.sand;
    const n=g.size;
    this.reserve(Math.max(n+1,Math.ceil(engine.h)+1,Math.ceil(engine.w)+4));
    const mark=this.seen,queue=this.list;
    mark.fill(0,0,n+1);
    let count=0,radius=engine.radius;
    const sparse=engine.awakeCount<n/3;
    for(let a=0;a<(sparse?engine.awakeCount:n);a++){
      const i=sparse?engine.awake[a]:a+1;
      if(q.sleep[i])continue;
      if(sparse&&z.near[i]||Math.abs(z.cx[i])+Math.abs(z.cy[i])>.015||
         Math.abs(q.u[i]-q.dx[i])>1.6||Math.abs(q.v[i]-q.dy[i])>1.6){
        queue[count++]=i;mark[i]=1;
      }
    }
    for(let k=1;k<=c.size;k++){
      const i=c.i[k],j=c.j[k];
      const residual=(q.u[j]-q.u[i])*c.x[k]+(q.v[j]-q.v[i])*c.y[k]-c.gap[k];
      if(residual<.02)continue;
      if(!mark[i]){queue[count++]=i;mark[i]=1}
      if(!mark[j]){queue[count++]=j;mark[j]=1}
    }
    if(!count)return;
    const side=this.side=Math.max(2*radius,4),stride=this.stride=Math.ceil(engine.w/side)+3;
    const cells=stride*(Math.ceil(engine.h/side)+3);
    if(cells>this.first.length)this.first=new U(cells);
    // Dense displacement benefits from linear insertion; for local
    // motion retain all links outside the awake frontier.
    const dense=engine.awakeCount>.75*n||this.version!==engine.version||this.store!==engine.s;
    if(dense){
      this.version=engine.version;this.store=engine.s;
      this.first.fill(0);this.cell.fill(0,0,n+1);
    }
    for(let k=0;k<(dense?n:engine.awakeCount);k++){
      const i=dense?k+1:engine.awake[k],r=g.r[i-1];
      this.move(i,Math.max(r,Math.min(engine.w-r,g.x[i-1]+q.u[i]+z.cx[i])),
        Math.max(r,Math.min(engine.h-r,g.y[i-1]+q.v[i]+z.cy[i])));
    }
    // Below downward-facing contacts the vertical sweep would push
    // grains into the same ceiling. Keep the symmetric solve there.
    const roof=this.roof,e=engine.edges;
    roof.fill(Infinity,0,Math.ceil(engine.w)+2);
    let covered=false;
    for(let k=0;k<e.size;k++){
      if(e.j[k]<0||e.y[k]<.42)continue;
      const i=e.i[k]-1,x=g.x[i],y=g.y[i],r=g.r[i];
      for(let j=Math.max(0,Math.floor(x-4*r));j<=Math.min(engine.w,x+4*r);j++){
        roof[j]=Math.min(roof[j],y-4*r);
      }
      covered=true;
    }
    let input=queue,output=this.out;
    const X=this.x,Y=this.y,R=g.r;
    let residual=Infinity,best=Infinity,stalled=0;
    // Keep the original sweep allowance for dense flow. Under a load
    // continue on the moving frontier while excess pressure falls.
    for(let pass=0;count&&(pass<(covered?20:10)||engine.loaded&&residual>=.018&&stalled<4);pass++){
      if(pass>=(covered?20:10)){
        if(residual<best-.0001){best=residual;stalled=0}else stalled++;
      }
      residual=0;
      rt.frame.relaxIterations++;
      let m=0;
      for(let p=0;p<count;p++){
        const i=input[p],cell=this.cell[i],r=R[i-1];
        for(let a=cell-stride;a<=cell+stride;a+=stride)for(let k=a-1;k<=a+1;k++){
          for(let j=this.first[k];j;){
            const next=this.next[j];
            if(j!==i){
              engine.checks++;
              const dx=X[i]-X[j],dy=Y[i]-Y[j],rr=r+R[j-1],d=dx*dx+dy*dy;
              if(d<(rr-.013)*(rr-.013)){
                engine.candidates++;
                if(q.sleep[i])engine.awaken(i);
                if(q.sleep[j])engine.awaken(j);
                const len=Math.sqrt(d),depth=rr-len;
                if(depth>residual)residual=depth;
                const nx=len?dx/len:(g.x[i-1]>=g.x[j-1]?1:-1),ny=len?dy/len:0;
                const u=depth*q.im[i]/(q.im[i]+q.im[j]),v=depth-u;
                this.move(i,Math.max(r,Math.min(engine.w-r,X[i]+u*nx)),Math.max(r,Math.min(engine.h-r,Y[i]+u*ny)));
                const h=R[j-1];
                this.move(j,Math.max(h,Math.min(engine.w-h,X[j]-v*nx)),Math.max(h,Math.min(engine.h-h,Y[j]-v*ny)));
                if(mark[i]!==pass+2){mark[i]=pass+2;output[m++]=i}
                if(mark[j]!==pass+2){mark[j]=pass+2;output[m++]=j}
              }
            }
            j=next;
          }
        }
      }
      for(let p=0;p<m;p++){
        const i=output[p],a=i-1;
        z.cx[i]=X[i]-g.x[a]-q.u[i];z.cy[i]=Y[i]-g.y[a]-q.v[i];
        if(z.near[i]&&rt.index.tree.root){
          engine.recheck(rt,i);
          const r=g.r[a];
          this.move(i,Math.max(r,Math.min(engine.w-r,g.x[a]+q.u[i]+z.cx[i])),
            Math.max(r,Math.min(engine.h-r,g.y[a]+q.v[i]+z.cy[i])));
        }
      }
      const tmp=input;input=output;output=tmp;count=m;
    }
    if(count)this.support(engine,rt,input,count);
  }
  // With two opposing boundaries, repeated symmetric sweeps converge
  // slowly. Finish the vertical part of the position solve in support
  // order. Use the exact circle chord at each horizontal offset.
  supportRow(engine,rt,i,x,y,r,R){
    const g=engine.s.sand,q=engine.q,z=engine.state;
    const X=this.x,Y=this.y,S=this.stride,col=1+Math.floor(x/this.side);
    let last=Infinity;
    while(y<last&&y>r){
      last=y;
      const cell=col+S*(1+Math.floor(y/this.side));
      for(let t=cell-S;t<=cell+S;t+=S)for(let k=t-1;k<=t+1;k++){
        for(let j=this.first[k];j;j=this.next[j]){
          if(this.seen[j]===31||this.seen[j]!==32&&Y[j]<Y[i])continue;
          const dx=x-X[j],dy=y-Y[j],dist=r+R[j-1]-.012;
          if(dx*dx+dy*dy>=dist*dist)continue;
          y=Math.max(r,Y[j]-Math.sqrt(dist*dist-dx*dx));
        }
      }
    }
    if(y>=Y[i])return;
    if(q.sleep[i])engine.awaken(i);
    const a=i-1;
    z.cy[i]=y-g.y[a]-q.v[i];
    if(rt.index.tree.root)engine.recheck(rt,i);
    this.move(i,Math.max(r,Math.min(engine.w-r,g.x[a]+q.u[i]+z.cx[i])),
      Math.max(r,Math.min(engine.h-r,g.y[a]+q.v[i]+z.cy[i])));
  }
  // Visit only columns reached by the residual frontier. The main
  // linked grid stays live; tag settled entries instead of clearing it.
  support(engine,rt,list,count){
    const g=engine.s.sand,R=g.r,n=g.size,q=engine.q,z=engine.state;
    const X=this.x,Y=this.y,S=this.stride,side=this.side;
    const head=this.bins,link=this.order,tag=this.seen,band=this.up;
    const rows=Math.ceil(engine.h/side)+1;
    head.fill(0,0,Math.ceil(engine.h)+1);band.fill(0,0,S);
    for(let p=0;p<count;p++){
      const x=this.cell[list[p]]%S;
      band[x-1]=band[x]=band[x+1]=1;
    }
    // When the whole pile moves, every column may receive redirected
    // motion. Insert in canonical order, including neighbours at ties.
    const all=engine.awakeCount>.75*n;
    if(all)band.fill(1,1,S-1);
    let top=0;
    for(let x=1;x<S-1;x++)if(band[x]){
      for(let y=1;y<=rows;y++)for(let i=this.first[x+y*S];i;i=this.next[i]){
        const row=Math.floor(Y[i]);
        let j=head[row],prev=0;
        while(j&&(Y[j]>Y[i]||Y[j]===Y[i]&&j>i)){prev=j;j=link[j]}
        link[i]=j;tag[i]=31;
        if(prev)link[prev]=i;else head[row]=i;
        top=Math.max(top,row);
      }
    }
    if(all){this.first.fill(0);this.cell.fill(0,0,n+1)}
    for(let row=top;row>=0;row--)for(let i=head[row];i;i=link[i]){
      if(Y[i]<this.roof[Math.floor(X[i])])this.supportRow(engine,rt,i,X[i],Y[i],R[i-1],R);
      if(all&&!this.cell[i])this.move(i,X[i],Y[i]);
      tag[i]=32;
    }
  }
}
