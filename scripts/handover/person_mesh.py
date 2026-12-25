"""Step 4: the person's hand as a light mesh, and a picture of everything on its skin that is too fine for a mesh.

Writes person_mesh.npz: points, normals, faces, skin weights, how open each point is to its surroundings, and where it lies
on the picture. That is person_skin.webp: the hand laid flat, its front on the left and its back on the right. Brightness is
the height of lines, wrinkles and nails, red says how much blood shows through, and blue where the nails are.
"""
import os

import numpy as np
import scipy.sparse as sparse
import trimesh
from PIL import Image
from scipy.interpolate import LinearNDInterpolator
from scipy.ndimage import distance_transform_edt
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes

from cup import BUILD
from person import FINGERS, KNUCKLE, LENGTH, along, bump, chart, details, skin, smooth_skin, step, tube, weights

LOW, HIGH = np.array([-44, -76, -172.]), np.array([84, 104, 204.])
POINTS = int(os.environ.get("PERSON_POINTS", 8700))
# The picture: its left edge, its top and its size in millimetres, how much of that one pixel is, and what one step of
# brightness means.
LEFT, TOP, WIDE, TALL, PIXEL, STEP = -73., 206., 192., 262., .34, .0056


def portions(fn, P, n=300_000):
    return np.concatenate([fn(P[i:i + n]) for i in range(0, len(P), n)])


def surface(fn, h):
    """The skin as a fine mesh. The field is only worked out near it; elsewhere its sign is enough."""
    n = np.ceil((HIGH - LOW) / (4 * h)).astype(int) + 1
    coarse = np.stack(np.meshgrid(*[LOW[i] + np.arange(n[i]) * 4 * h for i in range(3)], indexing="ij"), -1)
    rough = portions(fn, coarse.reshape(-1, 3)).reshape(n)
    near, blocks = np.abs(rough) < 9.6 * h, np.zeros(n - 1, bool)
    for a in range(8):
        i, j, k = a >> 2, a >> 1 & 1, a & 1
        blocks |= near[i:n[0] - 1 + i, j:n[1] - 1 + j, k:n[2] - 1 + k]
    field = np.pad(np.kron(np.sign(rough[:-1, :-1, :-1]) * 50, np.ones((4, 4, 4))), (0, 1), mode="edge").astype(np.float32)
    wanted, first = np.zeros(field.shape, bool), np.argwhere(blocks) * 4
    for corner in np.ndindex(5, 5, 5):
        wanted[tuple((first + corner).T)] = True
    points = np.argwhere(wanted)
    field[wanted] = portions(fn, LOW + points * h)
    V, F, _, _ = marching_cubes(field, 0, spacing=(h,) * 3)
    mesh = trimesh.Trimesh(V + LOW, F, process=True)
    mesh.merge_vertices(digits_vertex=2)
    mesh.update_faces(mesh.nondegenerate_faces(height=1e-3))
    mesh.remove_unreferenced_vertices()
    return np.asarray(mesh.vertices, float), np.asarray(mesh.faces)


def gradient(P, h):
    n = np.stack([skin(P + e) - skin(P - e) for e in np.eye(3) * h], 1)
    return n / np.maximum(np.linalg.norm(n, axis=1), 1e-9)[:, None]


def four_bones(W):
    """At most four bones for each point. All of them give up as much as the fifth has, so nothing jumps where one bone takes
    over from another."""
    W = np.where(W < .004, 0, W)
    fifth = np.sort(W, axis=1)[:, -5][:, None]
    W = np.maximum(W - fifth, 0)
    return W / W.sum(1)[:, None], fifth.max()


def spacing(V):
    """How far apart the points of the light mesh may be, in millimetres before all of it is scaled to POINTS. Close where
    the skin bends, wide on the forearm."""
    size = 3.4 + 3.6 * step((-V[:, 2] - 24) / 60)
    for f in FINGERS:
        q = along(V, f)
        s, L, own = q[:, 2], LENGTH[f], step((3 - tube(q, f)) / 3) * step((q[:, 2] - 4) / 10)
        close = sum(bump(s - joint, 8.5) for joint in np.cumsum(L)[:2]) + step((s - sum(L) + 13) / 8)
        size -= own * (.55 + 1.0 * np.clip(close, 0, 1))
        if f != "thumb":
            size -= 1.5 * bump(np.hypot(V[:, 1] - KNUCKLE[f][1], V[:, 2] - KNUCKLE[f][2] - 3), 13)
    web = bump(np.hypot(V[:, 1] - 38, V[:, 2] - 60), 20)
    return np.maximum(size - .8 * web, 1.7)


