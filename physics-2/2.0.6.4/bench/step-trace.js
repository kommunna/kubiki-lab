// Only loaded on request. Instrument one runtime, never the shared prototypes.
// One transition timestamp closes the previous span AND opens the next.
// All spans are exclusive, even when SweepGuard calls World.index again.
export function attach(rt,{cpu=null,marker=null,onStep=null}={}){
  const w=rt.world,m=w.matter,r=w.solver,g=m.guard;
  let z=rt.index,p=z.pairs;
  // Keep the two physical banks stable across current/previous swaps.
  const banks={bodies:rt.store.rigid,slots:rt.store.slots,
    plan:w.plan,cache:w.cache,faces:w.cache.faces,
    corners:w.detector.corners,solver:r,A:r.current,B:r.previous,matter:m,rows:m.rows,
    pressure:m.path,routes:m.path.routes,loads:w.materials.loads,pulses:w.materials.pulses,guard:g,events:g.events};
  const meters=Object.entries(banks).map(([name,b])=>[name,()=>b.bytes,()=>b.growths]);
  for(const key of ['A','B'])meters.push([key+'.heads',()=>banks[key].edgeHead.byteLength]);
  for(const name of ['sweep','tree','pairs']){
    meters.push([name,()=>z[name].bytes,()=>z[name].growths]);
  }
  meters.push(['links',()=>p.links.bytes,()=>p.links.growths]);
  meters.push(['liveBits',()=>p.liveBits.byteLength]);
  const bytes=new Float64Array(meters.length),growths=new Float64Array(meters.length);
  const counters=['requests','reused','checks','localCCD','ccdBodies','points','woken','partChecks'];
  const before=new Float64Array(counters.length);
  let row=null,active,last;
  function change(next,now=performance.now()){
    row.ms[active]=(row.ms[active]||0)+(now-last);
    row.spans.push([active,last-row.start,now-row.start]);
    last=now;active=next;
  }
  // Inspect pending edits before the engine consumes them. No per-leaf
  // timing hooks in the index. Keep this pass visible as diagnostic cost.
  function inspect(store){
    const q=z.sweep,t=z.tree,slots=store.slots;
    let rigid=0,same=0,contained=0,retained=0,relocated=0;
    for(let i=0;i<store.edits;i++){
      const k=slots.edits[i],n=q.leaf[k];
      if(slots.layer[k]!==1)continue;
      rigid++;
      const l=q.l[k],h=q.h[k],u=q.t[k],d=q.d[k];
      if(q.layer[k]===1&&q.handle[k]===slots.id[k]){
        if(l===q.oldL[k]&&h===q.oldH[k]&&u===q.oldT[k]&&d===q.oldD[k])same++;
        if(l>=q.oldL[k]&&h<=q.oldH[k]&&u>=q.oldT[k]&&d<=q.oldD[k])contained++;
      }
      if(n&&t.l[n]<=l&&t.h[n]>=h&&t.t[n]<=u&&t.d[n]>=d&&
         t.h[n]-t.l[n]<h-l+10&&t.d[n]-t.t[n]<d-u+10)retained++;
      if(z.separateSand&&z.grid.cell(q,k)!==q.cell[k])relocated++;
    }
    row.index.push({edits:store.edits,rigid,same,contained,retained,relocated});
  }
  function hook(obj,key,label,after=null){
    const fn=obj[key];
    if(typeof fn!=='function')throw Error('Missing probe '+label);
    obj[key]=function(){
      if(!row)return fn.apply(this,arguments);
      const parent=active;
      if(obj===z&&key==='update'){change('probe.audit');inspect(arguments[0])}
      change(label);
      try{return fn.apply(this,arguments)}
      finally{change(after||parent)}
    };
  }
  hook(w.materials,'finish','Materials.finish');
  hook(w.materials.loads,'contacts','Loads.contacts');
  hook(rt.grip,'step','Grip.step');
  hook(w,'step','World.step');
  hook(w,'dormant','World.dormant');
  hook(w,'predict','World.predict');
  hook(w,'index','World.index');

  hook(w.plan,'discrete','plan.discrete');
  hook(m,'tick','Matter.tick');
  for(const k of ['integrate','bind','prepare','second','velocity'])hook(m,k,'Matter.'+k);
  hook(r,'begin','Solver.begin');
  hook(w.detector.corners,'begin','Corners.begin');
  // The unwrapped loop between contacts() and position() is the wall pass.
  // Sand constraints inside that interval get their own spans.
  hook(m,'contacts','Matter.contacts','Matter.walls');
  hook(m,'position','Matter.position','Matter.tick');
  hook(g,'run','CCD.run');
  hook(g,'gather','CCD.gather');
  hook(r,'sleep','Solver.sleep');
  const seen=new WeakSet();
  function connect(){
    z=rt.index;p=z.pairs;
    if(!seen.has(z)){
      hook(p,"gather","Pairs.gather");
      hook(z,'update','Spatial.update');
      hook(z,'search','Spatial.search');
      seen.add(z);
    }
    const s=w.sand;
    if(s&&!seen.has(s)){
      for(const k of ['prepare','constrain','step'])hook(s,k,'Sand.'+k);
      hook(s.bed,'collect','Bed.collect');
      hook(s.trace,'record','Sand.trace');
      seen.add(s);
    }
  }
  connect();
  const load=rt.load.bind(rt);
  rt.load=(scene,seed)=>{load(scene,seed);connect()};
  const step=rt.step;
  let serial=0;
  rt.step=(tick,dt)=>{
    const f=rt.frame;
    const rec={id:++serial,tick:tick+1,scene:rt.scene.id,seed:rt.seed,held:rt.grip.row(),
      ms:{},spans:[],index:[],growth:[],counts:{}};
    for(let i=0;i<meters.length;i++){
      bytes[i]=meters[i][1]();growths[i]=meters[i][2]?.()||0;
    }
    for(let i=0;i<counters.length;i++)before[i]=f[counters[i]];
    marker?.(serial,'BEGIN');
    const used=cpu?.();
    active='Runtime.step';row=rec;rec.start=last=performance.now();
    try{return step(tick,dt)}
    finally{
      rec.end=performance.now();
      rec.cpu=cpu?cpu()-used:null;
      marker?.(serial,'END');
      change(null,rec.end);row=null;
      rec.wall=rec.end-rec.start;
      for(let i=0;i<meters.length;i++){
        const [name,size,count]=meters[i],delta=size()-bytes[i],n=(count?.()||0)-growths[i];
        if(delta||n)rec.growth.push({name,bytes:delta,reserves:count?n:null});
      }
      for(let i=0;i<counters.length;i++)rec.counts[counters[i]]=f[counters[i]]-before[i];
      rec.counts.high=p.high;rec.counts.rows=r.current.size;
      onStep?.(rec);
    }
  };
}

