(async()=>{
 const raf=window.requestAnimationFrame.bind(window),next=()=>new Promise(r=>raf(r));
 const log=[],assert=(condition,label)=>{if(!condition)throw Error(label);log.push(label)};
 const d=compute148,g=woodRenderer;
 await d.ready;
 const key=(k,t=window)=>t.dispatchEvent(new KeyboardEvent('keydown',{key:k.toLowerCase(),code:'Key'+k,bubbles:true}));
 assert(g&&d.label==='База','base');
 sim.clear();
 const wood=Shapes.create(sim,'wood','rectangle',{x:160,y:130,w:240,h:120},{seed:349});
 for(let i=0;i<32;i++){sim.flame(280,180,4,.24);sim.tick()}
 selection.add(wood);
 beginGrab(91,wood,{...wood.position},performance.now());
 const grip=sim.grab,history=undoStack.length;
 const stable=()=>sim.grab===grip&&grip&&history===undoStack.length;
 key('T');await d.ready;const w=d.thread;assert(!!w&&stable()&&d.threaded,'T');
 // Animation callbacks also run while the async draw is awaiting a reply.
 // Require a completed job and a stable grip throughout the wait.
 const start=performance.now();let callbacks=0;
 do{
  await next();callbacks++;
  if(!stable())throw Error('grip/history changed at callback '+callbacks);
  if(!d.threaded||performance.now()-start>8000)throw Error('worker wait '+JSON.stringify(d.stats))
 }while(!d.stats.applied||callbacks<4);
 log.push(['callbacks',callbacks]);
 assert(d.stats.applied&&stable(),'real loop');
 key('I');key('W');await next();
 assert(!woodRenderer&&d.vector&&w===d.thread&&stable(),'IW');
 key('I');key('W');await next();
 assert(woodRenderer===g&&!d.vector&&w===d.thread&&stable(),'IW back');
 for(const k of ['I','T','W'])key(k,$('strength'));
 assert(g===woodRenderer&&d.thread===w&&!d.vector,'typing');
 toggle();await next();await next();
 const t=sim.t,jobs=d.stats.sent;
 for(let i=0;i<4;i++){
  key('T');key('I');key('W');await d.ready;await next()
 }
 assert(t===sim.t&&sim.paused&&jobs===d.stats.sent&&stable()&&d.threaded,'paused');
 $('simd148').click();assert(d.vector&&stable(),'button');
 toggle();
 window.requestAnimationFrame=fn=>fn===frame?0:raf(fn);await next();await next();
 while(d.pending)await next();
 end();sim.tick();
 const draw=()=>d.draw(ctx,sim,null,null,woodRenderer,()=>woodRenderer);
 const stale=draw();assert(!!d.pending,'queue');
 const n=d.stats.dropped;
 setZoom(1.2);await stale;assert(d.stats.dropped===n+1&&!d.pending,'zoom drop');
 sim.tick();const old=draw();
 d.visibility(true);await old;assert(!d.thread&&!d.pending,'hidden');
 d.visibility(false);await d.ready;assert(d.threaded&&d.vector,'visible');
 sim.tick();const clear=draw();$('emptyField').click();await clear;
 assert(!sim.bodies.length&&!d.pending&&!d.sheetReady,'clear');
 undo();assert(sim.bodies.length,'undo');
 sim.tick();await draw();assert(!d.stats.fallback,'normal');
 sim.tick();const fail=draw();d.thread.onerror({preventDefault(){}});await fail;
 assert(!d.thread&&d.vector&&d.status&&d.stats.fallback===1,'fallback');
 for(let i=0;i<5;i++){
  $('worker148').click();await d.ready;
  if(!d.threaded)throw Error('restart');$('worker148').click();if(d.thread)throw Error('leak')
 }
 document.title='DONE '+JSON.stringify([log,d.stats])
})().catch(e=>{document.title='DONE Error '+e+' '+e.stack});void 0
