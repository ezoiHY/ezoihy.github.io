"""Step 2: the handover with full contact physics.

The robot closes on the cup and holds it. Then a person's hand, a spring at the rim, either lifts the cup or
pulls it sideways. The robot only knows what its fingertips feel: it grips in proportion to that load, and it
lets go once the weight has left its fingers. The same rule runs in the browser (assets/js/handover/physics.js).

Writes run_lift.pkl and run_tug.pkl, and mujoco.json next to this file, which scripts/check_handover.mjs
compares with the browser.
"""
import json
import pickle

import mujoco
import numpy as np

from cup import BUILD, CUP, FINGERS, HERE, cup_points, quaternion, smooth
from robot import HIGH, JOINTS, LAST, LOW, PAD, PAD_NORMAL, hand_spec
from robot import m as hand

GRAVITY = 9.81
WEIGHT = CUP["m"] * GRAVITY
FRICTION = .9
SHARE = np.array([1, .25, .25, .25, .25])   # the thumb presses against the four fingers together
STEADY = 1.2                                # until then the cup is held in place while the fingers close
START, LENGTH = 2.2, 6.5                    # when the person begins, and how long a run is


def world(grasp):
    """The hand on an arm that gives a little, and the cup."""
    s = hand_spec()
    s.option.timestep, s.option.gravity, s.option.o_solref[:] = .002, [0, 0, -GRAVITY], [.02, 1]
    palm = s.body("left_hand_C_MC")
    palm.pos, palm.quat = grasp["pos"], quaternion(grasp["R"])
    for i, name in enumerate("xyz"):
        joint = palm.add_joint(name="arm_" + name, type=mujoco.mjtJoint.mjJNT_SLIDE, axis=np.array(grasp["R"]).T[:, i])
        joint.stiffness, joint.damping, joint.armature = [420., 0, 0], [55., 0, 0], 1.2
    for body in s.bodies:
        if body.name.startswith("left_"):
            body.gravcomp = 1
    mesh = s.add_mesh()
    mesh.name, mesh.uservert = "cup", cup_points().ravel().tolist()
    cup = s.worldbody.add_body(name="cup")
    cup.add_freejoint(name="cup")
    side = cup.add_geom(name="cup", type=mujoco.mjtGeom.mjGEOM_MESH, meshname="cup")
    side.mass, side.friction, side.condim = CUP["m"], [FRICTION, .01, .0002], 4
    for g in s.geoms:
        if g.name and g.name.endswith("fingertip_collision"):
            g.friction, g.condim = [FRICTION, .01, .0002], 4
    weld = s.add_equality(name="hold", type=mujoco.mjtEq.mjEQ_WELD, objtype=mujoco.mjtObj.mjOBJ_BODY, name1="cup")
    weld.data = np.r_[0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0]
    cup.add_site(name="rim", pos=[0, 0, CUP["h"] - .012])
    return s.compile()


def press(q, force):
    """Joint offsets with which each pad presses with the given force: transposed Jacobian over the servo stiffness."""
    d = mujoco.MjData(hand)
    d.qpos[:] = q
    mujoco.mj_forward(hand, d)
    out, jacobian = np.zeros(hand.nu), np.zeros((3, hand.nv))
    for i, body in enumerate(LAST):
        Q = d.xmat[body].reshape(3, 3)
        mujoco.mj_jac(hand, d, jacobian, None, d.xpos[body] + Q @ PAD[i], body)
        out += jacobian.T @ (Q @ PAD_NORMAL[i] * force[i]) / hand.actuator_gainprm[:, 0]
    return out


def feel(m, d, cup, tips):
    """What the tactile fingertips report: force on the cup, normal force and place of contact for each pad."""
    force, normal, place, w = np.zeros((5, 3)), np.zeros(5), np.full((5, 3), np.nan), np.zeros(6)
    for i in range(d.ncon):
        c = d.contact[i]
        if cup not in (c.geom1, c.geom2):
            continue
        other = c.geom1 if c.geom2 == cup else c.geom2
        if other not in tips:
            continue
        mujoco.mj_contactForce(m, d, i, w)
        f, k = c.frame.reshape(3, 3).T @ w[:3], tips.index(other)
        force[k] += f if c.geom2 == cup else -f
        normal[k] += w[0]
        place[k] = c.pos
    return force, normal, place


def opened(q):
    """The hand after it has let go."""
    o = q.copy()
    thumb = {"thumb_CMC_FE": -.34, "thumb_MCP_FE": -.30, "thumb_IP": -.22}
    finger, reach = {"MCP_FE": -.46, "PIP": -.34, "DIP": -.22}, {"index": .86, "middle": 1, "ring": 1.05, "pinky": 1.1}
    for i, name in enumerate(JOINTS):
        first, rest = name.split("_", 1)
        if name in thumb:
            o[i] += thumb[name]
        elif first != "thumb" and rest in finger:
            o[i] += finger[rest] * reach[first]
    return np.clip(o, LOW + .01, HIGH - .01)


