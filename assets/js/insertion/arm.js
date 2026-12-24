/* The arm's joints: where every link is for given angles, and which angles put the peg where the simulation
 * has it. Seven joints for six numbers leave one to spare, so the arm also stays near a comfortable pose. */
import { multiply, rigid, turn as rotate } from '../handover/space.js';

const REACH = .1034;                                   // from the hand's frame to the middle of the fingertips
const spin = (axis, angle) => rotate(axis[2] ? 'z' : axis[1] ? 'y' : 'x', angle * (axis[0] + axis[1] + axis[2]));

export function createArm({ links, rest, fingers }) {
  const fixed = links.map(link => rigid(link.p, link.q)), world = links.map(() => new Float32Array(16)), q = Float64Array.from(rest);
  const joints = links.map((link, i) => i).filter(i => links[i].axis && !links[i].slide), hand = links.findIndex(link => link.body === 'hand'), local = new Float32Array(16);
  const J = Array.from({ length: 6 }, () => new Float64Array(7)), A = Array.from({ length: 6 }, () => new Float64Array(7)), at = [0, 0, 0], e = new Float64Array(6), z = new Float64Array(7);

  function place(open = fingers) {
    let k = 0;
    links.forEach((link, i) => {
      const up = link.up < 0 ? null : world[link.up]; let own = fixed[i];
      if (link.axis) {
        if (link.slide) { own = local; own.set(fixed[i]); for (let r = 0; r < 3; r++) own[12 + r] += (fixed[i][r] * link.axis[0] + fixed[i][4 + r] * link.axis[1] + fixed[i][8 + r] * link.axis[2]) * open; } else own = multiply(fixed[i], spin(link.axis, q[k++]), local);
      }
      if (up) multiply(up, own, world[i]); else world[i].set(own);
    });
    const m = world[hand]; for (let r = 0; r < 3; r++) at[r] = m[12 + r] + m[8 + r] * REACH;
    return world;
  }

  /* Turns the joints until the grasp is at `p` with the axes x and z of the hand along `X` and `Z`. */
  function reach(p, X, Z, open, rounds = 3) {
    const Y = [Z[1] * X[2] - Z[2] * X[1], Z[2] * X[0] - Z[0] * X[2], Z[0] * X[1] - Z[1] * X[0]];
    for (let round = 0; round < rounds; round++) {
      place(open); const m = world[hand];
      for (let r = 0; r < 3; r++) e[r] = p[r] - at[r];
      // Half the sum of three cross products is the turn that is still missing.
      for (let r = 0; r < 3; r++) { const s = (r + 1) % 3, t = (r + 2) % 3; e[3 + r] = .5 * (m[s] * X[t] - m[t] * X[s] + m[4 + s] * Y[t] - m[4 + t] * Y[s] + m[8 + s] * Z[t] - m[8 + t] * Z[s]); }
      joints.forEach((link, k) => {
        const w = world[link], a = links[link].axis, x = [0, 1, 2].map(r => w[r] * a[0] + w[4 + r] * a[1] + w[8 + r] * a[2]), d = [at[0] - w[12], at[1] - w[13], at[2] - w[14]];
        for (let r = 0; r < 3; r++) { const s = (r + 1) % 3, t = (r + 2) % 3; J[r][k] = x[s] * d[t] - x[t] * d[s]; J[3 + r][k] = x[r]; }
        z[k] = .25 * (rest[k] - q[k]);
      });
      // dq = J+ (e - J z) + z, by elimination on a six by six matrix.
      for (let i = 0; i < 6; i++) { let right = e[i]; for (let k = 0; k < 7; k++) right -= J[i][k] * z[k]; for (let j = 0; j < 6; j++) { let s = i === j ? 1e-6 : 0; for (let k = 0; k < 7; k++) s += J[i][k] * J[j][k]; A[i][j] = s; } A[i][6] = right; }
      for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) { const f = A[j][i] / A[i][i]; for (let k = i; k < 7; k++) A[j][k] -= f * A[i][k]; }
      for (let i = 5; i >= 0; i--) { let s = A[i][6]; for (let k = i + 1; k < 6; k++) s -= A[i][k] * A[k][6]; A[i][6] = s / A[i][i]; }
      joints.forEach((link, k) => { let s = z[k]; for (let i = 0; i < 6; i++) s += J[i][k] * A[i][6]; const [lo, hi] = links[link].range; q[k] = Math.min(hi, Math.max(lo, q[k] + Math.max(-.2, Math.min(.2, s)))); });
    }
    place(open); return Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]);
  }
  return { q, world, hand, at, place, reach, body: name => links.findIndex(link => link.body === name) };
}
