import {Columns} from '../core/store.js';
import {hash} from './timber.js';
const F=Float32Array;

// Only pixels expire. The physical chip is consumed at impact, never
// selected by age, speed, heap occupancy or a target frame rate.
export class Dust extends Columns {
  count=0;
  constructor(){super({x:F,y:F,vx:F,vy:F,age:F,r:F})}
  emit(b,i,seed,area){
    const n=3+Math.ceil(area*.5);
    this.reserve(this.count+n);
    for(let j=0;j<n;j++){
      const k=this.count++,z=hash(seed+j),angle=z/4294967296*Math.PI*2;
      const speed=22+((z>>>9)&63);
      this.x[k]=b.x[i];this.y[k]=b.y[i];this.age[k]=0;
      this.vx[k]=b.vx[i]*.32+Math.cos(angle)*speed;
      this.vy[k]=b.vy[i]*.32+Math.sin(angle)*speed-34;
      this.r[k]=.45+(z&255)/340;
    }
  }
  advance(dt){
    for(let i=this.count-1;i>=0;i--){
      if((this.age[i]+=dt)>=.45){
        const last=--this.count;
        if(last!==i)for(const key of this.keys)this[key][i]=this[key][last];
        continue;
      }
      this.x[i]+=this.vx[i]*dt;this.y[i]+=this.vy[i]*dt;
      this.vy[i]+=275*dt;
    }
  }
}
