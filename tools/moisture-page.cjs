'use strict';
// Run after archive.cjs v101. Use the archived game engine for both samples.
// The engine closes over its own Grains and PBDSand at definition time.
const fs=require('node:fs'),vm=require('node:vm');
const read=f=>fs.readFileSync(f,'utf8');
const scripts=v=>[...read('versions/v'+v+'/test.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
const version=101,scene='moisture',current=scripts(version);
if(!current[11].includes('class Sandbox')||!current[12].includes('Art'))throw Error('Unexpected archived script order');
const data=[...current.slice(0,13),read('tests/slide.js')];
const notice='<!--\n'+read('vendor/Matter-LICENSE.txt').replace(/[ \t]+$/gm,'').replaceAll('--','- -')+'\n-->\n';
const page=read('tools/'+scene+'-template.html').replace('<!-- builds -->',()=>notice+data.map(js=>'<script>'+js+'</script>').join('\n'));
for(const [,js] of page.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(js);
fs.writeFileSync('versions/v'+version+'/contact.html',page,{flag:'wx'});
