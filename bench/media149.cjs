'use strict';
// Print either main-world probe. Load a muted 12 s 720p30 VP8 testsrc2
// in another visible window. Start playback when the game reports READY.
const game=()=>{
(async()=>{
 const d=compute148; await d.ready;
 let z=175; Math.random=()=>((z=Math.imul(z,1664525)+1013904223>>>0)/4294967296);
 sim.clear();const wood=Shapes.create(sim,'wood','rectangle',{x:130,y:70,w:885,h:410},{seed:349});
 for(let i=0;i<80;i++){
  for(let col=0;col<7;col++)sim.flame(190+col*119,170+110*(col%2),4,.24);
  sim.tick()
 }
 document.title="READY "+[d.label,!!woodRenderer,sim.t,sim.bodies.length];
 let frames=0;const start=performance.now();
 function count(){
  if(performance.now()-start>14700){document.title="DONE "+JSON.stringify([d.label,!!woodRenderer,frames,sim.t,sim.bodies.length,d.stats,document.hidden]);return}
  frames++;requestAnimationFrame(count)
 }count()
})().catch(e=>{document.title="DONE error "+e+' '+e.stack});void 0
};const clip=()=>{
(async()=>{
 const v=document.querySelector('video');
 v.muted=true;
 let issue=0,frames=0,last=0,miss=0,prev=-1,maxGap=0,span=0;
 function observe(_,meta){
  const pos=Math.floor((meta?meta.mediaTime:v.currentTime)*30+.5);
  if(pos!==prev){
   if(prev>=0){miss+=Math.max(0,pos-prev-1);maxGap=Math.max(maxGap,pos-prev)}
   prev=pos;frames++
  }
  if(meta){span=meta.presentedFrames;v.requestVideoFrameCallback(observe)}
  else requestAnimationFrame(t=>observe(t))
 }
 if(v.requestVideoFrameCallback)v.requestVideoFrameCallback(observe);
 else requestAnimationFrame(t=>observe(t));
 v.onwaiting=()=>issue++;
 v.onerror=()=>{document.title='DONE unsupported '+v.error.message};
 await v.play();
 const start=performance.now(),initial=v.getVideoPlaybackQuality();
 v.onended=()=>{
 const q=v.getVideoPlaybackQuality();
 document.title='DONE '+JSON.stringify([v.currentTime,performance.now()-start,q.totalVideoFrames-initial.totalVideoFrames,q.droppedVideoFrames-initial.droppedVideoFrames,issue,document.hidden,v.webkitDecodedFrameCount,!!v.requestVideoFrameCallback,span,frames,miss,maxGap])
 }
})().catch(e=>{document.title='DONE '+e+' '+e.stack});void 0
};process.stdout.write('('+(process.argv[2]==='game'?game:clip).toString()+')();void 0')
