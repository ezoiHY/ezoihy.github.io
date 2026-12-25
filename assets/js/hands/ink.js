/* What the two sensors make of the hand, drawn flat over the 3D picture so that text and lines stay sharp: the
 * landmarks a camera finds, and the signals a wristband picks up. */
import { apply, clamp, ease } from '../handover/space.js';
import { recognise } from './acts.js';
import { SEATS } from './sensors.js';
import { KEPT, RATE } from './signals.js';

/* Which landmarks belong together: round the palm, then along each finger. */
const BONES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [0, 17, 18, 19, 20], [5, 9, 13, 17]];

const faint = (tone, percent) => `color-mix(in srgb,${tone} ${Math.max(percent, .1)}%,transparent)`;

export function createInk(canvas) {
  const g = canvas.getContext('2d'), style = getComputedStyle(canvas); let w = 1, h = 1, zoom = 1, tones = {}, name = '', named = 0;
  function resize(width, height) { const k = Math.min(devicePixelRatio || 1, 2); w = width; h = height; canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); g.setTransform(k, 0, 0, k, 0, 0); g.lineCap = g.lineJoin = 'round'; tint(); }
  /* The colours are those of the page. */
  function tint() { tones = Object.fromEntries(['ink', 'muted', 'accent'].map(tone => [tone, style.getPropertyValue(`--${tone}`).trim()])); }
  const text = (words, x, y, { size = 13, weight = 400, tone = 'ink', alpha = 1 } = {}) => { g.globalAlpha = alpha; g.font = `${weight} ${size * zoom}px ${style.fontFamily}`; g.fillStyle = tones[tone]; g.fillText(words, x, y); };
  const dot = (x, y, r, fill) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = fill; g.fill(); };

  /* `spots` says where the readings stand, from this part of the width and height on, and how large they are. */
  function draw(hands, scene, spots) {
    zoom = spots.zoom; g.globalAlpha = 1; g.clearRect(0, 0, w, h); const at = p => { const [x, y] = scene.project(p); return [x * w, y * h]; };
    if (hands.shown.band > .01 && hands.band) signals(hands, at, hands.shown.band, spots.lines); if (hands.shown.camera > .01) landmarks(scene.landmarks(), at, hands.shown.camera, spots.name, hands.eye);
    g.globalAlpha = 1;
  }

  /* The pose as a camera sees it, and what it makes of it. */
  function landmarks(points, at, alpha, [left, top], eye) {
    const flat = points.map(at), small = w < 480;
    // The two edges of what it looks at: from the lens past the outermost landmarks.
    if (eye) {
      const [x, y] = at(apply(eye.body, [0, 0, .0094])), sides = flat.map(([a, b]) => [Math.atan2(b - y, x - a), a, b]).sort((a, b) => a[0] - b[0]); g.lineWidth = 1; g.globalAlpha = alpha * .55;
      for (const [, a, b] of [sides[0], sides.at(-1)]) { const fade = g.createLinearGradient(x, y, a, b); fade.addColorStop(0, tones.accent); fade.addColorStop(1, faint(tones.accent, 12)); g.strokeStyle = fade; g.beginPath(); g.moveTo(x, y); g.lineTo(a, b); g.stroke(); }
    }
    g.globalAlpha = alpha; g.lineWidth = (small ? 1.75 : 2) * zoom; g.strokeStyle = tones.accent;
    for (const chain of BONES) { g.beginPath(); chain.forEach((k, i) => g[i ? 'lineTo' : 'moveTo'](...flat[k])); g.stroke(); }
    flat.forEach(([x, y], k) => { const r = (k && k % 4 === 0 ? 5 : 4) - (small ? .8 : 0); dot(x, y, r * zoom, tones.accent); dot(x, y, (r - 1.6) * zoom, '#fff'); });
    // A new name has to last for a moment, so it does not flicker while the fingers are on their way.
    const now = recognise(points), time = performance.now(); if (now === name || !name || time - named > 200) { name = now; named = time; }
    // The longest name takes about six times its size.
    const x = w * left, y = h * top, size = small ? clamp((w - x - 10) / 6.1, 13, 15) : clamp((w - x - 22) / 6.1, 15, 24); text(name, x, y, { size, weight: 500, alpha }); text(small ? '21 landmarks' : 'from 21 landmarks', x, y + (small ? 17 : 25) * zoom, { size: small ? 12 : 14, tone: 'muted', alpha });
  }

  /* Time runs away from the wrist: what the band feels now is next to it, and the past moves off to the right. */
  function signals(hands, at, alpha, [left, high, low]) {
    const { muscles, motion, level, head, part } = hands.signals, small = w < 480, x0 = w * left, x1 = w * (small ? 1 : .975), top = h * high, step = (h * low - top) / 11.8, pace = (x1 - x0) / (small ? 2.2 : 3.4);
    const seats = SEATS.map(({ p, out }) => at(apply(hands.band, [p[0] + out[0] * .0074, p[1] + out[1] * .0074, 0])));
    // Sensors are sorted by where they are on the picture, so their leads do not cross more than they have to.
    const order = seats.map((s, k) => [s[0], k]).sort((a, b) => b[0] - a[0]).map(v => v[1]);
    const rows = [...order.map((k, i) => ({ line: muscles[k], from: seats[k], y: top + i * step, tone: tones.accent, loud: .45 + .55 * clamp(level[k] * 1.4), muscle: true })), ...motion.map((line, k) => ({ line, from: seats[order[0]], y: top + (9.4 + k * .95) * step, tone: tones.muted, loud: .9 }))];
    const count = Math.min(KEPT - 2, Math.ceil((x1 - x0) / pace * RATE));
    // Each line stays in its own row, however strong the signal is.
    const reach = (v, muscle) => Math.tanh(v * (muscle ? .95 : 4)) * step * .48;
    for (const { line, from, y, tone, loud, muscle } of rows) {
      const lead = g.createLinearGradient(from[0], 0, x0, 0); g.globalAlpha = alpha * loud; lead.addColorStop(0, faint(tone, 0)); lead.addColorStop(.5, faint(tone, 35)); lead.addColorStop(1, tone);
      g.lineWidth = 1; g.strokeStyle = lead; g.beginPath(); g.moveTo(...from); g.bezierCurveTo(from[0] + (x0 - from[0]) * .55, from[1], x0 - (x0 - from[0]) * .5, y, x0, y); g.stroke();
      const fade = g.createLinearGradient(x0, 0, x1, 0); fade.addColorStop(0, tone); fade.addColorStop(.65, tone); fade.addColorStop(1, faint(tone, 0));
      g.strokeStyle = fade; g.lineWidth = muscle ? 1.2 : 1.5; g.beginPath(); g.moveTo(x0, y);
      // It grows out of its row, so there is no corner where the lead ends.
      for (let i = 0; i < count; i++) { const x = (i + part) / RATE * pace; g.lineTo(x0 + x, y - reach(line[(head - i + KEPT) % KEPT], muscle) * (muscle ? Math.min(1, (i + part) / 5) : ease(x / step / 1.5))); }
      g.stroke();
    }
    const label = { size: small ? 12 : 14, tone: 'ink', weight: 500, alpha }; text('Muscle activity', x0, top - step * 1.05, label); text('Wrist motion', x0, top + 8.35 * step, label);
  }
  return { resize, tint, draw, get name() { return name; } };
}
