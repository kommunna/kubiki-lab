'use strict';
// Run from the project root, e.g. node tools/archive.cjs v83.
// Write immutable, self-contained game and test pages for GitHub Pages.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const version=process.argv[2];
if(!/^v\d+(?:\.\d+)?$/.test(version))throw Error('Supply a version such as v83');
const folder=path.join('versions',version);
const read=file=>fs.readFileSync(file,'utf8');
const css=read('style.css').replace(/url\((vendor\/[^)]+)\)/g,(_,file)=>{
 const type={ttf:'font/ttf',woff2:'font/woff2',svg:'image/svg+xml'}[path.extname(file).slice(1)];
 if(!type)throw Error(file);
 return 'url(data:'+type+';base64,'+fs.readFileSync(file).toString('base64')+')'
});
const notice=file=>'<!--\n'+read('vendor/'+file).replace(/[ \t]+$/gm,'').replaceAll('--','- -')+'\n-->\n';
const matter=notice('Matter-LICENSE.txt');
const font=notice('Nunito-OFL.txt')+
 '<!-- Nauryz font license · https://github.com/kommunna/kubiki-lab/blob/main/vendor/Nauryz-License.pdf -->\n';
function inline(file,source){
 const code=read(path.join(path.dirname(file),source));
 new vm.Script(code,{filename:source});
 if(/<\/script/i.test(code))throw Error(source);
 return '<script>\n'+code+'\n</script>'
}
const title='<title>Кубики · '+version+' ·';
const game='index.html',test='tests/frame.html',scripts=[];
const page=read(game).replace('<title>Кубики ·',title).replace(/<link rel="stylesheet" [^>]+>/,()=>'<style>'+css+'</style>')
 .replace(/<script defer src="([^"?]+)[^"]*"><\/script>/g,(_,src)=>{scripts.push(inline(game,src));return ''})
 .replace('</body>',()=>matter+font+scripts.join('\n')+'\n</body>');
