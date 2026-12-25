#!/bin/sh
# Rebuilds the hands that the Research page draws. README.md in this folder explains the steps.
#   SHARPA_WAVE=/path/to/mujoco_menagerie/sharpa_wave scripts/handover/build.sh
# Needs uv and Node. The steps in between are kept in scripts/handover/build, which git ignores.
set -eu
: "${SHARPA_WAVE:?Set SHARPA_WAVE to the sharpa_wave folder of MuJoCo Menagerie}"
export SHARPA_WAVE
cd "$(dirname "$0")"

for step in robot simulate person_grasp person_mesh robot_mesh pack; do
  echo "$step"
  uv run --no-project --quiet --python 3.13 \
    --with mujoco==4.0.1 --with numpy==2.5.5 --with scipy==1.18.1 --with trimesh==5.2.5 --with networkx==3.7 \
    --with scikit-image==0.26.0 --with fast-simplification==0.2.0 python "$step.py"
done
