'use strict';
// Use real contacts so the delay between the strike and separation,
// world-space pin attachment and the body's mass are all exercised.
const assert=require('node:assert/strict');
const S=require('../physics'),{Body,Composite}=require('../vendor/matter.min');
const dust=s=>s.particles.filter(p=>p.type==='sawdust');
function tick(s,n){while(n--)s.tick()}
function setup(pin){
 const s=new S(2200,1400,60);s.gravity(0,0);
 const plate=s.shapes.create(s,'wood','rectangle',{x:330,y:322.5,w:240,h:155},{seed:12,settings:{grain:0}});
 if(pin)s.nail(plate,pin);
 Body.setVelocity(s.add('iron',450,290.5),{x:0,y:30});
 return s
}
{
 const s=setup(),plate=s.bodies[0],mass=plate.mass;
 const start=s.snapshot();
 tick(s,2);
 assert(plate.art.flex.pulse&&plate.art.flex.front.advance<1);
 assert.equal(dust(s).length,0);
 const before=s.snapshot();
 s.tick();
 const puff=structuredClone(dust(s));
 assert(puff.length>20&&puff.length<=36);
 assert.equal(s.bodies.length,2);
 assert.equal(plate.art.mesh.cells.size,3335);
 assert(Math.abs(plate.mass+puff.reduce((sum,p)=>sum+p.mass,0)-mass)<1e-8);
 assert(puff.every(p=>p.x>410&&p.x<490&&p.y<plate.position.y));
 const after=s.snapshot();
 s.paused=true;tick(s,120);assert.deepEqual(dust(s),puff);
 s.paused=false;s.gravity(9.81,90);tick(s,15);
 assert(dust(s).some((p,i)=>p.x!==puff[i].x&&p.angle!==puff[i].angle));
 s.restore(after);assert.deepEqual(dust(s),puff);
 s.restore(before);s.tick();assert.deepEqual(dust(s),puff);
 tick(s,105);assert.equal(dust(s).length,0);
 s.restore(start);assert.equal(dust(s).length,0);assert.equal(s.bodies[0].mass,mass)
}
{
 const s=setup({x:450,y:326});
 tick(s,12);
 const chip=s.bodies.find(b=>b.art.mesh?.cells.size===49);
 assert(chip&&s.lab.nails(chip).length===1&&!dust(s).length);
 const fixed=setup({x:360,y:380});
 tick(fixed,12);
 assert(dust(fixed).length&&fixed.lab.nails(fixed.bodies[0]).length===1)
}
{
 const s=setup();
 for(let i=0;i<298;i++)Body.setStatic(s.add('cube',690+70*(i%20),80+70*Math.floor(i/20)),true);
 const original=Composite.allBodies(s.engine.world).map(p=>p.id);
 tick(s,12);
 assert.equal(s.bodies.length,300);
 assert.deepEqual(Composite.allBodies(s.engine.world).map(p=>p.id),original);
 assert.equal(s.bodies[0].art.mesh.cells.size,3335);assert(dust(s).length)
}
console.log('OK: immediate flake conversion, mass, pause, replay, expiry, nails and body limit')
