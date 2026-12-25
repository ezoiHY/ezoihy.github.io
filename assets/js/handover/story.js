/* What happens over time, without any drawing: how the person's hand moves, what the robot does with its
 * fingers, and the words for it. The pointer and the buttons only ever set goals, so every motion starts
 * from where things are and can be interrupted at any moment. */
import { PERSON, createHandover } from './physics.js';
import { clamp, ease, length, rigid } from './space.js';
import { DENSITY, createWater } from './water.js';

/* What is happening, and why. Short enough for one line on a phone. */
export const WORDS = {
  hold: ['The robot is holding the cup.', 'Drag the cup up, or pull it sideways.'],
  reach: ['It sees your hand coming.', 'Its fingers feel no change yet.'],
  touch: ['Your hand is on the cup.', 'Lift it, or pull it sideways.'],
  lift: ['It feels you take the weight.', 'Less load, so a lighter grip.'],
  tug: ['You are pulling, not lifting.', 'More load, so a tighter grip.'],
  free: ['It let go. The cup is yours.', 'The weight has left its fingers.'],
  full: ['It is full, so carry it gently.', 'Shake it and the water spills.'],
  spill: ['Careful, it spills.', 'Less water, so less to carry.'],
  back: ['It feels the weight come back.', 'The load is back, so it grips.'],
  refill: ['It feels the cup fill up.', 'More load, so a tighter grip.'],
};

/* How fast the person's hand may move, in metres per second: taking, carrying, handing back. A visitor pulls faster than a script. */
const PACE = { hold: .075, free: 1.1, close: .11 }, KEEN = .12;
/* Nobody hurries with a full cup, so a script never spills: this fast at most, and it slows down over this many metres. */
const CARE = .36, SLOW = .062;
/* How far the cup may travel once it is free, in metres. */
const TOP = .085, WIDE = .13;

/* Joint tracks recorded in MuJoCo at even steps. */
function sample(track, t, out) {
  const u = clamp(t / track.T) * (track.q.length - 1), i = Math.min(Math.floor(u), track.q.length - 2), k = u - i;
  out.forEach((_, j) => { out[j] = track.q[i][j] * (1 - k) + track.q[i + 1][j] * k; });
}

