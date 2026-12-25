'use strict';
// A damped surface driven by the field's gravity. Area samples compensate
// for the star's narrow tips when the surface turns or bends.
const BookInk=(()=>{
 const samples=[],corners=[[0,-14],[5,-5],[15,-4], [8,4],[10,14],[0,9],[-10,14],[-8,4],[-15,-4],[-5,-5]];
 for(let y=-14;y<14;y+=.8)for(let x=-15;x<15;x+=.8){
  let inside=false;
  for(let i=0,j=9;i<10;j=i++){
   const [u,v]=corners[i],[a,b]=corners[j];
   if((v>y)!==(b>y)&&x<u+(y-v)*(a-u)/(b-v))inside=!inside
  }
  if(inside)samples.push([x,y])
 }
 const levels=new Float32Array(samples.length);
 const stars=Array.from({length:3},()=>({amount:0,goal:0,tilt:0,omega:0,phase:0,wave:0,dirty:true}));
 const short=a=>Math.atan2(Math.sin(a),Math.cos(a));
 function paint(i,floating){
  const t=stars[i],n=t.amount;
  const layer=$('waterline'+i),liquid=$('liquid'+i),crest=$('crest'+i);
  if(!n||n===1){
   layer.setAttribute('transform','translate(0 0)');
   liquid.setAttribute('d',n?'M0 0H32V32H0Z':'');crest.setAttribute('d','');return
  }
  const co=Math.cos(t.tilt),si=Math.sin(t.tilt);
  const wave=u=>t.wave*Math.sin(t.phase+u*.32);
  for(let j=0;j<samples.length;j++){
   const [x,y]=samples[j];
   levels[j]=floating?x*x+y*y:co*y-si*x-wave(co*x+si*y)
  }
  levels.sort();
  let surface;
  if(floating){
   const r=Math.sqrt(levels[Math.min(levels.length-1,Math.floor(n*levels.length))]);
   surface='M'+(-r)+' 0a'+r+' '+r+' 0 1 0 '+(2*r)+' 0a'+r+' '+r+' 0 1 0 '+(-2*r)+' 0';
   liquid.setAttribute('d',surface);crest.setAttribute('d',surface)
  }else{
   const level=levels[Math.floor((1-n)*(levels.length-1))];
   surface='';
   for(let x=-22;x<=22;x+=2)surface+=(surface?'L':'M')+x+' '+(level+wave(x)).toFixed(2);
   liquid.setAttribute('d',surface+'V24H-22Z');crest.setAttribute('d',surface)
  }
  layer.setAttribute('transform','translate(16 16) rotate('+(t.tilt*180/Math.PI).toFixed(2)+')')
 }
 function set(i,n){
  const t=stars[i];
  if(t.goal!==n){t.goal=n;t.wave=1.5;t.dirty=true}
 }
 function step(dt,g,still){
  const strength=Math.hypot(g.x,g.y),floating=strength<1e-6;
  const target=floating?0:Math.atan2(-g.x,g.y);
  dt=Math.min(.05,dt);
  for(let i=0;i<stars.length;i++){
   const t=stars[i],error=short(target-t.tilt);
   if(!t.dirty&&t.floating===floating&&(!t.amount||t.amount===1||Math.abs(error)<.001))continue;
   if(still||!dt){
    t.amount=t.goal;t.tilt=target;t.wave=t.omega=0
   }else{
    const freq=Math.min(18,4+8*Math.sqrt(strength));
    const k=dt/3;
    for(let n=0;n<3;n++){
     t.omega+=(short(target-t.tilt)*freq*freq-t.omega*freq*.94)*k;
     t.tilt+=t.omega*k
    }
    t.wave=Math.max(t.wave*Math.exp(-dt*3),Math.min(1.7,Math.abs(t.omega)*.21));
    t.phase+=dt*freq;
    t.amount+=(t.goal-t.amount)*(1-Math.exp(-dt*7))
   }
   if(Math.abs(t.amount-t.goal)<.001)t.amount=t.goal;
   t.floating=floating;
   t.dirty=t.amount!==t.goal||t.wave>.018||Math.abs(t.omega)>.003||Math.abs(short(target-t.tilt))>.001;
   if(!t.dirty){t.wave=t.omega=0;t.tilt=target}
   paint(i,floating)
  }
 }
 return {step,set,nudge(i){const t=stars[i];if(t.goal&&t.goal<1){t.wave=1.7;t.omega=3;t.dirty=true}}}
})();

// Keep the outgoing page intact while the reverse of the sheet turns
// onto the opposite leaf. Copies are inert and never duplicate element IDs.
let pageMotion=null;
function copyLeaf(leaf){
 const ghost=leaf.cloneNode(true);
 ghost.classList.add('paperGhost');ghost.inert=true;ghost.setAttribute('aria-hidden','true');
 for(const el of ghost.querySelectorAll('[id]'))el.removeAttribute('id');
 const icons=leaf.querySelectorAll('canvas');
 ghost.querySelectorAll('canvas').forEach((el,i)=>el.getContext('2d').drawImage(icons[i],0,0));
 return ghost
}
function stopPageTurn(){
 if(!pageMotion)return;
 for(const el of pageMotion)el.remove();
 pageMotion=null
}
function flipBook(dir,render){
 stopPageTurn();
 const spread=$('spread');
 if(!spread.animate||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){render();return}
 if(spreadSize()===5){
  const old=copyLeaf(spread);
  render();book.append(old);
  pageMotion=[old];
  const move=old.animate([{transform:'none',opacity:1},{transform:'translateX('+(-dir*85)+'%) rotateY('+(-45*dir)+'deg)',opacity:0}],{duration:320,easing:'ease-in-out'});
  move.onfinish=()=>{if(pageMotion?.includes(old))stopPageTurn()};
  return
 }
 const from=$(dir>0?'rightPage':'leftPage').parentElement,to=$(dir>0?'leftPage':'rightPage').parentElement;
 const top=copyLeaf(from),bottom=copyLeaf(to);
 render();
 const back=copyLeaf(to);
 const nodes=[bottom,top,back];pageMotion=nodes;
 spread.append(...nodes);
 const duration=560,easing='cubic-bezier(.42,.06,.22,1)';
 const rotate=a=>'perspective(1500px) rotateY('+a+'deg)';
 const face=(el,start,finish)=>el.animate([
  {transform:rotate(start),filter:'brightness(1)'},
  {transform:rotate((start+finish)/2),filter:'brightness(.87)'},
  {transform:rotate(finish),filter:'brightness(1)'}
 ],{duration,easing,fill:'both'});
 face(top,0,-180*dir);const ending=face(back,180*dir,0);
 bottom.animate([{opacity:1},{opacity:1,offset:.49},{opacity:0,offset:.51},{opacity:0}],{duration,easing,fill:'both'});
 ending.onfinish=()=>{if(pageMotion===nodes)stopPageTurn()}
}
