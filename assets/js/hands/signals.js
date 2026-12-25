/* What the wristband would pick up: eight channels of muscle activity and three of wrist motion.
 * Generated from the movement of the drawn hand, never measured. */
import { clamp } from '../handover/space.js';
import { SENSORS } from './sensors.js';

export const RATE = 80, KEPT = 420;                              // samples per second, and how many are remembered
const QUICK = 16, EASY = 4;                                      // how closely the lines of the wrist follow it, and just after a break
/* How strongly each sensor hears each finger, thumb first. Those on the palm's side hear fingers bend, the others hear them straighten. */
const HEARS = [
  { bend: [.25, .95, .45, .10, .05] }, { bend: [.80, .40, .10, .05, .05] },
  { lift: [.75, .20, .05, .05, .05] }, { lift: [.20, .80, .45, .10, .05] },
  { lift: [.05, .25, .75, .50, .15] }, { lift: [.05, .05, .20, .55, .80] },
  { bend: [.05, .05, .15, .55, .95] }, { bend: [.10, .15, .85, .70, .15] },
];

export function createSignals() {
  const muscles = Array.from({ length: SENSORS }, () => new Float32Array(KEPT)), motion = Array.from({ length: 3 }, () => new Float32Array(KEPT));
  const level = new Float32Array(SENSORS), before = new Float32Array(SENSORS), rate = [0, 0, 0], slope = [0, 0, 0];
  let last = null, seed = 11, head = 0, due = 0, quick = QUICK;
  const chance = () => (seed = seed * 16807 % 2147483647) / 2147483647, bell = () => chance() + chance() + chance() - 1.5;

  /* `bends` says how far each finger is bent, from 0 to 1; `turns` is how fast the wrist turns, in radians per second. */
  function update(dt, bends, turns) {
    last ||= [...bends];
    const speed = bends.map((b, i) => Math.min(Math.abs(b - last[i]) / Math.max(dt, 1e-3), 6)); last = [...bends];
    // The lines of the wrist go on from the height and the slope they have, so they never show a corner.
    quick += (QUICK - quick) * (1 - Math.exp(-dt * 2)); const fade = Math.exp(-dt * quick), was = [...rate];
    turns.forEach((v, i) => { const off = rate[i] - v, j = (slope[i] + off * quick) * dt; rate[i] = v + (off + j) * fade; slope[i] = (slope[i] - j * quick) * fade; });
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
      const u = clamp(1 - (due - 1) / (dt * RATE)); motion.forEach((line, k) => { line[head] = was[k] + (rate[k] - was[k]) * u; });
    }
  }
  /* After a break the hand may be somewhere else. That is not a movement. */
  function pause() { last = null; quick = EASY; }
  return { muscles, motion, level, update, pause, full: false, get head() { return head; }, get part() { return due; } };
}
