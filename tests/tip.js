'use strict';
// Identical fixed-step input for the browser comparison and node checks.
class TipScene{
 constructor(S,Body,{mode='bed',material='iron',angle=45,depth=6,radius=30,seed=21,
                      mirror=false,vertical=false,rows=4}={}){
  Object.assign(this,{Body,mode,material,angle,depth,radius,vertical,seed});
  this.dir=mirror?-1:1;
  this.frame=this.warmup=0;
  this.withSeed(()=>{
   const ball=mode==='roll',pile=mode==='pile';
   const s=this.sim=new S(ball?860:pile?820:1020,ball?510:pile?520:620,60);
   s.gravity(9.81,0);
   const put=(x,y)=>s.pbd.put(s,'sand2',mirror?s.w-x:x,y);
   if(ball){
    const slope=Math.tan(angle*Math.PI/180);
    for(let j=0;j<57;j++)for(let i=0;i<122;i++){
     const x=22+i*6.7+(j%2)*3.35;
     if(7*j<45+Math.max(0,Math.min(680,760-x))*slope)put(x,492-7*j)
    }
   }else if(pile){
    for(let j=0;j<rows;j++)for(let i=-1.5*rows;i<=1.5*rows;i++)
     if(Math.abs(i)<1.5*(rows-j))put(490+i*6.7+(j%2)*3.35,506-j*6.7)
   }else{
    for(let j=0;j<14;j++)for(let i=0;i<148;i++)put(16+i*6.7+(j%2)*3.35,603-j*6.7)
   }
   this.count=s.pbd.items.length
  })
 }
 withSeed(run){
  const original=Math.random;
  Math.random=()=>((this.seed=Math.imul(this.seed,1664525)+1013904223>>>0)/4294967296);
  try{run()}finally{Math.random=original}
 }
 warm(){
  if(this.ready)return false;
  const {sim:s,mode,dir}=this;
  if(!this.b&&!s.pbd.idle){
   if(++this.warmup>500)throw Error('Bed did not settle');
   this.withSeed(()=>s.tick());return true
  }
  if(!this.b)this.withSeed(()=>{
   const at=mode==='bed'?600:mode==='pile'?490:188,x=dir>0?at:s.w-at;
   const top=Math.min(...s.pbd.items.filter(p=>Math.abs(p.x-x)<(mode==='roll'?10:18)).map(p=>p.y-p.r));
   if(mode==='roll'){
    const r=this.radius;
    this.b=s.shapes.create(s,this.material,'ellipse',{x:x-r,y:top-2*r-5,w:2*r,h:2*r});
    return
   }
   const a=this.angle*Math.PI/180;
   const b=this.b=s.shapes.create(s,this.material,'rectangle',
    {x:320,y:148,w:this.vertical?14:360,h:this.vertical?360:14});
   this.Body.setAngle(b,dir*a-(this.vertical?Math.PI/2:0));
   this.start={x:x-dir*180*Math.cos(a),y:top-(b.bounds.max.y-b.position.y)-25};
   this.Body.setPosition(b,this.start);
   s.hold(b,b.position,[b],0);this.stroke=0
  });
  if(mode!=='roll'){
   if(this.stroke<20){
    const i=++this.stroke;
    if(i<=10)s.move({x:this.start.x,y:this.start.y+(25+this.depth)*i/10},i*16);
    this.withSeed(()=>s.tick());return true
   }
   s.release()
  }
  this.x0=this.b.position.x;
  this.origin=s.pbd.items.map(p=>p.x);
  this.ready=true;
  return false
 }
 get tilt(){return this.dir*(this.b.angle+(this.vertical?Math.PI/2:0))*180/Math.PI}
 get travel(){return this.dir*(this.b.position.x-this.x0)}
 get displaced(){
  return this.sim.pbd.items.reduce((n,p,i)=>n+(Math.abs(this.origin[i]-p.x)>6),0)
 }
 step(){
  this.withSeed(()=>this.sim.tick());
  this.frame++;
  if(!this.flat&&this.mode!=='roll'&&Math.abs(this.tilt)<5)this.flat=this.frame;
  if(!this.b.isSleeping||!this.sim.pbd.idle)this.last=this.frame
 }
}
if(typeof module!=='undefined')module.exports=TipScene;
