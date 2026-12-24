/* The water: a sum of the standing waves that fit into a round cup, and the drops that leave it.
 * Every wave is a pendulum of its own. The way the cup moves drives them, and a crest that stands higher
 * than the rim runs over: that much less is left in the cup, so its level and its weight go down.
 * Metres, seconds and kilograms throughout. Heights and waves are in the cup's frame, drops in the world. */
import { clamp } from './space.js';

const GRAVITY = 9.81, DENSITY = 1000, TENSION = 7.3e-5;          // surface tension over density
const WALL = .0032, LIP = WALL / 2, BELOW = .0100;               // the cup's wall and rim, and how far the water stands below it
const TURN = Math.PI * 2, STEP = 1 / 180;
/* Around the cup and across it. The second number is where the wave meets the wall at a level angle. */
const WAVES = [
  [0, 3.8317], [0, 7.0156], [0, 10.1735], [1, 1.8412], [1, 5.3314], [1, 8.5363], [2, 3.0542], [2, 6.7061], [2, 9.9695],
  [3, 4.2012], [3, 8.0152], [4, 5.3176], [4, 9.2824], [5, 6.4156], [6, 7.5013], [7, 8.5778],
];
const ORDERS = 8;
/* The surface is drawn in rings of so many points, and a drop takes so many numbers:
 * place, radius, velocity, and on which side of the cup's wall it is. */
export const RINGS = [0, .14, .28, .42, .55, .67, .77, .85, .91, .955, .985, 1], AROUND = 72, MOST = 720, DROP = 8;
const FREE = 0, RUNNING = 1, POURED = 2;                         // falls, runs down the outside, or comes from above

function bessel(m, x) {
  let term = 1, sum = 0;
  for (let i = 1; i <= m; i++) term *= x / 2 / i;
  for (let k = 0; k < 40; k++) { sum += term; term *= -x * x / 4 / ((k + 1) * (k + 1 + m)); }
  return sum;
}
const slope = (m, x) => (m ? (bessel(m - 1, x) - bessel(m + 1, x)) / 2 : -bessel(1, x));
const ball = r => r * r * r * Math.PI * 4 / 3, radius = volume => Math.cbrt(volume * .75 / Math.PI);

