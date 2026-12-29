'use strict';
const fs=require('fs'),assert=require('node:assert/strict');
const {engine,seed,counts}=require('./variant.cjs');
const E=engine(144),A=E.Shapes;
seed();
const s=new E.Sandbox(3600,2400,65);s.gravity(0,0);
const sources=[];
for(let i=0;i<12;i++){
 const b=A.create(s,'wood','rectangle',{x:90+900*(i%4),y:135+800*Math.floor(i/4),w:720,h:480},{seed:349+i});
 s.burnout(b);sources.push({cells:b.art.mesh.cells.size,mass:b.mass})
}
let peak=0;const frames=[];
for(let i=0;i<480;i++){
 s.tick();peak=Math.max(peak,s.bodies.length);
 if(i%10===0)frames.push({i,...counts(s)});
 if(s.bodies.length>=350)break
}
const counts0=counts(s),groups=sources.map(()=>({cells:0,unique:new Set(),mass:0,pieces:0}));let picked=0;
for(const b of s.bodies){
 assert.equal(b.label,'wood');
 const g=groups[Math.floor(b.position.x/900)+4*Math.floor(b.position.y/800)];
 g.cells+=b.art.mesh.cells.size;g.pieces++;g.mass+=b.mass;
 for(const x of b.art.mesh.cells)g.unique.add(x);
 const part=b.parts.slice(1).find(p=>s.pick(p.position)===b);
 if(!part)continue;
 const pt={...part.position};s.hold(b,pt,[b],0);
 if(s.grab?.members?.has(b))picked++;
 s.release()
}
groups.forEach((g,i)=>{g.unique=g.unique.size;g.massError=Math.abs(g.mass/sources[i].mass-1)});
const b=s.bodies.slice().sort((a,b)=>b.area-a.area)[0],p={...b.position};
s.hold(b,p,[b],0);s.move({x:p.x+24,y:p.y-20},35);s.tick();s.release();
s.blast(b.position.x,b.position.y,false,false);
for(let i=0;i<4;i++)s.tick();
const result={sources,frames,peak,counts0,groups,picked,after:counts(s)};
fs.writeFileSync(__dirname+'/raw/many.json',JSON.stringify(result));
console.log(peak,counts0,picked,counts(s),groups.map(g=>g.pieces));
assert(counts0.n>300);assert.equal(picked,counts0.n);
for(let i=0;i<sources.length;i++){assert.equal(groups[i].unique,sources[i].cells);assert.equal(groups[i].unique,groups[i].cells);assert(groups[i].massError<1e-6)}
