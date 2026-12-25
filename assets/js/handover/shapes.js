/* What the handover is made of: the packed models, the skeleton of the person's hand, and the shapes that are
 * simple enough to turn or loft here. The robot arm on the Research page reads its file with this too. */
import { chain, cross, dot, frame, shift, smooth, sub, turn, unit } from './space.js';

/* Long work is done in portions of a few milliseconds, so the page stays responsive meanwhile. */
export function portions(limit = 8) {
  let since = performance.now();
  return { get due() { return performance.now() - since > limit; }, async rest() { await new Promise(done => setTimeout(done)); since = performance.now(); } };
}

/* ---- The packed file: a JSON head, then columns of numbers ---- */
/* Two scenes on the Research page show the same hands, so a file is fetched and unpacked once. Nobody changes it. */
const files = new Map();
export function read(url) {
  if (!files.has(url)) files.set(url, bring(url).catch(error => { files.delete(url); throw error; }));
  return files.get(url);
}
async function bring(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  let bytes = await response.arrayBuffer();
  // Some servers unpack .gz files on the way, so look at the bytes instead of trusting the name.
  const start = new Uint8Array(bytes, 0, 2);
  if (start[0] === 0x1f && start[1] === 0x8b) {
    bytes = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  return unpack(bytes);
}
export function unpack(bytes) {
  const size = new DataView(bytes).getUint32(4, true);
  return { info: JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 8, size))), data: new Uint8Array(bytes, 8 + size) };
}

/* Columns are stored as differences, with the low and high bytes apart, because gzip likes that.
 * `raw` is one plain byte per value, `thin` one byte of difference, `wide` two. */
export function columns(data, at, rows, count, kind) {
  const out = new Float32Array(rows * count);
  for (let c = 0; c < count; c++) {
    let last = 0;
    for (let i = 0; i < rows; i++) {
      let v = data[at + i];
      if (kind === 'wide') v |= data[at + rows + i] << 8;
      if (kind !== 'raw') { last += (v >>> 1) ^ -(v & 1); v = last; }
      out[i * count + c] = v;
    }
    at += kind === 'wide' ? 2 * rows : rows;
  }
  return out;
}

export function decode(data, mesh) {
  const { nv, nf, q } = mesh, position = columns(data, mesh.pos, nv, 3, 'wide'), packed = columns(data, mesh.nor, nv, 2, 'wide');
  const normal = new Float32Array(nv * 3), index = new Uint16Array(nf * 3);
  for (let i = 0; i < nv; i++) {
    for (let c = 0; c < 3; c++) position[i * 3 + c] = mesh.min[c] + position[i * 3 + c] / q * mesh.ext[c];
    // Normals are folded onto an octahedron.
    let x = packed[i * 2] / 511.5 - 1, y = packed[i * 2 + 1] / 511.5 - 1;
    const z = 1 - Math.abs(x) - Math.abs(y), t = Math.max(-z, 0);
    x += x >= 0 ? -t : t; y += y >= 0 ? -t : t;
    normal.set(unit([x, y, z]), i * 3);
  }
  // Indices count back from the highest vertex so far.
  for (let i = 0, top = 0; i < index.length; i++) {
    index[i] = top - (data[mesh.idx + i] | data[mesh.idx + index.length + i] << 8);
    if (index[i] === top) top++;
  }
  return { position, normal, index };
}

/* ---- The person's hand, in millimetres: the skeleton of scripts/handover/person.py, which has to say the same ---- */
/* Where a finger begins and how long its first two bones are; how it stands and is rolled; how its second and third bone
 * lean; and how far each of its knuckles comes out when it is bent to a right angle. */
