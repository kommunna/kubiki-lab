'use strict';
// Run from the project root, e.g. node tools/archive.cjs v83.
// Write immutable, self-contained game and test pages for GitHub Pages.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const version=process.argv[2];
if(!/^v\d+$/.test(version))throw Error('Supply a version such as v83');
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
 '<a hidden download="Nauryz-License.pdf" href="data:application/pdf;base64,'+
 fs.readFileSync('vendor/Nauryz-License.pdf').toString('base64')+'">Nauryz · Лицензия</a>';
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
if(scripts.length!==17||[page,study].some(x=>/<script [^>]*src=/.test(x)))throw Error('Unresolved script');
fs.mkdirSync(folder);
fs.writeFileSync(path.join(folder,game),page);
fs.writeFileSync(path.join(folder,'test.html'),study);
if(process.argv.includes('--deformation')){
 // The control specimen uses the archived solver, fracture code and
 // renderer. Only the unchanged platform dependencies are shared.
 const previous=[...read('versions/v93/test.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
 if(!previous[7].includes('const Iron=')||!previous[8].includes('function stepBeam')||!previous[10].includes('class Sandbox')||!previous[11].includes('const Art='))throw Error('Missing v93 reference');
 const reference='const classic93=((globalThis)=>{\n'+previous[7]+'\n'+previous[8]+'\nconst Shapes=globalThis.Shapes;\n'+previous[10]+'\n'+previous[11]+
  '\nreturn {S:globalThis.Sandbox,Art}\n})({Matter,Flex,Water,Grains,PBDSand,Lab,Buoyancy});';
 new vm.Script(reference);
 const demo=buildStudy('tests/deformation.html').replace('<!-- archived iron -->',()=>'<script>'+reference+'</script>');
 if(/<script [^>]*src=/.test(demo))throw Error('Unresolved script');
 fs.writeFileSync(path.join(folder,'deformation.html'),demo)
}
