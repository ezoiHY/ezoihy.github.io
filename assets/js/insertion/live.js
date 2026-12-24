/* Brings the pieces together: the task runs, two studios draw it, and the visitor can get in its way. */
import { clamp, dot, frame, shift, smooth } from '../handover/space.js';
import { createArm } from './arm.js';
import { createCurve } from './curve.js';
import { loadPolicies } from './policy.js';
import { blockShape, boardShape, loadArm, pegShape } from './shapes.js';
import { createStudio } from './studio.js';
import { createTask } from './task.js';

const TOP = .04, HOME = [.5, .02, TOP], ROOM = [[.43, .59], [-.09, .12]], SIZE = [.24, .11, TOP], LENS = 15, YAW = -60 * Math.PI / 180;
const HOLES = [[.07, .0005], [0, .00025], [-.07, .0001]].map(([x, gap]) => ({ x, gap, R: .012 + gap, hc: .0008, H: .028 })), PEG = { r: .012, pc: .0008, L: .06 };
const PATIENCE = 45;                                   // seconds without a visitor until the arm rests with the peg in a hole
const down = degrees => Math.tan(degrees * Math.PI / 360) * 2;
/* The tilt of the peg as a turn: its axes in the world. */
function tilted([a, b]) { const t = Math.hypot(a, b), s = t ? Math.sin(t) / t : 1, c = t ? (1 - Math.cos(t)) / (t * t) : .5; return [[1 - c * b * b, c * a * b, -s * b], [c * a * b, 1 - c * a * a, s * a], [s * b, -s * a, 1 - c * t * t]]; }
const through = (R, v) => [0, 1, 2].map(i => R[0][i] * v[0] + R[1][i] * v[1] + R[2][i] * v[2]);