export function createStory(info, { calm = () => false } = {}) {
  const body = createHandover(info), S = body.state, water = createWater(info.cup);
  const held = Float32Array.from(info.robot.held), from = Float32Array.from(held);
  const story = {
    body, water, joints: Float32Array.from(held), steps: [], pointer: null, hover: 0,
    mode: 'hold', clock: 0, line: 'hold', busy: false,           // hold → free → close → hold
    near: 0, open: 0, away: 0, aside: 0,                         // from 0 to 1: the person's hand, the robot's fingers, its retreat, room for the water
    right: [.93, -.37],                                          // which way is right for the visitor, seen from above
  };
  let speed = 0, elapsed = 0, pulled = 0, touched = 0, coming = false, kept = [0, 0], alone = 0, spilt = 0;
  const enter = mode => { story.mode = mode; story.clock = 0; from.set(story.joints); };
  const blend = (to, k) => story.joints.forEach((v, j) => { story.joints[j] = v * (1 - k) + to[j] * k; });

  // While the robot holds on, a goal is a pull at the rim. Once the cup is free it is the place where the cup should be.
  const place = (x, z) => [story.right[0] * x, story.right[1] * x, z];
  const carry = (x, z) => { const up = clamp(z, 0, TOP), room = WIDE * ease(up / .05); return place(clamp(x, -room, room * .45), up); };
  const where = () => { const { move } = body.cup(); return [move[0] * story.right[0] + move[1] * story.right[1], move[2]]; };
  /* A free cup is kept where the pointer has it. Grabbed again, it starts from there. */
  const follow = p => { p.base ||= [p.x - kept[0], p.z - kept[1]]; kept = [clamp(p.x - p.base[0], -WIDE, WIDE), clamp(p.z - p.base[1], -.01, TOP + .01)]; };

  /* ---- Small scripts for the buttons and the opening demo ---- */
  const REACH = { near: 1, until: () => S.attached };
  const LIFT = { near: 1, goal: () => place(0, .058), until: () => story.mode === 'free' };
  const SHOW = { goal: () => carry(-.034, .046), time: 1.35 };
  const LEAVE = [{ leave: true, until: () => !S.attached }, { near: 0, time: .5 }];
  const GIVE = [{ goal: () => place(0, 0), give: true, until: () => story.mode === 'hold' }, ...LEAVE];
  const TUG = [REACH, { near: 1, goal: () => place(-.047, 0), time: 2.1 }, { near: 1, goal: () => place(0, 0), time: .7 }, ...LEAVE];
  const play = (...steps) => { story.steps = steps; elapsed = 0; story.pointer = null; };

  const act = {
    lift: () => (story.mode === 'free' ? play(SHOW) : play(REACH, LIFT, SHOW)),
    tug: () => play(...(story.mode === 'hold' ? [] : GIVE), ...TUG),
    give: () => play(...GIVE),
    demo: () => play(REACH, LIFT, SHOW, ...GIVE),
    // The pointer, in metres from where it went down.
    grab() { story.steps = []; story.pointer = { x: 0, z: 0, base: story.mode === 'free' ? null : [0, 0] }; },
    drag(x, z) { if (story.pointer) Object.assign(story.pointer, { x, z }); },
    drop() {
      const p = story.pointer; story.pointer = null;
      if (!p) return;
      if (story.mode === 'free') follow(p);
      // A cup let go close to the robot's fingers goes back to them.
      if (story.mode !== 'hold') { if (kept[1] < .02) play(...GIVE); return; }
      // A tap or a quick flick is over before the hand can follow, so it is carried out as it was meant.
      const x = p.x - p.base[0], z = p.z - p.base[1];
      if (touched < .3 && Math.abs(x) > Math.max(z, .02)) act.tug(); else if (touched < .3 && z > -.01) act.lift();
    },
  };

  /* What the person wants right now: from a script, from the pointer, or nothing. */
  function intent(dt) {
    const want = { near: .10 + (water.filling ? 0 : .52 * story.hover), goal: story.mode === 'free' ? carry(...kept) : [0, 0, 0], give: false, leave: false };
    const step = story.steps[0], p = story.pointer;
    if (step) {
      elapsed += dt; want.near = step.near ?? want.near; want.give = !!step.give; want.leave = !!step.leave;
      if (step.goal) { want.goal = step.goal(); if (story.mode === 'free') kept = where(); }
      if (step.until ? step.until() : elapsed >= step.time) { story.steps.shift(); elapsed = 0; }
    } else if (p) {
      want.near = 1;
      if (story.mode === 'free') { follow(p); want.goal = carry(...kept); want.give = kept[1] < .006; } else {
        // A lift is rarely straight, so the sideways part counts less once the cup goes up.
        const x = p.x - p.base[0], up = clamp(p.z - p.base[1], -.03, .09); want.goal = place(clamp(x, -.09, .09) * (1 - .6 * ease(up / .03)), up);
      }
    } else want.leave = S.attached > 0 && story.mode === 'hold';
    if (want.leave || story.mode === 'close') want.goal = [0, 0, 0];
    return want;
  }

  function moveHand(want, dt) {
    let { near, goal } = want;
    if (S.attached) {
      near = 1;
      // The pull between hand and cup has to fade before the hand may open.
      if (want.leave && length(S.pull) < .10) { body.detach(); near = .5; } else if (want.leave) goal = body.rim();
    }
    // It comes and goes on a critically damped spring.
    const rate = calm() ? 14 : story.pointer ? 11 : 8.2;
    speed += (rate * rate * (near - story.near) - 2 * rate * speed) * dt; story.near = clamp(story.near + speed * dt, 0, 1.0005);
    if (!S.attached && near === 1 && story.near > .992 && story.mode === 'hold') body.attach();
    if (S.attached) {
      // Where the spring at the rim pulls to. A cup that hangs from it needs a little extra height.
      const hanging = story.mode === 'free' || (story.mode === 'close' && S.engaged < .98);
      const way = goal.map((v, i) => v + (hanging && i === 2 ? S.weight / PERSON.stiffness : 0) - S.hand[i]), far = length(way);
      let pace = story.mode === 'hold' && story.pointer ? KEEN : PACE[story.mode], share = 1;
      if (story.mode === 'free' && story.steps.length) pace = CARE * ease(elapsed / .8) * far / Math.hypot(far, SLOW);
      // A cup that has just come free catches up with the pointer, gently at first.
      else if (story.mode === 'free') { pace *= .2 + .8 * ease(story.clock / .9); share = 1 - Math.exp(-13 * dt); }
      const k = Math.min(share, pace * dt / Math.max(far, 1e-9));
      way.forEach((v, i) => { S.hand[i] += v * k; });
    }
    story.busy = Math.abs(near - story.near) > .002 || Math.abs(speed) > .002;
  }

  function moveFingers(want, dt) {
    const p = story.pointer;
    if (story.mode === 'hold') {
      if (!S.letGo) { if (!S.attached) body.tidy(dt); return; }
      enter('free'); kept = [where()[0], Math.max(where()[1], 0)];
    }
    const t = story.clock;
    if (story.mode === 'free') {
      S.engaged = 1 - ease(t / .12); story.open = ease(t / .8);
      sample(info.robot.open, t, story.joints); blend(from, 1 - ease(t / .12));
      if (want.give && t > .9 && length(body.cup().move) < .0045 && length(S.v) < .05) { body.regrip(); S.brace = 1; enter('close'); }
    } else {
      S.engaged = ease((t - .42) / .26); story.open = 1 - ease(t / .55);
      sample(info.robot.close, t * 1.15, story.joints); blend(from, 1 - ease(t / .2)); blend(held, ease((t - .7) / .3));
      if (t > 1 && S.load[2] > .9 * S.weight) { S.brace = 0; enter('hold'); if (p) p.base = [p.x, p.z]; }
    }
  }

  /* The cup carries its water along. What runs over no longer weighs anything. */
  function moveWater(dt, solids) {
    const { p, q } = body.cup();
    // Once the robot has the cup to itself again, water runs in from above until it is full.
    alone = story.mode === 'hold' && !S.attached && !story.steps.length && !story.pointer && story.near < .3 ? alone + dt : 0;
    const due = water.filling || (alone > .3 && water.lost > 1.5e-6); story.aside += ((due ? 1 : 0) - story.aside) * (1 - Math.exp(-dt * (due ? 4.5 : 3)));
    if (alone > .3 && (story.aside > .93 || water.lost <= 1.5e-6)) water.refill(dt, p);
    water.update(dt, { m: rigid(p, q), speed: body.speed }, { still: calm(), solids }); body.lighter(water.lost * DENSITY);
    spilt = water.spilling > 2e-6 ? 1.5 : Math.max(0, spilt - dt);
  }

  /* `solids` is what falling drops can hit: from, to and radius of each finger bone. */
  function update(dt, solids) {
    story.clock += dt; touched = S.attached && story.pointer ? touched + dt : 0;
    const want = intent(dt);
    moveHand(want, dt); body.advance(dt); moveFingers(want, dt); moveWater(dt, solids);

    // An empty hand sinks out of the way and rises again to meet the cup.
    const gone = story.mode === 'free' ? ease((length(body.cup().move) - .012) / .05) * ease((story.clock - .25) / .6) : 0;
    story.away += (gone - story.away) * (1 - Math.exp(-dt * 6)); S.home = [.026 * story.away, -.008 * story.away, -.034 * story.away];

    const side = Math.hypot(S.pull[0], S.pull[1]);
    pulled += ((side > .55 && side > S.pull[2] * .8 ? 1 : 0) - pulled) * (1 - Math.exp(-dt * 9));
    // A hand that comes is news. One that leaves is not.
    if (story.near < .2 || speed < -.15) coming = false; else if (speed > .05) coming = true;
    if (story.mode === 'free') story.line = spilt ? 'spill' : story.clock > 2.8 && !story.steps.length && water.lost < 4e-5 ? 'full' : 'free';
    else if (story.mode === 'close') story.line = 'back';
    else if (S.attached) story.line = pulled > .6 ? 'tug' : S.pull[2] > .35 ? 'lift' : 'touch';
    else story.line = water.filling ? 'refill' : coming ? 'reach' : 'hold';
    story.busy ||= story.steps.length > 0 || !!story.pointer || story.mode !== 'hold' || S.attached > 0;
  }
  return Object.assign(story, { act, update });
}

/* The approach, from 0 to 1: across first, then down over the rim, then the fingers close. With `aside` it stays
 * clear of the water that runs in from above, but only as long as it is not about to take the cup.
 * scripts/check_handover.mjs makes sure that it clears the cup, the robot and the water all the way. */
export function reach(info, near, hand, aside = 0) {
  const { grasp, wide } = info.human, k = ease((near - .52) / .48), away = 1 - ease(near / .8), room = aside * (1 - ease((near - .1) / .55));
  hand.joints.forEach((_, i) => { hand.joints[i] = wide[i] + (grasp[i] - wide[i]) * k; });
  hand.p = [-.085 * away - .074 * room, -.006 * away, .052 * (1 - ease((near - .16) / .74)) + .022 * room];
  return hand;
}
