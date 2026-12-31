import {BUDGET} from '../core/clock.js';
import {stages} from '../core/runtime.js';

export function sample(){
  const f={};
  for(const key of Object.keys(stages))f[key]=null;
  return f;
}

// Attribute each completed interval to the work at its beginning.
// wait belongs to the stage that initiated it. Never add it twice.
export function finish(f,now){
  f.interval=now-f.start;
  f.stepsPerFrame=f.steps;
  f.otherMs=f.interval-f.tickMs-f.drawMs;
  f.lagMs=Math.max(f.backlogMs,f.remainder+f.workMs-BUDGET);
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
  for(const key of ['stepsPerFrame','droppedMs','pendingMs','interval','tickMs','drawMs','workMs','otherMs','workerWaitMs','lagMs',
    'sandIndex','sandSearch','sandSolve','sandBody','sandCCD','sandActive','checks','nodes','chunks','candidates','substeps','ccd','splits','visits','merges','saved','pairMs','cacheSamples','requests','full','refresh','rotated','cacheMs','coldPair','movedPair','shapePair','modePair','featurePair','bypass','reused','ccdDisc','ccdBox','ccdWall','ccdBed','graphGroups','islandPasses','graphTrials','graphBranch','warmShift','backoffs','localCCD','ccdBodies','speculative','guardMs','casts','fastSkip','pressurePairs','retired','bearingHits','idleSteps','woken','gameCalls','supportExtra','localPass','pgsCalls','pgsLimit','pgsUnmet','chainSteps','balanceRows','singleGroups','groups','tried','triedRows','rowTotal','skipGroups','unsupported','supportGroups','bridges','rejectShape','rejectSand','pathRows','pressureRows','sandRefresh','localRows','cleanRows','trialMs','lostMs','softCount','softRows','softFallback','anchors','softRebuild','relaxPass','velocityIterations','positionIterations','positionRows','grainIterations','relaxIterations','pgsPeak','depth','islands','warm','points','peakContacts','solverBytes','indexBytes','allocated','commandsMs','backlogMs','remainder','contacts','active','count','storage','heap','physicsMs',...Object.keys(stages)]){
    stats[key]=distribution(rows.map(r=>r[key]).filter(Number.isFinite));
  }
  const steps=rows.reduce((n,r)=>n+r.steps,0);
  const wallMs=rows.reduce((n,r)=>n+r.elapsedMs,0);
  const droppedMsTotal=rows.reduce((n,r)=>n+r.droppedMs,0);
  const speed=wallMs>0?steps*BUDGET/wallMs:null;
  const perStep={};
  for(const key of ['grains','rigid','spatial','neighbors','solve','detect','substeps','warm','points','ccd','splits','visits','merges','saved','pairMs','cacheSamples','requests','full','refresh','rotated','cacheMs','coldPair','movedPair','shapePair','modePair','featurePair','bypass','reused','ccdDisc','ccdBox','ccdWall','ccdBed','graphGroups','islandPasses','graphTrials','graphBranch','warmShift','backoffs','localCCD','ccdBodies','speculative','guardMs','casts','fastSkip','pressurePairs','retired','bearingHits','idleSteps','woken','gameCalls','supportExtra','localPass','pgsCalls','pgsLimit','pgsUnmet','chainSteps','balanceRows','singleGroups','groups','tried','triedRows','rowTotal','skipGroups','unsupported','supportGroups','bridges','rejectShape','rejectSand','pathRows','pressureRows','sandRefresh','localRows','cleanRows','trialMs','lostMs','softCount','softRows','softFallback','anchors','softRebuild','relaxPass','velocityIterations','positionIterations','positionRows','grainIterations','relaxIterations','chunks','sandIndex','sandSearch','sandSolve','sandBody','sandCCD','sandActive','checks','nodes','candidates'])
    perStep[key]=steps&&stats[key]?stats[key].mean*rows.length/steps:null;
  perStep.limitRate=perStep.pgsCalls?100*perStep.pgsLimit/perStep.pgsCalls:null;
  perStep.unmetRate=perStep.pgsCalls?100*perStep.pgsUnmet/perStep.pgsCalls:null;
  perStep.passesPerCall=perStep.pgsCalls?perStep.velocityIterations/perStep.pgsCalls:null;
  perStep.rate=perStep.triedRows?100*perStep.softRows/perStep.triedRows:null;
  perStep.cleanRate=perStep.triedRows?100*perStep.cleanRows/perStep.triedRows:null;
  return {...stats,speed,droppedMsTotal,wallMs,perStep,frames:rows.length,steps,fps:1000/stats.interval.mean,
    overBudget:rows.filter(r=>r.interval-BUDGET>Math.max(1e-7,4*Number.EPSILON*Math.abs(r.start||0))).length,
    physicsStepMs:steps&&stats.physicsMs?stats.physicsMs.mean*rows.length/steps:null};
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
