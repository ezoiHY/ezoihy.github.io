/* What a spill leaves on the robot. Drops sit where they landed, run down when they get too heavy, let go at
 * the lowest point, and dry within seconds. Each link offers a number of fixed places for them, so they
 * move along with the fingers. Metres and cubic metres. */
import { apply, inverse } from './space.js';

export const BEADS = 260;                                        // so many are drawn at most
const ROOM = 1.1e-5, REACH = .009;                               // one place for so much surface, and how far a drop looks for the next one
const LEAST = .0004, HOLDS = .0016, STAYS = .0007;               // radius: worth drawing, too heavy to stay, left behind on the way
const ball = r => r ** 3 * Math.PI * 4 / 3, radius = volume => Math.cbrt(volume * .75 / Math.PI);

/* Places and their normals, spread evenly over a mesh, six numbers each. */
function spread({ position: P, normal: N, index: F }, chance) {
  const at = (A, i) => [0, 1, 2].map(c => A[F[i] * 3 + c]), upTo = new Float64Array(F.length / 3); let all = 0;
  for (let i = 0; i < upTo.length; i++) {
    const a = F[i * 3] * 3, b = F[i * 3 + 1] * 3, c = F[i * 3 + 2] * 3;
    const x = P[b] - P[a], y = P[b + 1] - P[a + 1], z = P[b + 2] - P[a + 2], u = P[c] - P[a], v = P[c + 1] - P[a + 1], w = P[c + 2] - P[a + 2];
    all += Math.sqrt((y * w - z * v) ** 2 + (z * u - x * w) ** 2 + (x * v - y * u) ** 2) / 2; upTo[i] = all;
  }
  const count = Math.min(420, Math.max(8, Math.round(all / ROOM))), out = new Float32Array(count * 6);
  for (let k = 0, f = 0; k < count; k++) {
    const goal = (k + chance()) / count * all; while (f < upTo.length - 1 && upTo[f] < goal) f++;
    let u = chance(), v = chance(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    [P, N].forEach((A, s) => { const [a, b, c] = [0, 1, 2].map(j => at(A, f * 3 + j)); for (let j = 0; j < 3; j++) out[k * 6 + s * 3 + j] = a[j] * (1 - u - v) + b[j] * u + c[j] * v; });
  }
  return out;
}

/* Links have a mesh, the body they belong to, and `world`, where they are right now. */
export function createWet() {
  let seed = 7; const chance = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const parts = [], runs = [], wet = { count: 0, runs };
  wet.add = link => { const places = spread(link.mesh, chance); parts.push({ link, places, held: new Float32Array(places.length / 6), wet: 0 }); };
  const put = (part, i, volume) => { if (!part.held[i]) part.wet++; part.held[i] += volume; };

  /* Water that lands on a link stays at the places closest to where it hit. */
  function land(body, p, volume) {
    for (const part of parts) {
      if (part.link.body !== body) continue;
      const [x, y, z] = apply(inverse(part.link.world), p), { places } = part; let best = -1, near = REACH * REACH;
      for (let i = 0, o = 0; o < places.length; i++, o += 6) {
        // Not always the closest one, or all of it would gather in a few places.
        const q = ((places[o] - x) ** 2 + (places[o + 1] - y) ** 2 + (places[o + 2] - z) ** 2) * (.4 + chance());
        if (q < near) { near = q; best = i; }
      }
      if (best >= 0) put(part, best, volume);
    }
  }

  /* The next place on the way down, or -1 at the lowest point. */
  function next(part, from) {
    const { places, link: { world: m } } = part, o = from * 6; let best = -1, most = .0012;
    for (let i = 0, k = 0; k < places.length; i++, k += 6) {
      const x = places[k] - places[o], y = places[k + 1] - places[o + 1], z = places[k + 2] - places[o + 2], far = Math.hypot(x, y, z);
      if (i === from || far > REACH) continue;
      // Down counts, a detour does not. It also has to stay on the same side of the shell.
      const along = -(m[2] * x + m[6] * y + m[10] * z) - .35 * far, same = places[k + 3] * places[o + 3] + places[k + 4] * places[o + 4] + places[k + 5] * places[o + 5];
      if (same > .2 && along > most) { most = along; best = i; }
    }
    return best;
  }

  /* `hits` come from the water: which body, where, how much. `drip` hands a drop back to it. */
  wet.update = (dt, hits, drip) => {
    for (const [body, x, y, z, volume] of hits) land(body, [x, y, z], volume * .4);
    const dry = Math.exp(-dt / 2.6), least = ball(LEAST * .6);
    for (const part of parts) {
      if (!part.wet) continue;
      const { held } = part;
      for (let i = 0; i < held.length; i++) {
        if (!held[i]) continue;
        held[i] *= dry; if (held[i] < least) { held[i] = 0; part.wet--; continue; }
        const stays = ball(HOLDS * (.75 + .5 * ((i * .618) % 1)));
        if (held[i] > stays && runs.length < 40) { const left = ball(STAYS); runs.push({ part, from: i, to: next(part, i), t: 0, volume: held[i] - left }); held[i] = left; }
      }
    }
    for (let i = runs.length; i--;) {
      const run = runs[i], { places } = run.part, a = run.from * 6, b = run.to * 6;
      // At the lowest point it hangs for a moment first.
      if (run.to < 0) {
        run.t += dt; if (run.t < .12) continue;
        const r = radius(run.volume); drip(apply(run.part.link.world, [0, 1, 2].map(c => places[a + c] + places[a + 3 + c] * r)), r); runs.splice(i, 1); continue;
      }
      run.t += dt * (.035 + 25 * radius(run.volume)) / Math.max(Math.hypot(places[a] - places[b], places[a + 1] - places[b + 1], places[a + 2] - places[b + 2]), .001);
      if (run.t < 1) continue;
      // It takes along what sits in its way and leaves a little of itself.
      const { held } = run.part, there = held[run.to], left = Math.min(ball(STAYS * (.7 + .5 * chance())), run.volume * .3); if (there) { held[run.to] = 0; run.part.wet--; }
      run.volume += there - left; put(run.part, run.from, left); run.from = run.to; run.to = next(run.part, run.from); run.t = 0;
    }
    wet.count = parts.reduce((sum, part) => sum + part.wet, runs.length);
  };

  /* Adds them to the drops that are drawn, seven numbers each, and says how many there are then. */
  wet.write = (out, count, eye) => {
    const most = Math.min(out.length / 7, count + BEADS);
    const add = (m, x, y, z, nx, ny, nz, r) => {
      if (count >= most) return;
      const o = count * 7, k = r * .25; x += nx * k; y += ny * k; z += nz * k;
      for (let c = 0; c < 3; c++) { out[o + c] = m[c] * x + m[c + 4] * y + m[c + 8] * z + m[c + 12]; out[o + 4 + c] = 0; }
      const facing = (m[0] * nx + m[4] * ny + m[8] * nz) * (eye[0] - out[o]) + (m[1] * nx + m[5] * ny + m[9] * nz) * (eye[1] - out[o + 1]) + (m[2] * nx + m[6] * ny + m[10] * nz) * (eye[2] - out[o + 2]);
      if (facing > 0) { out[o + 3] = r; count++; }
    };
    for (const { link, places: q, held, wet: some } of parts) {
      if (some) for (let i = 0, o = 0; i < held.length; i++, o += 6) { const r = held[i] && radius(held[i]); if (r > LEAST) add(link.world, q[o], q[o + 1], q[o + 2], q[o + 3], q[o + 4], q[o + 5], r); }
    }
    for (const { part: { link, places: q }, from, to, t, volume } of runs) {
      const a = from * 6, b = (to < 0 ? from : to) * 6, mix = c => q[a + c] * (1 - t) + q[b + c] * t;
      if (to < 0) add(link.world, q[a], q[a + 1], q[a + 2], q[a + 3], q[a + 4], q[a + 5], radius(volume)); else add(link.world, mix(0), mix(1), mix(2), mix(3), mix(4), mix(5), radius(volume));
    }
    return count;
  };
  return wet;
}
