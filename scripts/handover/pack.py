"""Step 6: everything the page needs in one compressed file, assets/models/handover/hands.bin.gz.

A short header, then JSON (the skeletons, the grasps, the recorded finger motion, and where each mesh starts),
then columns of numbers. assets/js/handover/shapes.js reads it.
"""
import gzip
import json
import pickle
import struct
import sys
from pathlib import Path

import numpy as np

from cup import BUILD, CUP, HERE, matrix, quaternion
from person import REST
from robot import JOINTS, hand_spec

sys.path.insert(1, str(Path(__file__).resolve().parents[1]))
from meshtools import buffer, put, put_mesh, short, walk  # noqa: E402

OUT = HERE.parents[1] / "assets/models/handover/hands.bin.gz"


def pack_robot():
    m, robot = hand_spec().compile(), pickle.loads((BUILD / "robot_mesh.pkl").read_bytes())
    run = pickle.loads((BUILD / "run_lift.pkl").read_bytes())
    held, frames, let_go = run["held"], run["frames"], run["let_go"]
    meshes, copies = [], []
    for name, g in robot["mesh"].items():
        F, old = walk(g["F"], len(g["V"]))
        mesh = put_mesh(g["V"][old], g["N"][old], F)
        meshes.append(dict(mesh, mat=put(g["M"][old], "raw"), name=name))
        for i, (body, p, q) in enumerate(g["geoms"]):
            open_ = np.round(np.clip(g["ao"][i][:, old], 0, 1) * 60).astype(int)
            copies.append(dict(m=len(meshes) - 1, b=int(m.body(body).id), p=short(p, 6), q=short(q, 6), ao=put(open_.T, "thin")))

    # Only the bodies that carry something, and those between them and the palm.
    palm, keep = m.body("left_hand_C_MC").id, set()
    for body in {c["b"] for c in copies}:
        while body not in keep:
            keep.add(body)
            if body == palm:
                break
            body = int(m.body_parentid[body])
    keep = sorted(keep)
    at, bodies = {b: i for i, b in enumerate(keep)}, []
    for b in keep:
        joint = [k for k in range(m.njnt) if m.jnt_bodyid[k] == b]
        axis = m.jnt_axis[joint[0]] if joint else None
        assert len(joint) <= 1 and (not joint or (np.allclose(m.jnt_pos[joint[0]], 0) and abs(abs(axis[2]) - 1) < 1e-6))
        root = b == palm
        bodies.append(dict(up=-1 if root else at[int(m.body_parentid[b])], p=[0, 0, 0] if root else short(m.body_pos[b]),
                           q=[1, 0, 0, 0] if root else short(m.body_quat[b]),
                           j=JOINTS.index(m.joint(joint[0]).name.replace("left_", "")) if joint else -1,
                           s=float(np.sign(axis[2])) if joint else 0))
    for c in copies:
        c["b"] = at[c["b"]]

    def track(a, b, n=19):
        return short(np.stack([np.interp(np.linspace(a, b, n), frames[:, 0], frames[:, 1 + j]) for j in range(len(JOINTS))], 1), 3)

    return dict(meshes=meshes, inst=copies, bodies=bodies, joints=JOINTS, p=short(robot["t"]), q=short(quaternion(robot["R"]), 6),
                held=short(held["joints"], 4), open=dict(T=.9, q=track(let_go, let_go + .9)), close=dict(T=1.2, q=track(0, 1.2)),
                base=short(robot["base"][::2], 4), contact=short((held["place"] - held["cup"][:3]) @ matrix(held["cup"][3:])),
                press=short(held["normal"], 3), carry=short(held["force"][:, 2], 3))


def pack_person():
    mesh, grasp = np.load(BUILD / "person_mesh.npz"), json.loads((BUILD / "person_grasp.json").read_text())
    F, old = walk(mesh["Q"], len(mesh["P"]))
    # The bones of each point, four at most, in whole 255ths.
    W = mesh["W"][old]
    bone = np.argsort(-W, axis=1)[:, :4]
    w = np.take_along_axis(W, bone, 1)
    w = np.round(w / w.sum(1)[:, None] * 255).astype(int)
    w[:, 0] += 255 - w.sum(1)
    bone[w == 0] = 0
    order = np.argsort(np.where(w > 0, bone, 99), axis=1)
    bone, w = np.take_along_axis(bone, order, 1), np.take_along_axis(w, order, 1)
    out = put_mesh(mesh["P"][old], mesh["n"][old], F)
    # Where a point lies on the picture of the skin: on which half, and how far from where it lies on the hand. Only the thumb is moved.
    moved = np.round(mesh["moved"][old] * 20).astype(int)
    out.update(bone=put(bone, "raw"), weight=put(w, "raw"), open=put(np.round(mesh["open"][old] * 60), "thin"), side=put(mesh["side"][old], "thin"), moved=put(moved), rest=short(REST, 4))
    skin = (BUILD / "person_skin.webp").read_bytes()
    out.update(chart=short(mesh["chart"]), skin=[len(buffer), len(skin)])
    buffer.extend(skin)
    return dict(out, R=short(np.array(grasp["R"])), p=short(grasp["pos"]), grasp=short(grasp["q"], 4), wide=short(grasp["open"], 4))


if __name__ == "__main__":
    head = dict(v=1, cup=CUP, robot=pack_robot(), human=pack_person())
    text = json.dumps(head, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    data = gzip.compress(struct.pack("<4sI", b"HND1", len(text)) + text + bytes(buffer), 9, mtime=0)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_bytes(data)
    robot = head["robot"]
    print(f"  robot: {sum(e['nf'] for e in robot['meshes'])} faces in {len(robot['meshes'])} meshes, drawn as {len(robot['inst'])} parts")
    print(f"  person: {head['human']['nf']} faces\n  {OUT.name}: {len(data):,} bytes")
