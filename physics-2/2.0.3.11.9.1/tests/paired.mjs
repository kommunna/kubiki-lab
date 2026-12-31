// Isolate engine instances and compare every tick, including release.
// Hashing is deliberately absent from the timing runs.
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {deepStrictEqual} from 'node:assert';
const test=fileURLToPath(new URL('./first.mjs',import.meta.url));
for(const flags of [[],['--locked'],['--group']]){
  const [a,b]=['9','9.1'].map(v=>{
    const log=execFileSync(process.execPath,[test,v,'--verify',...flags],{encoding:'utf8'});
    return JSON.parse(log.trim().slice('RESULT '.length));
  });
  deepStrictEqual(a.steps.map(s=>s.requests),b.steps.map(s=>s.requests));
  deepStrictEqual(a.poses,b.poses);
  console.log(flags[0]||'free',a.poses.length,'states matched,',a.requests,'requests');
}
