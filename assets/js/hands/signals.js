/* What the two sensors record: how far each finger is bent, as a camera sees it, and from the wristband eight channels
 * of muscle activity and three of wrist motion. All of it runs across to the robot's hand, which takes TRAVEL seconds.
 * Generated from the movement of the drawn hand, never measured. */
import { clamp } from '../handover/space.js';
import { SENSORS } from './sensors.js';

export const RATE = 160, TRAVEL = .9, SPAN = RATE * TRAVEL, KEPT = SPAN + 8;   // samples per second, seconds on the way, and how many samples that is
const QUICK = 16;                                                              // how closely the lines of the wrist follow it
/* How strongly each sensor hears each finger, thumb first. Those on the palm's side hear fingers bend, the others hear them straighten. */
const HEARS = [
  { bend: [.25, .95, .45, .10, .05] }, { bend: [.80, .40, .10, .05, .05] },
  { lift: [.75, .20, .05, .05, .05] }, { lift: [.20, .80, .45, .10, .05] },
  { lift: [.05, .25, .75, .50, .15] }, { lift: [.05, .05, .20, .55, .80] },
  { bend: [.05, .05, .15, .55, .95] }, { bend: [.10, .15, .85, .70, .15] },
];
const lines = count => Array.from({ length: count }, () => new Float32Array(KEPT));

export function createSignals() {
  const pose = lines(5), muscles = lines(SENSORS), motion = lines(3), level = new Float32Array(SENSORS), before = new Float32Array(SENSORS), rate = [0, 0, 0], slope = [0, 0, 0];
  let last = null, seed = 11, head = 0, due = 0;
  const chance = () => (seed = seed * 16807 % 2147483647) / 2147483647, bell = () => chance() + chance() + chance() - 1.5;

  /* `bends` says how far each finger is bent, from 0 to 1; `turns` is how fast the wrist turns, in radians per second. */
  function update(dt, bends, turns) {
    last ||= [...bends]; const from = last, speed = bends.map((b, i) => Math.min(Math.abs(b - from[i]) / dt, 6)), was = [...rate], fade = Math.exp(-dt * QUICK); last = [...bends];
    // The lines of the wrist go on from the height and the slope they have, so they never show a corner.
    turns.forEach((v, i) => { const off = rate[i] - v, j = (slope[i] + off * QUICK) * dt; rate[i] = v + (off + j) * fade; slope[i] = (slope[i] - j * QUICK) * fade; });
    HEARS.forEach(({ bend, lift }, k) => {
      let force = .05;
      bends.forEach((b, i) => { force += bend ? bend[i] * (.30 * b + .22 * speed[i]) : lift[i] * (.13 * (1 - b) + .22 * speed[i]); });
      // Muscles switch on fast and fade slowly.
      const goal = Math.min(force, 1.15); level[k] += (goal - level[k]) * (1 - Math.exp(-dt * (goal > level[k] ? 22 : 5)));
    });
    for (due += dt * RATE; due >= 1; due--) {
      head = (head + 1) % KEPT;
      muscles.forEach((line, k) => { const v = bell(); line[head] = level[k] * (v - before[k] * .55) * 1.35; before[k] = v; });
      // There are more samples than frames, so this one may lie between two frames.
      const u = clamp(1 - (due - 1) / (dt * RATE)), between = (list, start, end) => list.forEach((line, k) => { line[head] = start[k] + (end[k] - start[k]) * u; });
      between(pose, from, bends); between(motion, was, rate);
    }
  }
  /* A line as it was some samples ago, also between two of them. */
  const past = (line, ago) => { const i = Math.floor(ago), a = line[(head - i + KEPT) % KEPT]; return a + (line[(head - i - 1 + KEPT) % KEPT] - a) * (ago - i); };
  return { pose, muscles, motion, level, update, past, get head() { return head; }, get part() { return due; } };
}