def run(mode, grasp):
    m = world(grasp)
    d, dt, q = mujoco.MjData(m), m.opt.timestep, np.array(grasp["q"])
    joints = np.array([m.jnt_qposadr[m.joint("left_" + n).id] for n in JOINTS])
    arm = np.array([m.jnt_qposadr[m.joint("arm_" + n).id] for n in "xyz"])
    at = m.jnt_qposadr[m.joint("cup").id]
    cup, rim, weld = m.body("cup").id, m.site("rim").id, m.equality("hold").id
    skin, tips = m.geom("cup").id, [m.geom(f"left_{f}_fingertip_collision").id for f in FINGERS]
    wide = opened(q)
    d.qpos[joints] = wide
    load, grip, quiet, let_go, begin = np.array([0, 0, WEIGHT]), 0., 0., None, None
    rows, frames, held = [], [], None
    for step in range(int(LENGTH / dt)):
        t = step * dt
        force, normal, place = feel(m, d, skin, tips)
        load += (force.sum(0) - load) * dt / .02
        felt = np.linalg.norm(load)

        # The person's hand: a spring from the rim to where they are pulling.
        d.xfrc_applied[cup], pull = 0, np.zeros(3)
        if t > START:
            if begin is None:
                begin = d.site_xpos[rim].copy()
            goal, v = begin.copy(), np.zeros(6)
            if mode == "lift":
                goal[2] += .055 * min(1, (t - START) / 2)
            else:
                goal[0] -= .045 * smooth(t - START)
            mujoco.mj_objectVelocity(m, d, mujoco.mjtObj.mjOBJ_SITE, rim, v, 0)
            pull = 85. * (goal - d.site_xpos[rim]) - 3. * v[3:]
            d.xfrc_applied[cup] = np.r_[pull, np.cross(d.site_xpos[rim] - d.xipos[cup], pull)]
            if let_go is not None:                        # once the cup is theirs, they keep it upright
                d.xfrc_applied[cup][3:] += .25 * np.cross(d.xmat[cup].reshape(3, 3)[:, 2], [0, 0, 1]) - .004 * v[:3]

        # What the robot does with what it feels.
        light = t > START and load[2] < .10 * WEIGHT and felt < .45 * WEIGHT
        quiet = quiet + dt if light else 0
        if let_go is None and quiet > .05:
            let_go = t
            print(f"  {mode}: lets go at {t:.2f} s with {load[2]:.2f} of {WEIGHT:.2f} N still on its fingers")
        wanted = 0 if let_go is not None else 6.2 * smooth((t - .55) / .4) if t < STEADY else np.clip(2 + 1.45 * felt, 2, 14)
        grip += (wanted - grip) * dt / .03
        close = smooth(t / .6) if let_go is None else 1 - smooth((t - let_go) / .75)
        target = wide + (q - wide) * close + press(q, SHARE * grip)
        d.ctrl[:] = np.clip(target, m.actuator_ctrlrange[:, 0], m.actuator_ctrlrange[:, 1])
        d.eq_active[weld] = t < STEADY
        mujoco.mj_step(m, d)

        if step % 5 == 0:
            rows.append(np.r_[t, load, felt, grip, pull, d.qpos[at:at + 3]])
            frames.append(np.r_[t, d.qpos[joints]])
        if step == int(2.1 / dt):
            held = dict(joints=d.qpos[joints].copy(), arm=d.qpos[arm].copy(), cup=d.qpos[at:at + 7].copy(),
                        place=place, normal=normal, force=force)
    if let_go is None:
        print(f"  {mode}: keeps hold, with at most {max(r[4] for r in rows):.2f} N on its fingers")
    return dict(rows=np.array(rows), frames=np.array(frames), let_go=let_go, held=held)


def curves(run):
    """The run at ten readings a second, counted from the settled hold."""
    r = run["rows"]
    i, rest = [int(np.searchsorted(r[:, 0], t)) for t in np.arange(2, 6.4, .1)], r[int(np.searchsorted(r[:, 0], 2.1))]
    return dict(let_go=run["let_go"] and round(run["let_go"], 3), t=np.round(r[i, 0], 3).tolist(),
                load=np.round(r[i, 1:4], 3).tolist(), felt=np.round(r[i, 4], 3).tolist(), grip=np.round(r[i, 5], 3).tolist(),
                person=np.round(r[i, 6:9], 3).tolist(), cup_mm=np.round((r[i, 9:12] - rest[9:12]) * 1000, 2).tolist())


if __name__ == "__main__":
    grasp, out = json.loads((BUILD / "grasp.json").read_text()), {}
    for mode in ("lift", "tug"):
        result = run(mode, grasp)
        (BUILD / f"run_{mode}.pkl").write_bytes(pickle.dumps(result))
        out[mode] = curves(result)
    (HERE / "mujoco.json").write_text(json.dumps(out, separators=(",", ":")) + "\n")
