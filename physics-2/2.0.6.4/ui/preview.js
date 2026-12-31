import {Damage} from './damage.js';

import {paint} from './material.js';
import {BOX,POLYGON,WOOD,IRON} from '../core/store.js';
import {CHUNK} from '../spatial/grid.js';

const clay=['#c96c44','#de8356','#e59a65','#d97b4c'];
const ochre=['#b17632','#c98a40','#deae57','#96632a'];
const blue=['#218197','#579eaf','#357f99','#6cb8c0'];
const tau=2*Math.PI;
export class Preview {
  constructor(canvas){
    this.canvas=canvas;this.pen={edge:null};
    this.ctx=canvas.getContext('2d');
    this.layer=document.createElement('canvas');
    this.tiles=false;this.damage=new Damage();
  }
  dimensions(){return [this.canvas.width,this.canvas.height]}
  prepare(rt){
    const W=rt.indexWidth,H=rt.indexHeight;
    const c=this.canvas,w=Math.round(c.getBoundingClientRect().width*devicePixelRatio)||W;
    this.version=null;
    if(this.w===w&&this.worldWidth===W)return;
    this.worldWidth=W;
    this.w=w;this.version=null;
    c.width=this.layer.width=w;
    c.height=this.layer.height=Math.round(w*H/W);
    const g=this.layer.getContext('2d');
    g.setTransform(w/W,0,0,c.height/H,0,0);
    g.fillStyle='#fffcf5';g.fillRect(0,0,W,H);
    g.fillStyle='#dfd8c9';
    for(let i=12;i<W;i+=24)for(let j=12;j<H;j+=24)g.fillRect(i,j,2,2);
  }
  draw(rt){
    const s=rt.store;
    if(this.version===s.version&&(!this.tiles||this.tick===rt.clock.tick))return;
    const sx=this.w/rt.indexWidth,sy=this.canvas.height/rt.indexHeight,b=s.rigid;
    const local=this.damage.begin(rt,this,sx,sy);
    const g=local?this.damage.scratch.getContext("2d"):this.ctx;
    this.pen.edge=null;
    g.resetTransform();g.drawImage(this.layer,0,0);
    for(let i=0;i<b.size;i++){
      if(local&&this.damage.outside(b,i))continue;
      const x=b.x[i],y=b.y[i],r=b.r[i],h=b.halfY[i],a=b.angle[i];
      const c=b.cached?.[i]===a?b.cos[i]:Math.cos(a),v=b.cached?.[i]===a?b.sin[i]:Math.sin(a),shade=(i+(i>>3))&3;
      g.setTransform(c*sx,v*sy,-v*sx,c*sy,x*sx,y*sy);
      if(b.material[i]===WOOD||b.material[i]===IRON){
        paint(g,s,b,i,s.materials?.states[b.slot[i]],shade,this.pen);
      }else if(b.shape[i]===POLYGON){
        const rings=s.shapes[b.geometry[i]].visual;
        g.fillStyle='#c97048';g.beginPath();
        for(let z=0;z<rings.length;z++){
          const points=rings[z];
          g.moveTo(points[0],points[1]);
          for(let j=2;j<points.length;j+=2)g.lineTo(points[j],points[j+1]);
          g.closePath();
        }
        g.fill('evenodd');
      }else if(b.shape[i]===BOX){
        g.fillStyle='#9d5035';g.fillRect(-r,-h,2*r,2*h);
        g.fillStyle=clay[shade];g.fillRect(-r+.6,-h+.5,2*r-1.6,2*h-2);
        g.fillStyle='#ffffff55';g.fillRect(-r+.6,-h+.5,2*r-1.6,1.3);
      }else{
        g.fillStyle=blue[shade];g.beginPath();g.arc(0,0,r,0,tau);g.fill();
      }
      if(rt.grip.selection.size&&rt.grip.selection.has(s.slots.id[b.slot[i]])){
        this.pen.edge=null;g.lineWidth=2/sx;g.strokeStyle='#184f60';g.strokeRect(-r,-h,2*r,2*h);
      }
    }
    g.setTransform(sx,0,0,sy,0,0);
    for(let j=2;j<=3;j++){
      const p=s.layers[j],palette=j===2?ochre:blue;
      for(let i=0;i<p.size;i++){
        g.fillStyle=palette[(i+(i>>3))&3];
        g.beginPath();g.arc(p.x[i],p.y[i],p.r[i],0,tau);g.fill();
      }
    }
    const dust=rt.world.materials.dust;
    if(dust.count){
      g.fillStyle='#ab632c';
      for(let j=0;j<dust.count;j++){
        const r=dust.r[j];
        g.globalAlpha=1-dust.age[j]/.45;
        g.fillRect(dust.x[j]-r,dust.y[j]-r,2*r,1.35*r);
      }
      g.globalAlpha=1;
    }
    if(rt.scene.id==='press'){
      g.strokeStyle='#382f28';g.lineWidth=4;g.setLineDash([9,8]);
      g.beginPath();g.moveTo(822,570);g.lineTo(1170,570);g.stroke();g.setLineDash([]);
    }
    const grip=rt.grip,i=grip.row();
    if(i>=0){
      const c=Math.cos(b.angle[i]),t=Math.sin(b.angle[i]);
      g.lineWidth=1.5/sx;g.strokeStyle='#ab4426';g.beginPath();
      g.moveTo(b.x[i]+grip.u*c-grip.v*t,b.y[i]+grip.u*t+grip.v*c);
      g.lineTo(grip.x,grip.y);g.stroke();
      g.beginPath();g.arc(grip.x,grip.y,4/sx,0,tau);g.stroke();
    }
    if(this.tiles){
      const d=rt.index.dirty;
      g.lineWidth=1/sx;g.strokeStyle='#254d5d88';
      for(let i=0;i<d.size;i++){
        const id=d.list[i],x=id%d.cols*CHUNK,y=Math.floor(id/d.cols)*CHUNK;
        g.fillStyle=d.mask[id]===1?'#e7874128':'#258d9628';
        g.fillRect(x,y,CHUNK,CHUNK);g.strokeRect(x,y,CHUNK,CHUNK);
      }
    }
    if(local)this.damage.present(this.ctx);
    this.version=s.version;this.tick=rt.clock.tick;
  }
}

export function graph(c,frames){
  const w=c.width=Math.round(c.clientWidth*devicePixelRatio);
  const h=c.height=Math.round(c.clientHeight*devicePixelRatio);
  const g=c.getContext('2d'),n=Math.max(60,frames.length),dx=w/n;
  const max=Math.max(25,...frames.map(f=>f.interval))*1.08,sy=h/max;
  for(let i=0;i<frames.length;i++){
    const f=frames[i],x=i*dx;
    let y=h;
    for(const [color,v] of [['#bc603c',f.tickMs],['#327d83',f.drawMs],['#dfd9c9',f.otherMs]]){
      g.fillStyle=color;g.fillRect(x,y,dx+.1,-v*sy);y-=v*sy;
    }
  }
  g.beginPath();g.strokeStyle='#534538';g.lineWidth=1.3*devicePixelRatio;
  frames.forEach((f,i)=>g.lineTo((i+.5)*dx,h-sy*f.interval));g.stroke();
  g.setLineDash([5*devicePixelRatio,4*devicePixelRatio]);g.strokeStyle='#bd5035';
  g.beginPath();g.moveTo(0,h-sy*1000/60);g.lineTo(w,h-sy*1000/60);g.stroke();
}
