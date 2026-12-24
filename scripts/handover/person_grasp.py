"""Step 3: how the person takes the cup by its rim, clear of the robot's fingers.

The forearm comes from the upper left, across from the robot's. That direction is chosen for the picture; the place
of the wrist and the joints are a least-squares fit.

Writes person_grasp.json: the wrist, the joints on the rim, and an open hand to come from. It also prints how far
the approach in assets/js/handover/story.js (`reach`) stays from the cup and from the robot.
"""
import json
import pickle

import mujoco
import numpy as np
from scipy.optimize import least_squares

from cup import BUILD, cup_distance, cup_normal, matrix, smooth
from person import BONE, FINGERS, HIGH, INDEX, LENGTH, LOW, PARTS, RADIUS, REST, skeleton
from robot import hand_spec, is_capsule


def robot_spheres():
    """The robot's capsules at the settled hold as rows of spheres, in the frame of the cup."""
    grasp = json.loads((BUILD / "grasp.json").read_text())
    held = pickle.loads((BUILD / "run_lift.pkl").read_bytes())["held"]
    m = hand_spec().compile()
    d = mujoco.MjData(m)
    d.qpos[:] = held["joints"]
    mujoco.mj_kinematics(m, d)
    R, t, cup, out = np.array(grasp["R"]), np.array(grasp["pos"]) + held["arm"], matrix(held["cup"][3:]), []
    for g in range(m.ngeom):
        if is_capsule(m, g):
            radius, half = m.geom_size[g][:2]
            centre, axis = R @ d.geom_xpos[g] + t, (R @ d.geom_xmat[g].reshape(3, 3))[:, 2]
            out += [np.r_[(centre + axis * s * half - held["cup"][:3]) @ cup, radius] for s in np.linspace(-1, 1, 7)]
    return np.array(out)


ROBOT = robot_spheres()
TILT = np.radians(20)                                          # the forearm comes down at this angle
_z, _x = np.array([np.cos(TILT), 0, -np.sin(TILT)]), np.array([-np.sin(TILT), 0, -np.cos(TILT)])
R = np.column_stack([_x, np.cross(_z, _x), _z]) @ np.diag([1., -1., 1.])   # the mirror makes person.py's right hand a left one
WRIST = np.array([-.080, -.004, .187])
HEIGHT = np.array([.098, .099, .101, .099, .095])
AROUND = np.radians([222, 315, 345, 20, 50])
FIRM = np.array([1, 1, 1, 1, .8])                              # the little finger matters a bit less


def fingertips(T):
    """Centre and outward normal of the soft part of each fingertip."""
    for f in FINGERS:
        bone, mean = T[BONE[f + "_dp"]], sum(RADIUS[f][-2:]) / 2
        yield (bone @ [mean * 1.14, 0, LENGTH[f][-1] * .58, 1])[:3], bone[:3, 0]


# Points along every finger, with the finger and the bone they belong to.
SPOTS = [(f, i, s) for f in FINGERS for i in range(3) for s in (.0, .33, .66, 1.)]
SPOT_RADIUS = np.array([RADIUS[f][i] + (RADIUS[f][i + 1] - RADIUS[f][i]) * s for f, i, s in SPOTS]) / 1000
OF = {f: np.array([k for k, spot in enumerate(SPOTS) if spot[0] == f]) for f in FINGERS}
PALM = np.array([[13, y, z] for y in (-26, -8, 10, 26) for z in (20, 45, 70, 90)], float)


def spots(T, t):
    return np.array([(T[BONE[PARTS[f][i]]] @ [0, 0, s * LENGTH[f][i], 1])[:3] for f, i, s in SPOTS]) @ R.T / 1000 + t


def from_robot(points):
    return (np.linalg.norm(points[:, None] - ROBOT[None, :, :3], axis=2) - ROBOT[None, :, 3]).min(1) - SPOT_RADIUS


