"""What the two 3D scenes share in preparing their shapes: simplifying a mesh without opening its seams, carrying
its original normals over, and writing it as columns of small numbers that gzip likes.
Used by handover/ (two hands and a cup) and insertion/ (a robot arm).
"""
from collections import defaultdict

import fast_simplification
import numpy as np
import scipy.sparse as sparse
from scipy.spatial import cKDTree

SKIRT = .8                                   # mm, see thin()
buffer = bytearray()                         # everything put() writes, in order


def face_normals(V, F):
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    return n / np.maximum(np.linalg.norm(n, axis=1), 1e-15)[:, None]


def corner_normals(V, F, sharp=38):
    """A normal for each corner of each face, smooth except across sharp edges."""
    n, count, angle = face_normals(V, F), len(F), []
    for k in range(3):
        u, w = V[F[:, (k + 1) % 3]] - V[F[:, k]], V[F[:, (k + 2) % 3]] - V[F[:, k]]
        size = np.maximum(np.linalg.norm(u, axis=1) * np.linalg.norm(w, axis=1), 1e-15)
        angle.append(np.arccos(np.clip((u * w).sum(1) / size, -1, 1)))
    angle = np.stack(angle, 1)
    corner_to_point = sparse.csr_matrix((np.ones(count * 3), (np.arange(count * 3), F.ravel())), (count * 3, len(V)))
    point_to_face = sparse.csr_matrix((angle.ravel(), (F.ravel(), np.repeat(np.arange(count), 3))), (len(V), count))
    X = (corner_to_point @ point_to_face).tocoo()
    k = (n[X.row // 3] * n[X.col]).sum(1) > np.cos(np.radians(sharp))
    C = np.stack([np.bincount(X.row[k], X.data[k] * n[X.col[k], j], count * 3) for j in range(3)], 1)
    C /= np.maximum(np.linalg.norm(C, axis=1), 1e-12)[:, None]
    lost = np.linalg.norm(C, axis=1) < .5
    C[lost] = np.repeat(n, 3, 0)[lost]
    return C, n


def spread(v, f, step):
    """Points all over the faces, no further apart than `step`, and the face each one is on."""
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    longest = np.maximum.reduce([np.linalg.norm(x, axis=1) for x in (b - a, c - b, a - c)])
    times, points, faces = np.clip(np.ceil(longest / step), 1, 40).astype(int), [], []
    for n in np.unique(times):
        k = np.flatnonzero(times == n)
        for i in range(n):
            for j in range(n - i):
                x, y = (i + 1 / 3) / n, (j + 1 / 3) / n
                points.append(a[k] * (1 - x - y) + b[k] * x + c[k] * y)
                faces.append(k)
    return np.vstack(points), np.concatenate(faces)


def origin(v, f, points, normals):
    """The face of a mesh that each point comes from: it is near and looks the same way."""
    at, face = spread(v, f, .35)
    far, near = cKDTree(at).query(points, k=np.arange(1, min(24, len(at)) + 1))
    unlike = 1 - (face_normals(v, f)[face[near]] * normals[:, None]).sum(2)
    return face[near[np.arange(len(points)), ((far / .4) ** 2 + 3 * unlike).argmin(1)]]


def thin(v, f, keep):
    """The same piece with fewer faces, in millimetres.

    The shell and the dark strip in it are separate pieces that meet edge to edge. Nothing stops an open edge from
    sliding along the surface while faces are merged, and then the two no longer fit. So a skirt hangs down from
    every open edge meanwhile: with it the edge is a fold, and folds stay where they are."""
    e = np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    _, back, times = np.unique(np.sort(e, 1), axis=0, return_inverse=True, return_counts=True)
    end = times[back.ravel()] == 1
    a, b = e[end].T
    down, rim, low = np.zeros_like(v), np.unique(e[end]), np.zeros(len(v), int)
    np.add.at(down, np.r_[a, b], np.tile(np.tile(face_normals(v, f), (3, 1))[end], (2, 1)))
    down = down[rim] / np.maximum(np.linalg.norm(down[rim], axis=1), 1e-9)[:, None]
    low[rim] = len(v) + np.arange(len(rim))
    V = np.vstack([v, v[rim] - down * SKIRT])
    F = np.vstack([f, np.c_[b, a, low[a]], np.c_[b, low[a], low[b]]])
    out, g = fast_simplification.simplify(V.astype(np.float32), F.astype(np.int32), target_count=max(60, int(len(F) * keep)), agg=7)
    out, g = np.asarray(out, float), np.asarray(g, int)
    return out, g[origin(V, F, out[g].mean(1), face_normals(out, g)) < len(f)]


def carry_normals(V, F, corners, flat, v, f):
    """Normals for the simplified mesh from the nearest original corners that face the same way."""
    a = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    size = np.linalg.norm(a, axis=1)
    f, a = f[size > 1e-12], a[size > 1e-12] / size[size > 1e-12][:, None]
    face = np.repeat(a, 3, 0)
    far, near = cKDTree(V[F].reshape(-1, 3)).query(v[f].reshape(-1, 3), k=40)
    alike = (flat[near // 3] * face[:, None]).sum(2) > np.cos(np.radians(42))
    n = (corners[near] * np.where(alike, 1 / (far ** 2 + 4e-8), 0)[:, :, None]).sum(1)
    size = np.linalg.norm(n, axis=1)
    return f, np.where(size[:, None] > 1e-6, n / np.maximum(size, 1e-9)[:, None], face)


def split(v, f, normals, material):
    """One point for each distinct normal, so edges stay crisp."""
    groups, points, sums, kinds, index = {}, [], [], [], np.empty(f.size, int)
    for j, i in enumerate(f.ravel()):
        for h in groups.setdefault(i, []):
            if sums[h] @ normals[j] > np.cos(np.radians(16)) * np.linalg.norm(sums[h]):
                sums[h] = sums[h] + normals[j]
                index[j] = h
                break
        else:
            groups[i].append(len(points))
            index[j] = len(points)
            points.append(v[i])
            sums.append(normals[j].copy())
            kinds.append(material[i])
    n = np.array(sums)
    return np.array(points), n / np.linalg.norm(n, axis=1)[:, None], index.reshape(-1, 3), np.array(kinds)


def put(a, kind="wide"):
    """Whole numbers as columns. `raw` keeps one plain byte. The others store differences, because neighbours are
    alike: `thin` in one byte, `wide` in two, with the low and the high bytes apart. gzip likes both."""
    a, start = np.asarray(a, np.int64), len(buffer)
    a = a.reshape(len(a), -1)
    for column in a.T:
        step = np.diff(column, prepend=0)
        z = column if kind == "raw" else (step << 1) ^ (step >> 63)
        assert z.min() >= 0 and z.max() < (65536 if kind == "wide" else 256), kind
        buffer.extend((z & 255).astype(np.uint8).tobytes())
        if kind == "wide":
            buffer.extend((z >> 8).astype(np.uint8).tobytes())
    return start


def put_faces(F):
    """Each index counts back from the highest one so far."""
    top, out, start = 0, [], len(buffer)
    for v in F.ravel():
        out.append(top - v)
        top += v == top
    a = np.array(out)
    buffer.extend((a & 255).astype(np.uint8).tobytes() + (a >> 8).astype(np.uint8).tobytes())
    return start


def walk(F, count):
    """Order the faces so that neighbours follow each other, then number the points by first use."""
    edges = defaultdict(list)
    for i, (a, b, c) in enumerate(F.tolist()):
        for u, v in ((a, b), (b, c), (c, a)):
            edges[(min(u, v), max(u, v))].append(i)
    done, order = np.zeros(len(F), bool), []
    for first in range(len(F)):
        if done[first]:
            continue
        stack, done[first] = [first], True
        while stack:
            i = stack.pop()
            order.append(i)
            a, b, c = F[i]
            for u, v in ((a, b), (b, c), (c, a)):
                for j in edges[(min(u, v), max(u, v))]:
                    if not done[j]:
                        done[j] = True
                        stack.append(j)
    F, new, old = F[order], np.full(count, -1), []
    for v in F.ravel():
        if new[v] < 0:
            new[v] = len(old)
            old.append(v)
    return new[F], np.array(old)


def fold(n):
    """Unit normals folded onto an octahedron, ten bits a side."""
    n = n / np.abs(n).sum(1)[:, None]
    x, y, below = n[:, 0], n[:, 1], n[:, 2] < 0
    u = np.where(below, (1 - np.abs(y)) * np.where(x >= 0, 1, -1), x)
    v = np.where(below, (1 - np.abs(x)) * np.where(y >= 0, 1, -1), y)
    return np.round((np.c_[u, v] * .5 + .5) * 1023).astype(int)


def put_mesh(V, N, F, bits=12):
    low, size, most = V.min(0), np.ptp(V, 0), 2 ** bits - 1
    return dict(nv=len(V), nf=len(F), min=np.round(low, 6).tolist(), ext=np.round(size, 6).tolist(), q=most,
                pos=put(np.round((V - low) / size * most)), nor=put(fold(N)), idx=put_faces(F))


def short(a, digits=5):
    return np.round(np.asarray(a, float), digits).tolist()
