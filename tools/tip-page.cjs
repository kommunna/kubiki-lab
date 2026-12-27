'use strict';
// Run after archive.cjs v85. Use the actual immutable builds in one page.
// The engine closes over its own Grains and PBDSand at definition time.
const fs=require('node:fs'),vm=require('node:vm');
const read=f=>fs.readFileSync(f,'utf8');
const scripts=v=>[...read('versions/v'+v+'/test.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
// Use --landing for v86 or --slide for v87 after archive.cjs.
const landing=process.argv.includes('--landing'),slide=process.argv.includes('--slide');
const version=slide?87:landing?86:85;
const scene=slide?'slide':landing?'landing':'tip';
const base=scripts(version-1),current=scripts(version);
for(const i of [0,1,2,5,6,7,9])if(base[i]!==current[i])throw Error('Different shared script '+i);
if(!base[3].includes('class Grains')||!base[4].includes('class PBDSand')||!base[8].includes('class Sandbox'))
 throw Error('Unexpected archived script order');
const data=[...base.slice(0,9),'const PreviousSandbox=Sandbox;',current[3],current[4],current[8],current[9],read('tests/'+scene+'.js')];
const notice='<!--\n'+read('vendor/Matter-LICENSE.txt').replace(/[ \t]+$/gm,'').replaceAll('--','- -')+'\n-->\n';
const page=read('tools/'+scene+'-template.html').replace('<!-- builds -->',()=>notice+data.map(js=>'<script>'+js+'</script>').join('\n'));
for(const [,js] of page.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(js);
fs.writeFileSync('versions/v'+version+'/contact.html',page,{flag:'wx'});
