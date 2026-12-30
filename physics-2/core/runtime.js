import {Clock} from './clock.js';
import {Store} from './store.js';

export const stages={
  input:'Ввод',spatial:'Пространственный поиск',detect:'Обнаружение контактов',
  solve:'Решатель',rigid:'Твёрдые тела',grains:'Песок',liquid:'Вода',
  deformation:'Деформация',fracture:'Разрушение',thermal:'Нагрев и горение'
};

// This registry defines measurement names, not an integration order.
// Future algorithms supply the ordered pipeline explicitly. No empty solvers.
export class Runtime {
  constructor(pipeline=[],time=()=>performance.now()){
    this.clock=new Clock();
    this.store=new Store();
    this.time=time;
    this.pipeline=pipeline.slice();
    this.hasPhysics=pipeline.some(m=>m.id!=='input');
    const names=new Set();
    for(const module of pipeline){
      if(!Object.hasOwn(stages,module.id)||names.has(module.id)||typeof module.step!=='function')
        throw Error('Некорректный модуль '+module.id);
      names.add(module.id);
    }
    this.step=(tick,dt)=>{
      const frame=this.frame;
      while(this.nextCommand<this.scene.commands.length&&this.scene.commands[this.nextCommand].tick===tick){
        const command=this.scene.commands[this.nextCommand++];
        const t=this.time();
        for(const m of this.pipeline)m.command?.(this,command,tick);
        frame.commandsMs+=this.time()-t;
      }
      for(const module of this.pipeline){
        const t=this.time();
        module.step(this,tick,dt);
        frame[module.id]+=this.time()-t;
      }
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
  run(now,f){
    this.frame=f;
    f.commandsMs=0;
    f.backlogMs=this.clock.last===null?0:Math.max(0,now-this.clock.last+this.clock.remainderMs-1000/60);
    this.workerWaitMs=null;
    for(const mod of this.pipeline)f[mod.id]=0;
    const start=this.time();
    f.steps=this.clock.advance(now,this.step);
    f.tickMs=this.time()-start;
    f.physicsMs=this.hasPhysics?Math.max(0,f.tickMs-(f.input||0)-f.commandsMs):null;
    f.tick=this.clock.tick; f.remainder=this.clock.remainderMs;
    f.active=this.active; f.contacts=this.contacts; f.workerWaitMs=this.workerWaitMs;
    f.count=this.store.size; f.storage=this.store.allocated;
  }
}
