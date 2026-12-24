#!/usr/bin/env node
/* Checks the robot arm on the Research page without a browser: the packed files, the contact model against the one the
 * policies were trained on, the joints of the arm, and what the policies really achieve in the flow visitors see.
 * Run with: node scripts/check_insertion.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';

const file = name => fs.readFileSync(new URL(name, import.meta.url));
// Browsers know these files as modules from the page. Node wants a package that says so, so it reads a copy.
const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'insertion-'));
process.on('exit', () => fs.rmSync(copy, { recursive: true, force: true }));
for (const name of ['handover', 'insertion']) fs.cpSync(new URL(`../assets/js/${name}/`, import.meta.url), path.join(copy, name), { recursive: true });
fs.writeFileSync(path.join(copy, 'package.json'), '{"type":"module"}');
const load = name => import(pathToFileURL(path.join(copy, name)));
const { STEP, act, advance, createPeg, tip } = await load('insertion/peg.js');
const { createArm } = await load('insertion/arm.js'), { createTask } = await load('insertion/task.js'), { network } = await load('insertion/policy.js');
const { blockShape, boardShape, pegShape } = await load('insertion/shapes.js'), { columns, decode, unpack } = await load('handover/shapes.js');

const open = name => { const packed = file(`../assets/models/insertion/${name}`), raw = zlib.gunzipSync(packed); return { size: packed.length, magic: raw.toString('latin1', 0, 4), ...unpack(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)) }; };
const model = open('arm.bin.gz'), kept = open('policies.bin.gz'), curve = JSON.parse(file('../_data/insertion.json'));
const HOLES = [[.07, .0005], [0, .00025], [-.07, .0001]].map(([x, gap]) => ({ x, gap, R: .012 + gap, hc: .0008, H: .028 })), CENTRE = [.5, .02, .04];
/* The same chances every time */
const dice = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const policy = (sense, at) => network(kept.data, kept.info.sets[sense].at(at).at, kept.info.hidden);
function play({ sense = 'touch', at = -1, seconds, seed = 1, meddle = () => {} }) {
  const task = createTask({ holes: HOLES, top: .04, centre: CENTRE, random: dice(seed) }), score = { won: 0, tried: 0, force: 0, phases: new Set() };
  task.policy = policy(sense, at); task.touch = sense === 'touch'; task.ended = won => { score.tried++; score.won += won; }; task.reset(0);
  for (let i = 0; i < seconds * 60; i++) { meddle(task, i / 60); task.update(1 / 60); score.phases.add(task.phase); score.force = Math.max(score.force, task.force); assert.ok(task.s.p.every(Number.isFinite), `lost the arm after ${i / 60} s`); }
  return { ...score, task };
}

test('the packed arm is small and complete', () => {
  assert.equal(model.magic, 'ARM1'); assert.ok(model.size < 200_000, `${model.size} bytes`); let faces = 0;
  for (const mesh of model.info.meshes) {
    const { position, normal, index } = decode(model.data, mesh); faces += mesh.nf; assert.ok(index.every(i => i < mesh.nv), mesh.body); assert.ok(position.every(v => Math.abs(v) < .5), mesh.body);
    for (let i = 0; i < normal.length; i += 3) assert.ok(Math.abs(Math.hypot(normal[i], normal[i + 1], normal[i + 2]) - 1) < 1e-5);
    assert.ok(columns(model.data, mesh.ao, mesh.nv, 1, 'thin').every(v => v >= 0 && v <= 60)); assert.ok(columns(model.data, mesh.mat, mesh.nv, 1, 'raw').every(v => v < 4));
  }
  assert.ok(faces > 18_000 && faces < 32_000, `${faces} faces`); assert.equal(model.info.links.filter(link => link.axis).length, 9);
});

test('the shapes made in the browser are closed and light', () => {
  for (const mesh of [pegShape({ r: .012, pc: .0008, L: .06 }), boardShape({ size: [.24, .11, .04], round: .008, holes: HOLES }), ...HOLES.map(hole => blockShape(hole, { w: .16, d: .03, t: .07 }))]) {
    const count = mesh.position.length / 3; assert.ok(count < 9_000 && mesh.index.every(i => i < count) && mesh.position.every(Number.isFinite)); assert.equal(mesh.stuff.length, count); assert.equal(mesh.open.length, count);
  }
});

