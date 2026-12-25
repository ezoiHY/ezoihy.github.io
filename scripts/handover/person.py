"""An adult hand built from anatomical proportions: a skeleton, a distance field for the skin with its lines and nails,
and how much each bone moves each point.

It is not a scan of anybody. This is a right hand; mirror y for the left.
Frame: x out of the palm, y to the thumb side, z to the fingertips, the wrist at the origin. Millimetres.
assets/js/handover/shapes.js repeats the skeleton, so change both together.
"""
import numpy as np
import scipy.sparse as sparse
from scipy.interpolate import PchipInterpolator
from scipy.spatial import cKDTree

from cup import FINGERS

# ---- The skeleton ----

KNUCKLE = dict(index=(-1, 26.5, 88), middle=(-3, 6, 88.5), ring=(-2.5, -13.5, 82.5), pinky=(.5, -30.5, 73.5))
# From joint to joint, and from the last joint to the end of the skin.
LENGTH = dict(thumb=(45, 32.5, 30.5), index=(42.5, 25.5, 24.5), middle=(47, 29.5, 25.5), ring=(43.5, 28, 25.5), pinky=(34, 20, 22.5))
SPREAD = dict(index=.10, middle=0, ring=-.10, pinky=-.21)
# Fingers are not quite straight, and each of them looks a little towards the middle of the palm.
LEAN = dict(index=(.025, .035), middle=(0, .012), ring=(-.02, -.03), pinky=(-.04, -.075))
ROLL = dict(index=-.07, middle=0, ring=.09, pinky=.20)
# How far a knuckle comes out when it is bent to a right angle.
KNOB = dict(thumb=(0, 1.2, 1.0), index=(2.4, 1.4, .7), middle=(2.6, 1.4, .7), ring=(2.4, 1.3, .7), pinky=(2.0, 1.1, .5))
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
LOW = np.array([-.5, -.6, -.85, -.2, -.1] + [-.35, -.3, 0, 0] * 4)
HIGH = np.array([.9, .6, .5, .95, 1.2] + [1.5, .3, 1.85, 1.2] * 4)
# The hand is shaped with its fingers apart and hardly bent.
REST = np.zeros(len(JOINTS))
for f, apart in zip(FINGERS[1:], (.06, .01, -.04, -.10)):
    REST[[INDEX[f + "_mcp"], INDEX[f + "_abd"], INDEX[f + "_pip"], INDEX[f + "_dip"]]] = .10, apart, .15, .08
REST[[INDEX["thumb_mcp"], INDEX["thumb_ip"]]] = .12, .08

PARTS = {f: [f"{f}_{k}" for k in (("mc", "pp", "dp") if f == "thumb" else ("pp", "mp", "dp"))] for f in FINGERS}
# Every joint also has a helper that turns half as far as the bone after it. Without it a bent finger looks like a hose.
HELPERS = {f: [f"{f}_{k}" for k in ("first", "second", "third")] for f in FINGERS}
BONES = ["forearm", "palm"] + [b for f in FINGERS for b in PARTS[f]] + ["wrist"] + [b for f in FINGERS for b in HELPERS[f]]
BONE = {name: i for i, name in enumerate(BONES)}


def at(R, t=(0, 0, 0)):
    T = np.eye(4)
    T[:3, :3], T[:3, 3] = R, t
    return T


def skeleton(q):
    """World matrices of the bones. Each frame sits at the bone's first joint, with z along the bone."""
    T = {"palm": np.eye(4), "forearm": np.eye(4), "wrist": np.eye(4)}

    def knob(f, k, angle):
        return at(np.eye(3), (-KNOB[f][k] * min(2 * np.sin(angle / 2) ** 2, 1.4), 0, 0))
    for f in FINGERS:
        L, i = LENGTH[f], INDEX[f + ("_cmc" if f == "thumb" else "_mcp")]
        if f == "thumb":
            def root(k):
                return at(THUMB_FRAME @ about_y(q[0] * k) @ about_x(q[1] * k) @ about_z(q[2] * k), THUMB_ROOT)
            lean = (0, 0)
            bends = 0, q[3], q[4]
        else:
            def root(k):
                return at(about_x(-(SPREAD[f] + q[i + 1] * k)) @ about_z(ROLL[f]) @ about_y(q[i] * k), KNUCKLE[f])
            lean, bends = LEAN[f], (q[i], q[i + 2], q[i + 3])
        a, b, c = PARTS[f]
        T[a], T[HELPERS[f][0]] = root(1), root(.5) @ knob(f, 0, bends[0])
        for before, bone, k in ((a, b, 1), (b, c, 2)):
            T[bone] = T[before] @ at(about_y(bends[k]) @ about_x(lean[k - 1]), (0, 0, L[k - 1]))
            T[HELPERS[f][k]] = T[before] @ at(about_y(bends[k] / 2) @ about_x(lean[k - 1]), (0, 0, L[k - 1])) @ knob(f, k, bends[k])
    return np.array([T[b] for b in BONES])


