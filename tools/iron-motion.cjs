'use strict';
// Run with node tools/iron-motion.cjs ../v92. Requires @napi-rs/canvas.
// Measure the actual filled outline at 8x resolution, not solver positions.
const path=require('node:path');
const {Canvas,Path2D}=require('@napi-rs/canvas');
global.Path2D=Path2D;
if(!process.argv[2])throw Error('Supply a previous checkout');
const canvas=new Canvas(8,1600),c=canvas.getContext('2d');
const p=(x,y)=>({x,y});
for(const dir of [path.resolve(process.argv[2]),path.resolve(__dirname,'..')]){
 const S=require(dir+'/physics'),A=require(dir+'/shapes');
 const sim=new S(900,620,60);sim.gravity(0,0);
 const b=A.draw(sim,'iron',[p(250,300),p(650,300)],25,false);
 const g=A.bendHandle(sim,b,p(450,300));
 function surface(){
  const m=b.art.mesh;
  c.resetTransform();c.clearRect(0,0,8,1600);
  c.translate(4+8*(b.position.x-450),8*(b.position.y-200));
  c.rotate(b.angle);c.scale(8*b.art.s/A.N,8*b.art.s/A.N);
  c.fill(A.outline(m),'evenodd');
  const data=c.getImageData(0,0,8,1600).data;
  let n=0,y=0;
  for(let i=3;i<data.length;i+=4){n+=data[i];y+=data[i]*Math.floor(i/32)}
  if(!n)throw Error('Missing centre');
  return y/(n*8)
 }
 const start=surface();let prev=start,at=0,stalls=0,worst=0;
 for(let f=1;f<=50;f++){
  A.pullHandle(sim,g,p(450,300+f));
  if(g.r.cloud||g.target-at>=1-1e-8){
   if(!g.r.cloud)g.target=++at;
   if(A.stepBeam(sim,b,g.r,g))throw Error('premature cut')
  }
  const v=surface(),change=Math.abs(v-prev);
  if(change<.05)stalls++;
  worst=Math.max(worst,change);prev=v
 }
 console.log(path.basename(dir),{stalls,worst:worst.toFixed(3),bend:(prev-start).toFixed(3)})
}
