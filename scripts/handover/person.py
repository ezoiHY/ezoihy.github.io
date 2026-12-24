"""An adult hand built from anatomical proportions: a skeleton, a distance field for the skin, and skin weights.

It is not a scan of anybody. This is a right hand; mirror y for the left.
Frame: x out of the palm, y to the thumb side, z to the fingertips, the wrist at the origin. Millimetres.
assets/js/handover/shapes.js repeats the skeleton, so change both together.
"""
import numpy as np

from cup import FINGERS

KNUCKLE = dict(index=(-2, 26, 91), middle=(-4, 6, 95), ring=(-3, -13.5, 89), pinky=(0, -31, 79))
LENGTH = dict(thumb=(45, 33, 25), index=(43, 25.5, 20), middle=(47, 29, 21), ring=(43.5, 27.5, 21), pinky=(34, 19.5, 18.5))
RADIUS = dict(thumb=(14.8, 12.0, 10.8, 8.5), index=(11.0, 9.7, 8.5, 7.0), middle=(11.2, 9.9, 8.7, 7.2),
              ring=(10.6, 9.3, 8.2, 6.8), pinky=(9.4, 8.1, 7.2, 6.0))
SPREAD = dict(index=.10, middle=.0, ring=-.10, pinky=-.21)
THUMB_ROOT = np.array([8., 22., 20.])


def about_x(a):
    c, s = np.cos(a), np.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def about_y(a):
    c, s = np.cos(a), np.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def about_z(a):
    c, s = np.cos(a), np.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


def thumb_frame():
    z = np.array([.42, .62, .66]) / np.linalg.norm([.42, .62, .66])
    x = np.array([.62, -.70, .20]) - z * np.dot([.62, -.70, .20], z)
    x /= np.linalg.norm(x)
    return np.column_stack([x, np.cross(z, x), z])


THUMB_FRAME = thumb_frame()

# Five joints for the thumb, four for each finger.
JOINTS = ["thumb_cmc", "thumb_abd", "thumb_twist", "thumb_mcp", "thumb_ip"]
JOINTS += [f"{f}_{k}" for f in FINGERS[1:] for k in ("mcp", "abd", "pip", "dip")]
INDEX = {name: i for i, name in enumerate(JOINTS)}
LOW = np.array([-.5, -.6, -.5, -.2, -.1] + [-.35, -.3, 0, 0] * 4)
HIGH = np.array([.9, .6, .5, .95, 1.2] + [1.5, .3, 1.75, 1.2] * 4)
REST = np.zeros(len(JOINTS))
for f in FINGERS[1:]:
    REST[[INDEX[f + "_mcp"], INDEX[f + "_pip"], INDEX[f + "_dip"]]] = .16, .20, .12
REST[[INDEX["thumb_mcp"], INDEX["thumb_ip"]]] = .12

PARTS = {f: [f"{f}_{k}" for k in (("mc", "pp", "dp") if f == "thumb" else ("pp", "mp", "dp"))] for f in FINGERS}
BONES = ["forearm", "palm"] + [b for f in FINGERS for b in PARTS[f]]
BONE = {name: i for i, name in enumerate(BONES)}


def skeleton(q):
    """World matrices of the bones. Each frame sits at the bone's first joint, with z along the bone."""
    def at(R, t):
        T = np.eye(4)
        T[:3, :3], T[:3, 3] = R, t
        return T
    T = {"palm": np.eye(4), "forearm": np.eye(4)}
    T["thumb_mc"] = at(THUMB_FRAME @ about_y(q[0]) @ about_x(q[1]) @ about_z(q[2]), THUMB_ROOT)
    T["thumb_pp"] = T["thumb_mc"] @ at(about_y(q[3]), (0, 0, LENGTH["thumb"][0]))
    T["thumb_dp"] = T["thumb_pp"] @ at(about_y(q[4]), (0, 0, LENGTH["thumb"][1]))
    for f in FINGERS[1:]:
        i = INDEX[f + "_mcp"]
        T[f + "_pp"] = at(about_x(-(SPREAD[f] + q[i + 1])) @ about_y(q[i]), KNUCKLE[f])
        T[f + "_mp"] = T[f + "_pp"] @ at(about_y(q[i + 2]), (0, 0, LENGTH[f][0]))
        T[f + "_dp"] = T[f + "_mp"] @ at(about_y(q[i + 3]), (0, 0, LENGTH[f][1]))
    return np.array([T[b] for b in BONES])


# ---- The skin, as a distance field ----

