
'use strict';
// Sleep transitions and persistent contacts for a single Kubiki world.
// Motion filter, support ordering and event semantics compatible with
// Matter.js 0.20.0 by Liam Brummitt (MIT, vendor/Matter-LICENSE.txt).
(function(root,Runtime){
const {Events}=Runtime;
const threshold=.08,bias=.9;
function set(body,asleep){
 if(!asleep)root.Kubiki2?.mark(body);
 const was=body.isSleeping;
 body.isSleeping=asleep;
 if(asleep!==was){Sleeping.revision++;if(was)Sleeping.wakes++}
 if(asleep){
  body.sleepCounter=body.sleepThreshold;
  body.positionImpulse.x=body.positionImpulse.y=0;
  body.positionPrev.x=body.position.x;body.positionPrev.y=body.position.y;
  body.anglePrev=body.angle;
  body.speed=body.angularSpeed=body.motion=0;
  if(!was)Events.emit(body,'sleepStart')
 }else{
  body.sleepCounter=0;
  if(was)Events.emit(body,'sleepEnd')
 }
}
const Sleeping={set,revision:0,wakes:0};
root.Contacts={Sleeping};
})(globalThis,globalThis.KubikiWorld);
