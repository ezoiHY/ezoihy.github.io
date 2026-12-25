# How the handover on the Research page is made

The scene opens when a visitor takes the cup at the end of the page, or at `/research/#vision`. The page draws it and
computes its forces and its water live, in `assets/js/handover/`. The scripts here prepare the hands it draws. They are
only needed to change a hand, the cup or a grasp. One of the research directions shows the same hands, without the cup. `scripts/hands/gestures.py` solves what the thumb does in each gesture
there, so that skin rests on skin, and measures the wrist for the strap of the wristband.

| Step | What it does |
| --- | --- |
| `robot.py` | Solves how the robot offers the cup: fingertips flat on the wall, everything else clear of it. |
| `simulate.py` | Runs the handover in MuJoCo with full contact physics: one lift, one pull sideways. |
| `person_grasp.py` | Solves how the person takes the rim, clear of the robot's fingers. |
| `person_mesh.py` | Turns the anatomy in `person.py` into one smooth skin with 9,267 points, and draws lines, wrinkles and nails into a picture that lies on it. |
| `robot_mesh.py` | Simplifies each part of the robot, drops the faces nobody can see and bakes the soft shading. Takes about a minute. |
| `pack.py` | Writes `assets/models/handover/hands.bin.gz`. |

`cup.py` and `person.py` hold what the steps share. To run all of them, get the `sharpa_wave` folder of
[MuJoCo Menagerie](https://github.com/google-deepmind/mujoco_menagerie) and install
[uv](https://docs.astral.sh/uv/) and Node:

```bash
SHARPA_WAVE=/path/to/mujoco_menagerie/sharpa_wave scripts/handover/build.sh
```

Afterwards check the scene, and take new still pictures for visitors who see them before it has loaded, or instead of it:

```bash
node scripts/check_handover.mjs
SITE_URL=http://127.0.0.1:4000 node scripts/handover/render_posters.cjs
SITE_URL=http://127.0.0.1:4000 node scripts/hands/render_posters.cjs
```

The last two photograph the running pages, so they need a browser with a graphics card (`BROWSER_EXECUTABLE`), and
`cwebp` to write small files (`brew install webp`). The first one also takes the cup by itself, which stands at the end of
the page, and prints where it is in the scene. `.handover-seat` in `assets/css/handover.css` has to say the same, because
that is where the cup flies to. Add `wide`, `phone` or `cup` to take only some of the pictures. What the scripts share
with the robot arm on the Research page is in `scripts/meshtools.py`.

## One rule, twice

The robot grips in proportion to the load on its fingertips, and lets go once almost none of the weight is left.
That rule ran in MuJoCo first. A browser cannot run full contact physics on every phone, so
`assets/js/handover/physics.js` uses a small contact model with the same rule. `mujoco.json` holds the forces of
both MuJoCo runs, and `scripts/check_handover.mjs` replays them in the browser's model and compares the two:

| | MuJoCo | In the browser |
| --- | --- | --- |
| Lift: lets go after | 1.44 s | 1.44 s |
| Lift: load on the fingertips | | 0.01 N apart on average |
| Pull sideways: lets go | never | never |
| Pull sideways: highest load | 4.19 N | 4.25 N |
| Pull sideways: load on the fingertips | | 0.15 N apart on average |

Under a steady pull the contacts in MuJoCo creep a little and the ones in the browser do not, so there the two
drift up to 0.3 N apart after four seconds.

## The water

`assets/js/handover/water.js` does not simulate a fluid. It adds up 16 of the standing waves that fit into a round
cup. Each one swings like a pendulum, at the pace that gravity, the depth and surface tension give it, and is pushed
by how the cup moves and leans. Water that stands above the rim runs over like water over a weir. It leaves as drops
that fall, join on the screen when they are close, and hit the robot's fingers. `wet.js` keeps what stays on the
robot, lets it run down and dries it.

This holds for waves that keep their shape. A wave that breaks, or a cup turned upside down, is beyond it.

The cup and its drink weigh 300 g together, in MuJoCo as in the browser. That is light for the cup on the screen, which
holds 424 ml. What runs over counts with its true weight.

`BELOW` in `water.js` is how far the water stands below the rim. `CARE` and `SLOW` in `story.js` keep the opening and
the buttons slow enough for a full cup. `scripts/check_handover.mjs` fails when one of them spills.
