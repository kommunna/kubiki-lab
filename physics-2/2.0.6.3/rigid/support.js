import {Detector,skin} from './collision.js';

// Validate one directed support edge against the *final* contact patch.
// No solver rows, impulses or cached prediction corners are touched.
// Detector supplies the same interface for convex and compound leaves.
export class SupportPatch {
  detector=new Detector();
  b;down;left;right;touch;pressure;turn;slide;dx;dy;da;
  constructor(){this.detector.out=this}
  check(s,i,j,down){
    const b=this.b=s.rigid;
    this.down=down;
    this.dx=b.x[i]-b.px[i];this.dy=b.y[i]-b.py[i];
    this.da=b.angle[i]-b.pa[i];
    this.left=this.right=this.touch=this.pressure=this.turn=this.slide=false;
    this.detector.pair(s,i,j,false);
    if(this.pressure)return 'pressure';
    if(this.turn)return 'turn';
    if(this.slide)return 'slide';
    if(!this.touch)return 'gap';
    const slot=b.slot[i];
    if(b.parentA[j]===slot&&!this.left||b.parentB[j]===slot&&!this.right)return 'edge';
    return '';
  }
  add(i,j,x,y,px,py,gap){
    if(gap>skin)return;
    const b=this.b;
    const span=Math.min(b.r[i],b.r[j],b.halfY[i],b.halfY[j]);
    // Velocity at the load point, not at a remote corner of the AABB.
    const rx=px-b.x[i],ry=py-b.y[i];
    const u=this.dx-ry*this.da,v=this.dy+rx*this.da;
    if(gap< -Math.min(1.2,.12*span)||u*x+v*y>.14)this.pressure=true;
    if(Math.abs(this.da)*Math.hypot(rx,ry)>.14)this.turn=true;
    if(Math.abs(v*x-u*y)>.14)this.slide=true;
    const bearing=-y*this.down>=.48;
    if(!bearing&&Math.abs(y)>.45)return;
    // A lateral brace acts by moment, a bearing face by its footprint.
    const arm=bearing?px-b.x[j]:((py-b.y[j])*x-(px-b.x[j])*y)*this.down;
    if(arm<=skin)this.left=true;
    if(arm>=-skin)this.right=true;
    this.touch=true;
  }
}
