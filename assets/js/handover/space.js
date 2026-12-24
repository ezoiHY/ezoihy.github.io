/* Vectors and rigid motions for the handover.
 * Matrices are column-major 4×4, as WebGL wants them. Quaternions are w, x, y, z. */

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = a => Math.hypot(a[0], a[1], a[2]);
export const unit = a => { const l = length(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));

/* From 0 to 1. `ease` also starts and stops without any acceleration, the way a hand moves. */
export const smooth = u => { const x = clamp(u); return x * x * (3 - 2 * x); };
export const ease = u => { const x = clamp(u); return x * x * x * (10 - 15 * x + 6 * x * x); };

export function rigid(p, q) {
  const [w, x, y, z] = q;
  return new Float32Array([
    1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y), 0,
    2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x), 0,
    2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y), 0,
    p[0], p[1], p[2], 1,
  ]);
}

export function multiply(a, b, out = new Float32Array(16)) {
  for (let c = 0; c < 16; c += 4) {
    for (let r = 0; r < 4; r++) out[c + r] = a[r] * b[c] + a[4 + r] * b[c + 1] + a[8 + r] * b[c + 2] + a[12 + r] * b[c + 3];
  }
  return out;
}
export const chain = (...all) => all.reduce((a, b) => multiply(a, b));
export const apply = (m, p) => [0, 1, 2].map(r => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);

/* Only for rotations and mirrored rotations with a translation. */
export function inverse(a) {
  const m = new Float32Array(16);
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) m[c * 4 + r] = a[r * 4 + c];
  for (let r = 0; r < 3; r++) m[12 + r] = -(a[r * 4] * a[12] + a[r * 4 + 1] * a[13] + a[r * 4 + 2] * a[14]);
  m[15] = 1;
  return m;
}

export const frame = (x, y, z, p = [0, 0, 0]) => new Float32Array([...x, 0, ...y, 0, ...z, 0, ...p, 1]);
/* The shortest turn that takes direction a to b, but never further than `most`. */
export function swing(a, b, most = Math.PI) {
  const axis = unit(cross(a, b)), angle = Math.min(Math.acos(clamp(dot(a, b), -1, 1)), most), s = Math.sin(angle / 2);
  return rigid([0, 0, 0], [Math.cos(angle / 2), axis[0] * s, axis[1] * s, axis[2] * s]);
}
export const shift = (x, y, z) => frame([1, 0, 0], [0, 1, 0], [0, 0, 1], [x, y, z]);
export function turn(axis, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  if (axis === 'x') return frame([1, 0, 0], [0, c, s], [0, -s, c]);
  if (axis === 'y') return frame([c, 0, -s], [0, 1, 0], [s, 0, c]);
  return frame([c, s, 0], [-s, c, 0], [0, 0, 1]);
}
