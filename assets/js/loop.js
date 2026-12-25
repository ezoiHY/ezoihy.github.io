/* Keeps a scene going, sixty pictures a second and only while somebody can see it. When a device cannot keep up,
 * sharpness gives way before smoothness, and the scene before a page that stutters.
 *   boxes    what has to be in sight for anything to be drawn
 *   step     draws the next picture; gets the seconds since the last one, or 0 to draw the same moment again
 *   resize   called with the pixels per point to draw with, and with 0 to give the memory back
 *   moving   true while something still settles although the scene is paused
 *   may      true when the scene may come to rest here
 *   passing  true while the scene only flies past on its way to another one, and its picture will do
 * While `data-covered` is on the page, something lies over all of it, and every scene below rests. */
const LINGER = 4000;                                                // how long it stays ready after it was last near, in milliseconds
export const covered = () => 'covered' in document.documentElement.dataset;

export function createLoop({ boxes, step, resize, moving = () => false, may = () => true, passing = () => false, fail, patience = 45 }) {
  const seen = new Map(boxes.map(box => [box, false])), near = new Map(boxes.map(box => [box, true])), visible = () => [...seen.values()].some(Boolean) && !document.hidden && !passing() && !covered();
  const sharp = Math.min(devicePixelRatio || 1, 2), levels = [sharp, 1.4, 1, .75].filter((r, i) => !i || r < sharp - .05);
  let level = 0, times = [], spent = 0, before = 0, settled = false, frame = 0, last = 0, tick = 0, idle = 0, resting = false, paused = false, ended = false, asleep = false, nap = 0;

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
    resize(levels[level]);
  }
  function wake() { idle = 0; resting = false; if (!frame && !ended && visible()) frame = requestAnimationFrame(loop); }
  function loop(now) {
    frame = 0; const gap = last ? now - last : 16.7;
    if (last && gap < 11) { frame = requestAnimationFrame(loop); return; }                       // sixty a second is plenty
    if (tick) pace(now - tick); if (ended) return; last = tick = now;
    const running = !paused && !resting, dt = Math.min(gap / 1000, .05); if (running) { idle += dt; if (idle > patience && may()) resting = true; }
    step(dt, running);
    if (visible() && (!paused && !resting || moving())) frame = requestAnimationFrame(loop); else last = tick = 0;
  }
  function stop(error) { if (ended) return; ended = true; cancelAnimationFrame(frame); clearTimeout(nap); frame = 0; sight.disconnect(); reach.disconnect(); fail(error); }
  /* Draws the same moment again at once, for example in a new size. */
  function redraw() { if (!ended && !asleep) step(0, false); }

  // Something that is folded away still touches the line it is folded into, so a little of it has to show.
  const threshold = [0, .001], shows = entry => entry.intersectionRatio >= .001;
  const sight = new IntersectionObserver(entries => { for (const entry of entries) seen.set(entry.target, shows(entry)); wake(); }, { threshold });
  // More than a tenth of a screen away, the pictures are not needed. They take far more memory than the shapes do, and
  // the page has more than one scene.
  const reach = new IntersectionObserver(entries => { for (const entry of entries) near.set(entry.target, shows(entry)); look(); }, { rootMargin: '10% 0px', threshold });
  /* Decides anew whether anybody can see the scene. Visitors go back and forth, so it does not leave at once. */
  function look() {
    clearTimeout(nap); if (ended) return; const away = passing() || covered() || ![...near.values()].some(Boolean);
    if (away && !asleep) nap = setTimeout(() => { asleep = true; resize(0); }, LINGER); else if (!away && asleep) { asleep = false; resize(levels[level]); redraw(); } wake();
  }
  for (const box of boxes) { sight.observe(box); reach.observe(box); }
  for (const name of ['pointermove', 'pointerdown', 'keydown', 'scroll']) addEventListener(name, () => { if (resting) wake(); else idle = 0; }, { passive: true });
  document.addEventListener('visibilitychange', wake); new MutationObserver(look).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-covered'] });
  return {
    wake, stop, redraw, look, sees: box => !!seen.get(box), toggle() { paused = !paused; wake(); return paused; },
    get ratio() { return asleep ? 0 : levels[level]; }, get level() { return level; }, get resting() { return resting; }, get paused() { return paused; }, get ended() { return ended; },
  };
}

/* How much of a dark theme there is, from 0 to 1. It follows the page's theme within half a second. */
export function createNight() {
  const goal = () => (document.documentElement.dataset.theme === 'dark' ? 1 : 0); let now = goal();
  return { step(dt) { now += (goal() - now) * (dt ? 1 - Math.exp(-dt * 9) : 1); if (Math.abs(goal() - now) < .004) now = goal(); return now; }, get moving() { return now !== goal(); }, get value() { return now; } };
}