AT_REST = dict(zip(BONES, skeleton(REST)))

# ---- Outlines ----


def step(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def bump(v, s):
    return np.exp(-(v / s) ** 2)


# Half the width of a finger, and how far the skin is from the bone's axis on the back and on the palm's side. The first
# number counts joints: 0 the knuckle, 1 and 2 the joints, 3 the fingertip.
FINGER = np.array([
    [-.70, 7.0, 4.8, 7.0], [-.35, 9.2, 8.0, 9.0], [.00, 11.0, 10.9, 11.0], [.30, 10.8, 9.7, 11.0], [.55, 10.3, 8.75, 10.9],
    [.80, 9.95, 8.5, 9.9], [1.00, 10.1, 8.95, 8.9], [1.25, 9.6, 8.0, 9.5], [1.50, 9.15, 7.3, 9.6], [1.80, 8.8, 6.95, 8.6],
    [2.00, 8.8, 6.9, 7.8], [2.25, 8.55, 6.25, 8.6], [2.50, 8.15, 5.75, 9.0], [2.75, 7.75, 5.35, 8.6], [3.10, 7.4, 5.1, 8.0],
])
THUMB = np.array([
    [.00, 13.5, 11.5, 13.0], [.45, 13.0, 11.0, 13.5], [.75, 11.8, 11.2, 12.2], [1.00, 11.3, 11.6, 11.2], [1.35, 10.3, 9.6, 10.8], [1.65, 10.2, 9.2, 10.2],
    [2.00, 11.2, 9.6, 9.3], [2.25, 11.2, 8.1, 10.2], [2.50, 10.9, 7.0, 10.8], [2.75, 10.4, 6.3, 10.2], [3.10, 10.0, 6.0, 9.6],
])
SIZE = dict(thumb=.94, index=.945, middle=.965, ring=.915, pinky=.80)
CAP = dict(thumb=12.0, index=9.8, middle=10.0, ring=9.7, pinky=8.7)        # how much of the fingertip is rounded off
NAIL = dict(thumb=16.0, index=12.6, middle=13.2, ring=12.6, pinky=10.6)    # how long the nail is
OUTLINE = {f: PchipInterpolator((THUMB if f == "thumb" else FINGER)[:, 0], (THUMB if f == "thumb" else FINGER)[:, 1:] * SIZE[f]) for f in FINGERS}
# The palm and the forearm in one piece: an outline seen from the front, and a height on either side of it.
BODY = np.array([
    # z    little  thumb  back  front
    [-170, -38.5, 38.5, 31.0, 31.5], [-120, -36.0, 36.0, 28.0, 28.0], [-80, -32.5, 32.5, 24.6, 24.2], [-50, -29.8, 29.8, 21.6, 21.0],
    [-27, -28.6, 28.4, 19.8, 19.2], [-10, -28.4, 27.9, 19.3, 18.2], [4, -29.6, 27.6, 19.0, 16.4], [18, -33.0, 27.4, 18.2, 14.2],
    [34, -37.2, 28.2, 17.0, 12.0], [50, -39.6, 30.4, 15.9, 11.0], [64, -40.4, 33.2, 15.0, 11.2], [77, -40.2, 36.2, 14.0, 12.2],
    [88, -39.2, 37.6, 11.2, 12.2], [98, -37.5, 38.0, 6.2, 11.0], [110, -36.0, 38.0, 0, 8.0],
])
BODY = PchipInterpolator(BODY[:, 0], BODY[:, 1:])
WEB = PchipInterpolator([-46, -31, -22, -13, -4, 6, 16, 27, 42], [82, 88, 95.5, 100, 103, 104.5, 104.5, 101, 93])   # where the skin between the fingers ends

# ---- The smooth hand, as a distance field ----


def along(p, f):
    """Coordinates of a finger as if it were straight: x to the palm's side, y across, z from its first joint."""
    out = None
    for i, bone in enumerate(PARTS[f]):
        T, before = AT_REST[bone], sum(LENGTH[f][:i])
        q = (p - T[:3, 3]) @ T[:3, :3] + [0, 0, before]
        w = step((q[:, 2] + (0 if out is None else out[:, 2]) - 2 * before + 12) / 24)[:, None]
        out = q if out is None else out * (1 - w) + q * w
    return out


def count(s, f):
    """Turns a length along a finger into the count of joints that the outlines use."""
    L = LENGTH[f]
    return np.interp(s, np.cumsum((0, *L)), [0, 1, 2, 3]) + np.minimum(s, 0) / L[0]


def rounded(x, y, a, b, n):
    """Where a point is between the middle (0) and the edge (1) of a rounded shape, and how fast that changes."""
    X, Y = np.abs(x) / a, np.abs(y) / b
    r = (X ** n + Y ** n) ** (1 / n) + 1e-9
    return r, ((X / r) ** (n - 1) / a) ** 2 + ((Y / r) ** (n - 1) / b) ** 2


def tube(q, f, m=2.3):
    """Distance to a finger from its own coordinates."""
    s, cap = q[:, 2], CAP[f]
    wide, back, front = OUTLINE[f](np.clip(count(s, f), 0 if f == "thumb" else -.7, 3)).T
    r, change = rounded(q[:, 0], q[:, 1], np.where(q[:, 0] > 0, front, back), wide, 2.25)
    tip, root = np.maximum(s - sum(LENGTH[f]) + cap, 0) / cap, np.maximum(-6 - s, 0) / 30.
    t = np.maximum(tip, root)
    R = (r ** m + t ** m) ** (1 / m)
    slope = np.sqrt(change * (r / R) ** (2 * m - 2) + ((t / R) ** (m - 1) / np.where(tip > 0, cap, 30.)) ** 2)
    return (R - 1) / np.maximum(slope, .03)


def blend(a, b, k):
    """The nearer of the two, with a soft seam."""
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * h * k / 6


def ellipsoid(p, centre, radii, R=np.eye(3)):
    q, r = (p - np.asarray(centre, float)) @ R, np.asarray(radii, float)
    k0, k1 = np.linalg.norm(q / r, axis=1), np.linalg.norm(q / r ** 2, axis=1) + 1e-9
    return k0 * (k0 - 1) / k1


def sheet(p, a, b, c, r):
    """A flat triangle with some thickness."""
    a, b, c = (np.asarray(v, float) for v in (a, b, c))
    n = np.cross(b - a, c - a)
    n /= np.linalg.norm(n)
    inside, edge = np.ones(len(p), bool), np.full(len(p), 1e9)
    for u, v in ((a, b), (b, c), (c, a)):
        d = v - u
        inside &= (p - u) @ np.cross(n, d) >= 0
        t = np.clip((p - u) @ d / (d @ d), 0, 1)
        edge = np.minimum(edge, np.linalg.norm(p - u - t[:, None] * d, axis=1))
    return np.where(inside, np.abs((p - a) @ n), edge) - r


def body(p):
    x, y, z = p.T
    low, high, back, front = BODY(np.clip(z, -170, 110)).T
    c, h = (low + high) / 2, (high - low) / 2
    t = (y - c) / h
    back = back - step((z + 2) / 44) * (4.6 * t * t + 2.6 * np.maximum(-t, 0) ** 2)                     # the knuckles stand on an arch
    for up, a, b, wide, long in ((2.8, -24, 33, 13, 28), (1.4, -30, 60, 9, 15), (1.5, 26, 84, 9, 10), (1.1, 6, 87, 8, 9), (1.3, -14, 82, 8, 9)):
        front = front + up * bump(y - a, wide) * bump(z - b, long)                                      # the pads of the palm
    H = np.maximum((front + back) / 2, 3)
    r, change = rounded(x - (front - back) / 2, y - c, H, h, 2.25 + .35 * step((z - 5) / 40))
    d, end = (r - 1) / np.maximum(np.sqrt(change), .025), z - WEB(np.clip(y, -46, 42))
    return np.maximum(-blend(-d, -end, 7), -z - 168)


def smooth_skin(p):
    """Signed distance to the skin of the hand at rest, without its lines."""
    T, fingers = AT_REST["thumb_mc"], None
    d = blend(body(p), ellipsoid(p, (4.5, -23, 27), (14, 12.5, 31), about_x(.10)), 14)                  # the heel on the little finger's side
    for f in FINGERS[1:]:
        t = tube(along(p, f), f)
        fingers = t if fingers is None else blend(fingers, t, 1.5)
    d = blend(d, fingers, 9)
    ball = blend(ellipsoid(p, (T @ [5, -1.5, 17, 1])[:3], (15, 14.5, 29), T[:3, :3]), ellipsoid(p, (12, 11, 23), (13.5, 13.5, 23), about_x(-.25)), 14)
    d = blend(d, blend(tube(along(p, "thumb"), "thumb"), ball, 15), 14)
    d = blend(d, sheet(p, (0, 22, 34), (1.5, 27, 80), AT_REST["thumb_pp"][:3, 3] + [-2, -3, -5], 5.6), 13)   # skin and muscle between thumb and palm
    return blend(d, ellipsoid(p, (-9.8, -18, -18), (10, 9.6, 13)), 14)                                  # the end of the ulna


# ---- Lines, wrinkles and nails: small heights on top of the smooth hand ----
# Two of them for each point. The first is wide enough for the mesh: tendons, knuckles, the dips around a fold. The second is
# too fine for it and goes into a picture, `person_mesh.py` says how: the folds themselves, wrinkles, and the edge of a nail.


def fold(g, deep, sharp, soft=0., wide=2.6):
    """A fine line in a shallow dip."""
    return np.stack([-soft * bump(g, wide), -deep * bump(g, sharp)])


def finger_relief(q, f):
    """How much higher or lower the skin of a finger is than the smooth finger, and where its nail is."""
    L, k, (x, y, s) = LENGTH[f], SIZE[f], q.T
    v = y / OUTLINE[f](np.clip(count(s, f), 0, 3))[:, 0]
    front, back, side, r = step((x + 1.5) / 5.), step((-x - .5) / 4.), step((1.02 - np.abs(v)) / .5), v * v
    # No fold is quite straight.
    wave, folds = .35 * np.sin(v * 2.6 + len(f)) + .18 * np.sin(v * 6.1 + 2 * len(f)), front * (.35 + .65 * side)
    if f == "thumb":
        one, two = L[0], L[0] + L[1]
        h = folds * (fold(s - two - 1.0 + 1.2 * r + wave, .26, .60, .42, 3.0) + side * fold(s - two - 3.4 + wave, .10, .55))
        h += folds * (fold(s - one - 3.5 - r + wave, .24, .65, .40, 3.6) + side * fold(s - one + 1.2 - 1.6 * r - wave, .14, .60))
        knuckles = [(two, (-3.6, -1.7, .2, 2.0), (.13, .22, .26, .13))]
    else:
        web, one, two = .47 * L[0], L[0], L[0] + L[1]
        h = folds * (fold(s - web - 1.6 * r + wave, .30, .65, .55, 3.2) + side * fold(s - web - 3.3 - r - wave, .13, .55))
        h += folds * (fold(s - one + 1.4 + 1.1 * r + wave, .27, .55, .50, 3.4) + side * fold(s - one - 1.5 - .8 * r + wave * .6, .20, .55))
        h += folds * fold(s - two + .4 + r + wave, .26, .55, .42, 2.8)
        knuckles = [(one, (-5.0, -3.1, -1.3, .5, 2.3, 4.0), (.07, .16, .25, .25, .16, .07)), (two, (-1.9, -.5, .9), (.09, .17, .11))]
    for joint, places, deep in knuckles:
        for i, (place, d) in enumerate(zip(places, deep)):
            h[1] -= d * bump(s - joint - place * (k + .3 * r) - .21 * np.sin(v * 3.1 + i * 2.1), .46) * back * step((.80 - np.abs(v)) / .45)
        h[0] += back * .22 * bump(s - joint, 4.5) * step((.9 - np.abs(v)) / .4)
    # The nail lies a little lower than the skin that holds it. Its outline is rounder at the root than at the free edge.
    wide, long, end = OUTLINE[f](2.5)[0] * (.80 if f == "thumb" else .77), NAIL[f], sum(L) - .9
    u = s - end + long / 2
    corner = np.where(u < 0, wide * .72, wide * .42)
    a, b = np.abs(y) * (1 + .10 * np.clip(.5 - u / long, 0, 1)) - wide + corner, np.abs(u) - long / 2 + corner
    e = np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - corner
    top = step(-x / 2.)
    h[1] += top * (-.18 * step(-e / .5) - .42 * bump(e, .42) + step((.52 - u / long) / .06) * .26 * bump(e - 1.3, .95))
    return h, top * step((.35 - e) / .5)


def curve(*points):
    """A smooth line through points (y, z) of the palm, and how far along it each of its own points is."""
    P = np.array(points, float)
    u = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]
    g = np.linspace(0, u[-1], 160)
    return PchipInterpolator(u, P)(g), g / u[-1]


