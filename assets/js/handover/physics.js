/* The handover itself: a cup, five fingertips that can only push and rub, and a person's hand on the rim.
 * The robot knows nothing but what its fingertips feel. It grips in proportion to that load, and it lets
 * go once the weight has left its fingers. The same rule first ran in MuJoCo with full contact physics;
 * scripts/check_handover.mjs replays those runs here and compares the two.
 * Metres, newtons and seconds throughout. At rest the cup's frame is the world's, with z up. */
import { clamp, cross, dot, length } from './space.js';

/* When does it let go? Once almost none of the weight and little of any pull is left, for a moment. */
export const RULE = { base: 2, gain: 1.45, most: 14, weightLeft: .10, pullLeft: .45, wait: .05 };

const GRAVITY = 9.81, STEP = 1 / 1000;
const ARM = { mass: 2.1, stiffness: 420, damping: 55 };
const PAD = { normal: 950, rub: 800, damping: 7, friction: .9 };
export const PERSON = { stiffness: 85, damping: 3, carry: 7.5, upright: .16, settle: .010 };
/* The thumb presses against the four fingers together. */
const SHARE = [1, .25, .25, .25, .25];

const add = (a, b, k = 1) => { a[0] += b[0] * k; a[1] += b[1] * k; a[2] += b[2] * k; return a; };
const none = () => [0, 0, 0];

