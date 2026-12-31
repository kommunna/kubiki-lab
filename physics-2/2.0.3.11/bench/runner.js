import {fingerprint} from './scenes.js';
import {History,finish,sample,summarize} from './metrics.js';

// Runs are bounded by simulation ticks, independent of display refresh.
// The terminal tick is part of the fixture. Live playback has no terminal tick.
export const PROTOCOL={version:14,warmup:12,ticks:190,sceneTicks:{dense:150,flick:209,throw:128,mixed:300,drag:180,sand:84},hz:60};
export class Runner {
  constructor(runtime,renderer,time=()=>performance.now()){
    this.runtime=runtime;this.renderer=renderer;this.time=time;
    this.history=new History();
    this.pending=null;
    this.results=[];
    this.phase='live';
    this.frame=sample();
    this.pool=[];
  }
  load(scene,seed){
    this.resume=false;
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
  get ticks(){return PROTOCOL.sceneTicks[this.runtime.scene.id]??PROTOCOL.ticks}
  get running(){return this.phase==='warmup'||this.phase==='measure'}
  suspend(){
    this.resume=false;
    this.runtime.clock.suspend();this.pending=null;
    // Do not splice a hidden tab or a resized canvas into a timing sample.
    if(this.running){this.phase='warmup';this.load(this.runtime.scene,this.seed)}
  }
  close(){
    const {scene,seed}=this.runtime;
    const summary=summarize(this.rows);
    this.results.push({id:scene.id,solver:this.runtime.world.softSteps?"soft"+this.runtime.world.softSteps:this.runtime.world.solver.gameMode?"game":this.runtime.world.solver.legacy?"classic":this.runtime.world.solver.networkMode?"network":"pgs",name:scene.name,mode:scene.indexOnly?'broadphase':this.runtime.store.sand.size?'granular':'rigid',grip:this.runtime.grip.free?'pivot':'locked',seed,hash:this.hash,
      required:scene.needs,commands:scene.commands,count:scene.count,
      showChunks:!!this.renderer.tiles,canvas:this.renderer.dimensions?.()??null,summary,frames:this.rows});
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
      if(this.phase==='measure'){
        const i=this.rows.length;
        this.rows.push(Object.assign(this.pool[i]??=sample(),f));
      }
      this.pending=null;
      if(this.phase==='measure'&&rt.clock.tick>=this.ticks){
        this.close();
        if(this.phase==='done')return;
        now=this.time();
      }else if(this.phase==='warmup'&&rt.clock.tick>=PROTOCOL.warmup){
        const hash=this.hash;
        this.load(rt.scene,this.seed);
        if(hash!==this.hash)throw Error('Не совпало состояние после прогрева');
        this.pool=Array.from({length:this.ticks*2},sample);this.rows=[];this.phase='measure';now=this.time();
      }
    }
    const f=this.frame;
    if(!this.resume)f.start=now;
    const end=this.phase==='warmup'?PROTOCOL.warmup:this.phase==='measure'?this.ticks:Infinity;
    this.resume=!rt.run(f.start,f,end,true,this.resume);
    if(this.resume)return;
    const begin=this.time();
    this.renderer.draw(rt);
    f.drawMs=this.time()-begin;
    f.workMs=this.time()-f.start;
    f.heap=globalThis.performance?.memory?.usedJSHeapSize??null;
    this.pending=f;
  }
}