def cone(p, a, b, r1, r2):
    """A cone with round ends."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    ba, rr = b - a, r1 - r2
    l2 = ba @ ba
    a2, il2 = l2 - rr * rr, 1 / l2
    pa = p - a
    y = pa @ ba
    z = y - l2
    v = pa * l2 - y[:, None] * ba
    x2, y2, z2 = (v * v).sum(1), y * y * l2, z * z * l2
    k = np.sign(rr) * rr * rr * x2
    side = (np.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1
    start, end = np.sqrt(x2 + y2) * il2 - r1, np.sqrt(x2 + z2) * il2 - r2
    return np.where(np.sign(z) * a2 * z2 > k, end, np.where(np.sign(y) * a2 * y2 < k, start, side))


def ellipsoid(p, centre, radii, R=np.eye(3)):
    q, r = (p - np.asarray(centre, float)) @ R, np.asarray(radii, float)
    k0, k1 = np.linalg.norm(q / r, axis=1), np.linalg.norm(q / r ** 2, axis=1) + 1e-9
    return k0 * (k0 - 1) / k1


def blend(a, b, k):
    """The nearer of the two, with a soft seam."""
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * h * k / 6


def skin(p):
    """Signed distance to the skin of the hand at rest."""
    T = dict(zip(BONES, skeleton(REST)))

    def of(bone, v):
        return (T[bone] @ np.r_[v, 1])[:3]

    # The forearm: an oval that narrows at the wrist and fades out inside the palm.
    s = np.maximum(np.clip(-p[:, 2] / 150, -.2, 1.3), 0) ** 1.2
    u = np.clip((p[:, 2] + 14) / 58, 0, 1)
    u = u * u * (3 - 2 * u)
    a, b = (27.5 + 9 * s) * (1 - .42 * u), (19.0 + 11 * s) * (1 - .40 * u)
    d = (np.hypot((p[:, 0] + .5) / b, p[:, 1] / a) - 1) * np.minimum(a, b)
    d = np.maximum(np.maximum(d, p[:, 2] - 44), -p[:, 2] - 168)

    palm = cone(p, (0, 13, 6), KNUCKLE["index"], 14.2, 11.6)
    for start, finger, r1, r2 in (((-2, 4, 6), "middle", 15, 12.2), ((-2, -6, 6), "ring", 14.6, 11.6),
                                  ((0, -15, 6), "pinky", 13.4, 10.4)):
        palm = blend(palm, cone(p, start, KNUCKLE[finger], r1, r2), 15)
    palm = blend(palm, cone(p, (7, -20, 12), (8, -28, 60), 12.5, 10.2), 16)      # heel of the hand
    palm = blend(palm, cone(p, (7, 15, 12), (9, 16, 40), 14, 12), 16)
    d = blend(d, palm, 24)

    ball = cone(p, of("thumb_mc", (1.5, 0, -2)), of("thumb_mc", (0, 0, LENGTH["thumb"][0])), 15.6, 11.6)
    ball = blend(ball, ellipsoid(p, of("thumb_mc", (4.5, -1, 19)), (14.5, 14, 24), T["thumb_mc"][:3, :3]), 10)
    d = blend(d, ball, 17)
    d = blend(d, cone(p, (1, 21, 46), (-1, 25.5, 74), 10.5, 9), 18)              # web between thumb and index

    for f in FINGERS:
        first = 1 if f == "thumb" else 0
        parts, lengths, radii, whole = PARTS[f][first:], LENGTH[f][first:], RADIUS[f][first:], None
        for i, bone in enumerate(parts):
            last = i == len(parts) - 1
            piece = cone(p, of(bone, (0, 0, 0)), of(bone, (0, 0, lengths[i] - (radii[i + 1] * .35 if last else 0))), radii[i], radii[i + 1])
            mean = (radii[i] + radii[i + 1]) / 2
            pad = ellipsoid(p, of(bone, (mean * .30, 0, lengths[i] * (.56 if last else .50))),
                            (mean * .84, mean * .90, lengths[i] * .46), T[bone][:3, :3])
            piece = blend(piece, pad, 7)
            whole = piece if whole is None else blend(whole, piece, 7)
        if f != "thumb":
            whole = blend(whole, ellipsoid(p, np.array(KNUCKLE[f]) + [-3.2, 0, -1], (9.2, 8.8, 11.5)), 6)
        d = blend(d, whole, 9 if f == "thumb" else 7)
    return d


def weights(V):
    """How much each bone moves each point. Along a finger the weights blend across the joints, and the finger
    blends into the palm at its knuckle."""
    inverse, W = [np.linalg.inv(t) for t in skeleton(REST)], np.zeros((len(V), len(BONES)))

    def local(bone):
        return (np.c_[V, np.ones(len(V))] @ inverse[BONE[bone]].T)[:, :3]

    def step(x):
        x = np.clip(x, 0, 1)
        return x ** 2 * (3 - 2 * x)

    # The nearest finger.
    nearest, owner = np.full(len(V), 1e9), np.full(len(V), -1)
    for k, f in enumerate(FINGERS):
        r, long, d = RADIUS[f], LENGTH[f], np.full(len(V), 1e9)
        for i, bone in enumerate(PARTS[f]):
            root = f == "thumb" and i == 0
            p = local(bone)
            z = np.clip(p[:, 2], 14 if root else 0, long[i])
            size = (r[i] + (r[i + 1] - r[i]) * z / long[i]) * (.8 if root else 1)
            d = np.minimum(d, np.hypot(np.hypot(p[:, 0], p[:, 1]), p[:, 2] - z) - size)
        closer = d < nearest
        nearest, owner = np.where(closer, d, nearest), np.where(closer, k, owner)

    for k, f in enumerate(FINGERS):
        parts, width = PARTS[f], (18, 9, 8) if f == "thumb" else (13, 8, 7)
        a = [step((local(b)[:, 2] + width[i]) / (2 * width[i]) if i else (local(b)[:, 2] + width[0] * .5) / (1.7 * width[0]))
             for i, b in enumerate(parts)]
        own = (owner == k) * a[0] * (step((16 - nearest) / 14.) if f == "thumb" else step((9 - nearest) / 7.))
        W[:, BONE[parts[0]]] += own * (1 - a[1])
        W[:, BONE[parts[1]]] += own * a[1] * (1 - a[2])
        W[:, BONE[parts[2]]] += own * a[1] * a[2]
    rest, arm = 1 - W.sum(1), step((8 - V[:, 2]) / 26.)
    W[:, BONE["forearm"]] += rest * arm
    W[:, BONE["palm"]] += rest * (1 - arm)
    return W
