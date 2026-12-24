"""Step 1: how the robot offers the cup.

The forearm comes from the lower right, the thumb is nearest the camera, and the cup sits between the thumb and
four fingers, so the rim stays free for somebody else. That direction is chosen for the picture. Where the palm is
and how the fingers bend is a least-squares fit: every fingertip pad flat on the wall, everything else clear of
the cup and of itself.

Writes grasp.json: where the palm is, and the 22 joint angles.
"""
import json
import os
from pathlib import Path

import mujoco
import numpy as np
from scipy.optimize import least_squares

from cup import BUILD, FINGERS, cup_distance, cup_normal, turn

MODEL = Path(os.environ.get("SHARPA_WAVE", ".")) / "left_hand.xml"


def is_capsule(m, g):
    """Capsules and cylinders make up the shape that can touch things. (As numbers: the enum never equals a NumPy integer.)"""
    return int(m.geom_type[g]) in (int(mujoco.mjtGeom.mjGEOM_CAPSULE), int(mujoco.mjtGeom.mjGEOM_CYLINDER))


def hand_spec():
    """The left Sharpa Wave hand from MuJoCo Menagerie, with its fingertip capsules fitted to the soft pads,
    so that contact happens where the drawn fingertip touches."""
    spec = mujoco.MjSpec.from_file(str(MODEL))
    for finger in FINGERS:
        tip, thumb = spec.geom(f"left_{finger}_fingertip_collision"), finger == "thumb"
        tip.size = [.008, .0021, 0] if thumb else [.0068, .0036, 0]
        tip.pos = [.0208, 0, 0] if thumb else [.0168, .0001, 0]
        tip.quat = [.707107, 0, .707107, 0]
    return spec


m = hand_spec().compile()
d = mujoco.MjData(m)
mujoco.mj_forward(m, d)
LAST = [m.body(f"left_{f}_DP").id for f in FINGERS]
TIP = [m.geom(f"left_{f}_fingertip_collision").id for f in FINGERS]
JOINTS = [m.joint(i).name.replace("left_", "") for i in range(m.njnt)]
INDEX = {name: i for i, name in enumerate(JOINTS)}
LOW, HIGH = m.jnt_range[:, 0].copy(), m.jnt_range[:, 1].copy()


def measure_pads():
    """Centre and outward normal of each soft pad, in the frame of the last link."""
    centre, normal = [], []
    for body in LAST:
        for g in range(m.ngeom):
            is_mesh = m.geom_bodyid[g] == body and m.geom_type[g] == mujoco.mjtGeom.mjGEOM_MESH
            if not is_mesh or "elastomer" not in m.mesh(m.geom_dataid[g]).name:
                continue
            k = m.geom_dataid[g]
            v = m.mesh_vert[m.mesh_vertadr[k]:m.mesh_vertadr[k] + m.mesh_vertnum[k]]
            world = v @ d.geom_xmat[g].reshape(3, 3).T + d.geom_xpos[g]
            v = (world - d.xpos[body]) @ d.xmat[body].reshape(3, 3)
            side = -1 if abs(v[:, 1].min()) > abs(v[:, 1].max()) else 1
            y = v[:, 1].min() if side < 0 else v[:, 1].max()
            centre.append([(v[:, 0].min() + v[:, 0].max()) / 2 - .001, y - side * .0004, 0])
            normal.append([0, side, 0])
    return np.array(centre), np.array(normal, float)


PAD, PAD_NORMAL = measure_pads()
CAPSULES = [g for g in range(m.ngeom) if is_capsule(m, g)]
PARTS = ("PP_fit", "MP_fit", "fingertip_collision")
NEIGHBOURS = [(m.geom(f"left_{a}_{p}").id, m.geom(f"left_{b}_{k}").id)
              for a, b in zip(FINGERS[1:], FINGERS[2:]) for p in PARTS for k in PARTS]


def along(g, t, n=5):
    """Points on the axis of a capsule, in the world."""
    axis = R @ d.geom_xmat[g].reshape(3, 3)[:, 2]
    return R @ d.geom_xpos[g] + t + np.outer(np.linspace(-1, 1, n), axis) * m.geom_size[g][1]


