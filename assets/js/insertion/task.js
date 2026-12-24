/* What the arm is doing: a planner carries the peg above a hole, as far as the camera can tell where that is. From
 * there a trained policy takes over and has six seconds. Then the planner lifts the peg and goes to the next hole. */
import { clamp, ease } from '../handover/space.js';
import { STEP, act, advance, createPeg, observe, tip } from './peg.js';

const SUB = 100, LIMIT = 120, BLUR = .004, ABOVE = .009, LIFT = .042, LOST = .011;
const gauss = random => Math.sqrt(-2 * Math.log(random() + 1e-12)) * Math.cos(2 * Math.PI * random());

export function createTask({ holes, top, centre, random = Math.random }) {
  const s = createPeg(), board = [...centre], want = [...centre], reading = new Float64Array(19), noise = new Float64Array(13), at = [0, 0, 0], from = [0, 0, 0];
  const task = {
    s, board, want, holes, hole: 0, phase: 'travel', error: [0, 0, 0], seen: [0, 0, 0], slant: [0, 0], push: [0, 0, 0], held: false, clock: 0, tries: 0, took: 0, won: false,
    policy: null, touch: true, next: null, ended: null, offset: 0, depth: 0, force: 0,
  };
  let last = [0, 0, 0, 0, 0], left = 0, step = 0, span = 1;                    // `left`: time that has not been simulated yet
  const target = () => { const hole = holes[task.hole]; return [board[0] + hole.x + task.error[0], board[1] + task.error[1], top + s.L + ABOVE]; };

  /* The camera is up to 4 mm off, evenly over a disc, and never twice in the same way. */
  function glance() { const a = random() * 2 * Math.PI, d = BLUR * Math.sqrt(random()); task.error = [d * Math.cos(a), d * Math.sin(a), (random() - .5) * .0008]; task.slant = [(random() - .5) * .05, (random() - .5) * .05]; }
  function enter(phase) {
    task.phase = phase; task.clock = 0; [from[0], from[1], from[2]] = s.p;
    if (phase === 'travel') { const to = target(); span = clamp(.75 + 4.2 * Math.hypot(to[0] - from[0], to[1] - from[1]) + 3 * Math.abs(to[2] - from[2]), .8, 2); }
    if (phase === 'try') { last = [0, 0, 0, 0, 0]; step = SUB; task.tries = 0; task.won = false; }
    if (phase === 'leave') { step = 0; task.took = 0; }
  }
  /* Begin with the peg right above a hole. */
  function reset(hole = 0) {
    task.hole = hole; s.R = s.r + holes[hole].gap; left = 0; s.ext.fill(0); s.hv.fill(0); task.force = 0; glance(); const to = target();
    for (let i = 0; i < 3; i++) { s.p[i] = s.tp[i] = s.goal[i] = to[i] + (i < 2 ? 0 : .02); s.v[i] = 0; } s.th.fill(0); s.tt.fill(0); s.w.fill(0); s.goalt = [...task.slant]; place(); enter('travel');
  }
  function place() { const hole = holes[task.hole]; s.h[0] = board[0] + hole.x; s.h[1] = board[1]; s.h[2] = top; }

  function plan(dt) {
    task.clock += dt;
    if (task.phase === 'travel') {
      const to = target(), u = ease(task.clock / span), high = .016 * 4 * u * (1 - u) * Math.min(1, Math.hypot(to[0] - from[0], to[1] - from[1]) / .06);
      for (let i = 0; i < 3; i++) s.goal[i] = from[i] + (to[i] - from[i]) * u; s.goal[2] += high; s.goalt[0] = task.slant[0] * u; s.goalt[1] = task.slant[1] * u;
      if (task.clock > span && (Math.hypot(at[0] - to[0], at[1] - to[1]) < .0016 && Math.hypot(...s.v) < .02 || task.clock > span + 1.2 && !task.held)) { task.seen = [s.h[0] + task.error[0], s.h[1] + task.error[1], top + task.error[2]]; enter('try'); }
    } else if (task.phase === 'in') {
      s.goal[0] = s.h[0]; s.goal[1] = s.h[1]; s.goal[2] = top - s.H + s.L - .001; s.goalt.fill(0);
      if (task.clock > .75) enter('leave');
    } else if (task.phase === 'leave') {
      // Straight up along the hole, wherever that is by now
      const u = ease(task.clock / .8), deep = at[2] < top; s.goal[0] = deep ? s.h[0] : from[0]; s.goal[1] = deep ? s.h[1] : from[1]; s.goal[2] = Math.max(from[2], top + s.L - .001) * u + from[2] * (1 - u) + LIFT * u; s.goalt.fill(0);
      if (!deep) { from[0] = s.p[0]; from[1] = s.p[1]; }
      if (task.clock > .72 && at[2] > top + .012) {
        task.hole = task.next ? task.next(task.hole) : (task.hole + 1) % holes.length; s.R = s.r + holes[task.hole].gap; place(); glance(); enter('travel');
      }
    }
  }
  function decide() {
    if (task.tries) {
      const deep = s.h[2] - at[2];
      if (deep > s.H - .0012) { task.won = true; task.took = task.tries * STEP; task.ended?.(true, task.hole, task.took); enter('in'); return; }
      if (task.tries >= LIMIT) { task.ended?.(false, task.hole, 0); enter('leave'); task.missed = true; return; }
      // Somebody moved the board or the arm so far that looking again is quicker.
      if (at[2] > top - .001 && Math.hypot(at[0] - task.seen[0], at[1] - task.seen[1]) > LOST) { enter('travel'); return; }
    }
    for (let i = 0; i < 2; i++) task.seen[i] += (s.h[i] + task.error[i] - task.seen[i]) * (task.tries ? .35 : 1);
    for (let i = 0; i < 13; i++) noise[i] = gauss(random);
    observe(s, task.seen, last, noise, task.touch, reading); const move = task.policy(reading); last = [0, 1, 2, 3, 4].map(i => clamp(move[i], -1, 1));
    act(s, last); task.tries++; step = 0;
  }

  function update(dt) {
    left = Math.min(left + dt, .06);
    while (left > 1e-9) {
      const inside = at[2] < top - .0005, most = inside ? .07 : .4;
      for (let i = 0; i < 2; i++) { const v = clamp((want[i] - board[i]) * 14, -most, most); s.hv[i] += clamp(v - s.hv[i], -.02, .02); }
      for (let i = 0; i < 3; i++) s.ext[i] += (task.push[i] - s.ext[i]) * .3;
      let n = Math.min(10, Math.ceil(left / STEP * SUB - 1e-9)); tip(s, at);
      if (task.phase === 'try') { if (step >= SUB) decide(); if (task.phase === 'try') n = Math.min(n, SUB - step); } else plan(n * STEP / SUB);
      const begin = step % SUB; n = Math.min(n, SUB - begin); advance(s, begin, begin + n); step = begin + n; if (task.phase !== 'try' && step >= SUB) step = 0;
      board[0] += s.hv[0] * n * STEP / SUB; board[1] += s.hv[1] * n * STEP / SUB; left -= n * STEP / SUB;
      if (task.phase === 'try') task.clock += n * STEP / SUB;
    }
    tip(s, at); task.offset = Math.hypot(at[0] - s.h[0], at[1] - s.h[1]); task.depth = Math.max(0, top - at[2]);
    const f = s.touching.reduce((sum, c) => [sum[0] + c[3], sum[1] + c[4], sum[2] + c[5]], [0, 0, 0]), hard = Math.hypot(...f); task.force += (hard - task.force) * (1 - Math.exp(-dt / .05));
  }
  task.update = update; task.reset = reset; task.tip = at; task.wants = (i, v) => { want[i] = v; }; task.go = hole => { if (hole !== task.hole) { if (task.phase === 'travel') { task.hole = hole; s.R = s.r + holes[hole].gap; place(); glance(); enter('travel'); } else if (task.phase === 'try' && at[2] > top - .001) enter('leave'); } };
  return task;
}
