import {Columns,DISC} from '../core/store.js';
import {SupportPatch} from './support.js';
import {Contacts} from './contacts.js';

const F=Float64Array,U=Uint32Array;
const WINDOW=16;

// Directed support graph. A resting contact must have a path to ground.
// Its two extreme bearing points must bracket the centre of mass. Side
// seams never form an island, and circular references cannot seed rest.
export class Islands extends Columns {
  constructor(){
    super({queue:U,head:U,low:F,high:F,left:U,right:U,ready:Uint8Array,base:Uint8Array});
    this.links=new U(0);this.valid=new Uint8Array(0);
    this.tail=0;
    this.current=new Contacts();
    this.previous=new Contacts();
    this.held=-1;this.patch=new SupportPatch();
  }
  begin(s){
    const spare=this.previous;
    this.previous=this.current;
    this.current=spare;
    spare.begin(s.rigid,this.previous);
    return spare;
  }
  measure(b,i,m,chip){
    const r=b.radius[i],x=b.x[i],y=b.y[i],a=b.angle[i];
    const travel=(x-b.px[i])**2+(y-b.py[i])**2+(r*(a-b.pa[i]))**2;
    const speed=b.vx[i]**2+b.vy[i]**2+(r*b.spin[i])**2;
    // Build confidence gradually in low motion, without feeding
    // projection into velocity. Forget it on impact or loss of support.
    // A compressed base may carry weight while still actively solving
    // side contacts. Never damp it just because it has carried weight.
    if(!m.support[i]||m.control[i]||b.shape[i]===DISC||speed>225||travel>.12){
      m.settled[i]=0;
    }else if(speed<100&&travel<.04){
      if(m.settled[i]<12)m.settled[i]++;
    }else if(m.settled[i])m.settled[i]--;
    const supported=chip&&m.settled[i]>=8&&m.support[i]&&!m.joint[i]&&!m.control[i]&&
      speed<64&&travel<.018;
    m.resting[i]=supported?Math.min(255,m.resting[i]+1):0;
    if(m.control[i]||m.joint[i]||speed>64||travel>.018){
      b.quiet[i]=0;return false;
    }
    // A window binds net drift as well as instantaneous speed. Alternating
    // projection noise can cancel, but steady sliding and rolling cannot.
    // A long thin chip can move its tip more than its narrow gauge.
    // Use the full radius for the angular drift, and a subpixel error
    // floor for fragments. Ground path and two bearing tests still apply.
    const calm=supported&&!m.stressed[i];
    const limit=Math.max(calm?.18:0,Math.min(.28,.036*Math.min(b.r[i],b.halfY[i])));
    if(!b.quiet[i]||(x-b.restX[i])**2+(y-b.restY[i])**2+(r*(a-b.restA[i]))**2>limit*limit){
      b.restX[i]=x;b.restY[i]=y;b.restA[i]=a;b.quiet[i]=1;
      return false;
    }
    // Dissipate tiny residual solver impulses only after repeated low
    // motion on a supporting face. A grip and its neighbours bypass this.
    // A very thin contact may be flagged loaded by the gravity
    // predictor alone. Only damp if there is stable support, measured
    // low drift, and the post-projection velocity is already tiny.
    if(!m.loaded[i]&&m.settled[i]>=4||m.resting[i]>=16&&speed<9&&travel<.0016){
      const damp=m.resting[i]>=16?.12:calm?.15:m.settled[i]<10?.60:.25;
      b.vx[i]*=damp;b.vy[i]*=damp;b.spin[i]*=damp;
    }
    return ++b.quiet[i]>=WINDOW&&speed<6.25&&(travel<.0025||b.quiet[i]>=2*WINDOW&&speed<.25);
  }
  offer(b,i,slot,x){
    if(this.ready[i]!==1)return;
    if(x<this.low[i]){this.low[i]=x;this.left[i]=slot}
    if(x>this.high[i]){this.high[i]=x;this.right[i]=slot}
    if(this.low[i]>.06||this.high[i]<-.06)return;
    this.ready[i]=2;
    this.queue[this.tail++]=i;
  }
  support(b,c,k,i,slot){
    if(this.ready[i]!==1)return;
    const arm=c.i[k]===i?c.ax:c.bx;
    // Prefer a complete face to two independent corner supports.
    if(k>0&&c.i[k-1]===c.i[k]&&c.j[k-1]===c.j[k]&&
       c.y[k-1]===c.y[k]&&arm[k]*arm[k-1]<0&&this.valid[k-1]){
      this.offer(b,i,slot,0);this.left[i]=this.right[i]=slot;
    }else this.offer(b,i,slot,arm[k]);
  }
  // A loaded base may still be solving its lateral contacts. Monitor it
  // until retirement instead of making every quiet level above do work.
  watch(s,k){
    if(!k)return;
    const b=s.rigid,i=s.slots.row[k];
    if(b.sleep[i]||b.watch[i]||this.ready[i]===2)return;
    b.watch[i]=1;
  }
  // The watcher is only a hint. Test the actual dependents, never
  // restart the base's quiet window just because its pose has drifted.
  review(s,i,m,down){
    const b=s.rigid,v=b.slot[i],index=s.supportIndex,p=index.pairs;
    const cause=m.control[i]?'grip':!m.support[i]?'unbacked':'';
    let keep=0;
    for(let link=index.sweep.first[v];link;link=p.links.next[link]){
      const e=link>>>1;
      if(!p.order[e])continue;
      const slot=link&1?p.a[e]:p.b[e],j=s.slots.row[slot];
      if(!b.sleep[j]||b.parentA[j]!==v&&b.parentB[j]!==v)continue;
      const reason=cause||this.patch.check(s,i,j,down);
      if(reason)wake(s,slot,null,reason);
      else keep=1;
    }
    b.watch[i]=keep;
  }
  sleep(s,held,gravity,m){
    const b=s.rigid,c=this.current,down=Math.sign(gravity);
    this.reserve(b.size);
    this.tail=0;
    let eligible=false;
    for(let n=0;n<b.active;n++){
      const i=b.live[n];
      if(b.watch[i])this.review(s,i,m,down);
      this.head[i]=this.ready[i]=this.base[i]=0;
      if(!this.measure(b,i,m,m.fragment(b,i))||i===held)continue;
      this.low[i]=Infinity;this.high[i]=-Infinity;
      this.ready[i]=1;eligible=true;
    }
    if(!eligible)return b.active;
    if(c.size>this.links.length){
      this.links=new U(c.size*2);this.valid=new Uint8Array(c.size*2);
    }
    let roots=0;
    // Reject deep residual overlap on either endpoint before seeding
    // supports. sep is measured before the positional projection.
    for(let k=0;k<c.size;k++){
      const i=c.i[k],j=c.j[k],ny=c.y[k]*down;
      const gap=c.sep[k]+c.x[k]*((j<0?0:m.deltaX[j])-m.deltaX[i])+
        c.y[k]*((j<0?0:m.correction[j])-m.correction[i]);
      this.valid[k]=gap<=.055;
      if(!this.valid[k])continue;
      if(gap<0){
        const span=Math.min(b.r[i],b.halfY[i],j<0?Infinity:b.r[j],j<0?Infinity:b.halfY[j]);
        if(gap< -Math.min(1.2,.12*span)){
          this.ready[i]=0;if(j>=0)this.ready[j]=0;
        }
      }
      // loaded is a prediction before projection. A deep row rejects
      // its own endpoints above, not every neighbour of either body.
      if(Math.abs(ny)<.48)continue;
      const lower=ny>0?j:i,upper=ny>0?i:j;
      if(upper<0||b.sleep[upper])continue;
      if(lower<0||b.sleep[lower]){
        if(!this.base[upper]){
          this.base[upper]=1;this.queue[roots++]=upper;
        }
      }else{
        this.links[k]=this.head[lower];this.head[lower]=k+1;
      }
    }
    // A monitored live base must itself have a chain of real upward
    // reactions. Never certify a free-falling cluster from internal edges.
    for(let n=0;n<roots;n++){
      const i=this.queue[n];
      if(m.control[i]||m.settled[i]<6||b.quiet[i]<2){this.base[i]=0;continue}
      for(let u=this.head[i];u;u=this.links[u-1]){
        const k=u-1,j=c.i[k]===i?c.j[k]:c.i[k];
        if(!this.base[j]&&!m.control[j]&&m.settled[j]>=6&&b.quiet[j]>=2){
          this.base[j]=1;this.queue[roots++]=j;
        }
      }
    }
    if(!down){
      for(let n=0;n<b.active;n++){
        const i=b.live[n];if(this.ready[i])this.offer(b,i,0,0);
      }
    }else{
      for(let k=0;k<c.size;k++){
        const i=c.i[k],j=c.j[k],ny=c.y[k]*down;
        if(!this.valid[k])continue;
        if(ny>=.48&&(j<0||b.sleep[j]||this.base[j])&&!b.sleep[i]&&c.sep[k]<=0)
          this.support(b,c,k,i,j<0?0:b.slot[j]);
        if(ny<=-.48&&j>=0&&(b.sleep[i]||this.base[i])&&!b.sleep[j])
          this.support(b,c,k,j,b.slot[i]);
      }
    }
    for(let n=0;n<this.tail;n++){
      const lower=this.queue[n];
      for(let u=this.head[lower];u;u=this.links[u-1]){
        const k=u-1,above=c.i[k]===lower?c.j[k]:c.i[k];
        this.support(b,c,k,above,b.slot[lower]);
      }
    }
    // A tilted box wedged between a bearing point and a loaded side
    // can also balance its torque. A wall alone never supplies gravity.
    if(b.active>this.tail&&down){
      for(let k=0;k<c.rigidEnd;k++){
        if(!this.valid[k]||Math.abs(c.y[k])>.45||c.n[k]<=0)continue;
        const i=c.i[k],j=c.j[k];
        const a=b.sleep[i]||this.ready[i]!==1||this.low[i]===Infinity?j:i;
        const d=a===i?j:i;
        if(!b.sleep[d]&&!this.base[d]||b.sleep[a]||this.ready[a]!==1||this.low[a]===Infinity||
           b.quiet[a]<2*WINDOW||b.shape[a]===DISC)continue;
        const torque=(a===i?c.armA[k]:-c.armB[k])*down;
        if(this.low[a]>0&&torque<0||this.high[a]<0&&torque>0)
          this.offer(b,a,b.slot[d],torque);
      }
    }
    // A tilted face can lose its second corner after the position pass.
    // Accept a persistent opposing impulse inside one gravity increment
    // only with another *touching*, grounded witness. The second anchor
    // is invalidated on movement of either support.
    if(this.tail<b.active&&down){
      for(let k=0;k<c.size;k++){
        if(this.valid[k]||c.n[k]<=0)continue;
        const ny=c.y[k]*down;
        if(Math.abs(ny)<.75)continue;
        const i=ny>0?c.i[k]:c.j[k],j=ny>0?c.j[k]:c.i[k];
        if(i<0||b.sleep[i]||this.ready[i]!==1||this.low[i]===Infinity||
           b.quiet[i]<2*WINDOW||j>=0&&!b.sleep[j]&&!this.base[j]||b.shape[i]===DISC)continue;
        const gap=c.sep[k]+c.x[k]*((c.j[k]<0?0:m.deltaX[c.j[k]])-m.deltaX[c.i[k]])+
          c.y[k]*((c.j[k]<0?0:m.correction[c.j[k]])-m.correction[c.i[k]]);
        if(gap<=Math.min(.24,Math.abs(m.fall)))
          this.offer(b,i,j<0?0:b.slot[j],ny>0?c.ax[k]:c.bx[k]);
      }
    }
    if(!this.tail)return b.active;
    let count=0;
    for(let n=0;n<b.active;n++){
      const i=b.live[n];
      if(this.ready[i]!==2){
        b.pos[i]=count;b.live[count++]=i;continue;
      }
      b.watch[i]=0;
      this.watch(s,this.left[i]);this.watch(s,this.right[i]);
      b.spin[i]=b.vx[i]=b.vy[i]=0;b.sleep[i]=1;
      b.px[i]=b.x[i];b.py[i]=b.y[i];b.pa[i]=b.angle[i];
      b.parentA[i]=this.left[i];b.parentB[i]=this.right[i];
      m.retire(b,i);s.game?.sleeping(i);
    }
    b.active=count;
    return count;
  }
}