# Pitch and roll of the forearm, and for each finger the height and the direction round the cup it aims for.
PITCH, ROLL = np.radians(28), .4
_z, _x = np.array([-np.cos(PITCH), 0, np.sin(PITCH)]), np.array([np.sin(PITCH), 0, np.cos(PITCH)])
R = np.column_stack([_x, np.cross(_z, _x), _z]) @ turn([0, 0, 1], ROLL)
HEIGHT = np.array([.046, .060, .054, .046, .040])
AROUND = np.radians([-8, 220, 196, 170, 146])
PALM = np.array([.12 * np.cos(PITCH) - .055 * np.sin(PITCH), 0, .045 - .12 * np.sin(PITCH) - .055 * np.cos(PITCH)])
PALM = PALM + np.array([.016, -.02, -.012])
CURL, THUMB = (.45, .75, .4), (1.2, .2, .35)


def solve():
    start = np.zeros(m.njnt)
    for f in FINGERS[1:]:
        start[[INDEX[f + "_MCP_FE"], INDEX[f + "_PIP"], INDEX[f + "_DIP"]]] = CURL
    start[[INDEX["thumb_CMC_FE"], INDEX["thumb_MCP_FE"], INDEX["thumb_IP"]]] = THUMB
    start = np.clip(start, LOW, HIGH)

    def place(v):
        d.qpos[:] = v[3:]
        mujoco.mj_kinematics(m, d)
        return v[:3], v[3:]

    def pad(i, t):
        Q = R @ d.xmat[LAST[i]].reshape(3, 3)
        return R @ d.xpos[LAST[i]] + t + Q @ PAD[i], Q @ PAD_NORMAL[i]

    def errors(v):
        t, q = place(v)
        e = []
        for i in range(5):
            p, n = pad(i, t)
            e.append((np.min(cup_distance(along(TIP[i], t))) - m.geom_size[TIP[i]][0] + .0004) * 1500)
            e += list((n + cup_normal(p)) * .5)
            e.append((p[2] - HEIGHT[i]) * 20)
            e.append(((np.arctan2(p[1], p[0]) - AROUND[i] + np.pi) % (2 * np.pi) - np.pi) * .4)
        for a, b in NEIGHBOURS:
            apart = np.linalg.norm(along(a, t)[:, None] - along(b, t)[None], axis=2).min()
            e.append(np.minimum(0, apart - m.geom_size[a][0] - m.geom_size[b][0] - .0012) * 700)
        for g in CAPSULES:
            if "fingertip" not in m.geom(g).name:
                gap = (cup_distance(along(g, t, 11)) - m.geom_size[g][0] - .004).min()
                e.append(np.minimum(0, gap) * 2500)
        palm = (R @ np.array([[.024, y, z] for y in (-.03, 0, .03) for z in (.03, .06, .09)]).T).T + t
        e += list(np.minimum(0, cup_distance(palm) - .006) * 400)
        # Stay close to a natural posture: little spreading, neighbouring fingers alike.
        e += list((q - start) * .06 * np.array([2 if "_AA" in name else 1 for name in JOINTS]))
        for f in FINGERS[1:]:
            e.append((q[INDEX[f + "_DIP"]] - .55 * q[INDEX[f + "_PIP"]]) * .3)
        for a, b in zip(FINGERS[1:], FINGERS[2:]):
            e += [(q[INDEX[a + k]] - q[INDEX[b + k]]) * .1 for k in ("_MCP_FE", "_PIP")]
        return np.array(e + list((t - PALM) * .8))

    low, high = np.r_[PALM - .07, LOW + .02], np.r_[PALM + .07, HIGH - .02]
    first = np.clip(np.r_[PALM, start], low + 1e-6, high - 1e-6)
    t, q = place(least_squares(errors, first, bounds=(low, high), max_nfev=400, x_scale="jac").x)
    for i, f in enumerate(FINGERS):
        p, n = pad(i, t)
        gap, facing = cup_distance(p)[0] * 1000, -n @ cup_normal(p)
        print(f"  {f:6} {gap:+.1f} mm from the wall, {p[2] * 1000:.0f} mm up, facing it {facing:.2f}")
    return dict(pos=t.tolist(), R=R.tolist(), q=q.tolist())


if __name__ == "__main__":
    BUILD.mkdir(parents=True, exist_ok=True)
    (BUILD / "grasp.json").write_text(json.dumps(solve()))