LINES = [
    # Round the ball of the thumb, across the palm, below the fingers, and a few faint ones: how deep, how sharp, how soft.
    (curve((33.5, 68.8), (27, 66), (17.5, 58), (9, 46), (4.2, 33), (3, 20), (5.5, 6)), .36, .70, .75),
    (curve((33, 70), (25, 67), (13, 61.5), (0, 56), (-12, 49), (-22, 41), (-29, 33)), .28, .68, .55),
    (curve((-39, 58.5), (-32, 62), (-21, 65.5), (-8, 69.5), (3, 75), (10, 81.5), (14.5, 90)), .33, .68, .65),
    (curve((-10, 12), (-6, 30), (-4, 46), (-2, 60)), .10, .60, .22),
    (curve((16, 62), (10, 52), (1, 42), (-9, 34)), .08, .55, 0),
    (curve((-39, 49), (-31, 51), (-24, 51)), .10, .55, 0),
]


def palm_relief(p):
    x, y, z = p.T
    front, back, h = step((x - 1) / 5.), step((-x - 3) / 5.), np.zeros((2, len(p)))
    for (P, u), deep, sharp, soft in LINES:
        far, i = cKDTree(P).query(p[:, 1:])
        i = np.clip(i, 1, len(P) - 2)
        way, r = P[i + 1] - P[i - 1], p[:, 1:] - P[i]
        way /= np.linalg.norm(way, axis=1)[:, None]
        d = np.where(np.abs((r * way).sum(1)) < 1.5, np.abs(r[:, 0] * way[:, 1] - r[:, 1] * way[:, 0]), far)
        h += front * step(u[i] / .20) * step((1 - u[i]) / .28) * fold(d, deep, sharp, soft, 4.2)
    # The wrist folds where the hand bends.
    waves = .8 * np.sin(y * .16) + .4 * np.sin(y * .37 + 1)
    h += step((x + 4) / 7.) * step((26 - np.abs(y)) / 14) * (fold(z - 3.0 - .006 * y * y + waves, .20, .75, .30, 3.4) + fold(z + 4.6 - .004 * y * y + waves * .7, .13, .75, .15, 3))
    # Tendons under the skin of the wrist and to the knuckles, and the knuckles themselves.
    inner = front * step((8 - z) / 14) * step((z + 95) / 60)
    h[0] += inner * (.55 * bump(y - 2.5 + .02 * z, 3.6) + .40 * bump(y - 10.5 + .01 * z, 4.0) - .35 * bump(y - 6.6 + .015 * z, 2.6))
    for f, high in zip(FINGERS[1:], (1.5, 1.7, 1.4, 1.3)):
        _, a, b = KNUCKLE[f]
        start = 1.5 + .12 * a
        h[0] += back * .42 * bump(y - start - (a - start) * np.clip((z - 8) / (b - 8), 0, 1), 3.0) * step((z - 22) / 34) * step((b - 2 - z) / 16)
        h[0] += back * high * bump(y - a, 6.2) * bump(z - b + .5, 7.5)
    return h


