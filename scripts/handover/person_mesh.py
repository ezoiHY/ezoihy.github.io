"""Step 4: the person's hand as a light mesh, with the field whose level lines carry its dots.

Writes person_mesh.npz: points, normals, faces, skin weights, and for each point its distance over the skin
from the end of the forearm.
"""
import fast_simplification
import numpy as np
import scipy.sparse as sparse
import scipy.sparse.linalg as linalg
import trimesh
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes

from cup import BUILD
from person import skin, weights


def surface(h=2.0):
    low, high = np.array([-40, -62, -172.]), np.array([74, 92, 204.])
    n = np.ceil((high - low) / h).astype(int) + 1
    grid = np.stack(np.meshgrid(*[low[i] + np.arange(n[i]) * h for i in range(3)], indexing="ij"), -1).reshape(-1, 3)
    values = np.concatenate([skin(grid[i:i + 400000]) for i in range(0, len(grid), 400000)])
    V, F, _, _ = marching_cubes(values.reshape(n), 0, spacing=(h,) * 3)
    return V + low, F


def clean(V, F):
    mesh = trimesh.Trimesh(V, F, process=True)
    mesh.merge_vertices(digits_vertex=2)
    mesh.update_faces(mesh.nondegenerate_faces(height=1e-3))
    mesh.remove_unreferenced_vertices()
    return np.asarray(mesh.vertices, float), np.asarray(mesh.faces)


def distance_over_skin(V, F, source, smoothing=5.0):
    """Shortest paths on a graph that also links second neighbours, then smoothed over a few millimetres."""
    n, e = len(V), np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
    A = sparse.csr_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n))
    A = ((A + A.T) > 0).astype(float)
    B = ((A @ A @ A + A @ A + A) > 0).tocoo()
    i, j = B.row[B.row != B.col], B.col[B.row != B.col]
    graph = sparse.csr_matrix((np.linalg.norm(V[i] - V[j], axis=1) + 1e-6, (i, j)), (n, n))
    path = dijkstra(graph, indices=source, min_only=True)
    edge = np.mean(np.linalg.norm(V[e[:, 0]] - V[e[:, 1]], axis=1))
    K = (sparse.eye(n) + (smoothing / edge) ** 2 / 4 * (sparse.diags(np.asarray(A.sum(1)).ravel()) - A)).tocsc()
    # Smoothing alone would flatten the fingertips, so what it takes away is smoothed as well and put back.
    once = linalg.spsolve(K, path)
    return once + linalg.spsolve(K, path - once)


if __name__ == "__main__":
    raw, faces = surface()
    V, F = clean(*fast_simplification.simplify(raw.astype(np.float32), faces.astype(np.int32), target_count=38000))
    end = V[:, 2].min()
    field = distance_over_skin(V, F, np.where(V[:, 2] < end + 1)[0])

    # The mesh for the page has a third of the faces, moved back onto the exact surface.
    P, Q = fast_simplification.simplify(V.astype(np.float32), F.astype(np.int32), target_count=13500)
    P, cap = P.astype(float), None
    for _ in range(2):
        h, step = .05, np.eye(3) * .05
        normal = np.stack([(skin(P + step[i]) - skin(P - step[i])) / (2 * h) for i in range(3)], 1)
        move, cap = np.clip(skin(P) / np.maximum((normal * normal).sum(1), .2), -.6, .6), P[:, 2] < end + 1.5
        move[cap] = 0
        P -= move[:, None] * normal
    normal /= np.linalg.norm(normal, axis=1)[:, None]
    normal[cap] = np.where((P[cap, 2] < end + .3)[:, None], [0, 0, -1], normal[cap])

    far, near = cKDTree(V).query(P, k=6)
    w = 1 / (far ** 2 + .02)
    field = (field[near] * w / w.sum(1)[:, None]).sum(1)
    mesh = trimesh.Trimesh(P, Q, process=False)
    if (mesh.vertex_normals * normal).sum(1).mean() < 0:
        Q = Q[:, ::-1]
    np.savez(BUILD / "person_mesh.npz", P=P, Q=Q, n=normal, phi=field, W=weights(P))
    print(f"  {len(P)} points, {len(Q)} faces, closed: {mesh.is_watertight}, at most {np.abs(skin(P))[~cap].max():.3f} mm off the surface")
