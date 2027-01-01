import {Columns} from '../core/store.js';
const U=Uint32Array;

// A reservation is a temporary estimate of free area, not a change of
// particle representation. Each link hands its occupant to the next site.
// Only excess volume travels the entire path, never a single projected grain.
export class Outlets extends Columns {
  constructor(){
    super({owner:U,blocker:U,wall:Uint8Array,closed:Uint8Array,visited:U,queue:U,from:U,extra:U,site:U,moved:U,ids:U,load:U});
    this.offset=new Int32Array(8);
    this.serial=this.visit=0;
    this.orders=new Int32Array(32);
  }
  prepare(e,pitch){
    const cols=Math.max(1,Math.floor(e.w/pitch)),rows=Math.max(1,Math.floor(e.h/pitch));
    const W=this.W=cols+2,H=rows+2,N=W*H;
    this.reserve(Math.max(N,e.size+1));
    this.H=H;this.sx=e.w/cols;this.sy=e.h/rows;
    const o=this.offset;
    o[0]=1;o[1]=-1;o[2]=W;o[3]=-W;o[4]=W+1;o[5]=W-1;o[6]=1-W;o[7]=-1-W;
    // Precompute the eight permutations once per lattice shape.
    if(this.orderWidth!==W){
      this.orderWidth=W;
      for(let flip=0;flip<2;flip++)for(let first=0;first<4;first++){
        for(let u=0;u<4;u++){
          const t=u===0?first:u===first?0:u;
          this.orders[flip*16+first*4+u]=o[t<2?t^flip:t];
        }
      }
    }
    this.divert=e.batch.multi;
    this.closed.fill(0,0,N);this.owner.fill(0,0,N);this.load.fill(0,0,N);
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
  route(k,i){
    const {W,offset,orders,wall,owner,load,queue,visited,from}=this;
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
    visited[k]=stamp;queue[0]=k;
    let stop=1,target=0;
    for(let n=0;n<stop&&!target;){
      const last=stop;
      let best=Infinity;
      // Reverse the horizontal preference from one injection to the
      // next. Prefer less travelled branches of the same search ring.
      const flip=this.divert?stamp&1:0;
      for(;n<last;n++){
        const p=queue[n];
        let order=0;
        // A single simple tool has no competing fronts. Keep its cheap
        // horizontal-first traversal and avoid four extra loads per site.
        if(this.divert){
          let first=0,least=load[p+offset[flip]];
          if(load[p+offset[1-flip]]<least){first=1;least=load[p+offset[1-flip]]}
          if(least&&load[p+W]<least){first=2;least=load[p+W]}
          if(least&&load[p-W]<least)first=3;
          order=flip*16+first*4;
        }
        for(let u=order;u<order+4;u++){
          const step=orders[u],j=p+step;
          if(visited[j]===stamp||wall[j])continue;
          visited[j]=stamp;from[j]=p;
          if(owner[j])queue[stop++]=j;
          else{
            const cost=load[p]+(step===W?-1:step===-W?1:0);
            if(cost<best){best=cost;target=j}
          }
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
      this.site[id]=target;owner[target]=id;load[target]++;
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
      if(this.route(site[i],i))routes++;
      else{
        const t=this.escape(e,site[i]);
        if(t&&this.route(t,i))routes++;
      }
    }
    for(let a=0;a<this.count;a++){
      const i=this.ids[a],k=site[i];
      if(q.sleep[i])e.awaken(i);
      x[i]=(k%W-.5)*sx;y[i]=(Math.floor(k/W)-.5)*sy;
    }
    return routes;
  }
}
