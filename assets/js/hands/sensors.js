/* The two sensors that read the hand, turned and moulded here: a wristband with eight cases on a flexible strap, and a
 * small camera that hangs from a rod. Metres. The band lies round the z axis of a person's forearm, the camera looks
 * along its own. Material numbers are those of the robot's shader. */
import { clamp, cross, unit } from '../handover/space.js';

const TAU = Math.PI * 2, WRIST = { x: -.00034, reach: [.02641, -.00400, -.00084] }, SHELL = 0, JOINT = 1, METAL = 2, STRAP = 4, GLASS = 5;
export const SENSORS = 8;

/* A point on the skin of the wrist and the way out from it. `reach` says how far the tangent is from the middle in each
 * direction, so a strap that follows it never bends inwards. scripts/hands/gestures.py measures it on the person's arm. */
function skin(angle) {
  const [r, two, four] = WRIST.reach, c = Math.cos(angle), s = Math.sin(angle), away = r + two * Math.cos(2 * angle) + four * Math.cos(4 * angle), along = -2 * two * Math.sin(2 * angle) - 4 * four * Math.sin(4 * angle);
  return { p: [WRIST.x + away * c - along * s, away * s + along * c, 0], out: [c, s, 0] };
}
/* Where each sensor sits, at even distances round the wrist and starting on the palm's side. */
export const SEATS = (() => {
  const steps = 720, at = [0];
  for (let i = 1; i <= steps; i++) { const a = skin((i - 1) / steps * TAU).p, b = skin(i / steps * TAU).p; at.push(at[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  return Array.from({ length: SENSORS }, (_, k) => skin(at.findIndex(v => v >= at[steps] * (k + .5) / SENSORS) / steps * TAU));
})();

function workshop() {
  const position = [], normal = [], material = [], index = [];
  const put = (p, n, m) => { position.push(...p); normal.push(...n); material.push(m); };
  /* Joins rows of points to a surface, `n` in each. */
  const weave = (first, rows, n, closed) => { for (let j = 0; j < rows - 1; j++) for (let i = 0; i < (closed ? n : n - 1); i++) { const a = first + j * n + i, b = first + j * n + (i + 1) % n; index.push(a, a + n, b + n, a, b + n, b); } };
  /* A block with rounded edges, `half` its size along each of its axes. */
  function block(p, axes, half, r, m) {
    const angles = [1, .62, .3, 0].map(k => Math.tan(k * Math.PI / 4) * r), world = v => [0, 1, 2].map(i => axes[0][i] * v[0] + axes[1][i] * v[1] + axes[2][i] * v[2]);
    for (let k = 0; k < 3; k++) for (const side of [-1, 1]) {
      const u = (k + 1) % 3, v = (k + 2) % 3, row = i => [...angles.map(t => r - half[i] - t), ...angles.toReversed().map(t => half[i] - r + t)], U = row(u), V = row(v), first = position.length / 3;
      for (const a of U) for (const b of V) {
        const q = [0, 0, 0]; q[k] = side * half[k]; q[u] = a; q[v] = b;
        const inner = q.map((x, i) => clamp(x, r - half[i], half[i] - r)), d = unit(q.map((x, i) => x - inner[i]));
        put(world(inner.map((x, i) => x + d[i] * r)).map((x, i) => x + p[i]), world(d), m);
      }
      weave(first, U.length, V.length, false);
    }
  }
  /* Turned round the z axis. A row is how far out, how high, and the way it faces: out and up. */
  function turned(rows, m, turns = 48) {
    const first = position.length / 3;
    for (const [r, z, nr, nz] of rows) for (let i = 0; i < turns; i++) { const a = i / turns * TAU, c = Math.cos(a), s = Math.sin(a), l = Math.hypot(nr, nz); put([r * c, r * s, z], [nr / l * c, nr / l * s, nz / l], m); }
    weave(first, rows.length, turns, true);
  }
  return { put, weave, block, turned, get count() { return position.length / 3; }, done: () => ({ position: new Float32Array(position), normal: new Float32Array(normal), material: new Float32Array(material), index: new Uint16Array(index) }) };
}

export function bandShape() {
  const make = workshop();
  // The strap: a flat rounded profile swept round the wrist. Each row is how far out, how high, and the way it faces.
  const profile = [], tall = .0082, thin = 0, thick = .0024, r = .0011;
  for (const [x, z, from] of [[thick - r, tall - r, 0], [thin + r, tall - r, 1], [thin + r, r - tall, 2], [thick - r, r - tall, 3]]) {
    for (let i = 0; i <= 4; i++) { const a = (from + i / 4) * Math.PI / 2; profile.push([x + Math.cos(a) * r, z + Math.sin(a) * r, Math.cos(a), Math.sin(a)]); }
  }
  const turns = 72;
  for (let j = 0; j <= turns; j++) { const { p, out } = skin(j / turns * TAU); for (const [x, z, nx, nz] of profile) make.put([p[0] + out[0] * x, p[1] + out[1] * x, z], [out[0] * nx, out[1] * nx, nz], STRAP); }
  make.weave(0, turns + 1, profile.length, true);
  for (const { p, out } of SEATS) {
    const axes = [cross([0, 0, 1], out), out, [0, 0, 1]], up = away => p.map((v, i) => v + out[i] * away);
    make.block(up(.0031), axes, [.0078, .0031, .0122], .0026, SHELL); make.block(up(.0062), axes, [.0008, .0005, .0040], .0004, METAL);
  }
  return make.done();
}

/* A body with a lens on its front, which is at zero. */
export function cameraShape() {
  const make = workshop(), axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], arc = (r, z, k, from, to, n = 5) => Array.from({ length: n + 1 }, (_, i) => { const a = (from + (to - from) * i / n) * Math.PI / 2, c = Math.cos(a), s = Math.sin(a); return [r + c * k, z + s * k, c, s]; });
  make.block([0, 0, -.0130], axes, [.0230, .0230, .0130], .0068, SHELL);
  make.turned([[.0180, -.0004, 1, 0], [.0180, .0010, 1, 0], ...arc(.0174, .0010, .0006, 0, 1), [.0150, .0016, 0, 1]], METAL);
  make.turned([[.0162, .0010, 1, 0], ...arc(.0152, .0084, .0010, 0, 1), ...arc(.0146, .0084, .0010, 1, 2), [.0134, .0066, -.6, .8], [.0118, .0058, -.4, .9]], JOINT);
  // The front of the lens is a dome that ends about level with the rim.
  make.turned(Array.from({ length: 11 }, (_, i) => { const a = .72 * (1 - i / 10), R = .0119 / Math.sin(.72); return [R * Math.sin(a), .0056 + R * (Math.cos(a) - Math.cos(.72)), Math.sin(a), Math.cos(a)]; }), GLASS);
  return make.done();
}
/* What it hangs from: a ball on its back edge and a rod that goes up and out of the picture. */
export function rodShape() {
  const make = workshop(), k = .0056; make.turned(Array.from({ length: 13 }, (_, i) => { const a = (i / 12 - .5) * Math.PI; return [k * Math.cos(a), k * Math.sin(a), Math.cos(a), Math.sin(a)]; }), JOINT, 32);
  make.turned([[.0022, .003, 1, 0], [.0022, .34, 1, 0]], METAL, 24); return make.done();
}
