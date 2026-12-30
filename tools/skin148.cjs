'use strict';
// node tools/skin148.cjs > skin148.js   (no npm packages or network access)
// A small, straight-line WebAssembly encoder. The kernel below is the
// source of truth. Memory starts with a float32 image, followed by records
// [x,y,invRadiusSquared,gain,x0,x1,y0,y1] in float64. Overlapping splats
// MUST be visited in insertion order. Parallelism is across pixels only.
function leb(n){return n>127?[(n&127)|128,...leb(n>>>7)]:[n]}
function block(bytes){return [...leb(bytes.length),...bytes]}
function section(id,bytes){return [id,...block(bytes)]}
const I=0x7f,D=0x7c,V=0x7b;
const locals={p:I,n:I,w:I,base:I,x:I,end:I,y:I,last:I,dst:I,px:D,py:D,inv:D,gain:D,a:D,v:D,dx:D,
 q:V,cx:V,fall:V,weight:V,dy:V,diff:V,t:V};
const index=k=>{const i=Object.keys(locals).indexOf(k);if(i<0)throw Error(k);return i};
const get=k=>[32,index(k)],set=k=>[33,index(k)],tee=k=>[34,index(k)];
const i=n=>[65,...leb(n)],vec=n=>[253,...leb(n)],f=n=>[68,...new Uint8Array(new Float64Array([n]).buffer)];
const pair=(a,b)=>[vec(12),...new Uint8Array(new Float64Array([a,b]).buffer)];
const add=106,sub=107,mul=108,eqz=69,gt=74,le=76,loop=[3,64],end=11,iff=[4,64],again=[13,0];
const plus=160,minus=161,times=162,double=183,truncate=170,extend=187,round=182;
const splat=vec(20),vadd=vec(240),vsub=vec(241),vmul=vec(242),vmax=vec(245);
const load=offset=>[get('p'),43,3,offset];
const code=[
 get('n'),eqz,iff,15,end,
 loop,
  load(0),set('px'),load(8),set('py'),load(16),set('inv'),load(24),set('gain'),
  load(40),truncate,set('end'),load(48),truncate,set('y'),load(56),truncate,set('last'),
  get('px'),splat,set('cx'),get('inv'),splat,set('fall'),get('gain'),splat,set('weight'),
  loop,
   load(32),truncate,set('x'),
   get('w'),get('y'),mul,get('x'),add,i(4),mul,get('base'),add,set('dst'),
   // a = 1 - (py - y)^2 * inv
   f(1),get('py'),get('y'),double,minus,tee('dx'),get('dx'),times,get('inv'),times,minus,
   tee('a'),splat,set('dy'),
   get('x'),double,splat,pair(0,1),vadd,set('q'),
   get('end'),get('x'),gt,iff,
    loop,
     // v = max(0, a - (px - [x,x+1])^2 * inv)
     get('dy'),get('cx'),get('q'),vsub,tee('diff'),get('diff'),vmul,get('fall'),vmul,vsub,
     pair(0,0),vmax,set('t'),
     // skin[x:x+2] += (gain * v) * v. Promote before addition, round
     // after it, just as a JS write through a Float32Array would do.
     get('dst'),get('dst'),vec(93),2,0,vec(95),
     get('weight'),get('t'),vmul,get('t'),vmul,vadd,vec(94),vec(91),2,0,0,
     get('q'),pair(2,2),vadd,set('q'),
     get('dst'),i(8),add,set('dst'),
     get('end'),get('x'),i(2),add,tee('x'),gt,again,
    end,
   end,
   // Odd final pixel. Never read or write across a row boundary.
   get('x'),get('end'),le,iff,
    get('a'),get('px'),get('x'),double,minus,tee('dx'),get('dx'),times,get('inv'),times,minus,
    tee('v'),f(0),100,iff,
     get('dst'),get('dst'),42,2,0,extend,get('gain'),get('v'),times,get('v'),times,plus,round,56,2,0,
    end,
   end,
   get('y'),i(1),add,tee('y'),get('last'),le,again,
  end,
  get('p'),i(32),add,i(32),add,set('p'),
  get('n'),i(1),sub,tee('n'),again,
 end,end
].flat(Infinity);
const names=Object.values(locals).slice(4);
const body=[names.length,...names.flatMap(t=>[1,t]),...code];
// Fixed-width structure-of-arrays scratch. Two independent f64 cells per
// iteration. Scatter still runs in map order, with Float32 rounding at
// each destination. No fma, approximate reciprocal or change of precision.
// project(params, firstPair, pairs). Each column has 256 doubles.
function projection(){
 const constants=['dx','dy','sc','ca','sa','life','end','fade','interval','rise','mass','vx','vy','omega','grid'];
 const values=['x','y','age','px','py','t','fuel','u','v','ax','ay','vol','a','b'];
 const vars=constants.concat(values);
 const idx=k=>{const n=vars.indexOf(k);if(n<0)throw Error(k);return 3+n};
 const G=k=>[32,idx(k)],S=k=>[33,idx(k)];
 const cols=['x','y','age','px','py','t','strength','vx','vy','u','v','w00','w10','w01','w11'];
 const off=k=>leb(2048*cols.indexOf(k));
 const read=k=>[32,1,vec(0),3,off(k),S(k)];
 const write=(k,...expr)=>[32,1,expr,vec(11),3,off(k)];
 const one=pair(1,1),div=vec(243),min=vec(244),floor=vec(117);
 return [1,vars.length,V,32,2,eqz,iff,15,end,
  constants.map((k,j)=>[32,0,43,3,j*8,splat,S(k)]),
  loop,read('x'),read('y'),read('age'),
   G('dx'),G('sc'),G('ca'),G('x'),vmul,G('sa'),G('y'),vmul,vsub,vmul,vadd,S('px'),
   G('dy'),G('sc'),G('sa'),G('x'),vmul,G('ca'),G('y'),vmul,vadd,vmul,vadd,S('py'),
   G('age'),G('life'),div,S('t'),
   one,G('end'),G('t'),vsub,G('fade'),div,min,S('fuel'),
   write('px',G('px')),write('py',G('py')),write('t',G('t')),
   write('strength',one,pair(.37,.37),G('age'),G('interval'),vmul,G('rise'),div,vadd,min,G('fuel'),vmul),
   write('vx',G('vx'),G('omega'),G('py'),G('dy'),vsub,vmul,vsub),
   write('vy',G('vy'),G('omega'),G('px'),G('dx'),vsub,vmul,vadd),
   G('px'),G('grid'),div,S('u'),G('py'),G('grid'),div,S('v'),
   write('u',G('u')),write('v',G('v')),
   G('u'),G('u'),floor,vsub,S('ax'),G('v'),G('v'),floor,vsub,S('ay'),
   G('mass'),G('fuel'),vmul,S('vol'),
   G('vol'),one,G('ax'),vsub,vmul,S('a'),G('vol'),G('ax'),vmul,S('b'),
   write('w00',G('a'),one,G('ay'),vsub,vmul),write('w10',G('b'),one,G('ay'),vsub,vmul),
   write('w01',G('a'),G('ay'),vmul),write('w11',G('b'),G('ay'),vmul),
   32,1,i(16),add,33,1,32,2,i(1),sub,34,2,again,
  end,end
 ].flat(Infinity)
}
const bytes=Buffer.from([0,97,115,109,1,0,0,0,
 ...section(1,[2,96,4,I,I,I,I,0,96,3,I,I,I,0]),...section(3,[2,0,1]),...section(5,[1,0,1]),
 ...section(7,[3,6,...Buffer.from('memory'),2,0,4,...Buffer.from('skin'),0,0,7,...Buffer.from('project'),0,1]),
 ...section(10,[2,...block(body),...block(projection())])]);
new WebAssembly.Module(bytes);
process.stdout.write("// Generated by node tools/skin148.cjs\nconst skin148Binary='"+bytes.toString('base64')+"';\n");
