/* A round peg held by a compliant arm, and one hole in a board. SI units, z up.
 * The policies were trained in C on scripts/insertion/peg.h. This is the same model, line by line, and
 * scripts/check_insertion.mjs holds the two together. */
const RING = 16, SUB = 100, DT = .0005, KN = 3e5, BN = 60, VS = .002, SOFT = 2e-5, HALF = Math.SQRT1_2;
const CS = Array.from({ length: RING }, (_, i) => Math.cos(2 * Math.PI * i / RING)), SN = Array.from({ length: RING }, (_, i) => Math.sin(2 * Math.PI * i / RING));
export const STEP = SUB * DT, READINGS = 19, MOVES = 5;

export function createPeg(gap = .0005) {
  return {
    r: .012, pc: .0008, L: .06,                                  // peg: radius, chamfer, from the grasp to the tip
    R: .012 + gap, hc: .0008, H: .028, mu: .2,                   // hole: radius, chamfer, depth; friction
    m: 3.2, I: .05, K: 1200, D: 223, Kr: 60, Dr: 6.2,            // the arm as felt at the grasp
    p: [0, 0, 0], v: [0, 0, 0], th: [0, 0], w: [0, 0],           // the grasp and its tilt, with their speeds
    h: [0, 0, 0], hv: [0, 0, 0],                                 // the middle of the hole's rim, which may move
    goal: [0, 0, 0], goalt: [0, 0], tp: [0, 0, 0], tt: [0, 0],   // where the arm is sent, and where it is pulled to by now
    ext: [0, 0, 0],                                              // somebody pushing
    F: [0, 0, 0], M: [0, 0],                                     // mean contact force and moment about the tip
    touching: [],                                                // where it touches: x, y, z, the force there, and 1 at the rim of the hole
  };
}

const turned = new Float64Array(9), sum = new Float64Array(5);
function turn(a, b) {
  const t = a * a + b * b, s = 1 - t / 6 + t * t / 120, c = .5 - t / 24 + t * t / 720, R = turned;
  R[0] = 1 - c * b * b; R[1] = c * a * b; R[2] = s * b; R[3] = R[1]; R[4] = 1 - c * a * a; R[5] = -s * a; R[6] = -s * b; R[7] = s * a; R[8] = 1 - c * t;
  return R;
}

/* Adds up the force on the peg and the moment about the grasp. */
function press(s, vx, vy, vz, w0, w1, qx, qy, qz, nx, ny, nz, depth, seen, rim) {
  const ux = vx + w1 * qz, uy = vy - w0 * qz, uz = vz + w0 * qy - w1 * qx, un = ux * nx + uy * ny + uz * nz;
  const d = depth / SOFT, fn = Math.max(0, KN * depth - BN * (d < 1 ? d : 1) * un);
  const sx = ux - un * nx, sy = uy - un * ny, sz = uz - un * nz, g = s.mu * fn / (Math.sqrt(sx * sx + sy * sy + sz * sz) + VS);
  const X = fn * nx - g * sx, Y = fn * ny - g * sy, Z = fn * nz - g * sz;
  sum[0] += X; sum[1] += Y; sum[2] += Z; sum[3] += qy * Z - qz * Y; sum[4] += qz * X - qx * Z;
  if (seen && fn > .05) seen.push([s.p[0] + qx, s.p[1] + qy, s.p[2] + qz, X, Y, Z, rim]);
}
function contact(s, R, seen) {
  sum.fill(0);
  const a = s.p[0] - s.h[0], b = s.p[1] - s.h[1], c = s.p[2] - s.h[2], vx = s.v[0] - s.hv[0], vy = s.v[1] - s.hv[1], vz = s.v[2] - s.hv[2], w0 = s.w[0], w1 = s.w[1];
  // The two edges of the peg's tip against the board
  for (let e = 0; e < 2; e++) {
    const rad = e ? s.r : s.r - s.pc, z0 = e ? s.pc - s.L : -s.L;
    for (let i = 0; i < RING; i++) {
      const lx = rad * CS[i], ly = rad * SN[i];
      const qx = R[0] * lx + R[1] * ly + R[2] * z0, qy = R[3] * lx + R[4] * ly + R[5] * z0, qz = R[6] * lx + R[7] * ly + R[8] * z0;
      const x = a + qx, y = b + qy, z = c + qz, rho = Math.sqrt(x * x + y * y + 1e-18), s2 = s.R - rho, s3 = (s.R + s.hc - rho + z) * HALF, sm = Math.max(z, s2, s3);
      let depth = -sm, nr, nz;
      if (sm === z) { nr = 0; nz = 1; } else if (sm === s2) { nr = -1; nz = 0; } else { nr = -HALF; nz = HALF; }
      if (z < -s.H && depth <= 0) { depth = -s.H - z; nr = 0; nz = 1; }
      if (depth > 0) press(s, vx, vy, vz, w0, w1, qx, qy, qz, nr * x / rho, nr * y / rho, nz, depth, seen, 0);
    }
  }
  // The two edges of the hole against the side and the tip of the peg
  for (let e = 0; e < 2; e++) {
    const rad = e ? s.R : s.R + s.hc, z0 = e ? -s.hc : 0;
    for (let i = 0; i < RING; i++) {
      const qx = rad * CS[i] - a, qy = rad * SN[i] - b, qz = z0 - c;
      const x = R[0] * qx + R[3] * qy + R[6] * qz, y = R[1] * qx + R[4] * qy + R[7] * qz, z = R[2] * qx + R[5] * qy + R[8] * qz + s.L, rho = Math.sqrt(x * x + y * y + 1e-18);
      const s1 = rho - s.r, s2 = -z, s3 = (rho - z - s.r + s.pc) * HALF, sm = Math.max(s1, s2, s3);
      if (sm >= 0) continue;
      let nr, nl;
      if (sm === s1) { nr = -1; nl = 0; } else if (sm === s2) { nr = 0; nl = 1; } else { nr = -HALF; nl = HALF; }
      const ax = nr * x / rho, ay = nr * y / rho;
      press(s, vx, vy, vz, w0, w1, qx, qy, qz, R[0] * ax + R[1] * ay + R[2] * nl, R[3] * ax + R[4] * ay + R[5] * nl, R[6] * ax + R[7] * ay + R[8] * nl, -sm, seen, 1);
    }
  }
}

