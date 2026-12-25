# How the robot arm on the Research page is made

The page simulates and draws everything live, in `assets/js/insertion/`. The scripts here prepare the arm it draws and
train the policies it runs. They are only needed to change one of these.

| File | What it does |
| --- | --- |
| `arm.py` | Simplifies each part of the Franka arm, drops the faces nobody can see and bakes the soft shading. Writes `assets/models/insertion/arm.bin.gz`. |
| `peg.h` | The simulator: a round peg held by a compliant arm, and one hole. Edges against surfaces, friction, impedance control. |
| `train.c`, `train.sh` | Trains the policies with PPO, five runs that feel contact and five that do not. About two minutes for each run. |
| `pack.py` | Picks the policies visitors can try, writes `assets/models/insertion/policies.bin.gz` and the curves in `_data/insertion.json`. |
| `fixture.c`, `fixture.json` | Six attempts of the C model, to compare the browser's with. |
| `render_posters.cjs` | Takes the still pictures in `assets/img/insertion/`. |

```bash
FRANKA=/path/to/mujoco_menagerie/franka_emika_panda python scripts/insertion/arm.py
scripts/insertion/train.sh /tmp/peg && RUNS=/tmp/peg python scripts/insertion/pack.py
node scripts/check_insertion.mjs
BROWSER_EXECUTABLE=/path/to/full/chrome node scripts/insertion/render_posters.cjs
```

`arm.py` needs the packages listed in `scripts/handover/build.sh`, `pack.py` only NumPy. `train.sh` needs a Mac.
`render_posters.cjs` needs `cwebp` (`brew install webp`).

## The task

A steel peg 24 mm wide has to go 28 mm deep into a hole that is 1.0, 0.5 or 0.2 mm wider. A camera says where the hole
is, up to 4 mm off, evenly spread over a disc. A planner carries the peg to about 9 mm above that place. Then the policy
has six seconds. Twenty times a second it reads where the peg is, how fast it moves, the force on it, the moment about
its tip and its own last action, and says where to pull next: at most 2.5 mm sideways, 4 mm up or down and 2.3 degrees
over. The arm follows like a spring with a damper, so it gives way when it touches something.

During practice the friction, the stiffness, the mass and the start vary, sometimes somebody pushes, and sometimes the
block moves. That is why visitors may do the same on the page.

## What the curves say

One iteration is 98,304 steps of 50 ms, or 1.4 hours of practice. Each point of a curve is the share of 2,048 fresh
attempts in the hole with 0.2 mm to spare in which the peg reaches the bottom.

| Five runs each | With touch | Camera only |
| --- | --- | --- |
| Practice until 95% of the attempts succeed | 25, 25, 26, 33 and 44 hours | 82, 82, 82, 87 and 109 hours |
| Success after 164 hours, on average | 100% | 99.9% |
| Time for one insertion then | 2.3 s | 2.7 s |

The policies without touch still know where their own hand is and how fast it moves, so they can tell from an arm that
stops that it has hit something. That is slower to learn, not impossible.

## Two copies of the simulator

The browser runs the same model in `assets/js/insertion/peg.js`. `scripts/check_insertion.mjs` replays the moves in
`fixture.json` and allows a difference of ten nanometres. It also lets the packed policies work for twelve simulated
minutes in the flow visitors see and compares their success with the curve.