// A moved support wakes its dependents before integration. The live tail
// doubles as a queue, stable slots survive row swaps. During detection
// enqueue the incident pairs of every newly awakened body immediately.
export function wake(s,k,batch=null,reason='other'){
  const b=s.rigid,p=s.slots,index=s.supportIndex;
  if(p.layer[k]!==1)return;
  const i=p.row[k];
  b.quiet[i]=0;
  if(!b.sleep[i]&&!b.watch[i])return;
  let cursor=b.active;
  let root=!b.sleep[i];
  if(!root){b.sleep[i]=0;b.pos[i]=cursor;b.live[b.active++]=i}
  const pairs=index.pairs,q=index.sweep;
  while(root||cursor<b.active){
    const row=root?i:b.live[cursor++],v=b.slot[row];
    if(!root){
      s.woken++;
      s.traceWake?.(row,batch?'contact':reason);
      s.resolver.resume(b,row);
    }
    root=false;
    b.watch[row]=b.quiet[row]=b.parentA[row]=b.parentB[row]=0;
    for(let link=q.first[v];link;link=pairs.links.next[link]){
      const e=link>>>1;
      if(!pairs.order[e])continue;
      if(batch)batch.include(e);
      const j=p.row[link&1?pairs.a[e]:pairs.b[e]];
      if(!b.sleep[j]||b.parentA[j]!==v&&b.parentB[j]!==v)continue;
      b.sleep[j]=0;b.pos[j]=b.active;b.live[b.active++]=j;
    }
  }
}
