"""Step 5: the robot's hand for the page.

Simplifies each part, drops the faces nobody can ever see, keeps the original normals, and bakes how open each
point is to its surroundings: once while the hand holds the cup, and once when it is open.
Writes robot_mesh.pkl. This is the slow step: about a minute of ray casting on eight cores.
"""
import json
import pickle
import sys
import time
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path

import mujoco
import numpy as np
import scipy.sparse as sparse
import trimesh
from scipy.spatial import ConvexHull

from cup import BUILD, cup_points, matrix, quaternion
from robot import hand_spec

sys.path.insert(1, str(Path(__file__).resolve().parents[1]))
from meshtools import carry_normals, corner_normals, face_normals, origin, split, spread, thin  # noqa: E402

KEEP, PALM = .30, .42                        # how many faces stay. The palm is large and often faces the visitor
HIDDEN = .04                                 # nobody notices a face that sees less than this of its surroundings
RAYS = 64
VISUAL = 2                                   # geom group of the parts that are drawn

# Material of each separate part of a mesh, largest part first: 0 shell, 1 core, 2 motor, 3 soft pad. None is left out:
# a block inside the middle joint, which comes out through the next link when the finger bends.
MATERIAL = {
    "left_hand_C_MC_visual": [0, 1, 1, 1], "left_thumb_CMC_VL": [1, 1], "left_thumb_MC_visual": [0, 1, 1, 1, 1, 1],
    "left_thumb_MCP_VL_visual": [1, 1], "left_thumb_PP_visual": [1, 0, 2, 1, 1, 1], "DP_Visual_HB1_TH": [0],
    "elastomer_HB1_TH": [3], "left_MCP_VL_visual": [1, 1], "left_PP_visual": [0, 2, 1, 1, 1, None, 1] + [1] * 9,
    "left_MP_visual": [1, 0, 2], "DP_visual_HB1_4F": [0], "elastomer_HB1_4F": [3], "left_pinky_MC_visual": [0, 1],
}

# The hand as it holds the settled cup, in the frame of the cup. The workers build this scene as well.
grasp = json.loads((BUILD / "grasp.json").read_text())
run = pickle.loads((BUILD / "run_lift.pkl").read_bytes())
held, frames = run["held"], run["frames"]
upright = matrix(held["cup"][3:])
R = upright.T @ np.array(grasp["R"])
t = upright.T @ (np.array(grasp["pos"]) + held["arm"] - held["cup"][:3])


def scene():
    s = hand_spec()
    mesh = s.add_mesh()
    mesh.name, mesh.uservert = "cup", cup_points().ravel().tolist()
    s.worldbody.add_geom(name="cup", type=mujoco.mjtGeom.mjGEOM_MESH, meshname="cup").group = 4
    palm = s.body("left_hand_C_MC")
    palm.pos, palm.quat = t, quaternion(R)
    return s.compile()


m = scene()
wide = frames[np.searchsorted(frames[:, 0], run["let_go"] + .8), 1:]


def posed(q):
    """The hand in a pose, given by its joint angles."""
    d = mujoco.MjData(m)
    d.qpos[:] = q
    mujoco.mj_kinematics(m, d)
    return d


# Directions over the half sphere, more of them near the normal.
_i = np.arange(RAYS) + .5
_a, _r = _i * 2.399963, np.sqrt(_i / RAYS)
FAN = np.c_[_r * np.cos(_a), _r * np.sin(_a), np.sqrt(1 - _r * _r)]


def look_around(job):
    """For each point, the share of rays that get away, and how far the others get on average."""
    q, points, normals, with_cup, reach = job
    d = posed(q)
    groups, hit = np.array([0, 0, 1, 0, int(with_cup), 0], np.uint8), np.zeros(RAYS, np.int32)
    distance, free, open_ = np.zeros(RAYS), np.empty(len(points)), np.empty(len(points))
    for k, z in enumerate(normals):
        x = np.cross([1., 0, 0] if abs(z[0]) < .8 else [0, 1., 0], z)
        x /= np.linalg.norm(x)
        rays = FAN @ np.array([x, np.cross(z, x), z])
        start = points[k] + z * .00035
        mujoco.mj_multiRay(m, d, start, rays.ravel(), groups, True, -1, hit, distance, None, RAYS, mujoco.mjMAXVAL)
        free[k] = (distance < 0).mean()
        open_[k] = (np.where(distance < 0, 1, np.minimum(distance / reach, 1)) ** .75).mean()
    return free, open_


