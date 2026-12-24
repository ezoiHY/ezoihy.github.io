# Models for the robot arm on the Research page

`arm.bin.gz` holds the arm and `policies.bin.gz` what it has learned. `assets/js/insertion/` reads both, and
`scripts/insertion/` makes them.

## The arm

- Franka Emika Panda with the Franka Hand. Licensed under the Apache License 2.0, see [LICENSE](LICENSE).
- Source: [MuJoCo Menagerie](https://github.com/google-deepmind/mujoco_menagerie/tree/main/franka_emika_panda), in the
  version its changelog dates November 1, 2026. It is derived from Franka Emika's
  [franka_description](https://github.com/frankaemika/franka_ros/tree/develop/franka_description).

Changed for this site:

- Faces that can never be seen are gone, and about a fifth of the others remain. Positions have 13 bits.
- The shading normals come from the original surface. Each point also carries how open it is to its surroundings.
- Colours and materials are this site's own.

The scene is a conceptual illustration. It says nothing about how the product performs, and Franka Robotics has no part
in it.

## The policies

Small neural networks trained for this page in the simulator in `scripts/insertion/peg.h`, as they were after different
amounts of practice. They are not from a paper and have never run on a real arm.

## Everything else

The peg, the block with its holes and the light were made for this site.
