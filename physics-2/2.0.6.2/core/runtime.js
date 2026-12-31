import {Clock,BUDGET} from './clock.js';
import {Store,growths} from './store.js';
import {Grip} from '../rigid/grip.js';
import {World} from '../rigid/world.js';
import {Spatial} from '../spatial/index.js';

// Live simulation knows nothing about fixture generation, graphs or reports.
// 0 = game, 1 = frame monitor, 2 = stage counters for the developer tools.
export class Runtime {
  constructor(time=()=>performance.now()){
    this.clock=new Clock();
    this.store=new Store();
    this.time=time;
    this.level=1;
    this.grip=new Grip();
    this.world=new World(this.grip);
    this.spentBudget=()=>this.time()-this.taskStart>=BUDGET;
    this.step=(tick,dt)=>{
      const commands=this.scene.commands;
      while(this.nextCommand<commands.length&&commands[this.nextCommand].tick===tick){
        this.grip.command(this,commands[this.nextCommand++],tick);
      }
      this.grip.step(this,tick,dt);
      this.world.step(this,tick,dt);
      if(this.level)this.frame.woken+=this.store.woken;
      this.store.woken=0;
    };
  }
  load(scene,seed){
    const w=scene.width??1200,h=scene.height??600;
    if(w!==this.indexWidth||h!==this.indexHeight){
      this.index=new Spatial(w,h);this.indexWidth=w;this.indexHeight=h;
    }
    this.clock.reset();this.scene=scene;this.seed=seed;this.nextCommand=0;
    if(scene.commands.some((c,i)=>!Number.isInteger(c.tick)||c.tick<0||i>0&&scene.commands[i-1].tick>c.tick))
      throw Error('Неверный порядок команд');
    this.contacts=this.active=null;
    this.store.reset();this.store.seed=seed;
    scene.build(this.store,seed);
    if(this.store.size!==scene.count)throw Error('Размер сцены не совпал');
    this.grip.reset(this);this.world.reset(this);
  }
  get bytes(){return this.index.bytes+this.world.bytes+this.store.allocated}
  run(now,f,end=Infinity){
    const initial=growths;
    this.frame=f;
    const c=this.clock;
    f.detail=this.level===2;
    if(f.detail){
      f.captureMs=f.created=f.events=f.impacts=f.sampled=f.ccdHits=f.damageMs=f.flexMs=f.splitMs=f.geometryMs=0;
      f.axisReuse=f.axisReject=f.smallPairs=f.smallCasts=0;
      f.partChecks=f.grains=f.sandSearch=f.sandSolve=f.sandIndex=f.sandBody=f.sandActive=f.sandCCD=0;
      f.idleSteps=f.velocityIterations=f.positionIterations=f.positionRows=f.grainIterations=f.relaxIterations=0;
      f.pairMs=f.requests=f.refresh=f.localCCD=f.ccdBodies=f.speculative=f.guardMs=0;
      f.pressurePairs=f.casts=f.fastSkip=f.visits=f.saved=f.reused=0;
      f.detect=f.solve=f.neighbors=f.spatial=f.depth=f.warm=f.points=f.chunks=f.nodes=f.checks=0;
    }
    f.woken=0;
    this.taskStart=this.time();
    f.steps=c.advance(now,this.step,end,this.spentBudget);
    if(!this.level)return;
    f.tickMs=this.time()-this.taskStart;
    f.elapsedMs=c.elapsedMs;f.droppedMs=c.droppedMs;
    f.tick=c.tick;f.active=this.store.rigid.active;f.contacts=this.contacts;
    f.sleeping=this.store.rigid.size-f.active;
    f.candidates=this.index.pairs.size;
    f.physicsMs=f.tickMs;
    if(f.detail){
      f.growths=growths-initial;f.allocated=this.bytes;
      f.damaged=this.world.materials.moving.size;f.bodies=this.store.rigid.size;
    }
  }
}
