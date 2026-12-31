import {BUDGET} from '../core/clock.js';
export function sample(){return {}}

// Attribute each completed interval to the work at its beginning.
// wait belongs to the stage that initiated it. Never add it twice.
export function finish(f,now){
  f.interval=now-f.start;
  f.otherMs=f.interval-f.tickMs-f.drawMs;
  return f;
}

export function distribution(values){
  if(!values.length)return null;
  values.sort((a,b)=>a-b);
  const n=values.length,k=n>>1;
  return {mean:values.reduce((a,b)=>a+b,0)/n,
    median:n%2?values[k]:(values[k-1]+values[k])/2,
    p95:values[Math.ceil(.95*n)-1],p99:values[Math.ceil(.99*n)-1],max:values[n-1]};
}
export function summarize(rows){
  if(!rows.length)return null;
  const stats={};
  for(const key of ['interval','tickMs','drawMs','otherMs']){
    stats[key]=distribution(rows.map(r=>r[key]));
  }
  const steps=rows.reduce((n,r)=>n+r.steps,0);
  const wallMs=rows.reduce((n,r)=>n+r.elapsedMs,0);
  const droppedMsTotal=rows.reduce((n,r)=>n+r.droppedMs,0);
  const speed=wallMs>0?steps*BUDGET/wallMs:null;
  const perStep={};
  if(steps&&rows[0].detail){
    for(const key of ['grains','sandIndex','sandSearch','spatial','neighbors','detect','solve','pinchMs','pairMs','guardMs','checks','reused','woken','requests','saved','partChecks','axisReuse','axisReject','smallPairs','smallCasts','created','events','impacts','growths','ccdHits','sampled','captureMs','damageMs','flexMs','splitMs','geometryMs']){
      perStep[key]=rows.reduce((sum,r)=>sum+r[key],0)/steps;
    }
  }
  perStep.candidates=rows.reduce((sum,r)=>sum+r.candidates,0)/rows.length;
  return {...stats,speed,droppedMsTotal,wallMs,perStep,frames:rows.length,steps,fps:1000/stats.interval.mean,
    overBudget:rows.filter(r=>r.interval-BUDGET>Math.max(1e-7,4*Number.EPSILON*Math.abs(r.start||0))).length,
    physicsStepMs:steps?stats.tickMs.mean*rows.length/steps:null};
}

// Live graph has a bounded history. A measured run retains every frame.
export class History {
  constructor(n=180){this.slots=Array.from({length:n},sample);this.reset()}
  reset(){this.index=this.length=0}
  add(f){
    Object.assign(this.slots[this.index],f);
    this.index=(this.index+1)%this.slots.length;
    this.length=Math.min(this.length+1,this.slots.length);
  }
  values(){
    const a=this.slots;
    return Array.from({length:this.length},(_,i)=>a[(this.index+ a.length-this.length+i)%a.length]);
  }
}
