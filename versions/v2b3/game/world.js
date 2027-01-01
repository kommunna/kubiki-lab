
'use strict';
// Flat scene registry and signals for Kubiki. A compound contributes only
// its parent. The contact sweep sorts its own list, never the scene itself.
(function(root){
const delta=1000/60;
let serial=0,seed=0;
function nextId(){return serial++}
// Keep the colour sequence independent of simulation and particle randomness.
function choose(palette){
 seed=(9301*seed+49297)%233280;
 return palette[Math.floor(seed/233280*palette.length)]
}
function canCollide(a,b){
 if(a.group&&a.group===b.group)return a.group>0;
 return (a.mask&b.category)!==0&&(b.mask&a.category)!==0
}
function on(target,names,listener){
 const events=target.events??=Object.create(null);
 for(const name of names.split(' '))(events[name]??=[]).push(listener);
 return listener
}
function off(target,names,listener){
 const events=target.events;
 if(!events)return;
 if(typeof names==='function'){listener=names;names=null}
 for(const name of names?names.split(' '):Object.keys(events)){
  if(!events[name])continue;
  if(listener)events[name]=events[name].filter(f=>f!==listener);
  else delete events[name]
 }
}
function emit(target,name,data){
 const handlers=target.events?.[name];
 if(!handlers?.length)return;
 const e={...data,name,source:target};
 for(let i=0;i<handlers.length;i++)handlers[i].call(target,e)
}
const Events={on,off,emit};

// With one browser session the counter already leads the whole history.
// Also accept a snapshot from an independent, older sandbox without
// recycling any identifiers, including IDs hidden in compound geometry.
function reserveIds(items){
 for(const item of items){
  if(item.id>=serial)serial=item.id+1;
  if(item.parts)for(const p of item.parts)if(p.id>=serial)serial=p.id+1
 }
}
class World{
 constructor(gravity){
  this.id=nextId();this.gravity=gravity;
  this.bodies=[];this.constraints=[];
  this.isModified=false;this.events=null;
  this.readBodies=this.readLinks=null
 }
 // Capture the participants at the boundary of the step. A collision
 // callback can add or remove objects, including when a strip tears.
 // Copy only the affected list and only on its first edit mid-step.
 begin(detector){
  if(this.isModified){
   const sweep=detector.bodies;
   sweep.length=this.bodies.length;
   for(let i=0;i<sweep.length;i++)sweep[i]=this.bodies[i];
   this.isModified=false
  }
  this.readBodies=this.bodies;this.readLinks=this.constraints
 }
 end(){this.readBodies=this.readLinks=null}
 edit(item,remove){
  let list;
  if(item.type==='body'&&item.parent===item)list=this.bodies;
  else if(item.type==='constraint')list=this.constraints;
  else return;
  const at=remove?list.indexOf(item):list.length;
  if(at<0)return;
  if(item.type==='body'&&this.port){
   if(remove)this.port.remove(item);else this.port.queue(item)
  }
  if(list===this.readBodies)list=this.bodies=list.slice();
  if(list===this.readLinks)list=this.constraints=list.slice();
  if(remove)list.splice(at,1);
  else list.push(item);
  // Reset the sweep even after edits to links only. Equal x coordinates
  // must be resolved in the same insertion order as in earlier builds.
  this.isModified=true
 }
 change(object,remove){
  if(this.events)emit(this,remove?'beforeRemove':'beforeAdd',{object});
  if(Array.isArray(object)){
   for(let i=0;i<object.length;i++)this.edit(object[i],remove)
  }else this.edit(object,remove);
  if(this.events)emit(this,remove?'afterRemove':'afterAdd',{object});
  return this
 }
 add(object){return this.change(object,false)}
 remove(object){return this.change(object,true)}
}
const api={World,Events,canCollide,delta,choose,nextId,reserveIds};
if(typeof module!=='undefined')module.exports=api;else root.KubikiWorld=api
})(globalThis);