def cast(pool, q, g, points, normals, with_cup=False, reach=.055):
    """The same for points on part g, with the hand in pose q."""
    d = posed(q)
    turned, at = d.geom_xmat[g].reshape(3, 3), d.geom_xpos[g]
    points, normals = points @ turned.T + at, normals @ turned.T
    parts = np.array_split(np.arange(len(points)), max(1, len(points) // 600))
    out = list(pool.map(look_around, [(q, points[k], normals[k], with_cup, reach) for k in parts]))
    return np.concatenate([o[0] for o in out]), np.concatenate([o[1] for o in out])


def simplify(name, V, F, joined, shown):
    """Each separate part with fewer faces, and without those nobody can see. They go last: until then they hold
    the edges of the others in place. The outside of the palm stays whole."""
    pieces, faces, material, count = [], [], [], 0
    parts = sorted(trimesh.graph.connected_components(joined, nodes=np.arange(len(F))), key=len, reverse=True)
    for i, part in enumerate(parts):
        whole = name == "left_hand_C_MC_visual" and i == 0
        if MATERIAL[name][i] is None or shown[part].sum() < 20:
            continue
        used, f = np.unique(F[part], return_inverse=True)
        v, f = V[used] * 1000, f.reshape(-1, 3)
        thinner, g = thin(v, f, PALM if whole else KEEP)
        if not whole:
            points, on = spread(thinner, g, .5)
            g = g[np.bincount(on, shown[part][origin(v, f, points, face_normals(thinner, g)[on])], len(g)) > 0]
        used, g = np.unique(g, return_inverse=True)
        pieces.append(thinner[used] / 1000)
        faces.append(g.reshape(-1, 3) + count)
        material.append(np.full(len(used), MATERIAL[name][i]))
        count += len(used)
    return np.vstack(pieces), np.vstack(faces), np.concatenate(material)


def occlusion(pool, geoms, v, n, f):
    """Two values for each point and copy of the part: holding the cup, and open. Softened across the edges."""
    e = np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    near = sparse.csr_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (len(v),) * 2)
    degree, out = np.maximum(np.asarray(near.sum(1)).ravel(), 1), []
    for g in geoms:
        both = []
        for q, with_cup in ((held["joints"], True), (wide, False)):
            x = cast(pool, q, g, v, n, with_cup)[1]
            both.append(.55 * x + .45 * (near @ x) / degree)
        out.append(both)
    return np.array(out)


def mesh_of(name):
    k = m.mesh(name).id
    V = m.mesh_vert[m.mesh_vertadr[k]:m.mesh_vertadr[k] + m.mesh_vertnum[k]].astype(float)
    return V, m.mesh_face[m.mesh_faceadr[k]:m.mesh_faceadr[k] + m.mesh_facenum[k]].astype(int)


def wrist_outline(g):
    """Where the forearm starts: the outline of the lowest part of the palm."""
    v = mesh_of("left_hand_C_MC_visual")[0] @ matrix(m.geom_quat[g]).T + m.geom_pos[g]
    v = v[v[:, 2] < v[:, 2].min() + .006]
    return v[ConvexHull(v[:, :2]).vertices][:, :2]


def prepare(pool, poses, name, geoms):
    """Everything about one mesh and the places where it is drawn."""
    joined = trimesh.Trimesh(*mesh_of(name), process=True)
    V, F = np.asarray(joined.vertices), np.asarray(joined.faces)
    corners, flat = corner_normals(V, F)
    centre, shown = V[F].mean(1), np.zeros(len(F), bool)
    for g in geoms:
        for q in poses:
            k = np.flatnonzero(~shown)
            shown[k] = cast(pool, q, g, centre[k], flat[k])[0] > HIDDEN
    v, f, material = simplify(name, V, F, joined.face_adjacency, shown)
    f, n = carry_normals(V, F, corners, flat, v, f)
    v, n, f, material = split(v, f, n, material)
    place = [(m.body(m.geom_bodyid[g]).name, m.geom_pos[g].copy(), m.geom_quat[g].copy()) for g in geoms]
    print(f"  {name:26} {len(F):6} faces, {len(f):5} kept, drawn {len(geoms)} times", flush=True)
    return dict(V=v, N=n, F=f, M=material, ao=occlusion(pool, geoms, v, n, f), geoms=place)


if __name__ == "__main__":
    begin, copies = time.time(), {}
    poses = [held["joints"], wide, (held["joints"] + wide) / 2]
    for g in range(m.ngeom):
        if m.geom_type[g] == mujoco.mjtGeom.mjGEOM_MESH and m.geom_group[g] == VISUAL:
            copies.setdefault(m.mesh(m.geom_dataid[g]).name, []).append(g)
    with ProcessPoolExecutor(8) as pool, ThreadPoolExecutor(5) as several:
        done = several.map(lambda item: prepare(pool, poses, *item), copies.items())
        out = dict(zip(copies, done))
    (BUILD / "robot_mesh.pkl").write_bytes(pickle.dumps(dict(mesh=out, R=R, t=t, base=wrist_outline(copies["left_hand_C_MC_visual"][0]))))
    print(f"  {time.time() - begin:.0f} s")
