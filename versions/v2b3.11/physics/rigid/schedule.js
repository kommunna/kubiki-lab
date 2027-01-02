import {Columns} from '../core/store.js';

// One 60 Hz clock. Only the tight bounds and the local CCD queue persist.
export class Schedule extends Columns {
  constructor(){
    super({live:Uint32Array,l:Float64Array,t:Float64Array,d:Float64Array,right:Float64Array});
  }
  discrete(s,dt){
    this.reserve(s.rigid.size);
    this.dt=dt;
  }
}
