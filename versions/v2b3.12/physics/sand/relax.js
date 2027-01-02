import {Columns} from '../core/store.js';
const U=Uint32Array,F=Float64Array;

// Secondary, local position solve. A single contact can redirect a grain
// past its predicted neighbours. Re-bin only corrected endpoints and
// propagate to the next ring until the residual lies within the skin.
export class Relax extends Columns {
  constructor(){super({checked:U,bins:U,roof:F,room:F,load:F,up:U,link:U,order:U,next:U,prev:U,cell:U,seen:U,list:U,out:U,x:F,y:F});this.first=new U(0)}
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
    const active=this.seen;
    active.fill(0,0,g.size+1);
    rows.fill(0,0,w+1);head.fill(0,0,g.size+1);
    for(let k=1;k<=c.size;k++){
      if(Math.abs(c.x[k])<.7)continue;
      const i=c.x[k]*sign>0?c.j[k]:c.i[k];
      next[k]=head[i];head[i]=k;
      for(let end=0;end<2;end++){
        const j=end?c.j[k]:c.i[k];
        if(active[j])continue;
        active[j]=1;
        const x=Math.floor(g.x[j-1]);
        order[j]=rows[x];rows[x]=j;
        this.room[j]=(sign>0?engine.w-g.x[j-1]:g.x[j-1])-g.r[j-1];
        this.load[j]=1;
      }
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
        if(d>.036&&diff>.036){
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
    this.reserve(Math.max(n+1,Math.ceil(engine.h*16)+1,Math.ceil(engine.w)+4));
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
      if(residual<.024)continue;
      if(!mark[i]){queue[count++]=i;mark[i]=1}
      if(!mark[j]){queue[count++]=j;mark[j]=1}
    }
    if(!count)return;
    const side=this.side=Math.max(2*radius,2),stride=this.stride=Math.ceil(engine.w/side)+3;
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

    for(let k=0;k<e.size;k++){
      if(e.j[k]<0||e.y[k]<.42)continue;
      const i=e.i[k]-1,x=g.x[i],y=g.y[i],r=g.r[i];
      for(let j=Math.max(0,Math.floor(x-4*r));j<=Math.min(engine.w,x+4*r);j++){
        roof[j]=Math.min(roof[j],y-4*r);
      }

    }
    let input=queue,output=this.out;
    const X=this.x,Y=this.y,R=g.r,first=this.first,nextRow=this.next,checked=this.checked;
    // Stop repeating the same pairs when normal projections stall.
    // Once per step use a support sweep and then only revisit the moved
    // endpoints and the still unresolved contacts, not every awake disc.
    let best=Infinity,stalled=0,polish=false,residual=Infinity,energy=0;
    const soft=Math.max(.022,Math.min(.058,.046*radius));
    // A closing wall needs a collective redistribution early. In free
    // flow first let the pair solve settle the surface on its own.
    const driven=engine.left||engine.right;
    const reduction=driven ? .68 : .78;
    const finePasses=driven ? 1 : 2;
    const waveAt=driven ? 2 : 4;
    const patience=driven ? 3 : 4;
    for(let pass=0;count;pass++){
      if(pass){
        if(energy<best*reduction){best=energy;stalled=0}else stalled++;
        if(residual<=soft||pass>=2&&residual<radius*.08)break;
        if(!polish&&(pass>=waveAt||stalled>=2)){
          count=this.support(engine,rt,input,count);
          polish=true;best=Infinity;stalled=0;
        }else if(polish&&(stalled>=patience||residual<radius*.14))break;
      }
      const target=pass<finePasses ? .024 :
        polish ? Math.max(soft,Math.min(.11*radius,.12*residual)):soft;
      this.passes++;
      residual=energy=0;
      if(rt.frame.detail)rt.frame.relaxIterations++;
      let m=0;
      for(let p=0;p<count;p++){
        const i=input[p],cell=this.cell[i],r=R[i-1];
        checked[i]=pass+1;
        let xi=X[i],yi=Y[i];
        for(let a=cell-stride;a<=cell+stride;a+=stride)for(let k=a-1;k<=a+1;k++){
          for(let j=first[k];j;){
            const next=nextRow[j];
            // A moved endpoint is queued for the next wave. Never visit
            // the same pair from both ends of a single frontier.
            if(checked[j]!==pass+1){
              engine.checks++;
              const dx=xi-X[j],dy=yi-Y[j],rr=r+R[j-1],d=dx*dx+dy*dy;
              const skin=Math.min(target,rr*(polish?.07:.024));
              if(d<(rr-skin)*(rr-skin)){
                engine.candidates++;
                if(q.sleep[i]&&d<(rr-.09)**2)engine.awaken(i);
                if(q.sleep[j]&&d<(rr-.09)**2)engine.awaken(j);
                if(q.sleep[i]&&q.sleep[j]){j=next;continue}
                const len=Math.sqrt(d),depth=rr-len;
                if(depth>residual)residual=depth;
                const error=Math.max(0,depth-soft);
                energy+=error*error;
                let nx=len?dx/len:(g.x[i-1]>=g.x[j-1]?1:-1),ny=len?dy/len:0;
                // Two grains pinched against one face separate along
                // its tangent. Repeating an inward correction loses it
                // to the very next rigid projection.
                const tx=z.wallX[i],ty=z.wallY[i];

                if(tx*z.wallX[j]+ty*z.wallY[j]>.97){
                  const sign=ny*tx-nx*ty>0?1:-1;
                  nx=-sign*ty;ny=sign*tx;
                }
                // Pass compression through a blocked end instead of repeatedly
                // losing half of the displacement to a clamp. A small SOR
                // term acts on deep, slow residuals only (never on velocity).
                const h=R[j-1];
                const aWall=(Y[i]+r>=engine.h-.001&&ny>0)||(Y[i]<=r+.001&&ny<0);
                const bWall=(Y[j]+h>=engine.h-.001&&ny<0)||(Y[j]<=h+.001&&ny>0);
                let wi=q.im[i],wj=q.im[j];
                if(aWall)wi*=nx*nx;
                else if(tx||ty)wi*=Math.max(0,1-Math.min(0,nx*tx+ny*ty)**2);
                if(bWall)wj*=nx*nx;
                else if(z.wallX[j]||z.wallY[j])wj*=Math.max(0,1-Math.max(0,nx*z.wallX[j]+ny*z.wallY[j])**2);
                // A grain already displaced upward by several radii
                // should not receive each subsequent row's entire lift.
                // Keep the relative correction, share it toward the less
                // displaced end. Never feed this into the velocity pass.
                if(ny<-.3&&wj>0&&yi<g.y[i-1]+q.v[i]-2*r)wi*=.4;
                if(ny>.3&&wi>0&&Y[j]<g.y[j-1]+q.v[j]-2*h)wj*=.4;
                const total=pass>=5?depth+Math.min(.20*depth,.08*Math.min(r,h)):depth;
                const u=wi+wj?total*wi/(wi+wj):q.sleep[i]?0:q.sleep[j]?total:total*.5,v=total-u;
                xi=Math.max(r,Math.min(engine.w-r,xi+u*nx));
                yi=Math.max(r,Math.min(engine.h-r,yi+u*ny));
                this.move(j,Math.max(h,Math.min(engine.w-h,X[j]-v*nx)),Math.max(h,Math.min(engine.h-h,Y[j]-v*ny)));
                if(!q.sleep[i]&&mark[i]!==pass+2){mark[i]=pass+2;output[m++]=i}
                if(!q.sleep[j]&&mark[j]!==pass+2){mark[j]=pass+2;output[m++]=j}
              }
            }
            j=next;
          }
        }
        if(xi!==X[i]||yi!==Y[i])this.move(i,xi,yi);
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
  }
  // Ray exit through the supporting discs. The search radius is local:
  // never walk a vertical stack to deposit one grain on its far side.
  clearance(x,y,r,u,v,best,R,w,start){
    let t=start;
    const S=this.stride,X=this.x,Y=this.y;
    while(t<best){
      const a=x+t*u,b=y+t*v;
      if(a<r||a>w-r||b<r-1e-8)return Infinity;
      const cell=1+Math.floor(a/this.side)+S*(1+Math.floor(b/this.side));
      const prev=t;
      for(let l=cell-S;l<=cell+S;l+=S)for(let k=l-1;k<=l+1;k++)for(let j=this.first[k];j;j=this.next[j]){
        if(this.seen[j]===0xffffffff||this.seen[j]!==0xfffffffe&&Y[j]<y)continue;
        const dx=a-X[j],dy=b-Y[j],radius=r+R[j-1]-.024;
        const depth=radius*radius-dx*dx-dy*dy;
        if(depth<1e-9)continue;
        const dot=dx*u+dy*v;
        t=Math.max(t,prev-dot+Math.sqrt(dot*dot+depth));
        if(t>=best)return Infinity;
      }
      if(t===prev)return t;
    }
    return Infinity;
  }
  supportRow(engine,rt,i,x,y,r,R){
    const g=engine.s.sand,q=engine.q,z=engine.state;
    const X=this.x,Y=this.y,S=this.stride,col=1+Math.floor(x/this.side);
    const a=i-1,old=y;
    // Carry motion up the support graph. Sum only consecutive chords,
    // never jump to the top of a remote layer. The surface may expand
    // diagonally before the next row receives the residual.
    const travel=Math.abs(q.u[i])+Math.abs(z.cx[i]);
    const span=r*7+Math.min(r*4,travel);
    // Discount earlier upward corrections, not incoming velocity.
    const limit=Math.max(r,Math.min(y,g.y[a]+q.v[i]-span));
    let last=Infinity,side=0,sx=0,sy=0,over=0;
    while(y<last&&y>limit){
      last=y;
      const cell=col+S*(1+Math.floor(y/this.side));
      for(let t=cell-S;t<=cell+S;t+=S)for(let k=t-1;k<=t+1;k++){
        for(let j=this.first[k];j;j=this.next[j]){
          if(this.seen[j]===0xffffffff||this.seen[j]!==0xfffffffe&&Y[j]<old)continue;
          const dx=x-X[j],dy=y-Y[j],dist=r+R[j-1]-.024;
          if(dx*dx+dy*dy>=dist*dist)continue;
          if(y===old){
            sx=dx;sy=dy;over=dist*dist-dx*dx-dy*dy;
            if(over<r*r*.04)continue;
          }
          y=Math.max(limit,Y[j]-Math.sqrt(dist*dist-dx*dx));
          side=dx;
        }
      }
    }
    const lift=old-y;
    if(lift<.012)return;
    if(lift>.3*r){
      let best=lift,u=0,v=0;
      const wx=z.wallX[i],wy=z.wallY[i];
      const sign=side<0?-1:1;
      // Reaching the search limit does not certify a free spot.
      // Permit a longer verified side exit in that case.
      if(wy>0||y===limit)best=span;
      for(let k=0;k<4;k++){
        const dx=(k&1?-sign:sign)*(k<2?.8:1),dy=k<2?-.6:0;
        if(dx*wx+dy*wy<-.001)continue;
        // The first blocking disc gives a lower bound for each exit.
        const dot=sx*dx+sy*dy;
        if(best*(best+2*dot)<=over)continue;
        const t=this.clearance(x,old,r,dx,dy,best,R,engine.w,Math.sqrt(dot*dot+over)-dot);
        if(t>=best)continue;
        const xx=x+dx*t,yy=old+dy*t;
        if(!this.up[1+Math.floor(xx/this.side)]||yy>=this.roof[Math.floor(xx)])continue;
        best=t;u=dx;v=dy;
        if(t<.35*r)break;
      }
      if(u){x+=best*u;y=old+best*v}
    }
    z.cx[i]=x-g.x[a]-q.u[i];z.cy[i]=y-g.y[a]-q.v[i];
    if(rt.index.tree.root&&(z.near[i]||Math.abs(z.cx[i]+q.u[i]-q.dx[i])>.81||
        Math.abs(z.cy[i]+q.v[i]-q.dy[i])>.81))engine.recheck(rt,i);
    this.move(i,Math.max(r,Math.min(engine.w-r,g.x[a]+q.u[i]+z.cx[i])),
      Math.max(r,Math.min(engine.h-r,g.y[a]+q.v[i]+z.cy[i])));
  }
  // Visit only columns reached by the residual frontier. The main
  // linked grid stays live; tag settled entries instead of clearing it.
  support(engine,rt,list,count){
    const g=engine.s.sand,R=g.r,q=engine.q;
    const X=this.x,Y=this.y,S=this.stride;
    // Smaller buckets keep insertion cost low when many rows are
    // almost level. Compare full precision inside each bucket.
    const scale=16;

    const head=this.bins,link=this.order,tag=this.seen,band=this.up;

    head.fill(0,0,Math.ceil(engine.h*scale)+1);band.fill(0,0,S);
    for(let p=0;p<count;p++){
      this.checked[list[p]]=0xffffffff;
      const cell=this.cell[list[p]],x=cell%S,bottom=1+Math.floor(cell/S);
      band[x-1]=Math.max(band[x-1],bottom);
      band[x]=Math.max(band[x],bottom);
      band[x+1]=Math.max(band[x+1],bottom);
    }
    // Revisit only bands reached by the residual and their immediate halo.
    let top=0;
    for(let x=1;x<S-1;x++)if(band[x]){
      for(let y=1;y<=band[x];y++)for(let i=this.first[x+y*S];i;i=this.next[i]){
        if(q.sleep[i]){tag[i]=0xfffffffe;continue}
        const row=Math.floor(Y[i]*scale);
        let j=head[row],prev=0;
        while(j&&(Y[j]>Y[i]||Y[j]===Y[i]&&j>i)){prev=j;j=link[j]}
        link[i]=j;tag[i]=0xffffffff;
        if(prev)link[prev]=i;else head[row]=i;
        top=Math.max(top,row);
      }
    }

    for(let row=top;row>=0;row--)for(let i=head[row];i;i=link[i]){
      if(Y[i]<this.roof[Math.floor(X[i])]){
        const x=X[i],y=Y[i];
        this.supportRow(engine,rt,i,x,y,R[i-1],R);
        if((X[i]!==x||Y[i]!==y)&&this.checked[i]!==0xffffffff)list[count++]=i;
      }

      tag[i]=0xfffffffe;
    }
    return count;
  }
}
