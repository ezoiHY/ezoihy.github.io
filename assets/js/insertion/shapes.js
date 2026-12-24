/* What the insertion scene is made of: the arm from its packed file, and a peg, a board and a cut block, which are
 * simple enough to turn and mill here. Metres, z up. Every point carries a material and how open it is. */
import { columns, decode, portions, read } from '../handover/shapes.js';
export { portions };

export async function loadArm(url, only) {
  const { info, data } = await read(url), work = portions(), parts = [];
  for (const mesh of info.meshes) {
    if (only && !only.includes(mesh.body)) continue;
    if (work.due) await work.rest();
    parts.push({ ...decode(data, mesh), body: mesh.body, stuff: columns(data, mesh.mat, mesh.nv, 1, 'raw'), open: columns(data, mesh.ao, mesh.nv, 1, 'thin').map(v => v / 60) });
  }
  return { info, parts };
}

/* ---- A small mill ---- */
const STEEL = 4, BOARD = 5, BARE = 6, CUT = 7;
function bench() {
  const position = [], normal = [], stuff = [], open = [], index = [];
  const point = (p, n, kind, free = 1) => { const l = Math.hypot(...n) || 1; position.push(...p); normal.push(n[0] / l, n[1] / l, n[2] / l); stuff.push(kind); open.push(free); return stuff.length - 1; };
  const quad = (a, b, c, d) => index.push(a, b, c, a, c, d);
  /* A profile of [radius, height, slope of the normal outwards, and upwards, openness] turned about the z axis. */
  function lathe(rows, kind, { at = [0, 0, 0], from = 0, to = 2 * Math.PI, count = 64, inside = false } = {}) {
    for (let i = 0; i + 1 < rows.length; i++) {
      const pair = [rows[i], rows[i + 1]]; if (pair[0].end) continue;
      const start = stuff.length;
      for (let k = 0; k <= count; k++) {
        const t = from + (to - from) * k / count, c = Math.cos(t), s = Math.sin(t);
        for (const [r, z, out, up, free = 1] of pair) point([at[0] + r * c, at[1] + r * s, at[2] + z], [out * c, out * s, up], kind, free);
      }
      for (let k = 0; k < count; k++) { const a = start + 2 * k; if (inside) quad(a, a + 1, a + 3, a + 2); else quad(a, a + 2, a + 3, a + 1); }
    }
  }
  /* A flat piece from its outline, which must not turn back on itself as seen from `middle`. */
  function plate(outline, middle, n, kind, free = 1) {
    const start = point(middle, n, kind, free); outline.forEach(p => point(p, n, kind, p[3] ?? free));
    for (let i = 0; i < outline.length; i++) index.push(start, start + 1 + i, start + 1 + (i + 1) % outline.length);
  }
  return { point, quad, lathe, plate, index, stuff, done: () => ({ position: Float32Array.from(position), normal: Float32Array.from(normal), stuff: Float32Array.from(stuff), open: Float32Array.from(open), index: Uint16Array.from(index) }) };
}

/* The peg, from the grasp at zero down to -L. Two grooves near the grip show that it is turned metal. */
export function pegShape({ r, pc, L }) {
  const b = bench(), top = .013, h = Math.SQRT1_2, g = .0005;
  const rows = [[0, -L, 0, -1], [r - pc, -L, 0, -1, 1]]; rows[1].end = true;
  const side = (from, to) => { const a = [r, from, 1, 0], c = [r, to, 1, 0]; c.end = true; return [a, c]; }, bevel = (r0, z0, r1, z1, up) => { const a = [r0, z0, h, up * h], c = [r1, z1, h, up * h]; c.end = true; return [a, c]; };
  rows.push(...bevel(r - pc, -L, r, -L + pc, -1)); let z = -L + pc;
  for (const groove of [-.0215, -.0185]) {
    const low = [r - g, groove - .0004, 1, 0, .55], high = [r - g, groove + .0004, 1, 0, .55]; high.end = true;
    rows.push(...side(z, groove - .0008), ...bevel(r, groove - .0008, r - g, groove - .0004, 1), low, high, ...bevel(r - g, groove + .0004, r, groove + .0008, -1)); z = groove + .0008;
  }
  rows.push(...side(z, top - .0006), ...bevel(r, top - .0006, r - .0006, top, 1), [r - .0006, top, 0, 1], [0, top, 0, 1]);
  b.lathe(rows, STEEL, { count: 72 }); return b.done();
}

