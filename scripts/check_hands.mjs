#!/usr/bin/env node
/* Checks the hands on the Research page without a browser: that both can make every gesture, that what the page says
 * about a gesture is true, that a robot's hand really follows, and what a camera and a wristband make of a hand together.
 * Run with: node scripts/check_hands.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';

const file = name => fs.readFileSync(new URL(name, import.meta.url));
// Browsers know these files as modules from the page. Node wants a package that says so, so it reads a copy.
const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'hands-')); process.on('exit', () => fs.rmSync(copy, { recursive: true, force: true }));
for (const name of ['handover', 'hands']) fs.cpSync(new URL(`../assets/js/${name}/`, import.meta.url), path.join(copy, name), { recursive: true });
fs.writeFileSync(path.join(copy, 'package.json'), '{"type":"module"}');
const load = name => import(pathToFileURL(path.join(copy, name)));
const { SCENES, createHands, place, recognise } = await load('hands/acts.js'), { GESTURES, PERSONS, ROBOTS, bendPerson, bendRobot } = await load('hands/poses.js'), { SEATS, SENSORS, bandShape, cameraShape, rodShape } = await load('hands/sensors.js'), { KEPT, createSignals } = await load('hands/signals.js');
const { TIPS, bones, unpack } = await load('handover/shapes.js'), { apply, length, sub } = await load('handover/space.js');
const raw = zlib.gunzipSync(file('../assets/models/handover/hands.bin.gz')), { info } = unpack(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), STEP = 1 / 60;

/* Lowest and highest angle of each joint: a thumb, then index to little finger. The robot's come from the model of the
 * Sharpa Wave in MuJoCo Menagerie. The person's are what a relaxed hand reaches without help. */
const finger = [[-.1745, 1.5708], [-.3491, .3491], [0, 1.7453], [0, 1.3963]], LIMITS = {
  robot: [[-.1745, 1.9199], [-.3491, .3491], [-.5236, 1.3963], [-.3491, .3491], [0, 1.7453], ...finger, ...finger, ...finger, [0, .2618], ...finger],
  person: [[-.6, 1.3], [-.6, .6], [-.5, .5], [-.2, 1], [-.2, 1.4], ...Array(4).fill([[-.35, 1.6], [-.45, .45], [0, 1.9], [-.1, 1.4]]).flat()],
};
const within = (q, limits, what) => q.forEach((v, i) => assert.ok(v >= limits[i][0] - 1e-3 && v <= limits[i][1] + 1e-3, `${what}: joint ${i} at ${v.toFixed(3)}, allowed ${limits[i]}`));
/* The 21 points a hand tracker reports: the wrist, then base to tip of each finger, thumb first. Metres. */
const landmarks = q => { const pose = bones(q); return [[0, 0, 0], ...TIPS.flatMap(([bone, tip]) => [bone - 2, bone - 1, bone].map(b => apply(pose[b], [0, 0, 0])).concat([apply(pose[bone], tip)]))].map(p => p.map(v => v / 1000)); };
const NAMES = { five: 'Open hand', open: 'Open hand', one: 'Pointing', two: 'Two fingers', three: 'Three fingers', four: 'Four fingers', fist: 'Fist', pinch: 'Pinch' };
/* Where the camera hangs on a stage of 1122 by 580 pixels, and how far something is to the right, for the visitor. */
const ROOM = [.36, .635, .06, 1], EYE = [.72, .185], RIGHT = place([1, 0]), aside = m => m[12] * RIGHT[0] + m[13] * RIGHT[1], look = hands => hands.camera(EYE, ROOM, 1122 / 580, STEP);
const hand = hands => { const pose = bones(hands.person.joints); return Math.max(...TIPS.map(([bone, tip]) => { const p = apply(hands.person.at, apply(pose[bone], tip)); return p[0] * RIGHT[0] + p[1] * RIGHT[1]; })); };
const run = (hands, seconds, each) => { for (let i = 0; i < seconds * 60; i++) { hands.update(STEP, true); each?.(i * STEP); } };