export async function start(stage, { fail }) {
  const $ = name => stage.querySelector(`.insertion-${name}`), view = $('view'), cut = $('cut'), still = matchMedia('(prefers-reduced-motion: reduce)');
  const [model, policies, near] = await Promise.all([loadArm(`${stage.dataset.models}arm.bin.gz`), loadPolicies(`${stage.dataset.models}policies.bin.gz`), createStudio(view.querySelector('canvas'), { floor: { middle: [.26, 0], reach: .95 } })]);

  /* ---- The scene ---- */
  const arm = createArm(model.info), task = createTask({ holes: HOLES, top: TOP, centre: HOME });
  const parts = model.parts.map(part => ({ body: arm.body(part.body), thing: near.add(part) })), finger = parts.find(part => part.body === arm.body('left_finger')); parts.push({ body: arm.body('right_finger'), thing: near.twin(finger.thing) });
  const board = near.add(boardShape({ size: SIZE, round: .008, holes: HOLES })), shape = pegShape(PEG), peg = near.add(shape);
  let far = null, blocks = [], tip = null;
  async function magnify() {
    const studio = await createStudio(cut.querySelector('canvas'), { cast: 768 });
    blocks = HOLES.map(hole => studio.add(blockShape(hole, { w: .16, d: .03, t: .07 }))); tip = studio.add(shape); far = studio; measure();
  }

  /* ---- Pace: give up sharpness before smoothness, and the scene before a page that stutters ---- */
  const sharp = Math.min(devicePixelRatio || 1, 2), levels = [sharp, 1.4, 1, .75].filter((r, i) => !i || r < sharp - .05);
  let level = 0, times = [], spent = 0, before = 0, settled = false;
  function pace(gap) {
    if (settled) return; times.push(gap); spent += gap;
    if (times.length < 45 && (times.length < 6 || spent < 1500)) return;
    const typical = times.sort((a, b) => a - b)[times.length >> 1]; times = []; spent = 0;
    if (typical < 22) { before = 0; return; }
    before ||= typical;
    if (level < levels.length - 1) level++; else {
      settled = true; if (typical > 70) { stop(new Error('this device is too slow')); return; }
      // Steady at half speed, whatever the sharpness: the display is saving power.
      if (typical < 40 && typical > before * .8) level = 0;
    }
    measure();
  }

  /* ---- Layout ---- */
  const sizes = new Map(), seen = new Map([[view, false], [cut, false]]);
  function measure() { for (const [box, studio] of [[view, near], [cut, far]]) { const size = sizes.get(box); if (studio && size) studio.resize(...size, levels[level]); } if (sizes.has(view)) compose(); }
  const watch = new ResizeObserver(entries => { for (const { target, contentRect: { width, height } } of entries) if (Math.min(width, height) > 40) sizes.set(target, [width, height]); if (stage.classList.contains('is-live')) { measure(); paint(0); } });
  /* The arm stands in the middle of what the words leave free. `tall` is how many metres fit into the height. */
  const shot = { tall: .9, slide: [0, 0], hem: .3, at: [.25, 0, .36] };
  function compose() {
    const [w, h] = sizes.get(view), copy = $('copy'), beside = getComputedStyle(view).position === 'absolute', left = beside ? copy.offsetLeft + copy.offsetWidth : 0, room = w - left - (beside ? 20 : 0);
    Object.assign(shot, beside ? { tall: Math.max(.865, .835 * h / room), slide: [(left + room / 2 - w / 2) / h, 0], hem: 0, at: [.25, 0, .334] } : { tall: Math.max(.90, .90 * h / w), slide: [0, 0], hem: .3, at: [.25, 0, .36] });
  }

  /* ---- Pictures ---- */
  let night = dark(), frameAt = 0, last = 0, tick = 0, paused = false, idle = 0, resting = false, told = 0; const lean = [0, 0], toLean = [0, 0];
  function dark() { return document.documentElement.dataset.theme === 'dark' ? 1 : 0; }
  function pose() {
    const s = task.s, R = tilted(s.th), X = through(R, [Math.cos(YAW), Math.sin(YAW), 0]), Z = through(R, [0, 0, -1]);
    arm.reach(s.p, X, Z, model.info.fingers, 3); for (const part of parts) part.thing.world = arm.world[part.body];
    board.world = shift(task.board[0], task.board[1], TOP); peg.world = frame(...R, s.p);
  }
  function drawArm() {
    near.draw({ view: { at: shot.at, turn: 24 + lean[0] * 2.2, rise: 17 + lean[1] * 1.4, distance: shot.tall / down(LENS), lens: LENS, slide: shot.slide },
      facing: 24, night, focus: [.26, 0, .36], span: .72, plug: [...task.tip, PEG.r], holes: HOLES, hem: shot.hem });
  }
  /* The close-up looks at a cut through the hole. The cut turns with the camera's error, so the wrong place and the
   * right one both lie in it, the wrong one always to the right. */
  const SVG = 'http://www.w3.org/2000/svg', marks = [0, 1].map(() => { const g = document.createElementNS(SVG, 'g'); g.append(document.createElementNS(SVG, 'line'), document.createElementNS(SVG, 'circle')); g.lastChild.setAttribute('r', 5); $('forces').append(g); return { g, p: [0, 0, 0], f: [0, 0, 0] }; });
  const put = (node, values) => { for (const key in values) node.setAttribute(key, values[key].toFixed(1)); };
  function drawHole(dt) {
    const s = task.s, [ex, ey] = task.error, long = Math.hypot(ex, ey) || 1, x = [-ex / long, -ey / long, 0], y = [-x[1], x[0], 0], turn = v => [dot(v, x), dot(v, y), v[2]], away = v => turn([v[0] - s.h[0], v[1] - s.h[1], v[2] - TOP]);
    const [w, h] = sizes.get(cut), roomy = w > 420, R = tilted(s.th); blocks.forEach((block, i) => { block.shown = i === task.hole; });
    // Far from the hole there is nothing to see, so the peg fades.
    tip.world = frame(turn(R[0]), turn(R[1]), turn(R[2]), away(s.p)); tip.fade = task.depth > .001 ? 1 : 1 - smooth((task.offset - .007) / .009); tip.shown = tip.fade > .01; tip.casts = tip.fade > .5;
    const tall = Math.max(.0612, .0705 * h / w); far.draw({ view: { at: [0, 0, roomy ? -.0015 : -.0065], turn: 0, rise: 13, distance: tall / down(7), lens: 7, slide: [(roomy ? .175 : .13) * w / h, 0] }, night, focus: [0, 0, 0], span: .06, plug: tip.casts ? [...away(task.tip), PEG.r] : null });
    const pixel = at => { const [u, v] = far.project(at); return [u * w, v * h]; }, [gx, floor] = pixel([-long, 0, 0]); put($('guess'), { x1: gx, x2: gx, y1: floor - h * .36, y2: floor + h * .5 });
    // What presses against the peg, at its tip and at the rim of the hole
    const follow = dt ? 1 - Math.exp(-dt / .045) : 1, found = marks.map((mark, rim) => {
      const at = [0, 0, 0], f = [0, 0, 0]; let hard = 0; for (const c of s.touching) if (c[6] === rim) { const k = Math.hypot(c[3], c[4], c[5]); hard += k; for (let i = 0; i < 3; i++) { at[i] += c[i] * k; f[i] += c[3 + i]; } }
      return { hard, at: hard > .2 ? away(at.map(v => v / hard)) : null, f: turn(f) };
    });
    // Edge against edge is one place, although both are counted.
    if (found[0].at && found[1].at && Math.hypot(...found[0].at.map((v, i) => v - found[1].at[i])) < .006) { const [a, b] = found, k = b.hard / (a.hard + b.hard); a.at = a.at.map((v, i) => v + (b.at[i] - v) * k); a.f = a.f.map((v, i) => v + b.f[i]); b.at = null; b.f = [0, 0, 0]; }
    marks.forEach((mark, i) => {
      const { at, f } = found[i]; if (at) { const fresh = Math.hypot(...mark.f) < .25; mark.p = mark.p.map((v, i) => (fresh ? at[i] : v + (at[i] - v) * follow)); }
      mark.f = mark.f.map((v, i) => v + (f[i] - v) * follow); const size = Math.hypot(...mark.f); mark.g.style.opacity = clamp((size - .2) * 2.5); if (size < .1) return;
      // Fifteen pixels for a newton, as seen from here
      const [a, b] = pixel(mark.p), [c, d] = pixel(mark.p.map((v, i) => v + mark.f[i] * .001)), k = 15 * tall / h / .001 * Math.min(1, 8 / size); put(mark.g.firstChild, { x1: a, y1: b, x2: a + (c - a) * k, y2: b + (d - b) * k }); put(mark.g.lastChild, { cx: a, cy: b });
    });
  }
  const readings = Object.fromEntries([...stage.querySelectorAll('[data-reading]')].map(cell => [cell.dataset.reading, cell])), say = (cell, text) => { if (cell.textContent !== text) cell.textContent = text; };
  function report() {
    say(readings.offset, task.offset < .02 ? `${(task.offset * 1000).toFixed(1)} mm` : '> 20 mm'); say(readings.force, `${task.force.toFixed(1)} N`); say(readings.depth, `${(task.depth * 1000).toFixed(1)} mm`);
    if (chosen === null && !gaps.includes(document.activeElement)) gaps[task.hole].checked = true;
  }
  function paint(dt) {
    const ease = 1 - Math.exp(-dt * 6); night += (dark() - night) * (dt ? 1 - Math.exp(-dt * 9) : 1); if (Math.abs(dark() - night) < .004) night = dark(); lean.forEach((v, i) => { lean[i] += ((still.matches ? 0 : toLean[i]) - v) * ease; });
    pose(); if (seen.get(view) && sizes.has(view)) { drawArm(); showPush(); } if (far && seen.get(cut) && sizes.has(cut)) drawHole(dt); if (performance.now() - told > 90) { told = performance.now(); report(); }
  }

  /* ---- Frames ---- */
  const visible = () => (seen.get(view) || seen.get(cut)) && !document.hidden, busy = () => Math.abs(dark() - night) > .003 || Math.abs(toLean[0] - lean[0]) + Math.abs(toLean[1] - lean[1]) > .01;
  function wake() { idle = 0; resting = false; if (!frameAt && visible()) frameAt = requestAnimationFrame(loop); }
  function loop(now) {
    frameAt = 0; const gap = last ? now - last : 16.7;
    if (last && gap < 11) { frameAt = requestAnimationFrame(loop); return; }                      // sixty a second is plenty
    const running = !paused && !resting, dt = Math.min(gap / 1000, .05); if (tick) pace(now - tick); last = tick = now;
    if (running) { shove(dt); task.update(dt); idle += dt; if (idle > PATIENCE && task.phase === 'in' && task.clock > .4) resting = true; }
    paint(dt);
    if (visible() && (!paused && !resting || busy() || press)) frameAt = requestAnimationFrame(loop); else last = tick = 0;
  }
  let ended = false;
  function stop(error) { if (ended) return; ended = true; cancelAnimationFrame(frameAt); frameAt = 0; watch.disconnect(); sight.disconnect(); near.release(); far?.release(); far = null; seen.clear(); fail(error); }

  /* ---- The visitor ---- */
  const push = $('push'), anchor = { on: false, body: 0, local: [0, 0, 0], at: [0, 0, 0], to: [0, 0, 0], share: 1 }; let press = null, nudge = null;
  const where = event => { const box = view.getBoundingClientRect(); return [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height]; };
  const LIMBS = [['link2', 'link4', .075], ['link4', 'link5', .07], ['link5', 'link7', .07], ['link7', 'hand', .07], ['hand', null, .06]];
  /* What lies under the pointer: a hole, the block or a part of the arm. */
  function under(x, y) {
    const { from, to } = near.sight(x, y), point = k => from.map((v, i) => v + to[i] * k); let best = null;
    const top = point((TOP - from[2]) / to[2]), over = [top[0] - task.board[0], top[1] - task.board[1]];
    HOLES.forEach((hole, i) => { if (Math.hypot(over[0] - hole.x, over[1]) < .026) best = { kind: 'hole', hole: i, far: Math.hypot(...top.map((v, k) => v - from[k])), at: top }; });
    // The block, side by side
    let enter = -Infinity, leave = Infinity; [[task.board[0], SIZE[0] / 2 + .006], [task.board[1], SIZE[1] / 2 + .006], [TOP / 2, TOP / 2 + .004]].forEach(([middle, half], i) => { const a = (middle - half - from[i]) / to[i], b = (middle + half - from[i]) / to[i]; enter = Math.max(enter, Math.min(a, b)); leave = Math.min(leave, Math.max(a, b)); });
    if (enter < leave && !best) best = { kind: 'board', far: enter, at: top };
    for (const [one, two, thick] of LIMBS) {
      const m = arm.world[arm.body(one)], a = [m[12], m[13], m[14]], n = two ? arm.world[arm.body(two)] : null, b = n ? [n[12], n[13], n[14]] : arm.at, u = b.map((v, i) => v - a[i]), w = a.map((v, i) => v - from[i]);
      const uu = dot(u, u), ut = dot(u, to), wt = dot(w, to), wu = dot(w, u), t = clamp((wt * ut - wu) / Math.max(uu - ut * ut, 1e-9)), k = wt + t * ut, c = a.map((v, i) => v + u[i] * t), gap = Math.hypot(...point(k).map((v, i) => v - c[i]));
      if (gap < thick && (!best || k < best.far)) best = { kind: 'arm', far: k, body: arm.body(one), at: point(k), share: one === 'link2' ? .45 : one === 'link4' ? .7 : 1 };
    }
    return best;
  }
  function hold(found, x, y) { const m = arm.world[found.body], d = found.at.map((v, i) => v - m[12 + i]); Object.assign(anchor, { on: true, body: found.body, share: found.share, at: found.at, to: found.at, local: [0, 1, 2].map(c => d[0] * m[c * 4] + d[1] * m[c * 4 + 1] + d[2] * m[c * 4 + 2]), x, y }); }
  /* The force of a hand on the arm: a spring from where it was taken to where the pointer is now. A nudge is a hand that comes and goes. */
  function shove(dt) {
    task.push = [0, 0, 0]; if (nudge && (nudge.left -= dt) <= 0) nudge = null;
    if (!nudge && press?.kind !== 'arm') { anchor.on = false; return; }
    const m = arm.world[anchor.body]; anchor.at = [0, 1, 2].map(r => m[12 + r] + m[r] * anchor.local[0] + m[4 + r] * anchor.local[1] + m[8 + r] * anchor.local[2]);
    if (nudge) { const k = Math.sin(Math.PI * nudge.left / nudge.span); anchor.to = anchor.at.map((v, i) => v + nudge.way[i] * .11 * k); task.push = nudge.way.map(v => v * 24 * k); return; }
    anchor.to = near.plane(anchor.x, anchor.y, anchor.at, near.camera.axes.back); const d = anchor.to.map((v, i) => v - anchor.at[i]), l = Math.hypot(...d) || 1, f = 26 * Math.tanh(l * 420 / 26) * anchor.share; task.push = d.map(v => v / l * f);
  }
  function showPush() {
    // The line starts where the arm is held.
    const d = Math.hypot(...anchor.to.map((v, i) => v - anchor.at[i])); push.classList.toggle('is-on', anchor.on && d > .004); if (!anchor.on) return;
    const [w, h] = sizes.get(view), [a, b] = near.project(anchor.at), [c, e] = near.project(anchor.to); put(push.firstElementChild, { x1: a * w, y1: b * h, x2: c * w, y2: e * h }); put(push.lastElementChild, { cx: c * w, cy: e * h });
  }
  const soft = (v, [lo, hi]) => { const over = v > hi ? v - hi : v < lo ? v - lo : 0; return v - over + over * .03 / (.03 + Math.abs(over)) * .55; };
  view.addEventListener('pointerdown', event => {
    if (event.button || press) return; const [x, y] = where(event), found = under(x, y); if (!found) return;
    press = { ...found, id: event.pointerId, x, y, moved: false, offset: [task.board[0] - found.at[0], task.board[1] - found.at[1]] }; view.setPointerCapture(event.pointerId);
    if (found.kind === 'arm') { nudge = null; hold(found, x, y); } view.dataset.over = 'held'; if (paused) toggle(); wake();
  });
  view.addEventListener('pointermove', event => {
    const [x, y] = where(event); if (event.pointerType !== 'touch') { toLean[0] = clamp(x * 2 - 1, -1, 1); toLean[1] = clamp(y * 2 - 1, -1, 1); }
    if (event.pointerId === press?.id) {
      if (!press.moved && Math.hypot((x - press.x) * view.clientWidth, (y - press.y) * view.clientHeight) > 5) press.moved = true;
      if (press.kind === 'arm') { anchor.x = x; anchor.y = y; } else if (press.moved) { const [px, py] = near.plane(x, y, [0, 0, TOP], [0, 0, 1]); task.want[0] = soft(px + press.offset[0], ROOM[0]); task.want[1] = soft(py + press.offset[1], ROOM[1]); }
    } else if (event.pointerType !== 'touch') view.dataset.over = under(x, y)?.kind || '';
    wake();
  });
  const release = event => {
    if (event.pointerId !== press?.id) return; if (press.kind === 'hole' && !press.moved && event.type === 'pointerup') { gaps[press.hole].checked = true; gaps[press.hole].dispatchEvent(new Event('change')); }
    for (let i = 0; i < 2; i++) task.wants(i, clamp(task.want[i], ...ROOM[i])); press = null; view.dataset.over = ''; wake();
  };
  view.addEventListener('pointerup', release); view.addEventListener('pointercancel', release); view.addEventListener('pointerleave', () => { toLean[0] = toLean[1] = 0; wake(); });
  /* The same two things without dragging */
  stage.querySelector('[data-do=move]').addEventListener('click', () => {
    let to; do to = ROOM.map(([lo, hi]) => lo + Math.random() * (hi - lo)); while (Math.hypot(to[0] - task.want[0], to[1] - task.want[1]) < .055); task.wants(0, to[0]); task.wants(1, to[1]); if (paused) toggle(); wake();
  });
  stage.querySelector('[data-do=push]').addEventListener('click', () => {
    const m = arm.world[arm.body('link7')], side = Math.random() < .5 ? -1 : 1, { right, up } = near.camera.axes; if (paused) toggle();
    hold({ body: arm.body('link7'), share: 1, at: [m[12], m[13], m[14]] }, 0, 0); nudge = { left: .7, span: .7, way: right.map((v, i) => v * side * .96 + up[i] * .28) }; wake();
  });
  const button = $('play');
  function toggle() { paused = !paused; button.dataset.state = paused ? 'paused' : 'playing'; const text = paused ? 'Run the arm' : 'Pause the arm'; button.setAttribute('aria-label', text); button.title = text; wake(); }
  button.addEventListener('click', toggle);

  /* ---- What it can do now: one policy out of those kept during practice ---- */
  const curve = createCurve(stage, policies, item => { task.policy = item.act; task.touch = item.sense === 'touch'; wake(); });
  const tally = { tried: 0, won: 0 }; task.ended = won => { tally.tried++; tally.won += won; };
  let chosen = null; const gaps = [...stage.querySelectorAll('[name=gap]')];
  task.next = hole => chosen ?? (hole + 1) % HOLES.length; task.reset(0);
  gaps.forEach((input, i) => input.addEventListener('change', () => { chosen = i; task.go(i); wake(); }));

  /* ---- Begin ---- */
  for (const name of ['pointermove', 'pointerdown', 'keydown', 'scroll']) addEventListener(name, () => { if (resting) wake(); else idle = 0; }, { passive: true });
  for (const canvas of stage.querySelectorAll('canvas')) canvas.addEventListener('webglcontextlost', () => stop(new Error('the graphics card went away')));
  for (const box of [view, cut]) { const { width, height } = box.getBoundingClientRect(); sizes.set(box, [width, height]); watch.observe(box); }
  arm.reach(task.s.p, [Math.cos(YAW), Math.sin(YAW), 0], [0, 0, -1], model.info.fingers, 40);
  const sight = new IntersectionObserver(entries => { for (const { target, isIntersecting } of entries) seen.set(target, isIntersecting); wake(); }); sight.observe(view); sight.observe(cut);
  new MutationObserver(wake).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); document.addEventListener('visibilitychange', wake); still.addEventListener('change', wake);
  seen.set(view, true); measure(); paint(0); stage.classList.remove('is-waiting'); stage.classList.add('is-live'); button.dataset.state = 'playing'; button.setAttribute('aria-label', 'Pause the arm'); button.title = 'Pause the arm'; curve.show(); wake(); magnify().catch(stop);
  return { task, tally, arm, near, curve, get far() { return far; }, get level() { return level; }, get resting() { return resting; }, wake, toggle, paint };
}