export function createWater({ h, rt, rb }) {
  const wide = (rt - rb) / h, outer = z => rb + wide * z, inner = z => outer(z) - WALL;
  const full = h - BELOW, R = inner(full), area = Math.PI * R * R;
  let seed = 11; const chance = () => (seed = seed * 16807 % 2147483647) / 2147483647;

  // A level surface in a tilted cup is made of the waves that go round once. These are their parts in it.
  const part = x => 2 / (x * x - 1), once = WAVES.reduce((sum, [m, x]) => sum + (m === 1 ? part(x) : 0), 0);
  const waves = WAVES.map(([m, x]) => ({
    m, x, k: x / R, a: 0, b: 0, va: 0, vb: 0, lean: m === 1 ? R * part(x) / once : 0,
    share: (m ? 2 / (1 - m * m / (x * x)) : 1) / area,           // how much of a lump of water this wave takes up
    at: RINGS.map(r => bessel(m, x * r) / bessel(m, x)), up: RINGS.map(r => slope(m, x * r) * x / R / bessel(m, x)),
  }));
  const cos = [], sin = [], ring = f => Float32Array.from({ length: AROUND }, (_, j) => f(j / AROUND * TURN));
  for (let m = 0; m < ORDERS; m++) { cos.push(ring(a => Math.cos(m * a))); sin.push(ring(a => Math.sin(m * a))); }

  const water = {
    level: full, full, lost: 0, spilling: 0, crest: -BELOW, moving: false, filling: false, stir: 0, struck: 0,
    drops: new Float32Array(MOST * DROP), kind: new Uint8Array(MOST), age: new Float32Array(MOST), count: 0,
    /* Place and slopes of every point of the surface, in the cup's frame. */
    surface: new Float32Array((1 + (RINGS.length - 1) * AROUND) * 5),
    /* Place, radius and velocity of every drop, in the world. */
    seen: new Float32Array(MOST * 7),
    /* What drops have hit since the last frame: which of the solids, where, and how much water it was. */
    hits: [],
  };
  const { drops: d, kind, age } = water;
  const waiting = new Float32Array(AROUND), size = new Float32Array(AROUND), height = new Float32Array(AROUND), rise = new Float32Array(AROUND);
  /* How fast each part of the rim throws, compared with the others, from -1 to 1. Neighbours differ little and it changes
   * slowly, so water leaves in sheets that tear into threads, and the threads into drops. */
  const throws = new Float32Array(AROUND), rolls = [2, 5, 9, 14].map((n, i) => ({ n, a: chance() * TURN, v: (i % 2 ? 1 : -1) * (6 + 5 * i), k: [.30, .34, .24, .18][i] }));
  let before = null, coming = 0, owed = 0, flow = 0, clock = 0, tilt = [0, 0];
  /* Three waves make a level surface only roughly. This is what they miss of it at each ring, and of its slope. */
  const miss = RINGS.map((r, i) => R * r - waves.reduce((sum, w) => sum + w.lean * w.at[i], 0)), missing = RINGS.map((_, i) => 1 - waves.reduce((sum, w) => sum + w.lean * w.up[i], 0));

  /* ---- In the cup ---- */
  /* Water that arrives at or leaves the place r, angle. Everything that floats is made of waves. */
  function lump(volume, r, angle, push = 0) {
    water.lost = Math.max(0, water.lost - volume); water.level = full - water.lost / area;
    for (const w of waves) {
      const f = w.share * volume * bessel(w.m, w.x * r) / bessel(w.m, w.x), c = Math.cos(w.m * angle), s = Math.sin(w.m * angle);
      w.a += f * c; w.b += f * s; w.va += f * c * push * w.k; w.vb += f * s * push * w.k;
    }
  }

  /* `felt` is gravity and the cup's own acceleration together, as the water feels them. */
  function swing(dt, felt, still) {
    const down = Math.max(-felt[2], 1.2), x = clamp(felt[0] / down, -1.2, 1.2), y = clamp(felt[1] / down, -1.2, 1.2), soon = still ? 1 : 1 - Math.exp(-dt / .1);
    tilt[0] += (x - tilt[0]) * soon; tilt[1] += (y - tilt[1]) * soon;
    for (const w of waves) {
      const goA = w.lean * x, goB = w.lean * y;
      if (still) { w.a = goA; w.b = goB; w.va = w.vb = 0; continue; }
      const speed = Math.sqrt((down * w.k + TENSION * w.k ** 3) * Math.tanh(w.k * water.level));
      // Steep waves break and lose more.
      const steep = Math.hypot(w.a, w.b) * w.k, fade = speed * clamp(.026 + .004 * w.x + .10 * steep * steep, 0, .7);
      const beat = Math.sqrt(speed * speed - fade * fade), e = Math.exp(-fade * dt), c = Math.cos(beat * dt), s = Math.sin(beat * dt) / beat;
      const a = w.a - goA, b = w.b - goB;
      w.a = goA + e * (a * (c + fade * s) + w.va * s); w.va = e * (w.va * (c - fade * s) - a * speed * speed * s);
      w.b = goB + e * (b * (c + fade * s) + w.vb * s); w.vb = e * (w.vb * (c - fade * s) - b * speed * speed * s);
    }
  }

  /* Whatever stands higher than the rim runs over it, and leaves as drops. */
  function overflow(dt, leave) {
    height.fill(0); rise.fill(0); throws.fill(0);
    for (const w of rolls) { w.a += w.v * dt; for (let j = 0; j < AROUND; j++) throws[j] += w.k * Math.sin(w.n * j / AROUND * TURN + w.a); }
    for (const { m, a, b, va, vb } of waves) for (let j = 0; j < AROUND; j++) { height[j] += a * cos[m][j] + b * sin[m][j]; rise[j] += va * cos[m][j] + vb * sin[m][j]; }
    let out = 0; water.crest = -1;
    for (let j = 0; j < AROUND; j++) {
      const over = water.level + height[j] - h; if (over > water.crest) water.crest = over;
      if (over <= 0) continue;
      // Water over a weir: the volume that passes goes with the height to the power of one and a half.
      const volume = 1.77 * over ** 1.5 * (R * TURN / AROUND) * dt; out += volume; waiting[j] += volume; lump(-volume, 1, j / AROUND * TURN);
      // Many small ones and a few large ones. When there is a lot, all of them are larger.
      while (waiting[j] > (size[j] ||= ball((.0009 + .0026 * chance() ** 2 + Math.min(over * .05, .0006)) * (1 + .5 * water.count / MOST)))) { waiting[j] -= size[j]; leave(j, over, rise[j], size[j]); size[j] = 0; }
    }
    return out;
  }

  /* ---- Drops ---- */
  function add(x, y, z, vx, vy, vz, volume, what = FREE, side = 0) {
    if (water.count === MOST) return;
    const i = water.count++, o = i * DROP;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = radius(volume); d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = side; kind[i] = what; age[i] = 0;
  }
  function remove(i) {
    if (kind[i] === POURED) coming -= ball(d[i * DROP + 3]);
    const last = --water.count; if (i === last) return;
    d.copyWithin(i * DROP, last * DROP, last * DROP + DROP); kind[i] = kind[last]; age[i] = age[last];
  }

  /* A drop that lets go of whatever it hung from. */
  water.drip = (p, r) => add(p[0], p[1], p[2], 0, 0, 0, ball(r));
  /* A thread of water from high above the cup at `to`, until enough is on its way. */
  water.refill = (dt, to) => {
    const need = water.lost - coming;
    // A few drops are not worth a thread. They come back unseen.
    if (!flow && water.lost < 1.5e-6) { if (water.lost) lump(Math.min(water.lost, 1e-6 * dt), 0, 0); return; }
    if (need <= 1e-9) { if (!coming) flow = 0; return; }
    flow ||= clamp(water.lost / 1.9, 5e-6, 48e-6); owed += flow * dt; const one = flow / 230;
    while (owed >= one) {
      owed -= one; const late = owed / flow, speed = 1.1 + GRAVITY * late, volume = Math.min(one * (.86 + .28 * chance()), Math.max(water.lost - coming, 1e-10));
      add(to[0] + .004 + (chance() - .5) * .0005, to[1] + .013 + (chance() - .5) * .0005, .345 - 1.1 * late - GRAVITY / 2 * late * late, 0, 0, -speed, volume, POURED); coming += volume;
      if (water.lost - coming <= 1e-9) break;
    }
  };

  /* `cup` is where the cup is and how fast each of its points goes; `solids` are the capsules that drops can hit. */
  water.update = (dt, { m: M, speed }, { still = false, solids = [] } = {}) => {
    water.hits.length = 0; clock += dt; water.struck *= Math.exp(-dt / .18);
    const world = (x, y, z) => [M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]];
    const inside = (x, y, z) => [M[0] * x + M[1] * y + M[2] * z, M[4] * x + M[5] * y + M[6] * z, M[8] * x + M[9] * y + M[10] * z];
    const middle = speed(world(0, 0, water.level)); before ||= middle;
    const felt = still ? inside(0, 0, -GRAVITY) : inside((before[0] - middle[0]) / dt, (before[1] - middle[1]) / dt, (before[2] - middle[2]) / dt - GRAVITY); before = middle;
    if (still) { water.lost = water.spilling = water.count = coming = owed = flow = 0; water.level = full; water.crest = -BELOW; water.moving = water.filling = false; water.stir = water.struck = 0; swing(dt, felt, true); return; }

    const leave = (j, over, up, volume) => {
      const at = (j + (chance() - .5) * .9) / AROUND * TURN, c = Math.cos(at), s = Math.sin(at);
      // A thin film clings to the cup and runs down its outside.
      if (over < .0016 || chance() < .06) { add(at, h, 0, 0, 0, -.03 - .05 * chance(), Math.min(volume, 5e-8), RUNNING); return; }
      const p = world(c * (rt - LIP), s * (rt - LIP), h + Math.min(over, .006) * chance()), v = speed(p);
      const away = .10 + Math.sqrt(2 * GRAVITY * over) * (.72 + .30 * throws[j]), lift = clamp(up * .62, -.1, .8) * (1 + .34 * throws[j]), odd = () => (chance() - .5) * .022;
      add(...p, v[0] + (M[0] * c + M[4] * s) * away + M[8] * lift + odd(), v[1] + (M[1] * c + M[5] * s) * away + M[9] * lift + odd(), v[2] + (M[2] * c + M[6] * s) * away + M[10] * lift + odd(), volume);
    };
    let out = 0;
    for (let n = Math.max(1, Math.ceil(dt / STEP)), i = 0; i < n; i++) { swing(dt / n, felt); out += overflow(dt / n, leave); }
    water.spilling = Math.max(out / dt, water.spilling * Math.exp(-dt / .25));
    for (let i = water.count; i--;) fall(i, dt, world, inside, M, speed, solids);
    if (!water.count) coming = 0;
    water.filling = coming > 0;
    let size = 0; for (const w of waves) size += Math.abs(w.a - w.lean * felt[0] / GRAVITY) + Math.abs(w.b - w.lean * felt[1] / GRAVITY) + (Math.abs(w.va) + Math.abs(w.vb)) / 21;
    water.moving = size > .0004 || water.count > 0; water.stir = Math.max(clamp((size - .001) / .035), water.stir * Math.exp(-dt / .5));
  };

  function fall(i, dt, world, inside, M, speed, solids) {
    const o = i * DROP; age[i] += dt;
    if (kind[i] === RUNNING) {
      // An angle and a height on the outside of the cup. At the bottom it hangs for a moment, then lets go.
      d[o + 6] = Math.max(d[o + 6] - .5 * dt, -.22); d[o + 1] = Math.max(d[o + 1] + d[o + 6] * dt, .0008);
      if (d[o + 1] > .001) return;
      const p = world(Math.cos(d[o]) * (rb - .001), Math.sin(d[o]) * (rb - .001), -.001), v = speed(p);
      d.set(p, o); d.set(v, o + 4); d[o + 7] = 0; kind[i] = FREE; return;
    }
    d[o + 6] -= GRAVITY * dt; d[o] += d[o + 4] * dt; d[o + 1] += d[o + 5] * dt; d[o + 2] += d[o + 6] * dt;
    if (d[o + 2] < -.42 || age[i] > 4) { remove(i); return; }
    // Large drops do not stay whole for long.
    if (kind[i] === FREE && d[o + 3] > .0019 && chance() < 9 * dt) burst(i, 1 + Math.floor(chance() * 2), .16, 0, 0, 0);

    // The cup: water comes in over the rim only. From the side it clings to the wall.
    const [x, y, z] = inside(d[o] - M[12], d[o + 1] - M[13], d[o + 2] - M[14]), r = Math.hypot(x, y);
    if (z > h) d[o + 7] = r < rt - LIP ? 1 : 0;
    else if (d[o + 7]) {
      if (z >= water.level) return;
      const at = Math.min(r / R, 1), angle = Math.atan2(y, x), poured = kind[i] === POURED;
      lump(ball(d[o + 3]), at, angle, d[o + 6] * (poured ? .3 : 1)); remove(i);
      if (!poured) return;
      // Where the thread goes in, the surface trembles and a few small drops jump up.
      water.struck = 1;
      if (chance() < .22) { const volume = ball(.0005 + .0006 * chance()), a = chance() * TURN, out = .04 + .16 * chance(); lump(-volume, at, angle); add(M[12] + M[0] * x + M[4] * y + M[8] * (water.level + .001), M[13] + M[1] * x + M[5] * y + M[9] * (water.level + .001), M[14] + M[2] * x + M[6] * y + M[10] * (water.level + .001), Math.cos(a) * out, Math.sin(a) * out, .35 + .45 * chance(), volume, FREE, 1); }
      return;
    }
    else if (z > 0 && r < outer(z)) { kind[i] = RUNNING; d[o] = Math.atan2(y, x); d[o + 1] = z; d[o + 6] = -.05; return; }

    // The robot's fingers: it splashes, and what is left runs off.
    for (let limb = 0; limb < solids.length; limb++) {
      const [ax, ay, az, bx, by, bz, wide] = solids[limb], ux = bx - ax, uy = by - ay, uz = bz - az, px = d[o] - ax, py = d[o + 1] - ay, pz = d[o + 2] - az;
      const t = clamp((px * ux + py * uy + pz * uz) / (ux * ux + uy * uy + uz * uz)), nx = px - ux * t, ny = py - uy * t, nz = pz - uz * t, far = Math.hypot(nx, ny, nz) || 1e-6;
      if (far > wide) continue;
      const n = [nx / far, ny / far, nz / far], hit = d[o + 4] * n[0] + d[o + 5] * n[1] + d[o + 6] * n[2];
      for (let k = 0; k < 3; k++) { d[o + k] += n[k] * (wide - far); if (hit < 0) d[o + 4 + k] = (d[o + 4 + k] - n[k] * hit * 1.12) * .72; }
      if (kind[i] === POURED) { coming -= ball(d[o + 3]); kind[i] = FREE; }
      if (hit < -.3 && water.hits.length < 48) water.hits.push([limb, d[o], d[o + 1], d[o + 2], ball(d[o + 3])]);
      if (hit < -.5 && d[o + 3] > .0012) burst(i, 2 + Math.floor(chance() * 3), -hit * .5, ...n);
    }
  }
  /* One drop becomes several. They spread at `speed`, away from what it has hit. */
  function burst(i, more, speed, nx, ny, nz) {
    const o = i * DROP, odd = n => (n * .8 + chance() - .5) * speed; let left = ball(d[o + 3]);
    for (let k = 0; k < more; k++) { const volume = left * (.03 + .45 * chance() ** 2); left -= volume; add(d[o], d[o + 1], d[o + 2], d[o + 4] + odd(nx), d[o + 5] + odd(ny), d[o + 6] + odd(nz), volume, FREE, d[o + 7]); }
    d[o + 3] = radius(left);
  }

  /* ---- For the picture ---- */
  const A = new Float32Array(ORDERS), B = new Float32Array(ORDERS), dA = new Float32Array(ORDERS), dB = new Float32Array(ORDERS);
  water.shape = () => {
    const out = water.surface;
    for (let i = 0, o = 0; i < RINGS.length; i++) {
      A.fill(0); B.fill(0); dA.fill(0); dB.fill(0);
      for (const w of waves) { A[w.m] += w.a * w.at[i]; B[w.m] += w.b * w.at[i]; dA[w.m] += w.a * w.up[i]; dB[w.m] += w.b * w.up[i]; }
      A[1] += tilt[0] * miss[i]; B[1] += tilt[1] * miss[i]; dA[1] += tilt[0] * missing[i]; dB[1] += tilt[1] * missing[i];
      if (!i) { out[0] = out[1] = 0; out[2] = Math.max(water.level + A[0], .006); out[3] = dA[1]; out[4] = dB[1]; o = 5; continue; }
      const r = RINGS[i], u = clamp((r - .62) / .38), bow = u * u * (3 - 2 * u), bend = 6 * u * (1 - u) / .38 / R;
      for (let j = 0; j < AROUND; j++, o += 5) {
        let z = water.level, along = 0, across = 0;
        for (let m = 0; m < ORDERS; m++) { const c = cos[m][j], s = sin[m][j]; z += A[m] * c + B[m] * s; along += dA[m] * c + dB[m] * s; across += m * (B[m] * c - A[m] * s); }
        // A crest above the rim only bulges, because the rest has left as drops. At the wall it comes back to the rim.
        let over = z - h; if (over > 0) { const k = 1 / (1 + over / .007); over *= k; along *= k * k; across *= k * k; z = h + over * (1 - bow); along = along * (1 - bow) - over * bend; }
        z = Math.max(z, .006); across /= r * R;
        const c = cos[1][j], s = sin[1][j], lip = clamp((z - h + LIP) / LIP), edge = r * (inner(z) + LIP * (1 - Math.sqrt(1 - lip * lip)));
        out[o] = edge * c; out[o + 1] = edge * s; out[o + 2] = z; out[o + 3] = along * c - across * s; out[o + 4] = along * s + across * c;
      }
    }
    return out;
  };
  water.look = M => {
    const out = water.seen;
    for (let i = 0, o = 0, k = 0; i < water.count; i++, o += DROP, k += 7) {
      for (let c = 0; c < 7; c++) out[k + c] = d[o + c];
      // A falling thread gets thinner as it gets faster, and it begins to bead. Each part is drawn long enough to leave no gaps.
      if (kind[i] === POURED) { out[k + 3] *= Math.sqrt(1.5 / -d[o + 6]) * (1 + Math.min(age[i] * 1.5, .2) * Math.sin(34 * TURN * (clock - age[i]))); out[k + 6] *= 2.4; }
      if (kind[i] !== RUNNING) continue;
      const c = Math.cos(d[o]), s = Math.sin(d[o]), z = d[o + 1], r = outer(z) + d[o + 3] * .25, go = d[o + 6];
      for (let n = 0; n < 3; n++) { out[k + n] = M[n] * r * c + M[n + 4] * r * s + M[n + 8] * z + M[n + 12]; out[k + 4 + n] = M[n + 8] * go; }
    }
    return out;
  };
  return Object.assign(water, { waves, inner, outer, R, area, h });
}
export { WALL, DENSITY, RUNNING };