def relief(p, d):
    """Both heights at points near the skin, and how much of a nail there is."""
    h, nail, near = np.zeros((2, len(p))), np.zeros(len(p)), np.abs(d) < 4
    if near.any():
        P = p[near]
        out, on = palm_relief(P), np.zeros(len(P))
        for f in FINGERS:
            q = along(P, f)
            own = step((3.2 - tube(q, f)) / 2.2) * step((q[:, 2] - (LENGTH[f][0] * .62 if f == "thumb" else 8)) / 9)
            k = own > 0
            if k.any():
                g, n = finger_relief(q[k], f)
                out[:, k] += (g - out[:, k]) * own[k]
                on[k] = np.maximum(on[k], n * own[k])
        h[:, near], nail[near] = out, on
    return h, nail


def skin(p):
    """Signed distance to the skin of the hand at rest, without what is too fine for a mesh."""
    p = np.asarray(p, float)
    d = smooth_skin(p)
    return d - relief(p, d)[0][0]


def details(p):
    """What the mesh leaves out: the height of the fine lines, how much blood shows through, and how much of a nail there is."""
    d = smooth_skin(p)
    (h, nail), red = relief(p, d), .30 * step((p[:, 0] - 6) / 8) * step((p[:, 2] - 2) / 12)
    for f in FINGERS:
        q = along(p, f)
        own, s = step((4 - tube(q, f)) / 4), q[:, 2]
        red += own * .50 * step((s - sum(LENGTH[f]) + 17) / 15)
        for joint in np.cumsum(LENGTH[f])[:2]:
            red += own * .32 * bump(s - joint, 6) * step(-q[:, 0] / 4)
    for f in FINGERS[1:]:
        red += .22 * step((-p[:, 0] - 4) / 5) * bump(np.hypot(p[:, 1] - KNUCKLE[f][1], p[:, 2] - KNUCKLE[f][2]), 9)
    return h[1], np.clip(red, 0, 1), np.clip(nail, 0, 1)


