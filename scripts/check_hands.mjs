#!/usr/bin/env node
/* Checks the hands on the Research page without a browser: that both can make every gesture, that what the page says
 * about a gesture is true, what a camera and a wristband make of a hand, and that the robot's hand does what they saw
 * once it has arrived, and nothing without them.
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
const { SCENE, createHands, place, recognise } = await load('hands/acts.js'), { GESTURES, PERSONS, ROBOTS, bendPerson, bendRobot } = await load('hands/poses.js'), { SEATS, SENSORS, bandShape, cameraShape, rodShape } = await load('hands/sensors.js'), { KEPT, RATE, SPAN, TRAVEL, createSignals } = await load('hands/signals.js');
const { TIPS, bones, columns, decode, unpack } = await load('handover/shapes.js'), { apply, length, sub } = await load('handover/space.js'), STEP = 1 / 60;

/* Lowest and highest angle of each joint: a thumb, then index to little finger. The robot's come from the model of the
 * Sharpa Wave in MuJoCo Menagerie. The person's are what a hand reaches without help, as in scripts/handover/person.py. */
const finger = [[-.1745, 1.5708], [-.3491, .3491], [0, 1.7453], [0, 1.3963]], LIMITS = {
  robot: [[-.1745, 1.9199], [-.3491, .3491], [-.5236, 1.3963], [-.3491, .3491], [0, 1.7453], ...finger, ...finger, ...finger, [0, .2618], ...finger],
  person: [[-.5, .9], [-.6, .6], [-.85, .5], [-.2, .95], [-.1, 1.2], ...Array(4).fill([[-.35, 1.5], [-.3, .3], [0, 1.85], [0, 1.2]]).flat()],
};
const within = (q, limits, what) => q.forEach((v, i) => assert.ok(v >= limits[i][0] - 1e-3 && v <= limits[i][1] + 1e-3, `${what}: joint ${i} at ${v.toFixed(3)}, allowed ${limits[i]}`));
/* The 21 points a hand tracker reports: the wrist, then base to tip of each finger, thumb first. Metres. */
const landmarks = q => { const pose = bones(q); return [[0, 0, 0], ...TIPS.flatMap(([bone, tip]) => [bone - 2, bone - 1, bone].map(b => apply(pose[b], [0, 0, 0])).concat([apply(pose[bone], tip)]))].map(p => p.map(v => v / 1000)); };
const NAMES = { open: 'Open hand', one: 'Pointing', two: 'Two fingers', fist: 'Fist', pinch: 'Pinch' };
/* Where the camera hangs on a stage of 1122 by 580 pixels, and how far something is to the right, for the visitor. */
const ROOM = [.374, .998, .07, 1], EYE = [.61, .15], RIGHT = place([1, 0]), aside = m => m[12] * RIGHT[0] + m[13] * RIGHT[1], look = hands => hands.camera(EYE, ROOM, 1122 / 580, STEP);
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
  // Also when it is the visitor who bends them.
  for (const [bends, name] of [[[1, 0, 0, 0, 0], 'Four fingers'], [[1, 1, 0, 0, 0], 'Three fingers'], [[1, 0, 0, 1, 1], 'Two fingers'], [[1, 0, 1, 1, 1], 'Pointing'], [[0, 0, 0, 0, 1], 'Four fingers'], [[1, 1, 1, 1, 1], 'Fist']]) assert.equal(recognise(landmarks(bendPerson(Float32Array.from(PERSONS.open), bends))), name, `bent ${bends}`);
});
test('by themselves the hands go through all gestures, and each of them has a name', () => {
  const hands = createHands(), seen = new Set(); for (const gesture of SCENE.plays) assert.ok(NAMES[gesture] && GESTURES[gesture] && ROBOTS[gesture], gesture);
  run(hands, 14, () => { seen.add(recognise(landmarks(hands.person.joints))); assert.ok([...hands.robot.joints, ...hands.robot.at, ...hands.person.at].every(Number.isFinite)); }); for (const gesture of SCENE.plays) assert.ok(seen.has(NAMES[gesture]), `It never shows ${NAMES[gesture]}`);
});
/* How far the robot is from a gesture: the joint that is furthest away. */
const away = (hands, gesture) => Math.max(...hands.robot.joints.map((v, i) => Math.abs(v - ROBOTS[gesture][i])));
test('the robot makes a gesture once it has arrived, not before', () => {
  const hands = createHands(); assert.ok(away(hands, SCENE.plays[0]) < .02, 'At first both show the same');
  for (let turn = 0; turn < SCENE.plays.length; turn++) {
    const was = hands.cue; while (hands.cue === was) hands.update(STEP, true); run(hands, TRAVEL - .05); assert.ok(away(hands, was) < .02, `${hands.cue}: the robot moves ${away(hands, was).toFixed(3)} before it can know`);
    run(hands, .85); assert.ok(away(hands, hands.cue) < .02, `${hands.cue}: the robot is still ${away(hands, hands.cue).toFixed(3)} away`);
  }
});
test('a finger bent by the visitor bends on both hands, first on the person', () => {
  const hands = createHands(); hands.touched = 3; hands.bends = [0, 1, 0, 0, 0]; run(hands, TRAVEL - .1); assert.ok(hands.reached[1] > .7 && hands.reached[2] < .1, `The person's fingers are at ${hands.reached}`); assert.ok(hands.robot.joints[7] < .4, 'The robot cannot know yet'); run(hands, .8); assert.ok(hands.robot.joints[7] > 1.2 && hands.robot.joints[11] < .4, `The robot's fingers are at ${hands.robot.joints[7]} and ${hands.robot.joints[11]}`);
  hands.touched = 0; const seen = new Set(); run(hands, 8, () => seen.add(hands.cue)); assert.ok(seen.size > 2, 'Afterwards it goes on by itself');
});
test('paused, nothing goes on by itself, but a finger still counts', () => {
  const hands = createHands(), start = hands.clock; for (let i = 0; i < 300; i++) hands.update(STEP, false); assert.equal(hands.cue, SCENE.plays[0]); assert.equal(hands.clock, start); hands.touched = 9; hands.bends = [1, 1, 1, 1, 1]; for (let i = 0; i < 150; i++) hands.update(STEP, false); assert.ok(hands.reached.slice(1).every(v => v > .7), `${hands.reached}`); assert.ok([7, 11, 15, 20].every(k => hands.robot.joints[k] > 1.2), 'The robot follows as well');
});
test('without a sensor the robot knows nothing and lets its fingers rest', () => {
  const hands = createHands(); hands.sensors.camera = false; run(hands, 9, () => assert.ok(hands.sensors.band)); const was = hands.cue; while (hands.cue === was) hands.update(STEP, true); run(hands, TRAVEL + .8); assert.ok(away(hands, hands.cue) < .02, 'One of the two is enough');
  hands.sensors.band = false; run(hands, TRAVEL - .05); assert.ok(away(hands, 'rest') > .05, 'What is on its way still arrives'); run(hands, 1); run(hands, 6, () => assert.ok(away(hands, 'rest') < .02, 'It rests, whatever the person does'));
  hands.sensors.camera = true; run(hands, 1.2); const now = hands.cue; while (hands.cue === now) hands.update(STEP, true); run(hands, TRAVEL + .8); assert.ok(away(hands, hands.cue) < .02, 'It follows again'); assert.ok(away(createHands({ camera: false, band: false }), 'rest') < .02, 'Also when both are off from the start');
});
test('the wristband is a closed, well-formed shape with eight sensors around the wrist', () => {
  const { position, normal, material, index } = bandShape(), points = position.length / 3; assert.equal(SEATS.length, SENSORS); assert.ok(points < 65536 && index.length % 3 === 0 && index.every(i => i < points)); assert.equal(material.length, points);
  for (let i = 0; i < points; i++) { const at = position.subarray(i * 3, i * 3 + 3), out = Math.hypot(at[0], at[1]); assert.ok(Math.abs(length(normal.subarray(i * 3, i * 3 + 3)) - 1) < 1e-3, `normal ${i}`); assert.ok(out < .042 && out > .018 && Math.abs(at[2]) < .014, `point ${i} is off the wrist: ${at}`); }
});
test('the strap lies on the wrist: nowhere inside it, nowhere far off, and it turns with the arm', () => {
  const raw = zlib.gunzipSync(file('../assets/models/handover/hands.bin.gz')), { info: { human }, data } = unpack(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), { position } = decode(data, human), bone = columns(data, human.bone, human.nv, 4, 'raw'), share = columns(data, human.weight, human.nv, 4, 'raw');
  const { hands, worn } = (() => { const hands = createHands(); run(hands, 3); const at = hands.person.at, along = [0, 1, 2].reduce((sum, i) => sum - (hands.band[12 + i] - at[12 + i]) * hands.person.arm[i], 0); return { hands, worn: along }; })();
  // The strap is convex, so its tangents say how far inside it something is. The model is a right hand, the page shows a left one.
  const band = bandShape(), inner = [...band.material.keys()].filter(i => band.material[i] === 4).map(i => [band.position.subarray(i * 3, i * 3 + 3), band.normal.subarray(i * 3, i * 3 + 3)]).filter(([p, n]) => Math.abs(n[2]) < .01 && p[0] * n[0] + p[1] * n[1] < 0), gaps = [];
  for (let i = 0; i < human.nv; i++) {
    const [x, y, z] = position.subarray(i * 3, i * 3 + 3); if (Math.abs(z / 1000 - worn) > .0082) continue;
    for (let k = 0; k < 4; k++) assert.ok(!share[i * 4 + k] || bone[i * 4 + k] === 0, 'Under the strap the skin goes with the forearm alone');
    gaps.push(Math.min(...inner.map(([p, n]) => (x / 1000 - p[0]) * n[0] + (-y / 1000 - p[1]) * n[1])) * 1000);
  }
  assert.ok(gaps.length > 80 && Math.min(...gaps) > -.25, `the skin comes through by ${-Math.min(...gaps)} mm`); assert.ok(Math.max(...gaps) < 2.5 && gaps.reduce((a, b) => a + b) / gaps.length < 1.2, `the strap stands off by ${Math.max(...gaps)} mm`);
  // Seen from the hand it stays where it is, however the wrist turns about the arm.
  run(hands, 12, () => { const b = hands.band, a = hands.person.at, palm = [a[0], a[1], a[2]].reduce((sum, v, i) => sum + v * 1000 * b[i], 0); assert.ok(palm > .97, `the palm and the strap face ${palm}`); });
});
test('muscles answer to movement: quiet at rest, loud while the hand closes', () => {
  const signals = createSignals(), open = [0, 0, 0, 0, 0], shut = [1, 1, 1, 1, 1], size = () => signals.muscles.reduce((sum, line) => { for (let i = 0; i < 24; i++) sum += Math.abs(line[(signals.head - i + KEPT) % KEPT]); return sum; }, 0);
  for (let i = 0; i < 300; i++) signals.update(STEP, open, [0, 0, 0]); const quiet = size(); for (let i = 1; i <= 18; i++) signals.update(STEP, open.map(() => i / 18), [0, 0, 0]); assert.ok(size() > quiet * 2.5, `${quiet.toFixed(2)} at rest, ${size().toFixed(2)} while closing`);
  // Those on the back of the forearm hear fingers straighten, those on the palm's side hear them bend.
  for (let i = 0; i < 300; i++) signals.update(STEP, shut, [0, 0, 0]); assert.ok(signals.level[0] > signals.level[3] && signals.level[6] > signals.level[5]);
});
test('the lines say how far each finger is bent, and what they carry arrives when the robot does it', () => {
  const hands = createHands(), { signals } = hands; assert.equal(signals.pose.length, 5); assert.equal(signals.muscles.length, SENSORS); assert.equal(signals.motion.length, 3); assert.ok(SPAN < KEPT && Math.abs(SPAN - RATE * TRAVEL) < 1e-6);
  run(hands, 6, () => hands.reached.forEach((v, i) => assert.ok(Math.abs(signals.pose[i][signals.head] - v) < .12, `finger ${i}: the line says ${signals.pose[i][signals.head]}, the finger is at ${v}`)));
  // One value goes in at a known moment. It is at the far end of its line after TRAVEL seconds.
  const alone = createSignals(), at = []; for (let i = 0; i < 240; i++) { alone.update(STEP, [i * STEP >= 1 ? 1 : 0, 0, 0, 0, 0], [0, 0, 0]); at.push(alone.past(alone.pose[0], SPAN - 1)); } const late = at.findIndex(v => v > .5) * STEP; assert.ok(Math.abs(late - 1 - TRAVEL) < .04, `It took ${(late - 1).toFixed(3)} s, not ${TRAVEL}`);
});
test('the camera is a closed, well-formed shape that ends at its lens', () => {
  for (const [name, shape, far] of [['camera', cameraShape(), .04], ['rod', rodShape(), .35]]) {
    const { position, normal, material, index } = shape, points = position.length / 3; assert.ok(points < 65536 && index.length % 3 === 0 && index.every(i => i < points), name); assert.equal(material.length, points);
    for (let i = 0; i < points; i++) { assert.ok(Math.abs(length(normal.subarray(i * 3, i * 3 + 3)) - 1) < 1e-3, `${name}, normal ${i}`); assert.ok(length(position.subarray(i * 3, i * 3 + 3)) < far, `${name}, point ${i}`); }
  }
  const { position, material } = cameraShape(), glass = [...material.keys()].filter(i => material[i] === 5); assert.ok(glass.length > 100); const front = Math.max(...glass.map(i => position[i * 3 + 2])), rim = Math.max(...[...material.keys()].filter(i => material[i] !== 5).map(i => position[i * 3 + 2])); assert.ok(Math.abs(front - rim) < .001, 'The glass ends about level with its rim');
});
test('the camera and the wristband read the hand at the same time, from the first moment', () => {
  const hands = createHands(); assert.deepEqual(hands.sensors, { camera: true, band: true }); assert.ok(hands.band && look(hands)); assert.deepEqual(hands.shown, { camera: 1, band: 1 });
  assert.ok(hands.signals.muscles.every(line => line.filter(v => v !== 0).length > KEPT * .9), 'There is a past from the start');
  run(hands, 12, () => { for (const line of [...hands.signals.muscles, ...hands.signals.motion]) assert.ok(Math.abs(line[hands.signals.head]) < 12); const { body } = look(hands); assert.ok(aside(body) > hand(hands) + .02, 'The camera stands beside the hand, not in front of it'); });
  // It looks at the palm, from about a hand's length away.
  const { body } = look(hands), at = [body[12], body[13], body[14]], palm = apply(hands.person.at, apply(bones(hands.person.joints)[8], [0, 0, 0])), way = sub(palm, at), along = [body[8], body[9], body[10]].reduce((sum, v, i) => sum + v * way[i], 0) / length(way);
  assert.ok(along > .995, `It looks past the palm: ${along}`); assert.ok(length(way) > .1 && length(way) < .3, `It is ${length(way)} m away`);
});
test('either sensor can be taken away and comes back, and the other one goes on', () => {
  for (const [gone, stays] of [['camera', 'band'], ['band', 'camera']]) {
    const hands = createHands(), there = { camera: () => !!look(hands), band: () => !!hands.band }; run(hands, 1); hands.sensors[gone] = false; run(hands, 2.5, () => assert.ok(there[stays](), `${stays} stays`)); assert.equal(there[gone](), false, `${gone} is gone`); assert.ok(hands.shown[gone] < .01 && hands.shown[stays] > .99);
    hands.sensors[gone] = true; run(hands, 2.5); assert.ok(there.camera() && there.band()); assert.ok(hands.shown.camera > .99 && hands.shown.band > .99);
  }
  const hands = createHands(); hands.sensors.camera = hands.sensors.band = false; run(hands, 2.5); assert.ok(!look(hands) && !hands.band); const none = createHands({ camera: false, band: false }); assert.ok(!look(none) && !none.band, 'Neither shows up for a moment when both are off from the start');
});
test('nothing jumps, whatever is asked at whatever moment', () => {
  let seed = 7; const chance = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const hands = createHands(), seen = {}; let last = null;
  run(hands, 60, () => {
    if (chance() < .04) hands.sensors[chance() < .5 ? 'band' : 'camera'] = chance() < .5; if (chance() < .05) { hands.touched = chance(); hands.bends = hands.bends.map(() => +(chance() < .4)); }
    const now = [...hands.person.joints, ...hands.robot.joints]; if (last) now.forEach((v, i) => assert.ok(Math.abs(v - last[i]) < .24, `joint ${i} jumps by ${Math.abs(v - last[i])}`)); last = now;
    // The sensors move as calmly, on their way in and out as well, and so do both wrists.
    for (const [name, m, most] of [['band', hands.band, .02], ['camera', look(hands)?.body, .02], ['person', hands.person.at, .004], ['robot', hands.robot.at, .004]]) { const was = seen[name]; if (m && was) for (const i of [12, 13, 14]) assert.ok(Math.abs(m[i] - was[i]) < most, `the ${name} jumps by ${Math.abs(m[i] - was[i])} m`); seen[name] = m && [...m]; }
  });
});
