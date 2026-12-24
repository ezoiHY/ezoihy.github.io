"""The robot arm for the Research page, from the Franka description in MuJoCo Menagerie.

    FRANKA=/path/to/mujoco_menagerie/franka_emika_panda python scripts/insertion/arm.py

Simplifies each part, drops the faces nobody can ever see, keeps the original normals and bakes how open each point is
to its surroundings. Writes assets/models/insertion/arm.bin.gz: a short header, JSON (the joints, and where each mesh
starts), then columns of numbers. assets/js/insertion/shapes.js reads it. Takes about a minute on eight cores.
"""
import gzip
import json
import os
import struct
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import mujoco
import numpy as np
import scipy.sparse as sparse
import trimesh

HERE = Path(__file__).resolve().parent
sys.path.insert(1, str(HERE.parent))
from meshtools import buffer, carry_normals, corner_normals, face_normals, origin, put, put_mesh, short, split, spread, thin, walk  # noqa: E402

OUT = HERE.parents[1] / "assets/models/insertion/arm.bin.gz"
REST = np.array([0, .10, 0, -2.25, 0, 2.35, .785])          # joint angles above the middle of the board
FINGERS = .0122                                             # each finger holds a peg 24 mm wide, with pads
RAYS, REACH, HIDDEN = 72, .11, .035
VISUAL = 2                                                  # geom group of the parts that are drawn
SHELL, GREY, DARK, LAMP = range(4)
MATERIAL = dict(white=SHELL, off_white=GREY, black=DARK, green=LAMP, light_blue=LAMP)
# How many faces of a large part stay. The wrist and the gripper are nearest to the visitor.
KEEP = dict(link0=.10, link1=.13, link2=.13, link3=.16, link4=.17, link5=.17, link6=.20, link7=.30, hand=.50, left_finger=1, right_finger=1)
CLEAR = 1.9                                                 # dark parts keep more: their outline shows against the shell

m = mujoco.MjModel.from_xml_path(str(Path(os.environ["FRANKA"]) / "panda.xml"))


def posed(q, fingers=FINGERS):
    d = mujoco.MjData(m)
    d.qpos[:7], d.qpos[7:] = q, fingers
    mujoco.mj_kinematics(m, d)
    return d


_i = np.arange(RAYS) + .5
_a, _r = _i * 2.399963, np.sqrt(_i / RAYS)
FAN = np.c_[_r * np.cos(_a), _r * np.sin(_a), np.sqrt(1 - _r * _r)]


def look_around(job):
    """For each point, the share of rays that get away, and how far the others get on average."""
    q, points, normals = job
    d, groups, hit = posed(q), np.array([0, 0, 1, 0, 0, 0], np.uint8), np.zeros(RAYS, np.int32)
    distance, free, open_ = np.zeros(RAYS), np.empty(len(points)), np.empty(len(points))
    for k, z in enumerate(normals):
        x = np.cross([1., 0, 0] if abs(z[0]) < .8 else [0, 1., 0], z)
        x /= np.linalg.norm(x)
        rays = FAN @ np.array([x, np.cross(z, x), z])
        mujoco.mj_multiRay(m, d, points[k] + z * .0006, rays.ravel(), groups, True, -1, hit, distance, None, RAYS, mujoco.mjMAXVAL)
        free[k] = (distance < 0).mean()
        open_[k] = (np.where(distance < 0, 1, np.minimum(distance / REACH, 1)) ** .7).mean()
    return free, open_


