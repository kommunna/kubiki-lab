// Test-only adapter. No Matter import in the game. Use the already published
// v127 reference, verifying it against liabru/matter-js 0.20.0 build/matter.min.js.
// Copyright (c) Liam Brummitt and contributors. MIT, see ../Matter-LICENSE.txt.
const digest='ZRKYEXtLBVeqs9z1WxyeKutCqnkqolS/r1EUWuoUpG4ZKbnRAIXnHhHdnNuiB6CL';
export async function reference(){
  if(window.Matter?.version==='0.20.0')return window.Matter;
  let url;
  try{
    const html=await (await fetch('../../../versions/v127/grip.html')).text();
    const from=html.indexOf('/*!\n * matter-js 0.20.0');
    const code=html.slice(from,html.indexOf('\n',html.indexOf('!function(',from))).trim();
    const bytes=new TextEncoder().encode(code);
    const hash=await crypto.subtle.digest('SHA-384',bytes);
    if(btoa(String.fromCharCode(...new Uint8Array(hash)))!==digest)throw Error('Сборка отличается');
    url=URL.createObjectURL(new Blob([bytes],{type:'text/javascript'}));
  }catch{
    url='https://cdn.jsdelivr.net/npm/matter-js@0.20.0/build/matter.min.js';
  }
  try{
    await new Promise((ok,no)=>{
      const tag=document.createElement('script');
      if(!url.startsWith('blob:')){tag.crossOrigin='anonymous';tag.integrity='sha384-'+digest}
      tag.onload=ok;tag.onerror=()=>no(Error('Не удалось загрузить эталон 0.20.0'));
      tag.src=url;document.head.append(tag);
    });
  }finally{if(url.startsWith('blob:'))URL.revokeObjectURL(url)}
  if(window.Matter?.version!=='0.20.0')throw Error('Версия Matter.js не совпала');
  return window.Matter;
}
export function attachReference(M,rt){
  const b=rt.store.rigid,blocks=[],engine=M.Engine.create();
  engine.gravity.y=rt.scene.gravity/1000;
  for(let i=0;i<b.size;i++)blocks.push(b.shape[i]===2?
    M.Bodies.circle(b.x[i],b.y[i],b.r[i]):M.Bodies.rectangle(b.x[i],b.y[i],2*b.r[i],2*b.halfY[i]));
  M.Composite.add(engine.world,blocks);
  for(const args of [[600,700,1600,200],[600,-100,1600,200],[-100,300,200,600],[1300,300,200,600]])
    M.Composite.add(engine.world,M.Bodies.rectangle(...args,{isStatic:true}));
  const mouse={position:{x:0,y:0},button:-1,sourceEvents:{}};
  const link=M.MouseConstraint.create(engine,{mouse,constraint:{stiffness:.2}});
  M.Composite.add(engine.world,link);
  return {
    down(i,x,y){
      mouse.button=0;mouse.position.x=x;mouse.position.y=y;
      M.MouseConstraint.update(link,blocks);
      if(link.body!==blocks[i])throw Error('Не удалось взять тело в Matter');
    },
    move(x,y){mouse.position.x=x;mouse.position.y=y},
    up(){mouse.button=-1},
    step(){M.Engine.update(engine,1000/60)},
    sync(){
      for(let i=0;i<b.size;i++){
        const a=blocks[i];b.x[i]=a.position.x;b.y[i]=a.position.y;b.angle[i]=a.angle;
      }
      rt.store.version++;
    }
  };
}
