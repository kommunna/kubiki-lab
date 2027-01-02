// Confirm a path to ground in the final pose, independently of contact
// order. Never use mere proximity, or a neighbour still falling, as a root.
export class Rest {
  constructor(){
    this.work=new Uint32Array(0);
    this.lowerFirst=(a,b)=>this.g.y[b-1]-this.g.y[a-1];
  }
  // A crest rolls only if its downhill arc is actually clear. A narrow
  // socket can have no lateral contacts within the solver skin this tick.
  rim(e,i){
    this.g=e.s.sand;this.e=e;this.rimOnly=true;this.flanks=0;
    e.grid.query(i,e.q,this);
    this.rimOnly=false;
    return this.flanks;
  }
  settle(e){
    if(e.completed%12!==11||!e.active||e.active>e.size*.48||e.dense&&e.driver.compressed||e.s.gravityX||e.gravity<=0)return;
    const {q,state:z,bed}=e,g=e.s.sand;
    if(this.work.length<g.size)this.work=new Uint32Array(g.capacity);
    this.g=g;this.e=e;
    let n=0;
    for(let a=0;a<e.awakeCount;a++){
      const i=e.awake[a];
      if(q.sleep[i]||z.quiet[i]<12||z.near[i]||bed.pathLoad[i]||
         (g.vx[i-1]**2+g.vy[i-1]**2)*e.dt**2>.0016)continue;
      this.work[n++]=i;
    }
    // A lower disc is always earlier. Changes above the last supporting
    // chord never affect the outcome of the current flood.
    if(!n)return;
    this.work.subarray(0,n).sort(this.lowerFirst);
    for(let a=0;a<n;a++){
      const i=this.work[a];
      this.seat=0;this.support=0;this.flanks=0;this.pressed=false;this.sides=0;
      e.grid.query(i,q,this);
      if(this.pressed||!this.support)continue;
      const wall=g.x[i-1]<=g.r[i-1]+.01?1:g.x[i-1]>=e.w-g.r[i-1]-.01?2:0;
      if((this.sides|wall)!==3&&((this.flanks|wall)!==3||this.seat<.36)&&
         !(g.bond[i-1]&&g.bond[this.support-1]&&this.seat>=.36+.49*q.flow[i]))continue;
      e.sleepOn(i,this.support);
      e.active--;
    }
  }
  test(i,j,q){
    if(i===j)return;
    const g=this.g,a=i-1,b=j-1,dx=g.x[b]-g.x[a],dy=g.y[b]-g.y[a],r=g.r[a]+g.r[b];
    const d=dx*dx+dy*dy;
    if(this.rimOnly){
      if(Math.abs(dx)>.58*r&&d<(1.115*r)**2)this.flanks|=dx<0?1:2;
      return;
    }
    if(d<(r-.12)**2)this.pressed=true;
    if(d>(r+.045)**2||!q.sleep[j]&&this.e.state.quiet[j]<12)return;
    const side=dx<0?1:2;
    if(Math.abs(dx)>.42*r)this.flanks|=side;
    if(!q.sleep[j]||dy<=.33*r||d<(r-.095)**2)return;
    this.sides|=side;
    if(dy/r>this.seat){this.support=j;this.seat=dy/r}
  }
}