const FINGERS = [
  { knuckle: [-1, 26.5, 88], length: [42.5, 25.5], spread: .10, roll: -.07, lean: [.025, .035], knob: [2.4, 1.4, .7] },
  { knuckle: [-3, 6, 88.5], length: [47, 29.5], spread: 0, roll: 0, lean: [0, .012], knob: [2.6, 1.4, .7] },
  { knuckle: [-2.5, -13.5, 82.5], length: [43.5, 28], spread: -.10, roll: .09, lean: [-.02, -.03], knob: [2.4, 1.3, .7] },
  { knuckle: [.5, -30.5, 73.5], length: [34, 20], spread: -.21, roll: .20, lean: [-.04, -.075], knob: [2, 1.1, .5] },
];
const THUMB = (() => {
  const z = unit([.42, .62, .66]), a = [.62, -.70, .20], k = dot(a, z), x = unit(a.map((v, i) => v - z[i] * k));
  return frame(x, cross(z, x), z, [8, 22, 20]);
})();
/* Fingertips in the frame of the last bone of each finger, thumb first. */
export const TIPS = [[4, [0, 0, 18]], [7, [0, 0, 14.5]], [10, [0, 0, 15]], [13, [0, 0, 15]], [16, [0, 0, 13]]];

/* The forearm, the palm, three bones for each finger with the thumb first, and then helpers: one for the wrist and one for
 * each joint. A helper turns half as far as the bone behind it. Without them a bent finger would look like a hose. */
export const WRIST = 17;
export function bones(q) {
  const out = Array(33); out[0] = out[1] = out[WRIST] = shift(0, 0, 0);
  const finger = (i, root, length, bends, lean, knob) => {
    // Each joint turns its bone and its helper, and the helper also comes out a little, as knuckles do.
    const half = (joint, k) => chain(joint, shift(-knob[k] * Math.min(1 - Math.cos(bends[k]), 1.4), 0, 0)); let bone = root(1); out[2 + i * 3] = bone; out[18 + i * 3] = half(root(.5), 0);
    for (const k of [1, 2]) { const at = chain(bone, shift(0, 0, length[k - 1])), aside = turn('x', lean[k - 1]); out[18 + i * 3 + k] = half(chain(at, turn('y', bends[k] / 2), aside), k); out[2 + i * 3 + k] = bone = chain(at, turn('y', bends[k]), aside); }
  };
  finger(0, k => chain(THUMB, turn('y', q[0] * k), turn('x', q[1] * k), turn('z', q[2] * k)), [45, 32.5], [0, q[3], q[4]], [0, 0], [0, 1.2, 1]);
  FINGERS.forEach(({ knuckle, length, spread, roll, lean, knob }, i) => {
    const [mcp, abd, pip, dip] = q.slice(5 + i * 4, 9 + i * 4);
    finger(i + 1, k => chain(shift(...knuckle), turn('x', -(spread + abd * k)), turn('z', roll), turn('y', mcp * k)), length, [mcp, pip, dip], lean, knob);
  });
  return out;
}

/* The picture of the skin shows the hand laid flat, its front on the left half and its back on the right. For each point: how
 * open it is to its surroundings, then where it lies there, across and down from 0 to 1. Only the thumb had to be moved. */
export function skinPlaces(data, { nv, open, side, moved, chart: [left, top, wide, tall] }, position) {
  const seen = columns(data, open, nv, 1, 'thin'), back = columns(data, side, nv, 1, 'thin'), off = columns(data, moved, nv, 2, 'wide'), out = new Float32Array(nv * 3);
  for (let i = 0; i < nv; i++) out.set([seen[i] / 60, ((position[i * 3 + 1] + off[i * 2] / 20 - left) / wide + back[i]) / 2, (top - position[i * 3 + 2] - off[i * 2 + 1] / 20) / tall], i * 3);
  return out;
}

/* ---- Turned shapes ---- */
const TAU = Math.PI * 2;
export function lathe(profile, turns = 112) {
  const n = profile.length, position = [], normal = [], index = [];
  const slope = profile.map((_, i) => {
    const a = profile[Math.max(i - 1, 0)], b = profile[Math.min(i + 1, n - 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[1] - a[1]) / d, -(b[0] - a[0]) / d];
  });
  for (let j = 0; j <= turns; j++) {
    const c = Math.cos(j / turns * TAU), s = Math.sin(j / turns * TAU);
    for (let i = 0; i < n; i++) { position.push(profile[i][0] * c, profile[i][0] * s, profile[i][1]); normal.push(slope[i][0] * c, slope[i][0] * s, slope[i][1]); }
  }
  for (let j = 0; j < turns; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + n; index.push(a, b, b + 1, a, b + 1, a + 1); }
  return { position: new Float32Array(position), normal: new Float32Array(normal), index: new Uint16Array(index) };
}

