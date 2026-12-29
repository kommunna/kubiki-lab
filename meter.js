'use strict';
// Each rAF interval belongs to the work submitted on the PREVIOUS frame.
// The line is elapsed wall time. The stack measures main-thread work only.
class FrameMeter{
 constructor(){
  this.enabled=false;
  this.panel=$('performancePanel');this.canvas=$('frameGraph');
  this.data=[];this.limit=150;this.keys=['grains','pbd','water','physics','draw','ui'];
  this.outputs=['msGrains','msPBD','msWater','msPhysics','msDraw','msUI'].map($);
  $('debugTool').onclick=()=>this.toggle(!this.enabled);
  $('meterClose').onclick=()=>this.toggle(false);
  this.map=false;
  $('packingMap').onclick=()=>{
   this.map=!this.map;
   $('packingMap').setAttribute('aria-pressed',String(this.map));
   $('mapKey').hidden=!this.map;
   const box=this.panel.getBoundingClientRect();
   if(box.bottom>window.innerHeight)this.move(box.left,box.top)
  };
  this.metal=null;
  $('stressMap').onclick=()=>{
   this.metal=this.metal?null:{mode:'stress',peak:0};
   $('stressMap').setAttribute('aria-pressed',String(!!this.metal));
   $('metalKey').hidden=!this.metal;
   const box=this.panel.getBoundingClientRect();
   if(box.bottom>window.innerHeight)this.move(box.left,box.top)
  };
  const grip=$('meterGrip');
  let drag=null;
  grip.onpointerdown=e=>{
   if(e.target.closest?.('button'))return;
   const box=this.panel.getBoundingClientRect();
   drag={x:e.clientX-box.left,y:e.clientY-box.top};grip.setPointerCapture(e.pointerId)
  };
  grip.onpointermove=e=>{if(drag)this.move(e.clientX-drag.x,e.clientY-drag.y)};
  grip.onlostpointercapture=()=>{drag=null};
  window.addEventListener('resize',()=>{
   if(!this.enabled||!this.panel.style.left)return;
   const box=this.panel.getBoundingClientRect();this.move(box.left,box.top)
  });
  this.canvas.onpointerdown=e=>{
   if(this.snapshot){
    this.snapshot=null;this.lastPlot=this.lastText=-Infinity;
    this.panel.dataset.frozen='false';return
   }
   if(!this.data.length)return;
   this.snapshot=this.data.slice();
   this.panel.dataset.frozen='true';this.canvas.setPointerCapture(e.pointerId);
   this.inspect(e)
  };
  this.canvas.onpointermove=e=>{if(this.snapshot)this.inspect(e)}
 }
 move(x,y){
  const box=this.panel.getBoundingClientRect();
  this.panel.style.left=Math.max(4,Math.min(x,window.innerWidth-box.width-4))+'px';
  this.panel.style.top=Math.max(4,Math.min(y,window.innerHeight-box.height-4))+'px'
 }
 toggle(enabled){
  this.enabled=enabled;this.panel.hidden=!enabled;
  $('debugTool').setAttribute('aria-pressed',String(enabled));
  this.reset();
  if(!enabled)return;
  const styles=getComputedStyle(this.panel);
  this.colors=['sand','pbd','water','physics','draw','ui'].map(k=>styles.getPropertyValue('--'+k).trim());
  const box=this.panel.getBoundingClientRect();
  if(this.panel.style.left||box.bottom>window.innerHeight)this.move(box.left,box.top);
  this.plot([],null)
 }
 suspend(){this.pending=null}
 reset(){
  this.pending=this.snapshot=null;this.data.length=0;this.lastPlot=this.lastText=-Infinity;
  this.panel.dataset.frozen='false'
 }
 start(now,sim){
  const begin=performance.now(),p=this.pending;
  if(this.metal)this.metal.peak=0;
  if(p&&now>p.time){
   p.interval=now-p.time;
   if(this.data.length===this.limit)this.data.shift();
   this.data.push(p);
   let total=0,n=0;
   for(let i=this.data.length-1;i>=0&&total<500;i--){total+=this.data[i].interval;n++}
   p.fps=Math.round(1000*n/total);
   if(!this.snapshot){
    if(now-this.lastPlot>=32){this.plot(this.data,null);this.lastPlot=now}
    if(now-this.lastText>=150){this.readout(p);this.lastText=now}
   }
  }
  return sim.profile={time:now,begin,water:0,grains:0,pbd:0,physics:0}
 }
 // The overlay uses the same packing values as the graph. Arrows are
 // net transfers between sites on the last tick, not particle velocity.
 drawMap(c,sim,zoom,p){
  const grid=p.field,flow=sim.pbd.flow;
  const {dx,dy,cols,rows,cells}=grid;
  c.save();
  const palette=['#08759566','#e59500a8','#bd104dca'];
  const paint=g=>{
   for(let j=0,k=0;j<g.rows;j++)for(let i=0;i<g.cols;i++,k++){
    const v=g.cells[k];
    if(v<.025)continue;
    c.fillStyle=palette[v>1?2:v>=.85?1:0];
    c.fillRect(g.left+i*g.dx,g.top+j*g.dy,g.dx,g.dy)
   }
  };
  paint(grid);
  if(p.face)paint(p.face);
  if(flow?.time===sim.t&&flow.count&&flow.items===sim.pbd.items){
   if(this.fx?.length!==cells.length){
    this.fx=new Float32Array(cells.length);this.fy=new Float32Array(cells.length)
   }
   const {fx,fy}=this;
   fx.fill(0);fy.fill(0);
   for(let j=1;j<flow.H-1;j++){
    const row=Math.floor((j-.5)*flow.sy/dy)*cols;
    for(let i=1,k=j*flow.W+1;i<flow.W-1;i++,k++){
     if(!flow.dx[k]&&!flow.dy[k])continue;
     const t=row+Math.floor((i-.5)*flow.sx/dx);
     fx[t]+=flow.dx[k];fy[t]+=flow.dy[k]
    }
   }
   c.lineJoin=c.lineCap='round';
   c.beginPath();
   for(let j=0,k=0;j<rows;j++)for(let i=0;i<cols;i++,k++){
    const d=Math.hypot(fx[k],fy[k]);
    if(!d)continue;
    const r=Math.min(dx,dy)*(.18+.15*Math.min(1,d/20));
    const u=r*fx[k]/d,v=r*fy[k]/d,x=(i+.5)*dx,y=(j+.5)*dy;
    c.moveTo(x-u,y-v);c.lineTo(x+u,y+v);
    c.moveTo(x+.34*u-.55*v,y+.34*v+.55*u);c.lineTo(x+u,y+v);c.lineTo(x+.34*u+.55*v,y+.34*v-.55*u)
   }
   c.lineWidth=3.4/zoom;c.strokeStyle='#392821aa';c.stroke();
   c.lineWidth=1.65/zoom;c.strokeStyle='#fffef5';c.stroke()
  }
  c.restore()
 }
 end(sim,paintStart,c,zoom){
  const p=sim.profile;sim.profile=null;
  p.draw=performance.now()-paintStart;
  if(this.metal){
   const value=Math.round(this.metal.peak*100)+'%';
   if($('metalPeak').textContent!==value)$('metalPeak').textContent=value
  }
  p.bodies=sim.bodies.length;p.drops=sim.water.drops.length;p.countPBD=sim.pbd.items.length;
  // Store numbers, not the live grids, for scrubbing the graph. Sampling
  // is charged to the monitor (UI), outside the simulation and draw timers.
  if(p.countPBD){
   p.groups=sim.pbd.core?.count||0;p.grouped=sim.pbd.core?.grains||0;
   const density=sim.pbd.measureDensity(sim);
   if(this.map)this.drawMap(c,sim,zoom,density);
   p.packing=density.peak;p.facePacking=density.face?.mean
  }
  let sand=0;for(const grain of sim.grains.items)if(grain.moisture>0)sand++;
  p.countSand=sand;
  p.work=performance.now()-p.begin;
  p.ui=Math.max(0,p.work-p.draw-p.physics);
  p.physics=Math.max(0,p.physics-p.water-p.grains-p.pbd);
  this.pending=p
 }
 inspect(e){
  const box=this.canvas.getBoundingClientRect(),data=this.snapshot;
  const i=Math.round((e.clientX-box.left)/box.width*(this.limit-1))-(this.limit-data.length);
  const cursor=Math.max(0,Math.min(data.length-1,i));
  this.plot(data,cursor);this.readout(data[cursor])
 }
 readout(p){
  const ms=v=>v.toFixed(1).replace('.',',');
  $('fpsValue').textContent=p.fps;$('frameMs').textContent=ms(p.interval);
  $('meterState').textContent=this.snapshot?'Срез':'Кадр';
  $('workMs').textContent=ms(p.work);
  $('countBodies').textContent=p.bodies;$('countDrops').textContent=p.drops;
  $('countSand').textContent=p.countSand;$('countPBD').textContent=p.countPBD;
  $('meterPacking').hidden=$('meterCore').hidden=!p.countPBD;
  if(p.countPBD){
   const percent=v=>v==null?'—':Math.round(100*v)+'%';
   $('groupedGrains').textContent=p.grouped;
   $('sandGroups').textContent=p.groups;
   $('peakPacking').textContent=percent(p.packing);
   $('facePacking').textContent=percent(p.facePacking);
   $('peakPacking').classList.toggle('over',Math.round(100*p.packing)>100)
  }
  this.keys.forEach((k,i)=>this.outputs[i].textContent=ms(p[k]))
 }
 plot(data,cursor){
  const c=this.canvas.getContext('2d'),n=data.length;
  const w=this.canvas.width/2,h=this.canvas.height/2;
  c.setTransform(2,0,0,2,0,0);c.clearRect(0,0,w,h);
  const budget=1000/60;
  let top=budget*1.45;
  for(const p of data)top=Math.max(top,p.work*1.08,p.interval*1.08);
  const x=i=>w*(i+this.limit-n)/(this.limit-1),y=ms=>h-(h-4)*ms/top;
  // Paint accumulated height back to front so every band is the
  // exclusive cost of one category, including multiple ticks per frame.
  const sums=new Float64Array(n);
  for(let i=0;i<n;i++)sums[i]=data[i].work;
  for(let j=this.keys.length-1;j>=0;j--){
   c.beginPath();c.moveTo(x(0),h);
   for(let i=0;i<n;i++){
    c.lineTo(x(i),y(sums[i]));sums[i]-=data[i][this.keys[j]]
   }
   c.lineTo(w,h);c.fillStyle=this.colors[j];c.fill()
  }
  c.beginPath();c.moveTo(0,y(budget));c.lineTo(w,y(budget));
  c.strokeStyle='#8c756a99';c.lineWidth=1;c.setLineDash([3,3]);c.stroke();c.setLineDash([]);
  c.beginPath();
  for(let i=0;i<n;i++)c.lineTo(x(i),y(data[i].interval));
  c.lineWidth=1.5;c.lineJoin='round';c.strokeStyle='#453a35';c.stroke();
  c.font='800 10px Nunito, sans-serif';c.fillStyle='#fffdf9eb';c.fillRect(0,y(budget)-12,45,13);
  c.fillStyle='#786357';c.fillText('16,7 мс',5,y(budget)-2);
  if(cursor!==null){
   const u=x(cursor);
   c.beginPath();c.moveTo(u,0);c.lineTo(u,h);c.strokeStyle='#b23132';c.stroke();
   c.beginPath();c.arc(u,y(data[cursor].interval),3,0,2*Math.PI);c.fillStyle='#b23132';c.fill()
  }
 }
}

