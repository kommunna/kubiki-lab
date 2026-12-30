'use strict';
// Use on a fresh game page. No substitution for the rAF loop or draw.
// The clocks are restarted between separate scenes, never within a run.
const fs=require('node:fs'),replay=fs.readFileSync(__dirname+'/variant.cjs','utf8');
const lib=replay.slice(replay.indexOf('function seed()'),replay.indexOf('module.exports='))+fs.readFileSync(__dirname+'/dense149.cjs','utf8').split('module.exports=')[0];
async function main(){
 await compute148.ready;
 if(!woodRenderer||compute148.threaded||compute148.vector||innerWidth!==1280||innerHeight!==720||devicePixelRatio!==1)throw Error('Expected WebGL 2 / 00 / 1280x720');
 const begin=timing.begin.bind(timing),sample=timing.sample.bind(timing);
 let interval,shots=0,all=[];
 const capture=Sandbox.prototype.snapshot;
 Sandbox.prototype.snapshot=function(){shots++;return capture.call(this)};
 timing.begin=(ms,...args)=>{interval=ms;return begin(ms,...args)};
 function collect(n,total){
  const frames=[],from=sim.t;
  let elapsed=0,steps=0;
  timing.reset();last=performance.now();
  return new Promise((ok,fail)=>{
   timing.sample=(s,k,...args)=>{
    sample(s,k,...args);steps+=k;elapsed+=interval;
    frames.push(interval);
    if(frames.length!==total)return;
    timing.sample=sample;
    if(Math.abs(steps+timing.credit-elapsed*.06)>1e-5||Math.abs(sim.t-from-steps/60)>1e-5)
     return fail(Error('clock'));
    if(woodRenderer.failed||compute148.stats.fallback)return fail(Error('render'));
    all.push({n,elapsed,steps,debt:timing.credit,frames,shots});ok()
   }
  })
 }
 seed();sim=new Sandbox(1280,720,65);sim.gravity(9.81,0);
 for(let i=0;i<8;i++)sim.add('wood',450+i*60,330);
 for(let i=0;i<3600;i++)sim.tick();
 await collect(8,121);
 const run=dense({setup,seed,controller},{Sandbox,Shapes});
 sim=run.s;
 let i=0;
 for(;i<90;i++){run.input(i);sim.tick()}
 const tick=sim.tick.bind(sim);
 sim.tick=()=>{run.input(i++);tick()};
 await collect(1000,17);
 document.title=JSON.stringify({all});
 await new Promise(r=>setTimeout(r,25));document.title='DONE ok'
}
process.stdout.write('(()=>{'+lib+';('+main.toString()+')().catch(e=>{document.title="DONE Error "+e+" "+e.stack})})();void 0')