# ---- Where a point of the skin lies on the picture of its details ----


def unrolled(q, f, back):
    """A finger's own coordinates with its end laid flat, seen from the back or the front: a nail bends over the tip and
    round the sides, and should not be squeezed there."""
    s0, cap = sum(LENGTH[f]) - CAP[f], CAP[f]
    wide, deep_back, deep_front = OUTLINE[f](np.clip(count(q[:, 2], f), 0, 3)).T
    up = np.maximum(q[:, 2] - s0, 0)
    x, y, z = q[:, 0] / np.where(q[:, 0] > 0, deep_front, deep_back) * np.where(back, -1, 1), q[:, 1] / wide, up / cap
    flat = np.hypot(y, z)
    longer = np.arctan2(flat, x) / np.maximum(flat / np.sqrt(x * x + flat * flat + 1e-12), 1e-6)
    share = step((q[:, 2] - s0 + 26) / 16)
    return q[:, 1] * (1 + share * (np.minimum(longer, 3) - 1)), np.minimum(q[:, 2], s0) + up * np.minimum(longer, 3)


def chart(p, back=None):
    """The hand laid flat, seen from the front or the back, but each finger the way that finger looks. Returns the direction
    that counts as the front, or where the points lie in millimetres when it is known which of them are on the back."""
    place, front = p[:, 1:].copy(), np.tile([1., 0, 0], (len(p), 1))
    for f in FINGERS:
        q = along(p, f)
        R, tip = THUMB_FRAME if f == "thumb" else AT_REST[PARTS[f][2]][:3, :3], step((q[:, 2] - sum(LENGTH[f]) + CAP[f] + 2) / CAP[f])[:, None]
        if f == "thumb":
            w = step((q[:, 2] - 4) / 36) * step((34 - np.hypot(q[:, 0], q[:, 1])) / 18)
        else:
            w = step((q[:, 2] - sum(LENGTH[f]) + 40) / 16) * (tube(q, f) < 1.5)
        w = w[:, None]
        # The end of a finger counts as its back until the nail is well past.
        front = front * (1 - w) + w * (R[:, 0] - tip * .8 * R[:, 2])
        if back is not None:
            y, s = unrolled(q, f, back)
            way = R[1:, 2] / np.linalg.norm(R[1:, 2])
            root = THUMB_ROOT[1:] if f == "thumb" else (AT_REST[PARTS[f][2]] @ [0, 0, -sum(LENGTH[f][:2]), 1])[1:3]
            place += w * (root + s[:, None] * way + y[:, None] * np.array([way[1], -way[0]]) - place)
    return front / np.linalg.norm(front, axis=1)[:, None] if back is None else place


