'use strict';
// Side push into a settled pile. Same input path and specimen layout as
// the v131 diagnosis. Every scene has its own reproducible material seeds.
function pushScene(api,contours,kind,speed=24,mode='push',count=96){
 const {Sandbox,Shapes,RigidBodies:{Body},Contacts:{Sleeping}}=api;
 const s=new Sandbox(1560,840,60);s.gravity(9.81,0);
 const cut=['metal','rock','timber','arc'].includes(kind);
 const t=cut?contours(Sandbox,Shapes,{Body,Sleeping}).template(kind):{h:60,w:60};
 for(let j=0;j<count;j++){
  const x=315+(j%12)*(t.w+.3),y=s.h-t.h-.2-Math.floor(j/12)*(t.h+.3);
  if(cut)s.pasteSelection(t.data,x-t.data.box.left,y-t.data.box.top);
  else s.add(kind,x+30,y+30,0,0,{seed:j})
 }
 let x0,y0,b;
 const stop=2+Math.ceil(360/speed);
 function hold(){
  const l=Math.min(...s.bodies.filter(b=>b.bounds.max.y>s.h-95).map(b=>b.bounds.min.x));
  x0=l-30-2*speed-2;y0=mode==='air'?90:s.h-92;
  b=s.add('cube',x0,y0);
  s.hold(b,{x:x0,y:y0},[b],0)
 }
 function advance(i,delta=speed){
  if(i===3&&mode==='throw')s.release((i-1)*1000/60);
  if(i===stop+10&&s.grab)s.release();
  if(s.grab&&i<=stop)s.move({x:x0+(i-1)*speed+delta,y:y0},i*1000/60);
  s.tick()
 }
 return {s,hold,advance,stop,get driver(){return b},get lag(){return s.grab?Math.hypot(s.grab.x-b.position.x,s.grab.y-b.position.y):0}}
}
if(typeof module!=='undefined')module.exports=pushScene;
