/* What the two sensors read from the person's hand, drawn flat over the 3D picture so that text and lines stay sharp: the
 * landmarks a camera finds, and the lines on which all of it runs across to the robot's hand. */
import { apply, clamp } from '../handover/space.js';
import { recognise } from './acts.js';
import { SEATS } from './sensors.js';
import { SPAN } from './signals.js';

/* Which landmarks belong together: round the palm, then along each finger. */
const BONES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [0, 17, 18, 19, 20], [5, 9, 13, 17]];
/* The fingers from the top of the picture down, thumb first when counted; the fingertips among the landmarks; the room for a title and between two groups, in rows. */
const FINGERS = [1, 2, 3, 4, 0], TIPS = [4, 8, 12, 16, 20], TITLE = 1.65, GAP = .8;

const faint = (tone, percent) => `color-mix(in srgb,${tone} ${Math.max(percent, .1)}%,transparent)`;

export function createInk(canvas) {
  const g = canvas.getContext('2d'), style = getComputedStyle(canvas); let w = 1, h = 1, zoom = 1, tones = {}, name = '', named = 0;
  function resize(width, height) { const k = Math.min(devicePixelRatio || 1, 2); w = width; h = height; canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); g.setTransform(k, 0, 0, k, 0, 0); g.lineCap = g.lineJoin = 'round'; tint(); }
  /* The colours are those of the page. */
  function tint() { tones = Object.fromEntries(['ink', 'muted', 'accent'].map(tone => [tone, style.getPropertyValue(`--${tone}`).trim()])); }
  const text = (words, x, y, { size = 13, weight = 400, tone = 'ink', alpha = 1 } = {}) => { g.globalAlpha = alpha; g.font = `${weight} ${size * zoom}px ${style.fontFamily}`; g.fillStyle = tones[tone]; g.fillText(words, x, y); };
  const dot = (x, y, r, fill) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = fill; g.fill(); };

  /* `spots` says where the readings stand, in parts of the width and height, and how large they are. */
  function draw(hands, scene, spots) {
    zoom = spots.zoom; g.globalAlpha = 1; g.clearRect(0, 0, w, h); const at = p => { const [x, y] = scene.project(p); return [x * w, y * h]; }, points = scene.landmarks(), flat = points.map(at);
    readings(hands, scene, flat, at, spots.lines); if (hands.shown.camera > .01) landmarks(points, flat, at, hands.shown.camera, spots, hands.eye);
    g.globalAlpha = 1;
  }

  /* The pose as a camera sees it, and what it makes of it. */
  function landmarks(points, flat, at, alpha, spots, eye) {
    const small = w * (spots.lines[1] - spots.lines[0]) < 170;
    // The two edges of what it looks at: from the lens past the outermost landmarks.
    if (eye) {
      const [x, y] = at(apply(eye.body, [0, 0, .0094])), sides = flat.map(([a, b]) => [Math.atan2(b - y, x - a), a, b]).sort((a, b) => a[0] - b[0]); g.lineWidth = 1; g.globalAlpha = alpha * .55;
      for (const [, a, b] of [sides[0], sides.at(-1)]) { const fade = g.createLinearGradient(x, y, a, b); fade.addColorStop(0, tones.accent); fade.addColorStop(1, faint(tones.accent, 12)); g.strokeStyle = fade; g.beginPath(); g.moveTo(x, y); g.lineTo(a, b); g.stroke(); }
    }
    g.globalAlpha = alpha; g.lineWidth = (small ? 1.5 : 1.75) * zoom; g.strokeStyle = tones.accent;
    for (const chain of BONES) { g.beginPath(); chain.forEach((k, i) => g[i ? 'lineTo' : 'moveTo'](...flat[k])); g.stroke(); }
    flat.forEach(([x, y], k) => { const r = (k && k % 4 === 0 ? 4 : 3.2) - (small ? .8 : 0); dot(x, y, r * zoom, tones.accent); dot(x, y, (r - 1.4) * zoom, '#fff'); });
    // A new name has to last for a moment, so it does not flicker while the fingers are on their way.
    const now = recognise(points), time = performance.now(); if (now === name || !name || time - named > 200) { name = now; named = time; }
    const x = w * spots.name[0], y = h * spots.name[1]; text(name, x, y, { size: small ? 14 : 20, weight: 500, alpha }); text('from 21 landmarks', x, y + (small ? 16 : 21) * zoom, { size: small ? 12 : 14, tone: 'muted', alpha });
  }

  /* Time runs to the right. A line leaves the place where its value is read, and what it carries reaches the robot
   * exactly when the robot does it. */
  function readings(hands, scene, flat, at, [left, right, high, low]) {
    const { pose, muscles, motion, level, past, part } = hands.signals, small = w * (right - left) < 170, x0 = w * left, x1 = w * right, tips = scene.fingertips().map(at), root = hands.robot.at, wrist = at([root[12], root[13], root[14]]);
    const seats = hands.band ? SEATS.map(({ p, out }) => at(apply(hands.band, [p[0] + out[0] * .0068, p[1] + out[1] * .0068, 0]))) : [];
    // Sensors are sorted by where they are on the picture, so their leads do not cross more than they have to.
    const order = seats.map((s, k) => [s[0], k]).sort((a, b) => b[0] - a[0]).map(v => v[1]), groups = [];
    groups.push({ title: 'Hand pose', alpha: hands.shown.camera, tone: tones.accent, width: 1.5, tall: 1.4, count: 5, rows: FINGERS.map(i => ({ line: pose[i], from: flat[TIPS[i]], to: tips[i], loud: 1, reach: v => (v - .5) * .84 })) });
    const band = seats.length ? hands.shown.band : 0;
    groups.push({ title: 'Muscle activity', alpha: band, tone: tones.ink, width: 1.1, tall: 1, count: 8, rows: order.map(k => ({ line: muscles[k], from: seats[k], to: wrist, loud: .4 + .5 * clamp(level[k] * 1.4), reach: v => Math.tanh(v * .95) * .48, rough: true })) });
    groups.push({ title: 'Wrist motion', alpha: band, tone: tones.muted, width: 1.4, tall: 1.15, count: 3, rows: motion.map(line => ({ line, from: seats[order[0]], to: wrist, loud: 1, reach: v => Math.tanh(v * 3.4) * .58 })) });
    const step = h * (low - high) / groups.reduce((sum, { tall, count }) => sum + tall * count + TITLE + GAP, -GAP); let y = h * high;
    for (const { title, alpha, tone, width, tall, count, rows } of groups) {
      if (alpha > .01) text(title, x0, y + step * TITLE - step * .62, { size: small ? 12 : 14, weight: 500, alpha });
      y += step * TITLE; if (alpha > .01 && rows.length) {
        const from = Math.min(...rows.map(r => r.from[0])), to = Math.max(...rows.map(r => r.to[0])), fade = g.createLinearGradient(from, 0, to, 0), share = x => clamp((x - from) / (to - from));
        fade.addColorStop(0, faint(tone, 0)); fade.addColorStop(share(x0), tone); fade.addColorStop(share(x1), tone); fade.addColorStop(1, faint(tone, 0)); g.strokeStyle = fade; g.lineWidth = width;
        rows.forEach((row, i) => line(row, y + (i + .5) * tall * step, tall * step, x0, x1, part, past, alpha));
      }
      y += (count * tall + GAP) * step;
    }
    // The robot's fingertips are what the pose is carried over to.
    if (hands.shown.camera > .01) { g.globalAlpha = hands.shown.camera; for (const [x, y] of tips) { dot(x, y, (small ? 3.2 : 4) * zoom, tones.accent); dot(x, y, (small ? 1.8 : 2.6) * zoom, '#fff'); } }
  }
  /* One line from the person's hand to the robot's. Between x0 and x1 it shows the last SPAN samples, or fewer where a
   * finger reaches in between. */
  function line({ line: values, from, to, loud, reach, rough }, y, step, x0, x1, part, past, alpha) {
    const x = ago => x0 + (x1 - x0) * ago / SPAN, first = clamp((from[0] + 12 - x0) / (x1 - x0)) * SPAN, last = clamp((to[0] - 12 - x0) / (x1 - x0)) * SPAN;
    const value = ago => y + reach(past(values, ago)) * step * (rough ? Math.min(1, (ago - first) / 8, (last - ago) / 8) : 1), start = value(first), end = value(last), a = (x(first) - from[0]) * .5, b = (to[0] - x(last)) * .5;
    g.globalAlpha = alpha * loud; g.beginPath(); g.moveTo(...from); g.bezierCurveTo(from[0] + a, from[1], x(first) - a, start, x(first), start);
    for (let ago = Math.floor(first) + 1 + part; ago < last; ago++) g.lineTo(x(ago), value(ago));
    g.lineTo(x(last), end); g.bezierCurveTo(x(last) + b, end, to[0] - b, to[1], ...to); g.stroke();
  }
  return { resize, tint, draw, get name() { return name; } };
}