test('both hands can make every gesture, also with fingers bent by a visitor', () => {
  for (const name of Object.keys(GESTURES)) for (let k = 0; k < 32; k++) { const bends = [0, 1, 2, 3, 4].map(i => k >> i & 1); within(bendPerson(Float32Array.from(PERSONS[name]), bends), LIMITS.person, `person, ${name}, bent ${bends}`); within(bendRobot(Float32Array.from(ROBOTS[name]), bends), LIMITS.robot, `robot, ${name}, bent ${bends}`); }
});
test('bending one finger moves that finger and no other', () => {
  const parts = { person: [[0, 5], [5, 9], [9, 13], [13, 17], [17, 21]], robot: [[0, 5], [5, 9], [9, 13], [13, 17], [18, 22]] };
  for (const [who, table, bend] of [['person', PERSONS, bendPerson], ['robot', ROBOTS, bendRobot]]) for (let i = 0; i < 5; i++) { const q = bend(Float32Array.from(table.open), [0, 1, 2, 3, 4].map(k => +(k === i))), moved = [...q.keys()].filter(j => Math.abs(q[j] - table.open[j]) > 1e-6), [from, to] = parts[who][i]; assert.ok(moved.length >= 3 && moved.every(j => j >= from && j < to), `${who}, finger ${i}: joints ${moved}`); }
});
test('the page names a gesture correctly from its 21 landmarks', () => {
  for (const [gesture, name] of Object.entries(NAMES)) assert.equal(recognise(landmarks(PERSONS[gesture])), name, gesture);
  const points = landmarks(PERSONS.pinch); assert.ok(length(sub(points[4], points[8])) < .024, 'In a pinch the thumb meets the index finger'); for (const other of [12, 16, 20]) assert.ok(length(sub(points[4], points[other])) > .05);
});
test('every gesture on the page has a button, and the other way round', () => {
  const markup = file('../_includes/direction-hands.liquid').toString(), buttons = markup.match(/gestures = '([^']+)'/)[1].split(',').map(pair => pair.split(':')[0]);
  assert.deepEqual([...buttons].sort(), [...SCENES.follow.plays].sort()); for (const scene of Object.values(SCENES)) for (const gesture of scene.plays) assert.ok(NAMES[gesture], gesture); assert.ok(markup.includes(`pair[0] == '${SCENES.follow.plays[0]}'`), 'The first gesture is the one that is chosen in the markup');
});
test('by themselves the hands go through all gestures, and the robot follows a moment later', () => {
  const hands = createHands(info, 'follow'), seen = new Set(); let late = 0;
  run(hands, 12, () => { seen.add(recognise(landmarks(hands.person.joints))); assert.ok([...hands.robot.joints, ...hands.robot.at, ...hands.person.at].every(Number.isFinite)); const gap = Math.abs(hands.robot.joints[7] - ROBOTS[hands.cue][7]); late = Math.max(late, gap); });
  for (const name of ['Two fingers', 'Pinch', 'Pointing', 'Fist', 'Open hand']) assert.ok(seen.has(name), `It never shows ${name}`);
  hands.chosen = 'pinch'; run(hands, 2); hands.robot.joints.forEach((v, i) => assert.ok(Math.abs(v - ROBOTS.pinch[i]) < .02, `joint ${i} of the robot is still ${Math.abs(v - ROBOTS.pinch[i])} away`));
  hands.touched = 5; hands.bends = [0, 1, 0, 0, 0]; run(hands, 1); assert.ok(hands.reached[1] > .7 && hands.reached[2] < .1 && hands.robot.joints[7] > 1.2, 'A finger bent by the visitor bends on both hands');
  hands.touched = 0; run(hands, 2); assert.equal(hands.cue, 'pinch', 'Afterwards the chosen gesture comes back');
});
test('paused, nothing goes on by itself, but a choice still counts', () => {
  const hands = createHands(info, 'follow'); for (let i = 0; i < 300; i++) hands.update(STEP, false); assert.equal(hands.cue, SCENES.follow.plays[0]); assert.equal(hands.clock, 0); hands.chosen = 'fist'; for (let i = 0; i < 120; i++) hands.update(STEP, false); assert.ok(hands.reached.slice(1).every(v => v > .9));
});
test('the wristband is a closed, well-formed shape with eight sensors around the wrist', () => {
  const { position, normal, material, index } = bandShape(), points = position.length / 3; assert.equal(SEATS.length, SENSORS); assert.ok(points < 65536 && index.length % 3 === 0 && index.every(i => i < points)); assert.equal(material.length, points);
  for (let i = 0; i < points; i++) { const at = position.subarray(i * 3, i * 3 + 3), out = Math.hypot(at[0], at[1]); assert.ok(Math.abs(length(normal.subarray(i * 3, i * 3 + 3)) - 1) < 1e-3, `normal ${i}`); assert.ok(out < .042 && out > .018 && Math.abs(at[2]) < .014, `point ${i} is off the wrist: ${at}`); }
});
test('muscles answer to movement: quiet at rest, loud while the hand closes', () => {
  const signals = createSignals(), open = [0, 0, 0, 0, 0], shut = [1, 1, 1, 1, 1], size = () => signals.muscles.reduce((sum, line) => { for (let i = 0; i < 24; i++) sum += Math.abs(line[(signals.head - i + KEPT) % KEPT]); return sum; }, 0);
  for (let i = 0; i < 300; i++) signals.update(STEP, open, [0, 0, 0]); const quiet = size(); for (let i = 1; i <= 18; i++) signals.update(STEP, open.map(() => i / 18), [0, 0, 0]); assert.ok(size() > quiet * 2.5, `${quiet.toFixed(2)} at rest, ${size().toFixed(2)} while closing`);
  // Those on the back of the forearm hear fingers straighten, those on the palm's side hear them bend.
  for (let i = 0; i < 300; i++) signals.update(STEP, shut, [0, 0, 0]); assert.ok(signals.level[0] > signals.level[3] && signals.level[6] > signals.level[5]);
});
test('the camera is a closed, well-formed shape that ends at its lens', () => {
  for (const [name, shape, far] of [['camera', cameraShape(), .04], ['rod', rodShape(), .35]]) {
    const { position, normal, material, index } = shape, points = position.length / 3; assert.ok(points < 65536 && index.length % 3 === 0 && index.every(i => i < points), name); assert.equal(material.length, points);
    for (let i = 0; i < points; i++) { assert.ok(Math.abs(length(normal.subarray(i * 3, i * 3 + 3)) - 1) < 1e-3, `${name}, normal ${i}`); assert.ok(length(position.subarray(i * 3, i * 3 + 3)) < far, `${name}, point ${i}`); }
  }
  const { position, material } = cameraShape(), glass = [...material.keys()].filter(i => material[i] === 5); assert.ok(glass.length > 100); const front = Math.max(...glass.map(i => position[i * 3 + 2])), rim = Math.max(...[...material.keys()].filter(i => material[i] !== 5).map(i => position[i * 3 + 2])); assert.ok(Math.abs(front - rim) < .001, 'The glass ends about level with its rim');
});
test('the camera and the wristband read the hand at the same time, from the first moment', () => {
  const hands = createHands(info, 'sense'); assert.deepEqual(hands.sensors, { camera: true, band: true }); assert.ok(hands.band && look(hands)); assert.deepEqual(hands.shown, { camera: 1, band: 1 });
  assert.ok(hands.signals.muscles.every(line => line.filter(v => v !== 0).length > KEPT * .9), 'There is a past from the start');
  run(hands, 12, () => { for (const line of [...hands.signals.muscles, ...hands.signals.motion]) assert.ok(Math.abs(line[hands.signals.head]) < 12); const { body } = look(hands); assert.ok(aside(body) > hand(hands) + .02, 'The camera stands beside the hand, not in front of it'); });
  // It looks at the palm, from about a hand's length away.
  const { body } = look(hands), at = [body[12], body[13], body[14]], palm = apply(hands.person.at, apply(bones(hands.person.joints)[8], [0, 0, 0])), way = sub(palm, at), along = [body[8], body[9], body[10]].reduce((sum, v, i) => sum + v * way[i], 0) / length(way);
  assert.ok(along > .995, `It looks past the palm: ${along}`); assert.ok(length(way) > .1 && length(way) < .3, `It is ${length(way)} m away`);
});
test('either sensor can be taken away and comes back, and the other one goes on', () => {
  for (const [gone, stays] of [['camera', 'band'], ['band', 'camera']]) {
    const hands = createHands(info, 'sense'), there = { camera: () => !!look(hands), band: () => !!hands.band }; run(hands, 1); hands.sensors[gone] = false; run(hands, 2.5, () => assert.ok(there[stays](), `${stays} stays`)); assert.equal(there[gone](), false, `${gone} is gone`); assert.ok(hands.shown[gone] < .01 && hands.shown[stays] > .99);
    hands.sensors[gone] = true; run(hands, 2.5); assert.ok(there.camera() && there.band()); assert.ok(hands.shown.camera > .99 && hands.shown.band > .99);
  }
  const hands = createHands(info, 'sense'); hands.sensors.camera = hands.sensors.band = false; run(hands, 2.5); assert.ok(!look(hands) && !hands.band); assert.ok(createHands(info, 'follow').band === null, 'The other scene has no sensors');
});
test('nothing jumps, whatever is asked at whatever moment', () => {
  let seed = 7; const chance = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (const kind of ['follow', 'sense']) { const hands = createHands(info, kind), seen = {}; let last = null; run(hands, 40, () => { if (chance() < .05) hands.chosen = kind === 'follow' ? SCENES.follow.plays[Math.floor(chance() * 5)] : null; if (chance() < .04) hands.sensors[chance() < .5 ? 'band' : 'camera'] = chance() < .5; if (chance() < .05) { hands.touched = chance(); hands.bends = hands.bends.map(() => +(chance() < .4)); } const now = [...hands.person.joints]; if (last) now.forEach((v, i) => assert.ok(Math.abs(v - last[i]) < .22, `${kind}: joint ${i} jumps by ${Math.abs(v - last[i])}`)); last = now;
    // The two sensors move as calmly, on their way in and out as well.
    if (kind === 'sense') for (const [name, m] of [['band', hands.band], ['camera', look(hands)?.body]]) { const was = seen[name]; if (m && was) for (const i of [12, 13, 14]) assert.ok(Math.abs(m[i] - was[i]) < .02, `the ${name} jumps by ${Math.abs(m[i] - was[i])} m`); seen[name] = m && [...m]; } }); }
});
