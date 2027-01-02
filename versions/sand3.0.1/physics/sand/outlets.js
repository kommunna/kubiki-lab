import {Columns} from '../core/store.js';
const U=Uint32Array;
const stepX=new Int8Array([1,-1,0,0,1,-1,1,-1]);
const stepY=new Int8Array([0,0,1,-1,1,1,-1,-1]);

// Routes share a single map of volume reservations. Work on this map
// exclusively until all paths are known. The work list contains unique
// cells, including new outlets; each has one final owner and one write.
export class Outlets extends Columns {
  constructor(){
    super({owner:U,blocker:U,wall:Uint8Array,closed:Uint8Array,visited:U,queue:U,from:U,extra:U,site:U,marked:U,patch:U,cost:Float64Array,level:U});
    this.offset=new Int32Array(8);
    this.serial=this.visit=0;
  }
  prepare(e,pitch){
    const cols=Math.max(1,Math.floor(e.w/pitch)),rows=Math.max(1,Math.floor(e.h/pitch));
    const W=this.W=cols+2,H=rows+2,N=W*H;
    this.reserve(Math.max(N,e.size+1));
    this.H=H;this.sx=e.w/cols;this.sy=e.h/rows;
    const o=this.offset;
    for(let i=0;i<8;i++)o[i]=stepX[i]+W*stepY[i];
    this.closed.fill(0,0,N);this.owner.fill(0,0,N);
    const wall=this.wall;
    wall.fill(0,0,N);wall.fill(1,0,W);wall.fill(1,N-W,N);
    for(let i=W;i<N;i+=W)wall[i]=wall[i-1]=1;
    const b=e.s.rigid;
    for(let j=0;j<b.size;j++){
      const x=b.x[j],y=b.y[j],c=b.cos[j],s=b.sin[j],r=b.radius[j]+e.radius;
      const l=Math.max(1,1+Math.floor((x-r)/this.sx)),t=Math.max(1,1+Math.floor((y-r)/this.sy));
      const h=Math.min(cols,1+Math.floor((x+r)/this.sx)),d=Math.min(rows,1+Math.floor((y+r)/this.sy));
      for(let v=t;v<=d;v++)for(let u=l;u<=h;u++){
        const dx=(u-.5)*this.sx-x,dy=(v-.5)*this.sy-y;
        if(e.surface.distance(e.s,j,c*dx+s*dy,c*dy-s*dx)<e.radius){
          const k=u+v*W;
          this.blocker[k]=wall[k]?0:j+1;
          wall[k]=1;
        }
      }
    }
    this.serial=(this.serial+1)>>>0;
    if(!this.serial){this.marked.fill(0);this.serial=1}
    this.count=0;
  }
  route(k,i,x,y){
    const {W,offset,wall,owner,cost,level,queue,visited,from,sx,sy}=this;
    if(this.closed[k])return false;
    if(!this.owner[k]){
      this.patch[this.count++]=k;this.marked[k]=this.serial;
      this.owner[k]=i;
      return true;
    }
    // Flood locally to the first free ring. The path can turn around a
    // corner; a squeezed row is never required to climb the whole wall.
    this.visit=(this.visit+1)>>>0;
    if(!this.visit){visited.fill(0);this.visit=1}
    const stamp=this.visit;
    visited[k]=stamp;queue[0]=k;cost[k]=0;level[k]=0;
    let stop=1,target=0,depth=0;
    // Dynamic programming on successive open rings. The incremental
    // cost of moving one site is proportional to the displacement
    // already accumulated along that axis. Distribute repeated pushes
    // over nearby rows instead of using one carrier across the pile.
    for(let n=0;n<stop&&!target;){
      const last=stop;
      let best=Infinity;
      depth++;
      for(;n<last;n++){
        const p=queue[n],id=owner[p];
        const dx=p%W-.5-x[id-1]/sx,dy=Math.floor(p/W)-.5-y[id-1]/sy;
        // The marginal cost grows faster on an already loaded route.
        const strain=1+.1*(dx*dx+dy*dy);
        for(let l=0;l<4;l++){
          const cell=p+offset[l];
          if(wall[cell])continue;
          const seen=visited[cell]===stamp;
          if(seen&&level[cell]!==depth)continue;
          const work=cost[p]+(.5+(l===0?dx:l===1?-dx:l===2?dy:-dy))*strain;
          if(seen&&work>=cost[cell])continue;
          cost[cell]=work;from[cell]=p;
          if(!seen){
            visited[cell]=stamp;level[cell]=depth;
            if(owner[cell])queue[stop++]=cell;
          }
          if(!owner[cell]&&work<best){best=work;target=cell}
        }
      }
    }
    if(!target){
      // A route only fills an empty site. A sealed component therefore
      // stays full until the next pose, even for thousands of extras.
      for(let n=0;n<stop;n++)this.closed[queue[n]]=1;
      return false;
    }
    // Relay one volume unit along the path. Store the affected cells
    // once; final occupancy is balanced before any grain can move.
    let length=0;
    for(let t=target;t!==k;t=from[t])queue[length++]=t;
    let carry=i;
    const {serial,marked,patch}=this;
    for(let cell=k;;cell=queue[--length]){
      const old=owner[cell];
      if(old){
        const step=queue[length-1]-cell,du=Math.abs(step)===1?step:0,dv=du?0:Math.sign(step);
        if((x[carry-1]-x[old-1])*du*sx+(y[carry-1]-y[old-1])*dv*sy>0)continue;
      }
      if(marked[cell]!==serial){marked[cell]=serial;patch[this.count++]=cell}
      owner[cell]=carry;
      if(!length)break;
      carry=old;
    }
    return true;
  }
  // A tool can seal the last outlet of a corner within one CCD
  // segment. The final lattice then has a disconnected pocket. Trace
  // the grain along the edge to the lip of that same moving tool.
  escape(e,k,i){
    const j=e.held,b=e.s.rigid;
    // Only a single convex moving face may close a slit. Do not jump
    // through another object, across a concave outline or into its hole.
    if(j<0||b.fixed[j]||b.geometry[j])return 0;
    const {W,wall,sx,sy}=this;
    const u=k%W,v=Math.floor(k/W),x=(u-.5)*sx,y=(v-.5)*sy;
    const reach=b.radius[j]+3*e.radius;
    if(Math.abs(x-b.x[j])>reach||Math.abs(y-b.y[j])>reach)return 0;
    if(x>reach&&x<e.w-reach&&y>reach&&y<e.h-reach)return 0;
    // A closing slit has two tangential exits. Choosing the one
    // towards the centre of the world can cross an entire moving blade.
    // Rank exits from the pre-sweep pose, reject unrelated blockers.
    const g=e.s.sand,px=g.x[i-1],py=g.y[i-1];
    let best=Infinity,dest=0;
    for(let side=0;side<4;side++){
      const dir=this.offset[side],stride=side<2?sx:sy;
      let blocked=false;
      for(let d=1;d*stride<=2*reach;d++){
        const cell=k+d*dir,tx=x+stepX[side]*d*sx,ty=y+stepY[side]*d*sy;
        if(tx<=0||ty<=0||tx>=e.w||ty>=e.h)break;
        if(wall[cell]){
          if(this.blocker[cell]!==j+1)break;
          blocked=true;
        }else if(blocked){
          const cost=(tx-px)**2+(ty-py)**2;
          if(cost<best){best=cost;dest=cell}
          break;
        }else if(!this.closed[cell])break;
      }
    }
    return dest;
  }
  // Balance the net demand where paths merge. Exchanges preserve
  // occupied volume. Follow the more expensive of the two assignments
  // until neither one can be improved along an unobstructed ray.
  share(x,y){
    const {W,wall,owner,sx,sy,patch,marked,serial}=this;
    for(let n=0;n<this.count;n++){
      let k=patch[n],i=owner[k],a=x[i-1],b=y[i-1];
      let tx=(k%W-.5)*sx,ty=(Math.floor(k/W)-.5)*sy;
      let dx=tx-a,dy=ty-b,d=dx*dx+dy*dy;
      while(d>16*sx*sx){
        let best=d,h=0;
        // Try a relay in either row, including a bend along a sloping
        // obstacle. The candidate must shorten the longer trip and keep
        // reducing the sum of fourth powers of the displacement.
        for(let axis=0;axis<8;axis++){
          const ox=this.offset[axis],du=stepX[axis],dv=stepY[axis];
          const dot=-dx*du*sx-dy*dv*sy;
          if(dot<=0)continue;
          const distance=Math.ceil(dot/(du*du*sx*sx+dv*dv*sy*sy));
          let cell=k;
          for(let l=1;l<=distance;l++){
            if(axis>=4&&(wall[cell+du]||wall[cell+dv*W]))break;
            cell+=ox;
            const j=owner[cell];
            if(wall[cell]||!j)break;
            const u=tx+l*du*sx,v=ty+l*dv*sy;
            const slow=(u-a)**2+(v-b)**2;
            if(slow>=best)continue;
            const fast=(tx-x[j-1])**2+(ty-y[j-1])**2;
            if(fast>=best)continue;
            const prev=(u-x[j-1])**2+(v-y[j-1])**2;
            if(slow*slow+fast*fast>=d*d+prev*prev)continue;
            best=Math.max(slow,fast);h=cell;
          }
        }
        if(!h)break;
        const j=owner[h];
        if(marked[h]!==serial){patch[this.count++]=h;marked[h]=serial}
        owner[h]=i;owner[k]=j;
        const nx=(h%W-.5)*sx,ny=(Math.floor(h/W)-.5)*sy;
        if((nx-a)**2+(ny-b)**2<(tx-x[j-1])**2+(ty-y[j-1])**2){
          i=j;a=x[j-1];b=y[j-1];
        }else{k=h;tx=nx;ty=ny}
        dx=tx-a;dy=ty-b;d=dx*dx+dy*dy;
      }
    }
  }
  distribute(e,x,y,pitch){
    this.prepare(e,pitch);
    const {W,sx,sy,offset,wall,site,owner,extra}=this;
    const q=e.q,g=e.s.sand;
    let m=0;
    for(let i=1;i<=g.size;i++){
      const k=1+Math.floor(x[i]/sx)+W*(1+Math.floor(y[i]/sy));
      site[i]=k;
      if(wall[k]||owner[k])extra[m++]=i;
      else owner[k]=i;
    }
    let busy=0;
    for(let a=0;a<m;a++){
      const i=extra[a],k=site[i];
      const column=k%W-.5,row=Math.floor(k/W)-.5;
      const travelX=e.state.hitBody[i]?x[i]-g.x[i-1]:0;
      const travelY=e.state.hitBody[i]?y[i]-g.y[i-1]:0;
      let best=Infinity,dest=0;
      for(let n=0;n<8;n++){
        const j=k+offset[n];
        if(wall[j])continue;
        if(n>=4&&e.driver.multi&&(wall[k+stepY[n]*W]||wall[k+stepX[n]]))continue;
        const dx=(column+stepX[n])*sx-x[i],dy=(row+stepY[n])*sy-y[i];
        // Include prior tool travel when two neighboring sites are
        // open. Prefer sliding along the lip to ejecting a grain twice.
        const paid=dx*travelX+dy*travelY;
        const cost=dx*dx+dy*dy+Math.max(0,paid)+(owner[j]?pitch*pitch*6:0);
        if(cost<best){best=cost;dest=j}
      }
      if(dest&&!owner[dest]){
        owner[dest]=i;site[i]=dest;
        if(!q.sleep[i]&&(wall[k]||e.state.near[i])){
          this.marked[dest]=this.serial;this.patch[this.count++]=dest;
        }
        continue
      }
      if(wall[k]){
        if(!dest)dest=this.escape(e,k,i);
        if(!dest)continue;
        site[i]=dest;
      }
      // Leave small packing irregularities to the disc contacts.
      if(!wall[k]&&!e.state.hitBody[i]){
        // A pitch cell can contain two non-intersecting discs. Do not
        // inject that discretisation error into a remote pressure path.
        const j=owner[k],dx=x[i]-x[j],dy=y[i]-y[j];
        if(q.sleep[i]||dx*dx+dy*dy>(.85*(g.r[i-1]+g.r[j-1]))**2)continue;
      }
      extra[busy++]=i;
    }
    let routes=0;
    for(let a=0;a<busy;a++){
      const i=extra[a];
      if(this.route(site[i],i,g.x,g.y))routes++;
      else{
        const t=this.escape(e,site[i],i);
        if(t&&this.route(t,i,g.x,g.y))routes++;
      }
    }
    if(routes)this.share(g.x,g.y);
    for(let a=0;a<this.count;a++){
      const k=this.patch[a],i=owner[k];
      if(q.sleep[i])e.awaken(i);
      // Cells are one-based. Zero denotes a pure position transfer
      // until the next distribution, so commit cannot add launch energy.
      site[i]=0;
      e.state.loose[i]=1;
      const tx=(k%W-.5)*sx,ty=(Math.floor(k/W)-.5)*sy;
      // Preserve the subcell offset of a travelling grain when the
      // reservation is clear. Only remove the excess swept volume.
      if((e.driver===e.field||e.batch.hybrid.choice==='auto'||e.batch.hybrid.choice==='bulk')&&!e.state.near[i]){
        const dx=tx-x[i],dy=ty-y[i];
        const w=Math.min(.35,.52*pitch/Math.sqrt(dx*dx+dy*dy));
        x[i]=tx-w*dx;y[i]=ty-w*dy;
      }else{x[i]=tx;y[i]=ty}
    }
    return routes;
  }
}
