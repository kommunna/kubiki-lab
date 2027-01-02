import {Columns} from '../core/store.js';

const start=Math.tan(38*Math.PI/180), stop=Math.tan(31*Math.PI/180);
const pitch=3.08; // .154 of a standard block in engine coordinates

// Surface strips in the gravity frame. Only sample active contacts and
// their immediate sleeping neighbours. A gap breaks the slope estimate.
export class Slopes extends Columns {
  constructor(){
    super({height:Float64Array,top:Uint32Array,strip:Uint32Array,
      stamp:Float64Array,direction:Int8Array,level:Float64Array});
    this.time=0;
  }
  begin(e){
    const x=e.s.gravityX||0,y=e.gravity;
    const a=this.a=Math.hypot(x,y);
    this.time++;this.size=0;
    if(!a)return;
    const gx=this.gx=x/a,gy=this.gy=y/a;
    this.origin=Math.min(0,gy*e.w)+Math.min(0,-gx*e.h);
    this.reserve(2+Math.ceil((Math.abs(gy)*e.w+Math.abs(gx)*e.h)/pitch));
    this.g=e.s.sand;
  }
  sample(i){
    const g=this.g,j=i-1;
    if(!this.a||g.weight[j]<1||g.vx[j]**2+g.vy[j]**2>pitch*pitch*140)return;
    const k=Math.floor((g.x[j]*this.gy-g.y[j]*this.gx-this.origin)/pitch);
    const v=g.x[j]*this.gx+g.y[j]*this.gy-g.r[j];
    if(this.stamp[k]!==this.time){
      if(this.stamp[k]!==this.time-1){
        this.direction[k]=0;this.level[k]=Infinity;
      }
      this.stamp[k]=this.time;this.strip[this.size++]=k;
    }else if(v>=this.height[k])return;
    this.height[k]=v;this.top[k]=i;
  }
  release(e){
    const {g,gx,gy,height:h,stamp,time}=this;
    for(let n=0;n<this.size;n++){
      const k=this.strip[n],i=this.top[k],j=i-1;
      // Only surface strips observed by an active contact are sampled.
      // A crest may have just gone to sleep before the slope test.
      const z=e.state,loose=z.loose[i]&&!z.child[i];
      if((e.q.sleep[i]&&!loose)||z.near[i]||e.bed.pathLoad[i])continue;
      let grade=0,dir=0;
      for(let d=-1;d<=1;d+=2){
        if(stamp[k+d]!==time||stamp[k+d*2]!==time||stamp[k+d*3]!==time||stamp[k+d*4]!==time)continue;
        const a=h[k+d],b=h[k+2*d],c=h[k+3*d],f=h[k+4*d];
        if(Math.max(Math.abs(h[k]-a),Math.abs(a-b),Math.abs(b-c),Math.abs(c-f))>pitch*4.5)continue;
        const slope=(2*(f-h[k])+c-a)/(10*pitch);
        if(slope>grade&&slope>=(this.direction[k]===d?stop:start)*(1+1.35*g.bond[j])){
          grade=slope;dir=d;
        }
      }
      if(!dir){if(e.q.sleep[i])z.loose[i]=0;this.direction[k]=0;this.level[k]=Infinity;continue}
      if(Math.sign(this.direction[k])!==dir){
        this.direction[k]=2*dir;
        if(loose&&!e.q.sleep[i])z.quiet[i]=0;
        continue;
      }
      // A stalled crest needs a new layer or real downhill progress to
      // rearm. Supply tangential speed only, before the next swept query.
      if(Math.abs(this.level[k]-h[k])<.45*pitch)continue;
      const speed=.62*Math.sqrt(pitch*this.a*Math.min(grade,1.3));
      const dv=speed-dir*(g.vx[j]*gy-g.vy[j]*gx);
      if(dv<=0||dv>speed*1.35)continue;
      this.direction[k]=dir;this.level[k]=h[k];
      if(e.q.sleep[i]){e.awaken(i);e.active++}
      z.loose[i]=0;
      g.vx[j]+=dir*gy*dv;g.vy[j]-=dir*gx*dv;
      e.state.quiet[i]=0;
    }
  }
}