def evenly(V, F, rounds=36):
    """A light mesh of the same skin with nearly equal sides everywhere. Every point gathers the skin around it and moves to
    its middle, again and again, and in the end those that share a border are joined."""
    a, b, c = V[F].transpose(1, 0, 2)
    area = np.bincount(F.ravel(), np.repeat(np.linalg.norm(np.cross(b - a, c - a), axis=1) / 6, 3), len(V))
    size, tree = spacing(V), cKDTree(V)
    share, weight = area / size ** 2, area / size ** 4

    def settle(P, rounds):
        for _ in range(rounds):
            owner = cKDTree(P).query(V, workers=4)[1]
            total = np.bincount(owner, weight, len(P))
            P = P[total > 0]
            P = np.stack([np.bincount(owner, weight * column, len(total)) for column in V.T], 1)[total > 0] / total[total > 0][:, None]
            P = V[np.unique(tree.query(P)[1])]
        return P
    P = settle(V[np.random.default_rng(3).choice(len(V), POINTS, replace=False, p=share / share.sum())], rounds)
    while True:
        owner = cKDTree(P).query(V, workers=4)[1]
        Q = owner[F]
        Q = Q[(Q[:, 0] != Q[:, 1]) & (Q[:, 1] != Q[:, 2]) & (Q[:, 2] != Q[:, 0])]
        Q = Q[np.unique(np.sort(Q, 1), axis=0, return_index=True)[1]]
        # A point squeezed in between others leaves a fold or a gap. Take it out and let the others move up.
        e, times = np.unique(np.sort(np.vstack([Q[:, [0, 1]], Q[:, [1, 2]], Q[:, [2, 0]]]), 1), axis=0, return_counts=True)
        bad = e[times != 2]
        if not len(bad):
            return P, Q
        small = np.bincount(owner, weight, len(P))[bad]
        P = settle(np.delete(P, bad[np.arange(len(bad)), small.argmin(1)], axis=0), 2)


def parting(P, Q, n):
    """Which faces belong to the back of the hand. Evened out a little, so that the line between the two runs smoothly."""
    e = np.vstack([Q[:, [0, 1]], Q[:, [1, 2]], Q[:, [2, 0]]])
    A = sparse.csr_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(P),) * 2)
    A = ((A + A.T) > 0).astype(float)
    A, look = sparse.diags(1 / np.asarray(A.sum(1)).ravel()) @ A, (n * chart(P)).sum(1)
    for _ in range(6):
        look = (look + A @ look) / 2
    return look[Q].mean(1) < 0


def picture(V, n):
    """The front and the back side by side, each worked out at the points of the skin that its pixels show."""
    rng, halves = np.random.default_rng(5), []
    clouds = [(size, rng.random((40, 60, 90)) - .5) for size in (14., 5.)]
    look, wide, tall = (n * chart(V)).sum(1), round(WIDE / PIXEL / 8) * 8, round(TALL / PIXEL / 8) * 8
    for back in (False, True):
        # A little beyond the line where the two halves meet.
        seen = ((look < .12) if back else (look > -.12)) & (V[:, 2] > TOP - TALL - 4)
        place = chart(V[seen], np.full(seen.sum(), back))
        u, v = (place[:, 0] - LEFT) / WIDE * wide - .5, (TOP - place[:, 1]) / TALL * tall - .5
        pixels = np.stack(np.meshgrid(np.arange(wide), np.arange(tall)), -1).reshape(-1, 2)
        there = cKDTree(np.c_[u, v]).query(pixels, distance_upper_bound=1.6 / PIXEL)[0] < np.inf
        at = LinearNDInterpolator(np.c_[u, v], V[seen])(pixels[there])
        there[there], at = np.isfinite(at[:, 0]), at[np.isfinite(at[:, 0])]
        high, red, nail = details(at)
        # Skin is nowhere quite even.
        for size, values in clouds:
            k, f = np.divmod(at / size + [10, 20, 40], 1)
            k, f = k.astype(int) % [39, 59, 89], f * f * (3 - 2 * f)
            red = red + (1 - nail) * .20 * sum(values[tuple((k + c).T)] * np.prod(np.where(c, f, 1 - f), axis=1) for c in np.ndindex(2, 2, 2))
        red = red + .35 * np.clip(-high, 0, .5) * (1 - nail)
        sheet = np.zeros((tall * wide, 3))
        sheet[there] = np.c_[high, np.clip(red, 0, 1), nail]
        # Beyond its edge the picture goes on as it was there, so nothing bleeds in.
        near = distance_transform_edt(~there.reshape(tall, wide), return_distances=False, return_indices=True)
        halves.append(sheet.reshape(tall, wide, 3)[tuple(near)])
    high, red, nail = np.moveaxis(np.concatenate(halves, 1), -1, 0)
    # As WebP keeps it anyway: brightness in full, the two colours at half the size.
    Y, R, B = 112 + np.clip(high / STEP, -104, 90), red * 40, nail * 34
    return np.clip(np.round(np.stack([Y + 1.402 * R, Y - .344 * B - .714 * R, Y + 1.772 * B], -1)), 0, 255).astype(np.uint8)


