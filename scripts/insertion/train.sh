#!/bin/sh
# Trains the policies on the Research page: five runs that feel contact and five that do not. About two minutes each on
# ten cores of an Apple M5. Needs a Mac, because the work is shared out with Grand Central Dispatch.
#   scripts/insertion/train.sh folder      then      RUNS=folder python scripts/insertion/pack.py
set -eu
out="${1:?Name a folder for the runs}"
mkdir -p "$out"
clang -O3 -ffast-math -mcpu=native -fblocks -o "$out/train" "$(dirname "$0")/train.c"
for seed in 1 2 3 4 5; do for touch in 1 0; do
  "$out/train" "$out/s$seed-t$touch" "$seed" 32 120 "$touch" > "$out/s$seed-t$touch.log"
done; done
