#!/usr/bin/env bash
# Run from the repository root with Node.js, @napi-rs/canvas and Python 3.
set -euo pipefail
out=${1:-measure149}
mkdir -p "$out"
run() { node bench/physics149.cjs "$@"; }
for trial in 0 1 2;do
  order=(148 149)
  if [[ $trial == 1 ]];then order=(149 148);fi
  for s in 1000 fire;do
    node bench/paired149.cjs "$s" "$trial" > "$out/pair-$s-$trial.json"
  done
  for s in 1000 500 fire 0 8;do
    for v in "${order[@]}";do
      run "$v" "$s" time > "$out/$v-$s-time-all-$trial.json"
    done
  done
done
for v in 148 149;do
  for s in 1000 500 fire 0 8;do
    run "$v" "$s" profile > "$out/$v-$s-profile-all-trace.json"
  done
  for s in 1000 fire;do
    run "$v" "$s" state > "$out/$v-$s-state.json"
  done
done
for s in 1000 fire;do
  python3 -c 'import json,sys;a,b=[json.load(open(p))["rows"] for p in sys.argv[1:]];assert a==b, next(((x[0],x,y) for x,y in zip(a,b) if x!=y),"length")' "$out/148-$s-state.json" "$out/149-$s-state.json"
  node bench/kernels149.cjs "$s" --hot > "$out/k$s.log"
done
for k in 1a 2a 3a 4a 5a 6a 6b 5b 4b 3b 2b 1b;do
  for s in 1000 fire;do
    run 149 "$s" time "${k:0:1}" > "$out/149-$s-time-${k:0:1}-${k:1}.json"
  done
done
for step in 167 171;do
  node bench/kernels149.cjs 1000 "--step=$step" > "$out/k$step.log"
done
for n in cost queries islands;do node "bench/${n}149.cjs" > "$out/$n.log";done
for test in wood-debris compute148 frame fire-motion fire-memory thermal render147 physics149 sat149 ash;do
  node --expose-gc "tests/$test.cjs" > "$out/test-$test.log"
done
for v in 148 149;do node tests/physics149.cjs "$v" > "$out/gc-$v.log";done
