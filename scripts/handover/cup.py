"""The cup, and the few pieces of geometry that every step shares.

World frame: z up, the base of the cup at the origin, the camera looking along +y, the robot coming from +x.
Metres and kilograms.
"""
import os
from pathlib import Path

import mujoco
import numpy as np

HERE = Path(__file__).resolve().parent
BUILD = Path(os.environ.get("HANDOVER_BUILD", HERE / "build"))

# Height, radius at the top and at the base, and mass with the drink in it.
CUP = dict(h=.116, rt=.0450, rb=.0345, m=.30)
SLOPE = np.arctan((CUP["rt"] - CUP["rb"]) / CUP["h"])
FINGERS = ["thumb", "index", "middle", "ring", "pinky"]


def cup_radius(z):
    return CUP["rb"] + (CUP["rt"] - CUP["rb"]) * np.clip(z / CUP["h"], -.2, 1.2)


def cup_distance(p):
    """Signed distance to the side wall. Exact enough near the wall, which is where it matters."""
    p = np.atleast_2d(p)
    d = (np.hypot(p[:, 0], p[:, 1]) - cup_radius(p[:, 2])) * np.cos(SLOPE)
    beyond = np.maximum(p[:, 2] - CUP["h"], -p[:, 2])
    return np.where(beyond > 0, np.hypot(np.maximum(d, 0), beyond), d)


def cup_normal(p):
    a = np.arctan2(p[1], p[0])
    return np.array([np.cos(a) * np.cos(SLOPE), np.sin(a) * np.cos(SLOPE), -np.sin(SLOPE)])


def cup_points(n=64):
    """The two circles whose convex hull is the cup."""
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    return np.array([(r * np.cos(t), r * np.sin(t), z) for z, r in ((0, CUP["rb"]), (CUP["h"], CUP["rt"])) for t in a])


def turn(axis, angle):
    """Rotation matrix about any axis."""
    x, y, z = np.asarray(axis, float) / np.linalg.norm(axis)
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(angle) * k + (1 - np.cos(angle)) * k @ k


def quaternion(R):
    q = np.zeros(4)
    mujoco.mju_mat2Quat(q, np.asarray(R, float).ravel())
    return q


def matrix(q):
    R = np.zeros(9)
    mujoco.mju_quat2Mat(R, q)
    return R.reshape(3, 3)


def smooth(u):
    """From 0 to 1, starting and stopping without any acceleration."""
    u = np.clip(u, 0, 1)
    return u * u * u * (10 - 15 * u + 6 * u * u)
