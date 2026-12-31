import {Columns} from '../core/store.js';
const U=Uint32Array,F=Float64Array;

// Follow the compressive component of a lateral impact, consuming gaps
// along the path. Do not wake an entire support group on a gravity tick.
export class Wave extends Columns {
  constructor(){super({queue:U,reach:F,sign:F})}
  begin(engine){
    this.e=engine;this.size=0;this.reserve(engine.s.sand.size+1);
  }
  emit(i,dx){
    if(Math.abs(dx)<=.025||this.sign[i])return;
    this.sign[i]=Math.sign(dx);this.reach[i]=Math.abs(dx);
    this.queue[this.size++]=i;
  }
  run(){
    const e=this.e,q=e.q;
    for(let n=0;n<this.size;n++){
      const i=this.queue[n];
      if(q.sleep[i]){
        e.awaken(i);
        q.v[i]=q.dy[i]=e.gravity*e.dt*e.dt;
      }
      e.grid.query(i,q,this);
    }
    for(let n=0;n<this.size;n++)this.sign[this.queue[n]]=0;
  }
  test(i,j){
    if(this.sign[j])return;
    const g=this.e.s.sand,sign=this.sign[i];
    const x=(g.x[j-1]-g.x[i-1])*sign,y=g.y[j-1]-g.y[i-1],r=g.r[i-1]+g.r[j-1];
    if(x<=0||Math.abs(y)>.7*r)return;
    const d=Math.sqrt(x*x+y*y),gap=Math.max(0,d-r);
    if(gap>1.62)return;
    this.emit(j,sign*(this.reach[i]*x/d-gap));
  }
}