# ---- Which bone moves what ----


def shares(turned):
    """How far a point follows a joint, 0 to 1, as weights for the bone before it, the helper and the bone after it."""
    return np.maximum(1 - 2 * turned, 0), 1 - np.abs(2 * turned - 1), np.maximum(2 * turned - 1, 0)


def ramp(x, m):
    return step((x + m) / (2 * m))


def weights(V, F, rounds=26):
    """How much each bone moves each point of a mesh, evened out over the skin where fingers and thumb meet the palm, so
    that nothing there tears or creases."""
    W, soft = np.zeros((len(V), len(BONES))), np.zeros(len(V))
    gaps = {f: np.maximum(tube(along(V, f), f), 0) for f in FINGERS}
    nearest = np.min([gaps[f] for f in FINGERS[1:]], axis=0)
    # Where the skin between two fingers ends, so does what they share.
    apart = 8 - 6.8 * step((V[:, 2] - WEB(np.clip(V[:, 1], -46, 42)) - 1) / 8)
    for f in FINGERS:
        (x, y, s), L, k, thumb, gap = along(V, f).T, LENGTH[f], SIZE[f], f == "thumb", gaps[f]
        if thumb:
            # The ball of the thumb goes with its first bone, and less and less towards the palm.
            r = np.hypot(np.hypot(x - 3, y), s - np.clip(s, 6, sum(L)))
            near, first = 1., step((33 - r) / 22.) * step((s + 12) / 30.)
            soft = np.maximum(soft, step((V[:, 1] - 14) / 10) * step((V[:, 2] - 18) / 12) * step((L[0] + 6 - s) / 16))
        else:
            # On the back a finger begins at the knuckle, on the palm's side further out. Skin between two belongs to both.
            near, first = step((8.5 - gap) / 8.) * step(1 - (gap - nearest) / apart), ramp(s - 2 - .45 * np.clip(x, -10, 12), 14 * k + 2)
            soft = np.maximum(soft, step((L[0] * .80 - np.abs(s - 4)) / 14) * step((9 - gap) / 6))
        a = shares(first)
        b, c = shares(ramp(s - L[0] - (.15 * x if thumb else 0), (12 if thumb else 9.5) * k)), shares(ramp(s - L[0] - L[1], (9.5 if thumb else 7.5) * k))
        for bone, share in zip((HELPERS[f][0], PARTS[f][0], HELPERS[f][1], PARTS[f][1], HELPERS[f][2], PARTS[f][2]),
                               (a[1], a[2] * b[0], a[2] * b[1], a[2] * b[2] * c[0], a[2] * b[2] * c[1], a[2] * b[2] * c[2])):
            W[:, BONE[bone]] += near * share
    W /= np.maximum(W.sum(1), 1)[:, None]
    rest = 1 - W.sum(1)
    for bone, share in zip(("forearm", "wrist", "palm"), shares(ramp(V[:, 2] - 2, 17))):
        W[:, BONE[bone]] += rest * share
    e = np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
    A = sparse.csr_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(V),) * 2)
    A = ((A + A.T) > 0).astype(float)
    A = sparse.diags(1 / np.asarray(A.sum(1)).ravel()) @ A
    a_little = np.maximum(.25 * step((V[:, 2] + 20) / 10), soft)[:, None]
    for i in range(rounds):
        W = W + (a_little if i < 5 else np.where(a_little > .3, a_little, 0)) * (A @ W - W)
    return W


