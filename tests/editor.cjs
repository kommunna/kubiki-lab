// Smoke test for the browser gesture handlers, with a minimal canvas stand-in.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8');
const ctx=new Proxy({}, {get:(o,k)=>k.startsWith('create')?()=>({addColorStop(){}}):()=>{}});
function create(){return {clientWidth:1365,clientHeight:805,style:{setProperty(){}},firstElementChild:{style:{}},classList:{toggle(){}},dataset:{},children:[],setPointerCapture() {},getContext(){return ctx},append(...nodes){this.children.push(...nodes)},replaceChildren(){this.children=[]},addEventListener(k,f){this[k]=f},querySelector(){return create()},setAttribute(k,v){this[k]=v},getBoundingClientRect(){return {left:0,top:0,width:1365,height:805}}}}
const els=Object.fromEntries([...html.matchAll(/ id="(.*?)"/g)].map(g=>[g[1],create()]));
const store=new Map([['kubiki-lab.vandal.v1','1'],['kubiki-lab.motor.v1','1']]);
const env={structuredClone,localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},assert,console,Sandbox:require(process.cwd()+'/physics.js'),Path2D:class{ellipse(){}quadraticCurveTo(){}moveTo(){}lineTo(){}closePath(){}},performance,devicePixelRatio:1,requestAnimationFrame(){},clearTimeout(){},setTimeout(){},window:{innerWidth:1365,innerHeight:900,addEventListener(k,f){this[k]=f}},document:{createElement:create,getElementById:id=>els[id]}};
vm.runInNewContext(["vendor/matter.min.js","lab.js","shapes.js","art.js","game.js"].map(x=>fs.readFileSync(x,'utf8')).join('\n')+`
frame(last+20);
sim.paused=true;
const pointer=(x,y)=>({clientX:x,clientY:y,pointerId:1,button:0,type:'pointerup',target:world});
sim.clear();sim.paused=true;mode('ellipse');choose('iron');
function dragTest(x,y,u,v){
 world.pointerdown(pointer(x,y));window.pointermove(pointer(u,v));frame(last+20);window.pointerup(pointer(u,v));frame(last+20);
}
dragTest(200,150,380,310);
let disc=sim.pick({x:300,y:250});
assert(disc&&disc.label==='iron'&&disc.art.mesh.primitive==='ellipse');
mode('pointer');dragTest(300,250,300,250);assert(selection.has(disc));
dragTest(380,310,500,350);assert(Shapes.bounds(disc).w>280);
console.log('OK: ellipse & resizing');
sim.clear();undoStack.length=0;mode('pointer');choose('cube');
dragTest(250,300,250,300);dragTest(270,300,270,300);
assert.equal(sim.bodies.length,2);
function undoKey(){window.keydown({ctrlKey:true,code:'KeyZ',preventDefault(){}});frame(last+20)}
undoKey();assert.equal(sim.bodies.length,1);mode('pointer');
dragTest(250,300,250,300);
const corner=250+sim.size/2,outer=corner+12;
assert(!handleAt({x:corner,y:corner+50}).rotate);
assert(handleAt({x:outer,y:outer+50}).rotate);
dragTest(outer,outer+50,500-outer,outer+50);
assert(Math.abs(sim.bodies[0].angle-Math.PI/2)<.01);
undoKey();assert(Math.abs(sim.bodies[0].angle)<.01);
dragTest(250,300,460,440);
assert(sim.pick({x:460,y:440}));undoKey();assert(sim.pick({x:250,y:300}));
$('yes').onclick();assert(!sim.bodies.length);undoKey();assert(sim.pick({x:250,y:300}));
sim.clear();mode('rectangle');choose('jelly');dragTest(170,170,700,460);
mode('pointer');sim.omnom=false;
for(const [i,t] of ['wood','iron','spring'].entries()){choose(t);dragTest(250+i*125,320,250+i*125,320)}
assert(sim.omnom&&sim.bodies.filter(b=>b.pocket).length===3);
undoKey();assert(sim.omnom&&sim.bodies.filter(b=>b.pocket).length===2);
mode('pointer');dragTest(250,320,100,170);
assert(!sim.pick({x:100,y:170}).pocket);
console.log('OK: rotation, placement, undo of drag, rotation, clear and occupied jelly');
`,env);
