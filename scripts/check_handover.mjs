#!/usr/bin/env node
/* Checks the handover on the Research page without a browser: the packed hands, the contact model against the MuJoCo
 * runs in scripts/handover/mujoco.json, what a visitor can do with the cup, when its water spills and where that
 * goes, and that the person's hand never goes through anything on its way. Run with: node scripts/check_handover.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';

const file = name => fs.readFileSync(new URL(name, import.meta.url));
// Browsers know these files as modules from the page. Node wants a package that says so, so it reads a copy.
const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'handover-'));
process.on('exit', () => fs.rmSync(copy, { recursive: true, force: true }));
fs.cpSync(new URL('../assets/js/handover/', import.meta.url), copy, { recursive: true });
fs.writeFileSync(path.join(copy, 'package.json'), '{"type":"module"}');
const load = name => import(pathToFileURL(path.join(copy, name)));
const { RULE, createHandover } = await load('physics.js');
const { WORDS, createStory, reach } = await load('story.js');
const { apply, chain, ease, inverse, length, multiply, rigid, turn, unit } = await load('space.js');
const { AROUND, DENSITY, DROP, RINGS } = await load('water.js');
const { BEADS, createWet } = await load('wet.js');
const { bones, columns, decode, skinPlaces, unpack } = await load('shapes.js');

const packed = file('../assets/models/handover/hands.bin.gz'), raw = zlib.gunzipSync(packed);
const { info, data } = unpack(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
const runs = JSON.parse(file('./handover/mujoco.json'));
const weight = info.cup.m * 9.81, mean = list => list.reduce((a, b) => a + b, 0) / list.length;

/* ---- The packed file ---- */
const robot = info.robot.meshes.map(m => decode(data, m)), person = decode(data, info.human), { nv } = info.human;
const bone = columns(data, info.human.bone, nv, 4, 'raw'), share = columns(data, info.human.weight, nv, 4, 'raw').map(v => v / 255);

test('the packed hands are small and complete', async () => {
  assert.equal(raw.toString('latin1', 0, 4), 'HND1');
  assert.ok(packed.length < 320_000, `${packed.length} bytes`);
  for (const [mesh, { nv: points }] of [...robot.map((m, i) => [m, info.robot.meshes[i]]), [person, info.human]]) {
    assert.ok(mesh.position.every(v => Number.isFinite(v)) && mesh.normal.every(v => Number.isFinite(v)));
    assert.ok(mesh.index.every(i => i < points));
  }
  for (const { m, ao } of info.robot.inst) assert.ok(columns(data, ao, info.robot.meshes[m].nv, 2, 'thin').every(v => v >= 0 && v <= 60));
  for (let i = 0; i < nv; i++) assert.ok(Math.abs(share.slice(i * 4, i * 4 + 4).reduce((a, b) => a + b) - 1) < 1e-3);
  // Its fine lines come from a picture of the hand and the wrist, on which every point there has a place. The front is on the left half.
  const [from, bytes] = info.human.skin, picture = Buffer.from(data.subarray(from, from + bytes)), places = skinPlaces(data, info.human, person.position);
  assert.equal(picture.toString('latin1', 0, 4) + picture.toString('latin1', 8, 12), 'RIFFWEBP'); assert.equal(picture.readUInt32LE(4) + 8, bytes);
  for (let i = 0; i < nv; i++) { const [seen, across, down] = places.subarray(i * 3, i * 3 + 3), z = person.position[i * 3 + 2]; assert.ok(seen > 0 && seen <= 1 && across > 0 && across < 1 && down > 0 && (down < 1 || z < -50), `point ${i} at ${z.toFixed(0)} mm lies beside it: ${across}, ${down}`); }
  let front = 0, sure = 0; for (let i = 0; i < nv; i++) { const facing = person.normal[i * 3]; if (Math.abs(facing) > .9) { sure++; front += facing > 0 === places[i * 3 + 1] < .5; } } assert.ok(front / sure > .98, `${(front / sure * 100).toFixed(1)} % on the right half`);
  // The arm fades out before it ends.
  assert.ok(Math.min(...person.position.filter((_, i) => i % 3 === 2)) < -165);
});

