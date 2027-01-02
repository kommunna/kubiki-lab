import {Columns} from '../core/store.js';
const U=Uint32Array;

// A reservation is a temporary estimate of free area, not a change of
// particle representation. Each link hands its occupant to the next site.
// Only excess volume travels the entire path, never a single projected grain.
export class Outlets extends Columns {
  constructor(){
    super({owner:U,blocker:U,wall:Uint8Array,closed:Uint8Array,visited:U,queue:U,from:U,extra:U,site:U,moved:U,ids:U,cost:Float64Array,level:U});
    this.offset=new Int32Array(8);
    this.serial=this.visit=0;
  }
  prepare(e,pitch){
    const cols=Math.max(1,Math.floor(e.w/pitch)),rows=Math.max(1,Math.floor(e.h/pitch));
    const W=this.W=cols+2,H=rows+2,N=W*H;
    this.reserve(Math.max(N,e.size+1));
    this.H=H;this.sx=e.w/cols;this.sy=e.h/rows;
    const o=this.offset;
    o[0]=1;o[1]=-1;o[2]=W;o[3]=-W;o[4]=W+1;o[5]=W-1;o[6]=1-W;o[7]=-1-W;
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
    if(!this.serial){this.moved.fill(0);this.serial=1}
    this.count=0;
  }
  route(k,i,x,y){
    const {W,offset,wall,owner,cost,level,queue,visited,from,sx,sy}=this;
    if(this.closed[k])return false;
    if(!this.owner[k]){
      this.ids[this.count++]=i;this.moved[i]=this.serial;
      this.site[i]=k;this.owner[k]=i;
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
        const dx=p%W-.5-x[id]/sx,dy=Math.floor(p/W)-.5-y[id]/sy;
        for(let l=0;l<4;l++){
          const cell=p+offset[l];
          if(wall[cell])continue;
          const seen=visited[cell]===stamp;
          if(seen&&level[cell]!==depth)continue;
          const work=cost[p]+(l===0?dx:l===1?-dx:l===2?dy:-dy);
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
    while(true){
      const p=from[target],id=target===k?i:owner[p];
      if(this.moved[id]!==this.serial){
        this.moved[id]=this.serial;this.ids[this.count++]=id;
      }
      this.site[id]=target;owner[target]=id;
      if(target===k)break;
      target=p;
    }
    return true;
  }
  // A tool can seal the last outlet of a corner within one CCD
  // segment. The final lattice then has a disconnected pocket. Trace
  // the grain along the edge to the lip of that same moving tool.
  escape(e,k){
    const j=e.held,b=e.s.rigid;
    // Only a single convex moving face may close a slit. Do not jump
    // through another object, across a concave outline or into its hole.
    if(j<0||b.fixed[j]||b.geometry[j])return 0;
    const {W,wall,sx,sy}=this;
    const u=k%W,v=Math.floor(k/W),x=(u-.5)*sx,y=(v-.5)*sy;
    const reach=b.radius[j]+3*e.radius;
    if(Math.abs(x-b.x[j])>reach||Math.abs(y-b.y[j])>reach)return 0;
    if(x>reach&&x<e.w-reach&&y>reach&&y<e.h-reach)return 0;
    const vertical=Math.min(x,e.w-x)<Math.min(y,e.h-y);
    const dir=vertical?(y>e.h*.5?-W:W):(x>e.w*.5?-1:1);
    const stride=vertical?sy:sx;
    const max=Math.min(Math.ceil(2*reach/stride),
      vertical?(dir<0?v-1:this.H-2-v):(dir<0?u-1:W-2-u));
    let blocked=false;
    for(let n=1;n<=max;n++){
      const target=k+n*dir;
      if(wall[target]){
        if(this.blocker[target]!==j+1)return 0;
        blocked=true;
      }
      else if(blocked)return target;
    }
    return 0;
  }
  // Different injections can keep carrying the same grain. Hand
  // a long displacement to a nearer occupant on an open section of
  // the route. No site is added or deleted, no velocity is injected.
  share(x,y){
    const {W,wall,owner,site,sx,sy,ids,moved,serial}=this;
    for(let n=0;n<this.count;n++){
      const i=ids[n],a=x[i],b=y[i];
      let k=site[i],tx=(k%W-.5)*sx,ty=(Math.floor(k/W)-.5)*sy;
      let dx=tx-a,dy=ty-b,d=dx*dx+dy*dy;
      while(d>25*sx*sx){
        const wide=Math.abs(dx)>Math.abs(dy);
        const dir=wide?(dx<0?1:-1):(dy<0?W:-W);
        const distance=Math.round(.5*(wide?Math.abs(dx)/sx:Math.abs(dy)/sy));
        let best=d,h=0;
        for(let l=1;l<=distance;l++){
          const cell=k+l*dir,j=owner[cell];
          if(wall[cell]||!j)break;
          const u=wide?tx+dir*l*sx:tx,v=wide?ty:ty+dir/W*l*sy;
          // Only exchange along the open strip. Both new travel
          // lengths must shrink below the old maximum.
          const slow=(u-a)**2+(v-b)**2,fast=(tx-x[j])**2+(ty-y[j])**2;
          const peak=Math.max(slow,fast);
          if(peak>=best||slow+fast>=d+(u-x[j])**2+(v-y[j])**2)continue;
          best=peak;h=cell;
        }
        if(!h)break;
        const j=owner[h];
        if(moved[j]!==serial){ids[this.count++]=j;moved[j]=serial}
        owner[h]=i;owner[k]=j;site[i]=h;site[j]=k;
        k=h;tx=(h%W-.5)*sx;ty=(Math.floor(h/W)-.5)*sy;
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
      let best=Infinity,dest=0;
      for(let n=0;n<8;n++){
        const j=k+offset[n];
        if(wall[j])continue;
        if(n>=4&&e.batch.multi&&(wall[k+(offset[n]>0?W:-W)]||wall[k+(n%2?-1:1)]))continue;
        const dx=(j%W-.5)*sx-x[i],dy=(Math.floor(j/W)-.5)*sy-y[i];
        const cost=dx*dx+dy*dy+(owner[j]?pitch*pitch*6:0);
        if(cost<best){best=cost;dest=j}
      }
      if(dest&&!owner[dest]){
        owner[dest]=i;site[i]=dest;
        if(!q.sleep[i]&&(wall[k]||e.state.near[i])){
          this.moved[i]=this.serial;this.ids[this.count++]=i;
        }
        continue
      }
      if(wall[k]){
        if(!dest)dest=this.escape(e,k);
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
      if(this.route(site[i],i,x,y))routes++;
      else{
        const t=this.escape(e,site[i]);
        if(t&&this.route(t,i,x,y))routes++;
      }
    }
    if(routes)this.share(x,y);
    for(let a=0;a<this.count;a++){
      const i=this.ids[a],k=site[i];
      if(q.sleep[i])e.awaken(i);
      e.state.loose[i]=1;
      x[i]=(k%W-.5)*sx;y[i]=(Math.floor(k/W)-.5)*sy;
    }
    return routes;
  }
}
