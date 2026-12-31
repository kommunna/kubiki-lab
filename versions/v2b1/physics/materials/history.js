import {Columns} from '../core/store.js';
const F=Float64Array;
export const CONTACT_WINDOW=Math.ceil(.16*60), CUT_WINDOW=Math.ceil(.28*60);

// Work belongs to an excursion of load, not to the number of frames.
// One peak per sustained compression and one for the impact envelope.
// Slot ownership survives dense row swaps. A new handle starts unloaded.
export class History extends Columns {
  constructor(){
    super({owner:F,last:F,press:F,inherited:F,lastHit:F,peak:F,other:F,nx:F,ny:F});
  }
  open(k,id){
    this.reserve(k+1);
    if(this.owner[k]===id)return;
    this.owner[k]=id;this.last[k]=this.lastHit[k]=-Infinity;
    this.inherited[k]=this.press[k]=this.peak[k]=this.other[k]=0;
  }
  pressure(k,t,value){
    if(value<=0)return 0;
    const prev=t-this.last[k]>CONTACT_WINDOW?0:this.press[k];
    this.last[k]=t;this.press[k]=Math.max(prev,value);
    return Math.max(0,value-prev);
  }
  impact(k,t,h,other,value,recentCut,sibling){
    if(value<=0)return 0;
    const age=t-this.lastHit[k];
    // Explicit hammer pulses are separate commands. A real heavy
    // impact from a different body or direction also breaks through.
    const distinct=other!==this.other[k]||h.nx*this.nx[k]+h.ny*this.ny[k]<.32;
    const fresh=h.source===5||value>=1&&(distinct||age>1);
    if(recentCut&&h.source!==5&&(value<1||age<=1&&(sibling||!distinct)))return 0;
    const prev=fresh||age>CONTACT_WINDOW?0:this.peak[k];
    this.lastHit[k]=t;
    if(prev>=value)return 0;
    this.peak[k]=value;this.other[k]=other;this.nx[k]=h.nx;this.ny[k]=h.ny;
    return value-prev;
  }
}