/* A hole seen from above: a bright bevel, the wall and the floor. Deeper is darker. */
const well = ({ R, hc, H }, lip = .00012) => {
  const h = Math.SQRT1_2, deep = z => Math.max(.16, 1 - .8 * Math.pow(-z / H, .7)), rows = [[R + hc + lip, .00002, -h * .4, h, 1], [R, -hc, -h, h, .95]]; rows[1].end = true;
  const steps = 7; for (let i = 0; i <= steps; i++) { const z = -hc - (H - hc) * i / steps; rows.push([R, z, -1, 0, deep(z)]); }
  rows.at(-1).end = true; rows.push([R, -H, 0, 1, .16], [0, -H, 0, 1, .3]); return rows;
};

/* The board lies with the middle of its top at zero. The shader leaves out the discs over the holes. */
export function boardShape({ size: [w, d, t], round, holes }) {
  const b = bench(), bevel = .0009, h = Math.SQRT1_2, ring = [], corner = 10;
  for (const [sx, sy, from] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= corner; i++) { const a = (from + i / corner) * Math.PI / 2; ring.push([sx * (w / 2 - round), sy * (d / 2 - round), Math.cos(a), Math.sin(a)]); }
  const loop = (inset, z) => ring.map(([x, y, c, s]) => [x + (round - inset) * c, y + (round - inset) * s, z]);
  b.plate(loop(bevel, 0), [0, 0, 0], [0, 0, 1], BOARD);
  const band = (one, two, up, kind, low, high) => {
    const start = b.stuff.length; ring.forEach(([, , c, s], i) => { b.point(one[i], [c, s, up], kind, low); b.point(two[i], [c, s, up], kind, high); });
    ring.forEach((_, i) => { const a = start + 2 * i, n = start + 2 * ((i + 1) % ring.length); b.quad(a, n, n + 1, a + 1); });
  };
  band(loop(0, -bevel), loop(bevel, 0), 1, BARE, .9, 1); band(loop(0, -t * .5), loop(0, -bevel), 0, BOARD, .8, .95); band(loop(0, -t), loop(0, -t * .5), 0, BOARD, .5, .8);
  holes.forEach(hole => b.lathe(well(hole), BARE, { at: [hole.x, hole.y || 0, 0], count: 56, inside: true }));
  return { ...b.done(), h };
}

/* The same hole, cut through the middle. The half that is left lies on the side of -y; the cut faces +y. */
export function blockShape({ R, hc, H }, { w, d, t }) {
  const b = bench(), up = [0, 0, 1], front = [0, 1, 0];
  b.lathe(well({ R, hc, H }, 0), BARE, { from: Math.PI, to: 2 * Math.PI, count: 56, inside: true });
  // The top, from the half circle out to the edges. A fine bevel catches the light where it meets the cut.
  const e = .00028; for (const s of [-1, 1]) { const ends = [[s * (R + hc), 0, -e], [s * w / 2, 0, -e], [s * w / 2, -e, 0], [s * (R + hc), -e, 0]].map(p => b.point(p, [0, 1, 1], BARE)); if (s < 0) b.quad(...ends); else b.quad(...ends.reverse()); }
  const out = t => { const c = Math.cos(t), s = Math.sin(t), k = Math.min(w / 2 / Math.max(Math.abs(c), 1e-9), d / Math.max(-s, 1e-9)); return [k * c, k * s, 0]; }, start = b.stuff.length, n = 56;
  for (let i = 0; i <= n; i++) { const a = Math.PI * (1 + i / n); b.point([(R + hc) * Math.cos(a), (R + hc) * Math.sin(a), 0], up, BOARD); b.point(out(a), up, BOARD); }
  for (let i = 0; i < n; i++) { const a = start + 2 * i; b.quad(a, a + 1, a + 3, a + 2); }
  // The cut on both sides of the hole and below it
  for (const s of [-1, 1]) b.plate([[s * w / 2, 0, 0], [s * (R + hc), 0, 0], [s * R, 0, -hc], [s * R, 0, -H], [s * w / 2, 0, -H]], [s * (R + w / 2) / 2, 0, -H / 2], front, CUT);
  b.plate([[-w / 2, 0, -H], [w / 2, 0, -H], [w / 2, 0, -t], [-w / 2, 0, -t]], [0, 0, -(H + t) / 2], front, CUT);
  return b.done();
}