# ---- The fingers as spheres, for everything that has to touch or keep clear of something ----


def spheres():
    """Finger, part, bone, place in the bone's frame and radius of each sphere. Two rows of them fill a finger."""
    out = []
    for i, f in enumerate(FINGERS):
        for part, bone in enumerate(PARTS[f]):
            for s in np.linspace(.45 if f == "thumb" and part == 0 else .1, .97, 6) if part < 2 else np.linspace(.12, .62, 5):
                wide, back, front = OUTLINE[f](part + s)
                r = min((back + front) / 2, wide)
                out += [(i, part, BONE[bone], ((front - back) / 2, y * (wide - r), s * LENGTH[f][part]), r) for y in (-1, 1)]
    return [np.array(column) for column in zip(*out)]


FINGER_OF, PART_OF, BONE_OF, PLACE, RADIUS = spheres()


def centres(T):
    """Where the spheres are, for the matrices of a pose."""
    return np.einsum("nij,nj->ni", T[BONE_OF, :3, :3], PLACE) + T[BONE_OF, :3, 3]


def pad(T, f, s=.52):
    """The middle of a fingertip's soft side, and the way it looks."""
    b = T[BONE[PARTS[f][2]]]
    return (b @ [OUTLINE[f](2 + s)[2], 0, s * LENGTH[f][2], 1])[:3], b[:3, 0]
