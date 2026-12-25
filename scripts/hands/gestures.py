"""Solves what the person's thumb does in each gesture on the Research page, so that skin rests on skin and nothing runs
through anything: which finger it lies on, how it meets the index finger in a pinch, and where it goes when the pointer
bends it. It also measures the wrist for the strap of the wristband.

Prints the numbers for assets/js/hands/poses.js and assets/js/hands/sensors.js. Needs numpy and scipy:
  uv run --no-project --with numpy --with scipy python scripts/hands/gestures.py
"""
import sys
from pathlib import Path

import numpy as np
from scipy.optimize import least_squares

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "handover"))
from person import BONE, FINGER_OF, FINGERS, LENGTH, OUTLINE, PART_OF, PARTS, RADIUS, centres, pad, skeleton, skin

# The same as in poses.js: a straight finger, a folded one, one that the pointer bends, and the fan of the four.
UP, DOWN, CURL, FAN = (.02, 1, .08, .05), (1.48, .15, 1.84, 1.08), (1.02, .3, 1.42, .78), (.16, .03, -.06, -.20)
PALM = np.array([[-1.5, y, z] for y in (-26, -13, 0, 13, 24) for z in (16, 30, 44, 58, 72, 84)], float)      # its spheres have 12 mm
TIP = np.flatnonzero((FINGER_OF == 0) & (PART_OF == 2))


def gesture(fingers, thumb):
    """Joint angles. A finger is given by how straight it is, or by its own four angles."""
    q = np.zeros(21)
    q[:5] = thumb
    for i, f in enumerate(fingers):
        k = 5 + 4 * i
        q[k:k + 4] = f if isinstance(f, tuple) else (UP[0], FAN[i] * f, UP[2], UP[3]) if f else (DOWN[0], FAN[i] * DOWN[1], DOWN[2], DOWN[3])
    return q


def apart(c, i, j):
    """Between some spheres and others, from skin to skin. Below zero they run through each other."""
    return np.linalg.norm(c[i][:, None] - c[j][None], axis=2) - RADIUS[i][:, None] - RADIUS[j][None]


def gaps(c, a, b):
    """Between finger a, from its second bone on, and finger b."""
    return apart(c, np.flatnonzero((FINGER_OF == a) & (PART_OF > 0)), np.flatnonzero(FINGER_OF == b))


def from_palm(c):
    i = np.flatnonzero((FINGER_OF == 0) & (PART_OF > 0))
    return np.linalg.norm(c[i][:, None] - PALM[None], axis=2) - RADIUS[i][:, None] - 12


# Where the soft side of the thumb should be, and the way out of the skin there.
def back(f, part, s):
    def place(T):
        m = T[BONE[PARTS[f][part]]]
        return (m @ [-OUTLINE[f](part + s)[1], 0, s * LENGTH[f][part], 1])[:3], -m[:3, 0]
    return place


def between(a, b):
    def place(T):
        (p, n), (q, m) = a(T), b(T)
        return (p + q) / 2, (n + m) / np.linalg.norm(n + m)
    return place


def palm(y, z):
    low, high = 0., 40.
    for _ in range(24):
        middle = (low + high) / 2
        low, high = (middle, high) if skin([[middle, y, z]])[0] < 0 else (low, middle)
    return lambda T: (np.array([low, y, z]), np.array([1., 0, 0]))


