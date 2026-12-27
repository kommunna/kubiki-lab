'use strict';
// The two engines get the same bank, settling time and release from rest.
class SlideScene{
 constructor(S,Body,{mode='bank',material='cube',angle=25,tilt=0,drop=3,seed=52,mirror=false,bar=false,ball=false,moisture=0}={}){
  Object.assign(this,{Body,mode,material,angle,tilt,drop,seed,mirror,bar,ball,moisture});
  this.frame=this.spin=this.warmup=this.maxDepth=this.last=0;
  this.sim=new S(780,520,60);
  this.sim.gravity(9.81,0);
  this.withSeed(()=>{
   const {sim:s}=this;
   const grade=Math.tan(angle*Math.PI/180);
   for(let j=0;j<68;j++)for(let i=0;i<111;i++){
    const x=20+i*6.7+(j%2)*3.35;
    let h=64+Math.max(0,Math.min(460,620-x))*grade;
    if(mode==='lip')h=64+Math.max(0,Math.min(213,440-x))*1.28;
    if(mode==='runout')h=78+Math.max(0,Math.min(222,382-x))*grade+Math.max(0,705-x)*.075;
    if(6.7*j<h)s.pbd.put(s,'sand2',mirror?s.w-x:x,500-6.7*j)
   }
   this.count=s.pbd.items.length
  })
 }
 withSeed(run){
  const original=Math.random;
  Math.random=()=>((this.seed=Math.imul(this.seed,1664525)+1013904223>>>0)/4294967296);
  try{return run()}finally{Math.random=original}
 }
 warm(){
  const {sim:s,mode,material,Body,mirror}=this;
  if(this.b)return false;
  if(!s.pbd.idle&&++this.warmup<440){
   this.withSeed(()=>s.tick());return true
  }
  this.withSeed(()=>{
   const start=mode==='lip'?248:230,x=mirror?s.w-start:start;
   const b=this.b=this.ball?s.shapes.create(s,material,'ellipse',{x:x-30,y:50,w:60,h:60}):
    this.bar?s.shapes.create(s,material,'rectangle',{x:x-54,y:50,w:108,h:44}):s.add(material,x,80,3);
   Body.setAngle(b,(mirror?-1:1)*this.tilt*Math.PI/180);
   const upper=s.pbd.items.filter(p=>Math.abs(p.x-x)<(b.bounds.max.x-b.bounds.min.x)/2);
   const top=Math.min(...upper.map(p=>p.y-p.r));
   Body.setPosition(b,{x,y:Math.max(5+b.position.y-b.bounds.min.y,top-this.drop-b.bounds.max.y+b.position.y)});
   this.x0=b.position.x;this.a0=b.angle;
   // Compare on exactly the same settled geometry at the instant of release.
   if(this.moisture)for(const p of s.pbd.items)s.pbd.setMoisture(p,this.moisture,s.t);
   this.start=s.pbd.items.map(p=>[p.x,p.y]);
   this.bed=new Float64Array(Math.ceil(s.w/12)).fill(Infinity);
   for(const p of s.pbd.items){
    const c=Math.floor(p.x/12);
    this.bed[c]=Math.min(this.bed[c],p.y-p.r)
   }
  });
  return false
 }
 get moved(){
  let count=0;
  const ps=this.sim.pbd.items;
  for(let i=0;i<ps.length;i++){
   const [x,y]=this.start[i];
   if((ps[i].x-x)*(this.mirror?-1:1)>6&&ps[i].y>y+2)count++
  }
  return count
 }
 get travel(){return (this.b.position.x-this.x0)*(this.mirror?-1:1)}
 // Maximum depth of the outline below the initial surface, in 12 px bins.
 get depth(){
  const {b,bed}=this;
  let depth=0;
  for(let i=b.parts.length>1?1:0;i<b.parts.length;i++){
   const vertices=b.parts[i].vertices;
   let a=vertices[vertices.length-1];
   for(const v of vertices){
    const left=Math.max(0,Math.ceil(Math.min(a.x,v.x)/12-.5));
    const right=Math.min(bed.length-1,Math.floor(Math.max(a.x,v.x)/12-.5));
    if(a.x!==v.x)for(let k=left;k<=right;k++){
     const y=a.y+(v.y-a.y)*((k+.5)*12-a.x)/(v.x-a.x);
     depth=Math.max(depth,y-bed[k])
    }
    a=v
   }
  }
  return depth
 }
 step(){
  const {b,sim:s}=this;
  this.withSeed(()=>s.tick());this.frame++;
  this.maxDepth=Math.max(this.maxDepth,this.depth);
  if(this.at80===undefined&&this.travel>=80)this.at80=this.moved;
  this.spin=Math.max(this.spin,Math.abs(b.angle-this.a0));
  if(!b.isSleeping||!s.pbd.idle)this.last=this.frame
 }
}
if(typeof module!=='undefined')module.exports=SlideScene;