/* ---- The contact model against MuJoCo ---- */
function replay(mode) {
  const run = runs[mode], body = createHandover(info), S = body.state, rows = [];
  let t = 2, letGo = null;
  while (t < 6.35) {
    if (t >= 2.2) {
      if (!S.attached) body.attach();
      if (mode === 'lift') S.hand[2] = .055 * Math.min(1, (t - 2.2) / 2); else S.hand[0] = -.045 * ease(t - 2.2);
    }
    if (S.letGo) { letGo ??= t; S.engaged = 1 - ease((t - letGo) / .12); }
    body.advance(.002); t += .002;
    const i = rows.length;
    if (i < run.t.length && t >= run.t[i]) {
      rows.push({ load: Math.abs(body.felt() - run.felt[i]), grip: Math.abs(S.grip - run.grip[i]), person: Math.abs(S.pull[2] - run.person[i][2]) });
    }
  }
  return { letGo, off: key => mean(rows.map(r => r[key])) };
}
/* The grip follows the load, so it may be off by that much more. */
const close = (off, most) => {
  for (const [key, limit] of Object.entries({ load: most, grip: most * RULE.gain, person: most })) {
    assert.ok(off(key) < limit, `${key}: ${off(key).toFixed(3)} N apart on average, at most ${limit.toFixed(3)} N`);
  }
};
test('a lift feels like it does in MuJoCo, and the robot lets go at the same moment', () => {
  const { letGo, off } = replay('lift');
  assert.ok(Math.abs(letGo - runs.lift.let_go) < .05, `${letGo} s, MuJoCo ${runs.lift.let_go} s`);
  close(off, .05);
});
test('a pull sideways feels like it does in MuJoCo, and neither lets go', () => {
  const { letGo, off } = replay('tug');
  assert.equal(letGo, null); assert.equal(runs.tug.let_go, null);
  // Under a steady pull MuJoCo's contacts creep a little and these do not, so the two drift apart slowly.
  close(off, .2);
});

/* ---- What a visitor can do ---- */
const settled = () => { const s = createStory(info); for (let i = 0; i < 40; i++) s.update(1 / 60); return s; };
/* Runs the story until something is true, and returns how long that took. */
function until(story, done, most = 8, each) {
  let t = 0;
  while (t < most) { each?.(t); story.update(1 / 60); t += 1 / 60; assert.ok(story.line in WORDS); if (done()) return t; }
  return Infinity;
}
const free = s => () => s.mode === 'free', holding = s => () => s.mode === 'hold' && !s.steps.length && !s.body.state.attached;
const away = s => length(s.body.cup().move) * 1000;
/* A drag to x, z in metres from where it began, in the given time. */
const drag = (s, x, z, time) => { s.act.grab(); return until(s, () => false, time, t => { const k = Math.min(1, (t + 1 / 60) / time); s.act.drag(x * k, z * k); }); };

