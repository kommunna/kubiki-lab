'use strict';
// Load the published v120 closures, including its body factory and solver.
// The browser benchmark embeds the same scripts through tools/archive.cjs.
const fs=require('node:fs'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(__dirname+'/../'+f,'utf8');
const src=[...read('versions/v120/test.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
assert.equal(src[0].trim(),read('vendor/matter.min.js').trim());
assert(src[16].includes('Constraint.solveAll(')&&src[17].includes('class Sandbox'));
const old={Matter:require('../vendor/matter.min')};
new Function('globalThis','require','module','exports',src.slice(1,18).join('\n;\n'))(old);
module.exports=old;