export function cupShape({ h, rt, rb }) {
  const wall = .0032, lip = wall / 2, r = z => rb + (rt - rb) * z / h, p = [[0, .0024], [.0275, .0022], [.0292, .0006], [.0305, 0]];
  for (let i = 0; i <= 5; i++) { const a = i / 5 * 1.45; p.push([r(.003) - .003 + .003 * Math.sin(a), .003 - .003 * Math.cos(a)]); }
  for (let i = 1; i <= 24; i++) { const z = .003 + (h - lip - .003) * i / 24; p.push([r(z), z]); }
  for (let i = 1; i < 10; i++) { const a = i / 10 * Math.PI; p.push([r(h) - lip + lip * Math.cos(a), h - lip + lip * Math.sin(a)]); }
  for (let i = 0; i <= 16; i++) { const z = h - lip - (h - lip - .008) * i / 16; p.push([r(z) - wall, z]); }
  p.push([r(.005) - wall - .003, .0052], [.02, .0046], [0, .0046]);
  return lathe(p);
}

/* The robot's forearm starts from the outline of its wrist, so the two meet exactly, and turns round
 * towards the elbow. A row is height, offset and material; null starts a new part. */
const FOREARM = [
  [-.0046, -.0030, 1], [-.0080, -.0030, 1], null,
  [-.0080, -.0026, 0], [-.0084, -.0012, 0], [-.0094, -.0003, 0], [-.0112, 0, 0], [-.020, .0002, 0], [-.030, .0004, 0], [-.0400, .0004, 0],
  [-.0412, -.0001, 0], [-.0418, -.0010, 0], null,
  [-.0418, -.0010, 4], [-.0424, -.0003, 4], [-.0436, .0001, 4], [-.06, .0008, 4], [-.09, .0018, 4], [-.13, .0035, 4], [-.18, .006, 4],
  [-.24, .009, 4], [-.31, .012, 4], [-.42, .016, 4],
];
export function forearm(outline) {
  const turns = 72, position = [], normal = [], material = [], index = [];
  const radius = Array.from({ length: turns }, (_, j) => {
    const x = Math.cos(j / turns * TAU), y = Math.sin(j / turns * TAU);
    let best = .03;
    outline.forEach((p, i) => {
      const q = outline[(i + 1) % outline.length], e = [q[0] - p[0], q[1] - p[1]], det = x * -e[1] + e[0] * y;
      if (Math.abs(det) < 1e-12) return;
      const t = (p[0] * -e[1] + e[0] * p[1]) / det, u = (x * p[1] - y * p[0]) / det;
      if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6) best = t;
    });
    return best;
  });
  const point = (j, [z, offset]) => {
    const blend = smooth((-z - .02) / .2), r = radius[j % turns] * (1 - blend) + .0315 * blend + offset;
    return [Math.cos(j / turns * TAU) * r, Math.sin(j / turns * TAU) * r, z];
  };
  let from = -1, k = 0;
  FOREARM.forEach((row, i) => {
    if (!row) { from = -1; return; }
    const up = FOREARM[i - 1] || row, down = FOREARM[i + 1] || row;
    for (let j = 0; j <= turns; j++) {
      const across = sub(point(j + 1, row), point(j + turns - 1, row)), along = sub(point(j, down), point(j, up));
      position.push(...point(j, row)); normal.push(...unit(cross(along, across))); material.push(row[2]);
    }
    if (from >= 0) for (let j = 0; j < turns; j++) index.push(from + j, k + j, k + j + 1, from + j, k + j + 1, from + j + 1);
    from = k; k += turns + 1;
  });
  return { position: new Float32Array(position), normal: new Float32Array(normal), material: new Float32Array(material), index: new Uint16Array(index) };
}