test('the browser and the simulator it learned in agree', () => {
  let place = 0, angle = 0, force = 0, touched = 0;
  JSON.parse(file('./insertion/fixture.json')).forEach((run, k) => {
    const s = createPeg(run.gap), [x, y, a, b] = run.start; s.th = [a, b]; s.tt = [a, b]; s.goalt = [a, b]; s.p = [x + s.L * b, y - s.L * a, s.L + .004]; s.tp = [...s.p]; s.goal = [...s.p];
    for (let t = 0; t < 80; t++) {
      const at = tip(s); if (k === 1) { s.ext[0] = t >= 12 && t < 20 ? 9 : 0; s.ext[1] = t >= 12 && t < 20 ? -4 : 0; } if (k === 2) s.hv[0] = t >= 15 && t < 22 ? .03 : 0;
      act(s, [-(at[0] - s.h[0]) / .003, -(at[1] - s.h[1]) / .003, t < 60 ? -.8 : .9, -s.th[0] / .03 + .3 * Math.sin(.9 * t), -s.th[1] / .03 + .3 * Math.sin(.9 * t + 1)]);
      advance(s, 0, 37); advance(s, 37); if (t % 4 < 3) continue;
      const c = run.steps[(t - 3) / 4]; touched += Math.hypot(...s.F) > .5; [...s.p, ...s.th, ...s.F, ...s.M].forEach((v, i) => { const off = Math.abs(v - c[i]); if (i < 3) place = Math.max(place, off); else if (i < 5) angle = Math.max(angle, off); else force = Math.max(force, off); });
    }
  });
  assert.ok(touched > 25, `only ${touched} moments of contact`); assert.ok(place < 1e-8 && angle < 1e-8 && force < 1e-4, `${place} m, ${angle} rad, ${force} N`);
});

test('the arm reaches every place on the table, within its joints', () => {
  const arm = createArm(model.info), yaw = -60 * Math.PI / 180, X = [Math.cos(yaw), Math.sin(yaw), 0]; arm.reach([.5, .02, .1], X, [0, 0, -1], .0122, 60); let worst = 0;
  for (let i = 0; i < 600; i++) {
    const t = i / 60, p = [.5 + .15 * Math.sin(t * 1.3), .02 + .12 * Math.sin(t * .9 + 1), .125 + .055 * Math.sin(t * 2.1)], tilt = .05 * Math.sin(t * 3); worst = Math.max(worst, arm.reach(p, [X[0] * Math.cos(tilt), X[1], -X[0] * Math.sin(tilt)], [-Math.sin(tilt), 0, -Math.cos(tilt)], .0122));
    model.info.links.filter(link => link.axis && !link.slide).forEach((link, k) => assert.ok(arm.q[k] > link.range[0] && arm.q[k] < link.range[1], link.body));
  }
  assert.ok(worst < 2e-4, `${worst} m off`);
});

test('the policies do on this page what the curve says', () => {
  assert.ok(kept.size < 60_000, `${kept.size} bytes`);
  for (const sense of ['touch', 'camera']) {
    const set = kept.info.sets[sense]; assert.deepEqual(curve[sense].stops, set.map(({ hours, won }) => ({ hours, won: won[2] }))); assert.ok(set.every((item, i) => !i || item.hours > set[i - 1].hours)); assert.equal(set[0].won[2], 0);
    const last = play({ sense, seconds: 700, seed: 7 }), first = play({ sense, at: 0, seconds: 60 }), claim = set.at(-1).won.reduce((a, b) => a + b) / 3;
    assert.ok(last.tried > 90, `${last.tried} attempts`); assert.ok(Math.abs(last.won / last.tried - claim) < .06, `${sense}: ${last.won} of ${last.tried}, the curve says ${claim}`); assert.equal(first.won, 0); assert.ok(last.force < 40, `${last.force} N`); assert.equal(last.phases.size, 4);
  }
  // Half way up the curve about half of the attempts work here too
  const set = kept.info.sets.touch, middle = set.findIndex(item => item.won[1] > .2 && item.won[1] < .85), some = play({ at: middle, seconds: 900, seed: 3 }), claim = set[middle].won.reduce((a, b) => a + b) / 3;
  assert.ok(Math.abs(some.won / some.tried - claim) < .16, `${some.won} of ${some.tried}, the curve says ${claim}`);
});

test('it recovers when somebody moves the block or pushes the arm', () => {
  const random = dice(5); let next = 1.5;
  const { won, tried, force, task } = play({ seconds: 300, seed: 11, meddle(task, t) {
    task.push = t % 7 > 3 && t % 7 < 3.6 ? [18 * Math.sin(t), 18 * Math.cos(t), 6] : [0, 0, 0];
    if (t > next) { next = t + 2.7; task.wants(0, .43 + .16 * random()); task.wants(1, -.09 + .21 * random()); if (random() < .3) task.go(Math.floor(random() * 3)); }
  } });
  assert.ok(won > 25 && won / tried > .9, `${won} of ${tried}`); assert.ok(force < 90, `${force} N`); assert.ok(task.board[0] > .42 && task.board[0] < .6);
  // A longer frame changes nothing: the time in between is simulated in full.
  const task2 = createTask({ holes: HOLES, top: .04, centre: CENTRE, random: dice(1) }); let won2 = 0; task2.policy = policy('touch', -1); task2.ended = ok => { won2 += ok; }; task2.reset(0); for (let i = 0; i < 60 / .045; i++) task2.update(.045); assert.ok(won2 >= 10, `${won2}`); assert.ok(STEP === .05);
});