def cast(pool, q, g, points, normals):
    d = posed(q)
    R, at = d.geom_xmat[g].reshape(3, 3), d.geom_xpos[g]
    points, normals = points @ R.T + at, normals @ R.T
    out = list(pool.map(look_around, [(q, points[k], normals[k]) for k in np.array_split(np.arange(len(points)), max(1, len(points) // 500))]))
    return np.concatenate([o[0] for o in out]), np.concatenate([o[1] for o in out])


def mesh_of(g):
    k = m.geom_dataid[g]
    V = m.mesh_vert[m.mesh_vertadr[k]:m.mesh_vertadr[k] + m.mesh_vertnum[k]].astype(float)
    F = m.mesh_face[m.mesh_faceadr[k]:m.mesh_faceadr[k] + m.mesh_facenum[k]].astype(int)
    joined = trimesh.Trimesh(V, F, process=True)
    joined.update_faces(joined.nondegenerate_faces())
    return np.asarray(joined.vertices), np.asarray(joined.faces), joined.face_adjacency


def prepare(pool, poses, g, body):
    """One part: visible faces only, fewer of them, and the light that reaches them. In the frame of its link."""
    V, F, joined = mesh_of(g)
    material = MATERIAL[mujoco.mj_id2name(m, mujoco.mjtObj.mjOBJ_MATERIAL, m.geom_matid[g])]
    keep = min(1, KEEP[body] * (1 if material == SHELL else CLEAR))
    corners, flat = corner_normals(V, F, 32)
    shown = np.zeros(len(F), bool)
    for q in poses:
        k = np.flatnonzero(~shown)
        if len(k):
            shown[k] = cast(pool, q, g, V[F[k]].mean(1), flat[k])[0] > HIDDEN
    pieces, faces, count = [], [], 0
    for part in sorted(trimesh.graph.connected_components(joined, nodes=np.arange(len(F))), key=len, reverse=True):
        if not shown[part].any():
            continue
        used, f = np.unique(F[part], return_inverse=True)
        v, f = V[used] * 1000, f.reshape(-1, 3)
        thinner, h = thin(v, f, keep) if len(f) > 260 and keep < 1 else (v, f)
        points, on = spread(thinner, h, 1.2)
        h = h[np.bincount(on, shown[part][origin(v, f, points, face_normals(thinner, h)[on])], len(h)) > 0]
        if not len(h):
            continue
        used, h = np.unique(h, return_inverse=True)
        pieces.append(thinner[used] / 1000)
        faces.append(h.reshape(-1, 3) + count)
        count += len(used)
    if not pieces:
        return None
    v, f = np.vstack(pieces), np.vstack(faces)
    f, n = carry_normals(V, F, corners, flat, v, f)
    v, n, f, _ = split(v, f, n, np.zeros(len(v)))
    x = cast(pool, REST, g, v, n)[1]
    e = np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    near = sparse.csr_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (len(v),) * 2)
    x = .55 * x + .45 * (near @ x) / np.maximum(np.asarray(near.sum(1)).ravel(), 1)
    R = np.empty(9)
    mujoco.mju_quat2Mat(R, m.geom_quat[g])
    R = R.reshape(3, 3)
    return dict(V=v @ R.T + m.geom_pos[g], N=n @ R.T, F=f, ao=x, material=material, before=len(F))


if __name__ == "__main__":
    begin, turns = time.time(), np.array([.5, .5, .5, .5, .8, .6, 1.2])
    poses = [REST] + [REST + turns * s * k for s in (1, -1) for k in (np.eye(7)[0] + np.eye(7)[3], np.eye(7)[1] + np.eye(7)[4], np.eye(7)[2] + np.eye(7)[5] + np.eye(7)[6])]
    parts, links = {}, [m.body(b).name for b in range(1, m.nbody)]
    with ProcessPoolExecutor(8) as pool:
        for g in range(m.ngeom):
            if m.geom_type[g] == mujoco.mjtGeom.mjGEOM_MESH and m.geom_group[g] == VISUAL:
                body = m.body(m.geom_bodyid[g]).name
                if body == "right_finger":                  # the same shape as the left one
                    continue
                done = prepare(pool, poses, g, body)
                if done:
                    parts.setdefault(body, []).append(done)
    meshes, total = [], 0
    for body, some in parts.items():
        start = np.cumsum([0] + [len(p["V"]) for p in some])
        V, N, A, M = (np.concatenate(x) for x in ([p["V"] for p in some], [p["N"] for p in some], [p["ao"] for p in some], [np.full(len(p["V"]), p["material"]) for p in some]))
        F, old = walk(np.vstack([p["F"] + s for p, s in zip(some, start)]), len(V))
        shade = np.round(np.clip(A[old], 0, 1) * 60).astype(int)
        meshes.append(dict(put_mesh(V[old], N[old], F, 13), body=body, mat=put(M[old], "raw"), ao=put(shade, "thin")))
        total += len(F)
        print(f"  {body:12} {sum(p['before'] for p in some):6} faces, {len(F):5} kept", flush=True)
    joints = []
    for b in range(1, m.nbody):
        k = m.body_jntadr[b] if m.body_jntnum[b] else -1
        joints.append(dict(body=m.body(b).name, up=int(m.body_parentid[b]) - 1, p=short(m.body_pos[b], 6), q=short(m.body_quat[b], 7),
                           axis=None if k < 0 else short(m.jnt_axis[k], 3), slide=bool(k >= 0 and m.jnt_type[k] == mujoco.mjtJoint.mjJNT_SLIDE),
                           range=None if k < 0 else short(m.jnt_range[k], 4)))
    head = dict(v=1, rest=REST.tolist(), fingers=FINGERS, meshes=meshes, links=joints)
    text = json.dumps(head, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    data = gzip.compress(struct.pack("<4sI", b"ARM1", len(text)) + text + bytes(buffer), 9, mtime=0)
    out = Path(os.environ.get("ARM_OUT", OUT))
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(data)
    print(f"  {total} faces, {sum(x['nv'] for x in meshes)} points, {len(data):,} bytes, {time.time() - begin:.0f} s")
