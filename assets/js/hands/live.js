/* Brings hands on the Research page to life: acts.js decides what they do, ../handover/scene.js draws them, and
 * ink.js adds what a sensor makes of them. */
import { createScene } from '../handover/scene.js';
import { clamp, ease } from '../handover/space.js';
import { createLoop, createNight } from '../loop.js';
import { createHands } from './acts.js';
import { createInk } from './ink.js';
import { bandShape, cameraShape, rodShape } from './sensors.js';

export async function start(stage, { fail, label, rest }) {
  const kind = stage.dataset.hands, sensing = kind === 'sense', view = stage.querySelector('.direction-view'), [canvas, flat] = view.querySelectorAll('canvas'), copy = stage.querySelector('.direction-copy'), play = stage.querySelector('.direction-play'), still = matchMedia('(prefers-reduced-motion: reduce)');
  const scene = await createScene(canvas, stage.dataset.model, { light: Math.min(innerWidth, innerHeight) < 600, cup: false, rest }), hands = createHands(scene.info, kind), ink = flat ? createInk(flat) : null, [band, eye, rod] = sensing ? [bandShape(), cameraShape(), rodShape()].map(scene.add) : [];
  const night = createNight(), inputs = [...stage.querySelectorAll('input')], lean = [0, 0], toLean = [0, 0]; let size = [1, 1], spots = {}, open = +still.matches, shown = 0, pointer = null, over = false;

  /* ---- Layout: the hands stand in what the words leave free ---- */
  function measure() {
    const { width: w, height: h } = view.getBoundingClientRect(); if (Math.min(w, h) < 40) return; const beside = getComputedStyle(view).position === 'absolute', left = beside ? (copy.offsetLeft + copy.offsetWidth) / w : 0; size = [w, h];
    // `hand` is left, right, top and bottom of what the hands may fill. Then where the camera hangs, where the name of
    // the gesture begins, and where the lines of the wristband begin and how low they reach. All in parts of the width and height.
    // On a phone they keep their distances, however tall the view is. On a tablet they start as close to each other as in
    // the picture that came first, which was taken on a wide stage, and as small. Then they move apart.
    const across = part => left + (.985 - left) * part, middle = beside ? .5325 : .52, near = Math.min(1, beside ? (.985 - left) * w * .82 / h : .944 * w / h), wide = beside ? near + (1 - near) * open : near, down = part => middle + (part - middle) * wide;
    spots = !sensing ? { hand: beside ? [left + .02, .985, .07, 1] : [.02, .98, .05, .98] }
      : beside ? { hand: [across(0), across(.44), .06, 1], eye: [across(.575), down(.185)], name: [across(.675), down(.175)], lines: [across(.52), down(.355), down(.885)], zoom: wide } : { hand: [-.03, .53, down(.06), down(.99)], eye: [.60, down(.155)], name: [.715, down(.14)], lines: [.57, down(.325), down(.955)], zoom: 1 };
  }
  /* Both canvases in their size, or next to nothing while the scene sleeps. */
  function fit(ratio) { if (ratio) { scene.resize(...size, ratio); ink?.resize(...size); } else { scene.resize(8, 8, 1); ink?.resize(4, 4); } }
  const loop = createLoop({
    boxes: [view], fail: error => { watch.disconnect(); scene.gl.getExtension('WEBGL_lose_context')?.loseContext(); fail(error); },
    passing: () => stage.classList.contains('is-passing'), resize(ratio) { stage.classList.toggle('is-asleep', !ratio); fit(ratio); }, moving: () => night.moving || pointer || hands.touched > 0 || Math.abs(toLean[0] - lean[0]) + Math.abs(toLean[1] - lean[1]) > .01,
    step(dt, running) {
      const k = 1 - Math.exp(-dt * 6); lean.forEach((v, i) => { lean[i] = v + ((still.matches ? 0 : toLean[i]) - v) * k; }); const dark = night.step(dt), was = hands.cue; if (dt) feel();
      if (sensing && open < 1 && (shown += dt) > .5) { open = open > .996 ? 1 : open + (1 - open) * (1 - Math.exp(-dt * 5)); measure(); }
      hands.update(dt, running); if (!spots.hand || !loop.sees(view) && dt) return; const aspect = size[0] / size[1];
      if (sensing) { hands.eye = hands.camera(spots.eye, spots.hand, aspect, dt); band.world = hands.band; eye.world = hands.eye?.body; rod.world = hands.eye?.rod; }
      scene.draw({ time: hands.clock, still: still.matches, day: 1 - dark, hand: hands.person, robot: hands.robot, view: hands.view(spots.hand, aspect, lean) });
      if (ink) { if (night.moving || !dt) ink.tint(); ink.draw(hands, scene, spots); }
      if (!sensing && !hands.chosen && hands.cue !== was && !inputs.includes(document.activeElement)) { const now = inputs.find(input => input.value === hands.cue); if (now) now.checked = true; }
    },
  });
  const watch = new ResizeObserver(() => { if (view.offsetHeight < 40 || loop.ended) return; measure(); if (loop.ratio) fit(loop.ratio); if (stage.classList.contains('is-live')) loop.redraw(); });

  /* ---- The visitor ---- */
  /* Bends the finger under the pointer. A pointer on the palm closes the whole hand. */
  function feel() {
    over = false; if (!pointer) return; const metre = size[1] / scene.camera.metres;
    for (const which of kind === 'follow' ? ['person', 'robot'] : ['person']) {
      const hand = hands.fingers(which), on = hand.map(pair => pair.map(p => { const [x, y] = scene.project(p); return [x * size[0], y * size[1]]; }));
      const far = on.map(([a, b]) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((pointer.x - a[0]) * dx + (pointer.y - a[1]) * dy) / (dx * dx + dy * dy)); return Math.hypot(pointer.x - a[0] - dx * t, pointer.y - a[1] - dy * t); });
      const palm = [1, 2, 3, 4].reduce((s, i) => [s[0] + on[i][0][0] / 4, s[1] + on[i][0][1] / 4], [0, 0]), wrist = scene.project(hand.wrist), mid = [palm[0] * .55 + wrist[0] * size[0] * .45, palm[1] * .55 + wrist[1] * size[1] * .45];
      const all = 1 - ease((Math.hypot(pointer.x - mid[0], pointer.y - mid[1]) / metre - .012) / .022), near = Math.min(...far) / metre; if (near > .034 && all <= 0) continue;
      over = true; hands.touched = .9; const closest = far.indexOf(Math.min(...far)); hands.bends = far.map((d, i) => Math.max(all, (1 - ease((d / metre - .009) / .016)) * (i === closest ? 1 : .8))); break;
    }
    view.classList.toggle('is-over', over);
  }
  const spot = event => { const box = view.getBoundingClientRect(); return { x: event.clientX - box.left, y: event.clientY - box.top }; };
  view.addEventListener('pointermove', event => { const p = spot(event); if (event.pointerType !== 'touch') { pointer = p; toLean[0] = clamp(p.x / size[0] * 2 - 1, -1, 1); toLean[1] = clamp(1 - p.y / size[1] * 2, -1, 1); } else if (pointer) pointer = p; loop.wake(); });
  view.addEventListener('pointerdown', event => { pointer = spot(event); loop.wake(); });
  const leave = event => { if (event.type === 'pointerleave' || event.pointerType === 'touch') { pointer = null; toLean.fill(0); view.classList.remove('is-over'); loop.wake(); } };
  for (const name of ['pointerleave', 'pointerup', 'pointercancel']) view.addEventListener(name, leave);
  inputs.forEach(input => input.addEventListener('change', () => { if (sensing) hands.sensors[input.value] = input.checked; else hands.chosen = input.value; hands.touched = 0; if (loop.paused) toggle(); loop.wake(); }));
  function toggle() { label(loop.toggle()); }
  play.addEventListener('click', toggle); canvas.addEventListener('webglcontextlost', () => loop.stop(new Error('the graphics card went away'))); still.addEventListener('change', loop.wake);

  /* ---- Begin ---- */
  if (sensing) for (const input of inputs) hands.sensors[input.value] = input.checked;
  measure(); fit(loop.ratio); for (let i = 0; i < 40; i++) hands.update(1 / 60, false);
  loop.redraw(); watch.observe(view); label(false); loop.wake();
  return { hands, scene, ink, loop };
}
