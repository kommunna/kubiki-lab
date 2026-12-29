'use strict';
// Run the shipping scripts with a trap for accidental legacy globals.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync(__dirname+'/../index.html','utf8');
const env={structuredClone,performance,atob,console};
Object.defineProperty(env,'Matter',{get(){throw Error('Legacy global read')},set(){throw Error('Legacy global write')}});
vm.createContext(env);
for(const [,name] of html.matchAll(/<script defer src="([^"?]+)/g)){
 assert(!name.includes('matter.min'));
 vm.runInContext(fs.readFileSync(__dirname+'/../'+name,'utf8'),env,{filename:name});
 if(name==='physics.js')break
}
const room=new env.Sandbox(1000,700,60);
const first=room.add('iron',220,200),second=room.add('iron',380,200);
room.nail(first,{x:220,y:200});room.lab.connect(first,second);room.balloon(second);
room.tick();room.restore(room.snapshot());room.tick();
assert.equal(room.engine.world.constraints.length,3);
room.clear();room.tick();assert.equal(room.engine.world.bodies.length,4);

const Rigid=require('../rigid'),S=require('../physics');
const {Body,Bodies}=require('../bodies'),{Sleeping}=require('../contacts');
const {Events,canCollide,delta}=require('../world');
const mask=(category,mask,group=0)=>({category,mask,group});
assert(canCollide(mask(2,1),mask(1,2)));
assert(!canCollide(mask(2,1),mask(1,1)));
assert(!canCollide(mask(1,1,-1),mask(1,1,-1)));
assert(canCollide(mask(2,0,9),mask(1,0,9)));
assert(!canCollide(mask(2,0,9),mask(1,0,10)));
assert(canCollide(mask(1<<31,1),mask(1,1<<31)));
const e=Rigid.create({gravity:{y:0},timing:{timeScale:.25}}),w=e.world;
const a=Bodies.rectangle(91,100,30,30,{isSensor:true}),b=Bodies.rectangle(75,100,30,30);
const next=Bodies.circle(240,130,16);
Body.setVelocity(next,{x:4,y:0});
const log=[];
Events.on(w,'beforeAdd afterAdd beforeRemove afterRemove',function(event){
 assert.equal(event.source,this);log.push(event.name)
});
w.add([a,b]);
const initial=w.bodies;
Events.on(e,'collisionStart',event=>{
 assert.equal(event.delta,delta/4);
 assert.equal(event.pairs.length,1);
 assert.equal(w.readBodies,initial);
 w.remove(b);const copy=w.bodies;
 w.add(next);
 assert.equal(copy,w.bodies);
 assert.notEqual(w.bodies,initial);
 assert.deepEqual(w.readBodies,[a,b]);
 assert.deepEqual(e.detector.bodies,[b,a])
});
Rigid.step(e,delta);
assert.deepEqual(log,['beforeAdd','afterAdd','beforeRemove','afterRemove','beforeAdd','afterAdd']);
assert.equal(w.readBodies,null);assert.equal(w.readLinks,null);
assert.deepEqual(w.bodies,[a,next]);assert.equal(next.position.x,240);
const list=w.bodies;
Rigid.step(e,delta);assert(next.position.x>240);
assert.equal(list,w.bodies);assert.deepEqual(e.detector.bodies,[a,next]);
Events.off(w);
const rest=[];
const listener=Events.on(next,'sleepStart sleepEnd',event=>rest.push(event.name));
Sleeping.set(next,true);Sleeping.set(next,false);Events.off(next,listener);
Sleeping.set(next,true);assert.deepEqual(rest,['sleepStart','sleepEnd']);
const stop=Events.on(e,'beforeSolve',()=>{throw Error('interrupt')});
assert.throws(()=>Rigid.step(e,delta),/interrupt/);
assert.equal(w.readBodies,null);assert.equal(w.readLinks,null);
Events.off(e,'beforeSolve',stop);Rigid.step(e,delta);
assert(!Object.keys(require.cache).some(x=>x.endsWith('/matter.min.js')));

// Restore an old graph from a different counter, including a compound
// parent, children, a rope and a balloon. New keys must not collide.
const old=require('../tools/reference.cjs')(121);
for(let i=0;i<100;i++)old.Matter.Common.nextId();
const prev=new old.Sandbox(1200,850,60),now=new S(1200,850,60);
const ring=prev.shapes.create(prev,'iron','ring',{x:155,y:120,w:200,h:200});
assert(ring.parts.length>1);
const box=prev.add('iron',550,178);prev.lab.connect(ring,box);prev.balloon(box);
prev.tick();now.restore(prev.snapshot());
const items=now.engine.world;
const ids=()=>[...items.bodies.flatMap(b=>b.parts.map(p=>p.id)),...items.constraints.map(j=>j.id)];
const high=Math.max(...ids());
assert(now.add('cube',800,175).id>high);
assert.equal(new Set(ids()).size,ids().length);
now.tick();now.clear();now.tick();
assert.equal(items.constraints.length,0);assert.equal(items.bodies.length,4);
console.log('OK: independent startup, filtering, step edits, signal ordering, sleep, old snapshot and IDs');
