import {W,H} from '../bench/scenes.js';
import {CUBE,SAND,OUTLINE} from '../core/store.js';

// A static, full-density diagnostic preview, never a physics result.
export class Preview {
  constructor(canvas){
    this.canvas=canvas;
    this.ctx=canvas.getContext('2d');
    this.layer=document.createElement('canvas');
  }
  dimensions(){return [this.canvas.width,this.canvas.height]}
  prepare(rt){
    const c=this.canvas, w=Math.round(c.getBoundingClientRect().width*devicePixelRatio)||W;
    if(c.width!==w||!this.layer.width||this.layer.width!==w){
      c.width=this.layer.width=w;
      c.height=this.layer.height=Math.round(w*H/W);
    }
    if(this.version===rt.store.version&&this.w===w)return;
    const g=this.layer.getContext('2d');
    g.setTransform(w/W,0,0,c.height/H,0,0);
    g.fillStyle='#fffcf5';g.fillRect(0,0,W,H);
    g.fillStyle='#dfd8c9';
    for(let i=12;i<W;i+=24)for(let j=12;j<H;j+=24)g.fillRect(i,j,2,2);
    const s=rt.store,id=rt.scene.id;
    const clay=['#c96c44','#de8356','#e59a65','#d97b4c'];
    const ochre=['#b17632','#c98a40','#deae57','#96632a'];
    const blue=['#218197','#579eaf','#357f99','#6cb8c0'];
    for(let i=0;i<s.size;i++){
      const x=s.x[i],y=s.y[i],r=s.r[i],k=s.kind[i],shade=(i*17+(i>>3))%4;
      if(k===OUTLINE){
        g.fillStyle='#c97048';g.beginPath();
        for(let j=0;j<s.contour.length;j+=2)g.lineTo(s.contour[j],s.contour[j+1]);
        g.closePath();g.fill();
      }else if(k===CUBE&&(id!=='press'||i===299)){
        g.fillStyle='#9d5035';g.fillRect(x-r,y-r,2*r,2*r);
        g.fillStyle=clay[shade];g.fillRect(x-r+.6,y-r+.5,2*r-1.6,2*r-2);
        g.fillStyle='#ffffff55';g.fillRect(x-r+.6,y-r+.5,2*r-1.6,1.3);
      }else{
        g.fillStyle=(k===SAND?ochre:blue)[shade];
        g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();
      }
    }
    if(id==='press'){
      g.strokeStyle='#382f28';g.lineWidth=4;g.setLineDash([9,8]);
      g.beginPath();g.moveTo(822,570);g.lineTo(1170,570);g.stroke();g.setLineDash([]);
    }
    this.version=s.version;this.w=w;s.dirty=null;
  }
  draw(rt){
    if(this.version!==rt.store.version)this.prepare(rt);
    this.ctx.drawImage(this.layer,0,0);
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