test('the buttons take the cup, hand it back and tug at it', () => {
  const s = settled(), { state: S, felt } = s.body;
  assert.ok(Math.abs(felt() - weight) < .1, 'at rest the robot carries the whole cup');
  s.act.lift(); assert.ok(until(s, free(s)) < 4); until(s, () => false, 1.6);
  assert.ok(away(s) > 30, `the cup is only ${away(s).toFixed(0)} mm away`); assert.ok(S.push.every(v => v === 0), 'no finger still presses');
  const said = new Set(); s.act.give(); assert.ok(until(s, holding(s), 8, () => said.add(s.line)) < 6);
  assert.deepEqual([...said], ['free', 'back', 'touch', 'hold'], 'a hand that leaves is not announced as coming');
  until(s, () => false, 1); assert.ok(away(s) < 2, `the cup came back ${away(s).toFixed(1)} mm off`); assert.ok(Math.abs(felt() - weight) < .15);
  let most = 0; const usual = RULE.base + RULE.gain * weight;
  s.act.tug(); assert.ok(until(s, holding(s), 8, () => { most = Math.max(most, S.grip); assert.equal(s.mode, 'hold'); }) < 6);
  assert.ok(most > usual + 1, `the grip only rose from ${usual.toFixed(1)} to ${most.toFixed(1)} N`);
});
test('dragging up takes the cup, dragging sideways never does', () => {
  const up = settled(); drag(up, .01, .07, 1.4); assert.ok(up.mode === 'free' || until(up, free(up), 2) < 2);
  for (const x of [-.09, .09]) {
    const s = settled(); drag(s, x, .01, 1); until(s, () => false, 2); assert.equal(s.mode, 'hold', `pulled ${x > 0 ? 'right' : 'left'}`);
    s.act.drop(); assert.ok(until(s, holding(s)) < 3);
  }
});
test('a tap or a quick flick is carried out as it was meant', () => {
  const tap = settled(); tap.act.grab(); tap.update(1 / 60); tap.act.drop(); assert.ok(until(tap, free(tap)) < 4);
  const flick = settled(); drag(flick, 0, .06, .12); flick.act.drop(); assert.ok(until(flick, free(flick)) < 4);
  const side = settled(); drag(side, .07, 0, .12); side.act.drop(); let line = '';
  until(side, holding(side), 6, () => { if (side.line === 'tug') line = 'tug'; }); assert.equal(line, 'tug'); assert.equal(side.mode, 'hold');
});
test('a gesture counts wherever the hand is, and at the very moment the robot lets go', () => {
  // The demo has just put the hand on the cup when the visitor flicks it up.
  const flick = settled(); flick.act.tug(); until(flick, () => flick.line === 'tug'); until(flick, () => false, .5);
  drag(flick, 0, .06, .12); flick.act.drop(); assert.ok(until(flick, free(flick)) < 4, 'a flick with the hand on the cup');
  // The pointer is well above the robot when it lets go, although the cup still is not.
  const cut = settled(); drag(cut, 0, .06, .12); until(cut, () => cut.mode === 'free'); cut.act.drop(); until(cut, () => false, 2);
  assert.equal(cut.mode, 'free'); assert.ok(cut.body.cup().move[2] > .05, `the cup is ${(cut.body.cup().move[2] * 1000).toFixed(0)} mm up`);
});
test('no way of dragging breaks it', () => {
  let seed = 3; const chance = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const s = settled();
  for (let i = 0; i < 260; i++) {
    const what = chance();
    if (what < .5) { s.act.grab(); let x = 0, z = 0; for (let k = 0; k < 30 * chance(); k++) { x += (chance() - .5) * .04; z += (chance() - .4) * .04; s.act.drag(x, z); s.update(chance() < .1 ? .05 : 1 / 60); } }
    if (what < .4) s.act.drop(); else if (what > .9) s.act.tug(); else if (what > .8) s.act.give(); else if (what > .7) s.act.lift();
    until(s, () => false, chance());
    const { move, q } = s.body.cup();
    assert.ok([...move, ...q, ...s.joints, s.near].every(Number.isFinite), 'everything stays a number'); assert.ok(length(move) < .2, 'the cup stays in the picture');
  }
  s.act.drop(); s.act.give(); assert.ok(until(s, holding(s), 12) < 12); until(s, () => false, 2); assert.ok(away(s) < 2.5, `${away(s).toFixed(1)} mm off in the end`);
});

