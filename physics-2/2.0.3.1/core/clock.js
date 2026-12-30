// Wall time is measured in ms, integration in whole 1/60 s steps.
// A delayed callback does not discard elapsed time or change dt.
export const HZ=60, BUDGET=1000/HZ;
export class Clock {
  constructor(){this.reset()}
  reset(){this.tick=0;this.last=null;this.debt=0}
  suspend(){this.last=null}
  advance(now,step,end=Infinity,yieldTask=null){
    if(this.last===null){this.last=now;return 0}
    if(!Number.isFinite(now)||now<this.last)throw Error('Нарушена монотонность часов');
    this.debt+=(now-this.last)*HZ;
    this.last=now;
    let count=0;
    while(this.debt>=1000-1e-7&&this.tick<end){
      if(count&&yieldTask?.())break;
      step(this.tick,1/HZ);
      this.tick++;count++;
      this.debt=Math.max(0,this.debt-1000);
    }
    return count;
  }
  get remainderMs(){return this.debt/HZ}
}
