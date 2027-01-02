// Admit real time once per displayed frame. Units are milliseconds × Hz.
// Drop only overdue wall time, never advance simulation tick IDs without a step.
export const HZ=60, BUDGET=1000/HZ;
const UNIT=1000, EPS=1e-7;
export class Clock {
  constructor(){this.reset()}
  reset(){
    this.tick=0;this.last=null;this.debt=0;
    this.elapsedMs=this.pendingMs=this.droppedMs=this.droppedTotalMs=0;
  }
  suspend(){this.last=null}
  advance(now,step,end=Infinity,spentBudget=null,allowRecovery=null){
    if(!Number.isFinite(now)||this.last!==null&&now<this.last)throw Error('Нарушена монотонность часов');
    this.elapsedMs=this.last===null?0:now-this.last;
    this.last=now;
    this.debt+=this.elapsedMs*HZ;
    this.pendingMs=this.remainderMs;
    this.droppedMs=0;
    let count=0;
    while(this.debt>=UNIT-EPS&&this.tick<end){
      // A third tick may only spend measured headroom. Non-game callers
      // retain the two-tick guard, including the original debt policy.
      if(count>=2&&(count!==2||!allowRecovery?.()))break;
      if(count&&spentBudget?.())break;
      step(this.tick,1/HZ);
      this.tick++;count++;
      this.debt=Math.max(0,this.debt-UNIT);
    }
    // Carry a single late tick across a transient stall, keeping sub-tick phase
    // intact at 30/60/120 Hz. Never build a queue of deferred tasks.
    const excess=Math.floor((this.debt+EPS)/UNIT)-1;
    if(excess>0){
      this.debt-=excess*UNIT;
      this.droppedMs=excess*BUDGET;
      this.droppedTotalMs+=this.droppedMs;
    }
    return count;
  }
  get remainderMs(){return this.debt/HZ}
}