/* ---- The water ---- */
/* A visitor who has taken the cup and shakes it to and fro, so many times a second and so many metres each way. */
const shake = (s, times, far, time, each) => { s.act.grab(); until(s, () => false, time, t => { s.act.drag(-.02 + far * Math.sin(t * 2 * Math.PI * times), .012); each?.(); }); s.act.drop(); };
const taken = (options = {}) => { const s = createStory(info, options); for (let i = 0; i < 40; i++) s.update(1 / 60); s.act.lift(); until(s, () => false, 5); assert.equal(s.mode, 'free'); return s; };
/* The mean height of the surface as it is drawn. */
function depth(water) {
  const f = water.shape(), at = (i, j) => f[(i ? 1 + (i - 1) * AROUND + j % AROUND : 0) * 5 + 2]; let sum = 0, all = 0;
  for (let i = 1; i < RINGS.length; i++) for (let j = 0; j < AROUND; j++) { const a = RINGS[i] ** 2 - RINGS[i - 1] ** 2; sum += a * (at(i, j) + at(i, j + 1) + at(i - 1, j) + at(i - 1, j + 1)) / 4; all += a; }
  return sum / all;
}
test('neither the demo nor a button spills a drop, however fast the screen is', () => {
  for (const rate of [30, 60, 120]) for (const what of ['demo', 'lift', 'tug']) {
    const s = settled(); let highest = -1; s.act[what]();
    for (let t = 0; t < 16; t += 1 / rate) { if (what === 'lift' && Math.abs(t - 7) < .5 / rate) s.act.give(); s.update(1 / rate); highest = Math.max(highest, s.water.crest); }
    assert.equal(s.water.lost, 0, `${what} at ${rate} Hz`); assert.ok(highest < -.0018, `${what} at ${rate} Hz: ${(highest * 1000).toFixed(1)} mm from the rim`);
  }
});
test('carried gently the cup stays full, shaken it spills, and what is left weighs less', () => {
  const calm = taken(); shake(calm, .8, .04, 3); assert.equal(calm.water.lost, 0, 'a slow sway');
  const s = taken(), { water, body } = s, said = new Set(); let most = 0, worst = 0;
  shake(s, 3, .04, 1.6, () => { most = Math.max(most, water.count); said.add(s.line); worst = Math.max(worst, Math.abs(depth(water) - water.level)); });
  assert.ok(said.has('spill')); assert.ok(most > 200, `${most} drops`); until(s, () => false, 3);
  assert.ok(worst < .004, `the surface is drawn ${(worst * 1000).toFixed(1)} mm off what is left`);
  const gone = water.lost * DENSITY * 9.81; assert.ok(water.lost > 6e-5 && water.lost < 1.6e-4, `${(water.lost * 1e6).toFixed(0)} ml`);
  assert.ok(Math.abs(body.state.weight - (weight - gone)) < 1e-6); assert.ok(Math.abs(body.state.person - body.state.weight) < .08, 'the person carries what is left');
  assert.ok(Math.abs(depth(water) - water.level) < .0002 && Math.abs(water.level - (water.full - water.lost / water.area)) < 1e-9);
});
test('back in its hand the robot feels the cup fill up again, and the thread of water keeps clear of the person', () => {
  const s = taken(), { water, body } = s, S = body.state; shake(s, 3, .04, 1.2); s.act.give(); assert.ok(until(s, holding(s)) < 7); until(s, () => false, .2);
  const light = [body.felt(), S.grip]; let begun = false, before = light[0]; const said = new Set();
  const time = until(s, () => begun && !water.filling, 8, () => {
    said.add(s.line); if (!water.filling) return;
    begun = true; assert.ok(s.aside > .9 && s.near < .3, 'the hand has made room'); assert.ok(body.felt() > before - .05, 'the load only grows'); before = body.felt();
  });
  assert.ok(time < 5, `${time} s`); assert.ok(said.has('refill')); until(s, () => false, 1.5);
  assert.equal(water.lost, 0); assert.ok(Math.abs(body.felt() - weight) < .05 && body.felt() > light[0] + .3 && S.grip > light[1] + .4); assert.ok(s.aside < .05, 'and it comes back');
  // Whoever takes the cup meanwhile gets what is in it by then.
  const other = taken(); shake(other, 3, .04, 1.2); other.act.give(); until(other, () => other.water.filling, 12); until(other, () => false, .6); other.act.lift();
  assert.ok(until(other, free(other)) < 4); until(other, () => false, 2); assert.ok(other.water.lost > 1e-5 && !other.water.filling && other.aside < .05);
});
test('with reduced motion the water stays level and in the cup', () => {
  const s = taken({ calm: () => true }), { water, body } = s;
  shake(s, 3, .04, 1.5, () => {
    assert.equal(water.lost + water.count + water.stir, 0);
    // Whatever way the cup leans, the surface stays level in the room.
    const f = water.shape(), m = rigid([0, 0, 0], body.cup().q), n = unit(apply(m, [-f[3], -f[4], 1])); assert.ok(n[2] > .9995, `${(Math.acos(n[2]) * 57.3).toFixed(1)} degrees off`);
  });
});
test('spilt water sits on the robot, runs down, lets go and dries', () => {
  // A ball of 15 mm, 30 cm up, stands in for a finger.
  const position = [], normal = [], index = [], n = 24;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { const a = i / n * Math.PI, b = j / n * 2 * Math.PI, p = [Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)]; normal.push(...p); position.push(...p.map(v => v * .015)); }
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j; index.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
  const wet = createWet(); wet.add({ body: 4, world: rigid([0, 0, .3], [1, 0, 0, 0]), mesh: { position, normal, index } }); const out = new Float32Array((5 + BEADS) * 7), dripped = [], drop = 6e-9;
  wet.update(1 / 60, [[3, 0, 0, .315, drop]], () => {}); assert.equal(wet.count, 0, 'another body');
  let most = 0, ran = 0;
  for (let t = 0; t < 1.5; t += 1 / 60) {
    wet.update(1 / 60, [[4, .004, 0, .3146, drop], [4, -.006, .003, .3137, drop]], (p, r) => dripped.push([...p, r])); most = Math.max(most, wet.count); ran = Math.max(ran, wet.runs.length);
    const count = wet.write(out, 5, [0, -1, .3]); assert.ok(count >= 5 && count <= 5 + BEADS);
    for (let i = 5; i < count; i++) { const p = [...out.subarray(i * 7, i * 7 + 3)]; assert.ok(Math.abs(length([p[0], p[1], p[2] - .3]) - .015) < .0015, 'on the surface'); assert.ok(out[i * 7 + 3] > 0 && out[i * 7 + 3] < .0045); }
  }
  assert.ok(most > 8 && ran > 1, `${most} drops, ${ran} on their way`); assert.ok(dripped.length > 1, `${dripped.length} let go`);
  for (const p of dripped) assert.ok(p[2] < .2885, `one let go at ${((p[2] - .3) * 1000).toFixed(0)} mm`);
  for (let t = 0; t < 16; t += 1 / 60) wet.update(1 / 60, [], () => {}); assert.equal(wet.count, 0, 'dry again');
});