export function mount(rt,host=document.querySelector('.intro')){
  const panel=document.createElement('section');
  panel.innerHTML='<b>Запись шагов Matter</b> · <span></span> <button type="button">Скачать JSON</button> <button type="button">Сбросить</button><details><summary>Самые долгие шаги за всю запись и при захвате</summary><pre></pre></details>';
  host.after(panel);
  const label=panel.querySelector('span'),table=panel.querySelector('pre');
  const ring=new Array(600);
  let count=0,worst=null,drag=null,slow=0,last=-Infinity;
  function refresh(){
    label.textContent=count?'Шагов '+count+' · >50 мс '+slow+' · максимум '+worst.wall.toFixed(2)+' мс'+(drag?' · с захватом '+drag.wall.toFixed(2)+' мс':''):'Ожидание движения';
    table.textContent=[worst,drag].filter((v,i)=>v&&(!i||v!==worst)).map(step=>
      'Такт '+step.tick+' · '+step.scene+' · обновлений индекса '+step.index.length+'\n'+
      Object.entries(step.ms).sort((a,b)=>b[1]-a[1]).map(([k,v])=>k.padEnd(22)+v.toFixed(3)+' мс').join('\n')).join('\n\n');
  }
  const [save,reset]=panel.querySelectorAll('button');
  reset.onclick=()=>{count=slow=0;worst=drag=null;ring.fill(null);refresh()};
  save.onclick=()=>{
    const steps=Array.from({length:Math.min(count,ring.length)},(_,i)=>ring[(Math.max(0,count-ring.length)+i)%ring.length]);
    const data={version:'2.0.6.4',origin:performance.timeOrigin,units:'ms',count,slow,worst,drag,steps};
    const link=document.createElement('a');
    link.download='physics-2.0.6.4-trace.json';
    link.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000);
  };
  refresh();
  attach(rt,{onStep(rec){
    ring[count++%ring.length]=rec;
    if(!worst||rec.wall>worst.wall)worst=rec;
    if(rec.held>=0&&(!drag||rec.wall>drag.wall))drag=rec;
    if(rec.wall>50){
      slow++;
      const name='Physics #'+rec.id+' tick '+rec.tick;
      performance.measure(name,{start:rec.start,end:rec.end});
      performance.clearMeasures(name);
    }
    if(rec.end-last>400){last=rec.end;refresh()}
  }});
  return {panel,refresh};
}
