'use strict';
// Build three local, isolated game pages. No network, synthetic FPS or saved
// progress. Test hooks are inserted only in this offline benchmark.
const {seed,steer,plan,counts}=require('./variant.cjs'),fs=require('fs'),vm=require('vm');
const games=[],hooks=[];
for(const v of [143,144,145]){
 const game=fs.readFileSync(__dirname+'/../versions/v'+v+'/index.html','utf8');
 const changed=game.replace('function frame(now){','function frame(now){\n bench.begin(now);')
 .replace('   sim.tick();','   bench.input();const simStart=performance.now();sim.tick();bench.tick(simStart);')
 .replace(' Art.draw(ctx,sim,hover',' const paintBefore=performance.now();Art.draw(ctx,sim,hover')
 .replace(' drawSelection();drawTip();',' drawSelection();drawTip();bench.paint(paintBefore);')
 .replace(' timing.sample(sim,ticks,stepEnd-stepStart,performance.now()-stepEnd);',' timing.sample(sim,ticks,stepEnd-stepStart,performance.now()-stepEnd);if(bench.finish())return;')
 .replace(/requestAnimationFrame\(frame\)\s*<\/script>\s*<\/body>/,()=>`
const bench=(()=>{
 const version=${v},plan=${JSON.stringify(plan)};
 ${seed}
 ${steer}
 ${counts}
 const first=performance.now(),heap=()=>performance.memory?.usedJSHeapSize??null;
 const cold=heap(),manual=window.manualRun,raw=[];
 const rows=[],grabs=[],idle=[],startTime=()=>performance.now();let current,prior,next=0,lastSent=-1;
 const ctrl={start(b,p,t){
   selection.clear();selection.add(b);
   const started=startTime();stamp={};beginGrab(1,b,p,t);
   grabs.push({i:next,started,handler:startTime()-started,bodyId:b.id,...stamp,ok:!!sim.grab,mode:"beginGrab"})
  },move(p,t){if(gesture)dragSelection(gesture,p,t)},stop(t){
   const a=startTime();gesture=null;sim.release(t);sim.carry();sim.pack();mouse=null;syncTools();
   if(grabs.length)grabs.at(-1).release=startTime()-a
  }};
 function post(obj){parent.postMessage({version,...obj},'*')}
 let stamp={};
 function boot(){
  sandboxMode=true;dialog();seed();const warm=new Sandbox(1363,840,70);warm.gravity(9.81,0);
  Shapes.create(warm,'wood','rectangle',{x:154,y:110,w:1055,h:610},{seed:349});
  for(let i=0;i<245;i++){if(i>=60&&i<80)warm.flame(681.5,420,3,.18);warm.tick();if(i%10===0)Art.draw(ctx,warm)}
  seed();sim=new Sandbox(1363,840,70);sim.gravity(9.81,0);
  Shapes.create(sim,'wood','rectangle',{x:154,y:110,w:1055,h:610},{seed:349});
  dpr=zoom=1;world.width=1363;world.height=840;
  world.style.cssText='position:fixed;inset:0;z-index:9999;width:1363px;height:840px;background:#ffefd5';
  timing.reset();selection.clear();gesture=null;sim.paused=false;
  for(const name of ["snapshot","hold","release"]){
   const f=sim[name];
   sim[name]=function(...args){const a=startTime();try{return f.apply(this,args)}finally{stamp[name]=startTime()-a}}
  }
  if(manual){
   world.addEventListener("pointerdown",e=>{stamp={};raw.push({t:startTime(),latency:startTime()-e.timeStamp,trusted:e.isTrusted,type:e.pointerType})},true);
   world.addEventListener("pointerdown",()=>{const r=raw.at(-1);Object.assign(r,stamp,{duration:startTime()-r.t,ok:!!sim.grab})});
   window.addEventListener("pointerup",()=>{post({pointer:{...raw.at(-1),release:stamp.release}})})
  }
  let priorIdle;
  function refresh(t){
   if(priorIdle!=null&&t>priorIdle)idle.push(t-priorIdle);
   if(idle.length===60){post({ready:true});last=t;requestAnimationFrame(frame);return}
   priorIdle=t;requestAnimationFrame(refresh)
  }
  requestAnimationFrame(refresh)
 }
 function begin(t){
  const at=startTime();
  for(const g of grabs)if(g.firstDraw!=null&&g.nextFrame==null)g.nextFrame=at-g.started;
  if(prior){
   prior.raf=t-prior.t;prior.wait=Math.max(0,at-prior.at-prior.work);
   prior.interval=at-prior.at;rows.push(prior)
  }
  current={t,at,i:next,steps:0,tick:0,draw:0}
 }
 function input(){if(!manual&&next<2380)steer(sim,next,ctrl)}
 function tick(t){current.tick+=startTime()-t;current.steps++;next++}
 function paint(t){
  const now=startTime();current.draw=now-t;
  for(const r of raw)if(r.draw==null)r.draw=now-r.t;
  for(const g of grabs)if(g.firstDraw==null)g.firstDraw=now-g.started
 }
 function finish(){
  if(manual)return false;
  if(next%30===0)current.heap=heap();
  current.work=startTime()-current.at;Object.assign(current,counts(sim));
  current.quality=sim.visualLevel||0;prior=current;
  if(next-lastSent>=60){lastSent=next;post({next})}
  if(next<2380)return false;
  requestAnimationFrame(t=>{begin(t);post({rows,grabs,idle,cold,finalHeap:heap(),boot:first,agent:navigator.userAgent,dpr:devicePixelRatio,screen:[screen.width,screen.height]})});
  return true
 }
 return {boot,begin,input,tick,paint,finish}
})();
bench.boot()
</script></body>`);
 if(!changed.includes('bench.paint(paintBefore);')||!changed.includes('bench.boot()')||!changed.includes('bench.input();')||!changed.includes('bench.finish()'))throw Error('Missing hook');
 for(const m of changed.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);
 games.push(Buffer.from(changed).toString('base64'))
 hooks.push(changed.slice(changed.lastIndexOf('const bench=(()=>'),changed.lastIndexOf('</script>')))
}
const template=fs.readFileSync(__dirname+'/browser.template','utf8');
const html=template.replace('/*GAMES*/',JSON.stringify(games));
const online=template.replace('/*GAMES*/','null').replace('/*HOOKS*/',JSON.stringify(hooks).replaceAll('<','\\u003c'));
new vm.Script(html.split('<script>')[1].split('</script>')[0]);
new vm.Script(online.split('<script>')[1].split('</script>')[0]);
fs.writeFileSync(__dirname+'/../../kubiki-v145-browser.html',html);
fs.writeFileSync(__dirname+'/../versions/v145/browser.html',online)
