# Models for the hands on the homepage and the Research page

`hands.bin.gz` holds what the scene draws with: the robot's hand, a person's hand, the two grasps and the
recorded motion of the robot's fingers. `assets/js/handover/shapes.js` reads it and `scripts/handover/` makes it. The
directions Dexterous manipulation and Human sensing on the Research page use the hands without the grasps.

## The robot's hand

- Sharpa Wave, a five-fingered tactile hand by Sharpa Robotics. The left hand is used.
- Copyright 2025 Sharpa Group. Licensed under the Apache License 2.0, see [LICENSE](LICENSE).
- Source: [MuJoCo Menagerie](https://github.com/google-deepmind/mujoco_menagerie/tree/main/sharpa_wave) at commit
  `370c439`, derived from
  [sharpa-robotics/sharpa-urdf-usd-xml](https://github.com/sharpa-robotics/sharpa-urdf-usd-xml) at commit `6eea427`.

Changed for this site:

- Faces that can never be seen are gone, and about a third of the others remain. Positions have 12 bits.
- The shading normals come from the original surface. Each point also carries how open it is to its surroundings.
- Colours, materials and the forearm are this site's own.
- For the simulation, the contact capsules at the fingertips were fitted to the soft pads.

The scenes are conceptual illustrations. They say nothing about how the product performs, and Sharpa Robotics has
no part in it.

## Everything else

The person's hand, the cup, the forearm and the wristband were made for this site. The hand is built from anatomical proportions
in `scripts/handover/person.py`. It is not a scan of anybody.
