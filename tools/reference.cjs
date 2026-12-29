'use strict';
// Recover a frozen solver from its standalone test page. In particular,
// keep its globals and ID counters out of the game under test.
const fs=require('node:fs');
module.exports=function reference(version){
 const html=fs.readFileSync(__dirname+'/../versions/v'+Number(version)+'/test.html','utf8');
 const scripts=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
 const end=scripts.findIndex(s=>s.includes('class Sandbox'));
 if(end<1)throw Error('Missing archived sandbox v'+version);
 const scope={};
 new Function('globalThis','require','module','exports','define',
  scripts.slice(0,end+1).join('\n;\n')).call(scope,scope);
 return scope
};