def solve(name, fingers, target, on, start, meets=None, near=.35, facing=3., clear=()):
    """`on`: the fingers that the end of the thumb touches. `meets`: the finger that comes to meet it, and moves as well.
    `clear`: other ways the fingers may stand meanwhile, which the thumb has to keep clear of too."""
    first, k = gesture(fingers, start), 5 + 4 * (meets or 0)

    def full(v):
        q = first.copy()
        q[:5] = v[:5]
        if meets is not None:
            q[k:k + 4] = v[5:]
        return q

    def errors(v):
        T = skeleton(full(v))
        c, (p, look), (place, out) = centres(T), pad(T, "thumb"), target(T)
        e = [*((p - place) * near), *((look + out) * facing)]
        for f in on:
            e.append((apart(c, TIP, np.flatnonzero((FINGER_OF == f) & (PART_OF >= (1 if meets is None else 2)))).min() + .5) * 3)
        e += [min(gaps(c, 0, f).min() + .7, 0) * 4 for f in range(1, 5)] + [min(from_palm(c).min(), 0) * 2]
        e += list((v[:5] - start) * (4, 5, 6, 8, 7))                           # a relaxed thumb stays near where it starts
        for others in clear:
            c = centres(skeleton(gesture(others, v[:5])))
            e += [min(gaps(c, 0, f).min(), 0) * 4 for f in range(1, 5)]
        if meets is not None:
            e += [*((v[5:] - first[k:k + 4]) * 8)] + [min(gaps(c, meets + 1, f).min() + .4, 0) * 3 for f in range(1, 5) if f != meets + 1]
        return np.array(e)

    low, high = [-.55, -.55, -.85, -.05, -.05], [1.25, .55, .5, .95, 1.15]
    if meets is not None:
        low, high = low + [0, -.35, .1, 0], high + [1.45, .35, 1.7, 1.1]
    v = least_squares(errors, np.r_[start, first[k:k + 4]] if meets is not None else start, bounds=(low, high), x_scale="jac", max_nfev=400).x
    T = skeleton(full(v))
    c, (p, look), (place, out) = centres(T), pad(T, "thumb"), target(T)
    print(f"{name:7} {np.linalg.norm(p - place):4.1f} mm from its place, facing it {-look @ out:.2f}; to the skin of", ", ".join(f"{FINGERS[f]} {gaps(c, 0, f).min():+.1f}" for f in range(1, 5)), f"and the palm {from_palm(c).min():+.1f} mm")
    print("        thumb", np.round(v[:5], 3).tolist(), *([FINGERS[meets + 1], np.round(v[5:], 3).tolist()] if meets is not None else []))
    return v[:5]


def strap(at, half=8.2, points=720):
    """The tightest band round the forearm at this height that never bends inwards: how far its tangents are from the middle, for
    each direction, as a few cosines. A left hand, as on the page."""
    a = np.linspace(0, 2 * np.pi, points, endpoint=False)
    way, rings = np.column_stack([np.cos(a), np.sin(a)]), []
    for z in np.linspace(at - half, at + half, 7):
        low, high = np.zeros(points), np.full(points, 60.)
        for _ in range(26):
            r = (low + high) / 2
            inside = skin(np.column_stack([way * r[:, None], np.full(points, z)])) < 0
            low, high = np.where(inside, r, low), np.where(inside, high, r)
        rings.append(way * low[:, None] * (1, -1))
    p = np.vstack(rings)
    x = 2 * np.mean((way @ p.T).max(1) * way[:, 0])                            # it sits a little towards the back of the hand
    p = p - [x, 0]
    H, B, bends = (way @ p.T).max(1), np.column_stack([np.ones(points), np.cos(2 * a), np.cos(4 * a)]), np.column_stack([np.ones(points), -3 * np.cos(2 * a), -15 * np.cos(4 * a)])
    v = least_squares(lambda v: np.r_[B @ v - H, 14 * np.minimum(B @ v - H + .04, 0), 3 * np.minimum(bends @ v - 9, 0)], np.linalg.lstsq(B, H, rcond=None)[0]).x
    off = ((B @ v)[None] - p @ way.T).min(1)
    print(f"strap   at {at} mm: middle {x:.2f}, {v[0]:.2f} {v[1]:+.2f} cos 2a {v[2]:+.2f} cos 4a; it stands off the skin by {off.min():.2f} to {off.max():.2f} mm, {off.mean():.2f} on average")


if __name__ == "__main__":
    solve("one", (.2, 0, 0, 0), back("middle", 1, .45), [2], (.62, 0, -.45, .30, .55))
    solve("two", (1, 1.6, 0, 0), back("ring", 1, .45), [3], (.80, 0, -.45, .35, .50))
    solve("fist", (0, 0, 0, 0), between(back("index", 1, .6), back("middle", 1, .5)), [1, 2], (.55, 0, -.45, .30, .55))
    solve("pinch", ((.80, .02, .95, .38), (.20, .05, .22, .12), (.12, -.05, .16, .10), (.05, -.16, .12, .08)), lambda T: pad(T, "index", .5), [1], (.45, 0, -.35, .14, .28), meets=0, near=1.2, facing=4.)
    # The pointer bends the thumb of an open hand, and maybe the other fingers as well.
    bent = [(CURL[0], CURL[1] * f, CURL[2], CURL[3]) for f in FAN]
    thumb = solve("folded", (1, 1, 1, 1), palm(4, 64), [], (.40, .22, -.75, .90, 1.10), near=1., facing=7., clear=[bent])
    c = centres(skeleton(gesture(bent, thumb)))
    print("        with the others bent:", ", ".join(f"{FINGERS[f]} {gaps(c, 0, f).min():+.1f}" for f in range(1, 5)), "mm")
    strap(-39)