export function createHandover(info) {
  const { h, rt, rb, m } = info.cup, slope = Math.atan((rt - rb) / h);
  const centre = [0, 0, .063], rim = [0, 0, h - .012 - centre[2]];
  const inertia = [(3 * .0016 + h * h) / 12, (3 * .0016 + h * h) / 12, .0016 / 2];         // for each kilogram
  const pads = info.robot.contact.map(c => {
    const a = Math.atan2(c[1], c[0]);
    return {
      arm: [c[0], c[1], c[2] - centre[2]], slip: none(), push: 0,
      out: [Math.cos(a) * Math.cos(slope), Math.sin(a) * Math.cos(slope), -Math.sin(slope)],
    };
  });

  const s = {
    mass: m, weight: m * GRAVITY,                                // both change with the water in the cup
    x: none(), v: none(), turn: none(), spin: none(),            // the cup
    arm: none(), armV: none(), home: none(),                     // the robot's arm gives a little
    load: [0, 0, m * GRAVITY], grip: RULE.base + RULE.gain * m * GRAVITY, push: [0, 0, 0, 0, 0],
    engaged: 1, brace: 0, quiet: 0, letGo: false,                // how firmly the fingers are on the cup
    attached: 0, hand: none(), from: none(), pull: none(), person: 0,
  };
  const rimAt = () => add(add(none(), s.x), cross(s.turn, rim));

  /* Each pad is a spring along the surface normal and one along the surface, which slips past the friction limit. */
  function touch(force, torque) {
    const load = none();
    pads.forEach((p, i) => {
      const n = p.out;
      const offset = add(add(add(cross(s.turn, p.arm), s.x), s.arm, -1), p.slip, -1);
      const speed = add(add(cross(s.spin, p.arm), s.v), s.armV, -1);
      const depth = dot(offset, n), rate = dot(speed, n);
      const push = Math.max(0, SHARE[i] * s.grip + PAD.normal * depth + PAD.damping * rate) * s.engaged;
      const along = add([...offset], n, -depth), slide = add([...speed], n, -rate);
      const rub = add(add(none(), along, -PAD.rub), slide, -PAD.damping).map(k => k * s.engaged);
      const most = PAD.friction * push, size = length(rub);
      if (size > most) { const k = most / size; rub.forEach((v, j) => { rub[j] = v * k; }); add(p.slip, along, 1 - k); }
      const f = add([...rub], n, -push);
      p.push = push; add(load, f); add(force, f); add(torque, cross(p.arm, f));
    });
    return load;
  }

  /* The person's hand is a spring at the rim. Once the cup is theirs they also keep it upright. */
  function hold(force, torque) {
    const at = rimAt(), v = add([...s.v], cross(s.spin, rim));
    const damping = PERSON.damping + (PERSON.carry - PERSON.damping) * (1 - s.engaged), steady = s.attached * (1 - .85 * s.engaged);
    s.pull = s.pull.map((_, k) => s.attached * (PERSON.stiffness * (s.hand[k] - (at[k] - s.from[k])) - damping * v[k]));
    add(force, s.pull); add(torque, cross(rim, s.pull));
    add(torque, s.turn, -PERSON.upright * steady); add(torque, s.spin, -PERSON.settle * steady);
  }

  function tick(dt) {
    const { mass, weight } = s, force = [0, 0, -weight], torque = none();
    let load = none(); s.pull = none();
    if (s.engaged > 0) load = touch(force, torque); else pads.forEach(p => { p.push = 0; });
    if (s.attached > 0) hold(force, torque);
    add(torque, s.spin, -.0006);

    add(s.v, force, dt / mass); add(s.x, s.v, dt);
    for (let k = 0; k < 3; k++) s.spin[k] += torque[k] / (inertia[k] * mass) * dt;
    add(s.turn, s.spin, dt);
    for (let k = 0; k < 3; k++) {
      const push = -load[k] - ARM.stiffness * (s.arm[k] - s.home[k]) - ARM.damping * s.armV[k] + (k === 2 ? weight : 0);
      s.armV[k] += push / ARM.mass * dt; s.arm[k] += s.armV[k] * dt;
    }

    // What the robot does with what it feels.
    for (let k = 0; k < 3; k++) s.load[k] += (load[k] - s.load[k]) * dt / .02;
    const felt = length(s.load), wanted = clamp(RULE.base + RULE.gain * Math.max(felt, s.brace * weight), RULE.base, RULE.most);
    s.grip += ((s.letGo ? 0 : wanted) - s.grip) * dt / .03;
    const light = s.load[2] < RULE.weightLeft * weight && felt < RULE.pullLeft * weight;
    s.quiet = s.attached > .9 && s.engaged > .99 && light ? s.quiet + dt : 0;
    if (s.quiet > RULE.wait) s.letGo = true;
  }

  // Let the cup settle in the fingers, then count every movement from there.
  for (let i = 0; i < 2500; i++) tick(STEP);
  const rest = { x: [...s.x], turn: [...s.turn], arm: [...s.arm] };
  let left = 0;

  return {
    state: s,
    advance(dt) {
      left = Math.min(left + dt, .06);
      while (left >= STEP) { tick(STEP); left -= STEP; }
      s.push = pads.map(p => p.push); s.person = length(s.pull);
    },
    attach() { s.from = rimAt(); s.hand = none(); s.attached = 1; },
    detach() { s.attached = 0; s.person = 0; },
    /* The robot takes the cup back: the pads start again without any slip. */
    regrip() { s.letGo = false; s.quiet = 0; pads.forEach(p => { p.slip = none(); }); },
    /* Slips fade while nobody is pulling, so the cup never wanders after many rounds. */
    tidy(dt) { const k = Math.exp(-dt / .5); pads.forEach(p => { p.slip = p.slip.map(v => v * k); }); },
    felt: () => length(s.load),
    /* How much the cup weighs without the water that has run over. */
    lighter(by) { s.mass = Math.max(m - by, m / 3); s.weight = s.mass * GRAVITY; },
    /* How fast a point goes that moves with the cup. */
    speed(p) { return add(cross(s.spin, p.map((v, i) => v - centre[i] - s.x[i] + rest.x[i])), s.v); },
    /* Where the cup is: `p` and `q` place its base, `move` is how far its centre has come. */
    cup() {
      const a = s.turn.map((v, i) => v - rest.turn[i]), t = length(a), k = t > 1e-9 ? Math.sin(t / 2) / t : .5;
      const move = s.x.map((v, i) => v - rest.x[i]), swing = cross(a, centre);
      return { p: move.map((v, i) => v - swing[i]), q: [Math.cos(t / 2), a[0] * k, a[1] * k, a[2] * k], move };
    },
    arm: () => s.arm.map((v, i) => v - rest.arm[i]),
    rim: () => rimAt().map((v, i) => v - s.from[i]),
  };
}
