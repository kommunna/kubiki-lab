'use strict';
// CPU-side contracts only. Actual frames are measured in archived games
// by bench/compare147.cjs with a real browser and a WebGL 2 context.
const assert=require('node:assert/strict'),fs=require('node:fs');
const Budget=require('../meter.js');
const read=f=>fs.readFileSync(__dirname+'/../'+f,'utf8');
const FireGL=new Function(read('fire-gl.js')+';return FireGL')();
const sim={pbd:{items:{length:10000},workCount:9000}},budget=new Budget();
let steps=0;
for(let i=0;i<60;i++){
 const due=budget.begin(1000/30,true);
 budget.apply(sim);
 assert.equal(sim.pbd.coarse,false);
 assert.equal(sim.pbd.relaxed,false);
 assert.equal(sim.visualLevel,0);
 for(let j=0;j<due;j++)assert(budget.fits(j,j*21));
 budget.sample(sim,due,21,6);
 steps+=due
}
assert.equal(steps,120);
assert.equal(budget.begin(250),6);assert.equal(budget.begin(0),6);assert.equal(budget.begin(0),3);
for(const [name,Type,stride] of [
 ['burn',Float32Array,1],['skin',Float32Array,1],['cloud',Float32Array,1],
 ['mask',Uint8Array,1],['fed',Uint8Array,1],['flow',Float32Array,4]
]){
 const w=23,h=19,data=new Type(w*h*stride),target=data.slice(),calls=[];
 const a={w,h},device={sparse:true},pass=Object.create(FireGL.prototype);
 let pitch=0;
 const g={R32F:1,R8UI:2,RGBA32F:3,bindTexture(){},
  pixelStorei(key,n){pitch=n},
  texSubImage2D(tex,level,x,y,width,height,fmt,type,src,start){
   calls.push(width*height);
   for(let j=0;j<height;j++){
    const source=start+j*(pitch||width)*stride;
    target.set(src.subarray(source,source+width*stride),((y+j)*w+x)*stride)
   }
  }};
 Object.assign(pass,{device,g,[name]:a});
 a.format=stride===4?g.RGBA32F:Type===Float32Array?g.R32F:g.R8UI;
 function update(){pass.update(a,data);assert.deepEqual(target,data);assert.equal(pitch,0)}
 update();assert.equal(calls.length,0);
 const index=(w*8+9)*stride+stride-1;
 data[index]=2;update();update();assert.deepEqual(calls,[1]);
 data[index]=0;data[index+3*w*stride+stride]=1;update();assert.equal(calls.at(-1),8);
 data.fill(0);update();assert.equal(calls.at(-1),1);
 data.fill(3);update();assert.equal(calls.at(-1),w*h);
 device.sparse=false;data.fill(5);update();
 device.sparse=true;data.fill(0);update();
 data[data.length-1]=1;update();assert.equal(calls.at(-1),1)
}
for(const v of [148,149])for(const file of ['index','test']){
 const archive=read('versions/v'+v+'/'+file+'.html');
 if(v===149)assert.ok(archive.includes(read('sat149.js')));
 for(const name of ['wood-gl','fire-gl','passes','art','skin148','compute148'])assert.ok(archive.includes(read(name+'.js')),name);
 assert.ok(!/<script [^>]*src=/.test(archive))
}
console.log('OK: full detail, clock, six maps, disappearance, dense updates, both archives');
