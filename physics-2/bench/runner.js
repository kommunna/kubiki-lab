import {fingerprint} from './scenes.js';
import {History,finish,sample,summarize} from './metrics.js';

// Runs are bounded by simulation ticks, independent of display refresh.
// Allow a complete catch-up frame at the end and report its true tick count.
export const PROTOCOL={version:1,warmup:12,ticks:190,hz:60};
export class Runner {
  constructor(runtime,renderer,time=()=>performance.now()){
    this.runtime=runtime;this.renderer=renderer;this.time=time;
    this.history=new History();
    this.pending=null;
    this.results=[];
    this.phase='live';
    this.frame=sample();
  }
  load(scene,seed){
    this.runtime.load(scene,seed);
    this.hash=fingerprint(this.runtime);
    this.pending=null;
    this.history.reset();
    this.renderer.prepare(this.runtime);
  }
  preview(scene,seed){
    this.phase='live';this.queue=[];
    this.load(scene,seed);
  }
  start(list,seed){
    if(!list.length)throw Error('Нет сценариев');
    this.results=[];this.queue=list.slice();
    this.seed=seed;this.total=list.length;
    this.next();
  }
  next(){
    this.phase='warmup';
    this.load(this.queue.shift(),this.seed);
  }
  get running(){return this.phase==='warmup'||this.phase==='measure'}
  suspend(){
    this.runtime.clock.suspend();this.pending=null;
    // Do not splice a hidden tab or a resized canvas into a timing sample.
    if(this.running){this.phase='warmup';this.load(this.runtime.scene,this.seed)}
  }
  close(){
    const {scene,seed}=this.runtime;
    const summary=summarize(this.rows);
    this.results.push({id:scene.id,name:scene.name,mode:'scaffold',seed,hash:this.hash,
      required:scene.needs,commands:scene.commands,count:scene.count,
      canvas:this.renderer.dimensions?.()??null,summary,frames:this.rows});
    if(this.queue.length)this.next();
    else this.phase='done';
  }
  update(){
    if(this.phase==='done')return;
    const rt=this.runtime;
    let now=this.time();
    if(this.pending){
      const f=finish(this.pending,now);
      this.history.add(f);
      if(this.phase==='measure')this.rows.push({...f});
      this.pending=null;
      if(this.phase==='measure'&&rt.clock.tick>=PROTOCOL.ticks){
        this.close();
        if(this.phase==='done')return;
        now=this.time();
      }else if(this.phase==='warmup'&&rt.clock.tick>=PROTOCOL.warmup){
        const hash=this.hash;
        this.load(rt.scene,this.seed);
        if(hash!==this.hash)throw Error('Не совпало состояние после прогрева');
        this.rows=[];this.phase='measure';now=this.time();
      }
    }
    const f=this.frame;
    f.start=now;
    rt.run(now,f);
    const begin=this.time();
    this.renderer.draw(rt);
    f.drawMs=this.time()-begin;
    f.workMs=this.time()-now;
    f.heap=globalThis.performance?.memory?.usedJSHeapSize??null;
    this.pending=f;
  }
}
