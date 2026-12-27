'use strict';
// Identical pencil strokes, random sequence and free release in both engines.
class LandingScene{
 constructor(S,Body,{mode='bridge',material='iron',angle=24,tilt=0,radius=55,drop=145,seed=52,mirror=false}={}){
  Object.assign(this,{Body,mode,material,angle,tilt,radius,drop,seed,mirror});
  this.frame=this.rise=this.spin=this.travelMax=this.warmup=0;
  this.sim=new S(1040,680,60);
  this.sim.gravity(9.81,0);
  this.withSeed(()=>{
   const {sim:s}=this;
   for(let j=0;j<90;j++)for(let i=0;i<149;i++){
    const x=22+i*6.7+(j%2)*3.35;
    if(7*j<84+Math.max(0,Math.min(740,885-x))*Math.tan(angle*Math.PI/180))
     s.pbd.put(s,'sand2',mirror?s.w-x:x,660-7*j)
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
   const outlines={
    bridge:[[-110,65],[-110,-66],[110,-66],[110,65],[62,65],[62,-12],[-62,-12],[-62,65]],
    cross:[[-110,-28],[-36,-28],[-36,-86],[36,-86],[36,-28],[110,-28],[110,28],[36,28],[36,86],[-36,86],[-36,28],[-110,28]],
    step:[[-113,-75],[0,-75],[0,-35],[64,-35],[64,-5],[113,-5],[113,75],[-113,75]]
   };
   const x=mirror?s.w-390:390,d=mirror?-1:1;
   let b;
   if(outlines[mode]){
    const path=outlines[mode].map(([u,v])=>({x:x+d*u,y:150+v}));
    b=s.shapes.draw(s,material,[...path,path[0]],14,true)
   }else b=s.shapes.create(s,material,mode,{x:x-this.radius,y:100,w:2*this.radius,h:2*this.radius});
   this.b=b;
   Body.setAngle(b,d*this.tilt*Math.PI/180);
   const upper=s.pbd.items.filter(p=>Math.abs(p.x-x)<(b.bounds.max.x-b.bounds.min.x)/2);
   const top=Math.min(...upper.map(p=>p.y-p.r));
   Body.setPosition(b,{x,y:Math.max(5+b.position.y-b.bounds.min.y,top-this.drop-b.bounds.max.y+b.position.y)});
   this.x0=b.position.x;this.a0=b.angle;
   this.low=b.position.y;
   // Save the surface before the drop, independently of the contact code.
   this.bed=new Float64Array(Math.ceil(s.w/12)).fill(Infinity);
   for(const p of s.pbd.items){
    const c=Math.floor(p.x/12);
    this.bed[c]=Math.min(this.bed[c],p.y-p.r)
   }
  });
  return false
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
  this.low=Math.max(this.low,b.position.y);
  this.rise=Math.max(this.rise,this.low-b.position.y);
  this.spin=Math.max(this.spin,Math.abs(b.angle-this.a0));
  this.travelMax=Math.max(this.travelMax,Math.abs(this.travel));
  if(!b.isSleeping||!s.pbd.idle)this.last=this.frame
 }
}
if(typeof module!=='undefined')module.exports=LandingScene;
