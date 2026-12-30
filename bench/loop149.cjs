'use strict';
// Run the output once per fresh index.html tab, with WebGL 2 and 00.
// Observe the stock rAF/FrameBudget. Snapshot tests precede the clock.
const fs=require('node:fs'),replay=fs.readFileSync(__dirname+'/variant.cjs','utf8');
const lib=replay.slice(replay.indexOf('function seed()'),replay.indexOf('module.exports='))+fs.readFileSync(__dirname+'/dense149.cjs','utf8').split('module.exports=')[0];
async function main(){
 await compute148.ready;
 if(!woodRenderer||compute148.threaded||compute148.vector)throw Error('Expected WebGL 2 / 00');
 const run=dense({setup,seed,controller},{Sandbox,Shapes});
 sim=run.s;
 let i=0;
 for(;i<90;i++){run.input(i);sim.tick()}
 const times=[[],[]],frames=[];
 for(let j=0;j<9;j++)for(const k of j%2?[1,0]:[0,1]){
  const t=performance.now();
  if(k)captureStep();else sim.snapshot();
  if(j>1)times[k].push(performance.now()-t)
 }
 const tick=sim.tick.bind(sim),begin=timing.begin.bind(timing),sample=timing.sample.bind(timing);
 let elapsed=0,steps=0,from=sim.t,interval;
 sim.tick=()=>{run.input(i++);tick()};
 timing.begin=(ms,...args)=>{interval=ms;elapsed+=ms;return begin(ms,...args)};
 timing.sample=(s,n,...args)=>{
  sample(s,n,...args);steps+=n;
  frames.push([Math.round(interval),n,+timing.credit.toFixed(2)]);
  if(frames.length===16){
   if(Math.abs(steps+timing.credit-elapsed*.06)>1e-6||Math.abs(sim.t-from-steps/60)>1e-6)
    throw Error('clock');
   document.title='DONE '+JSON.stringify({elapsed,steps,world:sim.t-from,debt:timing.credit,times,frames});
   timing.sample=sample
  }
 };
 timing.reset();last=performance.now()
}
process.stdout.write('(()=>{'+lib+';('+main.toString()+')().catch(e=>{document.title="DONE Error "+e+" "+e.stack})})();void 0')