if __name__ == "__main__":
    V, F = surface(skin, .6)
    P, Q = evenly(V, F)
    # Each point stands for the skin around it, so its normal is the mean of what was there.
    owner, fine = cKDTree(P).query(V)[1], portions(lambda p: gradient(p, .3), V, 100_000)
    normal = np.stack([np.bincount(owner, column, len(P)) for column in fine.T], 1)
    alone = np.linalg.norm(normal, axis=1) < .1
    normal[alone] = gradient(P[alone], .3)
    normal /= np.linalg.norm(normal, axis=1)[:, None]
    # How much of its surroundings a point sees, from how fast the skin falls away at three distances.
    open_ = sum(share * np.clip(skin(P + normal * far) / far, 0, 1) for far, share in ((1.5, .25), (4, .3), (10, .45)))
    end = P[:, 2] < P[:, 2].min() + 1.5
    normal[end & (P[:, 2] < P[:, 2].min() + .3)] = 0, 0, -1
    open_[end] = 1

    # The weights are smooth, so a coarse mesh is enough to even them out.
    at, faces = surface(smooth_skin, 1.5)
    W = weights(at, faces)
    far, near = cKDTree(at).query(P, k=12)
    # Only from skin that looks the same way, not from the finger next to it.
    w = np.maximum((gradient(at, .5)[near] * normal[:, None]).sum(2), 0) ** 2 / (far ** 2 + .05) + 1e-9
    W, lost = four_bones((W[near] * (w / w.sum(1)[:, None])[:, :, None]).sum(1))

    a, b, c = P[Q].transpose(1, 0, 2)
    inward = (np.cross(b - a, c - a) * normal[Q].sum(1)).sum(1) < 0
    Q[inward] = Q[inward][:, ::-1]
    # Front and back have their own half of the picture, so points on the line between them are there twice.
    back, closed = parting(P, Q, normal), trimesh.Trimesh(P, Q, process=False).is_watertight
    twice = np.intersect1d(Q[back], Q[~back])
    other = np.arange(len(P))
    other[twice] = len(P) + np.arange(len(twice))
    Q[back] = other[Q[back]]
    old, side = np.r_[np.arange(len(P)), twice], np.zeros(len(P) + len(twice), int)
    side[Q[back]] = 1
    P, normal, W, open_ = P[old], normal[old], W[old], open_[old]
    place = chart(P, side == 1)
    moved = place - P[:, 1:]
    np.savez(BUILD / "person_mesh.npz", P=P, Q=Q, n=normal, W=W, open=open_, side=side, moved=moved, chart=[LEFT, TOP, WIDE, TALL])
    Image.fromarray(picture(V, fine)).save(BUILD / "person_skin.webp", quality=int(os.environ.get("SKIN_QUALITY", 88)), method=6)

    a, b, c = np.moveaxis(place[Q], 1, 0)
    turned = ((b - a)[:, 0] * (c - a)[:, 1] - (b - a)[:, 1] * (c - a)[:, 0]) * np.where(back, -1, 1)
    print(f"  {len(P)} points ({len(twice)} twice), {len(Q)} faces, closed: {closed}, at most {np.abs(skin(P))[P[:, 2] > -160].max():.2f} mm off the surface, the fifth bone at most {lost:.0%}")
    print(f"  on the picture {(turned < 0).sum()} faces are turned over, {-turned[turned < 0].sum() / 2:.0f} of {np.abs(turned).sum() / 2:.0f} square mm; {(BUILD / 'person_skin.webp').stat().st_size:,} bytes")
