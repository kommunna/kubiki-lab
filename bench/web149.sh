#!/usr/bin/env bash
# WebKitGTK 4.1 on a dedicated test display, DPR 1, CSS viewport 1280x720.
set -euo pipefail
out=${1:-measure149}
mkdir -p "$out"
run() { timeout 240 python3 bench/webkit149.py "$@"; }
for trial in 0 1 2;do
  order=(148 149)
  if [[ $trial == 1 ]];then order=(149 148);fi
  for mode in 00 10 01 11 00dense 00long;do
    for v in "${order[@]}";do
      run "$v" "$mode" "$trial" > "$out/$v-$mode-$trial.log"
    done
  done
done
for v in 148 149;do
  for mode in 00probe 00probecanvas;do
    run "$v" "$mode" 0 > "$out/$v-$mode-0.log"
  done
  for mode in loop health;do run "$v" "$mode" 0 > "$out/$mode$v.log";done
done