/* ---- Room for both hands ---- */
test('the person reaches the rim without touching the robot or going through the cup', () => {
  const { rt, rb, h } = info.cup, slope = Math.cos(Math.atan((rt - rb) / h));
  const wall = p => { const over = Math.max(p[2] - h, -p[2]), d = (Math.hypot(p[0], p[1]) - rb - (rt - rb) * p[2] / h) * slope; return over > 0 ? Math.hypot(Math.max(d, 0), over) : d; };
  // The robot as it holds the cup, every third point.
  const wrist = rigid(info.robot.p, info.robot.q), world = [], points = [];
  for (const b of info.robot.bodies) world.push(chain(b.up < 0 ? wrist : world[b.up], rigid(b.p, b.q), turn('z', b.j < 0 ? 0 : b.s * info.robot.held[b.j])));
  for (const link of info.robot.inst) {
    const at = multiply(world[link.b], rigid(link.p, link.q)), { position } = robot[link.m];
    for (let i = 0; i < position.length; i += 9) points.push(apply(at, position.subarray(i, i + 3)));
  }
  const { R, p } = info.human, rest = bones(info.human.rest).map(inverse), hand = { joints: new Float32Array(21) };
  const palm = new Float32Array([...[0, 1, 2].flatMap(c => [R[0][c] / 1000, R[1][c] / 1000, R[2][c] / 1000, 0]), ...p, 1]);
  for (const aside of [0, 1]) for (let near = 0; near <= 1.001; near += .1) {
    reach(info, near, hand, aside);
    const pose = bones(hand.joints).map((b, i) => chain(rigid(hand.p, [1, 0, 0, 0]), palm, b, rest[i]));
    let cup = 1, other = 1, stream = 1;
    for (let i = 0; i < nv; i += 2) {
      const v = person.position.subarray(i * 3, i * 3 + 3), at = [0, 0, 0];
      for (let k = 0; k < 4; k++) if (share[i * 4 + k]) apply(pose[bone[i * 4 + k]], v).forEach((x, c) => { at[c] += x * share[i * 4 + k]; });
      cup = Math.min(cup, wall(at)); if (at[2] > h) stream = Math.min(stream, Math.hypot(at[0] - .004, at[1] - .013));
      for (const q of points) { const d = (q[0] - at[0]) ** 2 + (q[1] - at[1]) ** 2 + (q[2] - at[2]) ** 2; if (d < other) other = d; }
    }
    other = Math.sqrt(other); if (aside && near < .15) assert.ok(stream > .015, `${near.toFixed(1)}: ${(stream * 1000).toFixed(1)} mm from the thread of water`);
    assert.ok(other > .006, `${near.toFixed(1)}: ${(other * 1000).toFixed(1)} mm from the robot`);
    // At the very end the fingertips rest on the wall and give a little.
    assert.ok(cup > (near > .95 ? -.004 : near > .85 ? -.0015 : 0), `${near.toFixed(1)}: ${(cup * 1000).toFixed(1)} mm from the cup`);
  }
});