def solve():
    start = REST.copy()
    for f in FINGERS[1:]:
        start[[INDEX[f + "_mcp"], INDEX[f + "_pip"], INDEX[f + "_dip"]]] = .75, .75, .4
    start[[INDEX["thumb_cmc"], INDEX["thumb_mcp"], INDEX["thumb_ip"]]] = .25, .3, .35

    def errors(v):
        t, q, e = v[:3], v[3:], []
        T = skeleton(q)
        for i, (p, n) in enumerate(fingertips(T)):
            p, n = R @ p / 1000 + t, R @ n
            e.append(cup_distance(p)[0] * 1500 * FIRM[i])
            e += list((n + cup_normal(p)) * .55 * FIRM[i])
            e.append((p[2] - HEIGHT[i]) * 60 * FIRM[i])
            e.append(((np.arctan2(p[1], p[0]) - AROUND[i] + np.pi) % (2 * np.pi) - np.pi) * .5 * FIRM[i])
        at = spots(T, t)
        near = np.array([.002 if i < 2 else -.0005 for _, i, _ in SPOTS])        # only the fingertips may touch
        e += list(np.minimum(0, cup_distance(at) - SPOT_RADIUS - near) * 1200)
        e += list(np.minimum(0, from_robot(at) - .0035) * 1200)
        e += list(np.minimum(0, cup_distance(PALM @ R.T / 1000 + t) - .006) * 900)
        # A natural posture: neighbouring fingers alike and apart, the last joints following the middle ones.
        for a, b in zip(FINGERS[1:], FINGERS[2:]):
            e += [(q[INDEX[a + k]] - q[INDEX[b + k]]) * .22 for k in ("_mcp", "_pip")]
        for f in FINGERS[1:]:
            e.append((q[INDEX[f + "_dip"]] - .6 * q[INDEX[f + "_pip"]]) * .35)
        for a, b in zip(FINGERS[1:], FINGERS[2:]):
            i, j = OF[a], OF[b]
            apart = np.linalg.norm(at[i][:, None] - at[j][None], axis=2) - SPOT_RADIUS[i][:, None] - SPOT_RADIUS[j][None]
            e.append(np.minimum(0, apart.min() + .0012) * 700)
        return np.array(e + list((q - start) * .09) + list((t - WRIST) * 2.))

    low, high = np.r_[WRIST - .06, LOW + .01], np.r_[WRIST + .06, HIGH - .01]
    first = np.clip(np.r_[WRIST, start], low + 1e-6, high - 1e-6)
    v = least_squares(errors, first, bounds=(low, high), max_nfev=300, x_scale="jac").x
    t, q = v[:3], v[3:]
    for f, (p, n) in zip(FINGERS, fingertips(skeleton(q))):
        p = R @ p / 1000 + t
        gap, facing = cup_distance(p)[0] * 1000, -(R @ n) @ cup_normal(p)
        print(f"  {f:6} {gap:+.1f} mm from the wall, {p[2] * 1000:.0f} mm up, facing it {facing:.2f}")
    return t, q


def opened(q):
    o = q.copy()
    for f in FINGERS[1:]:
        o[INDEX[f + "_mcp"]] -= .42
        o[INDEX[f + "_pip"]] -= .34
        o[INDEX[f + "_dip"]] -= .16
        o[INDEX[f + "_abd"]] *= 1.15
    for joint, change in (("thumb_cmc", -.30), ("thumb_abd", .12), ("thumb_mcp", -.16), ("thumb_ip", -.24)):
        o[INDEX[joint]] += change
    return np.clip(o, LOW + .01, HIGH - .01)


if __name__ == "__main__":
    t, q = solve()
    wide = opened(q)
    out = dict(R=R.tolist(), pos=t.tolist(), q=q.tolist(), open=wide.tolist())
    (BUILD / "person_grasp.json").write_text(json.dumps(out))
    for s in np.linspace(0, 1, 11):
        away = 1 - smooth(s / .8)
        off = np.array([-.085 * away, -.006 * away, .052 * (1 - smooth((s - .16) / .74))])
        at = spots(skeleton(wide + (q - wide) * smooth((s - .52) / .48)), t + off)
        cup, robot = (cup_distance(at) - SPOT_RADIUS).min() * 1000, from_robot(at).min() * 1000
        print(f"  approach {s:.1f}: {cup:+.1f} mm from the cup, {robot:+.1f} mm from the robot")
