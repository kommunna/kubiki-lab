import {Columns} from '../core/store.js';

// Device-space damage on the existing backing store. Keep the last
// PRESENTED poses, including bodies retired between two RAF callbacks.
// For separate moving clusters a large union deliberately selects full draw.
export class Damage extends Columns {
  constructor(){
    super({x:Float64Array,y:Float64Array,a:Float64Array,revision:Float64Array,stamp:Uint32Array,selected:Uint8Array});
    this.count=-1;
    this.hasLine=false;this.dustCount=0;
    this.dustXY=new Float32Array(0);
  }
  include(x,y,r){
    this.left=Math.min(this.left,x-r);this.top=Math.min(this.top,y-r);
    this.right=Math.max(this.right,x+r);this.bottom=Math.max(this.bottom,y+r);
  }
  line(x,y,endX,endY){
    this.include(x,y,7);this.include(endX,endY,7);
  }
  begin(rt,view,sx,sy){
    const s=rt.store,b=s.rigid,hand=rt.grip,c=view.canvas;
    const enabled=b.active*3<b.size&&!view.tiles&&!s.sand.size&&!s.water.size&&!rt.scene.indexOnly;
    const local=enabled&&this.count===b.size&&view.version!==null&&
      this.store===s;
    this.store=s;
    this.count=enabled?b.size:-1;
    if(!enabled)return false;
    this.reserve(b.size);
    this.left=c.width;this.top=c.height;this.right=this.bottom=0;
    const scale=this.scale=Math.max(sx,sy);
    const selection=hand.selection;
    let full=!local;
    for(let i=0;i<b.size;i++){
      const selected=selection.size?+selection.has(s.slots.id[b.slot[i]]):0;
      const x=b.x[i]*sx,y=b.y[i]*sy,a=b.angle[i];
      if(this.revision[i]!==b.revision[i])full=true;
      if(!full){
        if(x===this.x[i]&&y===this.y[i]&&a===this.a[i]&&selected===this.selected[i]&&this.stamp[i]===b.damageRevision[i])continue;
        const r=b.radius[i]*scale+4;
        this.include(this.x[i],this.y[i],r);this.include(x,y,r);
      }
      this.stamp[i]=b.damageRevision[i];
      this.x[i]=x;this.y[i]=y;this.a[i]=a;
      this.revision[i]=b.revision[i];this.selected[i]=selected;
    }
    const dust=rt.world.materials.dust;
    for(let i=0;i<this.dustCount;i++)this.include(this.dustXY[2*i],this.dustXY[2*i+1],3*scale+2);
    if(this.dustXY.length<dust.count*2)this.dustXY=new Float32Array(dust.capacity*2);
    this.dustCount=dust.count;
    for(let i=0;i<dust.count;i++){
      const x=this.dustXY[2*i]=dust.x[i]*sx,y=this.dustXY[2*i+1]=dust.y[i]*sy;
      this.include(x,y,3*scale+2);
    }
    if(this.hasLine)this.line(this.ax,this.ay,this.tx,this.ty);
    const i=hand.row();
    this.hasLine=i>=0;
    if(this.hasLine){
      const co=b.cos[i],si=b.sin[i];
      this.ax=(b.x[i]+hand.u*co-hand.v*si)*sx;
      this.ay=(b.y[i]+hand.u*si+hand.v*co)*sy;
      this.tx=hand.x*sx;this.ty=hand.y*sy;
      this.line(this.ax,this.ay,this.tx,this.ty);
    }
    if(full)return false;
    this.left=Math.max(0,Math.floor(this.left));this.top=Math.max(0,Math.floor(this.top));
    this.right=Math.min(c.width,Math.ceil(this.right));this.bottom=Math.min(c.height,Math.ceil(this.bottom));
    const w=this.right-this.left,h=this.bottom-this.top;
    if(w<=0||h<=0||w*h>.45*c.width*c.height)return false;
    // Clipping a rotated fill changes antialiasing on Skia. Rasterize
    // uncut neighbours at the original transform, then copy integer pixels.
    this.scratch??=document.createElement('canvas');
    if(this.scratch.width!==c.width||this.scratch.height!==c.height){
      this.scratch.width=c.width;this.scratch.height=c.height;
    }
    this.partial=(this.partial||0)+1;
    return true;
  }
  present(g){
    const x=this.left,y=this.top,w=this.right-x,h=this.bottom-y;
    g.resetTransform();
    g.drawImage(this.scratch,x,y,w,h,x,y,w,h);
  }
  outside(b,i){
    const r=b.radius[i]*this.scale+4,x=this.x[i],y=this.y[i];
    return x+r<this.left||x-r>this.right||y+r<this.top||y-r>this.bottom;
  }
}
