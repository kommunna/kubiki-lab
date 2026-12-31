import {Clock} from './clock.js';
import {Store} from './store.js';

import {Grip} from '../rigid/grip.js';
import {World} from '../rigid/world.js';
import {Spatial} from '../spatial/index.js';
export const stages={
  input:'Ввод',spatial:'Обновление индексов',neighbors:'Поиск кандидатов',detect:'Обнаружение контактов',
  solve:'Решатель',rigid:'Движение и границы',grains:'Песок',liquid:'Вода',
  deformation:'Деформация',fracture:'Разрушение',thermal:'Нагрев и горение'
};

// This registry defines measurement names, not an integration order.
// Future algorithms supply the ordered pipeline explicitly. No empty solvers.
export class Runtime {
  constructor(pipeline=null,time=()=>performance.now(),w=1200,h=600){
    this.index=new Spatial(w,h);
    this.clock=new Clock();
    this.store=new Store();
    this.time=time;
    this.grip=new Grip();this.world=new World(this.grip,w,h);
    pipeline??=[this.grip,this.world];
    this.pipeline=pipeline.slice();
    this.hasPhysics=pipeline.some(m=>m.id!=='input');
    const names=new Set();
    for(const module of pipeline){
      if(!Object.hasOwn(stages,module.id)||names.has(module.id)||typeof module.step!=='function')
        throw Error('Некорректный модуль '+module.id);
      names.add(module.id);
    }
    this.yieldTask=()=>this.time()-this.taskStart>=48;
    this.step=(tick,dt)=>{
      const frame=this.frame;
      while(this.nextCommand<this.scene.commands.length&&this.scene.commands[this.nextCommand].tick===tick){
        const command=this.scene.commands[this.nextCommand++];
        const t=this.time();
        for(let i=0;i<this.pipeline.length;i++)this.pipeline[i].command?.(this,command,tick);
        frame.commandsMs+=this.time()-t;
      }
      for(let i=0;i<this.pipeline.length;i++){
        const module=this.pipeline[i];
        const t=this.time();
        const before=frame.spatial+frame.neighbors+frame.detect+frame.solve+frame.grains;
        module.step(this,tick,dt);
        const nested=module===this.world?frame.spatial+frame.neighbors+frame.detect+frame.solve+frame.grains-before:0;
        frame[module.id]+=Math.max(0,this.time()-t-nested);
      }
      frame.woken+=this.store.woken;this.store.woken=0;
    };
  }
  load(scene,seed){
    this.clock.reset();
    this.scene=scene;
    this.nextCommand=0;
    if(scene.commands.some((c,i)=>!Number.isInteger(c.tick)||c.tick<0||i>0&&scene.commands[i-1].tick>c.tick))
      throw Error('Неверный порядок команд');
    this.seed=seed;
    this.contacts=this.active=this.workerWaitMs=null;
    this.store.reset(scene.count);
    scene.build(this.store,seed);
    if(this.store.size!==scene.count)throw Error('Размер сцены не совпал');
    for(const module of this.pipeline)module.reset?.(this);
  }
  // The browser can yield long catch-up work to input between whole
  // steps. Continue with the same timestamp and retain the entire debt.
  run(now,f,end=Infinity,cooperative=false,resume=false){
    if(!resume){
      this.frame=f;
      f.grains=f.sandSearch=f.sandSolve=f.sandIndex=f.sandBody=f.sandActive=f.sandCCD=0;
      f.idleSteps=f.woken=f.bearingHits=0;
      f.gameCalls=f.supportExtra=f.localPass=f.islandPasses=f.graphTrials=f.graphBranch=f.warmShift=f.backoffs=f.graphGroups=0;
      f.pgsUnmet=f.chainSteps=f.pgsCalls=f.pgsLimit=f.pgsPeak=0;
      f.velocityIterations=f.positionIterations=f.positionRows=f.grainIterations=f.relaxIterations=0;
      f.balanceRows=f.singleGroups=f.groups=f.tried=f.triedRows=f.rowTotal=f.skipGroups=f.unsupported=f.supportGroups=f.bridges=f.rejectShape=f.rejectSand=f.pathRows=f.pressureRows=f.sandRefresh=f.localRows=f.cleanRows=f.trialMs=f.lostMs=0;
      f.softRebuild=f.softCount=f.softFallback=f.softRows=f.anchors=f.relaxPass=0;
      f.pairMs=f.cacheSamples=f.requests=f.full=f.refresh=f.rotated=f.cacheMs=f.coldPair=f.movedPair=f.shapePair=f.modePair=f.featurePair=f.bypass=0;
      f.retired=f.pressurePairs=f.casts=f.fastSkip=f.ccdBed=f.visits=f.merges=f.splits=f.ccdWall=f.ccdDisc=f.ccdBox=f.saved=f.reused=0;
      f.peakContacts=f.detect=f.solve=f.neighbors=f.spatial=f.depth=f.substeps=f.ccd=f.warm=f.points=f.islands=0;
      f.steps=f.tickMs=f.chunks=f.candidates=f.nodes=f.checks=f.commandsMs=0;
      f.backlogMs=this.clock.last===null?0:Math.max(0,now-this.clock.last+this.clock.remainderMs-1000/60);
      this.workerWaitMs=null;
      for(let i=0;i<this.pipeline.length;i++)f[this.pipeline[i].id]=0;
    }
    const start=this.taskStart=this.time();
    f.steps+=this.clock.advance(now,this.step,end,cooperative?this.yieldTask:null);
    f.tickMs+=this.time()-start;
    if(this.clock.tick<end&&this.clock.debt>=1000-1e-7)return false;
    f.physicsMs=this.hasPhysics?Math.max(0,f.tickMs-(f.input||0)-f.commandsMs):null;
    f.tick=this.clock.tick; f.remainder=this.clock.remainderMs;
    f.active=this.active; f.contacts=this.contacts; f.workerWaitMs=this.workerWaitMs;
    f.count=this.store.size; f.storage=this.store.allocated;f.indexBytes=this.index.bytes;
    f.solverBytes=this.world.bytes;f.allocated=f.storage+f.indexBytes+f.solverBytes;
    return true;
  }
}