// Keep the physics clock fixed. Rendering a recent pointer position takes
// priority over replaying a queue of expensive ticks after a slow frame.
class FrameBudget{
 constructor(){this.reset()}
 reset(){
  this.fade=this.strain=this.grace=this.target=0;
  this.credit=this.paint=this.slow=this.cool=this.level=0
 }
 begin(ms,hasSand,bodies=0){
  this.credit+=ms*.06;
  // Busy solid scenes can otherwise add catch-up debt faster than they
  // retire it. Allow short stalls to catch up normally in lighter scenes.
  this.limited=hasSand||bodies>=64;
  const due=Math.floor(this.credit+1e-8);
  this.credit-=this.limited?due:Math.min(6,due);
  // A 30 Hz display may have time for two steps. Don't keep increasing
  // the catch-up budget if the steps themselves are slowing the display.
  this.budget=Math.max(15,Math.min(29,ms*.9));
  return Math.min(hasSand?3:6,due)
 }
 fits(steps,spent){
  // A single costly contact can exhaust the frame even with two bodies.
  // Drop only whole overdue ticks when overloaded. Keep the fractional
  // clock and normal catch-up for inexpensive simulations.
  if(spent+spent/steps+this.paint<=this.budget)return true;
  this.credit%=1;
  return false
 }
 apply(sim){
  const q=sim.pbd;
  // Graphics only. The physical clock and the original sand policy
  // are independent of this visual quality state.
  this.fade+=Math.max(-.022,Math.min(.065,this.target-this.fade));
  sim.visualLevel=Math.max(0,Math.min(1,this.fade));
  if(sim.paused||q.idle||q.items.length<2048)this.level=this.slow=this.cool=0;
  q.coarse=this.level>=1;
  q.relaxed=this.level>=2
 }
 sample(sim,steps,spent,paint){
  this.paint=paint;
  if(!steps||sim.paused)return;
  const q=sim.pbd,large=q.workCount>=2048&&!q.idle;
  const cost=spent/steps+paint;
  const opt=globalThis.__K144;
  if((opt?.stages??7)>=7&&!opt?.no7&&sim.bodies){
   let cells=0,parts=0,pairs=0,wood=false;
   for(const b of sim.bodies){
    if(b.art.fire)cells+=b.art.embers?.size||1;
    if(b.art.charPiece||b.art.fire||b.art.brittle)wood=true;
    parts+=b.parts.length-1
   }
   for(const p of sim.engine.pairs.list)if(p.isActive)pairs++;
   const risk=parts/280+pairs/240+cells/19000+(sim.lastSubsteps||1)*.12+(q.workCount||0)/1400;
   if(wood&&cost>(risk>1?12.4:15)){
    this.grace=0;
    if(++this.strain>=5){this.target=Math.min(1,this.target+.5);this.strain=0}
   }else{
    this.strain=Math.max(0,this.strain-1);
    if(wood&&cost>9.5)this.grace=0;
    else if(++this.grace>=48){this.target=Math.max(0,this.target-.5);this.grace=0}
   }
  }
  // Reduce the surface first. Require another sustained overrun before
  // reducing contact passes. Different exit thresholds avoid flicker.
  if(large&&cost>(this.level?16:14)){
   this.cool=0;
   if(++this.slow>=5&&this.level<2){this.level++;this.slow=0}
  }else{
   this.slow=Math.max(0,this.slow-1);
   if(large&&cost>9)this.cool=0;
   else if(++this.cool>=45){this.cool=0;this.level=Math.max(0,this.level-1)}
  }
 }
}
if(typeof module!=='undefined')module.exports=FrameBudget;