function buildStudy(source){
 return read(source).replace('<title>Кубики ·',title).replace('href="../"','href="./"')
  .replace('</main>',()=>'</main>\n'+matter)
  .replace(/<script src="([^"?]+)[^"]*"><\/script>/g,(_,src)=>inline(source,src))
}
const study=buildStudy(test);
// The dedicated worker is composed from local declarations in compute148.js
// and art.js. No worker URL, CDN, WASM fetch or server headers required.
const sat=require('node:child_process').execFileSync(process.execPath,['tools/sat149.cjs'],{encoding:'utf8'});
if(read('sat149.js')!==sat)throw Error('Regenerate sat149.js with node tools/sat149.cjs');
const binary=require('node:child_process').execFileSync(process.execPath,['tools/skin148.cjs'],{encoding:'utf8'});
if(read('skin148.js')!==binary)throw Error('Regenerate skin148.js with node tools/skin148.cjs');
for(const html of [page,study]){
 if((html.match(/<script>/g)||[]).length!==30)throw Error('Unexpected game or study script count');
 for(const name of ['skin148.js','compute148.js','art.js','sat149.js'])if(!html.includes(read(name)))throw Error('Missing '+name)
}
if(scripts.length!==30||[page,study].some(x=>/<script [^>]*src=/.test(x)))throw Error('Unresolved script');
fs.mkdirSync(folder);
fs.writeFileSync(path.join(folder,game),page);
fs.writeFileSync(path.join(folder,'test.html'),study);
if(process.argv.includes('--ash')){
 const ash=buildStudy('tests/ash.html');
 fs.writeFileSync(path.join(folder,'ash.html'),ash)
}
if(process.argv.includes('--parcels')){
 const preview=buildStudy('tests/parcels.html')
  .replace(/<link rel="stylesheet" [^>]+>/,()=>'<style>'+css+'</style>')
  .replace(matter,()=>font);
 fs.writeFileSync(path.join(folder,'parcels.html'),preview)
}
// Only comparison pages need an old runtime. Its globals (including
// the former library) stay inside the corresponding control.
function frozen(scripts){
 return '((scope)=>(function(globalThis,require,module,exports,define){\n'+
  scripts.join('\n;\n')+'\n;return globalThis\n}).call(scope,scope))({})'
}
if(process.argv.includes('--deformation')){
 // The control specimen uses the archived solver, fracture code and
 // renderer. Only the unchanged platform dependencies are shared.
 const previous=[...read('versions/v102/test.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
 if(!previous[7].includes('const Fracture=')||!previous[8].includes('const Iron=')||!previous[9].includes('function stepBeam')||!previous[11].includes('class Sandbox')||!previous[12].includes('const Art='))throw Error('Missing v102 reference');
 const reference='const classic102=((globalThis)=>{\n'+previous[5]+'\n'+previous[6]+'\nconst Lab=globalThis.Lab,Flex=globalThis.Flex;\n'+previous[7]+'\n'+previous[8]+'\n'+previous[9]+'\nconst Shapes=globalThis.Shapes;\n'+previous[11]+'\n'+previous[12]+
  '\nreturn {S:globalThis.Sandbox,Art}\n})({Matter:'+frozen([previous[0]])+'.Matter,Water,Grains,PBDSand,Buoyancy});';
 new vm.Script(reference);
 const drag=buildStudy('tests/drag.html').replace('<!-- archived drag -->',()=>'<script>'+reference+'</script>');
 fs.writeFileSync(path.join(folder,'drag.html'),drag);
}
if(process.argv.includes('--metal')||process.argv.includes('--deformation')){
 // The metal study uses the complete v112 deformation stack, including
 // its original material fields, solver, fragment pool and renderer.
 const old=[...read('versions/v112/test.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
 if(!old[5].includes('class Lab')||!old[10].includes('function stepBeam')||!old[13].includes('const Art='))throw Error('Missing v112 reference');
 const metal='const classic112=((globalThis)=>{\n'+[...old.slice(5,11),old[12],
  'const {Lab,Flex,Shapes,Fracture,Iron,Surface}=globalThis;',old[13]].join('\n;\n')+
  '\nreturn {S:globalThis.Sandbox,Art}\n})({Matter:'+frozen([old[0]])+'.Matter,Water,Grains,PBDSand,Buoyancy});';
 new vm.Script(metal);
 const demo=buildStudy('tests/deformation.html').replace('<!-- archived iron -->',()=>'<script>'+metal+'</script>');
 if(/<script [^>]*src=/.test(demo))throw Error('Unresolved script');
 fs.writeFileSync(path.join(folder,'deformation.html'),demo);
 const materials=buildStudy('tests/solids.html');
 if(/<script [^>]*src=/.test(materials))throw Error('Unresolved materials script');
 fs.writeFileSync(path.join(folder,'materials.html'),materials);
 const wood=materials.replace('/* wood comparison */ false','true')
  .replace('Сравнение материалов</title>','Направление волокон</title>');
 fs.writeFileSync(path.join(folder,'wood.html'),wood)
}
if(process.argv.includes('--timber')){
 // All shared runtime dependencies are unchanged. Keep v107's physics
 // closures and renderer bound to its own geometry and fracture code.
 const old=[...read('versions/v107/test.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
 if(!old[7].includes('const Fracture=')||!old[12].includes('const Art='))throw Error('Missing v107 reference');
 const reference='const classic107=((globalThis)=>{\n'+[old[7],old[8],old[9],old[11],
  'const {Shapes,Fracture,Iron}=globalThis;',old[12]].join('\n;\n')+
  '\nreturn {S:globalThis.Sandbox,Art}\n})({Matter:'+frozen([old[0]])+'.Matter,Flex,Lab,Water,Grains,PBDSand,Buoyancy});';
 new vm.Script(reference);
 const timber=buildStudy('tests/timber.html').replace('<!-- archived timber -->',()=>'<script>'+reference+'</script>')
  .replace(/<link rel="stylesheet" [^>]+>/,()=>'<style>'+css+'</style>')
  .replace(matter,()=>matter+font);
 fs.writeFileSync(path.join(folder,'timber.html'),timber)
}
if(process.argv.includes('--stone')){
 // Pin all code specific to the control stone, including its material
 // template. Both canvases use the same unmodified v108 FrameMeter.
 const old=[...read('versions/v108/test.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
 if(!old[7].includes('const Surface=')||!old[8].includes('const Fracture=')||
    !old[10].includes('function stepBeam')||!old[12].includes('class Sandbox')||
    !old[13].includes('const Art='))throw Error('Missing v108 reference');
 const reference='const classic108=((globalThis)=>{\n'+[old[7],old[8],old[9],old[10],old[12],
  'const {Shapes,Fracture,Iron,Surface}=globalThis;',old[13]].join('\n;\n')+
  '\nreturn {S:globalThis.Sandbox,Art}\n})({Matter:'+frozen([old[0]])+'.Matter,Flex,Lab,Water,Grains,PBDSand,Buoyancy});';
 new vm.Script(reference);
 const stone=buildStudy('tests/stone.html').replace('<!-- archived stone -->',()=>'<script>'+reference+'</script>')
  .replace(/<link rel="stylesheet" [^>]+>/,()=>'<style>'+css+'</style>')
  .replace(matter,()=>matter+font);
 fs.writeFileSync(path.join(folder,'stone.html'),stone)
}
if(process.argv.includes('--impact')){
 const demo=buildStudy('tests/impact.html')
  .replace(/<link rel="stylesheet" [^>]+>/,()=>'<style>'+css+'</style>')
  .replace(matter,()=>matter+font);
 fs.writeFileSync(path.join(folder,'impact.html'),demo)
}
if(process.argv.includes('--tools')){
 // Pin all code specific to wood in the control. Only the unchanged
 // libraries, fluids, buoyancy and strip integrator can be shared.
 const old=[...read('versions/v111/test.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
 if(!old[5].includes('class Lab')||!old[10].includes('function stepBeam')||!old[13].includes('const Art='))throw Error('Missing v111 reference');
 const reference='const classic111=((globalThis)=>{\n'+[old[5],old[7],old[8],old[9],old[10],old[12],
  'const {Lab,Shapes,Fracture,Iron,Surface}=globalThis;',old[13]].join('\n;\n')+
  '\nreturn {S:globalThis.Sandbox,Art}\n})({Matter:'+frozen([old[0]])+'.Matter,Flex,Water,Grains,PBDSand,Buoyancy});';
 new vm.Script(reference);
 const demo=buildStudy('tests/wood-tools.html').replace('<!-- archived tools -->',()=>'<script>'+reference+'</script>')
  .replace(/<link rel="stylesheet" [^>]+>/,()=>'<style>'+css+'</style>')
  .replace(matter,()=>matter+font);
 fs.writeFileSync(path.join(folder,'wood-tools.html'),demo)
}
if(process.argv.includes('--resize')){
 // Only the unchanged runtime libraries are shared between the two views.
 const old=[...read('versions/v113/test.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
 if(!old[7].includes('const Surface=')||!old[10].includes('function startResize')||!old[13].includes('const Art='))throw Error('Missing v113 reference');
 const reference='const classic113=((globalThis)=>{\n'+[...old.slice(5,11),old[12],
  'const {Lab,Flex,Shapes,Fracture,Iron,Surface}=globalThis;',old[13]].join('\n;\n')+
  '\nreturn {S:globalThis.Sandbox,A:Shapes,Art}\n})({Matter:'+frozen([old[0]])+'.Matter,Water,Grains,PBDSand,Buoyancy});';
 new vm.Script(reference);
 const demo=buildStudy('tests/resize.html').replace('<!-- archived resize -->',()=>'<script>'+reference+'</script>')
  .replace(/<link rel="stylesheet" [^>]+>/,()=>'<style>'+css+'</style>')
  .replace(matter,()=>matter+font);
 if(/<script [^>]*src=/.test(demo))throw Error('Unresolved resize script');
 fs.writeFileSync(path.join(folder,'resize.html'),demo)
}
if(process.argv.includes('--contours')){
 const ref=[...read('versions/v123/test.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
 if(!ref[17].includes('new PairStore()')||!ref[18].includes('class Sandbox'))throw Error('Missing v123 reference');
 const reference='const Legacy123='+frozen(ref.slice(0,19))+';';
 new vm.Script(reference);
 const demo=buildStudy('tests/contours.html')
  .replace('<!-- v123 reference -->',()=>'<script>'+reference+'</script>')
  .replace(/<link rel="stylesheet" [^>]+>/,()=>'<style>'+css+'</style>')
  .replace(matter,()=>matter+font);
 if(/<script [^>]*src=/.test(demo))throw Error('Unresolved contours script');
 fs.writeFileSync(path.join(folder,'contours.html'),demo)
}
if(process.argv.includes('--grip')){
 const scriptsOf=v=>Array.from(read('versions/v'+v+'/test.html').matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
 const old=scriptsOf(131),vendor=scriptsOf(121)[0];
 if(!old[18].includes('class Sandbox')||!vendor.includes('0.20.0'))throw Error('Missing capture controls');
 const reference='const OldGrip='+frozen(old.slice(0,19))+',ReferenceGrip='+frozen([vendor])+';';
 new vm.Script(reference);
 const demo=buildStudy('tests/grip.html').replace('<!-- controls -->',()=>'<script>'+reference+'</script>');
 fs.writeFileSync(path.join(folder,'grip.html'),demo)
}
if(process.argv.includes('--local')){
 const runtimes=[131,132].map(v=>{
  const code=Array.from(read('versions/v'+v+'/test.html').matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
  if(!code[18].includes('class Sandbox'))throw Error('Missing local reference '+v);
  return frozen(code.slice(0,19))
 });
 const controls='const LocalEngines=['+runtimes.join(',')+'];';
 new vm.Script(controls);
 const demo=buildStudy('tests/local.html').replace('<!-- local engines -->',()=>'<script>'+controls+'</script>');
 fs.writeFileSync(path.join(folder,'local.html'),demo)
}
if(process.argv.includes('--fragments')){
 const builds=[131,132].map(v=>{
  const code=Array.from(read('versions/v'+v+'/test.html').matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
  if(!code[18].includes('class Sandbox')||!code[19].includes('const Art='))throw Error('Missing fragment engine '+v);
  return frozen([...code.slice(0,19),'globalThis.Art=(()=>{const {Shapes,Fracture,Iron,Flex,Grains,Water,Lab}=globalThis;\n'+code[19]+'\nreturn Art})();'])
 });
 const scene='const FragmentEngines=['+builds.join(',')+'];';
 new vm.Script(scene);
 const demo=buildStudy('tests/fragments.html').replace('<!-- engines -->',()=>'<script>'+scene+'</script>');
 fs.writeFileSync(path.join(folder,'fragments.html'),demo)
 const push=buildStudy('tests/push.html').replace('<!-- engines -->',()=>'<script>'+scene+'</script>');
 fs.writeFileSync(path.join(folder,'push.html'),push)
}
if(process.argv.includes('--fire')){
 // Run the two complete engines with private global objects and independent,
 // reproducible streams of random numbers. No patching of window.Math.
 const lanes=[read('versions/v142/test.html'),study].map(html=>{
  const code=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
  if(!code[18].includes('class Sandbox')||!code[19].includes('const Art='))throw Error('Missing fire reference');
  const seed='const Math=Object.create(globalThis.math);let value;globalThis.resetSeed=()=>value=175;globalThis.resetSeed();Math.random=()=>((value=Math.imul(value,1664525)+1013904223>>>0)/4294967296);';
  // Only instrument the comparison page. Both painters receive the
  // same sandbox and the clock is sampled just around the flame pass.
  const source=code[19].replace('function firelight(', 'function firePass(')
   .replace('const plumeBudget=', 'let plumeBudget=')
   .replace('return {badge,draw,range', 'return {flames,plume,'+(code[19].includes('function fireTone(')?'present,fireTone,':'')+'setProfile(mobile){plumeBudget=mobile?plume.mobile:plume.pixels},badge,draw,range');
  if(!source.includes('setProfile(mobile)'))throw Error('Missing fire instrumentation');
  const timed='function firelight(c,p,s,t,sim){if(!globalThis.track)return firePass(c,p,s,t,sim);const start=performance.now();firePass(c,p,s,t,sim);globalThis.ms=performance.now()-start}';
  const art='globalThis.Art=(()=>{const {Shapes,Fracture,Iron,Flex,Grains,Water,Lab}=globalThis;\n'+source.replace('function firePass(',timed+'\nfunction firePass(')+'\nreturn Art})();';
  return frozen([seed,...code.slice(0,19),art]).replace(/\(\{\}\)$/,'({math:Math})')
 });
 const source='const FireEngines=['+lanes.join(',')+'];';
 new vm.Script(source);
 const demo=buildStudy('tests/fire.html').replace('<!-- fire engines -->',()=>'<script>'+source+'</script>');
 fs.writeFileSync(path.join(folder,'fire.html'),demo)
}