/* One control step, 50 ms, in a hundred parts. They can be asked for a few at a time. */
export function advance(s, from = 0, end = SUB) {
  if (!from) { s.F.fill(0); s.M.fill(0); }
  for (let k = from; k < end; k++) {
    const R = turn(s.th[0], s.th[1]), near = s.p[2] - s.L * R[8] - s.h[2] < .002;
    if (near) { const last = k === end - 1; if (last) s.touching.length = 0; contact(s, R, last && s.touching); } else { sum.fill(0); s.touching.length = 0; }
    for (let i = 0; i < 3; i++) {
      s.tp[i] += (s.goal[i] - s.tp[i]) * .025; s.v[i] += DT / s.m * (s.K * (s.tp[i] - s.p[i]) - s.D * s.v[i] + sum[i] + s.ext[i]);
      s.p[i] += DT * s.v[i]; s.h[i] += DT * s.hv[i]; s.F[i] += sum[i] / SUB;
    }
    // The tip hangs at t = R (0, 0, -L). Its moment is T - t x F.
    const ax = -s.L * R[2], ay = -s.L * R[5], az = -s.L * R[8];
    s.M[0] += (sum[3] - (ay * sum[2] - az * sum[1])) / SUB; s.M[1] += (sum[4] - (az * sum[0] - ax * sum[2])) / SUB;
    for (let i = 0; i < 2; i++) { s.tt[i] += (s.goalt[i] - s.tt[i]) * .025; s.w[i] += DT / s.I * (s.Kr * (s.tt[i] - s.th[i]) - s.Dr * s.w[i] + sum[3 + i]); s.th[i] += DT * s.w[i]; }
  }
}

export function tip(s, out = [0, 0, 0]) {
  const R = turn(s.th[0], s.th[1]);
  out[0] = s.p[0] - s.L * R[2]; out[1] = s.p[1] - s.L * R[5]; out[2] = s.p[2] - s.L * R[8];
  return out;
}
const clip = (x, a) => (x < -a ? -a : x > a ? a : x), t = [0, 0, 0];

/* What the policy is told. `seen` is where the camera thinks the hole is, `noise` one number per reading.
 * Without touch, the force and the moment read zero. */
export function observe(s, seen, last, noise, touch, o) {
  tip(s, t); const n = noise;
  for (let i = 0; i < 2; i++) o[i] = clip((t[i] - seen[i]) / .005 + n[i] * .01, 3);
  o[2] = clip((t[2] - seen[2]) / .02 + n[2] * .0025, 2); o[3] = clip((t[2] - seen[2]) / .002 + n[2] * .025, 2);
  for (let i = 0; i < 2; i++) o[4 + i] = clip(s.th[i] / .05 + n[3 + i] * .04, 3);
  for (let i = 0; i < 3; i++) o[6 + i] = clip(s.v[i] / .03 + n[5 + i] * .05, 3);
  for (let i = 0; i < 3; i++) o[9 + i] = touch ? clip(s.F[i] / 5 + n[8 + i] * .04, 3) : 0;
  for (let i = 0; i < 2; i++) o[12 + i] = touch ? clip(s.M[i] / .04 + n[11 + i] * .1, 3) : 0;
  for (let i = 0; i < 5; i++) o[14 + i] = last[i];
  return o;
}
/* What it may do: pull the arm up to 2.5 mm sideways, 4 mm up or down and .04 rad over from where it is now. */
export function act(s, a) {
  for (let i = 0; i < 2; i++) { s.goal[i] = s.p[i] + .0025 * clip(a[i], 1); s.goalt[i] = s.th[i] + .04 * clip(a[3 + i], 1); }
  s.goal[2] = s.p[2] + .004 * clip(a[2], 1);
}
