'use strict';
function dense(V,E,count=1000) {
  V.setup(E) // как в прежнем тесте, создаём контрольную сцену до сброса seed
  V.seed()
  const cols=Math.round(Math.sqrt(count*1.25)), rows=Math.ceil(count/cols)
  const s=new E.Sandbox(cols*16.6+3, rows*16.6+50, 32)
  s.gravity(9.81,0)
  for(let i=0;i<count;i++){
    const x=10+16.6*(i%cols)+.3*(Math.random()-.5)
    const y=10+16.6*Math.floor(i/cols)+.3*(Math.random()-.5)
    const b=s.add('wood',x,y,0,.03*(Math.random()-.5),{fragment:true,stage:1})
    E.Shapes.initSurface(b,349+i)
  }
  const c=V.controller(s)
  let p
  function input(i){
    if(i===90){
      const b=s.bodies[Math.floor(rows*.42)*cols+1]
      p={...b.position}
      c.start(b,p,i*1000/60)
    }
    if(i>=90&&i<167) c.move({x:p.x+.57*s.w*((i-90)/77),y:p.y+.22*s.h*((i-90)/77)},i*1000/60)
    if(i===167)c.stop(i*1000/60)
  }
  return {s,input}
}
module.exports=dense;
