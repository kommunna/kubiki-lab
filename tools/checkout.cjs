'use strict';
// Benchmarks can also point at checkouts that predate the body factory.
const path=require('node:path'),fs=require('node:fs');
module.exports=dir=>{
 const file=path.resolve(dir,'bodies.js');
 return require(fs.existsSync(file)?file:path.resolve(dir,'vendor/matter.min.js'))
};
