/* Research vision: take a cup out of a robot's hand.
 * Lift it and the robot feels the weight go, then opens. Pull it sideways and it only holds tighter.
 * handover/story.js decides what happens, handover/scene.js draws it, and this file connects both to the
 * visitor. cup.js opens the room it is in, and says here when it is shown and when it is gone. Without WebGL2
 * or a graphics card, the picture and its text still tell the whole story. */
import { WORDS, createStory, reach } from './handover/story.js';
import { apply, clamp, ease, rigid } from './handover/space.js';

/* `quiet` resolves once the room is open and nothing moves any more. What keeps the processor busy waits for it. */
export function begin(stage, quiet) {
  const $ = name => stage.querySelector(`.handover-${name}`);
  const view = $('view'), canvas = view.querySelector('canvas'), grab = $('grab'), chart = $('trace'), [take, tug] = $('actions').children;
  const words = $('words'), line = $('line'), why = $('why');
  const notes = [...stage.querySelectorAll('.handover-note')].map(box => ({ box, key: box.dataset.note, text: box.querySelector('span') }));
  const summary = [line.textContent, why.textContent], still = matchMedia('(prefers-reduced-motion: reduce)');
  let scene = null, story = null, loading = null, size = [1, 1], far = 1, visible = false, gone = false, clock = 0, asleep = false, nap = 0;
  // By day the studio is bright, by night it is dark. The page's theme decides.
  const light = () => (document.documentElement.dataset.theme === 'dark' ? 0 : 1); let day = light();

  /* ---- Coming and going ---- */
  /* Fetches everything at once, but puts it together only when the room is quiet. */
  function load() {
    loading ||= (async () => {
      if (!window.WebGL2RenderingContext || !window.DecompressionStream) throw new Error('this browser is too old');
      const { createScene } = await import('./handover/scene.js');
      const drawn = await createScene(canvas, stage.dataset.model, { light: Math.min(innerWidth, innerHeight) < 600, rest: quiet });
      story = await tell(drawn.info); scene = drawn; canvas.addEventListener('webglcontextlost', fail);
      measure(); render(0); stage.classList.add('is-live', 'is-arriving'); setTimeout(() => stage.classList.remove('is-arriving'), 600); stage.handover = { get story() { return story; }, scene }; if (visible) { demonstrate(); wake(); } else hide();
    })().catch(fail);
    return loading;
  }
  /* The story from its beginning. Everything settles before anybody sees it, a few steps at a time so that the page stays quick. */
  async function tell(info) {
    const told = createStory(info, { calm: () => still.matches });
    for (let i = 0; i <= 40; i++) { if (i % 8 === 0) await new Promise(done => setTimeout(done)); told.update(1 / 60); } return told;
  }
  /* Back to the picture and the text that came with the page. */
  function fail(event) {
    if (event instanceof Error) console.warn(`Handover: ${event.message}`);
    cancelAnimationFrame(frame); clearTimeout(nap); frame = 0; scene?.gl.getExtension('WEBGL_lose_context')?.loseContext(); scene = story = null;
    stage.classList.remove('is-live', 'is-grabbing'); stage.classList.add('is-still'); [line.textContent, why.textContent] = summary;
  }
  function show() {
    visible = true; gone = asleep = false; clearTimeout(nap); if (!scene) { load(); return; }
    measure(); render(0); demonstrate(); wake();
  }
  /* Nobody sees the scene any more. The robot has its cup back when they return. Visitors come and go, so the scene keeps
   * its memory for a moment. */
  function hide() {
    visible = false; cancelAnimationFrame(frame); frame = last = tick = 0; press = orbit = null; stage.classList.remove('is-grabbing'); if (!scene) return;
    Object.assign(angle, { turn: 0, tilt: 0, toTurn: 0, toTilt: 0, lean: [0, 0], toLean: [0, 0] }); over = 0; trail.length = 0; words.setAttribute('aria-live', 'off');
    tell(scene.info).then(told => { if (scene) { story = told; if (visible) wake(); } }); nap = setTimeout(() => { asleep = true; scene?.resize(8, 8); }, 4000);
  }
  /* The cup leaves the scene. Says where its middle was in the window, and how large it was beside the one in the picture. */
  function part() {
    if (!scene) return null; const { left, top, width, height } = view.getBoundingClientRect(), { p, q } = story.body.cup(), [x, y] = scene.project(apply(rigid(p, q), [0, 0, scene.info.cup.h / 2]));
    visible = false; gone = true; cancelAnimationFrame(frame); frame = 0; render(0); return { x: left + x * width, y: top + y * height, size: 1 / (1 + .04 * story.away) };
  }

  /* ---- Pace: give up sharpness before smoothness, and the scene before a page that stutters ---- */
  const sharp = Math.min(devicePixelRatio || 1, 2), levels = [sharp, 1.4, 1, .75].filter((r, i) => !i || r < sharp - .05), lowest = levels.length - 1;
  let level = 0, tried = 0, before = 0, settled = false, gaps = [], spent = 0;
  function pace(gap) {
    if (settled) return;
    gaps.push(gap); spent += gap;
    // Forty frames are enough to tell, or fewer when they are slow. Five, so that one pause is outvoted.
    if (gaps.length < 40 && (gaps.length < 5 || spent < 1600)) return;
    const typical = gaps.sort((a, b) => a - b)[gaps.length >> 1]; gaps = []; spent = 0;
    if (typical < 21) { tried = before = 0; return; }
    before ||= typical;
    if (level < lowest) { level = typical > 120 ? lowest : level + 1; tried++; } else {
      settled = true;
      if (typical > 70) { fail(new Error('this device is too slow')); return; }
      // Steady at half speed, whatever the sharpness: the display is saving power.
      if (tried === lowest && typical < 40 && typical > before * .8) level = 0;
    }
    measure();
  }

  /* ---- Layout ---- */
  let plot = null, tones = {};
  function measure() {
    if (!asleep) scene.resize(...size, levels[level]);
    const wide = size[0] / size[1], lens = Math.tan(11 * Math.PI / 180); far = Math.max(.197, .168 / wide) / lens;
    notes.forEach(note => { note.shown = !!note.box.offsetParent; });
    const w = chart.clientWidth, h = chart.clientHeight, k = devicePixelRatio || 1;
    chart.width = Math.round(w * k); chart.height = Math.round(h * k); plot = w ? { w, h, k, g: chart.getContext('2d'), font: getComputedStyle(chart).fontFamily } : null; tint();
  }
  /* The chart uses the colours of the page. */
  function tint() { const style = getComputedStyle(stage); tones = Object.fromEntries(['ink', 'muted', 'rule', 'sight', 'touch'].map(name => [name, style.getPropertyValue(`--${name}`).trim()])); }
  new ResizeObserver(([entry]) => {
    const { inlineSize: w, blockSize: h } = entry.contentBoxSize[0];
    if (Math.min(w, h) < 40) return;                             // hidden, or a window that is still finding its size
    size = [w, h];
    if (scene && visible) { measure(); render(0); wake(); }      // in the same frame, so the picture never blinks
  }).observe(view);

  /* ---- Frames ---- */
  const angle = { turn: 0, tilt: 0, toTurn: 0, toTilt: 0, lean: [0, 0], toLean: [0, 0] };
  const hand = { p: [0, 0, 0], q: [1, 0, 0, 0], joints: new Float32Array(21), show: 1, came: [0, 0, 0], elbow: [0, 0, 0] };
  let frame = 0, last = 0, tick = 0, lively = false, over = 0, spoken = '';
  // Left alone for so many seconds, time in the scene slows to a stop, so an open page costs nothing. Any touch or pointer starts it again.
  const PATIENCE = 25; let idle = 0, rest = 0;
  const restless = () => day !== light() || story.busy || story.water.moving || scene.wet.runs.length || orbit || over > .01 || story.hover > .01 || trail.moving
    || Math.abs(angle.toTurn - angle.turn) + Math.abs(angle.toTilt - angle.tilt) > .02
    || Math.abs(angle.toLean[0] - angle.lean[0]) + Math.abs(angle.toLean[1] - angle.lean[1]) > .01;
  function wake() { idle = 0; if (scene && !frame && visible && !document.hidden) frame = requestAnimationFrame(loop); }
  function loop(now) {
    frame = 0;
    if (!scene) return;
    const was = lively; lively = restless();
    // While nobody touches it, every other frame is plenty.
    if (lively || !last || now - last > 28) {
      if (was && lively && tick) pace(now - tick);
      if (!scene) return;
      const dt = last ? Math.min((now - last) / 1000, .05) : 1 / 60; last = now; idle = lively ? 0 : idle + dt;
      rest = clamp(rest + (idle > PATIENCE ? dt / 2.5 : -dt / .6));
      story.hover += (over - story.hover) * (1 - Math.exp(-dt * 7)); story.right = scene.camera.right;
      story.update(dt, scene.solids); scene.soak(dt, story.water); render(dt);
    }
    tick = now;
    if (visible && !document.hidden && rest < 1 && (!still.matches || restless())) frame = requestAnimationFrame(loop); else last = tick = 0;
  }

  /* How far right of the middle the scene stands, as a share of half the width. A narrower stage only cuts the picture at its
   * sides. On a lower one it moves to the right, like the still: see --middle in handover.css. */
  const slide = () => { const low = size[1] / size[0]; return Math.max(.0967 * low, .4584 - .79 * low); };
  function render(dt) {
    clock += dt * (1 - ease(rest)); day += (light() - day) * (dt ? 1 - Math.exp(-dt * 9) : 1); if (Math.abs(light() - day) < .004) day = light();
    const calm = still.matches, S = story.body.state, cup = story.body.cup(), follow = 1 - Math.exp(-dt * 6);
    angle.turn += (angle.toTurn - angle.turn) * follow; angle.tilt += (angle.toTilt - angle.tilt) * follow;
    angle.lean = angle.lean.map((v, i) => v + ((calm ? 0 : angle.toLean[i]) - v) * follow);

    // The hand is carried in the cup's frame. Further away it breathes and leans towards the pointer.
    reach(scene.info, story.near, hand, story.aside);
    const loose = 1 - ease(story.near), sway = calm ? 0 : loose;
    const drift = [Math.sin(clock * .8) * .0014 * sway + angle.lean[0] * .012 * loose, 0, Math.sin(clock * 1.1) * .0024 * sway + angle.lean[1] * .008 * loose];
    hand.came = hand.p.map((v, i) => v + drift[i]); const gap = Math.hypot(...hand.came);
    hand.p = hand.came.map((v, i) => v + cup.p[i]); hand.q = cup.q;
    // The elbow follows the cup only in part, and later. The wrist bends to make up for it.
    const slow = calm ? 1 : 1 - Math.exp(-dt * 7); hand.elbow = hand.elbow.map((v, i) => v + (cup.move[i] * .45 - v) * slow);
    if (sway) hand.joints.forEach((_, i) => { hand.joints[i] += Math.sin(clock * .9 + i * 1.7) * .012 * sway; });

    scene.draw({
      time: clock, still: calm, day, hand, robot: { joints: story.joints, arm: story.body.arm(), open: story.open },
      view: {
        // Once the cup is the visitor's, the camera rises a little to look into it.
        azimuth: 68 + angle.turn + angle.lean[0] * 2.4, elevation: -14.5 - 5.5 * story.away + angle.tilt + angle.lean[1] * 1.2, distance: far * (1 + .04 * story.away),
        at: [cup.move[0] * .3, 0, .082 + cup.move[2] * .34], slide: size[0] / size[1] < 1.35 ? [.03, -.02] : [slide(), 0],
      },
      cup: gone ? null : cup, water: story.water,
    });
    if (story.line !== spoken) { spoken = stage.dataset.state = story.line; [line.textContent, why.textContent] = WORDS[spoken]; }
    const label = story.mode === 'hold' ? 'Take the cup' : 'Hand it back'; if (take.textContent !== label) take.textContent = label;
    keepUp(cup); annotate(gap); trace(dt);
  }

  /* The part of the picture that can be grabbed moves with the cup. */
  const target = { x: 0, y: 0, w: 0, h: 0 };
  function keepUp(cup) {
    const [x, y] = scene.project([cup.p[0], cup.p[1], cup.p[2] + .092]), scale = size[1] / scene.camera.metres;
    const w = Math.round(Math.max(.158 * scale, 88)), h = Math.round(Math.max(.19 * scale, 130));
    if (w !== target.w || h !== target.h) Object.assign(grab.style, { width: `${w}px`, height: `${h}px` });
    Object.assign(target, { x: x * size[0] - w / 2, y: y * size[1] - h * .52, w, h });
    grab.style.transform = `translate(${target.x.toFixed(1)}px,${target.y.toFixed(1)}px)`;
  }

  /* Two callouts name what the robot goes by. Each line starts at the thing it describes. */
  let toldAt = -1;
  function annotate(gap) {
    const S = story.body.state, edge = size[0] * (1 + slide()) / 2 + size[1] * .4063, tell = clock - toldAt > .1 || toldAt < 0;
    if (tell) toldAt = clock;
    for (const { box, key, text, shown } of notes) {
      if (!shown) continue;
      const at = scene.project(scene.marks[key]), x = at[0] * size[0] + 9, y = clamp(at[1] * size[1], 30, size[1] - 60);
      box.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; box.style.setProperty('--reach', `${Math.max(28, edge - x).toFixed(1)}px`);
      if (!tell) continue;
      if (key === 'sight') text.textContent = S.attached || gap < .006 ? 'Hand on the cup' : `Hand ${(gap * 100).toFixed(0)} cm away`;
      else text.textContent = story.open > .6 ? 'Nothing on its fingers' : `${story.body.felt().toFixed(1)} N of load, ${S.grip.toFixed(1)} N of grip`;
    }
  }

  /* Who carries the cup, over the last seconds. */
  const SPAN = 6, SIDE = 96, LINES = [{ name: 'Robot', tone: 'touch' }, { name: 'You', tone: 'sight' }], trail = [];
  let sampled = 1;
  function trace(dt) {
    const reading = [story.body.felt(), story.body.state.person]; sampled += dt;
    if (!trail.length) trail.push([clock - SPAN, ...reading]);
    if (sampled > 1 / 40) {
      sampled = 0; trail.push([clock, ...reading]);
      while (trail.length > 2 && trail[1][0] < clock - SPAN) trail.shift();
    }
    const now = trail.at(-1); trail.moving = trail.some(p => Math.abs(p[1] - now[1]) + Math.abs(p[2] - now[2]) > .02);
    if (!plot) return;
    const { g, w, h, k, font } = plot, right = w - SIDE, floor = h - 7.5, most = Math.max(5, ...trail.map(p => Math.max(p[1], p[2]) * 1.05));
    const X = t => Math.max(0, right - (clock - t) / SPAN * right), Y = v => floor - v / most * (floor - 24);
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h); g.lineWidth = 1; g.strokeStyle = tones.rule;
    const rule = (y, dash) => { g.setLineDash(dash); g.beginPath(); g.moveTo(0, y); g.lineTo(right, y); g.stroke(); };
    rule(floor, []); rule(Math.round(Y(story.body.state.weight)) + .5, [2, 4]); g.setLineDash([]);
    g.textBaseline = 'middle'; g.font = `400 12px ${font}`; g.fillStyle = tones.muted; g.fillText('Force on the cup', 0, 8);

    g.lineWidth = 2; g.lineJoin = 'round'; g.font = `500 13px ${font}`;
    const ends = LINES.map((_, i) => Y(now[i + 1])), names = [...ends];
    if (Math.abs(ends[0] - ends[1]) < 16) { const middle = (ends[0] + ends[1]) / 2, first = ends[0] <= ends[1] ? -8 : 8; names[0] = middle + first; names[1] = middle - first; }
    [1, 0].forEach(i => {
      g.strokeStyle = g.fillStyle = tones[LINES[i].tone];
      g.beginPath(); trail.forEach((p, j) => g[j ? 'lineTo' : 'moveTo'](X(p[0]), Y(p[i + 1]))); g.lineTo(right, ends[i]); g.stroke();
      g.beginPath(); g.arc(right, ends[i], 3, 0, 7); g.fill();
      const y = clamp(names[i], 8, h - 8); g.fillText(LINES[i].name, right + 11, y);
      g.fillStyle = tones.ink; g.textAlign = 'right'; g.fillText(`${now[i + 1].toFixed(1)} N`, w, y); g.textAlign = 'left';
    });
  }

  /* ---- The visitor ---- */
  let shown = still.matches, acted = false, press = null, orbit = null;
  /* The scene shows once what it can do. */
  function demonstrate() {
    if (shown) return;
    shown = true; setTimeout(() => { if (story && visible && !acted) { story.act.demo(); wake(); } }, 900);
  }
  /* From the first action on, the words are also read out. */
  function acts() { acted = shown = true; words.setAttribute('aria-live', 'polite'); }

  grab.addEventListener('pointerdown', event => {
    if (!story || event.button || press) return;
    event.preventDefault(); acts(); grab.setPointerCapture(event.pointerId);
    press = { id: event.pointerId, x: event.clientX, y: event.clientY }; stage.classList.add('is-grabbing'); story.act.grab(); wake();
  });
  grab.addEventListener('pointermove', event => {
    if (!story || event.pointerId !== press?.id) return;
    const scale = scene.camera.metres / size[1]; story.act.drag((event.clientX - press.x) * scale, (press.y - event.clientY) * scale); wake();
  });
  const release = event => { if (event.pointerId !== press?.id) return; press = null; stage.classList.remove('is-grabbing'); story?.act.drop(); wake(); };
  grab.addEventListener('pointerup', release); grab.addEventListener('pointercancel', release);

  // Beside the cup a drag looks around. The pointer alone only leans the view a little.
  canvas.addEventListener('pointerdown', event => {
    if (!story || event.button) return;
    canvas.setPointerCapture(event.pointerId); orbit = { id: event.pointerId, x: event.clientX, y: event.clientY, turn: angle.toTurn, tilt: angle.toTilt };
  });
  canvas.addEventListener('pointermove', event => {
    if (event.pointerId !== orbit?.id) return;
    angle.toTurn = clamp(orbit.turn - (event.clientX - orbit.x) * .16, -34, 40);
    if (event.pointerType !== 'touch') angle.toTilt = clamp(orbit.tilt - (event.clientY - orbit.y) * .10, -20, 12);
    wake();
  });
  const settle = () => { orbit = null; }; canvas.addEventListener('pointerup', settle); canvas.addEventListener('pointercancel', settle);
  stage.addEventListener('pointermove', event => {
    if (!story || event.pointerType === 'touch') return;
    const box = view.getBoundingClientRect(), x = event.clientX - box.left, y = event.clientY - box.top;
    angle.toLean = [clamp(x / box.width * 2 - 1, -1, 1), clamp(1 - y / box.height * 2, -1, 1)];
    const off = Math.hypot(Math.max(target.x - x, 0, x - target.x - target.w), Math.max(target.y - y, 0, y - target.y - target.h));
    over = story.steps.length ? 0 : clamp(1 - off / 150); wake();
  });
  stage.addEventListener('pointerleave', () => { over = 0; angle.toLean = [0, 0]; wake(); });

  const ask = name => { acts(); if (story) { story.act[name](); wake(); } };
  take.addEventListener('click', () => ask(story && story.mode !== 'hold' ? 'give' : 'lift'));
  tug.addEventListener('click', () => ask('tug'));

  document.addEventListener('visibilitychange', wake); still.addEventListener('change', wake);
  new MutationObserver(() => { tint(); wake(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return { load, show, hide, part };
}
