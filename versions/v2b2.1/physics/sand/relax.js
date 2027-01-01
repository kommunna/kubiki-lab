import {Columns} from '../core/store.js';
const U=Uint32Array,F=Float64Array;

// Secondary, local position solve. A single contact can redirect a grain
// past its predicted neighbours. Re-bin only corrected endpoints and
// propagate to the next ring until the residual lies within the skin.
export class Relax extends Columns {
  constructor(){super({checked:U,pending:U,parked:U,bins:U,roof:F,room:F,load:F,up:U,link:U,order:U,next:U,prev:U,cell:U,seen:U,list:U,out:U,x:F,y:F});this.first=new U(0)}
  unlink(i){
    const c=this.cell[i];if(!c)return;
    const a=this.prev[i],b=this.next[i];
    if(a)this.next[a]=b;else this.first[c]=b;
    if(b)this.prev[b]=a;
    this.cell[i]=0;
  }
  erase(i,n){
    this.unlink(i);
    if(i!==n&&this.cell[n]){
      this.unlink(n);this.move(i,this.x[n],this.y[n]);
    }
  }
  move(i,x,y){
    this.x[i]=x;this.y[i]=y;
    const c=(1+Math.floor(x/this.side))+(1+Math.floor(y/this.side))*this.stride;
    const p=this.cell[i];if(c===p)return;
    if(p)this.unlink(i);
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
    const active=this.seen;active.fill(0,0,g.size+1);
    rows.fill(0,0,w+1);head.fill(0,0,g.size+1);
    for(let k=1;k<=c.size;k++){
      if(Math.abs(c.x[k])<.7)continue;
      active[c.i[k]]=active[c.j[k]]=1;
      const i=c.x[k]*sign>0?c.j[k]:c.i[k];
      next[k]=head[i];head[i]=k;
    }
    // Only endpoints of lateral edges participate in either pass.
    // Include sleeping endpoints: pressure can wake them on this tick.

    for(let k=1;k<=c.size;k++)for(let end=0;end<2;end++){
      const i=end?c.j[k]:c.i[k];
      if(!active[i])continue;
      active[i]=0;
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
      if(!head[i])continue;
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
    mark.fill(0,0,n+1);this.checked.fill(0,0,n+1);
    let count=0,radius=engine.radius;
    const sparse=engine.awakeCount<n/3;
    for(let a=0;a<(sparse?engine.awakeCount:n);a++){
      const i=sparse?engine.awake[a]:a+1;
      if(q.sleep[i]||q.mode[i]===1&&!z.near[i]&&!z.cx[i]&&!z.cy[i]&&q.u[i]===q.dx[i]&&q.v[i]===q.dy[i])continue;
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
    const side=this.side=Math.max(2*radius,2.4),stride=this.stride=Math.ceil(engine.w/side)+3;
    const cells=stride*(Math.ceil(engine.h/side)+3);
    if(cells>this.first.length)this.first=new U(cells);
    // The correction grid follows the awake frontier even in dense motion.
    const dense=this.version!==engine.version||this.store!==engine.s;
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
    let parked=0;
    for(let k=0;k<e.size;k++){
      if(e.j[k]<0||e.y[k]<.42)continue;
      const i=e.i[k]-1,x=g.x[i],y=g.y[i],r=g.r[i];
      for(let j=Math.max(0,Math.floor(x-4*r));j<=Math.min(engine.w,x+4*r);j++){
        roof[j]=Math.min(roof[j],y-4*r);
      }

    }
    let input=queue,output=this.out;
    const X=this.x,Y=this.y,R=g.r;
    let residual=Infinity,best=Infinity,stalled=0;
    // Finish free rows in support order. Only pressure contacts continue
    // through the additional sweeps under an overhang.
    // A changed support point can close a second gap after the sorted
    // support sweep. Re-open just the residual queue and its neighbours.
    let polish=false;
    // The local contact skin is proportional to the grain radius. Resolve
    // exposed edges tightly; inside a loaded column tolerate subpixel slack.
    // Switch to the ordered support/escape sweep on loss of relative progress.
    const soft=Math.max(.013,Math.min(.045,.033*radius));
    let target=.013;
    for(let pass=0;count;pass++){
      if(polish){
        if(residual<best-Math.max(.00025,best===Infinity?0:.12*best)){best=residual;stalled=0}else stalled++;
        if(stalled>=5||residual<=soft)break;
      }else if(pass>=10){
        let size=0;
        for(let p=0;p<count;p++){
          const i=input[p];
          if(Y[i]>=roof[Math.floor(X[i])]||engine.bed.pathLoad[i]&&residual>=.018&&stalled<4){
            input[size++]=i;
          }else if(!this.parked[i]){
            this.parked[i]=1;this.pending[parked++]=i;
          }
        }
        count=size;
        if(!count||residual<soft||stalled>=3){

          if(parked){
            for(let p=0;p<count;p++)if(!this.parked[input[p]])this.pending[parked++]=input[p];
            count=parked;
            for(let p=0;p<count;p++){
              input[p]=this.pending[p];this.parked[input[p]]=0;
            }
            parked=0;
          }
          this.support(engine,rt,input,count);
          // Examine residuals at the actual support, including grains
          // repositioned by the sweep but absent from its original queue.
          count=0;
          for(let a=0;a<engine.awakeCount;a++){
            const i=engine.awake[a];
            if(!z.near[i]&&!engine.bed.pathLoad[i])continue;
            const cell=this.cell[i],r=R[i-1];
            search:for(let y=cell-stride;y<=cell+stride;y+=stride)for(let k=y-1;k<=y+1;k++){
              for(let j=this.first[k];j;j=this.next[j]){
                if(j===i)continue;
                engine.checks++;
                const dx=X[i]-X[j],dy=Y[i]-Y[j],rr=r+R[j-1]-.018;
                if(dx*dx+dy*dy<rr*rr){input[count++]=i;break search}
              }
            }
          }
          if(!count)return;
          polish=true;best=residual=Infinity;stalled=0;
        }
        if(residual<best-Math.max(.00025,best===Infinity?0:.12*best)){best=residual;stalled=0}else stalled++;
      }
      if(pass>=6)target=soft;
      this.passes++;
      residual=0;
      if(rt.frame.detail)rt.frame.relaxIterations++;
      let m=0;
      for(let p=0;p<count;p++){
        const i=input[p],cell=this.cell[i],r=R[i-1];
        this.checked[i]=pass+1;
        for(let a=cell-stride;a<=cell+stride;a+=stride)for(let k=a-1;k<=a+1;k++){
          for(let j=this.first[k];j;){
            const next=this.next[j];
            // A moved endpoint is queued for the next wave. Never visit
            // the same pair from both ends of a single frontier.
            if(this.checked[j]!==pass+1){
              engine.checks++;
              const dx=X[i]-X[j],dy=Y[i]-Y[j],rr=r+R[j-1],d=dx*dx+dy*dy;
              const skin=polish||engine.bed.pathLoad[i]||engine.bed.pathLoad[j]?Math.min(target,rr*.017):.013;
              if(d<(rr-skin)*(rr-skin)){
                engine.candidates++;
                if(q.sleep[i])engine.awaken(i);
                if(q.sleep[j])engine.awaken(j);
                const len=Math.sqrt(d),depth=rr-len;
                if(depth>residual&&(polish||engine.bed.pathLoad[i]||engine.bed.pathLoad[j]))residual=depth;
                const nx=len?dx/len:(g.x[i-1]>=g.x[j-1]?1:-1),ny=len?dy/len:0;
                // Pass compression through a blocked end instead of repeatedly
                // losing half of the displacement to a clamp. A small SOR
                // term acts on deep, slow residuals only (never on velocity).
                const h=R[j-1];
                const aWall=(Y[i]+r>=engine.h-.001&&ny>0)||(Y[i]<=r+.001&&ny<0);
                const bWall=(Y[j]+h>=engine.h-.001&&ny<0)||(Y[j]<=h+.001&&ny>0);
                const wi=q.im[i]*(aWall?nx*nx:1),wj=q.im[j]*(bWall?nx*nx:1);
                const total=pass>=5?depth+Math.min(.20*depth,.08*Math.min(r,h)):depth;
                const u=wi+wj?total*wi/(wi+wj):total*.5,v=total-u;
                this.move(i,Math.max(r,Math.min(engine.w-r,X[i]+u*nx)),Math.max(r,Math.min(engine.h-r,Y[i]+u*ny)));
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
        if(rt.index.tree.root&&(z.near[i]||Math.abs(z.cx[i]+q.u[i]-q.dx[i])>.81||
            Math.abs(z.cy[i]+q.v[i]-q.dy[i])>.81)){
          engine.recheck(rt,i);
          const r=g.r[a];
          this.move(i,Math.max(r,Math.min(engine.w-r,g.x[a]+q.u[i]+z.cx[i])),
            Math.max(r,Math.min(engine.h-r,g.y[a]+q.v[i]+z.cy[i])));
        }
      }
      const tmp=input;input=output;output=tmp;count=m;
    }
    if(polish)return;
    if(parked){
      for(let p=0;p<count;p++){
        const i=input[p];
        if(!this.parked[i])this.pending[parked++]=i;
      }
      input=this.pending;count=parked;
      for(let p=0;p<count;p++)this.parked[input[p]]=0;
    }
    if(count)this.support(engine,rt,input,count);
  }
  // With two opposing boundaries, repeated symmetric sweeps converge
  // slowly. Finish the vertical part of the position solve in support
  // order. Use the exact circle chord at each horizontal offset.
  // A bottom-up sweep can create a column whose proposed top is
  // outside the world. Try shorter exits along free oblique directions
  // against the discs already placed below. The next projection must
  // satisfy every neighbour, including across cell boundaries.
  clearance(i,x,y,r,u,v,best,R,w){
    let t=0;
    const S=this.stride,X=this.x,Y=this.y;
    while(t<best){
      const a=x+t*u,b=y+t*v;
      if(a<r||a>w-r||b<r-1e-8)return Infinity;
      const cell=1+Math.floor(a/this.side)+S*(1+Math.floor(b/this.side));
      const prev=t;
      for(let l=cell-S;l<=cell+S;l+=S)for(let k=l-1;k<=l+1;k++)for(let j=this.first[k];j;j=this.next[j]){
        if(this.seen[j]===0xffffffff||this.seen[j]!==0xfffffffe&&Y[j]<y)continue;
        const dx=a-X[j],dy=b-Y[j],radius=r+R[j-1]-.012;
        const depth=radius*radius-dx*dx-dy*dy;
        if(depth<1e-9)continue;
        const dot=dx*u+dy*v;
        t=Math.max(t,prev-dot+Math.sqrt(dot*dot+depth));
      }
      if(t===prev)return t;
    }
    return Infinity;
  }
  supportRow(engine,rt,i,x,y,r,R){
    const g=engine.s.sand,q=engine.q,z=engine.state;
    const X=this.x,Y=this.y,S=this.stride,col=1+Math.floor(x/this.side);
    let last=Infinity;
    while(y<last&&y>r){
      last=y;
      const cell=col+S*(1+Math.floor(y/this.side));
      for(let t=cell-S;t<=cell+S;t+=S)for(let k=t-1;k<=t+1;k++){
        for(let j=this.first[k];j;j=this.next[j]){
          if(this.seen[j]===0xffffffff||this.seen[j]!==0xfffffffe&&Y[j]<Y[i])continue;
          const dx=x-X[j],dy=y-Y[j],dist=r+R[j-1]-.012;
          if(dx*dx+dy*dy>=dist*dist)continue;
          y=Math.max(r,Y[j]-Math.sqrt(dist*dist-dx*dx));
        }
      }
    }
    if(y>=Y[i]&&y>r)return;
    const a=i-1;
    if(!z.near[i]&&(Y[i]-y>r*.24||y<=r)){
      let best=y<=r?Infinity:Y[i]-y,u=0,v=0;
      for(let k=0;k<6;k++){
        const dx=(k&1?1:-1)*(k<2?.6:k<4?.96:1),dy=k<2?-.8:k<4?-.28:0;
        const t=this.clearance(i,x,Y[i],r,dx,dy,best,R,engine.w);
        if(t>=best)continue;
        const xx=x+dx*t,yy=Y[i]+dy*t;
        if(!this.up[1+Math.floor(xx/this.side)]||yy>=this.roof[Math.floor(xx)])continue;
        if(rt.index.tree.root){
          const oldX=z.cx[i],oldY=z.cy[i];
          const tx=z.cx[i]=xx-g.x[a]-q.u[i],ty=z.cy[i]=yy-g.y[a]-q.v[i];
          engine.recheck(rt,i);
          const hit=Math.abs(z.cx[i]-tx)+Math.abs(z.cy[i]-ty)>1e-6;
          z.cx[i]=oldX;z.cy[i]=oldY;
          if(hit)continue;
        }
        best=t;u=dx;v=dy;
      }
      if(u){z.cx[i]=x+best*u-g.x[a]-q.u[i];y=Y[i]+best*v}
    }
    if(q.sleep[i]&&(y!==Y[i]||z.cx[i]))engine.awaken(i);
    z.cy[i]=y-g.y[a]-q.v[i];
    if(rt.index.tree.root&&(z.near[i]||Math.abs(z.cx[i]+q.u[i]-q.dx[i])>.81||
        Math.abs(z.cy[i]+q.v[i]-q.dy[i])>.81))engine.recheck(rt,i);
    this.move(i,Math.max(r,Math.min(engine.w-r,g.x[a]+q.u[i]+z.cx[i])),
      Math.max(r,Math.min(engine.h-r,g.y[a]+q.v[i]+z.cy[i])));
  }
  // Visit only columns reached by the residual frontier. The main
  // linked grid stays live; tag settled entries instead of clearing it.
  support(engine,rt,list,count){
    const g=engine.s.sand,R=g.r,n=g.size,q=engine.q,z=engine.state;
    const X=this.x,Y=this.y,S=this.stride,side=this.side;
    // Smaller buckets keep insertion cost low when many rows are
    // almost level. Compare full precision inside each bucket.
    const scale=16;
    this.reserve(Math.ceil(engine.h*scale)+1);
    const head=this.bins,link=this.order,tag=this.seen,band=this.up;
    const rows=Math.ceil(engine.h/side)+1;
    head.fill(0,0,Math.ceil(engine.h*scale)+1);band.fill(0,0,S);
    for(let p=0;p<count;p++){
      const x=this.cell[list[p]]%S;
      band[x-1]=band[x]=band[x+1]=1;
    }
    // Revisit only bands reached by the residual and their immediate halo.


    let top=0;
    for(let x=1;x<S-1;x++)if(band[x]){
      for(let y=1;y<=rows;y++)for(let i=this.first[x+y*S];i;i=this.next[i]){
        const row=Math.floor(Y[i]*scale);
        let j=head[row],prev=0;
        while(j&&(Y[j]>Y[i]||Y[j]===Y[i]&&j>i)){prev=j;j=link[j]}
        link[i]=j;tag[i]=0xffffffff;
        if(prev)link[prev]=i;else head[row]=i;
        top=Math.max(top,row);
      }
    }

    for(let row=top;row>=0;row--)for(let i=head[row];i;i=link[i]){
      if(Y[i]<this.roof[Math.floor(X[i])])this.supportRow(engine,rt,i,X[i],Y[i],R[i-1],R);

      tag[i]=0xfffffffe;
    }
  }
}
