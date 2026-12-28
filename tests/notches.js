'use strict';
// Turn the eraser trajectory inside the plate. Rotating a finished body
// would test only Matter's transform, not the local neck detector.
function makeNotch(sim,angle,width,profile,seed=11,pin=false){
 const A=sim.shapes,a=angle*Math.PI/180,u=Math.cos(a),v=Math.sin(a);
 const b=A.create(sim,'wood','rectangle',{x:360,y:300,w:180,h:180},{seed});
 // Keep a fractional offset to avoid symmetry around exact cell corners.
 const p=(x,y)=>({x:450+x*u-y*v+.37,y:390+x*v+y*u-.2775});
 const h=width/2+9;
 for(const d of [1,-1]){
  const path=profile===0?[[0,150],[0,h]]:
   profile===1?[[27*d,150],[27*d,h+9],[0,h],[-26*d,h+9]]:
   [[34*d,150],[34*d,h+9],[19*d,h],[0,h],[-24*d,h]];
  for(let i=1;i<path.length;i++){
   const [x,y]=path[i-1],[X,Y]=path[i];
   A.erase(sim,p(x,d*y),p(X,d*Y),9)
  }
 }
 if(pin)for(const d of [22,-22])sim.nail(b,p(-61,d));
 return b
}
if(typeof module!=='undefined')module.exports=makeNotch;
